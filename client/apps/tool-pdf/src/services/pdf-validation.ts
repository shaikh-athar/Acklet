// apps/tool-pdf/src/services/pdf-validation.ts
import { PDFDocument } from 'pdf-lib';
import { formatBytes, hasPdfMagicBytes, parsePageRanges } from '@acklet/shared';
import { PDF_TOOL_LIMITS } from '../config/pdf-tools.config';

export interface ValidatedPdfEntry {
  id: string;
  file: File;
  bytes: Uint8Array;
  name: string;
  sizeBytes: number;
  sizeLabel: string;
  pageCount: number;
}

export interface PdfBatchValidationResult {
  valid: ValidatedPdfEntry[];
  errors: string[];
}

function readBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer().then(buf => new Uint8Array(buf));
  }
  return new Response(file).arrayBuffer().then(buf => new Uint8Array(buf));
}

function containsEncryptDictionary(bytes: Uint8Array): boolean {
  const snippetLen = Math.min(bytes.length, 65536);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, snippetLen));
  const tailStart = Math.max(0, bytes.length - 65536);
  const tail = new TextDecoder('latin1').decode(bytes.subarray(tailStart));
  return head.includes('/Encrypt') || tail.includes('/Encrypt');
}

/**
 * Validates one PDF against extension/magic bytes, configured size limit,
 * encryption status, corruption checks, and configured page-count limit.
 */
export async function validateSinglePdfFile(file: File): Promise<ValidatedPdfEntry> {
  const isPdfName = file.name.toLowerCase().endsWith('.pdf');
  const isPdfMime = !file.type || file.type === 'application/pdf';
  if (!isPdfName && !isPdfMime) {
    throw new Error(`"${file.name}" is not a PDF file.`);
  }

  if (file.size === 0) {
    throw new Error(`"${file.name}" is empty.`);
  }

  if (file.size > PDF_TOOL_LIMITS.maxFileSizeBytes) {
    throw new Error(
      `"${file.name}" exceeds the ${PDF_TOOL_LIMITS.maxFileSizeMb} MB file size limit.`
    );
  }

  const bytes = await readBytes(file);
  if (!hasPdfMagicBytes(bytes)) {
    throw new Error(`"${file.name}" does not have a valid PDF signature.`);
  }

  if (containsEncryptDictionary(bytes)) {
    throw new Error(`"${file.name}" is password-protected (encrypted PDF).`);
  }

  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('encrypt')) {
      throw new Error(`"${file.name}" is password-protected (encrypted PDF).`);
    }
    throw new Error(`"${file.name}" is corrupted or unreadable.`);
  }

  const pageCount = doc.getPageCount();
  if (pageCount < 1) {
    throw new Error(`"${file.name}" has no pages.`);
  }
  if (pageCount > PDF_TOOL_LIMITS.maxPages) {
    throw new Error(
      `"${file.name}" has ${pageCount} pages, which exceeds the ${PDF_TOOL_LIMITS.maxPages}-page limit.`
    );
  }

  return {
    id: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
    file,
    bytes,
    name: file.name,
    sizeBytes: file.size,
    sizeLabel: formatBytes(file.size),
    pageCount
  };
}

/**
 * Validates an incoming batch of files with configurable max-file count.
 */
export async function validatePdfFiles(
  files: readonly File[],
  existingCount = 0,
  maxFiles = PDF_TOOL_LIMITS.maxFiles
): Promise<PdfBatchValidationResult> {
  const valid: ValidatedPdfEntry[] = [];
  const errors: string[] = [];

  for (const file of files) {
    if (existingCount + valid.length >= maxFiles) {
      errors.push(`Maximum of ${maxFiles} files allowed.`);
      break;
    }
    try {
      const entry = await validateSinglePdfFile(file);
      valid.push(entry);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `Unable to load "${file.name}".`);
    }
  }

  return { valid, errors };
}

/**
 * Validates a page range expression (e.g. "1-3, 5, 8-10") against a document page count.
 */
export function validateSplitRangeExpression(expression: string, totalPages: number): string | null {
  const parsed = parsePageRanges(expression, totalPages);
  return parsed.valid ? null : (parsed.error || 'Invalid page range.');
}

/**
 * Validates the N-page interval against total page count.
 */
export function validateSplitInterval(everyN: number, totalPages: number): string | null {
  if (!Number.isInteger(everyN) || everyN < 1) {
    return 'Enter a whole number of pages (1 or more).';
  }
  if (totalPages > 0 && everyN > totalPages) {
    return `Interval must be between 1 and ${totalPages} pages.`;
  }
  return null;
}

const DISALLOWED_OUTPUT_FILENAME_CHARS = /[\\/:*?"<>|\x00-\x1F]/g;
const MAX_OUTPUT_FILENAME_LENGTH = 100;

/**
 * Removes trailing ".pdf" / ".zip" extension (case-insensitive) for base-name editing.
 */
export function stripOutputExtension(rawName: string, extension: 'pdf' | 'zip' = 'pdf'): string {
  const extPattern = extension === 'zip' ? /\.zip$/i : /\.pdf$/i;
  return (rawName ?? '').replace(extPattern, '').trim();
}

/**
 * Sanitizes an editable output base filename and appends a constant ".pdf" or ".zip" suffix.
 */
export function sanitizeOutputFilename(
  rawName: string,
  extension: 'pdf' | 'zip' = 'pdf'
): { filename: string; error: string | null } {
  const suffix = `.${extension}`;
  const cleaned = (rawName ?? '').replace(DISALLOWED_OUTPUT_FILENAME_CHARS, '').trim();
  const baseWithoutExt = stripOutputExtension(cleaned, extension);
  if (!baseWithoutExt) {
    return { filename: '', error: 'File name cannot be empty.' };
  }

  const maxBaseLength = MAX_OUTPUT_FILENAME_LENGTH - suffix.length;
  const truncatedBase = baseWithoutExt.slice(0, maxBaseLength).trimEnd();
  if (!truncatedBase) {
    return { filename: '', error: 'File name cannot be empty.' };
  }

  return {
    filename: `${truncatedBase}${suffix}`,
    error: null
  };
}
