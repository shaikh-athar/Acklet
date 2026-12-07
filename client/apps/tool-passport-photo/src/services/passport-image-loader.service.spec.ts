// apps/tool-passport-photo/src/services/passport-image-loader.service.spec.ts
import { describe, it, expect } from 'vitest';
import {
  PassportImageLoaderService,
  detectImageSignature,
  parseJpegExifOrientation
} from './passport-image-loader.service';

describe('passport-image-loader.service', () => {
  const loader = new PassportImageLoaderService();

  it('accepts valid JPG, PNG, WebP, and HEIC files and rejects unsupported types', () => {
    const jpg = new File([new Uint8Array(100)], 'portrait.jpg', { type: 'image/jpeg' });
    const png = new File([new Uint8Array(100)], 'portrait.png', { type: 'image/png' });
    const webp = new File([new Uint8Array(100)], 'portrait.webp', { type: 'image/webp' });
    const heic = new File([new Uint8Array(100)], 'portrait.heic', { type: 'image/heic' });
    const pdf = new File([new Uint8Array(100)], 'doc.pdf', { type: 'application/pdf' });
    const empty = new File([], 'empty.jpg', { type: 'image/jpeg' });

    expect(loader.validateBasicFile(jpg).valid).toBe(true);
    expect(loader.validateBasicFile(png).valid).toBe(true);
    expect(loader.validateBasicFile(webp).valid).toBe(true);
    expect(loader.validateBasicFile(heic).valid).toBe(true);

    const pdfRes = loader.validateBasicFile(pdf);
    expect(pdfRes.valid).toBe(false);
    expect(pdfRes.error).toContain('Unsupported file type');

    const emptyRes = loader.validateBasicFile(empty);
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.error).toContain('empty');
  });

  it('detects magic bytes for JPEG, PNG, WebP, HEIC, and unknown files', () => {
    expect(
      detectImageSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))
    ).toBe('jpeg');

    expect(
      detectImageSignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))
    ).toBe('png');

    expect(
      detectImageSignature(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))
    ).toBe('webp');

    expect(
      detectImageSignature(new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]))
    ).toBe('heic');

    expect(
      detectImageSignature(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0, 0, 0, 0]))
    ).toBe('unknown');
  });

  it('parses EXIF orientation tag from JPEG APP1 header', () => {
    // Minimal JPEG with APP1 Exif\0\0 + Little-endian TIFF IFD0 containing tag 0x0112 = 6
    const buf = new Uint8Array(64);
    buf.set([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x26], 0);
    buf.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6); // Exif\0\0
    // TIFF start at offset 12: 'II', 42, IFD0 offset = 8
    buf.set([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00], 12);
    // IFD0 at offset 20: 1 entry
    buf.set([0x01, 0x00], 20);
    // Entry: tag 0x0112 (LE: 12 01), type SHORT (03 00), count 1, value 6
    buf.set([0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00], 22);

    expect(parseJpegExifOrientation(buf)).toBe(6);
  });
});
