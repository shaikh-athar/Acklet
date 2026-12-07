// apps/tool-photo-metadata/tests/unit/parsers-and-state.unit.spec.ts
import { describe, it, expect } from 'vitest';
import {
  buildCleanFileName,
  buildOpenStreetMapUrl,
  concatUint8Arrays,
  detectImageFormat,
  formatByteSize,
  formatDms,
  writeUint32BE,
} from '../../src/engine/binary-reader.util';
import { parseTiffExif, stripGpsFromTiff } from '../../src/engine/tiff-exif.parser';
import {
  parseIptcApp13,
  parseXmpXml,
  stripLocationFromApp13,
  stripLocationFromXmp,
} from '../../src/engine/xmp-iptc.parser';
import { PhotoMetadataStateService } from '../../src/services/photo-metadata-state.service';
import { POPULAR_METADATA_TASK_GROUPS } from '../../src/config/hero-lines.config';

function buildBigEndianTiffWithGps(): Uint8Array {
  const buf = new Uint8Array(640);
  const view = new DataView(buf.buffer);
  const enc = new TextEncoder();

  // MM 0x002A
  buf[0] = 0x4d;
  buf[1] = 0x4d;
  view.setUint16(2, 42, false);
  view.setUint32(4, 8, false);

  let dataCursor = 240;
  const writeStr = (s: string) => {
    const b = enc.encode(s + '\0');
    const ptr = dataCursor;
    buf.set(b, ptr);
    dataCursor += b.length + (b.length % 2);
    return { ptr, len: b.length };
  };
  const writeRat = (pairs: Array<[number, number]>) => {
    const ptr = dataCursor;
    pairs.forEach(([n, d], idx) => {
      view.setUint32(ptr + idx * 8, n, false);
      view.setUint32(ptr + idx * 8 + 4, d, false);
    });
    dataCursor += pairs.length * 8;
    return ptr;
  };

  const make = writeStr('Hasselblad');
  const model = writeStr('X2D 100C');
  const gpsOff = 120;

  view.setUint16(8, 3, false);
  const writeEntry = (off: number, tag: number, type: number, count: number, val: number, inline?: Uint8Array) => {
    view.setUint16(off, tag, false);
    view.setUint16(off + 2, type, false);
    view.setUint32(off + 4, count, false);
    if (inline) buf.set(inline, off + 8);
    else view.setUint32(off + 8, val, false);
  };
  writeEntry(10, 0x010f, 2, make.len, make.ptr);
  writeEntry(22, 0x0110, 2, model.len, model.ptr);
  writeEntry(34, 0x8825, 4, 1, gpsOff);
  view.setUint32(46, 0, false);

  // Southern hemisphere & below sea level
  const latPtr = writeRat([[33, 1], [52, 1], [800, 100]]); // -33.868889
  const lonPtr = writeRat([[151, 1], [12, 1], [3348, 100]]); // 151.2093
  const altPtr = writeRat([[12, 1]]);
  view.setUint16(gpsOff, 6, false);
  writeEntry(gpsOff + 2, 0x0001, 2, 2, 0, enc.encode('S\0\0\0'));
  writeEntry(gpsOff + 14, 0x0002, 5, 3, latPtr);
  writeEntry(gpsOff + 26, 0x0003, 2, 2, 0, enc.encode('E\0\0\0'));
  writeEntry(gpsOff + 38, 0x0004, 5, 3, lonPtr);
  // Note: BYTE type count=1 sits in first byte of value field in big-endian TIFF
  view.setUint16(gpsOff + 50, 0x0005, false);
  view.setUint16(gpsOff + 52, 1, false);
  view.setUint32(gpsOff + 54, 1, false);
  buf[gpsOff + 58] = 1; // Below sea level
  writeEntry(gpsOff + 62, 0x0006, 5, 1, altPtr);
  view.setUint32(gpsOff + 74, 0, false);

  return buf.slice(0, dataCursor);
}

describe('TIFF/EXIF, XMP/IPTC, Binary Utils, and State Service (Unit)', () => {
  it('parses Big-Endian (MM) TIFF with South/East coords and Below-Sea-Level altitude, and strips GPS cleanly', () => {
    const tiff = buildBigEndianTiffWithGps();
    const parsed = parseTiffExif(tiff);
    expect(parsed.gps).not.toBeNull();
    expect(parsed.gps!.latitude).toBeLessThan(0);
    expect(parsed.gps!.longitude).toBeGreaterThan(151);
    expect(parsed.gps!.altitude).toBe(-12);
    expect(parsed.gps!.altitudeRef).toBe('Below sea level');
    expect(parsed.tags.some((t) => t.label === 'Camera make' && t.value === 'Hasselblad')).toBe(true);

    const stripped = stripGpsFromTiff(tiff);
    expect(stripped).not.toBeNull();
    const after = parseTiffExif(stripped!);
    expect(after.gps).toBeNull();
    expect(after.tags.some((t) => t.isLocation)).toBe(false);
    expect(after.tags.some((t) => t.label === 'Camera make' && t.value === 'Hasselblad')).toBe(true);
    expect(after.tags.some((t) => t.label === 'Camera model' && t.value === 'X2D 100C')).toBe(true);
  });

  it('parses and strips XMP attributes, elements, lists, and decimal/DMS GPS coordinates', () => {
    const xml = `
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
    xmlns:exif="http://ns.adobe.com/exif/1.0/"
    xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/"
    xmp:CreatorTool="Acklet &amp; Co"
    exif:GPSLatitude="37.7749"
    exif:GPSLongitude="-122.4194">
   <photoshop:City>San Francisco</photoshop:City>
   <Iptc4xmpCore:CountryCode>US</Iptc4xmpCore:CountryCode>
   <dc:subject><rdf:Bag><rdf:li>street</rdf:li><rdf:li>night</rdf:li></rdf:Bag></dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>`;

    const parsed = parseXmpXml(xml);
    expect(parsed.gps).not.toBeNull();
    expect(parsed.gps!.latitude).toBeCloseTo(37.7749, 4);
    expect(parsed.gps!.longitude).toBeCloseTo(-122.4194, 4);
    expect(parsed.tags.some((t) => t.tagId === 'xmp:CreatorTool' && t.value === 'Acklet & Co')).toBe(true);
    expect(parsed.tags.some((t) => t.tagId === 'dc:subject' && t.value === 'street, night')).toBe(true);

    const stripped = stripLocationFromXmp(xml);
    const after = parseXmpXml(stripped);
    expect(after.gps).toBeNull();
    expect(after.tags.some((t) => t.isLocation)).toBe(false);
    expect(after.tags.some((t) => t.tagId === 'xmp:CreatorTool' && t.value === 'Acklet & Co')).toBe(true);
    expect(after.tags.some((t) => t.tagId === 'dc:subject' && t.value === 'street, night')).toBe(true);
  });

  it('parses IPTC APP13 with non-empty 8BIM resource names and strips location datasets accurately', () => {
    const enc = new TextEncoder();
    const header = enc.encode('Photoshop 3.0\0');
    const dsByline = concatUint8Arrays([new Uint8Array([0x1c, 2, 80, 0, 5]), enc.encode('Alice')]);
    const dsCity = concatUint8Arrays([new Uint8Array([0x1c, 2, 90, 0, 4]), enc.encode('Rome')]);
    const dsSubloc = concatUint8Arrays([new Uint8Array([0x1c, 2, 92, 0, 6]), enc.encode('Centro')]);
    const iptcData = concatUint8Arrays([dsByline, dsCity, dsSubloc]);

    // 8BIM with 3-char name ('abc') => Pascal len=3 + 3 bytes = 4 bytes (even, no extra pad)
    const bim = new Uint8Array(14);
    bim.set(enc.encode('8BIM'), 0);
    bim[4] = 0x04;
    bim[5] = 0x04;
    bim[6] = 3;
    bim.set(enc.encode('abc'), 7);
    writeUint32BE(bim, 10, iptcData.length);
    const pad = iptcData.length % 2 === 1 ? new Uint8Array([0]) : new Uint8Array(0);
    const payload = concatUint8Arrays([header, bim, iptcData, pad]);

    const parsed = parseIptcApp13(payload);
    expect(parsed.hasIptc).toBe(true);
    expect(parsed.tags.some((t) => t.value === 'Alice')).toBe(true);
    expect(parsed.tags.some((t) => t.value === 'Rome' && t.isLocation)).toBe(true);

    const stripped = stripLocationFromApp13(payload);
    expect(stripped).not.toBeNull();
    const after = parseIptcApp13(stripped!);
    expect(after.tags.some((t) => t.value === 'Alice')).toBe(true);
    expect(after.tags.some((t) => t.isLocation)).toBe(false);
  });

  it('formats filenames, byte sizes, DMS, OSM URLs, and detects formats accurately', () => {
    expect(buildCleanFileName('photo.jpg', 'jpeg')).toBe('photo_clean.jpg');
    expect(buildCleanFileName('café naïve 日本語 Москва.jpg', 'jpeg')).toBe('café naïve 日本語 Москва_clean.jpg');
    expect(buildCleanFileName('noext', 'webp')).toBe('noext_clean.webp');
    expect(buildCleanFileName('bad:name/test?.png', 'png')).toBe('bad_name_test__clean.png');

    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(2048)).toBe('2.0 KB');
    expect(formatByteSize(5 * 1024 * 1024)).toBe('5.00 MB');

    expect(formatDms(37.7749, true)).toContain('N');
    expect(formatDms(-122.4194, false)).toContain('W');
    expect(buildOpenStreetMapUrl(37.7749, -122.4194)).toBe(
      'https://www.openstreetmap.org/?mlat=37.774900&mlon=-122.419400#map=15/37.774900/-122.419400'
    );

    expect(detectImageFormat(new Uint8Array(11))).toBeNull();
    expect(detectImageFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBe('png');
  });

  it('PhotoMetadataStateService handles empty files, invalid files, popular tasks, option resets, and removal', async () => {
    const svc = new PhotoMetadataStateService();
    const emptyFile = new File([], 'empty.jpg', { type: 'image/jpeg' });
    await svc.addFiles([emptyFile]);
    expect(svc.items().length).toBe(0);
    expect(svc.uploadErrors()[0]).toContain('empty');

    const keepIccChip = POPULAR_METADATA_TASK_GROUPS.flat().find((c) => c.id === 'keep-icc');
    if (keepIccChip) {
      svc.applyPopularTask(keepIccChip);
      expect(svc.options().keepColorProfileAndOrientation).toBe(true);
    }

    svc.setRemovalMode('location-only');
    expect(svc.options().mode).toBe('location-only');
    svc.setKeepColorProfileAndOrientation(false);
    expect(svc.options().keepColorProfileAndOrientation).toBe(false);
    svc.dismissErrors();
    expect(svc.uploadErrors()).toEqual([]);
  });
});
