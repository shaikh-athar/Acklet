// apps/tool-pdf/src/core/pdf-common.ts
import { PDFDocument } from 'pdf-lib';
import { formatBytes, hasPdfMagicBytes, validateFileSize } from '@acklet/shared';

export const PDF_MAX_FILE_SIZE_MB = 50;
export const PDF_MAX_FILE_SIZE_BYTES = PDF_MAX_FILE_SIZE_MB * 1024 * 1024;
export const PDF_MAX_PAGES = 500;
export const PDF_MAX_MERGE_FILES = 30;

export interface PageEditMap {
  excludedPages?: number[];
  pageRotations?: Record<number, number>;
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
