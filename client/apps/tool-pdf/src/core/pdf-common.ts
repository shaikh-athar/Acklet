// apps/tool-pdf/src/core/pdf-common.ts
import { PDFDocument, degrees } from 'pdf-lib';
import { formatBytes, hasPdfMagicBytes, parsePageRanges, validateFileSize } from '@acklet/shared';

export const PDF_MAX_FILE_SIZE_MB = 50;
export const PDF_MAX_FILE_SIZE_BYTES = PDF_MAX_FILE_SIZE_MB * 1024 * 1024;
export const PDF_MAX_PAGES = 500;
export const PDF_MAX_MERGE_FILES = 30;

export type PdfPageRotationDelta = 0 | 90 | 180 | 270;

export interface PdfPagePlanEntry {
  sourcePageIndex: number;
  rotation: PdfPageRotationDelta;
  deleted: boolean;
  isBlankDetected?: boolean;
  keepBlankOverride?: boolean;
}

export function isEntryExcludedByBlankFilter(
  entry: PdfPagePlanEntry,
  excludeBlankPages: boolean
): boolean {
  return Boolean(excludeBlankPages && entry.isBlankDetected && !entry.keepBlankOverride);
}

export function isEntryInactiveInOutput(
  entry: PdfPagePlanEntry,
  excludeBlankPages: boolean = false
): boolean {
  return entry.deleted || isEntryExcludedByBlankFilter(entry, excludeBlankPages);
}

export function countBlankExcludedPages(
  pagePlan: readonly PdfPagePlanEntry[] | undefined,
  excludeBlankPages: boolean = false
): number {
  if (!excludeBlankPages || !pagePlan?.length) return 0;
  let count = 0;
  for (const entry of pagePlan) {
    if (!entry.deleted && isEntryExcludedByBlankFilter(entry, true)) {
      count++;
    }
  }
  return count;
}

export interface PageEditMap {
  excludedPages?: number[];
  pageRotations?: Record<number, number>;
}

export function normalizeRotationDelta(angle: number): PdfPageRotationDelta {
  const mod = ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  if (mod === 90 || mod === 180 || mod === 270) return mod;
  return 0;
}

export function createDefaultPagePlan(totalPages: number): PdfPagePlanEntry[] {
  return Array.from({ length: Math.max(0, totalPages) }, (_, idx) => ({
    sourcePageIndex: idx + 1,
    rotation: 0,
    deleted: false
  }));
}

export interface PdfPageEditSummary {
  edited: boolean;
  activeCount: number;
  totalPages: number;
  deletedCount: number;
  blankExcludedCount: number;
  rotatedCount: number;
  reordered: boolean;
  detailLabel: string;
}

export function hasPagePlanEdits(
  totalPages: number,
  pagePlan?: readonly PdfPagePlanEntry[]
): boolean {
  if (!pagePlan || pagePlan.length === 0) return false;
  if (pagePlan.length !== totalPages) return true;
  for (let i = 0; i < totalPages; i++) {
    const entry = pagePlan[i];
    if (entry.deleted || entry.rotation !== 0 || entry.sourcePageIndex !== i + 1) {
      return true;
    }
  }
  return false;
}

export function getPagePlanEditSummary(
  totalPages: number,
  pagePlan?: readonly PdfPagePlanEntry[],
  excludeBlankPages: boolean = false
): PdfPageEditSummary {
  if (!pagePlan || pagePlan.length === 0) {
    return {
      edited: false,
      activeCount: totalPages,
      totalPages,
      deletedCount: 0,
      blankExcludedCount: 0,
      rotatedCount: 0,
      reordered: false,
      detailLabel: ''
    };
  }

  let deletedCount = 0;
  let blankExcludedCount = 0;
  let rotatedCount = 0;
  let reordered = pagePlan.length !== totalPages;

  for (let i = 0; i < pagePlan.length; i++) {
    const entry = pagePlan[i];
    if (entry.sourcePageIndex !== i + 1) {
      reordered = true;
    }
    if (entry.deleted) {
      deletedCount++;
    } else if (isEntryExcludedByBlankFilter(entry, excludeBlankPages)) {
      blankExcludedCount++;
    } else if (entry.rotation !== 0) {
      rotatedCount++;
    }
  }

  const activeCount = Math.max(0, pagePlan.length - deletedCount - blankExcludedCount);
  const edited = deletedCount > 0 || rotatedCount > 0 || reordered || blankExcludedCount > 0;

  const parts: string[] = [];
  if (deletedCount > 0) parts.push(`${deletedCount} removed`);
  if (blankExcludedCount > 0) parts.push(`${blankExcludedCount} blank skipped`);
  if (rotatedCount > 0) parts.push(`${rotatedCount} rotated`);
  if (reordered) parts.push('reordered');

  return {
    edited,
    activeCount,
    totalPages,
    deletedCount,
    blankExcludedCount,
    rotatedCount,
    reordered,
    detailLabel: parts.join(' · ')
  };
}

export function getActivePageCount(
  totalPages: number,
  pagePlan?: readonly PdfPagePlanEntry[],
  excludeBlankPages: boolean = false
): number {
  if (!pagePlan || pagePlan.length === 0) return totalPages;
  return pagePlan.filter(e => !isEntryInactiveInOutput(e, excludeBlankPages)).length;
}

export function resolveActivePagePlanEntries(
  totalPages: number,
  pagePlan?: readonly PdfPagePlanEntry[],
  excludedPages?: readonly number[],
  pageRotations?: Record<number, number>,
  excludeBlankPages: boolean = false
): Array<{ sourcePageIndex: number; rotation: PdfPageRotationDelta }> {
  if (pagePlan && pagePlan.length > 0) {
    return pagePlan
      .filter(
        (entry) =>
          !isEntryInactiveInOutput(entry, excludeBlankPages) &&
          entry.sourcePageIndex >= 1 &&
          entry.sourcePageIndex <= totalPages
      )
      .map((entry) => ({
        sourcePageIndex: entry.sourcePageIndex,
        rotation: normalizeRotationDelta(entry.rotation)
      }));
  }

  const excluded = new Set(excludedPages ?? []);
  const rotations = pageRotations ?? {};
  const resolved: Array<{ sourcePageIndex: number; rotation: PdfPageRotationDelta }> = [];
  for (let p = 1; p <= totalPages; p++) {
    if (!excluded.has(p)) {
      resolved.push({
        sourcePageIndex: p,
        rotation: normalizeRotationDelta(rotations[p] || 0)
      });
    }
  }
  return resolved;
}

export async function copyPlannedPages(
  targetDoc: PDFDocument,
  sourceDoc: PDFDocument,
  entries: readonly { sourcePageIndex: number; rotation: PdfPageRotationDelta }[]
): Promise<void> {
  if (entries.length === 0) return;
  const zeroIndices = entries.map((e) => e.sourcePageIndex - 1);
  const copied = await targetDoc.copyPages(sourceDoc, zeroIndices);
  for (let i = 0; i < copied.length; i++) {
    const page = copied[i];
    const rotDelta = entries[i].rotation;
    if (rotDelta !== 0) {
      const baseAngle = page.getRotation().angle;
      page.setRotation(degrees((baseAngle + rotDelta) % 360));
    }
    targetDoc.addPage(page);
  }
}

/**
 * Formats an array of 1-based page numbers into compact range notation (e.g., "1-3, 5").
 */
export function formatPageNumbersToRange(pageNumbers: Iterable<number>): string {
  const uniqueSorted = Array.from(
    new Set(Array.from(pageNumbers).filter((n) => Number.isInteger(n) && n >= 1))
  ).sort((a, b) => a - b);

  if (uniqueSorted.length === 0) return '';

  const parts: string[] = [];
  let start = uniqueSorted[0];
  let end = uniqueSorted[0];

  for (let i = 1; i < uniqueSorted.length; i++) {
    const curr = uniqueSorted[i];
    if (curr === end + 1) {
      end = curr;
    } else {
      parts.push(start === end ? `${start}` : `${start}-${end}`);
      start = curr;
      end = curr;
    }
  }
  parts.push(start === end ? `${start}` : `${start}-${end}`);
  return parts.join(', ');
}

/**
 * Converts a page range string into a Set of 1-based page numbers bounded by maxPages.
 */
export function parseRangeToSelectedSet(rangeText: string, maxPages: number): Set<number> {
  const clean = (rangeText ?? '').trim();
  if (!clean || maxPages < 1) return new Set();
  const parsed = parsePageRanges(clean, maxPages);
  if (!parsed.valid) return new Set();
  return new Set(parsed.pages);
}

/**
 * Applies single click toggle or Shift+click contiguous range selection.
 */
export function applyPageToggleSelection(
  currentSelected: ReadonlySet<number>,
  targetPage: number,
  shiftKey: boolean,
  anchorPage: number | null,
  maxPage: number
): { selected: Set<number>; nextAnchor: number } {
  const next = new Set(currentSelected);
  if (targetPage < 1 || targetPage > maxPage) {
    return { selected: next, nextAnchor: anchorPage ?? targetPage };
  }

  if (shiftKey && anchorPage !== null && anchorPage >= 1 && anchorPage <= maxPage) {
    const lo = Math.min(anchorPage, targetPage);
    const hi = Math.max(anchorPage, targetPage);
    for (let p = lo; p <= hi; p++) {
      next.add(p);
    }
    return { selected: next, nextAnchor: anchorPage };
  }

  if (next.has(targetPage)) {
    next.delete(targetPage);
  } else {
    next.add(targetPage);
  }
  return { selected: next, nextAnchor: targetPage };
}

export function applyMetadataPolicy(
  targetDoc: PDFDocument,
  sourceDoc: PDFDocument | null,
  preserveMetadata: boolean
): void {
  if (!preserveMetadata) {
    targetDoc.setTitle('');
    targetDoc.setAuthor('');
    targetDoc.setSubject('');
    targetDoc.setKeywords([]);
    targetDoc.setCreator('');
    targetDoc.setProducer('');
    return;
  }
  if (!sourceDoc) return;
  const title = sourceDoc.getTitle();
  const author = sourceDoc.getAuthor();
  const subject = sourceDoc.getSubject();
  const keywords = sourceDoc.getKeywords();
  const creator = sourceDoc.getCreator();
  const producer = sourceDoc.getProducer();

  if (title) targetDoc.setTitle(title);
  if (author) targetDoc.setAuthor(author);
  if (subject) targetDoc.setSubject(subject);
  if (keywords) targetDoc.setKeywords(keywords.split(/[;,]+/).map((k) => k.trim()).filter(Boolean));
  if (creator) targetDoc.setCreator(creator);
  if (producer) targetDoc.setProducer(producer);
}

export type PdfErrorCode =
  | 'NOT_PDF'
  | 'EMPTY_FILE'
  | 'SIZE_EXCEEDED'
  | 'PAGE_LIMIT_EXCEEDED'
  | 'ENCRYPTED_PDF'
  | 'CORRUPTED_PDF'
  | 'INVALID_INPUT'
  | 'MINIMUM_FILES'
  | 'PROCESSING_FAILED';

export class PdfOperationError extends Error {
  constructor(
    public readonly code: PdfErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'PdfOperationError';
  }
}

export interface InspectedPdf {
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
}

export function isPdfFile(file: Pick<File, 'name' | 'type'>): boolean {
  const nameLower = file.name.toLowerCase();
  const typeLower = (file.type || '').toLowerCase();
  return nameLower.endsWith('.pdf') || typeLower === 'application/pdf';
}

export function stripPdfExtension(filename: string): string {
  return filename.replace(/\.pdf$/i, '') || 'document';
}

/**
 * Loads a PDF byte buffer with pdf-lib and translates encrypted or corrupted
 * PDF failures into friendly, actionable PdfOperationError instances.
 */
export async function loadPdfDocument(
  bytes: Uint8Array,
  filename = 'document.pdf'
): Promise<PDFDocument> {
  if (!hasPdfMagicBytes(bytes)) {
    throw new PdfOperationError(
      'NOT_PDF',
      `"${filename}" is not a valid PDF file (missing %PDF header).`
    );
  }

  try {
    const doc = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      throwOnInvalidObject: true
    });
    if (doc.isEncrypted) {
      throw new PdfOperationError(
        'ENCRYPTED_PDF',
        `"${filename}" is password-protected. Unlock it before processing.`
      );
    }
    return doc;
  } catch (err) {
    if (err instanceof PdfOperationError) {
      throw err;
    }

    const msg = err instanceof Error ? err.message : String(err);
    if (/encrypt/i.test(msg)) {
      throw new PdfOperationError(
        'ENCRYPTED_PDF',
        `"${filename}" is password-protected or encrypted. Unlock it before processing.`
      );
    }

    // Fallback check: inspect with ignoreEncryption to distinguish encrypted vs corrupted
    try {
      const probe = await PDFDocument.load(bytes, { ignoreEncryption: true });
      if (probe.isEncrypted) {
        throw new PdfOperationError(
          'ENCRYPTED_PDF',
          `"${filename}" is password-protected or encrypted. Unlock it before processing.`
        );
      }
    } catch (probeErr) {
      if (probeErr instanceof PdfOperationError) {
        throw probeErr;
      }
    }

    throw new PdfOperationError(
      'CORRUPTED_PDF',
      `"${filename}" appears corrupted or unreadable and could not be opened.`
    );
  }
}

/**
 * Validates a browser File (extension/MIME, size, %PDF header, encryption, page count)
 * and returns its raw bytes and page count.
 */
export async function inspectPdfFile(
  file: File,
  maxPages = PDF_MAX_PAGES,
  maxBytes = PDF_MAX_FILE_SIZE_BYTES
): Promise<InspectedPdf> {
  if (!isPdfFile(file)) {
    throw new PdfOperationError(
      'NOT_PDF',
      `"${file.name}" is not a PDF file. Only .pdf files are supported.`
    );
  }

  const sizeCheck = validateFileSize(file, maxBytes);
  if (!sizeCheck.valid) {
    throw new PdfOperationError(
      file.size <= 0 ? 'EMPTY_FILE' : 'SIZE_EXCEEDED',
      sizeCheck.error || `"${file.name}" exceeds the ${formatBytes(maxBytes, 0)} size limit.`
    );
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const doc = await loadPdfDocument(bytes, file.name);
  const pageCount = doc.getPageCount();

  if (pageCount < 1) {
    throw new PdfOperationError(
      'CORRUPTED_PDF',
      `"${file.name}" contains 0 pages.`
    );
  }

  if (pageCount > maxPages) {
    throw new PdfOperationError(
      'PAGE_LIMIT_EXCEEDED',
      `"${file.name}" has ${pageCount} pages, which exceeds the ${maxPages}-page limit.`
    );
  }

  return {
    name: file.name,
    sizeBytes: file.size,
    pageCount,
    bytes
  };
}
