// apps/tool-pdf/src/core/split.ts
import { PDFDocument } from 'pdf-lib';
import { ZipDownloadItem, createZipBlob, parsePageRanges } from '@acklet/shared';
import {
  PDF_MAX_PAGES,
  PdfOperationError,
  PdfPagePlanEntry,
  PdfPageRotationDelta,
  applyMetadataPolicy,
  copyPlannedPages,
  countBlankExcludedPages,
  loadPdfDocument,
  resolveActivePagePlanEntries,
  stripPdfExtension
} from './pdf-common';
import { encryptPdfBytes } from './pdf-crypto';
import { PdfOutputMarksOptions, applyOutputMarksToPdf } from './pdf-output-marks';

export type SplitMode = 'range' | 'every-n' | 'each-page';

export interface SplitPdfInput {
  name: string;
  bytes: Uint8Array;
  mode: SplitMode;
  pageRange?: string;
  everyN?: number;
  excludedPages?: number[];
  pageRotations?: Record<number, number>;
  pagePlan?: readonly PdfPagePlanEntry[];
  preserveMetadata?: boolean;
  outputPassword?: string;
  outputMarks?: Partial<PdfOutputMarksOptions>;
  removeBlankPages?: boolean;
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
  removedBlankCount: number;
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
  const excludeBlankPages = Boolean(input.removeBlankPages);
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

  const activeEntries = resolveActivePagePlanEntries(
    totalPages,
    input.pagePlan,
    input.excludedPages,
    input.pageRotations,
    excludeBlankPages
  );
  const removedBlankCount = countBlankExcludedPages(input.pagePlan, excludeBlankPages);

  if (activeEntries.length === 0) {
    throw new PdfOperationError('INVALID_INPUT', 'At least 1 page must remain to split.');
  }

  const baseName = stripPdfExtension(input.name);
  const pageGroups: Array<{
    entries: Array<{ sourcePageIndex: number; rotation: PdfPageRotationDelta }>;
    label: string;
    suffix: string;
  }> = [];

  if (input.mode === 'range') {
    const parsed = parsePageRanges(input.pageRange || '', activeEntries.length);
    if (!parsed.valid) {
      throw new PdfOperationError('INVALID_INPUT', parsed.error || 'Invalid page range.');
    }
    const editedNums = parsed.groups.flat();
    if (editedNums.length === 0) {
      throw new PdfOperationError('INVALID_INPUT', 'Select at least 1 page to split.');
    }
    pageGroups.push({
      entries: editedNums.map((editedNum) => activeEntries[editedNum - 1]),
      label: input.pageRange!.trim(),
      suffix: 'extracted'
    });
  } else if (input.mode === 'every-n') {
    const step = Math.floor(Number(input.everyN));
    if (!Number.isFinite(step) || step < 1) {
      throw new PdfOperationError('INVALID_INPUT', 'Pages per split must be 1 or greater.');
    }
    if (step > activeEntries.length) {
      throw new PdfOperationError(
        'INVALID_INPUT',
        `Split interval (${step}) cannot exceed the ${activeEntries.length} active ${activeEntries.length === 1 ? 'page' : 'pages'}.`
      );
    }
    for (let idx = 0; idx < activeEntries.length; idx += step) {
      const chunk = activeEntries.slice(idx, idx + step);
      const first = idx + 1;
      const last = idx + chunk.length;
      pageGroups.push({
        entries: chunk,
        label: first === last ? `Page ${first}` : `Pages ${first}-${last}`,
        suffix: first === last ? `page-${first}` : `pages-${first}-${last}`
      });
    }
  } else if (input.mode === 'each-page') {
    const padWidth = String(activeEntries.length).length;
    for (let idx = 0; idx < activeEntries.length; idx++) {
      const editedNum = idx + 1;
      pageGroups.push({
        entries: [activeEntries[idx]],
        label: `Page ${editedNum}`,
        suffix: `page-${String(editedNum).padStart(padWidth, '0')}`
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
    await copyPlannedPages(outDoc, srcDoc, group.entries);

    applyMetadataPolicy(outDoc, srcDoc, preserveMetadata);

    if (input.outputMarks) {
      await applyOutputMarksToPdf(outDoc, input.outputMarks);
    }

    let bytes = await outDoc.save({ useObjectStreams: true });
    if (input.outputPassword?.trim()) {
      bytes = await encryptPdfBytes(bytes, input.outputPassword.trim());
    }

    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    outputs.push({
      filename: `${baseName}-${group.suffix}.pdf`,
      bytes,
      blob,
      pageCount: group.entries.length,
      pageRangeLabel: group.label
    });
    totalOutputPages += group.entries.length;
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
      totalOutputPages,
      removedBlankCount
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
    totalOutputPages,
    removedBlankCount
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
