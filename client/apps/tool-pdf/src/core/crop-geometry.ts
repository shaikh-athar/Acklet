// apps/tool-pdf/src/core/crop-geometry.ts
import { PdfPageRotationDelta, normalizeRotationDelta } from './pdf-common';

export const PT_PER_MM = 72 / 25.4;
export const MAX_CROP_MARGIN_RATIO = 0.49;
export const MIN_CROP_REMAINING_RATIO = 0.10;
export const CROP_TOO_LARGE_ERROR = 'Crop is too large for this page.';

export type CropMarginUnit = 'mm' | '%';

export interface CropMargins {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PdfBoxRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CropValidationResult {
  valid: boolean;
  error: string | null;
  marginsPt: CropMargins;
  visualWidthPt: number;
  visualHeightPt: number;
}

export function createZeroCropMargins(): CropMargins {
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

export function hasNonZeroCropMargins(margins: CropMargins): boolean {
  return (
    margins.top > 0 ||
    margins.right > 0 ||
    margins.bottom > 0 ||
    margins.left > 0
  );
}

/**
 * Returns the displayed (visual) width and height in PDF points after applying `totalAngle`.
 */
export function getVisualPageDimensions(
  box: PdfBoxRect,
  totalAngle: number
): { width: number; height: number } {
  const angle: PdfPageRotationDelta = normalizeRotationDelta(totalAngle);
  if (angle === 90 || angle === 270) {
    return { width: box.height, height: box.width };
  }
  return { width: box.width, height: box.height };
}

/**
 * Returns true when a page is visually landscape at the given PDF rotation angle.
 */
export function isPageVisuallyLandscape(box: PdfBoxRect, totalAngle: number): boolean {
  const dims = getVisualPageDimensions(box, totalAngle);
  return dims.width > dims.height;
}

/**
 * Converts user margin values (mm or %) into PDF points for the displayed page dimensions.
 */
export function convertMarginsToPoints(
  margins: CropMargins,
  unit: CropMarginUnit,
  visualWidthPt: number,
  visualHeightPt: number
): CropMargins {
  if (unit === '%') {
    return {
      top: (margins.top / 100) * visualHeightPt,
      bottom: (margins.bottom / 100) * visualHeightPt,
      left: (margins.left / 100) * visualWidthPt,
      right: (margins.right / 100) * visualWidthPt
    };
  }
  return {
    top: margins.top * PT_PER_MM,
    right: margins.right * PT_PER_MM,
    bottom: margins.bottom * PT_PER_MM,
    left: margins.left * PT_PER_MM
  };
}

/**
 * Converts point-based margins back into display unit values (`mm` or `%`), rounded to 1 decimal.
 */
export function convertPointsToMargins(
  marginsPt: CropMargins,
  unit: CropMarginUnit,
  visualWidthPt: number,
  visualHeightPt: number
): CropMargins {
  const round1 = (val: number) => Math.max(0, Math.round(val * 10) / 10);
  if (unit === '%') {
    const safeW = Math.max(1, visualWidthPt);
    const safeH = Math.max(1, visualHeightPt);
    return {
      top: round1((marginsPt.top / safeH) * 100),
      bottom: round1((marginsPt.bottom / safeH) * 100),
      left: round1((marginsPt.left / safeW) * 100),
      right: round1((marginsPt.right / safeW) * 100)
    };
  }
  return {
    top: round1(marginsPt.top / PT_PER_MM),
    right: round1(marginsPt.right / PT_PER_MM),
    bottom: round1(marginsPt.bottom / PT_PER_MM),
    left: round1(marginsPt.left / PT_PER_MM)
  };
}

/**
 * Validates that every margin is between 0 and 49% of the displayed page axis,
 * and that the remaining crop box is at least 10% of the page width and height.
 */
export function validateCropMargins(
  margins: CropMargins,
  unit: CropMarginUnit,
  visualWidthPt: number,
  visualHeightPt: number
): CropValidationResult {
  const zeroPt = createZeroCropMargins();
  if (visualWidthPt <= 0 || visualHeightPt <= 0) {
    return {
      valid: false,
      error: CROP_TOO_LARGE_ERROR,
      marginsPt: zeroPt,
      visualWidthPt,
      visualHeightPt
    };
  }

  const values = [margins.top, margins.right, margins.bottom, margins.left];
  if (values.some(v => !Number.isFinite(v) || v < 0)) {
    return {
      valid: false,
      error: CROP_TOO_LARGE_ERROR,
      marginsPt: zeroPt,
      visualWidthPt,
      visualHeightPt
    };
  }

  const marginsPt = convertMarginsToPoints(margins, unit, visualWidthPt, visualHeightPt);
  const epsilon = 1e-4;

  const topRatio = marginsPt.top / visualHeightPt;
  const bottomRatio = marginsPt.bottom / visualHeightPt;
  const leftRatio = marginsPt.left / visualWidthPt;
  const rightRatio = marginsPt.right / visualWidthPt;

  if (
    topRatio > MAX_CROP_MARGIN_RATIO + epsilon ||
    bottomRatio > MAX_CROP_MARGIN_RATIO + epsilon ||
    leftRatio > MAX_CROP_MARGIN_RATIO + epsilon ||
    rightRatio > MAX_CROP_MARGIN_RATIO + epsilon
  ) {
    return {
      valid: false,
      error: CROP_TOO_LARGE_ERROR,
      marginsPt,
      visualWidthPt,
      visualHeightPt
    };
  }

  const remainingWidthRatio = (visualWidthPt - marginsPt.left - marginsPt.right) / visualWidthPt;
  const remainingHeightRatio = (visualHeightPt - marginsPt.top - marginsPt.bottom) / visualHeightPt;

  if (
    remainingWidthRatio < MIN_CROP_REMAINING_RATIO - epsilon ||
    remainingHeightRatio < MIN_CROP_REMAINING_RATIO - epsilon
  ) {
    return {
      valid: false,
      error: CROP_TOO_LARGE_ERROR,
      marginsPt,
      visualWidthPt,
      visualHeightPt
    };
  }

  return {
    valid: true,
    error: null,
    marginsPt,
    visualWidthPt,
    visualHeightPt
  };
}

/**
 * Converts visual (post-rotation) crop margins in PDF points into the page's
 * un-rotated PDF coordinate rectangle `(x, y, width, height)` for `setCropBox` / `setMediaBox`.
 *
 * PDF coordinate axes have origin at bottom-left (+X right, +Y up).
 * `totalAngle` is the page's final clockwise display rotation (0, 90, 180, 270).
 */
export function computeUnrotatedCropBox(
  baseBox: PdfBoxRect,
  totalAngle: number,
  marginsPt: CropMargins
): PdfBoxRect {
  const angle: PdfPageRotationDelta = normalizeRotationDelta(totalAngle);
  const bx = baseBox.x;
  const by = baseBox.y;
  const bw = baseBox.width;
  const bh = baseBox.height;

  const t = Math.max(0, marginsPt.top);
  const r = Math.max(0, marginsPt.right);
  const b = Math.max(0, marginsPt.bottom);
  const l = Math.max(0, marginsPt.left);

  let x = bx;
  let y = by;
  let width = bw;
  let height = bh;

  switch (angle) {
    case 90:
      // 90° CW: un-rotated Left->Top, Right->Bottom, Bottom->Left, Top->Right
      x = bx + t;
      y = by + l;
      width = bw - t - b;
      height = bh - l - r;
      break;
    case 180:
      // 180°: un-rotated Left->Right, Right->Left, Bottom->Top, Top->Bottom
      x = bx + r;
      y = by + t;
      width = bw - l - r;
      height = bh - t - b;
      break;
    case 270:
      // 270° CW (90° CCW): un-rotated Left->Bottom, Right->Top, Bottom->Right, Top->Left
      x = bx + b;
      y = by + r;
      width = bw - t - b;
      height = bh - l - r;
      break;
    case 0:
    default:
      x = bx + l;
      y = by + b;
      width = bw - l - r;
      height = bh - t - b;
      break;
  }

  return {
    x,
    y,
    width: Math.max(1, width),
    height: Math.max(1, height)
  };
}
