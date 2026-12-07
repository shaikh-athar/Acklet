// apps/tool-photo-metadata/src/engine/webp-metadata.handler.ts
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
  readUint32LE,
  writeUint32LE,
} from './binary-reader.util';
import {
  extractOrientationOnlyTiff,
  parseTiffExif,
  stripGpsFromTiff,
} from './tiff-exif.parser';
import { parseXmpXml, stripLocationFromXmp } from './xmp-iptc.parser';

const EXIF_PREFIX = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]);

interface WebpChunk {
  fourCC: string;
  payload: Uint8Array;
  rawWithPadding: Uint8Array;
}

export const VP8X_FLAG_ANIMATION = 0x02;
export const VP8X_FLAG_XMP = 0x04;
export const VP8X_FLAG_EXIF = 0x08;
export const VP8X_FLAG_ALPHA = 0x10;
export const VP8X_FLAG_ICCP = 0x20;

export function walkWebpChunks(bytes: Uint8Array): WebpChunk[] {
  if (
    bytes.length < 12 ||
    !bytesMatchAscii(bytes, 0, 'RIFF') ||
    !bytesMatchAscii(bytes, 8, 'WEBP')
  ) {
    throw new Error('Invalid WebP RIFF container.');
  }

  const chunks: WebpChunk[] = [];
  let offset = 12;

  while (offset + 8 <= bytes.length) {
    const fourCC = readAsciiString(bytes, offset, offset + 4);
    const size = readUint32LE(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) {
      throw new Error(`Corrupted WebP chunk "${fourCC}".`);
    }
    const pad = size % 2 === 1 ? 1 : 0;
    const nextOffset = Math.min(bytes.length, dataEnd + pad);

    chunks.push({
      fourCC,
      payload: bytes.subarray(dataStart, dataEnd),
      rawWithPadding: bytes.subarray(offset, nextOffset),
    });

    offset = nextOffset;
  }

  return chunks;
}

function buildWebpChunk(fourCC: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length % 2 === 1 ? 1 : 0;
  const out = new Uint8Array(8 + payload.length + pad);
  for (let i = 0; i < 4; i++) out[i] = fourCC.charCodeAt(i);
  writeUint32LE(out, 4, payload.length);
  out.set(payload, 8);
  return out;
}

function extractDimensionsFromVp8(payload: Uint8Array): { width: number; height: number } | null {
  // VP8 keyframe starts with 3-byte frame tag, then 0x9D 0x01 0x2A
  if (payload.length >= 10 && payload[3] === 0x9d && payload[4] === 0x01 && payload[5] === 0x2a) {
    const w = (payload[6] | (payload[7] << 8)) & 0x3fff;
    const h = (payload[8] | (payload[9] << 8)) & 0x3fff;
    return { width: w, height: h };
  }
  return null;
}

function extractDimensionsFromVp8L(payload: Uint8Array): { width: number; height: number } | null {
  // VP8L signature byte 0x2F followed by 14-bit width-1 and 14-bit height-1
  if (payload.length >= 5 && payload[0] === 0x2f) {
    const bits = payload[1] | (payload[2] << 8) | (payload[3] << 16) | (payload[4] << 24);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return { width, height };
  }
  return null;
}

export function parseWebpMetadata(bytes: Uint8Array): ParsedMetadataResult {
  const chunks = walkWebpChunks(bytes);
  const tags: MetadataTag[] = [];
  const segments: SegmentInfo[] = [];

  let width = 0;
  let height = 0;
  let hasExif = false;
  let hasXmp = false;
  let hasThumbnail = false;
  let hasColorProfile = false;
  let colorProfileName: string | undefined;
  let orientation: number | undefined;
  let gps: GpsCoordinates | null = null;
  let hasDeviceSerial = false;

  for (const chunk of chunks) {
    if (chunk.fourCC === 'VP8X' && chunk.payload.length >= 10) {
      width = 1 + (chunk.payload[4] | (chunk.payload[5] << 8) | (chunk.payload[6] << 16));
      height = 1 + (chunk.payload[7] | (chunk.payload[8] << 8) | (chunk.payload[9] << 16));
      segments.push({ name: 'VP8X (Extended Header)', sizeBytes: chunk.rawWithPadding.length, category: 'image' });
      continue;
    }

    if (chunk.fourCC === 'VP8 ' && width === 0) {
      const dims = extractDimensionsFromVp8(chunk.payload);
      if (dims) {
        width = dims.width;
        height = dims.height;
      }
      segments.push({ name: 'VP8 (Lossy Bitstream)', sizeBytes: chunk.rawWithPadding.length, category: 'image' });
      continue;
    }

    if (chunk.fourCC === 'VP8L' && width === 0) {
      const dims = extractDimensionsFromVp8L(chunk.payload);
      if (dims) {
        width = dims.width;
        height = dims.height;
      }
      segments.push({ name: 'VP8L (Lossless Bitstream)', sizeBytes: chunk.rawWithPadding.length, category: 'image' });
      continue;
    }

    if (chunk.fourCC === 'EXIF') {
      hasExif = true;
      segments.push({ name: 'EXIF', sizeBytes: chunk.rawWithPadding.length, category: 'metadata' });
      const payload = bytesMatchAscii(chunk.payload, 0, 'Exif\0\0') ? chunk.payload.subarray(6) : chunk.payload;
      const tiff = parseTiffExif(payload);
      tags.push(...tiff.tags);
      if (tiff.gps && !gps) gps = tiff.gps;
      if (tiff.orientation !== undefined) orientation = tiff.orientation;
      if (tiff.hasThumbnail) hasThumbnail = true;
      if (tiff.hasDeviceSerial) hasDeviceSerial = true;
      continue;
    }

    if (chunk.fourCC === 'XMP ') {
      hasXmp = true;
      segments.push({ name: 'XMP ', sizeBytes: chunk.rawWithPadding.length, category: 'metadata' });
      const xmpXml = decodeUtf8(chunk.payload);
      const xmp = parseXmpXml(xmpXml);
      tags.push(...xmp.tags);
      if (xmp.gps && !gps) gps = xmp.gps;
      if (xmp.hasDeviceSerial) hasDeviceSerial = true;
      continue;
    }

    if (chunk.fourCC === 'ICCP') {
      hasColorProfile = true;
      colorProfileName = parseIccProfileName(chunk.payload) ?? 'Embedded ICC Profile';
      segments.push({ name: 'ICCP (ICC Color Profile)', sizeBytes: chunk.rawWithPadding.length, category: 'color-profile' });
      tags.push({
        id: 'WEBP:ICCP',
        tagId: 'ICCP',
        label: 'Color profile',
        value: colorProfileName,
        group: 'Image Info',
        source: 'ICC Profile',
        isHiddenMetadata: false,
      });
      continue;
    }

    if (chunk.fourCC === 'VP8 ' || chunk.fourCC === 'VP8L' || chunk.fourCC === 'ALPH' || chunk.fourCC === 'ANIM' || chunk.fourCC === 'ANMF') {
      segments.push({ name: chunk.fourCC.trim(), sizeBytes: chunk.rawWithPadding.length, category: 'image' });
    }
  }

  const hasHiddenMetadata = hasExif || hasXmp || tags.some((t) => t.isHiddenMetadata);

  return {
    format: 'webp',
    width,
    height,
    tags,
    hasHiddenMetadata,
    hasExif,
    hasXmp,
    hasIptc: false,
    hasComments: false,
    hasThumbnail,
    hasColorProfile,
    colorProfileName,
    orientation,
    gps,
    hasDeviceSerial,
    segments,
  };
}

export function cleanWebpBytes(bytes: Uint8Array, options: RemovalOptions): Uint8Array {
  const chunks = walkWebpChunks(bytes);
  const encoder = new TextEncoder();

  // First determine which metadata/color chunks remain so VP8X flags are 100% consistent
  let nextHasExif = false;
  let nextHasXmp = false;
  let nextHasIccp = false;

  const builtChunks: Uint8Array[] = [];
  let vp8xChunkIndex = -1;
  let vp8xPayloadCopy: Uint8Array | null = null;

  for (const chunk of chunks) {
    if (chunk.fourCC === 'VP8X' && chunk.payload.length >= 10) {
      vp8xPayloadCopy = chunk.payload.slice();
      vp8xChunkIndex = builtChunks.length;
      builtChunks.push(new Uint8Array(0)); // placeholder
      continue;
    }

    if (chunk.fourCC === 'EXIF') {
      const hasPrefix = bytesMatchAscii(chunk.payload, 0, 'Exif\0\0');
      const rawTiff = hasPrefix ? chunk.payload.subarray(6) : chunk.payload;
      if (options.mode === 'all') {
        if (options.keepColorProfileAndOrientation) {
          const oriTiff = extractOrientationOnlyTiff(rawTiff);
          if (oriTiff) {
            const nextPayload = hasPrefix ? concatUint8Arrays([EXIF_PREFIX, oriTiff]) : oriTiff;
            builtChunks.push(buildWebpChunk('EXIF', nextPayload));
            nextHasExif = true;
          }
        }
        continue;
      }
      // location-only
      const strippedTiff = stripGpsFromTiff(rawTiff, {
        stripOrientation: !options.keepColorProfileAndOrientation,
      });
      if (strippedTiff && strippedTiff.length > 0) {
        const nextPayload = hasPrefix
          ? concatUint8Arrays([EXIF_PREFIX, strippedTiff])
          : strippedTiff;
        builtChunks.push(buildWebpChunk('EXIF', nextPayload));
        nextHasExif = true;
      }
      continue;
    }

    if (chunk.fourCC === 'XMP ') {
      if (options.mode === 'all') {
        continue;
      }
      const xmpXml = decodeUtf8(chunk.payload);
      const strippedXml = stripLocationFromXmp(xmpXml);
      if (strippedXml.trim().length > 0) {
        builtChunks.push(buildWebpChunk('XMP ', encoder.encode(strippedXml)));
        nextHasXmp = true;
      }
      continue;
    }

    if (chunk.fourCC === 'ICCP') {
      if (!options.keepColorProfileAndOrientation) {
        continue;
      }
      nextHasIccp = true;
      builtChunks.push(chunk.rawWithPadding);
      continue;
    }

    builtChunks.push(chunk.rawWithPadding);
  }

  if (vp8xChunkIndex >= 0 && vp8xPayloadCopy) {
    let flags = vp8xPayloadCopy[0];
    flags = nextHasExif ? flags | VP8X_FLAG_EXIF : flags & ~VP8X_FLAG_EXIF;
    flags = nextHasXmp ? flags | VP8X_FLAG_XMP : flags & ~VP8X_FLAG_XMP;
    flags = nextHasIccp ? flags | VP8X_FLAG_ICCP : flags & ~VP8X_FLAG_ICCP;
    if (flags === 0) {
      builtChunks.splice(vp8xChunkIndex, 1);
    } else {
      vp8xPayloadCopy[0] = flags;
      builtChunks[vp8xChunkIndex] = buildWebpChunk('VP8X', vp8xPayloadCopy);
    }
  }

  const body = concatUint8Arrays(builtChunks);
  const riffHeader = new Uint8Array(12);
  riffHeader[0] = 0x52; riffHeader[1] = 0x49; riffHeader[2] = 0x46; riffHeader[3] = 0x46; // 'RIFF'
  writeUint32LE(riffHeader, 4, 4 + body.length);
  riffHeader[8] = 0x57; riffHeader[9] = 0x45; riffHeader[10] = 0x42; riffHeader[11] = 0x50; // 'WEBP'

  return concatUint8Arrays([riffHeader, body]);
}
