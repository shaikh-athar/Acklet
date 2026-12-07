// apps/tool-passport-photo/src/utils/dpi-metadata.util.spec.ts
import { describe, it, expect } from 'vitest';
import { injectDpiIntoJpegBytes, injectDpiIntoPngBytes } from './dpi-metadata.util';

describe('dpi-metadata.util', () => {
  it('inserts a JFIF APP0 DPI segment into a raw JPEG stream without APP0', () => {
    const rawJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x00]);
    const tagged = injectDpiIntoJpegBytes(rawJpeg, 300);

    expect(tagged.length).toBe(rawJpeg.length + 18);
    expect(tagged[2]).toBe(0xff);
    expect(tagged[3]).toBe(0xe0);
    expect(tagged[13]).toBe(1); // DPI units
    expect((tagged[14] << 8) | tagged[15]).toBe(300);
    expect((tagged[16] << 8) | tagged[17]).toBe(300);
  });

  it('updates an existing JFIF APP0 segment in place', () => {
    const jfifJpeg = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xe0, 0x00, 0x10,
      0x4a, 0x46, 0x49, 0x46, 0x00,
      0x01, 0x01,
      0x00, 0x00, 0x48, 0x00, 0x48,
      0x00, 0x00,
      0xff, 0xd9
    ]);

    const tagged = injectDpiIntoJpegBytes(jfifJpeg, 300);
    expect(tagged.length).toBe(jfifJpeg.length);
    expect(tagged[13]).toBe(1);
    expect((tagged[14] << 8) | tagged[15]).toBe(300);
    expect((tagged[16] << 8) | tagged[17]).toBe(300);
  });

  it('injects a valid PNG pHYs chunk with 300 DPI pixels-per-meter', () => {
    // Minimal PNG header (8) + IHDR chunk (25) + IEND (12) = 45 bytes
    const minimalPng = new Uint8Array(45);
    minimalPng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    // IHDR length 13
    minimalPng[11] = 13;
    minimalPng.set([0x49, 0x48, 0x44, 0x52], 12);
    // IEND at offset 33
    minimalPng.set([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44], 33);

    const tagged = injectDpiIntoPngBytes(minimalPng, 300);
    expect(tagged.length).toBe(minimalPng.length + 21);

    const chunkType = String.fromCharCode(tagged[37], tagged[38], tagged[39], tagged[40]);
    expect(chunkType).toBe('pHYs');

    const view = new DataView(tagged.buffer);
    const expectedPpm = Math.round(300 / 0.0254); // 11811
    expect(view.getUint32(41, false)).toBe(expectedPpm);
    expect(view.getUint32(45, false)).toBe(expectedPpm);
    expect(tagged[49]).toBe(1); // meter unit
  });
});
