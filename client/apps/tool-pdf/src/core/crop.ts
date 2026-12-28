// apps/tool-pdf/src/core/crop.ts
import { PDFDocument, PDFPage, degrees } from 'pdf-lib';
import {
  PDF_MAX_PAGES,
  PdfOperationError,
  PdfPageRotationDelta,
  applyMetadataPolicy,
  loadPdfDocument,
  normalizeRotationDelta
} from './pdf-common';
import {
  CropMarginUnit,
  CropMargins,
  PdfBoxRect,
  computeUnrotatedCropBox,
  getVisualPageDimensions,
  hasNonZeroCropMargins,
  isPageVisuallyLandscape,
  validateCropMargins
} from './crop-geometry';

export const MISSING_MEDIABOX_ERROR =
  'This PDF has a page layout we cannot crop. Try Repair PDF later.';

export type CropScope = 'all' | 'selected';
export type RotateScope = 'all' | 'selected' | 'odd' | 'even' | 'landscape';

export interface CropPdfPageMeta {
  pageNumber: number;
  baseBox: PdfBoxRect;
  baseRotation: PdfPageRotationDelta;
  isLandscape: boolean;
}

export interface CropPdfInput {
  name: string;
  bytes: Uint8Array;
}

export interface CropPdfOptions {
  margins: CropMargins;
  unit: CropMarginUnit;
  cropScope?: CropScope;
  cropSelectedPages?: readonly number[];
  rotationDelta?: PdfPageRotationDelta;
  rotateScope?: RotateScope;
  rotateSelectedPages?: readonly number[];
  perPageRotationOverrides?: Readonly<Record<number, PdfPageRotationDelta>>;
  outputFilename?: string;
  preserveMetadata?: boolean;
  maxPages?: number;
  onProgress?: (percent: number, statusLabel: string) => void;
}

export interface CropPdfResult {
  bytes: Uint8Array;
  blob: Blob;
  filename: string;
  pageCount: number;
  croppedPageCount: number;
  rotatedPageCount: number;
  sizeBytes: number;
}

function resolvePageBaseBox(page: PDFPage): PdfBoxRect {
  let mbNode: ReturnType<PDFPage['node']['MediaBox']>;
  try {
    mbNode = page.node.MediaBox();
  } catch {
    throw new PdfOperationError('INVALID_INPUT', MISSING_MEDIABOX_ERROR);
  }
  if (!mbNode) {
    throw new PdfOperationError('INVALID_INPUT', MISSING_MEDIABOX_ERROR);
  }
  const mb = mbNode.asRectangle();
  if (
    !Number.isFinite(mb.width) ||
    !Number.isFinite(mb.height) ||
    mb.width <= 0 ||
    mb.height <= 0
  ) {
    throw new PdfOperationError('INVALID_INPUT', MISSING_MEDIABOX_ERROR);
  }

  try {
    const cbNode = page.node.CropBox();
    if (cbNode) {
      const cb = cbNode.asRectangle();
      if (
        Number.isFinite(cb.width) &&
        Number.isFinite(cb.height) &&
        cb.width > 0 &&
        cb.height > 0
      ) {
        const left = Math.max(mb.x, cb.x);
        const bottom = Math.max(mb.y, cb.y);
        const right = Math.min(mb.x + mb.width, cb.x + cb.width);
        const top = Math.min(mb.y + mb.height, cb.y + cb.height);
        if (right > left && top > bottom) {
          return { x: left, y: bottom, width: right - left, height: top - bottom };
        }
      }
    }
  } catch {
    // Ignore malformed optional CropBox and fall back to MediaBox.
  }

  return mb;
}

/**
 * Verifies every page has a valid MediaBox and returns per-page geometry metadata.
 */
export async function inspectPdfCropMetadata(
  bytes: Uint8Array,
  filename = 'document.pdf'
): Promise<CropPdfPageMeta[]> {
  const doc = await loadPdfDocument(bytes, filename);
  const pages = doc.getPages();
  return pages.map((page, idx) => {
    const baseBox = resolvePageBaseBox(page);
    const baseRotation = normalizeRotationDelta(page.getRotation().angle);
    return {
      pageNumber: idx + 1,
      baseBox,
      baseRotation,
      isLandscape: isPageVisuallyLandscape(baseBox, baseRotation)
    };
  });
}

/**
 * Crops and/or rotates PDF pages in browser memory:
 * 1. Copies pages into a new PDFDocument
 * 2. Applies scoped rotation + per-page overrides
 * 3. Converts displayed crop margins into un-rotated coordinates and sets both CropBox and MediaBox
 * 4. Saves with `useObjectStreams: true`
 */
export async function cropPdf(
  input: CropPdfInput,
  options: CropPdfOptions
): Promise<CropPdfResult> {
  if (!input?.bytes || input.bytes.byteLength === 0) {
    throw new PdfOperationError('EMPTY_FILE', 'Add a valid PDF file to crop.');
  }

  const maxPages = options.maxPages ?? PDF_MAX_PAGES;
  const preserveMetadata = options.preserveMetadata ?? true;
  const onProgress = options.onProgress;

  onProgress?.(8, 'Inspecting PDF pages...');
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

  // Validate MediaBox presence across all pages before processing
  const srcPages = srcDoc.getPages();
  for (const page of srcPages) {
    resolvePageBaseBox(page);
  }

  const hasCrop = hasNonZeroCropMargins(options.margins);
  const cropScope: CropScope = options.cropScope ?? 'all';
  const cropSelectedSet = new Set(options.cropSelectedPages ?? []);

  const globalRotationDelta: PdfPageRotationDelta = normalizeRotationDelta(options.rotationDelta ?? 0);
  const rotateScope: RotateScope = options.rotateScope ?? 'all';
  const rotateSelectedSet = new Set(options.rotateSelectedPages ?? []);
  const overrides = options.perPageRotationOverrides ?? {};

  const outDoc = await PDFDocument.create();
  onProgress?.(25, 'Copying pages...');
  const copiedPages = await outDoc.copyPages(srcDoc, srcDoc.getPageIndices());

  let croppedPageCount = 0;
  let rotatedPageCount = 0;

  for (let idx = 0; idx < copiedPages.length; idx++) {
    const pageNum = idx + 1;
    const page = copiedPages[idx];
    const pct = 30 + Math.round(((idx + 1) / copiedPages.length) * 52);
    onProgress?.(pct, `Processing page ${pageNum} of ${copiedPages.length}...`);

    const baseBox = resolvePageBaseBox(srcPages[idx]);
    const baseRotation = normalizeRotationDelta(page.getRotation().angle);

    // 1. Determine rotation delta for this page (per-page override takes precedence)
    let pageRotationDelta: PdfPageRotationDelta = 0;
    const hasExplicitOverride = Object.prototype.hasOwnProperty.call(overrides, pageNum);
    if (hasExplicitOverride) {
      pageRotationDelta = normalizeRotationDelta(overrides[pageNum]);
    } else if (globalRotationDelta !== 0) {
      const inRotateScope =
        rotateScope === 'all' ||
        (rotateScope === 'selected' && rotateSelectedSet.has(pageNum)) ||
        (rotateScope === 'odd' && pageNum % 2 === 1) ||
        (rotateScope === 'even' && pageNum % 2 === 0) ||
        (rotateScope === 'landscape' && isPageVisuallyLandscape(baseBox, baseRotation));
      if (inRotateScope) {
        pageRotationDelta = globalRotationDelta;
      }
    }

    if (pageRotationDelta !== 0) {
      page.setRotation(degrees((baseRotation + pageRotationDelta) % 360));
      rotatedPageCount++;
    }

    const totalAngle = normalizeRotationDelta(baseRotation + pageRotationDelta);

    // 2. Apply crop in displayed orientation, converted to un-rotated PDF coordinates
    const inCropScope =
      cropScope === 'all' || (cropScope === 'selected' && cropSelectedSet.has(pageNum));

    if (hasCrop && inCropScope) {
      const visualDims = getVisualPageDimensions(baseBox, totalAngle);
      const validation = validateCropMargins(
        options.margins,
        options.unit,
        visualDims.width,
        visualDims.height
      );
      if (!validation.valid) {
        throw new PdfOperationError(
          'INVALID_INPUT',
          validation.error || 'Crop is too large for this page.'
        );
      }

      const cropRect = computeUnrotatedCropBox(baseBox, totalAngle, validation.marginsPt);
      page.setCropBox(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
      page.setMediaBox(cropRect.x, cropRect.y, cropRect.width, cropRect.height);
      croppedPageCount++;
    }

    outDoc.addPage(page);
  }

  if (croppedPageCount === 0 && rotatedPageCount === 0) {
    throw new PdfOperationError('INVALID_INPUT', 'Set a crop or a rotation first.');
  }

  applyMetadataPolicy(outDoc, srcDoc, preserveMetadata);

  onProgress?.(88, 'Writing PDF...');
  const outBytes = await outDoc.save({ useObjectStreams: true });
  const filename = (options.outputFilename?.trim() || 'cropped.pdf').replace(/(\.pdf)?$/i, '.pdf');
  const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });

  onProgress?.(100, 'Complete');

  return {
    bytes: outBytes,
    blob,
    filename,
    pageCount,
    croppedPageCount,
    rotatedPageCount,
    sizeBytes: outBytes.byteLength
  };
}
