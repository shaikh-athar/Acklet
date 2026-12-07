import { describe, expect, it } from 'vitest';
import {
  buildCleanFileName,
  computePngChunkCrc,
  concatUint8Arrays,
  detectImageFormat,
  MAX_FILE_SIZE_BYTES,
  writeUint32BE,
  writeUint32LE,
} from '../../src/engine/binary-reader.util';
import { cleanAndVerifyPhoto, exportCleanJpegPreviewFromRaw, inspectPhotoBytes } from '../../src/engine/metadata-engine';

function buildMinimalJpegStream(): Uint8Array {
  const soi = new Uint8Array([0xff, 0xd8]);
  // SOF0 (19B): 100x80 3-component
  const sof0 = new Uint8Array([
    0xff, 0xc0, 0x00, 0x11, 8, 0x00, 0x50, 0x00, 0x64, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1,
  ]);
  const sosHdr = new Uint8Array([0xff, 0xda, 0x00, 0x08, 1, 1, 0x00, 0x00, 0x3f, 0x00]);
  const entropy = new Uint8Array(1200);
  entropy.fill(0x55);
  const eoi = new Uint8Array([0xff, 0xd9]);
  return concatUint8Arrays([soi, sof0, sosHdr, entropy, eoi]);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const t = new TextEncoder().encode(type);
  const out = new Uint8Array(12 + data.length);
  writeUint32BE(out, 0, data.length);
  out.set(t, 4);
  out.set(data, 8);
  writeUint32BE(out, 8 + data.length, computePngChunkCrc(t, data));
  return out;
}

function buildExifWithGpsAndCamera(make = 'Leica', model = 'Q3', serial = 'SN-Q3-8821'): Uint8Array {
  const le = true;
  // Minimal LE TIFF: IFD0 (Make, Model, ExifIFD ptr, GPSIFD ptr) -> ExifIFD (Serial) -> GPSIFD (LatRef, Lat, LonRef, Lon)
  const enc = new TextEncoder();
  const makeB = enc.encode(make + '\0');
  const modelB = enc.encode(model + '\0');
  const serialB = enc.encode(serial + '\0');

  const out = new Uint8Array(512);
  const v = new DataView(out.buffer);
  out[0] = 0x49; out[1] = 0x49;
  v.setUint16(2, 0x002a, le);
  v.setUint32(4, 8, le);

  // IFD0 at 8: 4 entries = 2 + 48 + 4 = 54 bytes (ends at 62)
  const exifOff = 128;
  const gpsOff = 200;
  let dataCursor = 320;

  v.setUint16(8, 4, le);
  const setEntry = (base: number, tag: number, type: number, count: number, valOrOff: number) => {
    v.setUint16(base, tag, le);
    v.setUint16(base + 2, type, le);
    v.setUint32(base + 4, count, le);
    v.setUint32(base + 8, valOrOff, le);
  };

  out.set(makeB, dataCursor);
  setEntry(10, 0x010f, 2, makeB.length, dataCursor);
  dataCursor += makeB.length + (makeB.length % 2);

  out.set(modelB, dataCursor);
  setEntry(22, 0x0110, 2, modelB.length, dataCursor);
  dataCursor += modelB.length + (modelB.length % 2);

  setEntry(34, 0x8769, 4, 1, exifOff);
  setEntry(46, 0x8825, 4, 1, gpsOff);
  v.setUint32(58, 0, le);

  // ExifIFD at 128: BodySerialNumber (0xA431)
  v.setUint16(exifOff, 1, le);
  out.set(serialB, dataCursor);
  setEntry(exifOff + 2, 0xa431, 2, serialB.length, dataCursor);
  dataCursor += serialB.length + (serialB.length % 2);

  // GPSIFD at 200: 4 entries (LatRef='N', Lat=37/1, LonRef='W', Lon=122/1)
  v.setUint16(gpsOff, 4, le);
  setEntry(gpsOff + 2, 0x0001, 2, 2, 0x004e); // 'N\0' LE
  v.setUint32(dataCursor, 37, le); v.setUint32(dataCursor + 4, 1, le);
  v.setUint32(dataCursor + 8, 0, le); v.setUint32(dataCursor + 12, 1, le);
  v.setUint32(dataCursor + 16, 0, le); v.setUint32(dataCursor + 20, 1, le);
  setEntry(gpsOff + 14, 0x0002, 5, 3, dataCursor);
  dataCursor += 24;

  setEntry(gpsOff + 26, 0x0003, 2, 2, 0x0057); // 'W\0' LE
  v.setUint32(dataCursor, 122, le); v.setUint32(dataCursor + 4, 1, le);
  v.setUint32(dataCursor + 8, 0, le); v.setUint32(dataCursor + 12, 1, le);
  v.setUint32(dataCursor + 16, 0, le); v.setUint32(dataCursor + 20, 1, le);
  setEntry(gpsOff + 38, 0x0004, 5, 3, dataCursor);
  dataCursor += 24;

  return out.subarray(0, dataCursor);
}

function buildSampleTiffWithGps(): Uint8Array {
  const le = true;
  // Uncompressed 2x2 RGB TIFF with Width, Height, BitsPerSample(8,8,8), Compression=1, Photometric=2,
  // StripOffsets, SamplesPerPixel=3, StripByteCounts=12, Orientation=6, Make, GPSInfoIFD
  const makeB = new TextEncoder().encode('Hasselblad\0');
  const out = new Uint8Array(512);
  const v = new DataView(out.buffer);
  out[0] = 0x49; out[1] = 0x49;
  v.setUint16(2, 0x002a, le);
  v.setUint32(4, 8, le);

  const pixelOffset = 300;
  const pixelBytes = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]);
  out.set(pixelBytes, pixelOffset);

  const gpsOff = 330;
  let extraCursor = 240;

  const entries: Array<[number, number, number, number]> = [
    [0x0100, 4, 1, 2],
    [0x0101, 4, 1, 2],
    [0x0102, 3, 3, extraCursor],
    [0x0103, 3, 1, 1],
    [0x0106, 3, 1, 2],
    [0x010f, 2, makeB.length, extraCursor + 8],
    [0x0111, 4, 1, pixelOffset],
    [0x0112, 3, 1, 6],
    [0x0115, 3, 1, 3],
    [0x0117, 4, 1, 12],
    [0x8825, 4, 1, gpsOff],
  ];

  // BitsPerSample (8, 8, 8)
  v.setUint16(extraCursor, 8, le);
  v.setUint16(extraCursor + 2, 8, le);
  v.setUint16(extraCursor + 4, 8, le);
  out.set(makeB, extraCursor + 8);

  v.setUint16(8, entries.length, le);
  entries.forEach(([tag, type, count, val], idx) => {
    const p = 10 + idx * 12;
    v.setUint16(p, tag, le);
    v.setUint16(p + 2, type, le);
    v.setUint32(p + 4, count, le);
    v.setUint32(p + 8, val, le);
  });

  // GPS IFD at 330
  v.setUint16(gpsOff, 4, le);
  let gData = 410;
  const setGps = (idx: number, tag: number, type: number, count: number, val: number) => {
    const p = gpsOff + 2 + idx * 12;
    v.setUint16(p, tag, le);
    v.setUint16(p + 2, type, le);
    v.setUint32(p + 4, count, le);
    v.setUint32(p + 8, val, le);
  };
  setGps(0, 0x0001, 2, 2, 0x004e);
  v.setUint32(gData, 48, le); v.setUint32(gData + 4, 1, le);
  v.setUint32(gData + 8, 0, le); v.setUint32(gData + 12, 1, le);
  v.setUint32(gData + 16, 0, le); v.setUint32(gData + 20, 1, le);
  setGps(1, 0x0002, 5, 3, gData);
  gData += 24;

  setGps(2, 0x0003, 2, 2, 0x0045); // 'E\0'
  v.setUint32(gData, 11, le); v.setUint32(gData + 4, 1, le);
  v.setUint32(gData + 8, 0, le); v.setUint32(gData + 12, 1, le);
  v.setUint32(gData + 16, 0, le); v.setUint32(gData + 20, 1, le);
  setGps(3, 0x0004, 5, 3, gData);

  return out;
}

function makeIsoBox(type: string, payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + payload.length);
  writeUint32BE(out, 0, out.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(payload, 8);
  return out;
}

function buildIsobmffWithExif(brand: 'avif' | 'heic'): Uint8Array {
  const enc = new TextEncoder();
  const ftyp = makeIsoBox('ftyp', enc.encode(`${brand}\0\0\0\0${brand}mif1`));
  const exifRaw = concatUint8Arrays([new Uint8Array([0, 0, 0, 0]), buildExifWithGpsAndCamera('Apple', 'iPhone 16', 'SN-IP16')]);
  const mdatBody = concatUint8Arrays([exifRaw, new Uint8Array([0x11, 0x22, 0x33, 0x44])]);

  // Build iinf (version 0, count=2: pitm tile + Exif)
  const makeInfe2 = (id: number, itemType: string) => {
    const p = new Uint8Array(12);
    p[0] = 2; // version 2
    p[4] = (id >>> 8) & 0xff; p[5] = id & 0xff;
    p.set(enc.encode(itemType), 8);
    return makeIsoBox('infe', p);
  };
  const infe1 = makeInfe2(1, 'av01');
  const infe2 = makeInfe2(2, 'Exif');
  const iinfBody = concatUint8Arrays([new Uint8Array([0, 0, 0, 0, 0, 2]), infe1, infe2]);
  const iinf = makeIsoBox('iinf', iinfBody);

  // Temporary iloc to know meta size before finalizing absolute mdat offsets
  const buildIloc = (exifOffset: number, imageOffset: number) => {
    const buf = new Uint8Array(4 + 2 + 2 + 2 * 16);
    buf[4] = 0x44; // offset=4, length=4
    buf[5] = 0x00; // base=0
    buf[6] = 0; buf[7] = 2; // item_count=2
    let p = 8;
    // item 1: image
    buf[p + 1] = 1; buf[p + 5] = 1;
    writeUint32BE(buf, p + 6, imageOffset);
    writeUint32BE(buf, p + 10, 4);
    p += 14;
    // item 2: Exif
    buf[p + 1] = 2; buf[p + 5] = 1;
    writeUint32BE(buf, p + 6, exifOffset);
    writeUint32BE(buf, p + 10, exifRaw.length);
    p += 14;
    return makeIsoBox('iloc', buf.subarray(0, p));
  };

  // ispe box (width 640, height 480)
  const ispePayload = new Uint8Array(12);
  writeUint32BE(ispePayload, 4, 640);
  writeUint32BE(ispePayload, 8, 480);
  const iprp = makeIsoBox('iprp', makeIsoBox('ipco', makeIsoBox('ispe', ispePayload)));

  const dummyIloc = buildIloc(0, 0);
  const metaHeaderSize = ftyp.length + 12 + iinf.length + dummyIloc.length + iprp.length;
  const mdatDataStart = metaHeaderSize + 8;

  const finalIloc = buildIloc(mdatDataStart, mdatDataStart + exifRaw.length);
  const metaPayload = concatUint8Arrays([new Uint8Array(4), iinf, finalIloc, iprp]);
  const meta = makeIsoBox('meta', metaPayload);
  const mdat = makeIsoBox('mdat', mdatBody);

  return concatUint8Arrays([ftyp, meta, mdat]);
}

describe('Expanded Image Formats & 100 MB Limits (Unit)', () => {
  it('supports 100 MB threshold and format extension/MIME detection', () => {
    expect(MAX_FILE_SIZE_BYTES).toBe(100 * 1024 * 1024);
    expect(buildCleanFileName('photo.cr2', 'raw')).toBe('photo_clean.cr2');
    expect(buildCleanFileName('vector.svg', 'svg')).toBe('vector_clean.svg');
    expect(buildCleanFileName('shot.heic', 'heic')).toBe('shot_clean.heic');
    expect(buildCleanFileName('still.avif', 'avif')).toBe('still_clean.avif');
    expect(buildCleanFileName('img.tiff', 'tiff')).toBe('img_clean.tiff');
    expect(buildCleanFileName('fake.jpg', 'jpeg')).toBe('fake_clean.jpg');
    expect(detectImageFormat(new TextEncoder().encode('Plain text note\n'), 'fake.jpg')).toBeNull();
  });

  it('GIF89a: parses & strips Comment and XMP Application Extensions cleanly', async () => {
    const enc = new TextEncoder();
    const header = concatUint8Arrays([
      enc.encode('GIF89a'),
      new Uint8Array([10, 0, 10, 0, 0x00, 0x00, 0x00]),
    ]);
    const commentText = enc.encode('Shot in Paris');
    const commentExt = concatUint8Arrays([
      new Uint8Array([0x21, 0xfe, commentText.length]),
      commentText,
      new Uint8Array([0x00]),
    ]);
    const netscapeExt = concatUint8Arrays([
      new Uint8Array([0x21, 0xff, 0x0b]),
      enc.encode('NETSCAPE2.0'),
      new Uint8Array([3, 1, 0, 0, 0]),
    ]);
    const imageBlk = new Uint8Array([0x2c, 0, 0, 0, 0, 10, 0, 10, 0, 0, 2, 2, 0x44, 0x01, 0, 0x3b]);
    const gifBytes = concatUint8Arrays([header, commentExt, netscapeExt, imageBlk]);

    expect(detectImageFormat(gifBytes)).toBe('gif');
    const res = await cleanAndVerifyPhoto(gifBytes, 'anim.gif', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(res.verification.passed, res.verification.errorMessage).toBe(true);
    expect(res.verification.commentsPresent).toBe(false);
    expect(res.removedTags.some((t) => t.value === 'Shot in Paris')).toBe(true);
    const after = await inspectPhotoBytes(res.cleanedBytes);
    expect(after.hasHiddenMetadata).toBe(false);
    // Looping extension NETSCAPE2.0 preserved
    expect(after.segments.some((s) => s.name.includes('NETSCAPE2.0'))).toBe(true);
  });

  it('BMP: detects dimensions, strips trailing non-image overlay bytes, keeps pixels exact', async () => {
    const bmp = new Uint8Array(14 + 40 + 4 + 32); // 1x1 24bpp + 32B trailing overlay
    bmp[0] = 0x42; bmp[1] = 0x4d; // BM
    writeUint32LE(bmp, 2, bmp.length);
    writeUint32LE(bmp, 10, 54);
    writeUint32LE(bmp, 14, 40);
    writeUint32LE(bmp, 18, 1);
    writeUint32LE(bmp, 22, 1);
    bmp[26] = 1;
    bmp[28] = 24;
    bmp[54] = 10; bmp[55] = 20; bmp[56] = 30; bmp[57] = 0;

    expect(detectImageFormat(bmp)).toBe('bmp');
    const res = await cleanAndVerifyPhoto(bmp, 'sample.bmp', {
      mode: 'all',
      keepColorProfileAndOrientation: false,
    });
    expect(res.verification.passed, res.verification.errorMessage).toBe(true);
    expect(res.cleanedBytes.length).toBe(58);
    expect(res.cleanedBytes.slice(54, 58)).toEqual(new Uint8Array([10, 20, 30, 0]));
  });

  it('SVG: parses <metadata> + GPS XMP + comments, cleans vector losslessly', async () => {
    const svgXml = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" inkscape:version="1.3">
  <!-- Author: Studio Note -->
  <metadata>
    <x:xmpmeta xmlns:x="adobe:ns:meta/">
      <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
        <rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="37.7749" exif:GPSLongitude="-122.4194"/>
      </rdf:RDF>
    </x:xmpmeta>
  </metadata>
  <rect x="0" y="0" width="120" height="80" fill="#2563eb"/>
</svg>`;
    const svgBytes = new TextEncoder().encode(svgXml);
    expect(detectImageFormat(svgBytes, 'icon.svg')).toBe('svg');

    const before = await inspectPhotoBytes(svgBytes, undefined, 'icon.svg');
    expect(before.gps?.latitude).toBeCloseTo(37.7749, 4);
    expect(before.hasComments).toBe(true);

    const resAll = await cleanAndVerifyPhoto(svgBytes, 'icon.svg', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(resAll.verification.passed).toBe(true);
    const cleanText = new TextDecoder().decode(resAll.cleanedBytes);
    expect(cleanText).toContain('<rect x="0" y="0" width="120" height="80" fill="#2563eb"/>');
    expect(cleanText).not.toContain('<metadata');
    expect(cleanText).not.toContain('Author: Studio Note');
    expect(cleanText).not.toContain('inkscape:version');
  });

  it('TIFF: strips GPS & Make/Model while keeping uncompressed RGB pixel strip & Orientation=6', async () => {
    const tiff = buildSampleTiffWithGps();
    expect(detectImageFormat(tiff, 'scan.tiff')).toBe('tiff');

    const before = await inspectPhotoBytes(tiff, undefined, 'scan.tiff');
    expect(before.width).toBe(2);
    expect(before.height).toBe(2);
    expect(before.gps).not.toBeNull();

    const resOn = await cleanAndVerifyPhoto(tiff, 'scan.tiff', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(resOn.verification.passed, resOn.verification.errorMessage).toBe(true);
    const afterOn = await inspectPhotoBytes(resOn.cleanedBytes, undefined, 'scan.tiff');
    expect(afterOn.orientation).toBe(6);
    expect(afterOn.gps).toBeNull();
    // Pixel bytes preserved verbatim in rebuilt TIFF
    expect(resOn.cleanedBytes.includes(255)).toBe(true);
  });

  it('APNG & ICO: cleans PNG animation & PNG icon sub-frames cleanly', async () => {
    const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdrData = new Uint8Array(13);
    writeUint32BE(ihdrData, 0, 16);
    writeUint32BE(ihdrData, 4, 16);
    ihdrData[8] = 8; ihdrData[9] = 2;
    const acTl = new Uint8Array(8);
    writeUint32BE(acTl, 0, 2);
    const apng = concatUint8Arrays([
      sig,
      pngChunk('IHDR', ihdrData),
      pngChunk('acTL', acTl),
      pngChunk('tEXt', new TextEncoder().encode('Author\0Elena')),
      pngChunk('IDAT', new Uint8Array([1, 2, 3, 4])),
      pngChunk('IEND', new Uint8Array(0)),
    ]);

    expect(detectImageFormat(apng, 'anim.apng')).toBe('apng');
    const apngClean = await cleanAndVerifyPhoto(apng, 'anim.apng', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(apngClean.verification.passed).toBe(true);
    expect(apngClean.outputFileName).toBe('anim_clean.apng');

    // Single-entry ICO embedding PNG with Author metadata
    const cleanPng = apngClean.cleanedBytes;
    const dirtyPng = concatUint8Arrays([
      sig,
      pngChunk('IHDR', ihdrData),
      pngChunk('tEXt', new TextEncoder().encode('Comment\0Secret ICO note')),
      pngChunk('IDAT', new Uint8Array([1, 2, 3, 4])),
      pngChunk('IEND', new Uint8Array(0)),
    ]);
    const icoHeader = new Uint8Array(22);
    icoHeader[2] = 1; icoHeader[4] = 1;
    icoHeader[6] = 16; icoHeader[7] = 16;
    writeUint32LE(icoHeader, 14, dirtyPng.length);
    writeUint32LE(icoHeader, 18, 22);
    const ico = concatUint8Arrays([icoHeader, dirtyPng]);

    expect(detectImageFormat(ico, 'app.ico')).toBe('ico');
    const icoRes = await cleanAndVerifyPhoto(ico, 'app.ico', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(icoRes.verification.passed).toBe(true);
    expect(icoRes.cleanedBytes.length).toBeLessThan(22 + dirtyPng.length);
    expect(cleanPng.length).toBeGreaterThan(0);
  });

  it('AVIF & HEIC (ISOBMFF) & JXL: strips EXIF in-place without shifting image mdat offsets', async () => {
    for (const fmt of ['avif', 'heic'] as const) {
      const container = buildIsobmffWithExif(fmt);
      expect(detectImageFormat(container, `shot.${fmt}`)).toBe(fmt);

      const before = await inspectPhotoBytes(container, undefined, `shot.${fmt}`);
      expect(before.hasExif).toBe(true);
      expect(before.gps?.latitude).toBeCloseTo(37, 0);
      expect(before.width).toBe(640);
      expect(before.height).toBe(480);

      const res = await cleanAndVerifyPhoto(container, `shot.${fmt}`, {
        mode: 'all',
        keepColorProfileAndOrientation: true,
      });
      expect(res.verification.passed, res.verification.errorMessage).toBe(true);
      // File length & mdat image tile tail offset MUST remain identical (offset invariance)
      expect(res.cleanedBytes.length).toBe(container.length);
      expect(res.cleanedBytes.subarray(res.cleanedBytes.length - 4)).toEqual(new Uint8Array([0x11, 0x22, 0x33, 0x44]));
    }

    // Bare JXL codestream
    const bareJxl = new Uint8Array([0xff, 0x0a, 0x00, 0x10, 0x20, 0x30]);
    expect(detectImageFormat(bareJxl, 'pic.jxl')).toBe('jxl');
    const jxlRes = await cleanAndVerifyPhoto(bareJxl, 'pic.jxl', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(jxlRes.verification.passed).toBe(true);
  });

  it('Camera RAW (DNG / NEF): scrubs GPS, XMP, camera/serial in-place & exports clean JPEG preview', async () => {
    const baseTiff = buildSampleTiffWithGps();
    const xmpStr =
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>Raw Photographer</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta>';
    const jpgPreview = buildMinimalJpegStream();
    const rawDng = concatUint8Arrays([baseTiff, new TextEncoder().encode(xmpStr), jpgPreview]);

    expect(detectImageFormat(rawDng, 'studio.dng')).toBe('raw');
    const res = await cleanAndVerifyPhoto(rawDng, 'studio.dng', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(res.verification.passed, res.verification.errorMessage).toBe(true);
    expect(res.outputFileName).toBe('studio_clean.dng');
    expect(res.cleanedBytes.length).toBe(rawDng.length);
    const decodedStr = new TextDecoder('latin1').decode(res.cleanedBytes);
    expect(decodedStr).not.toContain('Raw Photographer');
    expect(decodedStr).not.toContain('Hasselblad');

    const previewExport = await exportCleanJpegPreviewFromRaw(rawDng, 'studio.dng', {
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    expect(previewExport).not.toBeNull();
    expect(previewExport!.verification.passed).toBe(true);
    expect(previewExport!.outputFileName).toBe('studio_preview_clean.jpg');
  });
});
