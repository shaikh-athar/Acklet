// apps/tool-pdf/src/core/crop-geometry.spec.ts
import { describe, expect, it } from 'vitest';
import {
  CROP_TOO_LARGE_ERROR,
  PT_PER_MM,
  computeUnrotatedCropBox,
  convertMarginsToPoints,
  convertPointsToMargins,
  getVisualPageDimensions,
  isPageVisuallyLandscape,
  validateCropMargins
} from './crop-geometry';

describe('crop-geometry: coordinate conversion for 0, 90, 180, 270', () => {
  // Standard portrait page 600 x 800 with non-zero origin (10, 20)
  const baseBox = { x: 10, y: 20, width: 600, height: 800 };
  const marginsPt = { top: 40, right: 30, bottom: 20, left: 10 };

  it('converts visual margins accurately at 0 degrees', () => {
    const dims = getVisualPageDimensions(baseBox, 0);
    expect(dims).toEqual({ width: 600, height: 800 });

    const out = computeUnrotatedCropBox(baseBox, 0, marginsPt);
    expect(out).toEqual({
      x: 10 + 10, // bx + left
      y: 20 + 20, // by + bottom
      width: 600 - 10 - 30, // bw - left - right
      height: 800 - 40 - 20 // bh - top - bottom
    });
  });

  it('converts visual margins accurately at 90 degrees clockwise', () => {
    const dims = getVisualPageDimensions(baseBox, 90);
    expect(dims).toEqual({ width: 800, height: 600 });

    const out = computeUnrotatedCropBox(baseBox, 90, marginsPt);
    expect(out).toEqual({
      x: 10 + 40, // bx + top
      y: 20 + 10, // by + left
      width: 600 - 40 - 20, // bw - top - bottom
      height: 800 - 10 - 30 // bh - left - right
    });
  });

  it('converts visual margins accurately at 180 degrees', () => {
    const dims = getVisualPageDimensions(baseBox, 180);
    expect(dims).toEqual({ width: 600, height: 800 });

    const out = computeUnrotatedCropBox(baseBox, 180, marginsPt);
    expect(out).toEqual({
      x: 10 + 30, // bx + right
      y: 20 + 40, // by + top
      width: 600 - 10 - 30, // bw - left - right
      height: 800 - 40 - 20 // bh - top - bottom
    });
  });

  it('converts visual margins accurately at 270 degrees clockwise', () => {
    const dims = getVisualPageDimensions(baseBox, 270);
    expect(dims).toEqual({ width: 800, height: 600 });

    const out = computeUnrotatedCropBox(baseBox, 270, marginsPt);
    expect(out).toEqual({
      x: 10 + 20, // bx + bottom
      y: 20 + 30, // by + right
      width: 600 - 40 - 20, // bw - top - bottom
      height: 800 - 10 - 30 // bh - left - right
    });
  });

  it('detects portrait vs landscape orientation accounting for rotation', () => {
    expect(isPageVisuallyLandscape(baseBox, 0)).toBe(false);
    expect(isPageVisuallyLandscape(baseBox, 90)).toBe(true);
    expect(isPageVisuallyLandscape(baseBox, 180)).toBe(false);
    expect(isPageVisuallyLandscape(baseBox, 270)).toBe(true);
  });

  it('converts mm and % units symmetrically and validates 49% max & 10% min remaining bounds', () => {
    const ptFromMm = convertMarginsToPoints({ top: 10, right: 10, bottom: 10, left: 10 }, 'mm', 595, 842);
    expect(ptFromMm.top).toBeCloseTo(10 * PT_PER_MM, 4);

    const roundTripMm = convertPointsToMargins(ptFromMm, 'mm', 595, 842);
    expect(roundTripMm).toEqual({ top: 10, right: 10, bottom: 10, left: 10 });

    const okPct = validateCropMargins({ top: 45, right: 45, bottom: 45, left: 45 }, '%', 600, 800);
    expect(okPct.valid).toBe(true);

    const singleMarginTooBig = validateCropMargins({ top: 49.5, right: 0, bottom: 0, left: 0 }, '%', 600, 800);
    expect(singleMarginTooBig.valid).toBe(false);
    expect(singleMarginTooBig.error).toBe(CROP_TOO_LARGE_ERROR);

    // Each margin <= 49%, but remaining width is 4% (< 10%)
    const remainingTooSmall = validateCropMargins({ top: 0, right: 48, bottom: 0, left: 48 }, '%', 600, 800);
    expect(remainingTooSmall.valid).toBe(false);
    expect(remainingTooSmall.error).toBe(CROP_TOO_LARGE_ERROR);

    // Same validation in mm (e.g. > 49% of 210mm width = > 102.9mm)
    const mmTooBig = validateCropMargins({ top: 0, right: 110, bottom: 0, left: 0 }, 'mm', 595.28, 841.89);
    expect(mmTooBig.valid).toBe(false);
    expect(mmTooBig.error).toBe(CROP_TOO_LARGE_ERROR);
  });
});
