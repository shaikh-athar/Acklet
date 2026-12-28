// apps/tool-pdf/src/core/compress.ts
import { PDFDocument } from 'pdf-lib';
import { createZipBlob } from '@acklet/shared';
import {
  PDF_MAX_PAGES,
  PdfOperationError,
  applyMetadataPolicy,
  loadPdfDocument,
  stripPdfExtension
} from './pdf-common';
import { encryptPdfBytes } from './pdf-crypto';
import { canRenderCanvas, getPdfJs } from './pdfjs-loader';

export type CompressionLevel = 'low' | 'medium' | 'high';

export interface CompressPdfInput {
  name: string;
  bytes: Uint8Array;
  level: CompressionLevel;
  targetSizeBytes?: number;
  preserveMetadata?: boolean;
  outputPassword?: string;
  maxPages?: number;
  onProgress?: (percent: number, statusLabel: string) => void;
}

export interface CompressPdfResult {
  filename: string;
  blob: Blob;
  bytes: Uint8Array;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  savedBytes: number;
  savedPercent: number;
  pageCount: number;
  level: CompressionLevel;
  usedOriginalFallback: boolean;
  targetMet?: boolean;
  targetSizeBytes?: number;
  strategyLabel: string;
  notice?: string;
}

export interface BatchCompressPdfResult {
  results: CompressPdfResult[];
  totalOriginalBytes: number;
  totalCompressedBytes: number;
  savedBytes: number;
  savedPercent: number;
  isZip: boolean;
  downloadFilename: string;
  downloadBlob: Blob;
}

interface RasterPreset {
  scale: number;
  jpegQuality: number;
}

const RASTER_PRESETS: Record<'medium' | 'high', RasterPreset> = {
  medium: { scale: 1.25, jpegQuality: 0.68 },
  high: { scale: 0.95, jpegQuality: 0.45 }
};

const TARGET_SIZE_PASSES: RasterPreset[] = [
  { scale: 1.35, jpegQuality: 0.78 },
  { scale: 1.15, jpegQuality: 0.62 },
  { scale: 0.95, jpegQuality: 0.48 },
  { scale: 0.80, jpegQuality: 0.34 },
  { scale: 0.65, jpegQuality: 0.24 }
];

async function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          resolve(null);
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/jpeg',
      quality
    );
  });
}

async function compressViaRasterization(
  srcBytes: Uint8Array,
  preset: RasterPreset,
  preserveMetadata: boolean,
  sourceDoc: PDFDocument,
  onProgress?: (percent: number, statusLabel: string) => void
): Promise<Uint8Array | null> {
  if (!canRenderCanvas()) return null;

  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(srcBytes),
    useWorkerFetch: false
  });
  const pdfDoc = await loadingTask.promise;

  try {
    const outDoc = await PDFDocument.create();
    const numPages = pdfDoc.numPages;

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const pct = 20 + Math.round((pageNum / numPages) * 60);
      onProgress?.(pct, `Optimizing page ${pageNum} of ${numPages}...`);

      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const renderViewport = page.getViewport({ scale: preset.scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport: renderViewport,
        canvas
      }).promise;

      const jpegBytes = await canvasToJpegBytes(canvas, preset.jpegQuality);
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      if (!jpegBytes) return null;

      const embedded = await outDoc.embedJpg(jpegBytes);
      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height
      });
    }

    applyMetadataPolicy(outDoc, sourceDoc, preserveMetadata);
    return await outDoc.save({ useObjectStreams: true });
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}

/**
 * Compresses a PDF in the browser with preset levels (low/medium/high)
 * or automatic multi-pass quality adjustment toward a target byte size.
 */
export async function compressPdf(input: CompressPdfInput): Promise<CompressPdfResult> {
  const maxPages = input.maxPages ?? PDF_MAX_PAGES;
  const onProgress = input.onProgress;
  const originalSizeBytes = input.bytes.byteLength;
  const preserveMetadata = input.preserveMetadata ?? input.level === 'low';

  onProgress?.(5, 'Inspecting PDF...');
  const srcDoc = await loadPdfDocument(input.bytes, input.name);
  const pageCount = srcDoc.getPageCount();

  if (pageCount < 1) {
    throw new PdfOperationError('CORRUPTED_PDF', `"${input.name}" has no pages.`);
  }
  if (pageCount > maxPages) {
    throw new PdfOperationError(
      'PAGE_LIMIT_EXCEEDED',
      `"${input.name}" has ${pageCount} pages, which exceeds the ${maxPages}-page limit.`
    );
  }

  onProgress?.(15, 'Applying structural stream compression...');
  const repackDoc = await PDFDocument.create();
  const copied = await repackDoc.copyPages(srcDoc, srcDoc.getPageIndices());
  for (const page of copied) {
    repackDoc.addPage(page);
  }
  applyMetadataPolicy(repackDoc, srcDoc, preserveMetadata);
  const repackedBytes = await repackDoc.save({ useObjectStreams: true });

  let bestBytes: Uint8Array = repackedBytes;
  let strategyLabel = 'Lossless stream optimization';
  let targetMet: boolean | undefined;

  if (input.targetSizeBytes && input.targetSizeBytes > 0) {
    const target = input.targetSizeBytes;
    if (bestBytes.byteLength <= target) {
      targetMet = true;
    } else if (canRenderCanvas()) {
      for (let i = 0; i < TARGET_SIZE_PASSES.length; i++) {
        const pass = TARGET_SIZE_PASSES[i];
        onProgress?.(
          25 + Math.round((i / TARGET_SIZE_PASSES.length) * 60),
          `Targeting size (pass ${i + 1}/${TARGET_SIZE_PASSES.length})...`
        );
        try {
          const candidate = await compressViaRasterization(
            input.bytes,
            pass,
            preserveMetadata,
            srcDoc
          );
          if (candidate && candidate.byteLength < bestBytes.byteLength) {
            bestBytes = candidate;
            strategyLabel = `Target-size optimization (${Math.round(pass.jpegQuality * 100)}% quality)`;
          }
          if (candidate && candidate.byteLength <= target) {
            targetMet = true;
            break;
          }
        } catch {
          // Continue to next pass
        }
      }
      if (targetMet === undefined) {
        targetMet = bestBytes.byteLength <= target;
      }
    } else {
      targetMet = bestBytes.byteLength <= target;
    }
  } else if (input.level === 'medium' || input.level === 'high') {
    try {
      const rasterBytes = await compressViaRasterization(
        input.bytes,
        RASTER_PRESETS[input.level],
        preserveMetadata,
        srcDoc,
        onProgress
      );
      if (rasterBytes && rasterBytes.byteLength < bestBytes.byteLength) {
        bestBytes = rasterBytes;
        strategyLabel =
          input.level === 'high'
            ? 'High compression (compact page re-encoding)'
            : 'Balanced compression (page re-encoding)';
      }
    } catch {
      // Keep structural repacked result
    }
  }

  const baseName = stripPdfExtension(input.name);
  const outFilename = `${baseName}-compressed.pdf`;

  const password = input.outputPassword?.trim();
  if (bestBytes.byteLength >= originalSizeBytes && !password) {
    onProgress?.(100, 'Complete');
    const originalCopy = new Uint8Array(input.bytes);
    return {
      filename: input.name,
      blob: new Blob([originalCopy], { type: 'application/pdf' }),
      bytes: originalCopy,
      originalSizeBytes,
      compressedSizeBytes: originalSizeBytes,
      savedBytes: 0,
      savedPercent: 0,
      pageCount,
      level: input.level,
      usedOriginalFallback: true,
      targetMet,
      targetSizeBytes: input.targetSizeBytes,
      strategyLabel,
      notice: 'This PDF is already compact—compressing it made the file larger, so we kept your original file.'
    };
  }

  let finalBytes = bestBytes.byteLength >= originalSizeBytes ? new Uint8Array(input.bytes) : bestBytes;
  const usedFallback = bestBytes.byteLength >= originalSizeBytes;
  if (password) {
    onProgress?.(92, 'Encrypting PDF...');
    finalBytes = await encryptPdfBytes(finalBytes, password);
  }

  const savedBytes = Math.max(0, originalSizeBytes - finalBytes.byteLength);
  const savedPercent = savedBytes > 0 ? Math.max(1, Math.round((savedBytes / originalSizeBytes) * 100)) : 0;

  let notice: string | undefined;
  if (usedFallback) {
    notice = password
      ? 'Original quality preserved and password-protected.'
      : 'This PDF is already compact—we kept your original file.';
  } else if (input.targetSizeBytes && targetMet === false) {
    notice = 'Reached smallest achievable size in the browser, though above your target size.';
  }

  onProgress?.(100, 'Compression complete');
  return {
    filename: usedFallback && !password ? input.name : outFilename,
    blob: new Blob([new Uint8Array(finalBytes)], { type: 'application/pdf' }),
    bytes: finalBytes,
    originalSizeBytes,
    compressedSizeBytes: finalBytes.byteLength,
    savedBytes,
    savedPercent,
    pageCount,
    level: input.level,
    usedOriginalFallback: usedFallback,
    targetMet,
    targetSizeBytes: input.targetSizeBytes,
    strategyLabel,
    notice
  };
}

/**
 * Compresses multiple PDFs in a single batch, returning per-file stats and a ZIP archive
 * when 2 or more PDFs are processed.
 */
export async function compressBatchPdfs(
  inputs: CompressPdfInput[],
  onProgress?: (percent: number, statusLabel: string) => void
): Promise<BatchCompressPdfResult> {
  if (!inputs.length) {
    throw new PdfOperationError('INVALID_INPUT', 'Add at least 1 PDF file to compress.');
  }

  const results: CompressPdfResult[] = [];
  let totalOriginalBytes = 0;
  let totalCompressedBytes = 0;

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    const pct = Math.round((i / inputs.length) * 85);
    onProgress?.(pct, `Compressing ${item.name} (${i + 1}/${inputs.length})...`);
    const res = await compressPdf(item);
    results.push(res);
    totalOriginalBytes += res.originalSizeBytes;
    totalCompressedBytes += res.compressedSizeBytes;
  }

  const savedBytes = Math.max(0, totalOriginalBytes - totalCompressedBytes);
  const savedPercent =
    totalOriginalBytes > 0 && savedBytes > 0
      ? Math.max(1, Math.round((savedBytes / totalOriginalBytes) * 100))
      : 0;

  if (results.length === 1) {
    onProgress?.(100, 'Compression complete');
    return {
      results,
      totalOriginalBytes,
      totalCompressedBytes,
      savedBytes,
      savedPercent,
      isZip: false,
      downloadFilename: results[0].filename,
      downloadBlob: results[0].blob
    };
  }

  onProgress?.(92, 'Packaging ZIP archive...');
  const zipBlob = await createZipBlob(
    results.map((r) => ({ filename: r.filename, blob: r.blob }))
  );
  if (!zipBlob) {
    throw new PdfOperationError('PROCESSING_FAILED', 'Failed to package compressed PDFs.');
  }

  onProgress?.(100, 'Batch compression complete');
  return {
    results,
    totalOriginalBytes,
    totalCompressedBytes,
    savedBytes,
    savedPercent,
    isZip: true,
    downloadFilename: 'acklet-compressed-pdfs.zip',
    downloadBlob: zipBlob
  };
}
