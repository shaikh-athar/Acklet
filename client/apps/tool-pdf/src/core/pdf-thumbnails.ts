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
