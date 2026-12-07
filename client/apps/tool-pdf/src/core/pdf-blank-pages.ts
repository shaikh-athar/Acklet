// apps/tool-pdf/src/core/pdf-blank-pages.ts
import { PDFDict, PDFName } from 'pdf-lib';
import { getPdfJs } from './pdfjs-loader';
import { PdfPagePlanEntry, loadPdfDocument } from './pdf-common';

export const BLANK_WHITE_RGB_THRESHOLD = 245;
export const BLANK_NEAR_WHITE_RATIO = 0.995;
export const BLANK_RENDER_TARGET_WIDTH = 100;

export interface DetectBlankPagesOptions {
  targetWidth?: number;
  whiteRgbThreshold?: number;
  nearWhiteRatio?: number;
  signal?: AbortSignal;
  onProgress?: (checkedPages: number, totalPages: number) => void;
  /**
   * Optional test hook returning RGBA pixels for a rendered page viewport when running
   * outside a real 2D browser canvas environment (e.g., Node/jsdom unit tests).
   */
  renderPixelsForPage?: (
    pageNumber: number,
    viewportWidth: number,
    viewportHeight: number,
    page: unknown
  ) => Promise<Uint8ClampedArray | null>;
}

export interface BlankPagesDetectionResult {
  totalPages: number;
  blankPageNumbers: number[];
  elapsedMs: number;
}

/**
 * Checks whether at least `requiredWhiteRatio` (default 99.5%) of RGBA pixels have
 * R, G, and B channels strictly above `whiteThreshold` (default 245).
 */
export function isPixelBufferNearWhite(
  rgba: Uint8ClampedArray | Uint8Array,
  whiteThreshold: number = BLANK_WHITE_RGB_THRESHOLD,
  requiredWhiteRatio: number = BLANK_NEAR_WHITE_RATIO
): boolean {
  const totalPixels = Math.floor(rgba.length / 4);
  if (totalPixels === 0) return true;

  let nearWhitePixels = 0;
  for (let i = 0; i < totalPixels * 4; i += 4) {
    if (
      rgba[i] > whiteThreshold &&
      rgba[i + 1] > whiteThreshold &&
      rgba[i + 2] > whiteThreshold
    ) {
      nearWhitePixels++;
    }
  }

  return nearWhitePixels / totalPixels >= requiredWhiteRatio;
}

function pdfLibPageHasXObjects(pdfLibPage: ReturnType<Awaited<ReturnType<typeof loadPdfDocument>>['getPage']>): boolean {
  try {
    const resources = pdfLibPage.node.Resources();
    if (!resources) return false;
    const xObject = resources.lookupMaybe(PDFName.of('XObject'), PDFDict);
    return !!xObject && xObject.keys().length > 0;
  } catch {
    return false;
  }
}

function pdfLibPageHasAnnotations(pdfLibPage: ReturnType<Awaited<ReturnType<typeof loadPdfDocument>>['getPage']>): boolean {
  try {
    const annots = pdfLibPage.node.Annots();
    return !!annots && annots.size() > 0;
  } catch {
    return false;
  }
}

function operatorListHasEmbeddedMedia(
  fnArray: readonly number[],
  ops: Record<string, number> | undefined
): boolean {
  if (!ops || !fnArray?.length) return false;
  const mediaOps = new Set<number>();
  for (const key of [
    'paintImageXObject',
    'paintInlineImageXObject',
    'paintImageMaskXObject',
    'paintImageXObjectRepeat',
    'paintFormXObjectBegin'
  ]) {
    if (typeof ops[key] === 'number') {
      mediaOps.add(ops[key]);
    }
  }
  if (mediaOps.size === 0) return false;

  for (let i = 0; i < fnArray.length; i++) {
    if (mediaOps.has(fnArray[i])) return true;
  }
  return false;
}

function hasNonWhitespaceText(items: ReadonlyArray<{ str?: unknown }>): boolean {
  for (let i = 0; i < items.length; i++) {
    const str = items[i]?.str;
    if (typeof str === 'string' && str.trim().length > 0) {
      return true;
    }
  }
  return false;
}

/**
 * Detects blank pages in a PDF using the 3-gate rule:
 * 1. No non-whitespace text items (`page.getTextContent()`), AND
 * 2. No annotations or embedded images (resources, `getAnnotations()`, operator list), AND
 * 3. Rendered at ~100px width, >= 99.5% of pixels have RGB > 245.
 */
export async function detectBlankPages(
  bytes: Uint8Array,
  options: DetectBlankPagesOptions = {}
): Promise<BlankPagesDetectionResult> {
  const startedAt = performance.now();
  const targetWidth = Math.max(16, Math.round(options.targetWidth ?? BLANK_RENDER_TARGET_WIDTH));
  const whiteThreshold = options.whiteRgbThreshold ?? BLANK_WHITE_RGB_THRESHOLD;
  const nearWhiteRatio = options.nearWhiteRatio ?? BLANK_NEAR_WHITE_RATIO;

  const [pdfjs, pdfLibDoc] = await Promise.all([
    getPdfJs(),
    loadPdfDocument(bytes)
  ]);

  const dataCopy = new Uint8Array(bytes.byteLength);
  dataCopy.set(bytes);

  const loadingTask = pdfjs.getDocument({
    data: dataCopy,
    disableAutoFetch: true,
    disableStream: true,
    stopAtErrors: false
  });

  let canvas: HTMLCanvasElement | null = null;
  let canvasCtx: CanvasRenderingContext2D | null = null;
  if (!options.renderPixelsForPage && typeof document !== 'undefined') {
    canvas = document.createElement('canvas');
    canvasCtx = canvas.getContext('2d', { willReadFrequently: true });
  }

  const blankPageNumbers: number[] = [];

  try {
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      if (options.signal?.aborted) {
        break;
      }

      const pdfLibPage = pdfLibDoc.getPage(pageNum - 1);
      // Fast O(1) structural check before decoding page streams.
      if (pdfLibPageHasAnnotations(pdfLibPage) || pdfLibPageHasXObjects(pdfLibPage)) {
        options.onProgress?.(pageNum, totalPages);
        continue;
      }

      const page = await pdfDoc.getPage(pageNum);
      try {
        // Gate 1: No non-whitespace text content.
        const textContent = await page.getTextContent();
        if (hasNonWhitespaceText(textContent.items as Array<{ str?: unknown }>)) {
          options.onProgress?.(pageNum, totalPages);
          continue;
        }

        // Gate 2: No annotations or embedded images.
        const annotations = await page.getAnnotations();
        if (annotations.length > 0) {
          options.onProgress?.(pageNum, totalPages);
          continue;
        }

        const opList = await page.getOperatorList();
        if (operatorListHasEmbeddedMedia(opList.fnArray, pdfjs.OPS)) {
          options.onProgress?.(pageNum, totalPages);
          continue;
        }

        // Gate 3: Low-resolution pixel render (>= 99.5% near-white pixels with RGB > 245).
        const baseViewport = page.getViewport({ scale: 1 });
        const scale = Math.max(0.05, targetWidth / Math.max(1, baseViewport.width));
        const viewport = page.getViewport({ scale });
        const renderWidth = Math.max(1, Math.round(viewport.width));
        const renderHeight = Math.max(1, Math.round(viewport.height));

        let rgba: Uint8ClampedArray | null = null;
        if (options.renderPixelsForPage) {
          rgba = await options.renderPixelsForPage(pageNum, renderWidth, renderHeight, page);
        } else if (canvas && canvasCtx) {
          canvas.width = renderWidth;
          canvas.height = renderHeight;
          canvasCtx.fillStyle = '#ffffff';
          canvasCtx.fillRect(0, 0, renderWidth, renderHeight);
          await page.render({
            canvasContext: canvasCtx,
            viewport,
            canvas
          } as never).promise;
          rgba = canvasCtx.getImageData(0, 0, renderWidth, renderHeight).data;
        }

        if (rgba === null) {
          // If no 2D pixel context exists (e.g. headless DOM without canvas), only treat as
          // unverified if no renderer was available; fall back cleanly without false positive.
          options.onProgress?.(pageNum, totalPages);
          continue;
        }

        if (isPixelBufferNearWhite(rgba, whiteThreshold, nearWhiteRatio)) {
          blankPageNumbers.push(pageNum);
        }
      } finally {
        page.cleanup();
      }

      options.onProgress?.(pageNum, totalPages);
    }

    return {
      totalPages,
      blankPageNumbers,
      elapsedMs: Math.round(performance.now() - startedAt)
    };
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    try {
      await loadingTask.destroy();
    } catch {
      // ignore teardown errors
    }
  }
}

export function applyBlankDetectionToPagePlan(
  pagePlan: readonly PdfPagePlanEntry[],
  blankPageNumbers: readonly number[]
): PdfPagePlanEntry[] {
  const blankSet = new Set(blankPageNumbers);
  return pagePlan.map(entry => ({
    ...entry,
    isBlankDetected: blankSet.has(entry.sourcePageIndex)
  }));
}

export function formatBlankRemovalEstimate(count: number): string {
  if (count <= 0) return 'No blank pages detected.';
  return count === 1
    ? '1 blank page will be removed.'
    : `${count} blank pages will be removed.`;
}

export function formatBlankRemovedNotice(count: number): string {
  if (count <= 0) return '';
  return count === 1
    ? '1 blank page removed.'
    : `${count} blank pages removed.`;
}
