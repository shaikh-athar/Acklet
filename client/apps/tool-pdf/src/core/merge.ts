// apps/tool-pdf/src/core/merge.ts
import { PDFDocument } from 'pdf-lib';
import {
  PDF_MAX_MERGE_FILES,
  PDF_MAX_PAGES,
  PdfOperationError,
  PdfPagePlanEntry,
  applyMetadataPolicy,
  copyPlannedPages,
  countBlankExcludedPages,
  loadPdfDocument,
  resolveActivePagePlanEntries
} from './pdf-common';
import { encryptPdfBytes } from './pdf-crypto';
import { PdfOutputMarksOptions, applyOutputMarksToPdf } from './pdf-output-marks';

export interface MergePdfInput {
  name: string;
  bytes: Uint8Array;
  excludedPages?: number[];
  pageRotations?: Record<number, number>;
  pagePlan?: readonly PdfPagePlanEntry[];
}

export interface MergeSliceInput {
  sourceIndex: number;
  pageNumbers: number[];
}

export interface MergePdfOptions {
  outputFilename?: string;
  maxPages?: number;
  preserveMetadata?: boolean;
  outputPassword?: string;
  orderedSlices?: MergeSliceInput[];
  outputMarks?: Partial<PdfOutputMarksOptions>;
  removeBlankPages?: boolean;
  onProgress?: (percent: number, statusLabel: string) => void;
}

export interface MergePdfResult {
  bytes: Uint8Array;
  blob: Blob;
  filename: string;
  pageCount: number;
  sizeBytes: number;
  removedBlankCount: number;
}

/**
 * Merges two or more PDF byte buffers in order into a single PDF document,
 * supporting per-page exclusion/rotation, metadata policy, and optional password protection.
 */
export async function mergePdfs(
  inputs: MergePdfInput[],
  options: MergePdfOptions = {}
): Promise<MergePdfResult> {
  const orderedSlices = options.orderedSlices;
  const isCustomSliceMode = Array.isArray(orderedSlices) && orderedSlices.length > 0;

  if (!isCustomSliceMode && (!inputs || inputs.length < 2)) {
    throw new PdfOperationError(
      'MINIMUM_FILES',
      'Add at least 2 PDF files to merge.'
    );
  }
  if (!inputs || inputs.length < 1) {
    throw new PdfOperationError('MINIMUM_FILES', 'Add at least 1 PDF file to merge.');
  }

  if (inputs.length > PDF_MAX_MERGE_FILES) {
    throw new PdfOperationError(
      'INVALID_INPUT',
      `You can merge up to ${PDF_MAX_MERGE_FILES} PDF files at once.`
    );
  }

  const maxPages = options.maxPages ?? PDF_MAX_PAGES;
  const preserveMetadata = options.preserveMetadata ?? true;
  const excludeBlankPages = Boolean(options.removeBlankPages);
  const onProgress = options.onProgress;
  onProgress?.(5, 'Preparing documents...');

  const mergedDoc = await PDFDocument.create();
  let firstSourceDoc: PDFDocument | null = null;
  let totalPages = 0;
  let removedBlankCount = 0;

  if (isCustomSliceMode) {
    const docCache = new Map<number, PDFDocument>();
    for (let s = 0; s < orderedSlices!.length; s++) {
      const slice = orderedSlices![s];
      const item = inputs[slice.sourceIndex];
      if (!item) {
        throw new PdfOperationError(
          'INVALID_INPUT',
          `File ${slice.sourceIndex + 1} was not found.`
        );
      }

      const progressBase = 10 + Math.round((s / orderedSlices!.length) * 70);
      onProgress?.(progressBase, `Copying pages from ${item.name}...`);

      let srcDoc = docCache.get(slice.sourceIndex);
      if (!srcDoc) {
        srcDoc = await loadPdfDocument(item.bytes, item.name);
        docCache.set(slice.sourceIndex, srcDoc);
        if (!firstSourceDoc) firstSourceDoc = srcDoc;
      }

      const srcPageCount = srcDoc.getPageCount();
      const activeEntries = resolveActivePagePlanEntries(
        srcPageCount,
        item.pagePlan,
        item.excludedPages,
        item.pageRotations,
        excludeBlankPages
      );
      if (!docCache.has(-slice.sourceIndex - 1)) {
        docCache.set(-slice.sourceIndex - 1, srcDoc);
        removedBlankCount += countBlankExcludedPages(item.pagePlan, excludeBlankPages);
      }
      if (!activeEntries.length) {
        throw new PdfOperationError(
          'INVALID_INPUT',
          `All pages were removed from "${item.name}".`
        );
      }

      if (!slice.pageNumbers.length) {
        throw new PdfOperationError('INVALID_INPUT', `Select pages for "${item.name}".`);
      }
      for (const p of slice.pageNumbers) {
        if (p < 1 || p > activeEntries.length) {
          throw new PdfOperationError(
            'INVALID_INPUT',
            `File ${slice.sourceIndex + 1} has ${activeEntries.length} ${activeEntries.length === 1 ? 'page' : 'pages'}.`
          );
        }
      }

      totalPages += slice.pageNumbers.length;
      if (totalPages > maxPages) {
        throw new PdfOperationError(
          'PAGE_LIMIT_EXCEEDED',
          `Combined page count (${totalPages}) exceeds the ${maxPages}-page limit.`
        );
      }

      const mappedEntries = slice.pageNumbers.map(editedNum => activeEntries[editedNum - 1]);
      await copyPlannedPages(mergedDoc, srcDoc, mappedEntries);
    }
  } else {
    for (let i = 0; i < inputs.length; i++) {
      const item = inputs[i];
      const progressBase = 10 + Math.round((i / inputs.length) * 70);
      onProgress?.(progressBase, `Merging ${item.name} (${i + 1}/${inputs.length})...`);

      const srcDoc = await loadPdfDocument(item.bytes, item.name);
      if (!firstSourceDoc) firstSourceDoc = srcDoc;

      const activeEntries = resolveActivePagePlanEntries(
        srcDoc.getPageCount(),
        item.pagePlan,
        item.excludedPages,
        item.pageRotations,
        excludeBlankPages
      );
      removedBlankCount += countBlankExcludedPages(item.pagePlan, excludeBlankPages);

      if (activeEntries.length === 0) {
        throw new PdfOperationError(
          'INVALID_INPUT',
          `All pages were removed from "${item.name}". Remove the file or keep at least 1 page.`
        );
      }

      totalPages += activeEntries.length;
      if (totalPages > maxPages) {
        throw new PdfOperationError(
          'PAGE_LIMIT_EXCEEDED',
          `Combined page count (${totalPages}) exceeds the ${maxPages}-page limit.`
        );
      }

      await copyPlannedPages(mergedDoc, srcDoc, activeEntries);
    }
  }

  applyMetadataPolicy(mergedDoc, firstSourceDoc, preserveMetadata);

  if (options.outputMarks) {
    onProgress?.(82, 'Applying page marks...');
    await applyOutputMarksToPdf(mergedDoc, options.outputMarks);
  }

  onProgress?.(85, 'Writing merged PDF...');
  let mergedBytes = await mergedDoc.save({ useObjectStreams: true });

  if (options.outputPassword?.trim()) {
    onProgress?.(93, 'Encrypting PDF...');
    mergedBytes = await encryptPdfBytes(mergedBytes, options.outputPassword.trim());
  }

  const filename = (options.outputFilename?.trim() || 'merged.pdf').replace(/(\.pdf)?$/i, '.pdf');
  const blob = new Blob([new Uint8Array(mergedBytes)], { type: 'application/pdf' });

  onProgress?.(100, 'Merge complete');

  return {
    bytes: mergedBytes,
    blob,
    filename,
    pageCount: totalPages,
    sizeBytes: mergedBytes.byteLength,
    removedBlankCount
  };
}
