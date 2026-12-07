// apps/tool-photo-metadata/src/engine/jpeg-metadata.handler.ts
import {
  GpsCoordinates,
  MetadataTag,
  ParsedMetadataResult,
  RemovalOptions,
  SegmentInfo,
} from './metadata.models';
import {
  bytesMatchAscii,
  concatUint8Arrays,
  decodeUtf8,
  parseIccProfileName,
  readAsciiString,
  readUint16BE,
  readUint32BE,
  writeUint32BE,
} from './binary-reader.util';
import {
  extractOrientationOnlyTiff,
  parseTiffExif,
  stripGpsFromTiff,
} from './tiff-exif.parser';
import {
  parseIptcApp13,
  parseXmpXml,
  stripLocationFromApp13,
  stripLocationFromXmp,
} from './xmp-iptc.parser';

interface JpegSegment {
  marker: number;
  rawBytes: Uint8Array; // Full segment including FF XX [len] [payload] or FF DA + scan data
  payload: Uint8Array;  // Empty for standalone markers / SOS
}

const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3,
  0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb,
  0xcd, 0xce, 0xcf,
]);

function isStandaloneMarker(marker: number): boolean {
  return (
    marker === 0x00 ||
    marker === 0x01 ||
    marker === 0xd8 ||
    marker === 0xd9 ||
    (marker >= 0xd0 && marker <= 0xd7)
  );
}

const XMP_STD_PREFIX = 'http://ns.adobe.com/xap/1.0/\0';
const XMP_EXT_PREFIX = 'http://ns.adobe.com/xmp/extension/\0';
const EXIF_PREFIX = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]);

/**
 * Walks a JPEG byte stream into discrete marker segments, accurately scanning
 * past entropy-coded SOS scan data (including progressive multi-scan JPEGs)
 * and rejecting truncated segments or incomplete frames.
 */
export function walkJpegSegments(bytes: Uint8Array): JpegSegment[] {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    throw new Error('Invalid JPEG file signature.');
  }

  const segments: JpegSegment[] = [
    { marker: 0xd8, rawBytes: bytes.subarray(0, 2), payload: new Uint8Array(0) },
  ];

  let pos = 2;
  let hasSof = false;
  let hasSos = false;
  let hasEoi = false;

  while (pos < bytes.length) {
    // Skip any padding bytes before next marker
    while (pos < bytes.length && bytes[pos] !== 0xff) {
      pos++;
    }
    if (pos >= bytes.length) break;

    const markerStart = pos;
    while (pos < bytes.length && bytes[pos] === 0xff) {
      pos++;
    }
    if (pos >= bytes.length) {
      throw new Error('Corrupted or truncated JPEG marker.');
    }

    const marker = bytes[pos];
    pos++;

    if (marker === 0xd9) {
      hasEoi = true;
      segments.push({
        marker,
        rawBytes: bytes.subarray(markerStart, pos),
        payload: new Uint8Array(0),
      });
      break;
    }

    if (isStandaloneMarker(marker)) {
      segments.push({
        marker,
        rawBytes: bytes.subarray(markerStart, pos),
        payload: new Uint8Array(0),
      });
      continue;
    }

    if (pos + 2 > bytes.length) {
      throw new Error('Corrupted or truncated JPEG segment header.');
    }
    const segLen = readUint16BE(bytes, pos);
    if (segLen < 2 || pos + segLen > bytes.length) {
      throw new Error('Corrupted or truncated JPEG segment payload.');
    }

    const payloadStart = pos + 2;
    const segEnd = pos + segLen;

    if (SOF_MARKERS.has(marker)) {
      hasSof = true;
    }

    if (marker === 0xda) {
      hasSos = true;
      // SOS (Start of Scan): header followed by entropy-coded data until next non-stuffed/non-RST marker
      let scanPos = segEnd;
      while (scanPos + 1 < bytes.length) {
        if (bytes[scanPos] === 0xff) {
          const next = bytes[scanPos + 1];
          if (next === 0x00) {
            scanPos += 2;
            continue;
          }
          if (next === 0xff) {
            scanPos++;
            continue;
          }
          if (next >= 0xd0 && next <= 0xd7) {
            // Restart marker inside entropy stream
            scanPos += 2;
            continue;
          }
          // Reached next marker (e.g. another SOS in progressive JPEG, DNL, or EOI FF D9)
          break;
        }
        scanPos++;
      }

      if (scanPos + 1 >= bytes.length) {
        throw new Error('Corrupted or truncated JPEG: missing EOI marker after scan data.');
      }

      segments.push({
        marker,
        rawBytes: bytes.subarray(markerStart, scanPos),
        payload: bytes.subarray(payloadStart, segEnd),
      });
      pos = scanPos;
      continue;
    }

    segments.push({
      marker,
      rawBytes: bytes.subarray(markerStart, segEnd),
      payload: bytes.subarray(payloadStart, segEnd),
    });
    pos = segEnd;
  }

  if (!hasSof || !hasSos || !hasEoi) {
    throw new Error('Corrupted or incomplete JPEG image (missing frame, scan data, or EOI marker).');
  }

  return segments;
}

export function parseJpegMetadata(bytes: Uint8Array): ParsedMetadataResult {
  const segments = walkJpegSegments(bytes);
  const tags: MetadataTag[] = [];
  const segmentInfos: SegmentInfo[] = [];
  const iccChunks: Array<{ seq: number; data: Uint8Array }> = [];
  const extXmpChunks = new Map<string, Array<{ offset: number; data: Uint8Array }>>();
  const tagOccurrences = new Map<string, number>();
  const nextOccurrenceId = (base: string): string => {
    const count = tagOccurrences.get(base) ?? 0;
    tagOccurrences.set(base, count + 1);
    return `${base}#${count}`;
  };

  let width = 0;
  let height = 0;
  let hasExif = false;
  let hasXmp = false;
  let hasIptc = false;
  let hasComments = false;
  let hasThumbnail = false;
  let hasColorProfile = false;
  let colorProfileName: string | undefined;
  let orientation: number | undefined;
  let gps: GpsCoordinates | null = null;
  let hasDeviceSerial = false;

  for (const seg of segments) {
    if (SOF_MARKERS.has(seg.marker) && seg.payload.length >= 5) {
      height = readUint16BE(seg.payload, 1);
      width = readUint16BE(seg.payload, 3);
      segmentInfos.push({ name: `SOF (0x${seg.marker.toString(16).toUpperCase()})`, sizeBytes: seg.rawBytes.length, category: 'image' });
      continue;
    }

    if (seg.marker === 0xe0) {
      segmentInfos.push({ name: 'APP0 (JFIF)', sizeBytes: seg.rawBytes.length, category: 'image' });
      continue;
    }

    if (seg.marker === 0xe1) {
      if (bytesMatchAscii(seg.payload, 0, 'Exif\0\0')) {
        hasExif = true;
        segmentInfos.push({ name: 'APP1 (EXIF)', sizeBytes: seg.rawBytes.length, category: 'metadata' });
        const tiff = parseTiffExif(seg.payload.subarray(6));
        tags.push(...tiff.tags);
        if (tiff.gps && !gps) gps = tiff.gps;
        if (tiff.orientation !== undefined) orientation = tiff.orientation;
        if (tiff.hasThumbnail) hasThumbnail = true;
        if (tiff.hasDeviceSerial) hasDeviceSerial = true;
      } else if (bytesMatchAscii(seg.payload, 0, XMP_STD_PREFIX)) {
        hasXmp = true;
        segmentInfos.push({ name: 'APP1 (XMP)', sizeBytes: seg.rawBytes.length, category: 'metadata' });
        const xmpXml = decodeUtf8(seg.payload.subarray(XMP_STD_PREFIX.length));
        const parsedXmp = parseXmpXml(xmpXml);
        tags.push(...parsedXmp.tags);
        if (parsedXmp.gps && !gps) gps = parsedXmp.gps;
        if (parsedXmp.hasDeviceSerial) hasDeviceSerial = true;
      } else if (bytesMatchAscii(seg.payload, 0, XMP_EXT_PREFIX)) {
        hasXmp = true;
        segmentInfos.push({ name: 'APP1 (Extended XMP)', sizeBytes: seg.rawBytes.length, category: 'metadata' });
        if (seg.payload.length >= 75) {
          const guid = readAsciiString(seg.payload, 35, 67) || 'default';
          const offset = readUint32BE(seg.payload, 71);
          const list = extXmpChunks.get(guid) ?? [];
          list.push({ offset, data: seg.payload.subarray(75) });
          extXmpChunks.set(guid, list);
        } else {
          const xmpXml = decodeUtf8(seg.payload.subarray(XMP_EXT_PREFIX.length));
          const parsedXmp = parseXmpXml(xmpXml);
          tags.push(...parsedXmp.tags);
          if (parsedXmp.gps && !gps) gps = parsedXmp.gps;
          if (parsedXmp.hasDeviceSerial) hasDeviceSerial = true;
        }
      } else {
        segmentInfos.push({ name: 'APP1 (Metadata)', sizeBytes: seg.rawBytes.length, category: 'metadata' });
      }
      continue;
    }

    if (seg.marker === 0xe2) {
      if (bytesMatchAscii(seg.payload, 0, 'ICC_PROFILE\0') && seg.payload.length >= 14) {
        hasColorProfile = true;
        const seq = seg.payload[12];
        iccChunks.push({ seq, data: seg.payload.subarray(14) });
        segmentInfos.push({ name: 'APP2 (ICC Color Profile)', sizeBytes: seg.rawBytes.length, category: 'color-profile' });
      } else {
        segmentInfos.push({ name: 'APP2 (Extended)', sizeBytes: seg.rawBytes.length, category: 'metadata' });
      }
      continue;
    }

    if (seg.marker === 0xed) {
      segmentInfos.push({ name: 'APP13 (IPTC / Photoshop)', sizeBytes: seg.rawBytes.length, category: 'metadata' });
      const iptc = parseIptcApp13(seg.payload);
      if (iptc.hasIptc || iptc.tags.length > 0) {
        hasIptc = true;
        tags.push(...iptc.tags);
      }
      continue;
    }

    if (seg.marker === 0xfe) {
      hasComments = true;
      segmentInfos.push({ name: 'COM (Comment)', sizeBytes: seg.rawBytes.length, category: 'metadata' });
      const comment = decodeUtf8(seg.payload);
      if (comment) {
        tags.push({
          id: nextOccurrenceId('JPEG:COM'),
          tagId: 'COM (0xFFFE)',
          label: 'JPEG comment',
          value: comment,
          group: 'Other',
          source: 'JPEG Segment',
          isHiddenMetadata: true,
        });
      }
      continue;
    }

    if (seg.marker >= 0xe3 && seg.marker <= 0xef) {
      const isAdobeTransform = seg.marker === 0xee && bytesMatchAscii(seg.payload, 0, 'Adobe\0');
      segmentInfos.push({
        name: isAdobeTransform
          ? 'APP14 (Adobe Color Transform)'
          : `APP${seg.marker - 0xe0}`,
        sizeBytes: seg.rawBytes.length,
        category: isAdobeTransform ? 'color-profile' : 'metadata',
      });
      continue;
    }

    if (seg.marker === 0xda) {
      segmentInfos.push({ name: 'SOS (Image Scan Data)', sizeBytes: seg.rawBytes.length, category: 'image' });
    }
  }

  if (width <= 0 || height <= 0) {
    throw new Error('Corrupted JPEG image: invalid frame dimensions.');
  }

  for (const chunks of extXmpChunks.values()) {
    chunks.sort((a, b) => a.offset - b.offset);
    const fullXml = decodeUtf8(concatUint8Arrays(chunks.map((c) => c.data)));
    const parsedExt = parseXmpXml(fullXml);
    const existingIds = new Set(tags.map((t) => t.id));
    for (const tag of parsedExt.tags) {
      if (!existingIds.has(tag.id)) {
        tags.push(tag);
        existingIds.add(tag.id);
      }
    }
    if (parsedExt.gps && !gps) gps = parsedExt.gps;
    if (parsedExt.hasDeviceSerial) hasDeviceSerial = true;
  }

  if (iccChunks.length > 0) {
    iccChunks.sort((a, b) => a.seq - b.seq);
    const fullIcc = concatUint8Arrays(iccChunks.map((c) => c.data));
    colorProfileName = parseIccProfileName(fullIcc) ?? 'Embedded ICC Profile';
    tags.push({
      id: 'ICC:ProfileName',
      tagId: 'APP2 ICC_PROFILE',
      label: 'Color profile',
      value: colorProfileName,
      group: 'Image Info',
      source: 'ICC Profile',
      isHiddenMetadata: false,
    });
  }

  const hasHiddenMetadata =
    hasExif || hasXmp || hasIptc || hasComments || tags.some((t) => t.isHiddenMetadata);

  return {
    format: 'jpeg',
    width,
    height,
    tags,
    hasHiddenMetadata,
    hasExif,
    hasXmp,
    hasIptc,
    hasComments,
    hasThumbnail,
    hasColorProfile,
    colorProfileName,
    orientation,
    gps,
    hasDeviceSerial,
    segments: segmentInfos,
  };
}

function buildJpegSegment(marker: number, payload: Uint8Array): Uint8Array {
  const len = payload.length + 2;
  const out = new Uint8Array(2 + len);
  out[0] = 0xff;
  out[1] = marker;
  out[2] = (len >>> 8) & 0xff;
  out[3] = len & 0xff;
  out.set(payload, 4);
  return out;
}

export function cleanJpegBytes(bytes: Uint8Array, options: RemovalOptions): Uint8Array {
  const segments = walkJpegSegments(bytes);
  const kept: Uint8Array[] = [];
  const encoder = new TextEncoder();

  // Pre-assemble multi-chunk Extended XMP packets by GUID for location-only cleaning
  const extXmpGroups = new Map<string, Array<{ offset: number; data: Uint8Array }>>();
  const emittedExtGuids = new Set<string>();
  if (options.mode === 'location-only') {
    for (const seg of segments) {
      if (seg.marker === 0xe1 && bytesMatchAscii(seg.payload, 0, XMP_EXT_PREFIX) && seg.payload.length >= 75) {
        const guid = readAsciiString(seg.payload, 35, 67) || 'default';
        const offset = readUint32BE(seg.payload, 71);
        const list = extXmpGroups.get(guid) ?? [];
        list.push({ offset, data: seg.payload.subarray(75) });
        extXmpGroups.set(guid, list);
      }
    }
  }

  for (const seg of segments) {
    if (options.mode === 'all') {
      if (seg.marker === 0xe1) {
        if (options.keepColorProfileAndOrientation && bytesMatchAscii(seg.payload, 0, 'Exif\0\0')) {
          const oriTiff = extractOrientationOnlyTiff(seg.payload.subarray(6));
          if (oriTiff) {
            kept.push(buildJpegSegment(0xe1, concatUint8Arrays([EXIF_PREFIX, oriTiff])));
          }
        }
        continue;
      }
      // Drop APP3..APP12, IPTC (APP13), APP15, and COM (0xFE)
      if (seg.marker === 0xed || seg.marker === 0xfe) {
        continue;
      }
      if (seg.marker >= 0xe3 && seg.marker <= 0xec) {
        continue;
      }
      if (seg.marker === 0xef) {
        continue;
      }
      if (seg.marker === 0xee) {
        // Keep Adobe color transform header only if keeping color profile
        const isAdobeColor = bytesMatchAscii(seg.payload, 0, 'Adobe\0') && seg.payload.length === 12;
        if (isAdobeColor && options.keepColorProfileAndOrientation) {
          kept.push(seg.rawBytes);
        }
        continue;
      }
      if (seg.marker === 0xe2) {
        const isIcc = bytesMatchAscii(seg.payload, 0, 'ICC_PROFILE\0');
        if (isIcc && options.keepColorProfileAndOrientation) {
          kept.push(seg.rawBytes);
        }
        continue;
      }

      kept.push(seg.rawBytes);
      continue;
    }

    // Mode: 'location-only'
    if (seg.marker === 0xe1) {
      if (bytesMatchAscii(seg.payload, 0, 'Exif\0\0')) {
        const strippedTiff = stripGpsFromTiff(seg.payload.subarray(6), {
          stripOrientation: !options.keepColorProfileAndOrientation,
        });
        if (strippedTiff && strippedTiff.length > 0) {
          const payload = concatUint8Arrays([EXIF_PREFIX, strippedTiff]);
          if (payload.length + 2 <= 0xffff) {
            kept.push(buildJpegSegment(0xe1, payload));
          }
        }
        continue;
      }
      if (bytesMatchAscii(seg.payload, 0, XMP_STD_PREFIX)) {
        const xmpXml = decodeUtf8(seg.payload.subarray(XMP_STD_PREFIX.length));
        const strippedXml = stripLocationFromXmp(xmpXml);
        const prefix = encoder.encode(XMP_STD_PREFIX);
        const body = encoder.encode(strippedXml);
        const payload = concatUint8Arrays([prefix, body]);
        if (payload.length + 2 <= 0xffff) {
          kept.push(buildJpegSegment(0xe1, payload));
        }
        continue;
      }
      if (bytesMatchAscii(seg.payload, 0, XMP_EXT_PREFIX)) {
        if (seg.payload.length >= 75) {
          const guid = readAsciiString(seg.payload, 35, 67) || 'default';
          if (emittedExtGuids.has(guid)) continue;
          emittedExtGuids.add(guid);

          const chunks = (extXmpGroups.get(guid) ?? []).slice().sort((a, b) => a.offset - b.offset);
          const fullXml = decodeUtf8(concatUint8Arrays(chunks.map((c) => c.data)));
          const strippedXml = stripLocationFromXmp(fullXml);
          const body = encoder.encode(strippedXml);
          if (body.length === 0) continue;

          const prefixAndGuid = seg.payload.slice(0, 67);
          const maxChunkBody = 0xffff - 2 - 75;
          for (let off = 0; off < body.length; off += maxChunkBody) {
            const slice = body.subarray(off, Math.min(body.length, off + maxChunkBody));
            const lenOff = new Uint8Array(8);
            writeUint32BE(lenOff, 0, body.length);
            writeUint32BE(lenOff, 4, off);
            kept.push(buildJpegSegment(0xe1, concatUint8Arrays([prefixAndGuid, lenOff, slice])));
          }
        } else {
          const xmpXml = decodeUtf8(seg.payload.subarray(XMP_EXT_PREFIX.length));
          const strippedXml = stripLocationFromXmp(xmpXml);
          const payload = concatUint8Arrays([encoder.encode(XMP_EXT_PREFIX), encoder.encode(strippedXml)]);
          if (payload.length + 2 <= 0xffff) {
            kept.push(buildJpegSegment(0xe1, payload));
          }
        }
        continue;
      }
      kept.push(seg.rawBytes);
      continue;
    }

    if (seg.marker === 0xed) {
      const strippedApp13 = stripLocationFromApp13(seg.payload);
      if (strippedApp13 && strippedApp13.length + 2 <= 0xffff) {
        kept.push(buildJpegSegment(0xed, strippedApp13));
      }
      continue;
    }

    if (seg.marker === 0xe2 && bytesMatchAscii(seg.payload, 0, 'ICC_PROFILE\0')) {
      if (options.keepColorProfileAndOrientation) {
        kept.push(seg.rawBytes);
      }
      continue;
    }

    if (seg.marker === 0xee && bytesMatchAscii(seg.payload, 0, 'Adobe\0') && seg.payload.length === 12) {
      if (options.keepColorProfileAndOrientation) {
        kept.push(seg.rawBytes);
      }
      continue;
    }

    kept.push(seg.rawBytes);
  }

  return concatUint8Arrays(kept);
}
