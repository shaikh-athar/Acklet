// apps/tool-pdf/src/services/merge.service.ts
// Plain TypeScript operation service + pure validation/sequence helpers, zero UI code.
import { parsePageRanges } from '@acklet/shared';
import { MergeSliceInput, mergePdfs } from '../core/merge';
import { PdfPagePlanEntry } from '../core/pdf-common';
import { PdfOutputMarksOptions } from '../core/pdf-output-marks';
import { PDF_TOOL_LIMITS } from '../config/pdf-tools.config';
import { sanitizeOutputFilename } from './pdf-validation';

export type PdfMergeMode = 'all' | 'custom';

export interface MergeServiceInputFile {
  id?: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
  pagePlan?: readonly PdfPagePlanEntry[];
}

export interface CustomMergeRow {
  id: string;
  fileId: string;
  pageRange: string;
}

export interface CustomRowValidation {
  valid: boolean;
  pageNumbers: number[];
  error: string | null;
}

export interface CustomSequenceParseResult {
  valid: boolean;
  rows: Array<{ fileId: string; pageRange: string }>;
  error: string | null;
}

export interface SequenceBadgeToken {
  fileNumber: number;
  fileId: string | null;
  fileName: string | null;
  pageRange: string;
  valid: boolean;
  error: string | null;
}

export interface SequenceFileSuggestion {
  fileNumber: number;
  fileId: string;
  fileName: string;
  pageCount: number;
  suggestedExpression: string;
  prefixStartIndex: number;
}

export interface MergeServiceOptions {
  mode?: PdfMergeMode;
  orderedSlices?: MergeSliceInput[];
  outputFilename?: string;
  outputMarks?: Partial<PdfOutputMarksOptions>;
  removeBlankPages?: boolean;
  onProgress?: (percent: number, statusLabel?: string) => void;
}

export interface MergeServiceResult {
  outputFileName: string;
  blob: Blob;
  bytes: Uint8Array;
  totalInputFiles: number;
  sourceFilesUsed: number;
  totalPages: number;
  sizeBytes: number;
  removedBlankCount: number;
  message: string;
}

/**
 * Sanitizes an output PDF filename:
 * - removes disallowed filesystem characters
 * - enforces trailing ".pdf"
 * - limits total length to 100 chars
 * - rejects empty base names
 */
export function sanitizeMergedFilename(rawName: string): { filename: string; error: string | null } {
  return sanitizeOutputFilename(rawName, 'pdf');
}

/**
 * Expands a single row's page range expression while preserving user order
 * and allowing repeated pages (e.g., "2, 5-6" or "2, 2").
 */
export function expandCustomPageRange(
  rangeExpr: string,
  maxPages: number,
  fileOrderNumber: number
): CustomRowValidation {
  const clean = (rangeExpr ?? '').trim();
  if (!clean) {
    return { valid: false, pageNumbers: [], error: 'Enter pages (e.g., 1-3, 5).' };
  }

  const parsed = parsePageRanges(clean, maxPages);
  if (!parsed.valid) {
    const rawError = parsed.error || 'Invalid page range.';
    if (/exceeds the document/i.test(rawError)) {
      return {
        valid: false,
        pageNumbers: [],
        error: `File ${fileOrderNumber} has ${maxPages} ${maxPages === 1 ? 'page' : 'pages'}.`
      };
    }
    return { valid: false, pageNumbers: [], error: rawError };
  }

  return {
    valid: true,
    pageNumbers: parsed.groups.flat(),
    error: null
  };
}

/**
 * Serializes UI custom rows into compact sequence syntax: "1:1-3, 2:4-6, 5:7-8".
 */
export function serializeCustomSequence(
  rows: readonly CustomMergeRow[],
  files: readonly { id: string }[]
): string {
  const orderById = new Map<string, number>();
  files.forEach((f, idx) => orderById.set(f.id, idx + 1));

  return rows
    .map(row => {
      const orderNum = orderById.get(row.fileId);
      if (!orderNum) return null;
      return `${orderNum}:${row.pageRange.trim()}`;
    })
    .filter((segment): segment is string => Boolean(segment))
    .join(', ');
}

/**
 * Parses an advanced sequence string like "1:1-3, 2:4-6, 5:7-8" against uploaded files.
 */
export function parseCustomSequence(
  sequenceExpr: string,
  files: readonly { id: string; pageCount: number }[]
): CustomSequenceParseResult {
  const trimmed = (sequenceExpr ?? '').trim();
  if (!trimmed) {
    return { valid: false, rows: [], error: 'Add at least one entry (e.g., 1:1-3, 2:4-6).' };
  }

  if (files.length === 0) {
    return { valid: false, rows: [], error: 'Upload at least one PDF first.' };
  }

  // Split only on commas that begin a new "<fileNumber>:" token so internal "2, 5-6" stays intact
  const segments = trimmed.split(/\s*,\s*(?=\d+\s*:)/).map(s => s.trim()).filter(Boolean);
  const rows: Array<{ fileId: string; pageRange: string }> = [];

  for (const segment of segments) {
    const colonIdx = segment.indexOf(':');
    if (colonIdx <= 0) {
      return {
        valid: false,
        rows: [],
        error: `Invalid format "${segment}". Use file:pages like "1:1-3, 2:4-6".`
      };
    }

    const fileNumRaw = segment.slice(0, colonIdx).trim();
    const rangeRaw = segment.slice(colonIdx + 1).trim();
    if (!/^\d+$/.test(fileNumRaw)) {
      return {
        valid: false,
        rows: [],
        error: `Invalid file number "${fileNumRaw}".`
      };
    }

    const fileOrder = Number.parseInt(fileNumRaw, 10);
    if (fileOrder < 1 || fileOrder > files.length) {
      return {
        valid: false,
        rows: [],
        error: `File ${fileOrder} does not exist (${files.length} uploaded).`
      };
    }

    const targetFile = files[fileOrder - 1];
    const rangeCheck = expandCustomPageRange(rangeRaw, targetFile.pageCount, fileOrder);
    if (!rangeCheck.valid) {
      return { valid: false, rows: [], error: rangeCheck.error };
    }

    rows.push({ fileId: targetFile.id, pageRange: rangeRaw });
  }

  if (rows.length === 0) {
    return { valid: false, rows: [], error: 'Add at least one entry.' };
  }

  return { valid: true, rows, error: null };
}

/**
 * Resolves typed sequence segments (including partial "1" or "1:") into highlighted
 * file-name badge tokens so file numbers map visibly to real file names.
 */
export function resolveSequenceBadgeTokens(
  sequenceExpr: string,
  files: readonly { id: string; name: string; pageCount: number }[]
): SequenceBadgeToken[] {
  const trimmed = (sequenceExpr ?? '').trim();
  if (!trimmed || files.length === 0) return [];

  const segments = trimmed
    .split(/\s*,\s*(?=\d+(?:\s*:|\s*$))/)
    .map(s => s.trim())
    .filter(Boolean);

  const tokens: SequenceBadgeToken[] = [];
  for (const seg of segments) {
    const match = /^(\d+)\s*(?::\s*(.*))?$/.exec(seg);
    if (!match) continue;

    const fileNumber = Number.parseInt(match[1], 10);
    const pageRange = (match[2] ?? '').trim();
    const targetFile = files[fileNumber - 1];
    if (!targetFile) {
      tokens.push({
        fileNumber,
        fileId: null,
        fileName: null,
        pageRange,
        valid: false,
        error: `File ${fileNumber} not found`
      });
      continue;
    }

    if (!pageRange) {
      tokens.push({
        fileNumber,
        fileId: targetFile.id,
        fileName: targetFile.name,
        pageRange: '',
        valid: true,
        error: null
      });
      continue;
    }

    const check = expandCustomPageRange(pageRange, targetFile.pageCount, fileNumber);
    tokens.push({
      fileNumber,
      fileId: targetFile.id,
      fileName: targetFile.name,
      pageRange,
      valid: check.valid,
      error: check.error
    });
  }

  return tokens;
}

/**
 * Returns file autocomplete suggestions in "<num>:1-<pageCount>" format when the user
 * types a file number prefix (e.g. "1", "2", "1:", or after a trailing comma).
 */
export function getSequenceSuggestions(
  sequenceExpr: string,
  files: readonly { id: string; name: string; pageCount: number }[]
): SequenceFileSuggestion[] {
  if (files.length === 0) return [];

  const raw = sequenceExpr ?? '';
  const lastCommaIdx = raw.lastIndexOf(',');
  const prefixStartIndex = lastCommaIdx >= 0 ? lastCommaIdx + 1 : 0;
  const tail = raw.slice(prefixStartIndex);
  const tokenMatch = /^\s*(\d*)\s*:?$/.exec(tail);
  if (!tokenMatch) return [];

  // Show suggestions automatically when typing digits, "N:", or after a comma separator;
  // do not clutter an untouched completely empty expression until the user types.
  const digitPrefix = tokenMatch[1] ?? '';
  const hasTrailingComma = lastCommaIdx >= 0;
  if (!digitPrefix && !hasTrailingComma) return [];

  return files
    .map((file, idx) => {
      const fileNumber = idx + 1;
      return {
        fileNumber,
        fileId: file.id,
        fileName: file.name,
        pageCount: file.pageCount,
        suggestedExpression: `${fileNumber}:1-${file.pageCount}`,
        prefixStartIndex
      };
    })
    .filter(item => !digitPrefix || String(item.fileNumber).startsWith(digitPrefix));
}

// Delegate filename validation to shared pdf-validation helper

export class MergeService {
  /**
   * Single entry function for PDF Merge.
   * Supports both "all" pages (ordered files) and "custom" ordered slices.
   */
  static async run(
    files: readonly MergeServiceInputFile[],
    options: MergeServiceOptions = {}
  ): Promise<MergeServiceResult> {
    const mode = options.mode ?? 'all';
    const isCustom = mode === 'custom' && (options.orderedSlices?.length ?? 0) > 0;

    if (!isCustom && files.length < 2) {
      throw new Error('Select at least 2 PDF files to merge.');
    }
    if (files.length < 1) {
      throw new Error('Add at least 1 PDF file to merge.');
    }
    if (files.length > PDF_TOOL_LIMITS.maxFiles) {
      throw new Error(`You can merge up to ${PDF_TOOL_LIMITS.maxFiles} PDF files at once.`);
    }

    const sanitizedName = sanitizeMergedFilename(options.outputFilename || 'merged.pdf');
    const outputFilename = sanitizedName.filename || 'merged.pdf';

    const res = await mergePdfs(
      files.map(f => ({
        name: f.name,
        bytes: f.bytes,
        pagePlan: f.pagePlan
      })),
      {
        outputFilename,
        orderedSlices: isCustom ? options.orderedSlices : undefined,
        outputMarks: options.outputMarks,
        removeBlankPages: options.removeBlankPages,
        maxPages: PDF_TOOL_LIMITS.maxPages,
        preserveMetadata: true,
        onProgress: (pct, label) => options.onProgress?.(pct, label)
      }
    );

    const uniqueSourceCount = isCustom
      ? new Set(options.orderedSlices!.map(s => s.sourceIndex)).size
      : files.length;

    return {
      outputFileName: res.filename,
      blob: res.blob,
      bytes: res.bytes,
      totalInputFiles: files.length,
      sourceFilesUsed: uniqueSourceCount,
      totalPages: res.pageCount,
      sizeBytes: res.sizeBytes,
      removedBlankCount: res.removedBlankCount,
      message: `Merged ${res.pageCount} ${res.pageCount === 1 ? 'page' : 'pages'} from ${uniqueSourceCount} ${uniqueSourceCount === 1 ? 'file' : 'files'}.`
    };
  }
}
