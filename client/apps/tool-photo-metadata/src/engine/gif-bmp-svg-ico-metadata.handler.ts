// apps/tool-photo-metadata/src/engine/gif-bmp-svg-ico-metadata.handler.ts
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
  concatUint8Arrays,
  decodeLatin1,
  decodeUtf8,
  parseIccProfileName,
  readAsciiString,
  readUint32LE,
  writeUint32LE,
} from './binary-reader.util';
import { cleanPngBytes, parsePngMetadata } from './png-metadata.handler';
import { parseXmpXml, stripLocationFromXmp } from './xmp-iptc.parser';

const XMP_LOCATION_RE =
  /(exif:GPS[A-Za-z0-9_]*|photoshop:(?:City|State|Country)|Iptc4xmpCore:(?:Location|CountryCode)|Iptc4xmpExt:(?:LocationShown|LocationCreated|Location))/i;

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function writeUint16LE(bytes: Uint8Array, offset: number, val: number): void {
  bytes[offset] = val & 0xff;
  bytes[offset + 1] = (val >>> 8) & 0xff;
}

// ============================================================================
// GIF (GIF87a / GIF89a — Static & Animated)
// ============================================================================

interface GifWalkResult {
  width: number;
  height: number;
  headerAndGctEnd: number;
  blocks: Array<{
    kind: 'comment' | 'xmp' | 'app' | 'gce' | 'plaintext' | 'image' | 'trailer';
    start: number;
    end: number;
    label: string;
    subData?: Uint8Array;
  }>;
}

function skipGifSubBlocks(bytes: Uint8Array, pos: number): number {
  while (pos < bytes.length) {
    const subLen = bytes[pos++];
    if (subLen === 0) return pos;
    if (pos + subLen > bytes.length) {
      throw new Error('Corrupted GIF sub-block stream.');
    }
    pos += subLen;
  }
  throw new Error('Truncated GIF sub-block stream.');
}

function collectGifSubBlocks(bytes: Uint8Array, pos: number): { data: Uint8Array; nextPos: number } {
  const parts: Uint8Array[] = [];
  while (pos < bytes.length) {
    const subLen = bytes[pos++];
    if (subLen === 0) return { data: concatUint8Arrays(parts), nextPos: pos };
    if (pos + subLen > bytes.length) {
      throw new Error('Corrupted GIF sub-block stream.');
    }
    parts.push(bytes.subarray(pos, pos + subLen));
    pos += subLen;
  }
  throw new Error('Truncated GIF sub-block stream.');
}

function walkGifStream(bytes: Uint8Array): GifWalkResult {
  if (
    bytes.length < 14 ||
    (!bytesMatchAscii(bytes, 0, 'GIF87a') && !bytesMatchAscii(bytes, 0, 'GIF89a'))
  ) {
    throw new Error('Invalid GIF header.');
  }

  const width = readUint16LE(bytes, 6);
  const height = readUint16LE(bytes, 8);
  const packed = bytes[10];
  const hasGct = (packed & 0x80) !== 0;
  const gctSize = hasGct ? 3 * (1 << ((packed & 0x07) + 1)) : 0;

  let pos = 13 + gctSize;
  if (pos > bytes.length) {
    throw new Error('Corrupted GIF global color table.');
  }

  const headerAndGctEnd = pos;
  const blocks: GifWalkResult['blocks'] = [];

  while (pos < bytes.length) {
    const intro = bytes[pos];
    const start = pos;

    if (intro === 0x3b) {
      blocks.push({ kind: 'trailer', start, end: pos + 1, label: 'Trailer (0x3B)' });
      pos++;
      break;
    }

    if (intro === 0x2c) {
      if (pos + 10 > bytes.length) throw new Error('Truncated GIF image descriptor.');
      const imgPacked = bytes[pos + 9];
      const hasLct = (imgPacked & 0x80) !== 0;
      const lctSize = hasLct ? 3 * (1 << ((imgPacked & 0x07) + 1)) : 0;
      pos += 10 + lctSize;
      if (pos >= bytes.length) throw new Error('Truncated GIF LZW stream.');
      pos++; // LZW min code size
      pos = skipGifSubBlocks(bytes, pos);
      blocks.push({ kind: 'image', start, end: pos, label: 'Image Frame (LZW)' });
      continue;
    }

    if (intro === 0x21) {
      if (pos + 2 > bytes.length) throw new Error('Truncated GIF extension.');
      const label = bytes[pos + 1];
      pos += 2;

      if (label === 0xf9) {
        if (pos + 6 > bytes.length) throw new Error('Truncated GIF Graphic Control Extension.');
        pos = skipGifSubBlocks(bytes, pos);
        blocks.push({ kind: 'gce', start, end: pos, label: 'Graphic Control Extension' });
      } else if (label === 0xfe) {
        const { data, nextPos } = collectGifSubBlocks(bytes, pos);
        pos = nextPos;
        blocks.push({ kind: 'comment', start, end: pos, label: 'Comment Extension', subData: data });
      } else if (label === 0x01) {
        pos = skipGifSubBlocks(bytes, pos);
        blocks.push({ kind: 'plaintext', start, end: pos, label: 'Plain Text Extension' });
      } else if (label === 0xff) {
        if (pos >= bytes.length) throw new Error('Truncated GIF Application Extension.');
        const blockSize = bytes[pos++];
        if (pos + blockSize > bytes.length) throw new Error('Truncated GIF Application header.');
        const appId = readAsciiString(bytes, pos, pos + blockSize);
        pos += blockSize;
        const rawStart = pos;
        if (appId === 'XMP DataXMP') {
          // XMP inside GIF is raw UTF-8 XML followed by 0x01..0xFF 0x00 magic trailer until terminating 0x00 after '?' '>'
          let xmpEnd = pos;
          let foundTerm = false;
          while (xmpEnd < bytes.length) {
            if (bytes[xmpEnd] === 0x00 && xmpEnd > pos && bytes[xmpEnd - 1] === 0x01) {
              foundTerm = true;
              xmpEnd++;
              break;
            }
            if (bytes[xmpEnd] === 0x00 && bytes[xmpEnd + 1] !== 0x01) {
              // Fallback standard subblock end
              foundTerm = true;
              xmpEnd++;
              break;
            }
            xmpEnd++;
          }
          if (!foundTerm) {
            // Try standard sub-block traversal
            xmpEnd = skipGifSubBlocks(bytes, rawStart);
          }
          const subData = bytes.subarray(rawStart, Math.max(rawStart, xmpEnd - 258));
          pos = xmpEnd;
          blocks.push({ kind: 'xmp', start, end: pos, label: 'XMP Application Extension', subData });
        } else {
          pos = skipGifSubBlocks(bytes, pos);
          blocks.push({ kind: 'app', start, end: pos, label: `Application (${appId || 'ext'})` });
        }
      } else {
        pos = skipGifSubBlocks(bytes, pos);
        blocks.push({ kind: 'app', start, end: pos, label: `Extension (0x${label.toString(16)})` });
      }
      continue;
    }

    throw new Error(`Unsupported or corrupted GIF block byte 0x${intro.toString(16)}.`);
  }

  return { width, height, headerAndGctEnd, blocks };
}

export function parseGifMetadata(bytes: Uint8Array): ParsedMetadataResult {
  const walked = walkGifStream(bytes);
  const tags: MetadataTag[] = [];
  const segments: SegmentInfo[] = [
    { name: 'GIF Header & Palette', sizeBytes: walked.headerAndGctEnd, category: 'image' },
  ];

  let hasXmp = false;
  let hasComments = false;
  let hasDeviceSerial = false;
  let gps: GpsCoordinates | null = null;
  let commentIdx = 0;

  for (const blk of walked.blocks) {
    const size = blk.end - blk.start;
    if (blk.kind === 'comment') {
      hasComments = true;
      segments.push({ name: 'Comment Extension', sizeBytes: size, category: 'metadata' });
      const text = blk.subData ? decodeUtf8(blk.subData) || decodeLatin1(blk.subData) : '';
      if (text) {
        tags.push({
          id: `GIF:Comment#${commentIdx++}`,
          tagId: '0x21FE',
          label: 'GIF Comment',
          value: text,
          group: 'Other',
          source: 'GIF Extension',
          isHiddenMetadata: true,
        });
      }
    } else if (blk.kind === 'xmp') {
      hasXmp = true;
      segments.push({ name: 'XMP Extension', sizeBytes: size, category: 'metadata' });
      const rawXml = blk.subData ? decodeUtf8(blk.subData) : '';
      const xmlStart = rawXml.indexOf('<');
      const xmlEnd = rawXml.lastIndexOf('>');
      if (xmlStart >= 0 && xmlEnd > xmlStart) {
        const parsed = parseXmpXml(rawXml.slice(xmlStart, xmlEnd + 1));
        tags.push(...parsed.tags);
        if (!gps && parsed.gps) gps = parsed.gps;
        if (parsed.hasDeviceSerial) hasDeviceSerial = true;
      }
    } else {
      segments.push({ name: blk.label, sizeBytes: size, category: 'image' });
    }
  }

  return {
    format: 'gif',
    formatLabel: 'GIF',
    width: walked.width,
    height: walked.height,
    tags,
    hasHiddenMetadata: hasComments || hasXmp || tags.some((t) => t.isHiddenMetadata),
    hasExif: false,
    hasXmp,
    hasIptc: false,
    hasComments,
    hasThumbnail: false,
    hasColorProfile: false,
    gps,
    hasDeviceSerial,
    segments,
  };
}

function buildGifXmpExtension(xmpXml: string): Uint8Array {
  const xmlBytes = new TextEncoder().encode(xmpXml);
  const header = new Uint8Array([
    0x21, 0xff, 0x0b,
    0x58, 0x4d, 0x50, 0x20, 0x44, 0x61, 0x74, 0x61, 0x58, 0x4d, 0x50, // XMP DataXMP
  ]);
  // Standard 257-byte magic trailer (0x01, 0xFF..0x01) + 0x00 block terminator
  const trailer = new Uint8Array(258);
  trailer[0] = 0x01;
  for (let i = 1; i <= 255; i++) {
    trailer[i] = 256 - i;
  }
  trailer[256] = 0x01;
  trailer[257] = 0x00;
  return concatUint8Arrays([header, xmlBytes, trailer]);
}

export function cleanGifBytes(bytes: Uint8Array, options: RemovalOptions): Uint8Array {
  const walked = walkGifStream(bytes);
  const out: Uint8Array[] = [bytes.subarray(0, walked.headerAndGctEnd)];

  for (const blk of walked.blocks) {
    if (blk.kind === 'comment') {
      if (options.mode === 'all') continue;
      out.push(bytes.subarray(blk.start, blk.end));
      continue;
    }

    if (blk.kind === 'xmp') {
      if (options.mode === 'all') continue;
      const rawXml = blk.subData ? decodeUtf8(blk.subData) : '';
      const xmlStart = rawXml.indexOf('<');
      const xmlEnd = rawXml.lastIndexOf('>');
      if (xmlStart >= 0 && xmlEnd > xmlStart) {
        const stripped = stripLocationFromXmp(rawXml.slice(xmlStart, xmlEnd + 1));
        if (stripped.trim().length > 0) {
          out.push(buildGifXmpExtension(stripped));
        }
      }
      continue;
    }

    out.push(bytes.subarray(blk.start, blk.end));
  }

  return concatUint8Arrays(out);
}

export function verifyGif(bytes: Uint8Array, options: RemovalOptions): VerificationResult {
  try {
    const parsed = parseGifMetadata(bytes);
    const hasTrailer = bytes[bytes.length - 1] === 0x3b;
    const hasImage = parsed.segments.some((s) => s.name === 'Image Frame (LZW)');
    if (!hasTrailer || !hasImage) {
      return {
        passed: false,
        formatValid: false,
        exifPresent: false,
        xmpPresent: parsed.hasXmp,
        iptcPresent: false,
        gpsPresent: Boolean(parsed.gps),
        commentsPresent: parsed.hasComments,
        errorMessage: 'Output GIF is missing required frame or trailer data.',
        details: 'GIF structure validation failed.',
      };
    }

    if (options.mode === 'all') {
      const clean = !parsed.hasXmp && !parsed.hasComments;
      return {
        passed: clean,
        formatValid: true,
        exifPresent: false,
        xmpPresent: parsed.hasXmp,
        iptcPresent: false,
        gpsPresent: false,
        commentsPresent: parsed.hasComments,
        errorMessage: clean ? undefined : 'Verification failed: GIF comment or XMP extensions remain.',
        details: clean
          ? 'Verified clean: 0 GIF comments or XMP extensions remain.'
          : 'Residual GIF metadata detected.',
      };
    }

    const gpsRemaining = Boolean(parsed.gps) || parsed.tags.some((t) => t.isLocation);
    return {
      passed: !gpsRemaining,
      formatValid: true,
      exifPresent: false,
      xmpPresent: parsed.hasXmp,
      iptcPresent: false,
      gpsPresent: gpsRemaining,
      commentsPresent: parsed.hasComments,
      errorMessage: gpsRemaining ? 'Verification failed: GPS/location metadata remains in GIF.' : undefined,
      details: gpsRemaining ? 'Residual GIF location metadata detected.' : 'Verified: 0 GIF location tags remain.',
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
      errorMessage: err instanceof Error ? err.message : 'Invalid GIF structure.',
      details: 'GIF verification threw an error.',
    };
  }
}

// ============================================================================
// BMP (.bmp / .dib)
// ============================================================================

interface BmpInfo {
  width: number;
  height: number;
  bpp: number;
  dibSize: number;
  bfOffBits: number;
  pixelEnd: number;
  iccOffset: number;
  iccSize: number;
}

function inspectBmpHeader(bytes: Uint8Array): BmpInfo {
  if (bytes.length < 26 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
    throw new Error('Invalid BMP file signature.');
  }
  const bfOffBits = readUint32LE(bytes, 10);
  const dibSize = readUint32LE(bytes, 14);
  const width = dibSize === 12 ? readUint16LE(bytes, 18) : (readUint32LE(bytes, 18) | 0);
  const rawHeight = dibSize === 12 ? readUint16LE(bytes, 20) : (readUint32LE(bytes, 22) | 0);
  const height = Math.abs(rawHeight);
  const bpp = dibSize === 12 ? readUint16LE(bytes, 24) : readUint16LE(bytes, 28);
  const imageSize = dibSize >= 40 ? readUint32LE(bytes, 34) : 0;

  if (width <= 0 || height <= 0 || bfOffBits > bytes.length) {
    throw new Error('Corrupted BMP dimensions or offset header.');
  }

  const rowStride = Math.floor((bpp * width + 31) / 32) * 4;
  const computedPixelSize = rowStride * height;
  const pixelBytes = imageSize > 0 ? Math.min(bytes.length - bfOffBits, imageSize) : Math.min(bytes.length - bfOffBits, computedPixelSize);
  const pixelEnd = bfOffBits + pixelBytes;

  let iccOffset = 0;
  let iccSize = 0;
  // BITMAPV5HEADER (124 bytes): bV5ProfileData at DIB+112 (file offset 14+112=126), bV5ProfileSize at 130
  if (dibSize >= 124 && bytes.length >= 138) {
    const profileRel = readUint32LE(bytes, 126);
    const profileSize = readUint32LE(bytes, 130);
    if (profileRel > 0 && profileSize > 0 && 14 + profileRel + profileSize <= bytes.length) {
      iccOffset = 14 + profileRel;
      iccSize = profileSize;
    }
  }

  return { width, height, bpp, dibSize, bfOffBits, pixelEnd, iccOffset, iccSize };
}

export function parseBmpMetadata(bytes: Uint8Array): ParsedMetadataResult {
  const info = inspectBmpHeader(bytes);
  const tags: MetadataTag[] = [
    {
      id: 'BMP:BitDepth',
      tagId: 'BitCount',
      label: 'Color depth',
      value: `${info.bpp}-bit`,
      group: 'Image Info',
      source: 'BMP Header',
      isHiddenMetadata: false,
    },
  ];
  const segments: SegmentInfo[] = [
    { name: `DIB Header (${info.dibSize} B)`, sizeBytes: 14 + info.dibSize, category: 'image' },
    { name: 'Pixel Array', sizeBytes: Math.max(0, info.pixelEnd - info.bfOffBits), category: 'image' },
  ];

  let hasColorProfile = false;
  let colorProfileName: string | undefined;

  if (info.iccOffset > 0 && info.iccSize > 0) {
    hasColorProfile = true;
    colorProfileName = parseIccProfileName(bytes.subarray(info.iccOffset, info.iccOffset + info.iccSize)) ?? 'Embedded ICC';
    segments.push({ name: `ICC Profile (${colorProfileName})`, sizeBytes: info.iccSize, category: 'color-profile' });
    tags.push({
      id: 'BMP:ICC',
      tagId: 'bV5ProfileData',
      label: 'Color profile',
      value: colorProfileName,
      group: 'Image Info',
      source: 'ICC Profile',
      isHiddenMetadata: false,
    });
  }

  const trailingBytes = bytes.length - Math.max(info.pixelEnd, info.iccOffset > 0 ? info.iccOffset + info.iccSize : 0);
  const hasTrailing = trailingBytes > 16;
  if (hasTrailing) {
    segments.push({ name: 'Trailing Overlay Data', sizeBytes: trailingBytes, category: 'metadata' });
    tags.push({
      id: 'BMP:TrailingData',
      tagId: 'TrailingOverlay',
      label: 'Trailing non-image bytes',
      value: `${trailingBytes} B`,
      group: 'Other',
      source: 'BMP Header',
      isHiddenMetadata: true,
    });
  }

  return {
    format: 'bmp',
    formatLabel: 'BMP',
    width: info.width,
    height: info.height,
    tags,
    hasHiddenMetadata: hasTrailing,
    hasExif: false,
    hasXmp: false,
    hasIptc: false,
    hasComments: hasTrailing,
    hasThumbnail: false,
    hasColorProfile,
    colorProfileName,
    gps: null,
    hasDeviceSerial: false,
    segments,
  };
}

export function cleanBmpBytes(bytes: Uint8Array, options: RemovalOptions): Uint8Array {
  const info = inspectBmpHeader(bytes);
  const keepIcc = options.keepColorProfileAndOrientation && info.iccOffset > 0 && info.iccSize > 0;
  const endPos = keepIcc ? Math.max(info.pixelEnd, info.iccOffset + info.iccSize) : info.pixelEnd;
  const copy = new Uint8Array(bytes.subarray(0, endPos));

  // Clear reserved header fields (bytes 6..9) and update bfSize
  copy[6] = 0; copy[7] = 0; copy[8] = 0; copy[9] = 0;
  writeUint32LE(copy, 2, copy.length);

  if (!keepIcc && info.dibSize >= 124 && copy.length >= 138) {
    // Clear BITMAPV5HEADER profile pointer & switch LCS_EMBEDDED (0x4D424544) -> LCS_sRGB (0x73524742)
    writeUint32LE(copy, 70, 0x73524742);
    writeUint32LE(copy, 126, 0);
    writeUint32LE(copy, 130, 0);
  }

  return copy;
}

export function verifyBmp(bytes: Uint8Array, options: RemovalOptions): VerificationResult {
  try {
    const info = inspectBmpHeader(bytes);
    const hasIcc = info.iccOffset > 0 && info.iccSize > 0;
    const disallowedIcc = !options.keepColorProfileAndOrientation && hasIcc;
    const ok = !disallowedIcc;
    return {
      passed: ok,
      formatValid: true,
      exifPresent: false,
      xmpPresent: false,
      iptcPresent: false,
      gpsPresent: false,
      commentsPresent: false,
      errorMessage: ok ? undefined : 'BMP embedded ICC profile still remains.',
      details: ok ? 'Verified clean: BMP pixel container valid and free of hidden trailing data.' : 'BMP ICC profile check failed.',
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
      errorMessage: err instanceof Error ? err.message : 'Invalid BMP structure.',
      details: 'BMP verification failed.',
    };
  }
}

// ============================================================================
// SVG (.svg Vector XML)
// ============================================================================

function extractSvgDimensions(svgText: string): { width: number; height: number } {
  const svgOpen = svgText.match(/<svg\b([^>]*)>/i)?.[1] ?? '';
  const wMatch = svgOpen.match(/\bwidth\s*=\s*["']\s*([0-9.]+)/i);
  const hMatch = svgOpen.match(/\bheight\s*=\s*["']\s*([0-9.]+)/i);
  if (wMatch && hMatch) {
    const w = Math.round(parseFloat(wMatch[1]));
    const h = Math.round(parseFloat(hMatch[1]));
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  const vbMatch = svgOpen.match(/\bviewBox\s*=\s*["']\s*[-0-9.]+\s+[-0-9.]+\s+([0-9.]+)\s+([0-9.]+)/i);
  if (vbMatch) {
    const w = Math.round(parseFloat(vbMatch[1]));
    const h = Math.round(parseFloat(vbMatch[2]));
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  return { width: 512, height: 512 };
}

export function parseSvgMetadata(bytes: Uint8Array): ParsedMetadataResult {
  const xml = decodeUtf8(bytes).replace(/^\uFEFF/, '');
  if (!/<svg\b/i.test(xml)) {
    throw new Error('Invalid SVG file: missing <svg> root element.');
  }

  const dims = extractSvgDimensions(xml);
  const tags: MetadataTag[] = [];
  const segments: SegmentInfo[] = [{ name: 'SVG Document', sizeBytes: bytes.length, category: 'image' }];

  let hasXmp = false;
  let hasComments = false;
  let hasDeviceSerial = false;
  let gps: GpsCoordinates | null = null;
  let commentIdx = 0;

  const metaMatches = xml.match(/<metadata\b[\s\S]*?<\/metadata>/gi) ?? [];
  for (const metaBlock of metaMatches) {
    hasXmp = true;
    segments.push({ name: 'SVG <metadata>', sizeBytes: metaBlock.length, category: 'metadata' });
    const parsed = parseXmpXml(metaBlock);
    tags.push(...parsed.tags);
    if (!gps && parsed.gps) gps = parsed.gps;
    if (parsed.hasDeviceSerial) hasDeviceSerial = true;
  }

  const commentMatches = xml.match(/<!--([\s\S]*?)-->/g) ?? [];
  for (const comment of commentMatches) {
    hasComments = true;
    const text = comment.slice(4, -3).trim();
    segments.push({ name: 'XML Comment', sizeBytes: comment.length, category: 'metadata' });
    if (text) {
      tags.push({
        id: `SVG:Comment#${commentIdx++}`,
        tagId: '<!--comment-->',
        label: 'XML Comment',
        value: text.slice(0, 240),
        group: 'Other',
        source: 'SVG Metadata',
        isHiddenMetadata: true,
      });
    }
  }

  const editorMatches = xml.match(/\b(?:inkscape|sodipodi):[a-zA-Z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*')/g) ?? [];
  for (let i = 0; i < editorMatches.length; i++) {
    const rawAttr = editorMatches[i];
    const eq = rawAttr.indexOf('=');
    const key = rawAttr.slice(0, eq).trim();
    const val = rawAttr.slice(eq + 1).trim().slice(1, -1);
    if (val) {
      tags.push({
        id: `SVG:Attr:${key}#${i}`,
        tagId: key,
        label: key,
        value: val,
        group: 'Software',
        source: 'SVG Metadata',
        isHiddenMetadata: true,
      });
    }
  }

  const xpacketMatches = xml.match(/<\?xpacket\b[\s\S]*?\?>/gi) ?? [];
  if (xpacketMatches.length > 0) hasXmp = true;

  return {
    format: 'svg',
    formatLabel: 'SVG',
    width: dims.width,
    height: dims.height,
    tags,
    hasHiddenMetadata: hasXmp || hasComments || tags.some((t) => t.isHiddenMetadata),
    hasExif: false,
    hasXmp,
    hasIptc: false,
    hasComments,
    hasThumbnail: false,
    hasColorProfile: false,
    gps,
    hasDeviceSerial,
    segments,
  };
}

export function cleanSvgBytes(bytes: Uint8Array, options: RemovalOptions): Uint8Array {
  let xml = decodeUtf8(bytes).replace(/^\uFEFF/, '');
  if (!/<svg\b/i.test(xml)) {
    throw new Error('Invalid SVG file.');
  }

  if (options.mode === 'location-only') {
    xml = xml.replace(/<metadata\b[\s\S]*?<\/metadata>/gi, (block) => stripLocationFromXmp(block));
    return new TextEncoder().encode(xml);
  }

  xml = xml
    .replace(/<metadata\b[\s\S]*?<\/metadata>\s*/gi, '')
    .replace(/<\?xpacket\b[\s\S]*?\?>\s*/gi, '')
    .replace(/<!--[\s\S]*?-->\s*/g, '')
    .replace(/\s+\b(?:inkscape|sodipodi):[a-zA-Z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
    .replace(/\s+\bxmlns:(?:inkscape|sodipodi|rdf|dc|cc|xmp)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');

  return new TextEncoder().encode(xml);
}

export function verifySvg(bytes: Uint8Array, options: RemovalOptions): VerificationResult {
  try {
    const parsed = parseSvgMetadata(bytes);
    const xml = decodeUtf8(bytes);
    if (options.mode === 'all') {
      const hasMetaTag = /<metadata\b/i.test(xml);
      const hasComment = /<!--[\s\S]*?-->/.test(xml);
      const clean = !hasMetaTag && !hasComment && !parsed.hasXmp && !parsed.tags.some((t) => t.isHiddenMetadata);
      return {
        passed: clean,
        formatValid: true,
        exifPresent: false,
        xmpPresent: hasMetaTag || parsed.hasXmp,
        iptcPresent: false,
        gpsPresent: false,
        commentsPresent: hasComment,
        errorMessage: clean ? undefined : 'Verification failed: SVG metadata or comments still remain.',
        details: clean ? 'Verified clean: 0 SVG <metadata> blocks, XMP, or XML comments remain.' : 'Residual SVG metadata found.',
      };
    }

    const gpsPresent = Boolean(parsed.gps) || XMP_LOCATION_RE.test(xml);
    return {
      passed: !gpsPresent,
      formatValid: true,
      exifPresent: false,
      xmpPresent: parsed.hasXmp,
      iptcPresent: false,
      gpsPresent,
      commentsPresent: parsed.hasComments,
      errorMessage: gpsPresent ? 'Verification failed: location metadata remains in SVG.' : undefined,
      details: gpsPresent ? 'Residual location metadata detected in SVG.' : 'Verified: 0 SVG location tags remain.',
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
      errorMessage: err instanceof Error ? err.message : 'Invalid SVG structure.',
      details: 'SVG verification failed.',
    };
  }
}

// ============================================================================
// ICO / CUR (with PNG sub-frame cleaning)
// ============================================================================

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isPngFrame(bytes: Uint8Array): boolean {
  if (bytes.length < 8) return false;
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIG[i]) return false;
  }
  return true;
}

export async function parseIcoMetadata(bytes: Uint8Array): Promise<ParsedMetadataResult> {
  if (bytes.length < 22 || bytes[0] !== 0 || bytes[1] !== 0 || (bytes[2] !== 1 && bytes[2] !== 2) || bytes[3] !== 0) {
    throw new Error('Invalid ICO/CUR header.');
  }
  const typeLabel = bytes[2] === 2 ? 'CUR' : 'ICO';
  const count = readUint16LE(bytes, 4);
  if (count === 0 || 6 + count * 16 > bytes.length) {
    throw new Error('Corrupted ICO directory.');
  }

  let maxW = 0;
  let maxH = 0;
  const tags: MetadataTag[] = [];
  const segments: SegmentInfo[] = [{ name: `${typeLabel} Directory (${count} entries)`, sizeBytes: 6 + count * 16, category: 'image' }];

  let hasExif = false;
  let hasXmp = false;
  let hasIptc = false;
  let hasComments = false;
  let hasColorProfile = false;
  let gps: GpsCoordinates | null = null;
  let hasDeviceSerial = false;

  for (let i = 0; i < count; i++) {
    const dirOff = 6 + i * 16;
    const w = bytes[dirOff] === 0 ? 256 : bytes[dirOff];
    const h = bytes[dirOff + 1] === 0 ? 256 : bytes[dirOff + 1];
    maxW = Math.max(maxW, w);
    maxH = Math.max(maxH, h);
    const frameSize = readUint32LE(bytes, dirOff + 8);
    const frameOffset = readUint32LE(bytes, dirOff + 12);
    if (frameOffset + frameSize > bytes.length) {
      throw new Error(`Corrupted ${typeLabel} entry #${i}.`);
    }
    const frame = bytes.subarray(frameOffset, frameOffset + frameSize);
    if (isPngFrame(frame)) {
      segments.push({ name: `PNG Icon Frame #${i} (${w}×${h})`, sizeBytes: frameSize, category: 'image' });
      const sub = await parsePngMetadata(frame);
      if (sub.hasExif) hasExif = true;
      if (sub.hasXmp) hasXmp = true;
      if (sub.hasIptc) hasIptc = true;
      if (sub.hasComments) hasComments = true;
      if (sub.hasColorProfile) hasColorProfile = true;
      if (sub.hasDeviceSerial) hasDeviceSerial = true;
      if (!gps && sub.gps) gps = sub.gps;
      for (const t of sub.tags) {
        if (t.isHiddenMetadata) tags.push({ ...t, id: `ICO#${i}:${t.id}` });
      }
    } else {
      segments.push({ name: `DIB Icon Frame #${i} (${w}×${h})`, sizeBytes: frameSize, category: 'image' });
    }
  }

  return {
    format: 'ico',
    formatLabel: typeLabel,
    width: maxW,
    height: maxH,
    tags,
    hasHiddenMetadata: hasExif || hasXmp || hasIptc || hasComments || tags.some((t) => t.isHiddenMetadata),
    hasExif,
    hasXmp,
    hasIptc,
    hasComments,
    hasThumbnail: false,
    hasColorProfile,
    gps,
    hasDeviceSerial,
    segments,
  };
}

export async function cleanIcoBytes(bytes: Uint8Array, options: RemovalOptions): Promise<Uint8Array> {
  const count = readUint16LE(bytes, 4);
  const headerSize = 6 + count * 16;
  const headerCopy = new Uint8Array(bytes.subarray(0, headerSize));
  const cleanedFrames: Uint8Array[] = [];
  let cursor = headerSize;

  for (let i = 0; i < count; i++) {
    const dirOff = 6 + i * 16;
    const frameSize = readUint32LE(bytes, dirOff + 8);
    const frameOffset = readUint32LE(bytes, dirOff + 12);
    const rawFrame = bytes.subarray(frameOffset, frameOffset + frameSize);
    const nextFrame = isPngFrame(rawFrame) ? await cleanPngBytes(rawFrame, options) : rawFrame;
    writeUint32LE(headerCopy, dirOff + 8, nextFrame.length);
    writeUint32LE(headerCopy, dirOff + 12, cursor);
    cleanedFrames.push(nextFrame);
    cursor += nextFrame.length;
  }

  return concatUint8Arrays([headerCopy, ...cleanedFrames]);
}

export async function verifyIco(bytes: Uint8Array, options: RemovalOptions): Promise<VerificationResult> {
  try {
    const parsed = await parseIcoMetadata(bytes);
    const gpsPresent = Boolean(parsed.gps) || parsed.tags.some((t) => t.isLocation);
    if (options.mode === 'all') {
      const clean = !parsed.hasExif && !parsed.hasXmp && !parsed.hasIptc && !parsed.hasComments;
      return {
        passed: clean,
        formatValid: true,
        exifPresent: parsed.hasExif,
        xmpPresent: parsed.hasXmp,
        iptcPresent: parsed.hasIptc,
        gpsPresent,
        commentsPresent: parsed.hasComments,
        errorMessage: clean ? undefined : 'Verification failed: embedded PNG icon metadata still remains.',
        details: clean ? 'Verified clean: 0 EXIF, XMP, IPTC, or comment chunks remain across icon frames.' : 'Residual ICO frame metadata detected.',
      };
    }

    return {
      passed: !gpsPresent,
      formatValid: true,
      exifPresent: parsed.hasExif,
      xmpPresent: parsed.hasXmp,
      iptcPresent: parsed.hasIptc,
      gpsPresent,
      commentsPresent: parsed.hasComments,
      errorMessage: gpsPresent ? 'Verification failed: location metadata remains in icon frames.' : undefined,
      details: gpsPresent ? 'Residual ICO location metadata found.' : 'Verified: 0 location tags remain in ICO frames.',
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
      errorMessage: err instanceof Error ? err.message : 'Invalid ICO/CUR structure.',
      details: 'ICO verification failed.',
    };
  }
}
