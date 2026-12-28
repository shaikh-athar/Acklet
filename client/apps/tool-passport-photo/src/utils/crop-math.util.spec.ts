// apps/tool-passport-photo/src/utils/crop-math.util.spec.ts
import { describe, it, expect } from 'vitest';
import {
  applyZoomToCropRect,
  clampCropRect,
  computeZoomFromCrop,
  createDefaultCropRect,
  getRotatedDimensions,
  resizeCropFromHandle
} from './crop-math.util';

describe('crop-math.util', () => {
  it('computes rotated bounding dimensions for 90-degree increments', () => {
    expect(getRotatedDimensions(1200, 800, 0)).toEqual({ width: 1200, height: 800 });
    expect(getRotatedDimensions(1200, 800, 90)).toEqual({ width: 800, height: 1200 });
    expect(getRotatedDimensions(1200, 800, 180)).toEqual({ width: 1200, height: 800 });
    expect(getRotatedDimensions(1200, 800, 270)).toEqual({ width: 800, height: 1200 });
  });

  it('creates a centered crop rect locked to target aspect ratio', () => {
    const rect = createDefaultCropRect(1600, 1200, 35 / 45);
    expect(rect.width / rect.height).toBeCloseTo(35 / 45, 4);
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.y).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(1600);
    expect(rect.y + rect.height).toBeLessThanOrEqual(1200);
  });

  it('clamps crop rect inside image bounds while preserving aspect ratio', () => {
    const clamped = clampCropRect(
      { x: -50, y: 1100, width: 400, height: 400 },
      1000,
      1000,
      1
    );
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBe(600);
    expect(clamped.width).toBe(400);
    expect(clamped.height).toBe(400);
  });

  it('resizes from corner handle with locked aspect ratio and anchored opposite corner', () => {
    const start = { x: 200, y: 200, width: 400, height: 400 };
    const resized = resizeCropFromHandle(start, 'se', -100, -100, 1000, 1000, 1);
    expect(resized.x).toBe(200);
    expect(resized.y).toBe(200);
    expect(resized.width).toBeCloseTo(300, 2);
    expect(resized.height).toBeCloseTo(300, 2);
  });

  it('applies zoom around crop center and computes zoom back accurately', () => {
    const start = createDefaultCropRect(1000, 1000, 1);
    const zoomed = applyZoomToCropRect(start, 2, 1000, 1000, 1);
    expect(zoomed.width).toBeCloseTo(500, 1);
    expect(computeZoomFromCrop(zoomed, 1000, 1000, 1)).toBeCloseTo(2, 1);
  });
});
