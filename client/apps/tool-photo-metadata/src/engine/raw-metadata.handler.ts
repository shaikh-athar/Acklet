// apps/tool-photo-metadata/src/engine/raw-metadata.handler.ts
import {
  GpsCoordinates,
  MetadataTag,
  ParsedMetadataResult,
  RemovalOptions,
  SegmentInfo,
  VerificationResult,
} from './metadata.models';
import {
  bytesMatchAscii,
  readAsciiString,
  readUint32BE,
} from './binary-reader.util';
import { walkIsoBoxes } from './isobmff-metadata.handler';
import { cleanJpegBytes, parseJpegMetadata } from './jpeg-metadata.handler';
import { parseTiffExif } from './tiff-exif.parser';
import { parseXmpXml, stripLocationFromXmp } from './xmp-iptc.parser';

const TIFF_TYPES_SIZE: Record<number, number> = {
  1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8,
};

// Core TIFF/CFA structural tags kept intact for RAW decoding (never considered identifying metadata)
const RAW_CORE_STRUCTURAL_TAGS = new Set([
  '0x0100', // ImageWidth
  '0x0101', // ImageLength
  '0x0102', // BitsPerSample
  '0x0103', // Compression
  '0x0106', // PhotometricInterpretation
  '0x0111', // StripOffsets
  '0x0112', // Orientation
  '0x0115', // SamplesPerPixel
  '0x0116', // RowsPerStrip
  '0x0117', // StripByteCounts
  '0x011A', // XResolution
  '0x011B', // YResolution
  '0x011C', // PlanarConfiguration
  '0x0128', // ResolutionUnit
]);

function isWipedOrStructuralRawTag(tag: MetadataTag): boolean {
  if (tag.tagId.startsWith('0x0000')) return true;
  if (!tag.value || tag.value === '(empty)') return true;
  return false;
}

// Identifying tags safe to scrub in-place without breaking CFA / sensor decoding offsets
const RAW_IDENTIFYING_IFD_TAGS = new Set([
  0x010d, // DocumentName
  0x010e, // ImageDescription
  0x010f, // Make
  0x0110, // Model
  0x0131, // Software
  0x0132, // DateTime
  0x013b, // Artist
  0x013c, // HostComputer
  0x8298, // Copyright
  0x9003, // DateTimeOriginal
  0x9004, // DateTimeDigitized
  0xa420, // ImageUniqueID
  0xa430, // CameraOwnerName
  0xa431, // BodySerialNumber
  0xa434, // LensModel
  0xa435, // LensSerialNumber
  0x9286, // UserComment
]);

export function detectRawLabel(bytes: Uint8Array, fileName?: string): string {
  const ext = fileName?.split('.').pop()?.toLowerCase() ?? '';
  if (bytesMatchAscii(bytes, 0, 'FUJIFILMCCD-RAW')) return 'RAF RAW';
  if (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x55 && bytes[3] === 0x00) return 'RW2 RAW';
  if (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x52 && (bytes[3] === 0x4f || bytes[3] === 0x53)) return 'ORF RAW';
  if (bytesMatchAscii(bytes, 4, 'ftyp') && readAsciiString(bytes, 8, 12) === 'crx ') return 'CR3 RAW';
  if (bytesMatchAscii(bytes, 8, 'CR') && bytes[10] === 0x02) return 'CR2 RAW';
  if (ext && ['dng', 'cr2', 'cr3', 'nef', 'arw', 'raf', 'orf', 'rw2', 'pef', 'srw'].includes(ext)) {
    return `${ext.toUpperCase()} RAW`;
  }
  return 'Camera RAW';
}

function findXmpRanges(bytes: Uint8Array): Array<{ start: number; end: number }> {
  // Fast byte scan for '<x:xmpmeta' .. '</x:xmpmeta>' inside binary files
  const decoder = new TextDecoder('latin1');
  const openBytes = [0x3c, 0x78, 0x3a, 0x78, 0x6d, 0x70, 0x6d, 0x65, 0x74, 0x61]; // <x:xmpmeta
  const closeBytes = [0x3c, 0x2f, 0x78, 0x3a, 0x78, 0x6d, 0x70, 0x6d, 0x65, 0x74, 0x61, 0x3e]; // </x:xmpmeta>

  const ranges: Array<{ start: number; end: number }> = [];
  let pos = 0;

  while (pos + openBytes.length < bytes.length) {
    let idx = bytes.indexOf(0x3c, pos);
    if (idx < 0 || idx + openBytes.length > bytes.length) break;

    let matchOpen = true;
    for (let k = 0; k < openBytes.length; k++) {
      if (bytes[idx + k] !== openBytes[k]) {
        matchOpen = false;
        break;
      }
    }
    if (!matchOpen) {
      pos = idx + 1;
      continue;
    }

    // Search for closing tag within 512 KB window
    const limit = Math.min(bytes.length, idx + 512 * 1024);
    const sliceText = decoder.decode(bytes.subarray(idx, limit));
    const closeIdx = sliceText.indexOf('</x:xmpmeta>');
    if (closeIdx > 0) {
      const end = idx + closeIdx + closeBytes.length;
      ranges.push({ start: idx, end });
      pos = end;
    } else {
      pos = idx + openBytes.length;
    }
  }
  return ranges;
}

/**
 * Finds the largest valid JPEG stream embedded inside a Camera RAW container (preview/thumbnail).
 */
export function extractEmbeddedJpegPreviewFromRaw(bytes: Uint8Array): Uint8Array | null {
  // Fujifilm RAF header stores preview JPEG offset at 84..88 (BE) and length at 88..92 (BE)
  if (bytes.length >= 96 && bytesMatchAscii(bytes, 0, 'FUJIFILMCCD-RAW')) {
    const off = readUint32BE(bytes, 84);
    const len = readUint32BE(bytes, 88);
    if (off + len <= bytes.length && len > 256 && bytes[off] === 0xff && bytes[off + 1] === 0xd8) {
      return bytes.subarray(off, off + len);
    }
  }

  // Scan for embedded FF D8 FF .. FF D9 JPEG streams, keeping the largest valid stream
  let bestStart = -1;
  let bestEnd = -1;
  let pos = 0;
  while (pos + 4 < bytes.length) {
    const soi = bytes.indexOf(0xff, pos);
    if (soi < 0 || soi + 3 >= bytes.length) break;
    if (bytes[soi + 1] === 0xd8 && bytes[soi + 2] === 0xff) {
      // Find next FF D9 EOI
      let search = soi + 3;
      let eoi = -1;
      while (search + 1 < bytes.length) {
        const ff = bytes.indexOf(0xff, search);
        if (ff < 0 || ff + 1 >= bytes.length) break;
        if (bytes[ff + 1] === 0xd9) {
          eoi = ff + 2;
          break;
        }
        search = ff + 1;
      }
      if (eoi > soi + 1024) {
        if (eoi - soi > bestEnd - bestStart) {
          bestStart = soi;
          bestEnd = eoi;
        }
        pos = eoi;
        continue;
      }
    }
    pos = soi + 1;
  }

  return bestStart >= 0 ? bytes.subarray(bestStart, bestEnd) : null;
}

function collectCr3CmtTiffOffsets(bytes: Uint8Array): number[] {
  const offsets: number[] = [];
  const top = walkIsoBoxes(bytes, 0, bytes.length);
  const moov = top.find((b) => b.type === 'moov');
  if (!moov) return offsets;

  for (const b of walkIsoBoxes(bytes, moov.start + moov.headerSize, moov.end)) {
    if (b.type === 'uuid') {
      // Canon CR3 stores CMT1/CMT2/CMT3/CMT4 boxes inside Canon moov uuid container
      const innerStart = b.start + b.headerSize + 16;
      if (innerStart < b.end) {
        for (const sub of walkIsoBoxes(bytes, innerStart, b.end)) {
          if (sub.type === 'CMT1' || sub.type === 'CMT2' || sub.type === 'CMT3') {
            offsets.push(sub.start + sub.headerSize);
          }
        }
      }
    } else if (b.type === 'CMT1' || b.type === 'CMT2' || b.type === 'CMT3') {
      offsets.push(b.start + b.headerSize);
    }
  }
  return offsets;
}

export function parseRawMetadata(bytes: Uint8Array, fileName?: string): ParsedMetadataResult {
  const formatLabel = detectRawLabel(bytes, fileName);
  const tags: MetadataTag[] = [];
  const segments: SegmentInfo[] = [{ name: `${formatLabel} Container`, sizeBytes: bytes.length, category: 'image' }];

  let width = 0;
  let height = 0;
  let orientation: number | undefined;
  let gps: GpsCoordinates | null = null;
  let hasExif = false;
  let hasXmp = false;
  let hasThumbnail = false;
  let hasDeviceSerial = false;

  const isTiffHeader =
    (bytes[0] === 0x49 && bytes[1] === 0x49 && (bytes[2] === 0x2a || bytes[2] === 0x55 || bytes[2] === 0x52)) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a);

  const normalizeRawTiffTags = (incoming: MetadataTag[]) => {
    for (const t of incoming) {
      if (isWipedOrStructuralRawTag(t)) continue;
      const hex = t.tagId.slice(0, 6).toUpperCase();
      const isStructural = RAW_CORE_STRUCTURAL_TAGS.has(hex);
      const isHidden = isStructural ? false : t.isHiddenMetadata;
      tags.push({
        ...t,
        source: t.source === 'EXIF (GPS)' || t.source === 'EXIF (Camera)' ? t.source : 'RAW Container',
        isHiddenMetadata: isHidden,
      });
      if (isHidden) hasExif = true;
      if (t.isDeviceSerial) hasDeviceSerial = true;
    }
  };

  if (isTiffHeader) {
    const tiff = parseTiffExif(bytes);
    normalizeRawTiffTags(tiff.tags);
    orientation = tiff.orientation;
    gps = tiff.gps;
    hasThumbnail = tiff.hasThumbnail;
  } else if (formatLabel === 'CR3 RAW') {
    for (const cmtOff of collectCr3CmtTiffOffsets(bytes)) {
      const sub = parseTiffExif(bytes.subarray(cmtOff));
      normalizeRawTiffTags(sub.tags);
      if (orientation === undefined && sub.orientation !== undefined) orientation = sub.orientation;
      if (!gps && sub.gps) gps = sub.gps;
    }
  } else if (formatLabel === 'RAF RAW') {
    const preview = extractEmbeddedJpegPreviewFromRaw(bytes);
    if (preview) {
      try {
        const parsedPreview = parseJpegMetadata(preview);
        width = parsedPreview.width;
        height = parsedPreview.height;
        tags.push(...parsedPreview.tags);
        hasExif = parsedPreview.hasExif;
        orientation = parsedPreview.orientation;
        gps = parsedPreview.gps;
        hasThumbnail = parsedPreview.hasThumbnail;
        hasDeviceSerial = parsedPreview.hasDeviceSerial;
      } catch {
        // Ignore partial preview failure
      }
    }
  }

  // Fallback width/height from embedded preview if TIFF top IFD pointed only to small thumb
  if ((width === 0 || height === 0)) {
    const preview = extractEmbeddedJpegPreviewFromRaw(bytes);
    if (preview) {
      hasThumbnail = true;
      try {
        const parsedPreview = parseJpegMetadata(preview);
        width = parsedPreview.width;
        height = parsedPreview.height;
      } catch {
        // Ignore
      }
    }
  }

  // Extract any embedded XMP packet
  const xmpRanges = findXmpRanges(bytes);
  for (const r of xmpRanges) {
    hasXmp = true;
    segments.push({ name: 'Embedded XMP Packet', sizeBytes: r.end - r.start, category: 'metadata' });
    const xml = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(r.start, r.end));
    const parsedXmp = parseXmpXml(xml);
    for (const xt of parsedXmp.tags) {
      if (!tags.some((existing) => existing.id === xt.id)) {
        tags.push(xt);
      }
    }
    if (!gps && parsedXmp.gps) gps = parsedXmp.gps;
    if (parsedXmp.hasDeviceSerial) hasDeviceSerial = true;
  }

  return {
    format: 'raw',
    formatLabel,
    isProprietaryRaw: !formatLabel.startsWith('DNG'),
    width,
    height,
    tags,
    hasHiddenMetadata: hasExif || hasXmp || hasThumbnail || Boolean(gps) || tags.some((t) => t.isHiddenMetadata),
    hasExif,
    hasXmp,
    hasIptc: false,
    hasComments: false,
    hasThumbnail,
    hasColorProfile: false,
    orientation,
    gps,
    hasDeviceSerial,
    segments,
  };
}

function scrubTiffIfdsInPlace(out: Uint8Array, baseOffset: number, mode: RemovalOptions['mode'], keepOrientation: boolean): void {
  const slice = out.subarray(baseOffset);
  if (slice.length < 8) return;
  const isLe =
    (slice[0] === 0x49 && slice[1] === 0x49 && (slice[2] === 0x2a || slice[2] === 0x55 || slice[2] === 0x52))
      ? true
      : slice[0] === 0x4d && slice[1] === 0x4d && slice[2] === 0x00 && slice[3] === 0x2a
        ? false
        : null;
  if (isLe === null) return;

  const view = new DataView(slice.buffer, slice.byteOffset, slice.byteLength);
  const visited = new Set<number>();

  const wipeDataArea = (entryOff: number, wipeNonInlineOnly = false) => {
    const type = view.getUint16(entryOff + 2, isLe);
    const count = view.getUint32(entryOff + 4, isLe);
    const unit = TIFF_TYPES_SIZE[type] ?? 1;
    const total = unit * count;
    if (total <= 4) {
      if (!wipeNonInlineOnly) slice.fill(0, entryOff + 8, entryOff + 12);
      return;
    }
    const off = view.getUint32(entryOff + 8, isLe);
    if (off + total <= slice.length) {
      // Zero all bytes cleanly so both null-terminated readers and trimmed ASCII decoders see ""
      slice.fill(0x00, off, off + total);
    }
  };

  const scrubIfd = (ifdOff: number, isGps: boolean) => {
    if (ifdOff <= 0 || ifdOff + 2 > slice.length || visited.has(ifdOff)) return;
    visited.add(ifdOff);
    const count = view.getUint16(ifdOff, isLe);
    if (ifdOff + 2 + count * 12 > slice.length) return;

    for (let i = 0; i < count; i++) {
      const entryOff = ifdOff + 2 + i * 12;
      const tag = view.getUint16(entryOff, isLe);

      if (tag === 0x8825) {
        const gpsOff = view.getUint32(entryOff + 8, isLe);
        scrubIfd(gpsOff, true);
        // Zero out pointer & clear count in entry cleanly without shifting IFD entry table
        view.setUint16(entryOff, 0x0000, isLe);
        view.setUint32(entryOff + 4, 0, isLe);
        view.setUint32(entryOff + 8, 0, isLe);
        continue;
      }

      if (isGps) {
        wipeDataArea(entryOff, false);
        view.setUint16(entryOff, 0x0000, isLe);
        view.setUint32(entryOff + 4, 0, isLe);
        view.setUint32(entryOff + 8, 0, isLe);
        continue;
      }

      if (tag === 0x8769) {
        const exifOff = view.getUint32(entryOff + 8, isLe);
        scrubIfd(exifOff, false);
        continue;
      }

      if (mode === 'all') {
        if (tag === 0x0112 && !keepOrientation) {
          view.setUint16(entryOff + 8, 1, isLe);
          continue;
        }
        if (RAW_IDENTIFYING_IFD_TAGS.has(tag)) {
          wipeDataArea(entryOff, false);
        }
        if (tag === 0x02bc || tag === 0x83bb) {
          wipeDataArea(entryOff, false);
          view.setUint16(entryOff, 0x0000, isLe);
          view.setUint32(entryOff + 4, 0, isLe);
          view.setUint32(entryOff + 8, 0, isLe);
        }
      }
    }
  };

  scrubIfd(view.getUint32(4, isLe), false);
}

/**
 * Performs non-destructive in-place metadata wiping on Camera RAW containers so Bayer CFA
 * sensor streams, MakerNotes calibration, and Strip/Tile file offsets remain intact.
 */
export function cleanRawBytes(bytes: Uint8Array, fileName: string | undefined, options: RemovalOptions): Uint8Array {
  const out = new Uint8Array(bytes);
  const label = detectRawLabel(out, fileName);

  // 1. Scrub embedded XMP packets in-place with ASCII spaces (offset-preserving)
  for (const r of findXmpRanges(out)) {
    const len = r.end - r.start;
    if (options.mode === 'all') {
      out.fill(0x20, r.start, r.end);
    } else {
      const xml = new TextDecoder('utf-8', { fatal: false }).decode(out.subarray(r.start, r.end));
      const stripped = stripLocationFromXmp(xml);
      const enc = new TextEncoder().encode(stripped);
      out.fill(0x20, r.start, r.end);
      if (enc.length <= len) out.set(enc, r.start);
    }
  }

  // 2. Scrub TIFF/EXIF IFDs in-place cleanly without shifting CFA offsets
  const isTiffHeader =
    (out[0] === 0x49 && out[1] === 0x49 && (out[2] === 0x2a || out[2] === 0x55 || out[2] === 0x52)) ||
    (out[0] === 0x4d && out[1] === 0x4d && out[2] === 0x00 && out[3] === 0x2a);

  if (isTiffHeader) {
    scrubTiffIfdsInPlace(out, 0, options.mode, options.keepColorProfileAndOrientation);
  } else if (label === 'CR3 RAW') {
    for (const cmtOff of collectCr3CmtTiffOffsets(out)) {
      scrubTiffIfdsInPlace(out, cmtOff, options.mode, options.keepColorProfileAndOrientation);
    }
  } else if (label === 'RAF RAW' && out.length >= 96) {
    const off = readUint32BE(out, 84);
    const len = readUint32BE(out, 88);
    if (off + len <= out.length && out[off] === 0xff && out[off + 1] === 0xd8) {
      const cleanedPreview = cleanJpegBytes(out.subarray(off, off + len), options);
      if (cleanedPreview.length <= len) {
        out.set(cleanedPreview, off);
        out.fill(0xff, off + cleanedPreview.length, off + len);
      }
    }
  }

  return out;
}

export function verifyRaw(bytes: Uint8Array, fileName: string | undefined, options: RemovalOptions): VerificationResult {
  try {
    const parsed = parseRawMetadata(bytes, fileName);
    const gpsPresent = Boolean(parsed.gps) || parsed.tags.some((t) => t.isLocation);

    if (options.mode === 'all') {
      const identifyingRemain = parsed.tags.some(
        (t) =>
          t.isHiddenMetadata &&
          (t.isLocation ||
            t.isDeviceSerial ||
            t.source === 'XMP' ||
            t.group === 'Date & Time' ||
            t.label === 'Camera make' ||
            t.label === 'Camera model' ||
            t.label === 'Software / Firmware' ||
            t.label === 'Artist / Photographer' ||
            t.label === 'Copyright')
      );
      const clean = !gpsPresent && !parsed.hasXmp && !identifyingRemain;
      return {
        passed: clean,
        formatValid: true,
        exifPresent: identifyingRemain,
        xmpPresent: parsed.hasXmp,
        iptcPresent: false,
        gpsPresent,
        commentsPresent: false,
        errorMessage: clean ? undefined : 'Verification failed: identifying RAW metadata still remains.',
        details: clean
          ? `Verified clean: GPS, XMP, and identifying camera/serial/date fields wiped in-place; RAW sensor stream intact.`
          : 'Residual identifying RAW metadata detected.',
      };
    }

    return {
      passed: !gpsPresent,
      formatValid: true,
      exifPresent: parsed.hasExif,
      xmpPresent: parsed.hasXmp,
      iptcPresent: false,
      gpsPresent,
      commentsPresent: false,
      errorMessage: gpsPresent ? 'Verification failed: GPS or location metadata still remains in RAW.' : undefined,
      details: gpsPresent ? 'Residual RAW GPS location detected.' : 'Verified: 0 GPS or location tags remain in RAW container.',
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
      errorMessage: err instanceof Error ? err.message : 'Invalid RAW structure.',
      details: 'RAW verification failed.',
    };
  }
}
