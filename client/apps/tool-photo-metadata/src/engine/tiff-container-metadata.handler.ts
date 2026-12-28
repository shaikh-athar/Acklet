// apps/tool-photo-metadata/src/engine/tiff-container-metadata.handler.ts
import {
  MetadataTag,
  ParsedMetadataResult,
  RemovalOptions,
  SegmentInfo,
  VerificationResult,
} from './metadata.models';
import {
  concatUint8Arrays,
  parseIccProfileName,
} from './binary-reader.util';
import { parseTiffExif } from './tiff-exif.parser';
import { parseRawIptcBlock, parseXmpXml, stripLocationFromRawIptc, stripLocationFromXmp } from './xmp-iptc.parser';

const TIFF_TYPE_SIZES: Record<number, number> = {
  1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8,
};

// Core raster image structure tags required to decode TIFF pixels losslessly
const RASTER_CORE_TAGS = new Set([
  0x00fe, // NewSubfileType
  0x00ff, // SubfileType
  0x0100, // ImageWidth
  0x0101, // ImageLength
  0x0102, // BitsPerSample
  0x0103, // Compression
  0x0106, // PhotometricInterpretation
  0x010a, // FillOrder
  0x0111, // StripOffsets
  0x0115, // SamplesPerPixel
  0x0116, // RowsPerStrip
  0x0117, // StripByteCounts
  0x0118, // MinSampleValue
  0x0119, // MaxSampleValue
  0x011a, // XResolution
  0x011b, // YResolution
  0x011c, // PlanarConfiguration
  0x0122, // GrayResponseUnit
  0x0123, // GrayResponseCurve
  0x0124, // T4Options
  0x0125, // T6Options
  0x0128, // ResolutionUnit
  0x0129, // PageNumber
  0x013d, // Predictor
  0x0140, // ColorMap
  0x0142, // TileWidth
  0x0143, // TileLength
  0x0144, // TileOffsets
  0x0145, // TileByteCounts
  0x014c, // InkSet
  0x014e, // NumberOfInks
  0x0150, // DotRange
  0x0152, // ExtraSamples
  0x0153, // SampleFormat
  0x0154, // SMinSampleValue
  0x0155, // SMaxSampleValue
  0x015b, // JPEGTables
  0x0201, // JPEGInterchangeFormat
  0x0202, // JPEGInterchangeFormatLength
  0x0211, // YCbCrCoefficients
  0x0212, // YCbCrSubSampling
  0x0213, // YCbCrPositioning
  0x0214, // ReferenceBlackWhite
]);

const TIFF_METADATA_TAGS = new Set([
  0x010d, // DocumentName
  0x010e, // ImageDescription
  0x010f, // Make
  0x0110, // Model
  0x0131, // Software
  0x0132, // DateTime
  0x013b, // Artist
  0x013c, // HostComputer
  0x02bc, // XMP (tag 700)
  0x8298, // Copyright
  0x83bb, // IPTC
  0x8649, // Photoshop ImageResources
  0x8769, // ExifIFDPointer
  0x8825, // GPSInfoIFDPointer
]);

function getEndian(bytes: Uint8Array): boolean {
  if (bytes.length < 8) throw new Error('Invalid TIFF file: too short.');
  if (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) return true;
  if (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a) return false;
  throw new Error('Invalid TIFF header signature.');
}

function readTiffValueBytes(bytes: Uint8Array, view: DataView, isLe: boolean, entryOff: number): {
  tag: number;
  type: number;
  count: number;
  valueBytes: Uint8Array;
} {
  const tag = view.getUint16(entryOff, isLe);
  const type = view.getUint16(entryOff + 2, isLe);
  const count = view.getUint32(entryOff + 4, isLe);
  const unitSize = TIFF_TYPE_SIZES[type] ?? 1;
  const totalBytes = unitSize * count;
  if (totalBytes <= 4) {
    return { tag, type, count, valueBytes: bytes.subarray(entryOff + 8, entryOff + 8 + totalBytes) };
  }
  const offset = view.getUint32(entryOff + 8, isLe);
  if (offset + totalBytes > bytes.length) {
    return { tag, type, count, valueBytes: new Uint8Array(0) };
  }
  return { tag, type, count, valueBytes: bytes.subarray(offset, offset + totalBytes) };
}

function readTiffNumericArray(bytes: Uint8Array, view: DataView, isLe: boolean, entryOff: number): number[] {
  const { type, count, valueBytes } = readTiffValueBytes(bytes, view, isLe, entryOff);
  if (valueBytes.length === 0) return [];
  const subView = new DataView(valueBytes.buffer, valueBytes.byteOffset, valueBytes.byteLength);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    if (type === 3 && i * 2 + 2 <= subView.byteLength) out.push(subView.getUint16(i * 2, isLe));
    else if (type === 4 && i * 4 + 4 <= subView.byteLength) out.push(subView.getUint32(i * 4, isLe));
    else if (type === 1 && i < subView.byteLength) out.push(subView.getUint8(i));
  }
  return out;
}

export function parseTiffContainerMetadata(bytes: Uint8Array): ParsedMetadataResult {
  const isLe = getEndian(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifd0Off = view.getUint32(4, isLe);
  if (ifd0Off <= 0 || ifd0Off + 2 > bytes.length) {
    throw new Error('Corrupted TIFF IFD0 offset.');
  }

  const parsedExif = parseTiffExif(bytes);
  const tags: MetadataTag[] = [...parsedExif.tags];
  const segments: SegmentInfo[] = [{ name: 'TIFF Image Container', sizeBytes: bytes.length, category: 'image' }];

  const entryCount = view.getUint16(ifd0Off, isLe);
  if (ifd0Off + 2 + entryCount * 12 > bytes.length) {
    throw new Error('Corrupted TIFF IFD0 directory.');
  }

  let width = 0;
  let height = 0;
  let hasXmp = false;
  let hasIptc = false;
  let hasColorProfile = false;
  let colorProfileName: string | undefined;
  let hasExif = false;
  let hasDeviceSerial = parsedExif.hasDeviceSerial;
  let gps = parsedExif.gps;

  for (let i = 0; i < entryCount; i++) {
    const entryOff = ifd0Off + 2 + i * 12;
    const entry = readTiffValueBytes(bytes, view, isLe, entryOff);

    if (entry.tag === 0x0100) {
      width = readTiffNumericArray(bytes, view, isLe, entryOff)[0] ?? width;
    } else if (entry.tag === 0x0101) {
      height = readTiffNumericArray(bytes, view, isLe, entryOff)[0] ?? height;
    } else if (TIFF_METADATA_TAGS.has(entry.tag)) {
      if (entry.tag === 0x02bc && entry.valueBytes.length > 0) {
        hasXmp = true;
        segments.push({ name: 'XMP Tag (0x02BC)', sizeBytes: entry.valueBytes.length, category: 'metadata' });
        const xmp = parseXmpXml(new TextDecoder('utf-8', { fatal: false }).decode(entry.valueBytes));
        tags.push(...xmp.tags);
        if (!gps && xmp.gps) gps = xmp.gps;
        if (xmp.hasDeviceSerial) hasDeviceSerial = true;
      } else if (entry.tag === 0x83bb && entry.valueBytes.length > 0) {
        hasIptc = true;
        segments.push({ name: 'IPTC Tag (0x83BB)', sizeBytes: entry.valueBytes.length, category: 'metadata' });
        const iptc = parseRawIptcBlock(entry.valueBytes);
        tags.push(...iptc.tags);
      } else if (entry.tag === 0x8649 && entry.valueBytes.length > 0) {
        hasIptc = true;
        segments.push({ name: 'Photoshop Tag (0x8649)', sizeBytes: entry.valueBytes.length, category: 'metadata' });
      } else {
        hasExif = true;
      }
    } else if (entry.tag === 0x8773 && entry.valueBytes.length > 0) {
      hasColorProfile = true;
      colorProfileName = parseIccProfileName(entry.valueBytes) ?? 'Embedded ICC';
      segments.push({ name: `ICC Profile (${colorProfileName})`, sizeBytes: entry.valueBytes.length, category: 'color-profile' });
      tags.push({
        id: 'TIFF:ICC',
        tagId: '0x8773',
        label: 'Color profile',
        value: colorProfileName,
        group: 'Image Info',
        source: 'ICC Profile',
        isHiddenMetadata: false,
      });
    }
  }

  const cleanTags = tags.map((t) => {
    const tagNum = t.tagId.startsWith('0x') ? parseInt(t.tagId.slice(2), 16) : -1;
    const isStructural = tagNum === 0x0112 || RASTER_CORE_TAGS.has(tagNum);
    return isStructural
      ? { ...t, isHiddenMetadata: false, source: 'TIFF IFD' as const }
      : t;
  });
  const hasRealExifHidden = cleanTags.some(
    (t) =>
      t.isHiddenMetadata &&
      t.source !== 'XMP' &&
      t.source !== 'IPTC' &&
      t.source !== 'ICC Profile'
  );

  return {
    format: 'tiff',
    formatLabel: 'TIFF',
    width,
    height,
    tags: cleanTags,
    hasHiddenMetadata: hasRealExifHidden || hasXmp || hasIptc || Boolean(gps),
    hasExif: hasRealExifHidden || Boolean(gps),
    hasXmp,
    hasIptc,
    hasComments: false,
    hasThumbnail: parsedExif.hasThumbnail,
    hasColorProfile,
    colorProfileName,
    orientation: parsedExif.orientation,
    gps,
    hasDeviceSerial,
    segments,
  };
}

/**
 * Losslessly rebuilds a single-IFD or multi-page primary TIFF without metadata tags/sub-IFDs,
 * copying Strip/Tile pixel payloads verbatim and updating StripOffsets / TileOffsets cleanly.
 */
export function cleanTiffContainerBytes(bytes: Uint8Array, options: RemovalOptions): Uint8Array {
  const isLe = getEndian(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifd0Off = view.getUint32(4, isLe);
  const entryCount = view.getUint16(ifd0Off, isLe);

  // For 'location-only', strip GPS IFD + XMP/IPTC location cleanly when possible via full IFD rebuild
  interface OutTag {
    tag: number;
    type: number;
    count: number;
    data: Uint8Array;
    isOffsetTable?: 'strip' | 'tile';
  }

  const outTags: OutTag[] = [];
  let exifSubTags: OutTag[] = [];
  let stripOffsets: number[] = [];
  let stripCounts: number[] = [];
  let tileOffsets: number[] = [];
  let tileCounts: number[] = [];

  for (let i = 0; i < entryCount; i++) {
    const entryOff = ifd0Off + 2 + i * 12;
    const entry = readTiffValueBytes(bytes, view, isLe, entryOff);

    if (entry.tag === 0x0111) {
      stripOffsets = readTiffNumericArray(bytes, view, isLe, entryOff);
      outTags.push({ tag: 0x0111, type: 4, count: stripOffsets.length, data: new Uint8Array(stripOffsets.length * 4), isOffsetTable: 'strip' });
      continue;
    }
    if (entry.tag === 0x0117) {
      stripCounts = readTiffNumericArray(bytes, view, isLe, entryOff);
    }
    if (entry.tag === 0x0144) {
      tileOffsets = readTiffNumericArray(bytes, view, isLe, entryOff);
      outTags.push({ tag: 0x0144, type: 4, count: tileOffsets.length, data: new Uint8Array(tileOffsets.length * 4), isOffsetTable: 'tile' });
      continue;
    }
    if (entry.tag === 0x0145) {
      tileCounts = readTiffNumericArray(bytes, view, isLe, entryOff);
    }

    if (entry.tag === 0x0112) {
      if (options.keepColorProfileAndOrientation) {
        outTags.push({ tag: entry.tag, type: entry.type, count: entry.count, data: new Uint8Array(entry.valueBytes) });
      }
      continue;
    }
    if (entry.tag === 0x8773) {
      if (options.keepColorProfileAndOrientation) {
        outTags.push({ tag: entry.tag, type: entry.type, count: entry.count, data: new Uint8Array(entry.valueBytes) });
      }
      continue;
    }

    if (options.mode === 'all') {
      if (TIFF_METADATA_TAGS.has(entry.tag) || !RASTER_CORE_TAGS.has(entry.tag)) {
        continue;
      }
      outTags.push({ tag: entry.tag, type: entry.type, count: entry.count, data: new Uint8Array(entry.valueBytes) });
    } else {
      // location-only: drop GPSIFD (0x8825), clean XMP (0x02BC) & IPTC (0x83BB) location datasets, preserve ExifIFD
      if (entry.tag === 0x8825) continue;
      if (entry.tag === 0x02bc) {
        const xml = new TextDecoder('utf-8', { fatal: false }).decode(entry.valueBytes);
        const stripped = stripLocationFromXmp(xml);
        if (stripped.trim().length > 0) {
          const enc = new TextEncoder().encode(stripped);
          outTags.push({ tag: entry.tag, type: entry.type, count: enc.length, data: enc });
        }
        continue;
      }
      if (entry.tag === 0x83bb) {
        const strippedIptc = stripLocationFromRawIptc(entry.valueBytes);
        if (strippedIptc && strippedIptc.length > 0) {
          outTags.push({ tag: entry.tag, type: entry.type, count: strippedIptc.length, data: strippedIptc });
        }
        continue;
      }
      if (entry.tag === 0x8769) {
        const subOff = view.getUint32(entryOff + 8, isLe);
        if (subOff > 0 && subOff + 2 <= bytes.length) {
          const subCount = view.getUint16(subOff, isLe);
          if (subOff + 2 + subCount * 12 <= bytes.length) {
            for (let s = 0; s < subCount; s++) {
              const seOff = subOff + 2 + s * 12;
              const subEntry = readTiffValueBytes(bytes, view, isLe, seOff);
              // Drop MakerNote (0x927C) & InteropIFD pointer (0xA005) whose internal offsets would shift
              if (subEntry.tag === 0x927c || subEntry.tag === 0xa005) continue;
              exifSubTags.push({ tag: subEntry.tag, type: subEntry.type, count: subEntry.count, data: new Uint8Array(subEntry.valueBytes) });
            }
          }
        }
        if (exifSubTags.length > 0) {
          exifSubTags.sort((a, b) => a.tag - b.tag);
          outTags.push({ tag: 0x8769, type: 4, count: 1, data: new Uint8Array(4) });
        }
        continue;
      }
      outTags.push({ tag: entry.tag, type: entry.type, count: entry.count, data: new Uint8Array(entry.valueBytes) });
    }
  }

  outTags.sort((a, b) => a.tag - b.tag);

  // Extract raw strip/tile chunks
  const rasterChunks: Uint8Array[] = [];
  const nextStripOffsets: number[] = [];
  const nextTileOffsets: number[] = [];

  const ifdTableSize = 2 + outTags.length * 12 + 4;
  let dataCursor = 8 + ifdTableSize;
  const outValueOffsets: number[] = new Array(outTags.length).fill(0);

  for (let i = 0; i < outTags.length; i++) {
    const t = outTags[i];
    if (t.data.length > 4) {
      outValueOffsets[i] = dataCursor;
      dataCursor += t.data.length + (t.data.length % 2);
    }
  }

  let exifIfdOffset = 0;
  const exifValueOffsets: number[] = new Array(exifSubTags.length).fill(0);
  if (exifSubTags.length > 0) {
    exifIfdOffset = dataCursor;
    dataCursor += 2 + exifSubTags.length * 12 + 4;
    for (let i = 0; i < exifSubTags.length; i++) {
      if (exifSubTags[i].data.length > 4) {
        exifValueOffsets[i] = dataCursor;
        dataCursor += exifSubTags[i].data.length + (exifSubTags[i].data.length % 2);
      }
    }
    const ptrTag = outTags.find((t) => t.tag === 0x8769);
    if (ptrTag) {
      new DataView(ptrTag.data.buffer).setUint32(0, exifIfdOffset, isLe);
    }
  }

  // Place pixel strips right after inline/overflow tag values
  for (let s = 0; s < stripOffsets.length; s++) {
    const off = stripOffsets[s];
    const len = stripCounts[s] ?? 0;
    if (off + len <= bytes.length && len > 0) {
      nextStripOffsets.push(dataCursor);
      rasterChunks.push(bytes.subarray(off, off + len));
      dataCursor += len;
    }
  }
  for (let tIdx = 0; tIdx < tileOffsets.length; tIdx++) {
    const off = tileOffsets[tIdx];
    const len = tileCounts[tIdx] ?? 0;
    if (off + len <= bytes.length && len > 0) {
      nextTileOffsets.push(dataCursor);
      rasterChunks.push(bytes.subarray(off, off + len));
      dataCursor += len;
    }
  }

  // Write updated strip/tile offsets back into their OutTag buffers
  for (const t of outTags) {
    if (t.isOffsetTable === 'strip' && nextStripOffsets.length > 0) {
      const sv = new DataView(t.data.buffer, t.data.byteOffset, t.data.byteLength);
      nextStripOffsets.forEach((v, idx) => sv.setUint32(idx * 4, v, isLe));
    } else if (t.isOffsetTable === 'tile' && nextTileOffsets.length > 0) {
      const tv = new DataView(t.data.buffer, t.data.byteOffset, t.data.byteLength);
      nextTileOffsets.forEach((v, idx) => tv.setUint32(idx * 4, v, isLe));
    }
  }

  const out = new Uint8Array(dataCursor);
  const outView = new DataView(out.buffer);
  out[0] = isLe ? 0x49 : 0x4d;
  out[1] = isLe ? 0x49 : 0x4d;
  outView.setUint16(2, 0x002a, isLe);
  outView.setUint32(4, 8, isLe);
  outView.setUint16(8, outTags.length, isLe);

  let writePos = 10;
  for (let i = 0; i < outTags.length; i++) {
    const t = outTags[i];
    outView.setUint16(writePos, t.tag, isLe);
    outView.setUint16(writePos + 2, t.type, isLe);
    outView.setUint32(writePos + 4, t.count, isLe);
    if (t.data.length <= 4) {
      out.set(t.data, writePos + 8);
    } else {
      const off = outValueOffsets[i];
      outView.setUint32(writePos + 8, off, isLe);
      out.set(t.data, off);
    }
    writePos += 12;
  }
  outView.setUint32(writePos, 0, isLe); // nextIFD = 0

  if (exifSubTags.length > 0 && exifIfdOffset > 0) {
    outView.setUint16(exifIfdOffset, exifSubTags.length, isLe);
    let subWritePos = exifIfdOffset + 2;
    for (let i = 0; i < exifSubTags.length; i++) {
      const t = exifSubTags[i];
      outView.setUint16(subWritePos, t.tag, isLe);
      outView.setUint16(subWritePos + 2, t.type, isLe);
      outView.setUint32(subWritePos + 4, t.count, isLe);
      if (t.data.length <= 4) {
        out.set(t.data, subWritePos + 8);
      } else {
        const off = exifValueOffsets[i];
        outView.setUint32(subWritePos + 8, off, isLe);
        out.set(t.data, off);
      }
      subWritePos += 12;
    }
    outView.setUint32(subWritePos, 0, isLe);
  }

  let rCursor = dataCursor - rasterChunks.reduce((acc, c) => acc + c.length, 0);
  for (const chunk of rasterChunks) {
    out.set(chunk, rCursor);
    rCursor += chunk.length;
  }

  void concatUint8Arrays;
  return out;
}

export function verifyTiffContainer(bytes: Uint8Array, options: RemovalOptions): VerificationResult {
  try {
    const parsed = parseTiffContainerMetadata(bytes);
    if (parsed.width <= 0 || parsed.height <= 0) {
      return {
        passed: false,
        formatValid: false,
        exifPresent: parsed.hasExif,
        xmpPresent: parsed.hasXmp,
        iptcPresent: parsed.hasIptc,
        gpsPresent: Boolean(parsed.gps),
        commentsPresent: false,
        errorMessage: 'Output TIFF is missing valid dimensions.',
        details: 'TIFF IFD0 structure validation failed.',
      };
    }

    const disallowedColorOrOri =
      !options.keepColorProfileAndOrientation && (parsed.hasColorProfile || parsed.orientation !== undefined);

    if (options.mode === 'all') {
      const clean = !parsed.hasExif && !parsed.hasXmp && !parsed.hasIptc && !parsed.gps && !disallowedColorOrOri;
      return {
        passed: clean,
        formatValid: true,
        exifPresent: parsed.hasExif,
        xmpPresent: parsed.hasXmp,
        iptcPresent: parsed.hasIptc,
        gpsPresent: Boolean(parsed.gps),
        commentsPresent: false,
        errorMessage: clean ? undefined : 'Verification failed: hidden metadata tags remain in TIFF.',
        details: clean ? 'Verified clean: 0 EXIF, XMP, or IPTC tags remain in TIFF IFD.' : 'Residual TIFF metadata found.',
      };
    }

    const gpsRemaining = Boolean(parsed.gps) || parsed.tags.some((t) => t.isLocation);
    const cleanLoc = !gpsRemaining && !disallowedColorOrOri;
    return {
      passed: cleanLoc,
      formatValid: true,
      exifPresent: parsed.hasExif,
      xmpPresent: parsed.hasXmp,
      iptcPresent: parsed.hasIptc,
      gpsPresent: gpsRemaining,
      commentsPresent: false,
      errorMessage: cleanLoc ? undefined : 'Verification failed: location or disallowed profile/orientation metadata remains in TIFF.',
      details: cleanLoc ? 'Verified: 0 GPS or location tags remain in TIFF.' : 'Residual TIFF location metadata detected.',
    };
  } catch (err) {
    return {
      passed: false,
      formatValid: false,
      exifPresent: false,
      xmpPresent: false,
      iptcPresent: false,
      gpsPresent: false,
      commentsPresent: false,
      errorMessage: err instanceof Error ? err.message : 'Invalid TIFF structure.',
      details: 'TIFF verification failed.',
    };
  }
}
