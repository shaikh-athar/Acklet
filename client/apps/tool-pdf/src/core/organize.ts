// apps/tool-pdf/src/core/organize.ts
import { PDFDocument } from 'pdf-lib';
import {
  PDF_MAX_PAGES,
  PdfOperationError,
  PdfPagePlanEntry,
  applyMetadataPolicy,
  copyPlannedPages,
  getPagePlanEditSummary,
  loadPdfDocument,
  resolveActivePagePlanEntries
} from './pdf-common';

export interface OrganizePdfInput {
  name: string;
  bytes: Uint8Array;
}

export interface OrganizePdfOptions {
  outputFilename?: string;
  maxPages?: number;
  preserveMetadata?: boolean;
  onProgress?: (percent: number, statusLabel: string) => void;
}

export interface OrganizePdfResult {
  bytes: Uint8Array;
  blob: Blob;
  filename: string;
  pageCount: number;
  originalPageCount: number;
  sizeBytes: number;
  deletedCount: number;
  rotatedCount: number;
  reordered: boolean;
  summaryLabel: string;
}

/**
 * Organizes a single PDF in browser memory using a non-destructive page plan:
 * copies active pages in plan order, skips deleted pages, applies per-page rotation
 * on copied pages only, and saves with object streams enabled.
 */
export async function organizePdf(
  input: OrganizePdfInput,
  plan: readonly PdfPagePlanEntry[],
  options: OrganizePdfOptions = {}
): Promise<OrganizePdfResult> {
  if (!input?.bytes || input.bytes.byteLength === 0) {
    throw new PdfOperationError('EMPTY_FILE', 'Add a valid PDF file to organize.');
  }

  const maxPages = options.maxPages ?? PDF_MAX_PAGES;
  const preserveMetadata = options.preserveMetadata ?? true;
  const onProgress = options.onProgress;

  onProgress?.(10, 'Reading PDF...');
  const srcDoc = await loadPdfDocument(input.bytes, input.name);
  const originalPageCount = srcDoc.getPageCount();

  if (originalPageCount < 1) {
    throw new PdfOperationError('CORRUPTED_PDF', `"${input.name}" has no pages.`);
  }
  if (originalPageCount > maxPages) {
    throw new PdfOperationError(
      'PAGE_LIMIT_EXCEEDED',
      `"${input.name}" has ${originalPageCount} pages, which exceeds the ${maxPages}-page limit.`
    );
  }

  const activeEntries = resolveActivePagePlanEntries(
    originalPageCount,
    plan,
    undefined,
    undefined,
    false
  );

  if (activeEntries.length === 0) {
    throw new PdfOperationError('INVALID_INPUT', 'At least 1 page must remain.');
  }

  onProgress?.(45, 'Reordering and rotating pages...');
  const outDoc = await PDFDocument.create();
  await copyPlannedPages(outDoc, srcDoc, activeEntries);

  applyMetadataPolicy(outDoc, srcDoc, preserveMetadata);

  onProgress?.(82, 'Writing organized PDF...');
  const organizedBytes = await outDoc.save({ useObjectStreams: true });
  const filename = (options.outputFilename?.trim() || 'organized.pdf').replace(/(\.pdf)?$/i, '.pdf');
  const blob = new Blob([new Uint8Array(organizedBytes)], { type: 'application/pdf' });

  const summary = getPagePlanEditSummary(originalPageCount, plan, false);
  const summaryParts: string[] = [];
  if (summary.reordered) summaryParts.push('reordered');
  if (summary.rotatedCount > 0) summaryParts.push(`${summary.rotatedCount} rotated`);
  if (summary.deletedCount > 0) summaryParts.push(`${summary.deletedCount} deleted`);

  onProgress?.(100, 'Organize complete');

  return {
    bytes: organizedBytes,
    blob,
    filename,
    pageCount: activeEntries.length,
    originalPageCount,
    sizeBytes: organizedBytes.byteLength,
    deletedCount: summary.deletedCount,
    rotatedCount: summary.rotatedCount,
    reordered: summary.reordered,
    summaryLabel: summaryParts.join(' · ')
  };
}
