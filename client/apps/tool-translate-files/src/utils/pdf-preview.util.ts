import { logFilePerf } from './translate-perf-log.util';

let workerConfigured = false;

/**
 * Rasterizes PDF pages from a browser File or delivered output Blob into PNG data URLs
 * using pdfjs-dist at a fixed DPI (default 150 DPI for delivered-file faithful previews).
 */
/**
 * Lazy, memory-bounded cached PDF page rasterizer for large files (200-500+ pages).
 * Renders requested page ranges on demand (e.g. 12 pages at a time) and caches rendered
 * data URLs per page number without blocking or rendering the full document upfront.
 */
export class LazyPdfRenderer {
  private pdfDoc: any = null;
  private readonly pageCache = new Map<number, string>();
  private readonly inflight = new Map<number, Promise<string>>();
  readonly totalPagesCount: number;

  private constructor(
    pdfDoc: any,
    totalPages: number,
    private readonly dpi: number = 140
  ) {
    this.pdfDoc = pdfDoc;
    this.totalPagesCount = totalPages;
  }

  static async open(source: File | Blob | string, dpi = 140): Promise<LazyPdfRenderer> {
    const pdfjsLib = await import('pdfjs-dist');
    if (!workerConfigured && pdfjsLib.GlobalWorkerOptions) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';
      workerConfigured = true;
    }
    const bytes = typeof source === 'string'
      ? new Uint8Array(await (await fetch(source)).arrayBuffer())
      : new Uint8Array(await source.arrayBuffer());
    const doc = await pdfjsLib.getDocument({ data: bytes }).promise;
    return new LazyPdfRenderer(doc, doc.numPages, dpi);
  }

  async renderRange(startPage: number, endPage: number): Promise<Map<number, string>> {
    if (!this.pdfDoc) return new Map();
    const lo = Math.max(1, startPage);
    const hi = Math.min(this.totalPagesCount, endPage);
    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const results = new Map<number, string>();
    for (let p = lo; p <= hi; p++) {
      const url = await this.renderPage(p);
      if (url) results.set(p, url);
    }
    logFilePerf('PREVIEW_RASTER_RANGE', 'END', {
      fileExt: 'pdf',
      durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
      startPage: lo,
      endPage: hi,
      pages: results.size,
      dpi: this.dpi,
    });
    return results;
  }

  async renderPage(pageNumber: number): Promise<string> {
    if (!this.pdfDoc || pageNumber < 1 || pageNumber > this.totalPagesCount) return '';
    const cached = this.pageCache.get(pageNumber);
    if (cached) return cached;
    const pending = this.inflight.get(pageNumber);
    if (pending) return pending;

    const job = (async () => {
      try {
        const page = await this.pdfDoc.getPage(pageNumber);
        const vp = page.getViewport({ scale: this.dpi / 72 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = canvas.getContext('2d');
        if (!ctx) return '';
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const url = canvas.toDataURL('image/png');
        this.pageCache.set(pageNumber, url);
        return url;
      } finally {
        this.inflight.delete(pageNumber);
      }
    })();
    this.inflight.set(pageNumber, job);
    return job;
  }

  destroy(): void {
    try {
      this.pdfDoc?.destroy?.();
    } catch {
      // Ignore cleanup errors
    }
    this.pdfDoc = null;
    this.pageCache.clear();
    this.inflight.clear();
  }
}

export async function renderPdfToPageImages(
  source: Blob,
  maxPages = 15,
  dpi = 150
): Promise<string[]> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return [];
  }
  const pdfjs = await import('pdfjs-dist');
  if (!workerConfigured) {
    pdfjs.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';
    workerConfigured = true;
  }
  const buffer = await source.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const doc = await loadingTask.promise;
  try {
    const limit = Math.min(doc.numPages, maxPages);
    const imgs: string[] = [];
    const scale = Math.max(72, dpi) / 72;

    for (let p = 1; p <= limit; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      imgs.push(canvas.toDataURL('image/png'));
    }
    return imgs;
  } finally {
    await loadingTask.destroy();
  }
}
