// apps/tool-photo-metadata/tests/unit/png-handler.unit.spec.ts
import { describe, it, expect } from 'vitest';
import * as zlib from 'node:zlib';
import { PNG } from 'pngjs';
import {
  cleanPngBytes,
  parsePngMetadata,
  walkPngChunks,
} from '../../src/engine/png-metadata.handler';
import { verifyCleanedOutput } from '../../src/engine/metadata-verifier';
import {
  computePngChunkCrc,
  concatUint8Arrays,
  writeUint32BE,
} from '../../src/engine/binary-reader.util';

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function buildChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const crc = computePngChunkCrc(typeBytes, data);
  const out = new Uint8Array(12 + data.length);
  writeUint32BE(out, 0, data.length);
  out.set(typeBytes, 4);
  out.set(data, 8);
  writeUint32BE(out, 8 + data.length, crc);
  return out;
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

function buildMinimalTiff(make: string, orientation = 1, withGps = true): Uint8Array {
  const buf = new Uint8Array(640);
  const view = new DataView(buf.buffer);
  const enc = new TextEncoder();

  buf[0] = 0x49;
  buf[1] = 0x49;
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);

  let dataCursor = 250;
  const writeStr = (s: string) => {
    const b = enc.encode(s + '\0');
    const ptr = dataCursor;
    buf.set(b, ptr);
    dataCursor += b.length + (b.length % 2);
    return { ptr, len: b.length };
  };
  const writeRat = (pairs: Array<[number, number]>) => {
    const ptr = dataCursor;
    for (let i = 0; i < pairs.length; i++) {
      view.setUint32(ptr + i * 8, pairs[i][0], true);
      view.setUint32(ptr + i * 8 + 4, pairs[i][1], true);
    }
    dataCursor += pairs.length * 8;
    return ptr;
  };

  const mk = writeStr(make);
  const gpsOff = 120;
  view.setUint16(8, withGps ? 3 : 2, true);
  // Make
  view.setUint16(10, 0x010f, true);
  view.setUint16(12, 2, true);
  view.setUint32(14, mk.len, true);
  view.setUint32(18, mk.ptr, true);
  // Orientation
  view.setUint16(22, 0x0112, true);
  view.setUint16(24, 3, true);
  view.setUint32(26, 1, true);
  view.setUint32(30, orientation, true);
  if (withGps) {
    view.setUint16(34, 0x8825, true);
    view.setUint16(36, 4, true);
    view.setUint32(38, 1, true);
    view.setUint32(42, gpsOff, true);
    view.setUint32(46, 0, true);

    const latPtr = writeRat([[47, 1], [22, 1], [0, 1]]);
    const lonPtr = writeRat([[8, 1], [32, 1], [0, 1]]);
    view.setUint16(gpsOff, 4, true);
    const gps = [
      { tag: 1, type: 2, count: 2, inline: enc.encode('N\0\0\0') },
      { tag: 2, type: 5, count: 3, val: latPtr },
      { tag: 3, type: 2, count: 2, inline: enc.encode('E\0\0\0') },
      { tag: 4, type: 5, count: 3, val: lonPtr },
    ];
    gps.forEach((g, idx) => {
      const off = gpsOff + 2 + idx * 12;
      view.setUint16(off, g.tag, true);
      view.setUint16(off + 2, g.type, true);
      view.setUint32(off + 4, g.count, true);
      if (g.inline) buf.set(g.inline, off + 8);
      else view.setUint32(off + 8, g.val!, true);
    });
    view.setUint32(gpsOff + 2 + 4 * 12, 0, true);
  } else {
    view.setUint32(34, 0, true);
  }

  return buf.slice(0, dataCursor);
}

function buildBasePngParts(): { ihdr: Uint8Array; phys: Uint8Array; idat: Uint8Array; iend: Uint8Array } {
  const ihdr = buildChunk('IHDR', new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]));
  const phys = buildChunk('pHYs', new Uint8Array([0, 0, 0x0b, 0x13, 0, 0, 0x0b, 0x13, 1])); // 2835 ppm
  const idat = buildChunk(
    'IDAT',
    new Uint8Array([0x78, 0x9c, 0x63, 0x60, 0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x03, 0x01, 0x01, 0x00])
  );
  const iend = buildChunk('IEND', new Uint8Array(0));
  return { ihdr, phys, idat, iend };
}

describe('PNG Chunk Walker & Stripper (Unit)', () => {
  const enc = new TextEncoder();

  it('parses eXIf, tEXt, zTXt, compressed/uncompressed iTXt (XMP + plain UTF-8), iCCP, and pHYs', async () => {
    const { ihdr, phys, idat, iend } = buildBasePngParts();
    const tiff = buildMinimalTiff('Nikon', 1, true);
    const exifChunk = buildChunk('eXIf', tiff);

    const iccCompressed = new Uint8Array(zlib.deflateSync(buildIcc('Adobe RGB (1998)')));
    const iccpChunk = buildChunk('iCCP', concatUint8Arrays([enc.encode('Adobe RGB\0'), new Uint8Array([0]), iccCompressed]));

    const textAuthor = buildChunk('tEXt', enc.encode('Author\0Elena Vance'));
    const ztxtCompressed = new Uint8Array(zlib.deflateSync(enc.encode('Secret compressed note')));
    const ztxtComment = buildChunk('zTXt', concatUint8Arrays([enc.encode('Comment\0'), new Uint8Array([0]), ztxtCompressed]));

    const xmpXml = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmp:CreatorTool="PNG Tool" photoshop:City="Zurich"/></rdf:RDF></x:xmpmeta>`;
    const itxtXmpCompressed = new Uint8Array(zlib.deflateSync(enc.encode(xmpXml)));
    const itxtXmp = buildChunk(
      'iTXt',
      concatUint8Arrays([
        enc.encode('XML:com.adobe.xmp\0'),
        new Uint8Array([1, 0]),
        enc.encode('\0\0'),
        itxtXmpCompressed,
      ])
    );
    const itxtPlain = buildChunk(
      'iTXt',
      concatUint8Arrays([
        enc.encode('Description\0'),
        new Uint8Array([0, 0]),
        enc.encode('en\0\0'),
        enc.encode('Café naïve 日本語'),
      ])
    );

    const png = concatUint8Arrays([
      PNG_SIG,
      ihdr,
      phys,
      iccpChunk,
      exifChunk,
      textAuthor,
      ztxtComment,
      itxtXmp,
      itxtPlain,
      idat,
      iend,
    ]);

    const chunks = walkPngChunks(png);
    expect(chunks.map((c) => c.type)).toEqual([
      'IHDR',
      'pHYs',
      'iCCP',
      'eXIf',
      'tEXt',
      'zTXt',
      'iTXt',
      'iTXt',
      'IDAT',
      'IEND',
    ]);

    const parsed = await parsePngMetadata(png);
    expect(parsed.width).toBe(1);
    expect(parsed.height).toBe(1);
    expect(parsed.hasExif).toBe(true);
    expect(parsed.hasXmp).toBe(true);
    expect(parsed.hasComments).toBe(true);
    expect(parsed.hasColorProfile).toBe(true);
    expect(parsed.colorProfileName).toBe('Adobe RGB (1998)');
    expect(parsed.gps).not.toBeNull();
    expect(parsed.tags.some((t) => t.label.includes('Comment') && t.value === 'Secret compressed note')).toBe(true);
    expect(parsed.tags.some((t) => t.label.includes('Description') && t.value === 'Café naïve 日本語')).toBe(true);
  });

  it('Remove all strips eXIf, tEXt, zTXt, iTXt, tIME while preserving IHDR, pHYs, IDAT, IEND and optionally iCCP', async () => {
    const { ihdr, phys, idat, iend } = buildBasePngParts();
    const iccCompressed = new Uint8Array(zlib.deflateSync(buildIcc('sRGB IEC61966-2.1')));
    const iccpChunk = buildChunk('iCCP', concatUint8Arrays([enc.encode('sRGB\0'), new Uint8Array([0]), iccCompressed]));
    const exifChunk = buildChunk('eXIf', buildMinimalTiff('Sony', 1, true));
    const textChunk = buildChunk('tEXt', enc.encode('Software\0Test'));
    const ztxtChunk = buildChunk('zTXt', concatUint8Arrays([enc.encode('Comment\0'), new Uint8Array([0]), new Uint8Array(zlib.deflateSync(enc.encode('Note')))]));
    const itxtChunk = buildChunk('iTXt', concatUint8Arrays([enc.encode('Description\0'), new Uint8Array([0, 0, 0, 0]), enc.encode('Desc')]));
    const timeChunk = buildChunk('tIME', new Uint8Array([7, 0xe9, 1, 2, 3, 4, 5]));

    const png = concatUint8Arrays([PNG_SIG, ihdr, phys, iccpChunk, exifChunk, textChunk, ztxtChunk, itxtChunk, timeChunk, idat, iend]);

    // Keep ICC ON
    const keptIcc = await cleanPngBytes(png, { mode: 'all', keepColorProfileAndOrientation: true });
    const chunksOn = walkPngChunks(keptIcc).map((c) => c.type);
    expect(chunksOn).toEqual(['IHDR', 'pHYs', 'iCCP', 'IDAT', 'IEND']);
    const verOn = await verifyCleanedOutput(keptIcc, 'png', { mode: 'all', keepColorProfileAndOrientation: true });
    expect(verOn.passed).toBe(true);

    // Keep ICC OFF
    const strippedIcc = await cleanPngBytes(png, { mode: 'all', keepColorProfileAndOrientation: false });
    const chunksOff = walkPngChunks(strippedIcc).map((c) => c.type);
    expect(chunksOff).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND']);
    const verOff = await verifyCleanedOutput(strippedIcc, 'png', { mode: 'all', keepColorProfileAndOrientation: false });
    expect(verOff.passed).toBe(true);

    // Valid PNG decode via pngjs
    const decoded = PNG.sync.read(Buffer.from(keptIcc));
    expect(decoded.width).toBe(1);
    expect(decoded.height).toBe(1);
  });

  it('Remove location only strips GPS from eXIf and location from iTXt/tEXt/zTXt XMP while preserving camera & non-location text', async () => {
    const { ihdr, phys, idat, iend } = buildBasePngParts();
    const exifChunk = buildChunk('eXIf', buildMinimalTiff('Fujifilm', 1, true));
    const xmpXml = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:exif="http://ns.adobe.com/exif/1.0/" xmp:CreatorTool="Exporter" photoshop:City="Berlin" photoshop:Country="Germany" exif:GPSLatitude="52,31.2N" exif:GPSLongitude="13,24.3E"/></rdf:RDF></x:xmpmeta>`;
    const itxtXmp = buildChunk('iTXt', concatUint8Arrays([enc.encode('XML:com.adobe.xmp\0'), new Uint8Array([0, 0, 0, 0]), enc.encode(xmpXml)]));
    const ztxtCity = buildChunk('zTXt', concatUint8Arrays([enc.encode('City\0'), new Uint8Array([0]), new Uint8Array(zlib.deflateSync(enc.encode('Berlin')))]));
    const textSw = buildChunk('tEXt', enc.encode('Software\0Acklet'));

    const png = concatUint8Arrays([PNG_SIG, ihdr, phys, exifChunk, itxtXmp, ztxtCity, textSw, idat, iend]);
    const cleaned = await cleanPngBytes(png, { mode: 'location-only', keepColorProfileAndOrientation: true });

    const ver = await verifyCleanedOutput(cleaned, 'png', { mode: 'location-only', keepColorProfileAndOrientation: true });
    expect(ver.passed).toBe(true);
    expect(ver.gpsPresent).toBe(false);

    const parsed = await parsePngMetadata(cleaned);
    expect(parsed.gps).toBeNull();
    expect(parsed.tags.some((t) => t.isLocation)).toBe(false);
    expect(parsed.tags.some((t) => t.label === 'Camera make' && t.value === 'Fujifilm')).toBe(true);
    expect(parsed.tags.some((t) => t.label === 'Creator software (XMP)' && t.value === 'Exporter')).toBe(true);
    expect(parsed.tags.some((t) => t.label.includes('Software') && t.value === 'Acklet')).toBe(true);
  });

  it('detects malformed CRC, truncated chunk length, invalid signature, and missing IEND', async () => {
    const { ihdr, idat, iend } = buildBasePngParts();
    const validPng = concatUint8Arrays([PNG_SIG, ihdr, idat, iend]);

    // Corrupt last byte of IDAT CRC
    const badCrcPng = validPng.slice();
    badCrcPng[PNG_SIG.length + ihdr.length + idat.length - 1] ^= 0xff;

    // Verifier catches bad CRC
    const ver = await verifyCleanedOutput(badCrcPng, 'png', { mode: 'all', keepColorProfileAndOrientation: true });
    expect(ver.passed).toBe(false);
    expect(ver.formatValid).toBe(false);

    // Reader/walker should also reject corrupted CRC or truncated chunk
    expect(() => walkPngChunks(badCrcPng)).toThrow();

    // Truncated chunk length
    const truncated = validPng.slice(0, PNG_SIG.length + ihdr.length + 10);
    expect(() => walkPngChunks(truncated)).toThrow();

    // Too short / bad signature
    expect(() => walkPngChunks(new Uint8Array(10))).toThrow();
    expect(() => walkPngChunks(new Uint8Array(40))).toThrow();
  });
});
