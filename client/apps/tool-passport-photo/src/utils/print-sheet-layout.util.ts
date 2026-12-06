// apps/tool-passport-photo/src/utils/print-sheet-layout.util.ts
import { PassportPreset, CustomDimensionSpec, DimensionUnit } from '../models/passport-photo.models';
import {
  MAX_SHEET_GAP_MM,
  MAX_SHEET_MARGIN_MM,
  MIN_SHEET_GAP_MM,
  MIN_SHEET_MARGIN_MM,
  PaperSizeOption,
  SheetOrientation
} from '../config/print-sheet.config';
import { clampDpi } from './dimension.util';

export interface SheetPhotoDimensionsMm {
  widthMm: number;
  heightMm: number;
}

export interface SheetPaperDimensionsMm {
  widthMm: number;
  heightMm: number;
}

export interface SheetSlotRectPx {
  index: number;
  row: number;
  col: number;
  xPx: number;
  yPx: number;
  widthPx: number;
  heightPx: number;
  xMm: number;
  yMm: number;
}

export interface SheetLayoutInput {
  paper: SheetPaperDimensionsMm;
  photo: SheetPhotoDimensionsMm;
  dpi?: number;
  marginMm?: number;
  gapMm?: number;
  orientation?: SheetOrientation;
  fixedCount?: number | null;
}

export interface SheetLayoutResult {
  resolvedOrientation: 'portrait' | 'landscape';
  requestedOrientation: SheetOrientation;
  dpi: number;
  pageWidthMm: number;
  pageHeightMm: number;
  photoWidthMm: number;
  photoHeightMm: number;
  marginMm: number;
  gapMm: number;
  usableWidthMm: number;
  usableHeightMm: number;
  pageWidthPx: number;
  pageHeightPx: number;
  photoWidthPx: number;
  photoHeightPx: number;
  marginPx: number;
  gapPx: number;
  cols: number;
  rows: number;
  maxCapacity: number;
  count: number;
  activeRows: number;
  activeCols: number;
  gridWidthMm: number;
  gridHeightMm: number;
  offsetXMm: number;
  offsetYMm: number;
  leftoverWidthMm: number;
  leftoverHeightMm: number;
  leftoverSlots: number;
  slots: SheetSlotRectPx[];
  fits: boolean;
  warningMessage: string | null;
}

const MM_PER_INCH = 25.4;

/**
 * Converts a scalar measurement from mm, cm, in, or px (at dpi) into millimeters.
 */
export function convertLengthToMm(value: number, unit: DimensionUnit, dpi = 300): number {
  const safeVal = Number.isFinite(value) && value > 0 ? value : 1;
  const safeDpi = clampDpi(dpi);
  switch (unit) {
    case 'mm':
      return safeVal;
    case 'cm':
      return safeVal * 10;
    case 'in':
      return safeVal * MM_PER_INCH;
    case 'px':
      return (safeVal / safeDpi) * MM_PER_INCH;
    default:
      return safeVal;
  }
}

/**
 * Converts millimeters to integer pixels at the given DPI (rounded half-up via Math.round).
 */
export function mmToPixels(mm: number, dpi: number): number {
  return Math.max(0, Math.round((mm / MM_PER_INCH) * dpi));
}

/**
 * Resolves exact photo physical dimensions in millimeters for a built-in preset or custom spec.
 */
export function resolvePhotoSizeMm(
  preset: PassportPreset,
  customSpec: CustomDimensionSpec,
  effectiveDpi: number
): SheetPhotoDimensionsMm {
  if (preset.id === 'custom') {
    return {
      widthMm: Number(convertLengthToMm(customSpec.width, customSpec.unit, effectiveDpi).toFixed(2)),
      heightMm: Number(convertLengthToMm(customSpec.height, customSpec.unit, effectiveDpi).toFixed(2))
    };
  }
  return {
    widthMm: Number(convertLengthToMm(preset.width, preset.unit, effectiveDpi).toFixed(2)),
    heightMm: Number(convertLengthToMm(preset.height, preset.unit, effectiveDpi).toFixed(2))
  };
}

/**
 * Resolves paper physical dimensions in millimeters from a paper option or custom dimensions.
 */
export function resolvePaperSizeMm(
  option: PaperSizeOption,
  customPaper: { width: number; height: number; unit: Extract<DimensionUnit, 'mm' | 'cm' | 'in'> }
): SheetPaperDimensionsMm {
  if (option.id !== 'custom') {
    return { widthMm: option.widthMm, heightMm: option.heightMm };
  }
  return {
    widthMm: Number(convertLengthToMm(customPaper.width, customPaper.unit).toFixed(2)),
    heightMm: Number(convertLengthToMm(customPaper.height, customPaper.unit).toFixed(2))
  };
}

function evaluateGridForPage(
  pageW: number,
  pageH: number,
  photoW: number,
  photoH: number,
  marginMm: number,
  gapMm: number
): { cols: number; rows: number; usableW: number; usableH: number; maxCapacity: number } {
  const usableW = pageW - 2 * marginMm;
  const usableH = pageH - 2 * marginMm;

  const cols =
    photoW > 0 && usableW + 1e-6 >= photoW
      ? Math.max(0, Math.floor((usableW + gapMm + 1e-6) / (photoW + gapMm)))
      : 0;
  const rows =
    photoH > 0 && usableH + 1e-6 >= photoH
      ? Math.max(0, Math.floor((usableH + gapMm + 1e-6) / (photoH + gapMm)))
      : 0;

  return {
    cols,
    rows,
    usableW: Math.max(0, usableW),
    usableH: Math.max(0, usableH),
    maxCapacity: cols * rows
  };
}

/**
 * Single source of truth for print sheet layout calculation in millimeters,
 * converting cleanly to exact pixel coordinates at the chosen DPI.
 */
export function computeSheetLayout(input: SheetLayoutInput): SheetLayoutResult {
  const dpi = clampDpi(input.dpi ?? 300);
  const marginMm = Math.max(
    MIN_SHEET_MARGIN_MM,
    Math.min(MAX_SHEET_MARGIN_MM, Number(input.marginMm ?? 10))
  );
  const gapMm = Math.max(
    MIN_SHEET_GAP_MM,
    Math.min(MAX_SHEET_GAP_MM, Number(input.gapMm ?? 3))
  );
  const requestedOrientation: SheetOrientation = input.orientation ?? 'auto';

  const rawW = Math.max(10, Number(input.paper.widthMm) || 210);
  const rawH = Math.max(10, Number(input.paper.heightMm) || 297);
  const shortMm = Math.min(rawW, rawH);
  const longMm = Math.max(rawW, rawH);

  const photoWidthMm = Math.max(1, Number(input.photo.widthMm) || 35);
  const photoHeightMm = Math.max(1, Number(input.photo.heightMm) || 35);

  const portraitEval = evaluateGridForPage(shortMm, longMm, photoWidthMm, photoHeightMm, marginMm, gapMm);
  const landscapeEval = evaluateGridForPage(longMm, shortMm, photoWidthMm, photoHeightMm, marginMm, gapMm);

  let resolvedOrientation: 'portrait' | 'landscape';
  if (requestedOrientation === 'portrait') {
    resolvedOrientation = 'portrait';
  } else if (requestedOrientation === 'landscape') {
    resolvedOrientation = 'landscape';
  } else {
    // Auto picks whichever orientation fits the most photos; tie-break prefers natural portrait
    resolvedOrientation = landscapeEval.maxCapacity > portraitEval.maxCapacity ? 'landscape' : 'portrait';
  }

  const pageWidthMm = resolvedOrientation === 'portrait' ? shortMm : longMm;
  const pageHeightMm = resolvedOrientation === 'portrait' ? longMm : shortMm;
  const chosenEval = resolvedOrientation === 'portrait' ? portraitEval : landscapeEval;

  const { cols, rows, usableW, usableH, maxCapacity } = chosenEval;
  const fixedRequested =
    input.fixedCount !== null && input.fixedCount !== undefined && Number.isFinite(input.fixedCount)
      ? Math.max(1, Math.floor(input.fixedCount))
      : null;

  const count = maxCapacity > 0
    ? (fixedRequested !== null ? Math.min(fixedRequested, maxCapacity) : maxCapacity)
    : 0;

  const pageWidthPx = mmToPixels(pageWidthMm, dpi);
  const pageHeightPx = mmToPixels(pageHeightMm, dpi);
  const photoWidthPx = Math.max(1, mmToPixels(photoWidthMm, dpi));
  const photoHeightPx = Math.max(1, mmToPixels(photoHeightMm, dpi));
  const marginPx = mmToPixels(marginMm, dpi);
  const gapPx = mmToPixels(gapMm, dpi);

  const activeRows = count > 0 ? Math.ceil(count / cols) : 0;
  const activeCols = count > 0 ? Math.min(cols, count) : 0;

  const gridWidthMm =
    activeCols > 0 ? activeCols * photoWidthMm + (activeCols - 1) * gapMm : 0;
  const gridHeightMm =
    activeRows > 0 ? activeRows * photoHeightMm + (activeRows - 1) * gapMm : 0;

  const offsetXMm = Number(((pageWidthMm - gridWidthMm) / 2).toFixed(2));
  const offsetYMm = Number(((pageHeightMm - gridHeightMm) / 2).toFixed(2));

  const leftoverWidthMm = Number(Math.max(0, usableW - gridWidthMm).toFixed(2));
  const leftoverHeightMm = Number(Math.max(0, usableH - gridHeightMm).toFixed(2));
  const leftoverSlots = Math.max(0, maxCapacity - count);

  const slots: SheetSlotRectPx[] = [];
  if (count > 0) {
    const fullGridPxH = activeRows * photoHeightPx + (activeRows - 1) * gapPx;
    const baseStartYPx = Math.round((pageHeightPx - fullGridPxH) / 2);

    let idx = 0;
    for (let r = 0; r < activeRows; r++) {
      const itemsInRow = Math.min(cols, count - idx);
      const rowPxW = itemsInRow * photoWidthPx + (itemsInRow - 1) * gapPx;
      const rowStartXPx = Math.round((pageWidthPx - rowPxW) / 2);
      const rowWidthMm = itemsInRow * photoWidthMm + (itemsInRow - 1) * gapMm;
      const rowStartXMm = (pageWidthMm - rowWidthMm) / 2;

      for (let c = 0; c < itemsInRow; c++) {
        slots.push({
          index: idx,
          row: r,
          col: c,
          xPx: rowStartXPx + c * (photoWidthPx + gapPx),
          yPx: baseStartYPx + r * (photoHeightPx + gapPx),
          widthPx: photoWidthPx,
          heightPx: photoHeightPx,
          xMm: Number((rowStartXMm + c * (photoWidthMm + gapMm)).toFixed(2)),
          yMm: Number((offsetYMm + r * (photoHeightMm + gapMm)).toFixed(2))
        });
        idx++;
      }
    }
  }

  let warningMessage: string | null = null;
  if (maxCapacity === 0) {
    const rawNoMarginFits =
      photoWidthMm <= pageWidthMm + 1e-6 && photoHeightMm <= pageHeightMm + 1e-6;
    if (2 * marginMm >= pageWidthMm || 2 * marginMm >= pageHeightMm) {
      warningMessage = `Margin (${marginMm} mm) leaves no printable area on ${pageWidthMm} × ${pageHeightMm} mm paper. Reduce page margins.`;
    } else if (rawNoMarginFits) {
      warningMessage = `Photo (${photoWidthMm} × ${photoHeightMm} mm) does not fit inside ${pageWidthMm} × ${pageHeightMm} mm paper with a ${marginMm} mm margin. Reduce margins or choose larger paper.`;
    } else {
      warningMessage = `Photo (${photoWidthMm} × ${photoHeightMm} mm) exceeds the ${pageWidthMm} × ${pageHeightMm} mm paper size. Choose a larger paper size (e.g. A4 or Letter).`;
    }
  } else if (fixedRequested !== null && fixedRequested > maxCapacity) {
    warningMessage = `Requested ${fixedRequested} copies, but ${pageWidthMm} × ${pageHeightMm} mm paper fits a maximum of ${maxCapacity} copies (${cols} × ${rows}). Showing ${maxCapacity}.`;
  }

  return {
    resolvedOrientation,
    requestedOrientation,
    dpi,
    pageWidthMm,
    pageHeightMm,
    photoWidthMm,
    photoHeightMm,
    marginMm,
    gapMm,
    usableWidthMm: Number(usableW.toFixed(2)),
    usableHeightMm: Number(usableH.toFixed(2)),
    pageWidthPx,
    pageHeightPx,
    photoWidthPx,
    photoHeightPx,
    marginPx,
    gapPx,
    cols,
    rows,
    maxCapacity,
    count,
    activeRows,
    activeCols,
    gridWidthMm: Number(gridWidthMm.toFixed(2)),
    gridHeightMm: Number(gridHeightMm.toFixed(2)),
    offsetXMm,
    offsetYMm,
    leftoverWidthMm,
    leftoverHeightMm,
    leftoverSlots,
    slots,
    fits: count > 0,
    warningMessage
  };
}
