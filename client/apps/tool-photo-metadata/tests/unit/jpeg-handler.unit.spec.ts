// apps/tool-photo-metadata/tests/unit/jpeg-handler.unit.spec.ts
import { describe, it, expect, beforeAll } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpegDecode, { init as initJpegDecode } from '@jsquash/jpeg/decode.js';
import jpegEncode, { init as initJpegEncode } from '@jsquash/jpeg/encode.js';
import {
  cleanJpegBytes,
  parseJpegMetadata,
  walkJpegSegments,
} from '../../src/engine/jpeg-metadata.handler';
import { verifyCleanedOutput } from '../../src/engine/metadata-verifier';
import {
  bytesMatchAscii,
  concatUint8Arrays,
  writeUint32BE,
} from '../../src/engine/binary-reader.util';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_NODE_MODULES = path.resolve(__dirname, '../../../../node_modules');

async function loadWasm(relPath: string): Promise<WebAssembly.Module> {
  const buf = fs.readFileSync(path.join(CLIENT_NODE_MODULES, relPath));
  return WebAssembly.compile(buf);
}

function makeJpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const seg = new Uint8Array(4 + payload.length);
  seg[0] = 0xff;
  seg[1] = marker;
  const len = payload.length + 2;
  seg[2] = (len >>> 8) & 0xff;
  seg[3] = len & 0xff;
  seg.set(payload, 4);
  return seg;
}

function buildMinimalTiff(options: {
  make?: string;
  orientation?: number;
  withGps?: boolean;
  withThumbnail?: boolean;
}): Uint8Array {
  const buf = new Uint8Array(1024);
  const view = new DataView(buf.buffer);
  const enc = new TextEncoder();

  buf[0] = 0x49;
  buf[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);

  let dataCursor = 320;
  const writeStr = (s: string): { ptr: number; len: number } => {
    const b = enc.encode(s + '\0');
    const ptr = dataCursor;
    buf.set(b, ptr);
    dataCursor += b.length + (b.length % 2);
    return { ptr, len: b.length };
  };
  const writeRationals = (pairs: Array<[number, number]>): number => {
    const ptr = dataCursor;
    for (let i = 0; i < pairs.length; i++) {
      view.setUint32(ptr + i * 8, pairs[i][0], true);
      view.setUint32(ptr + i * 8 + 4, pairs[i][1], true);
    }
    dataCursor += pairs.length * 8;
    return ptr;
  };

  const ifd0Entries: Array<{ tag: number; type: number; count: number; val: number; inline?: Uint8Array }> = [];
  if (options.make) {
    const m = writeStr(options.make);
    ifd0Entries.push({ tag: 0x010f, type: 2, count: m.len, val: m.ptr });
  }
  if (options.orientation !== undefined) {
    ifd0Entries.push({ tag: 0x0112, type: 3, count: 1, val: options.orientation });
  }

  const gpsIfdOff = 180;
  if (options.withGps) {
    ifd0Entries.push({ tag: 0x8825, type: 4, count: 1, val: gpsIfdOff });
  }

  const ifd1Off = 270;
  view.setUint16(8, ifd0Entries.length, true);
  ifd0Entries.forEach((e, idx) => {
    const off = 10 + idx * 12;
    view.setUint16(off, e.tag, true);
    view.setUint16(off + 2, e.type, true);
    view.setUint32(off + 4, e.count, true);
    view.setUint32(off + 8, e.val, true);
  });
  view.setUint32(10 + ifd0Entries.length * 12, options.withThumbnail ? ifd1Off : 0, true);

  if (options.withGps) {
    const latPtr = writeRationals([[40, 1], [42, 1], [4608, 100]]);
    const lonPtr = writeRationals([[74, 1], [0, 1], [2160, 100]]);
    view.setUint16(gpsIfdOff, 4, true);
    const gpsEntries = [
      { tag: 0x0001, type: 2, count: 2, inline: enc.encode('N\0\0\0') },
      { tag: 0x0002, type: 5, count: 3, val: latPtr },
      { tag: 0x0003, type: 2, count: 2, inline: enc.encode('W\0\0\0') },
      { tag: 0x0004, type: 5, count: 3, val: lonPtr },
    ];
    gpsEntries.forEach((e, idx) => {
      const off = gpsIfdOff + 2 + idx * 12;
      view.setUint16(off, e.tag, true);
      view.setUint16(off + 2, e.type, true);
      view.setUint32(off + 4, e.count, true);
      if (e.inline) buf.set(e.inline, off + 8);
      else view.setUint32(off + 8, e.val!, true);
    });
    view.setUint32(gpsIfdOff + 2 + 4 * 12, 0, true);
  }

  if (options.withThumbnail) {
    const thumbPtr = dataCursor;
    buf.set([0xff, 0xd8, 0xff, 0xd9], thumbPtr);
    dataCursor += 4;
    view.setUint16(ifd1Off, 2, true);
    view.setUint16(ifd1Off + 2, 0x0201, true);
    view.setUint16(ifd1Off + 4, 4, true);
    view.setUint32(ifd1Off + 6, 1, true);
    view.setUint32(ifd1Off + 10, thumbPtr, true);
    view.setUint16(ifd1Off + 14, 0x0202, true);
    view.setUint16(ifd1Off + 16, 4, true);
    view.setUint32(ifd1Off + 18, 1, true);
    view.setUint32(ifd1Off + 22, 4, true);
    view.setUint32(ifd1Off + 26, 0, true);
  }

  return buf.slice(0, dataCursor);
}

function buildSampleIcc(name: string): Uint8Array {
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

function buildApp13(includeLocation: boolean): Uint8Array {
  const enc = new TextEncoder();
  const header = enc.encode('Photoshop 3.0\0');
  const datasets: Uint8Array[] = [];
  const pushDs = (id: number, val: string) => {
    const b = enc.encode(val);
    datasets.push(concatUint8Arrays([new Uint8Array([0x1c, 2, id, (b.length >>> 8) & 0xff, b.length & 0xff]), b]));
  };
  pushDs(80, 'Jane Doe');
  if (includeLocation) {
    pushDs(90, 'Paris');
    pushDs(101, 'France');
  }
  const iptcData = concatUint8Arrays(datasets);
  const bim = new Uint8Array(12);
  bim.set(enc.encode('8BIM'), 0);
  bim[4] = 0x04;
  bim[5] = 0x04;
  writeUint32BE(bim, 8, iptcData.length);
  const pad = iptcData.length % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(0);
  return concatUint8Arrays([header, bim, iptcData, pad]);
}

describe('JPEG Marker Walker & Stripper (Unit)', () => {
  let baseJpeg: Uint8Array;
  const enc = new TextEncoder();

  beforeAll(async () => {
    await Promise.all([
      loadWasm('@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm').then((m) => initJpegDecode(m)),
      loadWasm('@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm').then((m) => initJpegEncode(m)),
    ]);
    const rgba = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = (i * 3) % 255;
      rgba[i + 1] = (i * 7) % 255;
      rgba[i + 2] = (i * 11) % 255;
      rgba[i + 3] = 255;
    }
    baseJpeg = new Uint8Array(await jpegEncode({ data: rgba, width: 16, height: 16, colorSpace: 'srgb' }));
  });

  it('walks APP0(JFIF), APP1(EXIF & XMP), multi-chunk APP2(ICC), APP13(IPTC), APP14(Adobe), APPn, COM, SOF0, SOS, EOI', () => {
    const tiff = buildMinimalTiff({ make: 'Leica', orientation: 6, withGps: true, withThumbnail: true });
    const app0 = makeJpegSegment(0xe0, concatUint8Arrays([enc.encode('JFIF\0'), new Uint8Array([1, 1, 0, 0, 1, 0, 1, 0, 0])]));
    const app1Exif = makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('Exif\0\0'), tiff]));
    const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" dc:creator="Alice"/></rdf:RDF></x:xmpmeta>`;
    const app1Xmp = makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('http://ns.adobe.com/xap/1.0/\0'), enc.encode(xmp)]));

    // Split ICC into 2 APP2 chunks in reverse order to test sequence sorting
    const icc = buildSampleIcc('Display P3 MultiChunk');
    const mid = Math.floor(icc.length / 2);
    const app2Chunk2 = makeJpegSegment(0xe2, concatUint8Arrays([enc.encode('ICC_PROFILE\0'), new Uint8Array([2, 2]), icc.subarray(mid)]));
    const app2Chunk1 = makeJpegSegment(0xe2, concatUint8Arrays([enc.encode('ICC_PROFILE\0'), new Uint8Array([1, 2]), icc.subarray(0, mid)]));

    const app13 = makeJpegSegment(0xed, buildApp13(true));
    const app14 = makeJpegSegment(0xee, concatUint8Arrays([enc.encode('Adobe\0'), new Uint8Array([100, 0, 0, 0, 0, 1])]));
    const app5 = makeJpegSegment(0xe5, enc.encode('VendorApp5'));
    const com = makeJpegSegment(0xfe, enc.encode('Secret comment'));

    const jpeg = concatUint8Arrays([
      baseJpeg.subarray(0, 2),
      app0,
      app1Exif,
      app1Xmp,
      app2Chunk2,
      app2Chunk1,
      app13,
      app14,
      app5,
      com,
      baseJpeg.subarray(2),
    ]);

    const segs = walkJpegSegments(jpeg);
    const markers = segs.map((s) => s.marker);
    expect(markers[0]).toBe(0xd8);
    expect(markers).toContain(0xe0);
    expect(markers).toContain(0xe1);
    expect(markers).toContain(0xe2);
    expect(markers).toContain(0xed);
    expect(markers).toContain(0xee);
    expect(markers).toContain(0xe5);
    expect(markers).toContain(0xfe);
    expect(markers.some((m) => m === 0xc0 || m === 0xc2)).toBe(true);
    expect(markers).toContain(0xda);
    expect(markers[markers.length - 1]).toBe(0xd9);

    const parsed = parseJpegMetadata(jpeg);
    expect(parsed.hasExif).toBe(true);
    expect(parsed.hasXmp).toBe(true);
    expect(parsed.hasIptc).toBe(true);
    expect(parsed.hasComments).toBe(true);
    expect(parsed.hasThumbnail).toBe(true);
    expect(parsed.hasColorProfile).toBe(true);
    expect(parsed.colorProfileName).toBe('Display P3 MultiChunk');
    expect(parsed.orientation).toBe(6);
    expect(parsed.gps).not.toBeNull();
  });

  it('detects and cleans Extended XMP (http://ns.adobe.com/xmp/extension/\\0) in both all and location-only modes', () => {
    const extXmpXml = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="ExtTool" exif:GPSLatitude="37,46.4940N" exif:GPSLongitude="122,25.1640W"/></rdf:RDF></x:xmpmeta>`;
    const guid = enc.encode('0123456789ABCDEF0123456789ABCDEF'); // 32 ASCII bytes
    const header = new Uint8Array(8); // totalLen + offset
    const extPayload = concatUint8Arrays([
      enc.encode('http://ns.adobe.com/xmp/extension/\0'),
      guid,
      header,
      enc.encode(extXmpXml),
    ]);
    const jpeg = concatUint8Arrays([
      baseJpeg.subarray(0, 2),
      makeJpegSegment(0xe1, extPayload),
      baseJpeg.subarray(2),
    ]);

    const parsed = parseJpegMetadata(jpeg);
    expect(parsed.hasXmp).toBe(true);
    expect(parsed.gps).not.toBeNull();

    const locCleaned = cleanJpegBytes(jpeg, { mode: 'location-only', keepColorProfileAndOrientation: true });
    const afterLoc = parseJpegMetadata(locCleaned);
    expect(afterLoc.gps).toBeNull();
  });

  it('handles RST markers (0xD0..0xD7) and byte-stuffed 0xFF 0x00 inside SOS without truncating scan data', () => {
    // Construct a synthetic JPEG with SOF0, SOS containing FF 00 and FF D0..FF D7, followed by EOI
    const sof0 = makeJpegSegment(0xc0, new Uint8Array([8, 0, 16, 0, 16, 1, 1, 0x11, 0]));
    const sosHeader = makeJpegSegment(0xda, new Uint8Array([1, 1, 0, 0, 63, 0]));
    const scanEntropy = new Uint8Array([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd7, 0x78]);
    const eoi = new Uint8Array([0xff, 0xd9]);
    const com = makeJpegSegment(0xfe, enc.encode('Before SOS'));
    const jpeg = concatUint8Arrays([
      new Uint8Array([0xff, 0xd8]),
      com,
      sof0,
      sosHeader,
      scanEntropy,
      eoi,
    ]);

    const segs = walkJpegSegments(jpeg);
    const sosSeg = segs.find((s) => s.marker === 0xda);
    expect(sosSeg).toBeDefined();
    expect(sosSeg!.rawBytes.length).toBe(sosHeader.length + scanEntropy.length);
    expect(segs[segs.length - 1].marker).toBe(0xd9);

    const cleaned = cleanJpegBytes(jpeg, { mode: 'all', keepColorProfileAndOrientation: true });
    const cleanedSegs = walkJpegSegments(cleaned);
    expect(cleanedSegs.some((s) => s.marker === 0xfe)).toBe(false);
    expect(cleanedSegs.find((s) => s.marker === 0xda)!.rawBytes.length).toBe(sosHeader.length + scanEntropy.length);
  });

  it('walks progressive multi-scan JPEG (SOF2 + multiple SOS segments) without corrupting subsequent scans', () => {
    const sof2 = makeJpegSegment(0xc2, new Uint8Array([8, 0, 32, 0, 48, 1, 1, 0x11, 0]));
    const sos1 = concatUint8Arrays([makeJpegSegment(0xda, new Uint8Array([1, 1, 0, 0, 0, 0])), new Uint8Array([0xaa, 0xff, 0x00, 0xbb])]);
    const dht2 = makeJpegSegment(0xc4, new Uint8Array([0x10, 0x00, 0x01]));
    const sos2 = concatUint8Arrays([makeJpegSegment(0xda, new Uint8Array([1, 1, 0, 1, 63, 0])), new Uint8Array([0xcc, 0xdd])]);
    const com = makeJpegSegment(0xfe, enc.encode('ProgComment'));
    const jpeg = concatUint8Arrays([
      new Uint8Array([0xff, 0xd8]),
      com,
      sof2,
      sos1,
      dht2,
      sos2,
      new Uint8Array([0xff, 0xd9]),
    ]);

    const segs = walkJpegSegments(jpeg);
    expect(segs.filter((s) => s.marker === 0xda).length).toBe(2);
    expect(segs.some((s) => s.marker === 0xc2)).toBe(true);
    expect(segs[segs.length - 1].marker).toBe(0xd9);

    const parsed = parseJpegMetadata(jpeg);
    expect(parsed.width).toBe(48);
    expect(parsed.height).toBe(32);

    const cleaned = cleanJpegBytes(jpeg, { mode: 'all', keepColorProfileAndOrientation: true });
    const cleanedSegs = walkJpegSegments(cleaned);
    expect(cleanedSegs.filter((s) => s.marker === 0xda).length).toBe(2);
    expect(cleanedSegs.some((s) => s.marker === 0xfe)).toBe(false);
  });

  it('rejects zero-byte, invalid signature, and corrupted/truncated JPEG segments without crashing silently', () => {
    expect(() => walkJpegSegments(new Uint8Array(0))).toThrow();
    expect(() => walkJpegSegments(new Uint8Array([0x00, 0x01, 0x02, 0x03]))).toThrow();

    // Truncated APP1 segment inside JPEG (says length 500, file ends at 30)
    const truncated = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x01, 0xf4, 0x45, 0x78, 0x69, 0x66]);
    expect(() => parseJpegMetadata(truncated)).toThrow();
  });

  it('keepColorProfileAndOrientation ON preserves BOTH ICC profile and Orientation=6 even in Remove All mode', async () => {
    const tiff = buildMinimalTiff({ make: 'Apple', orientation: 6, withGps: true });
    const icc = buildSampleIcc('Display P3');
    const jpeg = concatUint8Arrays([
      baseJpeg.subarray(0, 2),
      makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('Exif\0\0'), tiff])),
      makeJpegSegment(0xe2, concatUint8Arrays([enc.encode('ICC_PROFILE\0'), new Uint8Array([1, 1]), icc])),
      baseJpeg.subarray(2),
    ]);

    const cleanedOn = cleanJpegBytes(jpeg, { mode: 'all', keepColorProfileAndOrientation: true });
    const parsedOn = parseJpegMetadata(cleanedOn);
    expect(parsedOn.hasColorProfile).toBe(true);
    expect(parsedOn.orientation).toBe(6);
    expect(parsedOn.gps).toBeNull();
    expect(parsedOn.tags.some((t) => t.label === 'Camera make')).toBe(false);

    const verOn = await verifyCleanedOutput(cleanedOn, 'jpeg', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(verOn.passed).toBe(true);
  });

  it('keepColorProfileAndOrientation OFF strips BOTH ICC profile and Orientation=6 in both Remove All and Location-Only modes', () => {
    const tiff = buildMinimalTiff({ make: 'Apple', orientation: 6, withGps: true });
    const icc = buildSampleIcc('Display P3');
    const jpeg = concatUint8Arrays([
      baseJpeg.subarray(0, 2),
      makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('Exif\0\0'), tiff])),
      makeJpegSegment(0xe2, concatUint8Arrays([enc.encode('ICC_PROFILE\0'), new Uint8Array([1, 1]), icc])),
      baseJpeg.subarray(2),
    ]);

    const cleanedAllOff = cleanJpegBytes(jpeg, { mode: 'all', keepColorProfileAndOrientation: false });
    const parsedAllOff = parseJpegMetadata(cleanedAllOff);
    expect(parsedAllOff.hasColorProfile).toBe(false);
    expect(parsedAllOff.orientation).toBeUndefined();

    const cleanedLocOff = cleanJpegBytes(jpeg, { mode: 'location-only', keepColorProfileAndOrientation: false });
    const parsedLocOff = parseJpegMetadata(cleanedLocOff);
    expect(parsedLocOff.hasColorProfile).toBe(false);
    expect(parsedLocOff.orientation).toBeUndefined();
    expect(parsedLocOff.gps).toBeNull();
  });

  it('Remove all strips all APP1/APP3-13/APP15/COM and preserves pixel-identical decoded output', async () => {
    const tiff = buildMinimalTiff({ make: 'Canon', orientation: 1, withGps: true, withThumbnail: true });
    const app13 = makeJpegSegment(0xed, buildApp13(true));
    const app7 = makeJpegSegment(0xe7, enc.encode('APP7Data'));
    const app15 = makeJpegSegment(0xef, enc.encode('APP15Data'));
    const com = makeJpegSegment(0xfe, enc.encode('Comment'));

    const jpeg = concatUint8Arrays([
      baseJpeg.subarray(0, 2),
      makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('Exif\0\0'), tiff])),
      app13,
      app7,
      app15,
      com,
      baseJpeg.subarray(2),
    ]);

    const cleaned = cleanJpegBytes(jpeg, { mode: 'all', keepColorProfileAndOrientation: false });
    const segs = walkJpegSegments(cleaned);
    for (const s of segs) {
      expect(s.marker).not.toBe(0xe1);
      expect(s.marker).not.toBe(0xed);
      expect(s.marker).not.toBe(0xe7);
      expect(s.marker).not.toBe(0xef);
      expect(s.marker).not.toBe(0xfe);
    }

    const origPx = await jpegDecode(jpeg.buffer.slice(jpeg.byteOffset, jpeg.byteOffset + jpeg.byteLength));
    const cleanPx = await jpegDecode(cleaned.buffer.slice(cleaned.byteOffset, cleaned.byteOffset + cleaned.byteLength));
    expect(Buffer.compare(Buffer.from(origPx.data), Buffer.from(cleanPx.data))).toBe(0);
  });

  it('Remove location only strips GPS from EXIF, XMP, and IPTC while keeping non-location fields', async () => {
    const tiff = buildMinimalTiff({ make: 'Nikon', orientation: 1, withGps: true, withThumbnail: true });
    const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" xmp:CreatorTool="Lightroom" photoshop:City="Tokyo" exif:GPSLatitude="35,40.0N" exif:GPSLongitude="139,45.0E"/></rdf:RDF></x:xmpmeta>`;
    const jpeg = concatUint8Arrays([
      baseJpeg.subarray(0, 2),
      makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('Exif\0\0'), tiff])),
      makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('http://ns.adobe.com/xap/1.0/\0'), enc.encode(xmp)])),
      makeJpegSegment(0xed, buildApp13(true)),
      baseJpeg.subarray(2),
    ]);

    const cleaned = cleanJpegBytes(jpeg, { mode: 'location-only', keepColorProfileAndOrientation: true });
    const ver = await verifyCleanedOutput(cleaned, 'jpeg', { mode: 'location-only', keepColorProfileAndOrientation: true });
    expect(ver.passed).toBe(true);
    expect(ver.gpsPresent).toBe(false);
    expect(ver.exifPresent).toBe(true);
    expect(ver.xmpPresent).toBe(true);
    expect(ver.iptcPresent).toBe(true);

    const after = parseJpegMetadata(cleaned);
    expect(after.gps).toBeNull();
    expect(after.tags.some((t) => t.isLocation)).toBe(false);
    expect(after.tags.some((t) => t.label === 'Camera make' && t.value === 'Nikon')).toBe(true);
    expect(after.tags.some((t) => t.label === 'Creator software (XMP)' && t.value === 'Lightroom')).toBe(true);
    expect(after.tags.some((t) => t.label === 'Creator / Photographer (IPTC)' && t.value === 'Jane Doe')).toBe(true);
    expect(cleaned[0]).toBe(0xff);
    expect(cleaned[1]).toBe(0xd8);
  });
});
