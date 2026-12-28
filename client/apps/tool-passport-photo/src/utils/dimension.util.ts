// apps/tool-passport-photo/src/utils/dimension.util.ts
import {
  CustomDimensionSpec,
  DimensionUnit,
  PassportPreset,
  TargetPixelSpec
} from '../models/passport-photo.models';

const MM_PER_INCH = 25.4;
const CM_PER_INCH = 2.54;
export const MIN_DPI = 72;
export const MAX_DPI = 1200;
export const MIN_PIXEL_EDGE = 50;
export const MAX_PIXEL_EDGE = 6000;

/**
 * Converts a measurement in mm, cm, in, or px into rounded integer pixels at the given DPI.
 */
export function convertUnitToPixels(
  value: number,
  unit: DimensionUnit,
  dpi: number
): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  const safeDpi = clampDpi(dpi);

  let rawPixels: number;
  switch (unit) {
    case 'px':
      rawPixels = value;
      break;
    case 'in':
      rawPixels = value * safeDpi;
      break;
    case 'mm':
      rawPixels = (value / MM_PER_INCH) * safeDpi;
      break;
    case 'cm':
      rawPixels = (value / CM_PER_INCH) * safeDpi;
      break;
  }

  return Math.max(1, Math.round(rawPixels));
}

export function clampDpi(dpi: number): number {
  if (!Number.isFinite(dpi) || dpi <= 0) {
    return 300;
  }
  return Math.max(MIN_DPI, Math.min(MAX_DPI, Math.round(dpi)));
}

export function clampPixelEdge(px: number): number {
  if (!Number.isFinite(px) || px <= 0) {
    return MIN_PIXEL_EDGE;
  }
  return Math.max(MIN_PIXEL_EDGE, Math.min(MAX_PIXEL_EDGE, Math.round(px)));
}

/**
 * Formats a clean human-readable physical dimension label, including mm equivalent for inches.
 */
export function formatPhysicalDimensions(
  width: number,
  height: number,
  unit: DimensionUnit
): string {
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
  if (unit === 'in') {
    const mmW = Math.round(width * MM_PER_INCH);
    const mmH = Math.round(height * MM_PER_INCH);
    return `${fmt(width)} × ${fmt(height)} in (${mmW} × ${mmH} mm)`;
  }
  return `${fmt(width)} × ${fmt(height)} ${unit}`;
}

/**
 * Resolves exact pixel dimensions, aspect ratio, and display label from a preset or custom spec.
 */
export function resolveTargetPixelSpec(
  preset: PassportPreset,
  custom: CustomDimensionSpec,
  dpiOverride?: number
): TargetPixelSpec {
  const isCustom = preset.id === 'custom';
  const width = isCustom ? custom.width : preset.width;
  const height = isCustom ? custom.height : preset.height;
  const unit = isCustom ? custom.unit : preset.unit;
  const dpi = clampDpi(dpiOverride ?? (isCustom ? custom.dpi : preset.defaultDpi));

  const pixelWidth = clampPixelEdge(convertUnitToPixels(width, unit, dpi));
  const pixelHeight = clampPixelEdge(convertUnitToPixels(height, unit, dpi));

  return {
    pixelWidth,
    pixelHeight,
    aspectRatio: pixelWidth / pixelHeight,
    dpi,
    physicalLabel: formatPhysicalDimensions(width, height, unit)
  };
}

/**
 * Formats byte counts into compact KB / MB labels.
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}
