// apps/tool-pdf/src/core/pdfjs-loader.ts
let pdfjsInitialized = false;

/**
 * Lazily loads pdfjs-dist and configures the local worker asset once.
 */
export async function getPdfJs(): Promise<typeof import('pdfjs-dist')> {
  const isNode =
    typeof process !== 'undefined' &&
    Boolean((process as { versions?: { node?: string } }).versions?.node);
  const useLegacy =
    isNode ||
    typeof window === 'undefined' ||
    typeof (Uint8Array.prototype as unknown as { toHex?: unknown }).toHex !== 'function';
  const pdfjs = useLegacy
    ? ((await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as typeof import('pdfjs-dist'))
    : await import('pdfjs-dist');
  if (!pdfjsInitialized && !isNode && typeof window !== 'undefined') {
    pdfjsInitialized = true;
    pdfjs.GlobalWorkerOptions.workerSrc = '/assets/pdfjs/pdf.worker.min.mjs';
  }
  return pdfjs;
}

/**
 * Returns true when browser 2D canvas rendering is available.
 */
export function canRenderCanvas(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof document.createElement === 'function'
  );
}
