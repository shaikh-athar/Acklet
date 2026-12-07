// apps/tool-passport-photo/src/services/passport-export.service.spec.ts
import { describe, it, expect } from 'vitest';
import {
  compressToTargetSize,
  INITIAL_JPEG_QUALITY,
  MIN_ACCEPTABLE_JPEG_QUALITY
} from './passport-export.service';

function makeFakeBlob(size: number, type = 'image/jpeg'): Blob {
  return new Blob([new Uint8Array(size)], { type });
}

describe('compressToTargetSize', () => {
  it('keeps initial high quality when output already fits under target bytes', async () => {
    const result = await compressToTargetSize({
      format: 'jpg',
      dpi: 300,
      targetMaxBytes: 150 * 1024,
      encodeCanvas: async (_fmt, quality) => makeFakeBlob(Math.round(quality * 100 * 1024)),
      injectDpi: async blob => blob
    });

    expect(result.underTarget).toBe(true);
    expect(result.qualityUsed).toBe(INITIAL_JPEG_QUALITY);
    expect(result.warningMessage).toBeNull();
    expect(result.iterations).toBe(1);
  });

  it('iteratively binary-searches JPEG quality to stay under target byte ceiling', async () => {
    // Simulated curve: 250 KB at q=1.0, linearly proportional to quality
    const target = 140 * 1024;
    const result = await compressToTargetSize({
      format: 'jpg',
      dpi: 300,
      targetMaxBytes: target,
      encodeCanvas: async (_fmt, quality) => makeFakeBlob(Math.round(quality * 250 * 1024)),
      injectDpi: async blob => blob
    });

    expect(result.underTarget).toBe(true);
    expect(result.blob.size).toBeLessThanOrEqual(target);
    expect(result.qualityUsed).toBeGreaterThanOrEqual(MIN_ACCEPTABLE_JPEG_QUALITY);
    expect(result.qualityUsed).toBeLessThan(INITIAL_JPEG_QUALITY);
    // 140/250 = 0.56 -> binary search should land close to 0.55-0.56
    expect(result.qualityUsed).toBeGreaterThan(0.52);
    expect(result.warningMessage).toBeNull();
  });

  it('returns clear guidance warning when minimum acceptable quality still exceeds target', async () => {
    const target = 30 * 1024;
    const result = await compressToTargetSize({
      format: 'jpg',
      dpi: 300,
      targetMaxBytes: target,
      encodeCanvas: async (_fmt, quality) =>
        makeFakeBlob(Math.round(50 * 1024 + quality * 150 * 1024)),
      injectDpi: async blob => blob
    });

    expect(result.underTarget).toBe(false);
    expect(result.qualityUsed).toBe(MIN_ACCEPTABLE_JPEG_QUALITY);
    expect(result.warningMessage).toContain('Could not reach under');
  });

  it('warns when PNG output exceeds target size and suggests switching to JPG', async () => {
    const result = await compressToTargetSize({
      format: 'png',
      dpi: 300,
      targetMaxBytes: 100 * 1024,
      encodeCanvas: async () => makeFakeBlob(220 * 1024, 'image/png'),
      injectDpi: async blob => blob
    });

    expect(result.underTarget).toBe(false);
    expect(result.warningMessage).toContain('Switch format to JPG');
  });
});
