// apps/tool-pdf/src/core/split.ts
import { PDFDocument, degrees } from 'pdf-lib';
import { ZipDownloadItem, createZipBlob, parsePageRanges } from '@acklet/shared';
import {
  PDF_MAX_PAGES,
  PdfOperationError,
  applyMetadataPolicy,
  loadPdfDocument,
  stripPdfExtension
} from './pdf-common';
import { encryptPdfBytes } from './pdf-crypto';

export type SplitMode = 'range' | 'every-n' | 'each-page';

export interface SplitPdfInput {
  name: string;
  bytes: Uint8Array;
  mode: SplitMode;
  pageRange?: string;
  everyN?: number;
  excludedPages?: number[];
  pageRotations?: Record<number, number>;
  preserveMetadata?: boolean;
  outputPassword?: string;
  maxPages?: number;
  onProgress?: (percent: number, statusLabel: string) => void;
}

export interface SplitOutputFile {
  filename: string;
  bytes: Uint8Array;
  blob: Blob;
  pageCount: number;
  pageRangeLabel: string;
}

export interface SplitPdfResult {
  mode: SplitMode;
  isZip: boolean;
  downloadFilename: string;
  downloadBlob: Blob;
  sizeBytes: number;
  outputs: SplitOutputFile[];
  totalOutputPages: number;
}

export interface BatchSplitPdfResult {
  fileCount: number;
  totalOutputs: number;
  totalOutputPages: number;
  downloadFilename: string;
  downloadBlob: Blob;
  sizeBytes: number;
}

/**
 * Splits a single PDF by page range expression, every N pages, or into individual pages.
 * Supports pre-split page deletion/rotation, metadata policy, and optional password protection.
 */
export async function splitPdf(input: SplitPdfInput): Promise<SplitPdfResult> {
  const maxPages = input.maxPages ?? PDF_MAX_PAGES;
  const preserveMetadata = input.preserveMetadata ?? true;
  const onProgress = input.onProgress;
  onProgress?.(5, 'Reading PDF...');

  const srcDoc = await loadPdfDocument(input.bytes, input.name);
  const totalPages = srcDoc.getPageCount();

  if (totalPages < 1) {
    throw new PdfOperationError('CORRUPTED_PDF', `"${input.name}" has no pages.`);
  }
  if (totalPages > maxPages) {
    throw new PdfOperationError(
      'PAGE_LIMIT_EXCEEDED',
      `"${input.name}" has ${totalPages} pages, which exceeds the ${maxPages}-page limit.`
    );
  }

  const excludedSet = new Set(input.excludedPages ?? []);
  const rotations = input.pageRotations ?? {};
  const activePages = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (p) => !excludedSet.has(p)
  );

  if (activePages.length === 0) {
    throw new PdfOperationError('INVALID_INPUT', 'At least 1 page must remain to split.');
  }

  const baseName = stripPdfExtension(input.name);
  const pageGroups: Array<{ pages: number[]; label: string; suffix: string }> = [];

  if (input.mode === 'range') {
    const parsed = parsePageRanges(input.pageRange || '', totalPages);
    if (!parsed.valid) {
      throw new PdfOperationError('INVALID_INPUT', parsed.error || 'Invalid page range.');
    }
    const filteredPages = parsed.pages.filter((p) => !excludedSet.has(p));
    if (filteredPages.length === 0) {
      throw new PdfOperationError('INVALID_INPUT', 'Selected pages were deleted.');
    }
    pageGroups.push({
      pages: filteredPages,
      label: input.pageRange!.trim(),
      suffix: 'extracted'
    });
  } else if (input.mode === 'every-n') {
    const step = Math.floor(Number(input.everyN));
    if (!Number.isFinite(step) || step < 1) {
      throw new PdfOperationError('INVALID_INPUT', 'Pages per split must be 1 or greater.');
    }
    if (step > activePages.length) {
      throw new PdfOperationError(
        'INVALID_INPUT',
        `Split interval (${step}) cannot exceed the ${activePages.length} active ${activePages.length === 1 ? 'page' : 'pages'}.`
      );
    }
    for (let idx = 0; idx < activePages.length; idx += step) {
      const chunk = activePages.slice(idx, idx + step);
      const first = chunk[0];
      const last = chunk[chunk.length - 1];
      pageGroups.push({
        pages: chunk,
        label: first === last ? `Page ${first}` : `Pages ${first}-${last}`,
        suffix: first === last ? `page-${first}` : `pages-${first}-${last}`
      });
    }
  } else if (input.mode === 'each-page') {
    const padWidth = String(totalPages).length;
    for (const p of activePages) {
      pageGroups.push({
        pages: [p],
        label: `Page ${p}`,
        suffix: `page-${String(p).padStart(padWidth, '0')}`
      });
    }
  } else {
    throw new PdfOperationError('INVALID_INPUT', 'Unsupported split mode.');
  }

  const outputs: SplitOutputFile[] = [];
  let totalOutputPages = 0;

  for (let i = 0; i < pageGroups.length; i++) {
    const group = pageGroups[i];
    const progress = 15 + Math.round(((i + 1) / pageGroups.length) * 68);
    onProgress?.(progress, `Creating part ${i + 1} of ${pageGroups.length}...`);

    const outDoc = await PDFDocument.create();
    const zeroBasedIndices = group.pages.map((p) => p - 1);
    const copied = await outDoc.copyPages(srcDoc, zeroBasedIndices);
    for (let j = 0; j < copied.length; j++) {
      const page = copied[j];
      const oneBased = group.pages[j];
      const rotDelta = rotations[oneBased] || 0;
      if (rotDelta !== 0) {
        page.setRotation(degrees((page.getRotation().angle + rotDelta) % 360));
      }
      outDoc.addPage(page);
    }

    applyMetadataPolicy(outDoc, srcDoc, preserveMetadata);

    let bytes = await outDoc.save({ useObjectStreams: true });
    if (input.outputPassword?.trim()) {
      bytes = await encryptPdfBytes(bytes, input.outputPassword.trim());
    }

    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    outputs.push({
      filename: `${baseName}-${group.suffix}.pdf`,
      bytes,
      blob,
      pageCount: group.pages.length,
      pageRangeLabel: group.label
    });
    totalOutputPages += group.pages.length;
  }

  if (outputs.length === 1) {
    onProgress?.(100, 'Split complete');
    return {
      mode: input.mode,
      isZip: false,
      downloadFilename: outputs[0].filename,
      downloadBlob: outputs[0].blob,
      sizeBytes: outputs[0].bytes.byteLength,
      outputs,
      totalOutputPages
    };
  }

  onProgress?.(90, 'Packaging ZIP archive...');
  const zipBlob = await createZipBlob(
    outputs.map((item) => ({ filename: item.filename, blob: item.blob }))
  );

  if (!zipBlob) {
    throw new PdfOperationError('PROCESSING_FAILED', 'Failed to package split PDFs into a ZIP archive.');
  }

  onProgress?.(100, 'Split complete');
  return {
    mode: input.mode,
    isZip: true,
    downloadFilename: `${baseName}-split.zip`,
    downloadBlob: zipBlob,
    sizeBytes: zipBlob.size,
    outputs,
    totalOutputPages
  };
}

/**
 * Splits multiple PDFs in a single batch and packages all outputs into one ZIP archive.
 */
export async function splitBatchPdfs(
  inputs: SplitPdfInput[],
  onProgress?: (percent: number, statusLabel: string) => void
): Promise<BatchSplitPdfResult> {
  if (!inputs.length) {
    throw new PdfOperationError('INVALID_INPUT', 'Add at least 1 PDF file to split.');
  }

  const zipItems: ZipDownloadItem[] = [];
  let totalOutputs = 0;
  let totalOutputPages = 0;

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    const basePct = Math.round((i / inputs.length) * 85);
    onProgress?.(basePct, `Splitting ${item.name} (${i + 1}/${inputs.length})...`);
    const res = await splitPdf(item);
    const folder = stripPdfExtension(item.name);
    for (const out of res.outputs) {
      zipItems.push({ filename: out.filename, blob: out.blob, folder });
      totalOutputs++;
    }
    totalOutputPages += res.totalOutputPages;
  }

  onProgress?.(92, 'Packaging batch ZIP...');
  const zipBlob = await createZipBlob(zipItems);
  if (!zipBlob) {
    throw new PdfOperationError('PROCESSING_FAILED', 'Failed to create batch ZIP archive.');
  }

  onProgress?.(100, 'Batch split complete');
  return {
    fileCount: inputs.length,
    totalOutputs,
    totalOutputPages,
    downloadFilename: 'acklet-split-pdfs.zip',
    downloadBlob: zipBlob,
    sizeBytes: zipBlob.size
  };
}
