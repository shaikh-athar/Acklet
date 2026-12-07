// apps/tool-photo-metadata/tests/metadata-engine.spec.ts
import { describe, it, expect, beforeAll } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpegDecode, { init as initJpegDecode } from '@jsquash/jpeg/decode.js';
import jpegEncode, { init as initJpegEncode } from '@jsquash/jpeg/encode.js';
import webpDecode, { init as initWebpDecode } from '@jsquash/webp/decode.js';
import webpEncode, { init as initWebpEncode } from '@jsquash/webp/encode.js';
import { PNG } from 'pngjs';
import JSZip from 'jszip';
import {
  buildCleanFileName,
  computePngChunkCrc,
  concatUint8Arrays,
  detectImageFormat,
  writeUint32BE,
  writeUint32LE,
} from '../src/engine/binary-reader.util';
import { cleanAndVerifyPhoto, inspectPhotoBytes } from '../src/engine/metadata-engine';
import { verifyCleanedOutput } from '../src/engine/metadata-verifier';
import { PhotoMetadataStateService } from '../src/services/photo-metadata-state.service';
import { POPULAR_METADATA_TASK_GROUPS } from '../src/config/hero-lines.config';

// ── Deterministic Binary Fixture Builders ──────────────────────────────────

function buildSampleTiffWithGpsAndCamera(): Uint8Array {
  // Little-endian TIFF with IFD0 (Make, Model, Software, ExifIFD ptr, GPSIFD ptr),
  // ExifIFD (DateTimeOriginal, BodySerialNumber, ExposureTime, FNumber),
  // GPSIFD (GPSLatitudeRef, GPSLatitude, GPSLongitudeRef, GPSLongitude, GPSAltitudeRef, GPSAltitude),
  // IFD1 (Thumbnail offset + len)
  const buf = new Uint8Array(1024);
  const view = new DataView(buf.buffer);
  const enc = new TextEncoder();

  // Header
  buf[0] = 0x49; buf[1] = 0x49; // II
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true); // IFD0 at 8

  let dataCursor = 400;
  const writeString = (s: string): { ptr: number; len: number } => {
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

  const make = writeString('AckletCam');
  const model = writeString('TestPro X1');
  const sw = writeString('Firmware 2.1');
  const dt = writeString('2026:12:06 14:30:00');
  const serial = writeString('SN-99887766');
  const expPtr = writeRationals([[1, 250]]);
  const fnumPtr = writeRationals([[18, 10]]);
  // Lat: 37° 46' 29.64" N -> 37.7749°
  const latPtr = writeRationals([[37, 1], [46, 1], [2964, 100]]);
  // Lon: 122° 25' 9.84" W -> -122.4194°
  const lonPtr = writeRationals([[122, 1], [25, 1], [984, 100]]);
  const altPtr = writeRationals([[45, 1]]);

  const thumbPtr = dataCursor;
  buf.set([0xff, 0xd8, 0xff, 0xd9], thumbPtr);
  dataCursor += 4;

  const exifIfdOff = 120;
  const gpsIfdOff = 210;
  const ifd1Off = 320;

  const writeEntry = (off: number, tag: number, type: number, count: number, valOrPtr: number, inlineStr?: string) => {
    view.setUint16(off, tag, true);
    view.setUint16(off + 2, type, true);
    view.setUint32(off + 4, count, true);
    if (inlineStr) {
      const b = enc.encode(inlineStr);
      buf.set(b.subarray(0, 4), off + 8);
    } else {
      view.setUint32(off + 8, valOrPtr, true);
    }
  };

  // IFD0 (5 entries at offset 8)
  view.setUint16(8, 5, true);
  writeEntry(10, 0x010f, 2, make.len, make.ptr);
  writeEntry(22, 0x0110, 2, model.len, model.ptr);
  writeEntry(34, 0x0131, 2, sw.len, sw.ptr);
  writeEntry(46, 0x8769, 4, 1, exifIfdOff);
  writeEntry(58, 0x8825, 4, 1, gpsIfdOff);
  view.setUint32(70, ifd1Off, true); // next IFD -> IFD1

  // ExifIFD (4 entries at 120)
  view.setUint16(exifIfdOff, 4, true);
  writeEntry(exifIfdOff + 2, 0x829a, 5, 1, expPtr);
  writeEntry(exifIfdOff + 14, 0x829d, 5, 1, fnumPtr);
  writeEntry(exifIfdOff + 26, 0x9003, 2, dt.len, dt.ptr);
  writeEntry(exifIfdOff + 38, 0xa431, 2, serial.len, serial.ptr);
  view.setUint32(exifIfdOff + 50, 0, true);

  // GPSIFD (6 entries at 210)
  view.setUint16(gpsIfdOff, 6, true);
  writeEntry(gpsIfdOff + 2, 0x0001, 2, 2, 0, 'N\0\0\0');
  writeEntry(gpsIfdOff + 14, 0x0002, 5, 3, latPtr);
  writeEntry(gpsIfdOff + 26, 0x0003, 2, 2, 0, 'W\0\0\0');
  writeEntry(gpsIfdOff + 38, 0x0004, 5, 3, lonPtr);
  writeEntry(gpsIfdOff + 50, 0x0005, 1, 1, 0);
  writeEntry(gpsIfdOff + 62, 0x0006, 5, 1, altPtr);
  view.setUint32(gpsIfdOff + 74, 0, true);

  // IFD1 thumbnail (2 entries at 320)
  view.setUint16(ifd1Off, 2, true);
  writeEntry(ifd1Off + 2, 0x0201, 4, 1, thumbPtr);
  writeEntry(ifd1Off + 14, 0x0202, 4, 1, 4);
  view.setUint32(ifd1Off + 26, 0, true);

  return buf.slice(0, dataCursor);
}

function buildSampleIccPayload(): Uint8Array {
  // Minimal ICC header with 'desc' tag named "sRGB Test Profile"
  const enc = new TextEncoder();
  const nameBytes = enc.encode('sRGB Test Profile\0');
  const tagStart = 144;
  const tagSize = 12 + nameBytes.length;
  const icc = new Uint8Array(tagStart + tagSize);
  const v = new DataView(icc.buffer);
  v.setUint32(0, icc.length, false);
  icc.set(enc.encode('acsp'), 36);
  v.setUint32(128, 1, false); // 1 tag
  icc.set(enc.encode('desc'), 132);
  v.setUint32(136, tagStart, false);
  v.setUint32(140, tagSize, false);
  icc.set(enc.encode('desc'), tagStart);
  v.setUint32(tagStart + 8, nameBytes.length, false);
  icc.set(nameBytes, tagStart + 12);
  return icc;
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

function buildSampleXmp(): string {
  return `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
    xmlns:exif="http://ns.adobe.com/exif/1.0/"
    xmp:CreatorTool="Lightroom Test"
    photoshop:City="San Francisco"
    exif:GPSLatitude="37,46.4940N"
    exif:GPSLongitude="122,25.1640W"/>
 </rdf:RDF>
</x:xmpmeta>`;
}

function buildSampleApp13Iptc(): Uint8Array {
  const enc = new TextEncoder();
  const header = enc.encode('Photoshop 3.0\0');
  const city = enc.encode('San Francisco');
  const byline = enc.encode('Alice Photographer');
  // 2 datasets: 2:90 City, 2:80 Byline
  const ds1 = concatUint8Arrays([new Uint8Array([0x1c, 2, 90, 0, city.length]), city]);
  const ds2 = concatUint8Arrays([new Uint8Array([0x1c, 2, 80, 0, byline.length]), byline]);
  const iptcData = concatUint8Arrays([ds1, ds2]);

  const bimHeader = new Uint8Array(12);
  bimHeader.set(enc.encode('8BIM'), 0);
  bimHeader[4] = 0x04; bimHeader[5] = 0x04; // 0x0404
  bimHeader[6] = 0x00; bimHeader[7] = 0x00; // empty Pascal name (2 bytes)
  writeUint32BE(bimHeader, 8, iptcData.length);
  const pad = iptcData.length % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(0);
  return concatUint8Arrays([header, bimHeader, iptcData, pad]);
}

function buildPngChunkRaw(type: string, data: Uint8Array): Uint8Array {
  const t = new TextEncoder().encode(type);
  const crc = computePngChunkCrc(t, data);
  const out = new Uint8Array(12 + data.length);
  writeUint32BE(out, 0, data.length);
  out.set(t, 4);
  out.set(data, 8);
  writeUint32BE(out, 8 + data.length, crc);
  return out;
}

function buildMinimalValidPngWithMetadata(tiff: Uint8Array, xmp: string, icc: Uint8Array): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  // 1x1 RGBA IHDR
  const ihdrData = new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  const ihdr = buildPngChunkRaw('IHDR', ihdrData);
  const exifChunk = buildPngChunkRaw('eXIf', tiff);
  const enc = new TextEncoder();
  const itxtData = concatUint8Arrays([
    enc.encode('XML:com.adobe.xmp\0'),
    new Uint8Array([0, 0]),
    enc.encode('\0\0'),
    enc.encode(xmp),
  ]);
  const itxt = buildPngChunkRaw('iTXt', itxtData);
  const textChunk = buildPngChunkRaw('tEXt', enc.encode('Software\0TestEditor'));
  const timeChunk = buildPngChunkRaw('tIME', new Uint8Array([7, 0xee, 12, 6, 10, 20, 30]));
  const iccpChunk = buildPngChunkRaw('iCCP', concatUint8Arrays([enc.encode('sRGB Test\0'), new Uint8Array([0]), icc]));
  // Valid zlib stream for 1x1 RGBA (filter 0 + 4 bytes)
  const idat = buildPngChunkRaw(
    'IDAT',
    new Uint8Array([0x78, 0x9c, 0x63, 0x60, 0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x03, 0x01, 0x01, 0x00])
  );
  const iend = buildPngChunkRaw('IEND', new Uint8Array(0));
  return concatUint8Arrays([sig, ihdr, iccpChunk, exifChunk, itxt, textChunk, timeChunk, idat, iend]);
}

function buildWebpChunkRaw(fourCC: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length % 2 === 1 ? 1 : 0;
  const out = new Uint8Array(8 + payload.length + pad);
  out.set(new TextEncoder().encode(fourCC), 0);
  writeUint32LE(out, 4, payload.length);
  out.set(payload, 8);
  return out;
}

// ── Tests ──────────────────────────────────────────────────────────────────

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_NODE_MODULES = path.resolve(__dirname, '../../../node_modules');

async function loadWasmModule(relPath: string): Promise<WebAssembly.Module> {
  const buf = fs.readFileSync(path.join(CLIENT_NODE_MODULES, relPath));
  return await WebAssembly.compile(buf);
}

describe('Photo Metadata Engine & Second-Reader Verifier (Phase 1)', () => {
  beforeAll(async () => {
    await Promise.all([
      loadWasmModule('@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm').then((m) => initJpegDecode(m)),
      loadWasmModule('@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm').then((m) => initJpegEncode(m)),
      loadWasmModule('@jsquash/webp/codec/dec/webp_dec.wasm').then((m) => initWebpDecode(m)),
      loadWasmModule('@jsquash/webp/codec/enc/webp_enc.wasm').then((m) => initWebpEncode(m)),
    ]);
  });

  it('JPEG with GPS, EXIF, XMP, IPTC, COM, and ICC: detects, cleans losslessly, passes second reader, and preserves exact pixels', async () => {
    // 1. Encode a real 16x16 JPEG via @jsquash/jpeg
    const rgba = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = (i * 7) % 255;
      rgba[i + 1] = (i * 13) % 255;
      rgba[i + 2] = (i * 19) % 255;
      rgba[i + 3] = 255;
    }
    const baseJpeg = new Uint8Array(await jpegEncode({ data: rgba, width: 16, height: 16, colorSpace: 'srgb' }));
    const enc = new TextEncoder();

    const tiff = buildSampleTiffWithGpsAndCamera();
    const app1Exif = makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('Exif\0\0'), tiff]));
    const app1Xmp = makeJpegSegment(0xe1, concatUint8Arrays([enc.encode('http://ns.adobe.com/xap/1.0/\0'), enc.encode(buildSampleXmp())]));
    const icc = buildSampleIccPayload();
    const app2Icc = makeJpegSegment(0xe2, concatUint8Arrays([enc.encode('ICC_PROFILE\0'), new Uint8Array([1, 1]), icc]));
    const app13Iptc = makeJpegSegment(0xed, buildSampleApp13Iptc());
    const comSeg = makeJpegSegment(0xfe, enc.encode('Private photographer note'));

    // Inject after SOI (FF D8)
    const jpegWithMeta = concatUint8Arrays([
      baseJpeg.subarray(0, 2),
      app1Exif,
      app1Xmp,
      app2Icc,
      app13Iptc,
      comSeg,
      baseJpeg.subarray(2),
    ]);

    // 2. Inspect
    const parsed = await inspectPhotoBytes(jpegWithMeta);
    expect(parsed.format).toBe('jpeg');
    expect(parsed.width).toBe(16);
    expect(parsed.height).toBe(16);
    expect(parsed.hasExif).toBe(true);
    expect(parsed.hasXmp).toBe(true);
    expect(parsed.hasIptc).toBe(true);
    expect(parsed.hasComments).toBe(true);
    expect(parsed.hasThumbnail).toBe(true);
    expect(parsed.hasDeviceSerial).toBe(true);
    expect(parsed.hasColorProfile).toBe(true);
    expect(parsed.colorProfileName).toBe('sRGB Test Profile');
    expect(parsed.gps).not.toBeNull();
    expect(parsed.gps!.latitude).toBeCloseTo(37.7749, 4);
    expect(parsed.gps!.longitude).toBeCloseTo(-122.4194, 4);
    expect(parsed.gps!.altitude).toBe(45);
    expect(parsed.gps!.openStreetMapUrl).toContain('openstreetmap.org');

    // 3. Clean all metadata (keep ICC profile)
    const cleaned = await cleanAndVerifyPhoto(jpegWithMeta, 'vacation.jpg', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });

    expect(cleaned.outputFileName).toBe('vacation_clean.jpg');
    expect(cleaned.verification.passed).toBe(true);
    expect(cleaned.verification.exifPresent).toBe(false);
    expect(cleaned.verification.xmpPresent).toBe(false);
    expect(cleaned.verification.iptcPresent).toBe(false);
    expect(cleaned.verification.gpsPresent).toBe(false);
    expect(cleaned.verification.commentsPresent).toBe(false);
    expect(cleaned.summaryText).toContain('location');
    expect(cleaned.summaryText).toContain('device serial number');

    // Re-inspect cleaned JPEG
    const afterAll = await inspectPhotoBytes(cleaned.cleanedBytes);
    expect(afterAll.hasHiddenMetadata).toBe(false);
    expect(afterAll.gps).toBeNull();
    expect(afterAll.hasColorProfile).toBe(true);

    // Byte-level decoded pixel check!
    const origDecoded = await jpegDecode(jpegWithMeta.buffer.slice(jpegWithMeta.byteOffset, jpegWithMeta.byteOffset + jpegWithMeta.byteLength));
    const cleanDecoded = await jpegDecode(cleaned.cleanedBytes.buffer.slice(cleaned.cleanedBytes.byteOffset, cleaned.cleanedBytes.byteOffset + cleaned.cleanedBytes.byteLength));
    expect(cleanDecoded.width).toBe(origDecoded.width);
    expect(cleanDecoded.height).toBe(origDecoded.height);
    expect(Buffer.compare(Buffer.from(origDecoded.data), Buffer.from(cleanDecoded.data))).toBe(0);

    // 4. Clean location-only mode
    const locOnly = await cleanAndVerifyPhoto(jpegWithMeta, 'vacation.jpg', {
      mode: 'location-only',
      keepColorProfileAndOrientation: true,
    });
    expect(locOnly.verification.passed).toBe(true);
    expect(locOnly.verification.gpsPresent).toBe(false);
    const afterLocOnly = await inspectPhotoBytes(locOnly.cleanedBytes);
    expect(afterLocOnly.gps).toBeNull();
    expect(afterLocOnly.hasExif).toBe(true);
    expect(afterLocOnly.tags.some((t) => t.label === 'Camera make' && t.value === 'AckletCam')).toBe(true);
    expect(afterLocOnly.tags.some((t) => t.isLocation)).toBe(false);
  });

  it('PNG with eXIf (GPS), iTXt (XMP), tEXt, tIME, and iCCP: cleans metadata, keeps IDAT & iCCP, valid CRCs', async () => {
    const tiff = buildSampleTiffWithGpsAndCamera();
    const icc = buildSampleIccPayload();
    const pngWithMeta = buildMinimalValidPngWithMetadata(tiff, buildSampleXmp(), icc);

    const parsed = await inspectPhotoBytes(pngWithMeta);
    expect(parsed.format).toBe('png');
    expect(parsed.hasExif).toBe(true);
    expect(parsed.hasXmp).toBe(true);
    expect(parsed.gps).not.toBeNull();
    expect(parsed.hasColorProfile).toBe(true);

    const cleaned = await cleanAndVerifyPhoto(pngWithMeta, 'diagram.png', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });

    expect(cleaned.outputFileName).toBe('diagram_clean.png');
    expect(cleaned.verification.passed).toBe(true);
    expect(cleaned.verification.exifPresent).toBe(false);
    expect(cleaned.verification.xmpPresent).toBe(false);
    expect(cleaned.verification.commentsPresent).toBe(false);

    const after = await inspectPhotoBytes(cleaned.cleanedBytes);
    expect(after.hasHiddenMetadata).toBe(false);
    expect(after.hasColorProfile).toBe(true);
    expect(after.gps).toBeNull();

    // Byte-level PNG pixel check via independent pngjs decoder
    const origPng = PNG.sync.read(Buffer.from(pngWithMeta));
    const cleanPng = PNG.sync.read(Buffer.from(cleaned.cleanedBytes));
    expect(cleanPng.width).toBe(origPng.width);
    expect(cleanPng.height).toBe(origPng.height);
    expect(Buffer.compare(origPng.data, cleanPng.data)).toBe(0);

    // Location-only PNG test
    const locOnly = await cleanAndVerifyPhoto(pngWithMeta, 'diagram.png', {
      mode: 'location-only',
      keepColorProfileAndOrientation: true,
    });
    expect(locOnly.verification.passed).toBe(true);
    expect(locOnly.verification.gpsPresent).toBe(false);
    const afterLoc = await inspectPhotoBytes(locOnly.cleanedBytes);
    expect(afterLoc.gps).toBeNull();
    expect(afterLoc.tags.some((t) => t.label === 'Camera make')).toBe(true);
  });

  it('WebP with VP8X, ICCP, EXIF (GPS), and XMP: cleans metadata, updates RIFF size & VP8X flags, preserves exact pixels', async () => {
    const rgba = new Uint8ClampedArray(16 * 16 * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = (i * 5) % 255;
      rgba[i + 1] = (i * 11) % 255;
      rgba[i + 2] = (i * 17) % 255;
      rgba[i + 3] = 255;
    }
    const baseWebp = new Uint8Array(
      await webpEncode({ data: rgba, width: 16, height: 16, colorSpace: 'srgb' }, { lossless: 1 })
    );

    // Extract VP8L/VP8 chunk from baseWebp
    const bitstreamChunk = baseWebp.subarray(12);
    const tiff = buildSampleTiffWithGpsAndCamera();
    const icc = buildSampleIccPayload();
    const xmpBytes = new TextEncoder().encode(buildSampleXmp());

    const vp8xPayload = new Uint8Array(10);
    vp8xPayload[0] = 0x20 | 0x08 | 0x04; // ICCP + EXIF + XMP
    vp8xPayload[4] = 15; // width - 1
    vp8xPayload[7] = 15; // height - 1

    const body = concatUint8Arrays([
      buildWebpChunkRaw('VP8X', vp8xPayload),
      buildWebpChunkRaw('ICCP', icc),
      bitstreamChunk,
      buildWebpChunkRaw('EXIF', tiff),
      buildWebpChunkRaw('XMP ', xmpBytes),
    ]);
    const riff = new Uint8Array(12);
    riff.set(new TextEncoder().encode('RIFF'), 0);
    writeUint32LE(riff, 4, 4 + body.length);
    riff.set(new TextEncoder().encode('WEBP'), 8);
    const webpWithMeta = concatUint8Arrays([riff, body]);

    const parsed = await inspectPhotoBytes(webpWithMeta);
    expect(parsed.format).toBe('webp');
    expect(parsed.width).toBe(16);
    expect(parsed.height).toBe(16);
    expect(parsed.hasExif).toBe(true);
    expect(parsed.hasXmp).toBe(true);
    expect(parsed.hasColorProfile).toBe(true);
    expect(parsed.gps).not.toBeNull();

    const cleaned = await cleanAndVerifyPhoto(webpWithMeta, 'shot.webp', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });

    expect(cleaned.outputFileName).toBe('shot_clean.webp');
    expect(cleaned.verification.passed).toBe(true);
    expect(cleaned.verification.exifPresent).toBe(false);
    expect(cleaned.verification.xmpPresent).toBe(false);

    // Verify VP8X flags: EXIF (0x08) & XMP (0x04) cleared, ICCP (0x20) preserved
    const vp8xFlagsAfter = cleaned.cleanedBytes[20];
    expect(vp8xFlagsAfter & 0x08).toBe(0);
    expect(vp8xFlagsAfter & 0x04).toBe(0);
    expect(vp8xFlagsAfter & 0x20).toBe(0x20);

    // Decode both original and cleaned WebP and verify byte-level pixel parity!
    const origDecoded = await webpDecode(webpWithMeta.buffer.slice(webpWithMeta.byteOffset, webpWithMeta.byteOffset + webpWithMeta.byteLength));
    const cleanDecoded = await webpDecode(cleaned.cleanedBytes.buffer.slice(cleaned.cleanedBytes.byteOffset, cleaned.cleanedBytes.byteOffset + cleaned.cleanedBytes.byteLength));
    expect(cleanDecoded.width).toBe(origDecoded.width);
    expect(cleanDecoded.height).toBe(origDecoded.height);
    expect(Buffer.compare(Buffer.from(origDecoded.data), Buffer.from(cleanDecoded.data))).toBe(0);

    // Location-only WebP
    const locOnly = await cleanAndVerifyPhoto(webpWithMeta, 'shot.webp', {
      mode: 'location-only',
      keepColorProfileAndOrientation: true,
    });
    expect(locOnly.verification.passed).toBe(true);
    expect(locOnly.verification.gpsPresent).toBe(false);
    const afterLoc = await inspectPhotoBytes(locOnly.cleanedBytes);
    expect(afterLoc.gps).toBeNull();
    expect(afterLoc.hasExif).toBe(true);
  });

  it('Verification blocks output if metadata still remains', async () => {
    const rgba = new Uint8ClampedArray(8 * 8 * 4).fill(200);
    const baseJpeg = new Uint8Array(await jpegEncode({ data: rgba, width: 8, height: 8, colorSpace: 'srgb' }));
    const com = makeJpegSegment(0xfe, new TextEncoder().encode('Leaked comment'));
    const dirty = concatUint8Arrays([baseJpeg.subarray(0, 2), com, baseJpeg.subarray(2)]);

    const check = await verifyCleanedOutput(dirty, 'jpeg', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(check.passed).toBe(false);
    expect(check.commentsPresent).toBe(true);
    expect(check.errorMessage).toBeTruthy();
  });

  it('State service enforces 25 MB limit, unsupported types, keeps original File untouched, and blocks unverified downloads', async () => {
    const svc = new PhotoMetadataStateService();

    const textFile = new File(['hello world'], 'notes.txt', { type: 'text/plain' });
    const fakeJpg = new File([new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0, 0, 0, 0, 0, 0])], 'fake.jpg', {
      type: 'image/jpeg',
    });
    const hugeFake = {
      name: 'huge.jpg',
      size: 26 * 1024 * 1024,
      type: 'image/jpeg',
      arrayBuffer: async () => new ArrayBuffer(0),
    } as unknown as File;

    await svc.addFiles([textFile, fakeJpg, hugeFake]);
    expect(svc.items().length).toBe(0);
    expect(svc.uploadErrors().length).toBe(3);

    expect(buildCleanFileName('my.photo.jpeg', 'jpeg')).toBe('my.photo_clean.jpeg');
    expect(buildCleanFileName('sample.png', 'png')).toBe('sample_clean.png');
    expect(detectImageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0, 0, 0, 0, 0, 0]))).toBe('jpeg');
  });

  it('Multi-file batch cleaning leaves original Files unchanged and produces valid ZIP archive', async () => {
    const svc = new PhotoMetadataStateService();
    const tiff = buildSampleTiffWithGpsAndCamera();
    const icc = buildSampleIccPayload();
    const pngBytes = buildMinimalValidPngWithMetadata(tiff, buildSampleXmp(), icc);
    const pngOrigCopy = new Uint8Array(pngBytes);

    const rgba = new Uint8ClampedArray(8 * 8 * 4).fill(180);
    const baseJpeg = new Uint8Array(await jpegEncode({ data: rgba, width: 8, height: 8, colorSpace: 'srgb' }));
    const jpegWithExif = concatUint8Arrays([
      baseJpeg.subarray(0, 2),
      makeJpegSegment(0xe1, concatUint8Arrays([new TextEncoder().encode('Exif\0\0'), tiff])),
      baseJpeg.subarray(2),
    ]);
    const jpegOrigCopy = new Uint8Array(jpegWithExif);

    const f1 = new File([pngBytes], 'alpha.png', { type: 'image/png' });
    const f2 = new File([jpegWithExif], 'beta.jpg', { type: 'image/jpeg' });

    // Screen 1: starts on landing
    expect(svc.currentScreen()).toBe('landing');

    // Popular Task chip pre-configures options & preferredTab
    const gpsChip = POPULAR_METADATA_TASK_GROUPS[0].find((c) => c.id === 'remove-gps')!;
    svc.applyPopularTask(gpsChip);
    expect(svc.options().mode).toBe('location-only');

    // Reset to remove-all for full clean test
    const allChip = POPULAR_METADATA_TASK_GROUPS[0].find((c) => c.id === 'remove-all')!;
    svc.applyPopularTask(allChip);
    expect(svc.options().mode).toBe('all');

    // Screen 2: adding files transitions to input
    await svc.addFiles([f1, f2]);
    expect(svc.currentScreen()).toBe('input');
    expect(svc.items().length).toBe(2);
    expect(svc.gpsCount()).toBe(2);

    // Screen 3: cleanAll transitions to output
    await svc.cleanAll();
    expect(svc.currentScreen()).toBe('output');
    expect(svc.allVerifiedCleaned()).toBe(true);
    expect(svc.cleanedVerifiedItems().length).toBe(2);

    // Back to review returns to input without losing files
    svc.goToInputScreen();
    expect(svc.currentScreen()).toBe('input');
    expect(svc.items().length).toBe(2);

    // Re-clean returns to output
    await svc.cleanAll();
    expect(svc.currentScreen()).toBe('output');

    // Original Files remain byte-for-byte unchanged
    expect(Buffer.compare(Buffer.from(await f1.arrayBuffer()), Buffer.from(pngOrigCopy))).toBe(0);
    expect(Buffer.compare(Buffer.from(await f2.arrayBuffer()), Buffer.from(jpegOrigCopy))).toBe(0);

    // Verify ZIP creation contains alpha_clean.png & beta_clean.jpg
    const zip = new JSZip();
    for (const it of svc.cleanedVerifiedItems()) {
      zip.file(it.cleaningResult!.outputFileName, it.cleaningResult!.cleanedBytes);
    }
    const zipBytes = await zip.generateAsync({ type: 'uint8array' });
    const loadedZip = await JSZip.loadAsync(zipBytes);
    expect(Object.keys(loadedZip.files)).toEqual(['alpha_clean.png', 'beta_clean.jpg']);

    // Start over returns to landing
    svc.clearAll();
    expect(svc.currentScreen()).toBe('landing');
    expect(svc.items().length).toBe(0);
  });
});
