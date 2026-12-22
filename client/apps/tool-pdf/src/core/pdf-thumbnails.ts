// apps/tool-pdf/src/core/pdf-thumbnails.ts
import { canRenderCanvas, getPdfJs } from './pdfjs-loader';

export interface ThumbnailRenderOptions {
  pageNumbers?: number[];
  targetWidth?: number;
  signal?: AbortSignal;
  onThumbnail?: (pageNumber: number, dataUrl: string) => void;
}

/**
 * Renders PDF page thumbnails progressively into JPEG data URLs using pdfjs-dist.
 * Releases canvas & PDFDocumentProxy memory after rendering or cancellation.
 */
export async function renderPdfThumbnails(
  bytes: Uint8Array,
  options: ThumbnailRenderOptions = {}
): Promise<Map<number, string>> {
  const results = new Map<number, string>();
  if (!canRenderCanvas() || options.signal?.aborted) {
    return results;
  }

  const targetWidth = options.targetWidth ?? 160;
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages;
    const pagesToRender = options.pageNumbers?.length
      ? options.pageNumbers.filter((p) => p >= 1 && p <= totalPages)
      : Array.from({ length: totalPages }, (_, idx) => idx + 1);

    for (const pageNum of pagesToRender) {
      if (options.signal?.aborted) break;

      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.max(0.15, Math.min(1.5, targetWidth / Math.max(1, baseViewport.width)));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({
          canvasContext: ctx,
          viewport,
          canvas
        }).promise;

        if (!options.signal?.aborted) {
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          results.set(pageNum, dataUrl);
          options.onThumbnail?.(pageNum, dataUrl);
        }
      }

      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();
    }
  } catch {
    // Graceful fallback: callers render page-number placeholders if thumbnails fail
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }

  return results;
}

/**
 * Convenience helper to render a single cover thumbnail (page 1).
 */
export async function renderFirstPageThumbnail(
  bytes: Uint8Array,
  targetWidth = 112,
  signal?: AbortSignal
): Promise<string | null> {
  const map = await renderPdfThumbnails(bytes, {
    pageNumbers: [1],
    targetWidth,
    signal
  });
  return map.get(1) ?? null;
}

export interface RenderedPagePreview {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Renders a single PDF page at high resolution for the visual Crop preview and Result before/after comparison.
 */
export async function renderPdfPagePreview(
  bytes: Uint8Array,
  pageNumber = 1,
  targetWidth = 720,
  signal?: AbortSignal,
  rotationDelta = 0
): Promise<RenderedPagePreview | null> {
  if (!canRenderCanvas() || signal?.aborted) return null;

  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false
  });

  let canvas: HTMLCanvasElement | null = null;
  try {
    const pdfDoc = await loadingTask.promise;
    if (signal?.aborted || pageNumber < 1 || pageNumber > pdfDoc.numPages) return null;

    const page = await pdfDoc.getPage(pageNumber);
    try {
      const totalRot = (((page.rotate || 0) + rotationDelta) % 360 + 360) % 360;
      const baseViewport = page.getViewport({ scale: 1, rotation: totalRot });
      const scale = Math.max(0.25, Math.min(2.4, targetWidth / Math.max(1, baseViewport.width)));
      const viewport = page.getViewport({ scale, rotation: totalRot });

      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      if (signal?.aborted) return null;

      return {
        dataUrl: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height
      };
    } finally {
      page.cleanup();
    }
  } catch {
    return null;
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    await loadingTask.destroy().catch(() => undefined);
  }
}

/**
 * Cached single-document pdf.js session for lazy viewport-driven thumbnail rendering.
 * Keeps UI responsive on 30+ page PDFs and destroys the worker/document on close.
 */
export class PdfThumbnailSession {
  private loadingTask: { promise: Promise<any>; destroy: () => Promise<void> } | null = null;
  private docPromise: Promise<any | null> | null = null;
  private readonly cache: Map<number, string>;
  private readonly inFlight = new Map<number, Promise<string | null>>();
  private destroyed = false;

  constructor(
    private readonly bytes: Uint8Array,
    existingCache?: Map<number, string>,
    private readonly targetWidth = 168
  ) {
    this.cache = existingCache ?? new Map<number, string>();
  }

  getCached(pageNumber: number): string | null {
    return this.cache.get(pageNumber) ?? null;
  }

  async renderPage(pageNumber: number): Promise<string | null> {
    if (this.destroyed) return null;
    const cached = this.cache.get(pageNumber);
    if (cached) return cached;
    if (!canRenderCanvas()) return null;

    const active = this.inFlight.get(pageNumber);
    if (active) return active;

    const task = this.renderPageInternal(pageNumber).finally(() => {
      this.inFlight.delete(pageNumber);
    });
    this.inFlight.set(pageNumber, task);
    return task;
  }

  private async ensureDocument(): Promise<any | null> {
    if (this.destroyed || !canRenderCanvas()) return null;
    if (!this.docPromise) {
      this.docPromise = (async () => {
        try {
          const pdfjs = await getPdfJs();
          if (this.destroyed) return null;
          this.loadingTask = pdfjs.getDocument({
            data: new Uint8Array(this.bytes),
            useWorkerFetch: false
          });
          return await this.loadingTask.promise;
        } catch {
          return null;
        }
      })();
    }
    return this.docPromise;
  }

  private async renderPageInternal(pageNumber: number): Promise<string | null> {
    const pdfDoc = await this.ensureDocument();
    if (!pdfDoc || this.destroyed) return null;
    if (pageNumber < 1 || pageNumber > pdfDoc.numPages) return null;

    let canvas: HTMLCanvasElement | null = null;
    let page: any = null;
    try {
      page = await pdfDoc.getPage(pageNumber);
      if (this.destroyed) return null;

      const baseViewport = page.getViewport({ scale: 1 });
      const scale = Math.max(0.15, Math.min(1.5, this.targetWidth / Math.max(1, baseViewport.width)));
      const viewport = page.getViewport({ scale });

      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      if (this.destroyed) return null;

      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      this.cache.set(pageNumber, dataUrl);
      return dataUrl;
    } catch {
      return null;
    } finally {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      page?.cleanup?.();
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.inFlight.clear();
    if (this.loadingTask) {
      void this.loadingTask.destroy().catch(() => undefined);
      this.loadingTask = null;
    }
    this.docPromise = null;
  }
}
