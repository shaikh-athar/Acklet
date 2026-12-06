// apps/tool-pdf/src/core/merge.ts
import { PDFDocument, degrees } from 'pdf-lib';
import {
  PDF_MAX_MERGE_FILES,
  PDF_MAX_PAGES,
  PdfOperationError,
  applyMetadataPolicy,
  loadPdfDocument
} from './pdf-common';
import { encryptPdfBytes } from './pdf-crypto';

export interface MergePdfInput {
  name: string;
  bytes: Uint8Array;
  excludedPages?: number[];
  pageRotations?: Record<number, number>;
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
  onProgress?: (percent: number, statusLabel: string) => void;
}

export interface MergePdfResult {
  bytes: Uint8Array;
  blob: Blob;
  filename: string;
  pageCount: number;
  sizeBytes: number;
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
  const onProgress = options.onProgress;
  onProgress?.(5, 'Preparing documents...');

  const mergedDoc = await PDFDocument.create();
  let firstSourceDoc: PDFDocument | null = null;
  let totalPages = 0;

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
      if (!slice.pageNumbers.length) {
        throw new PdfOperationError('INVALID_INPUT', `Select pages for "${item.name}".`);
      }
      for (const p of slice.pageNumbers) {
        if (p < 1 || p > srcPageCount) {
          throw new PdfOperationError(
            'INVALID_INPUT',
            `File ${slice.sourceIndex + 1} has ${srcPageCount} ${srcPageCount === 1 ? 'page' : 'pages'}.`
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

      const copiedPages = await mergedDoc.copyPages(
        srcDoc,
        slice.pageNumbers.map(p => p - 1)
      );
      for (const page of copiedPages) {
        mergedDoc.addPage(page);
      }
    }
  } else {
    for (let i = 0; i < inputs.length; i++) {
      const item = inputs[i];
      const progressBase = 10 + Math.round((i / inputs.length) * 70);
      onProgress?.(progressBase, `Merging ${item.name} (${i + 1}/${inputs.length})...`);

      const srcDoc = await loadPdfDocument(item.bytes, item.name);
      if (!firstSourceDoc) firstSourceDoc = srcDoc;

      const excluded = new Set(item.excludedPages ?? []);
      const rotations = item.pageRotations ?? {};
      const includedIndices = srcDoc
        .getPageIndices()
        .filter((zeroIdx) => !excluded.has(zeroIdx + 1));

      if (includedIndices.length === 0) {
        throw new PdfOperationError(
          'INVALID_INPUT',
          `All pages were removed from "${item.name}". Remove the file or keep at least 1 page.`
        );
      }

      totalPages += includedIndices.length;
      if (totalPages > maxPages) {
        throw new PdfOperationError(
          'PAGE_LIMIT_EXCEEDED',
          `Combined page count (${totalPages}) exceeds the ${maxPages}-page limit.`
        );
      }

      const copiedPages = await mergedDoc.copyPages(srcDoc, includedIndices);
      for (let j = 0; j < copiedPages.length; j++) {
        const page = copiedPages[j];
        const oneBasedPage = includedIndices[j] + 1;
        const rotDelta = rotations[oneBasedPage] || 0;
        if (rotDelta !== 0) {
          const currentAngle = page.getRotation().angle;
          page.setRotation(degrees((currentAngle + rotDelta) % 360));
        }
        mergedDoc.addPage(page);
      }
    }
  }

  applyMetadataPolicy(mergedDoc, firstSourceDoc, preserveMetadata);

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
    sizeBytes: mergedBytes.byteLength
  };
}
