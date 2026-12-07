// apps/tool-photo-metadata/tests/unit/webp-handler.unit.spec.ts
import { describe, it, expect, beforeAll } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import webpDecode, { init as initWebpDecode } from '@jsquash/webp/decode.js';
import webpEncode, { init as initWebpEncode } from '@jsquash/webp/encode.js';
import {
  VP8X_FLAG_ALPHA,
  VP8X_FLAG_ANIMATION,
  VP8X_FLAG_EXIF,
  VP8X_FLAG_ICCP,
  VP8X_FLAG_XMP,
  cleanWebpBytes,
  parseWebpMetadata,
  walkWebpChunks,
} from '../../src/engine/webp-metadata.handler';
import { verifyCleanedOutput } from '../../src/engine/metadata-verifier';
import {
  concatUint8Arrays,
  readUint32LE,
  writeUint32LE,
} from '../../src/engine/binary-reader.util';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_NODE_MODULES = path.resolve(__dirname, '../../../../node_modules');

async function loadWasm(relPath: string): Promise<WebAssembly.Module> {
  const buf = fs.readFileSync(path.join(CLIENT_NODE_MODULES, relPath));
  return WebAssembly.compile(buf);
}

function buildWebpChunk(fourCC: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length % 2 === 1 ? 1 : 0;
  const out = new Uint8Array(8 + payload.length + pad);
  for (let i = 0; i < 4; i++) out[i] = fourCC.charCodeAt(i);
  writeUint32LE(out, 4, payload.length);
  out.set(payload, 8);
  return out;
}

function wrapRiffWebp(chunks: Uint8Array[]): Uint8Array {
  const body = concatUint8Arrays(chunks);
  const riff = new Uint8Array(12);
  riff.set(new TextEncoder().encode('RIFF'), 0);
  writeUint32LE(riff, 4, 4 + body.length);
  riff.set(new TextEncoder().encode('WEBP'), 8);
  return concatUint8Arrays([riff, body]);
}

function buildVp8x(flags: number, width: number, height: number): Uint8Array {
  const p = new Uint8Array(10);
  p[0] = flags;
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  p[4] = wMinus1 & 0xff;
  p[5] = (wMinus1 >> 8) & 0xff;
  p[6] = (wMinus1 >> 16) & 0xff;
  p[7] = hMinus1 & 0xff;
  p[8] = (hMinus1 >> 8) & 0xff;
  p[9] = (hMinus1 >> 16) & 0xff;
  return buildWebpChunk('VP8X', p);
}

function buildIcc(name: string): Uint8Array {
  const enc = new TextEncoder();
  const nameBytes = enc.encode(name + '\0');
  const tagStart = 144;
  const tagSize = 12 + nameBytes.length;
  const icc = new Uint8Array(tagStart + tagSize);
  const v = new DataView(icc.buffer);
  v.setUint32(0, icc.length, false);
  icc.set(enc.encode('acsp'), 36);
  v.setUint32(128, 1, false);
  icc.set(enc.encode('desc'), 132);
  v.setUint32(136, tagStart, false);
  v.setUint32(140, tagSize, false);
  icc.set(enc.encode('desc'), tagStart);
  v.setUint32(tagStart + 8, nameBytes.length, false);
  icc.set(nameBytes, tagStart + 12);
  return icc;
}

function buildMinimalTiff(make: string, withGps: boolean): Uint8Array {
  const buf = new Uint8Array(512);
  const view = new DataView(buf.buffer);
  const enc = new TextEncoder();
  buf[0] = 0x49;
  buf[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);

  let dataCursor = 200;
  const mkBytes = enc.encode(make + '\0');
  const mkPtr = dataCursor;
  buf.set(mkBytes, mkPtr);
  dataCursor += mkBytes.length + (mkBytes.length % 2);

  view.setUint16(8, withGps ? 2 : 1, true);
  view.setUint16(10, 0x010f, true);
  view.setUint16(12, 2, true);
  view.setUint32(14, mkBytes.length, true);
  view.setUint32(18, mkPtr, true);

  if (withGps) {
    const gpsOff = 100;
    view.setUint16(22, 0x8825, true);
    view.setUint16(24, 4, true);
    view.setUint32(26, 1, true);
    view.setUint32(30, gpsOff, true);
    view.setUint32(34, 0, true);

    const writeRat = (pairs: Array<[number, number]>) => {
      const ptr = dataCursor;
      pairs.forEach(([n, d], idx) => {
        view.setUint32(ptr + idx * 8, n, true);
        view.setUint32(ptr + idx * 8 + 4, d, true);
      });
      dataCursor += pairs.length * 8;
      return ptr;
    };
    const latPtr = writeRat([[35, 1], [40, 1], [0, 1]]);
    const lonPtr = writeRat([[139, 1], [45, 1], [0, 1]]);

    view.setUint16(gpsOff, 4, true);
    const entries = [
      { tag: 1, type: 2, count: 2, inline: enc.encode('N\0\0\0') },
      { tag: 2, type: 5, count: 3, val: latPtr },
      { tag: 3, type: 2, count: 2, inline: enc.encode('E\0\0\0') },
      { tag: 4, type: 5, count: 3, val: lonPtr },
    ];
    entries.forEach((e, idx) => {
      const off = gpsOff + 2 + idx * 12;
      view.setUint16(off, e.tag, true);
      view.setUint16(off + 2, e.type, true);
      view.setUint32(off + 4, e.count, true);
      if (e.inline) buf.set(e.inline, off + 8);
      else view.setUint32(off + 8, e.val!, true);
    });
    view.setUint32(gpsOff + 2 + 4 * 12, 0, true);
  } else {
    view.setUint32(22, 0, true);
  }
  return buf.slice(0, dataCursor);
}

describe('WebP RIFF/VP8X Handler (Unit)', () => {
  let lossyBitstream: Uint8Array;
  let losslessBitstream: Uint8Array;
  const enc = new TextEncoder();

  beforeAll(async () => {
    await Promise.all([
      loadWasm('@jsquash/webp/codec/dec/webp_dec.wasm').then((m) => initWebpDecode(m)),
      loadWasm('@jsquash/webp/codec/enc/webp_enc.wasm').then((m) => initWebpEncode(m)),
    ]);
    const rgba = new Uint8ClampedArray(12 * 10 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = (i * 5) % 255;
      rgba[i + 1] = (i * 9) % 255;
      rgba[i + 2] = (i * 13) % 255;
      rgba[i + 3] = 255;
    }
    const baseLossy = new Uint8Array(await webpEncode({ data: rgba, width: 12, height: 10, colorSpace: 'srgb' }, { lossless: 0 }));
    lossyBitstream = baseLossy.subarray(12);
    const baseLossless = new Uint8Array(await webpEncode({ data: rgba, width: 12, height: 10, colorSpace: 'srgb' }, { lossless: 1 }));
    losslessBitstream = baseLossless.subarray(12);
  });

  it('parses VP8 lossy and VP8L lossless dimensions, odd-padded chunks, ICCP, EXIF, XMP', () => {
    const simpleLossy = wrapRiffWebp([lossyBitstream]);
    const parsedLossy = parseWebpMetadata(simpleLossy);
    expect(parsedLossy.width).toBe(12);
    expect(parsedLossy.height).toBe(10);
    expect(parsedLossy.hasHiddenMetadata).toBe(false);

    const simpleLossless = wrapRiffWebp([losslessBitstream]);
    const parsedLossless = parseWebpMetadata(simpleLossless);
    expect(parsedLossless.width).toBe(12);
    expect(parsedLossless.height).toBe(10);

    // Odd-length XMP payload (make length odd so RIFF padding byte is exercised)
    const xmpOdd = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="Odd"/></rdf:RDF></x:xmpmeta>`;
    const xmpBytes = enc.encode(xmpOdd.length % 2 === 0 ? xmpOdd + ' ' : xmpOdd);
    expect(xmpBytes.length % 2).toBe(1);

    const webp = wrapRiffWebp([
      buildVp8x(VP8X_FLAG_ICCP | VP8X_FLAG_EXIF | VP8X_FLAG_XMP, 12, 10),
      buildWebpChunk('ICCP', buildIcc('Display P3')),
      losslessBitstream,
      buildWebpChunk('EXIF', buildMinimalTiff('Sony', true)),
      buildWebpChunk('XMP ', xmpBytes),
    ]);

    const chunks = walkWebpChunks(webp);
    expect(chunks.map((c) => c.fourCC)).toEqual(['VP8X', 'ICCP', 'VP8L', 'EXIF', 'XMP ']);
    const xmpChunk = chunks.find((c) => c.fourCC === 'XMP ')!;
    expect(xmpChunk.payload.length % 2).toBe(1);
    expect(xmpChunk.rawWithPadding.length).toBe(8 + xmpChunk.payload.length + 1);

    const parsed = parseWebpMetadata(webp);
    expect(parsed.hasColorProfile).toBe(true);
    expect(parsed.colorProfileName).toBe('Display P3');
    expect(parsed.hasExif).toBe(true);
    expect(parsed.hasXmp).toBe(true);
    expect(parsed.gps).not.toBeNull();
  });

  it('recalculates RIFF size accurately and strips VP8X when no extended flags remain (EXIF+XMP removed, no ICCP/Alpha/Anim)', async () => {
    const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="WebP"/></rdf:RDF></x:xmpmeta>`;
    const webp = wrapRiffWebp([
      buildVp8x(VP8X_FLAG_EXIF | VP8X_FLAG_XMP, 12, 10),
      losslessBitstream,
      buildWebpChunk('EXIF', buildMinimalTiff('Canon', true)),
      buildWebpChunk('XMP ', enc.encode(xmp)),
    ]);

    const cleaned = cleanWebpBytes(webp, { mode: 'all', keepColorProfileAndOrientation: true });
    expect(readUint32LE(cleaned, 4)).toBe(cleaned.length - 8);

    const chunksAfter = walkWebpChunks(cleaned);
    // When all VP8X flags become 0, VP8X chunk should be stripped so it becomes a clean simple WebP
    expect(chunksAfter.some((c) => c.fourCC === 'VP8X')).toBe(false);
    expect(chunksAfter.map((c) => c.fourCC)).toEqual(['VP8L']);

    const ver = await verifyCleanedOutput(cleaned, 'webp', { mode: 'all', keepColorProfileAndOrientation: true });
    expect(ver.passed).toBe(true);

    const decoded = await webpDecode(cleaned.buffer.slice(cleaned.byteOffset, cleaned.byteOffset + cleaned.byteLength));
    expect(decoded.width).toBe(12);
    expect(decoded.height).toBe(10);
  });

  it('keeps VP8X with valid flags when Alpha (0x10), Animation (0x02), or ICCP (0x20) remain; clears ICCP when keepColorProfileAndOrientation is OFF', async () => {
    const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="Anim"/></rdf:RDF></x:xmpmeta>`;
    const alphChunk = buildWebpChunk('ALPH', new Uint8Array([0x00, 0x01, 0x02, 0x03]));
    const animChunk = buildWebpChunk('ANIM', new Uint8Array([0, 0, 0, 0, 0, 0]));
    const webp = wrapRiffWebp([
      buildVp8x(VP8X_FLAG_ICCP | VP8X_FLAG_ALPHA | VP8X_FLAG_ANIMATION | VP8X_FLAG_EXIF | VP8X_FLAG_XMP, 12, 10),
      buildWebpChunk('ICCP', buildIcc('sRGB')),
      animChunk,
      alphChunk,
      losslessBitstream,
      buildWebpChunk('EXIF', buildMinimalTiff('Fuji', true)),
      buildWebpChunk('XMP ', enc.encode(xmp)),
    ]);

    // Keep ICCP ON
    const keptIcc = cleanWebpBytes(webp, { mode: 'all', keepColorProfileAndOrientation: true });
    const chunksOn = walkWebpChunks(keptIcc);
    const vp8xOn = chunksOn.find((c) => c.fourCC === 'VP8X')!;
    expect(vp8xOn.payload[0]).toBe(VP8X_FLAG_ICCP | VP8X_FLAG_ALPHA | VP8X_FLAG_ANIMATION);
    expect(chunksOn.some((c) => c.fourCC === 'ICCP')).toBe(true);
    expect(readUint32LE(keptIcc, 4)).toBe(keptIcc.length - 8);

    // Keep ICCP OFF -> ICCP chunk removed, VP8X keeps ALPHA | ANIMATION
    const noIcc = cleanWebpBytes(webp, { mode: 'all', keepColorProfileAndOrientation: false });
    const chunksOff = walkWebpChunks(noIcc);
    const vp8xOff = chunksOff.find((c) => c.fourCC === 'VP8X')!;
    expect(vp8xOff.payload[0]).toBe(VP8X_FLAG_ALPHA | VP8X_FLAG_ANIMATION);
    expect(chunksOff.some((c) => c.fourCC === 'ICCP')).toBe(false);
    expect(readUint32LE(noIcc, 4)).toBe(noIcc.length - 8);

    const verOff = await verifyCleanedOutput(noIcc, 'webp', { mode: 'all', keepColorProfileAndOrientation: false });
    expect(verOff.passed).toBe(true);
  });

  it('handles location-only mode with odd-padded XMP and updates RIFF/VP8X cleanly', async () => {
    const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmp:CreatorTool="KeepMe" photoshop:City="Osaka"/></rdf:RDF></x:xmpmeta>`;
    const webp = wrapRiffWebp([
      buildVp8x(VP8X_FLAG_EXIF | VP8X_FLAG_XMP, 12, 10),
      losslessBitstream,
      buildWebpChunk('EXIF', buildMinimalTiff('Olympus', true)),
      buildWebpChunk('XMP ', enc.encode(xmp)),
    ]);

    const cleaned = cleanWebpBytes(webp, { mode: 'location-only', keepColorProfileAndOrientation: true });
    expect(readUint32LE(cleaned, 4)).toBe(cleaned.length - 8);
    const ver = await verifyCleanedOutput(cleaned, 'webp', { mode: 'location-only', keepColorProfileAndOrientation: true });
    expect(ver.passed).toBe(true);
    expect(ver.gpsPresent).toBe(false);
    expect(ver.exifPresent).toBe(true);
    expect(ver.xmpPresent).toBe(true);

    const parsed = parseWebpMetadata(cleaned);
    expect(parsed.gps).toBeNull();
    expect(parsed.tags.some((t) => t.label === 'Camera make' && t.value === 'Olympus')).toBe(true);
    expect(parsed.tags.some((t) => t.label === 'Creator software (XMP)' && t.value === 'KeepMe')).toBe(true);
  });

  it('rejects corrupted, truncated, or invalid RIFF/WEBP containers', () => {
    expect(() => walkWebpChunks(new Uint8Array(0))).toThrow();
    expect(() => walkWebpChunks(new TextEncoder().encode('RIFF\x00\x00\x00\x00PNG '))).toThrow();

    // Chunk claims 9999 bytes but buffer is tiny
    const badChunk = wrapRiffWebp([new Uint8Array([0x56, 0x50, 0x38, 0x20, 0x0f, 0x27, 0x00, 0x00, 0x01, 0x02])]);
    expect(() => walkWebpChunks(badChunk)).toThrow();
  });
});
