// apps/tool-photo-metadata/src/engine/binary-reader.util.ts
import { SupportedImageFormat } from './metadata.models';

export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB

export const RAW_EXTENSIONS = new Set([
  'dng',
  'cr2',
  'cr3',
  'nef',
  'arw',
  'raf',
  'orf',
  'rw2',
  'pef',
  'srw',
]);

export const ACCEPTED_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'apng',
  'webp',
  'gif',
  'bmp',
  'dib',
  'svg',
  'tif',
  'tiff',
  'avif',
  'heic',
  'heif',
  'jxl',
  'ico',
  'cur',
  ...RAW_EXTENSIONS,
]);

export const ACCEPTED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/apng',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/x-ms-bmp',
  'image/svg+xml',
  'image/tiff',
  'image/avif',
  'image/heic',
  'image/heif',
  'image/jxl',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/x-adobe-dng',
  'image/x-canon-cr2',
  'image/x-canon-cr3',
  'image/x-nikon-nef',
  'image/x-sony-arw',
  'image/x-fuji-raf',
  'image/x-olympus-orf',
  'image/x-panasonic-rw2',
  'image/x-pentax-pef',
  'image/x-samsung-srw',
]);

export const FILE_PICKER_ACCEPT = [
  '.jpg', '.jpeg', '.png', '.apng', '.webp', '.gif', '.bmp', '.dib', '.svg',
  '.tif', '.tiff', '.avif', '.heic', '.heif', '.jxl', '.ico', '.cur',
  '.dng', '.cr2', '.cr3', '.nef', '.arw', '.raf', '.orf', '.rw2', '.pef', '.srw',
  'image/*',
].join(',');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

/**
 * Computes IEEE 802.3 CRC-32 for PNG chunk verification and generation.
 */
export function crc32(bytes: Uint8Array, initial = 0xffffffff): number {
  let c = initial >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Computes PNG chunk CRC-32 over chunkType (4 bytes) + chunkData.
 */
export function computePngChunkCrc(chunkType: Uint8Array, chunkData: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < chunkType.length; i++) {
    c = CRC_TABLE[(c ^ chunkType[i]) & 0xff] ^ (c >>> 8);
  }
  for (let i = 0; i < chunkData.length; i++) {
    c = CRC_TABLE[(c ^ chunkData[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function getExtensionLower(fileName?: string): string {
  if (!fileName) return '';
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
}

function pngHasAcTL(bytes: Uint8Array): boolean {
  let pos = 8;
  while (pos + 12 <= bytes.length) {
    const len = readUint32BE(bytes, pos);
    const type = readAsciiString(bytes, pos + 4, pos + 8);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    pos += 12 + len;
  }
  return false;
}

/**
 * Detects image format from binary magic bytes (with extension disambiguation for TIFF-based RAW).
 */
export function detectImageFormat(bytes: Uint8Array, fileName?: string): SupportedImageFormat | null {
  if (bytes.length < 4) return null;
  const ext = getExtensionLower(fileName);

  // JPEG: FF D8 FF
  if (bytes.length >= 12 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG / APNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return ext === 'apng' || pngHasAcTL(bytes) ? 'apng' : 'png';
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytesMatchAscii(bytes, 0, 'RIFF') &&
    bytesMatchAscii(bytes, 8, 'WEBP')
  ) {
    return 'webp';
  }

  // GIF: GIF87a / GIF89a
  if (
    bytes.length >= 14 &&
    (bytesMatchAscii(bytes, 0, 'GIF87a') || bytesMatchAscii(bytes, 0, 'GIF89a'))
  ) {
    return 'gif';
  }

  // BMP / DIB: 'BM' + valid DIB header size
  if (bytes.length >= 26 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    const dibSize = readUint32LE(bytes, 14);
    if (dibSize === 12 || dibSize === 40 || dibSize === 52 || dibSize === 56 || dibSize === 108 || dibSize === 124) {
      return 'bmp';
    }
  }

  // ICO / CUR: 00 00 01 00 or 00 00 02 00
  if (
    bytes.length >= 22 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    (bytes[2] === 0x01 || bytes[2] === 0x02) &&
    bytes[3] === 0x00
  ) {
    const count = bytes[4] | (bytes[5] << 8);
    if (count >= 1 && 6 + count * 16 <= bytes.length) {
      return 'ico';
    }
  }

  // JPEG XL bare codestream (FF 0A) or ISOBMFF JXL signature box
  if (
    (bytes[0] === 0xff && bytes[1] === 0x0a) ||
    (bytes.length >= 12 &&
      bytes[0] === 0x00 &&
      bytes[1] === 0x00 &&
      bytes[2] === 0x00 &&
      bytes[3] === 0x0c &&
      bytesMatchAscii(bytes, 4, 'JXL ') &&
      bytes[8] === 0x0d &&
      bytes[9] === 0x0a &&
      bytes[10] === 0x87 &&
      bytes[11] === 0x0a)
  ) {
    return 'jxl';
  }

  // Fujifilm RAF RAW
  if (bytes.length >= 64 && bytesMatchAscii(bytes, 0, 'FUJIFILMCCD-RAW')) {
    return 'raw';
  }

  // Panasonic RW2 (IIU\0)
  if (
    bytes.length >= 16 &&
    bytes[0] === 0x49 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x55 &&
    bytes[3] === 0x00
  ) {
    return 'raw';
  }

  // Olympus ORF (IIRO / IIRS)
  if (
    bytes.length >= 16 &&
    bytes[0] === 0x49 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x52 &&
    (bytes[3] === 0x4f || bytes[3] === 0x53)
  ) {
    return 'raw';
  }

  // ISOBMFF container: ftyp box -> AVIF, HEIC/HEIF, JXL, CR3 RAW
  if (bytes.length >= 16 && bytesMatchAscii(bytes, 4, 'ftyp')) {
    const majorBrand = readAsciiString(bytes, 8, 12);
    const compatEnd = Math.min(bytes.length, readUint32BE(bytes, 0));
    let brands = majorBrand;
    for (let pos = 16; pos + 4 <= compatEnd; pos += 4) {
      brands += ' ' + readAsciiString(bytes, pos, pos + 4);
    }
    if (majorBrand === 'crx ' || /\bcrx \b/.test(brands)) return 'raw';
    if (majorBrand === 'jxl ' || /\bjxl \b/.test(brands)) return 'jxl';
    if (majorBrand === 'avif' || majorBrand === 'avis' || /\b(?:avif|avis)\b/.test(brands)) return 'avif';
    if (/\b(?:heic|heix|hevc|hevx|mif1|msf1)\b/.test(brands)) return 'heic';
  }

  // TIFF container (standard TIFF vs TIFF-based Camera RAW)
  const isTiffLe = bytes.length >= 12 && bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00;
  const isTiffBe = bytes.length >= 12 && bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a;
  if (isTiffLe || isTiffBe) {
    const isCr2Magic = bytes.length >= 12 && bytesMatchAscii(bytes, 8, 'CR') && bytes[10] === 0x02;
    if (isCr2Magic || RAW_EXTENSIONS.has(ext)) {
      return 'raw';
    }
    return 'tiff';
  }

  // SVG XML vector image
  if (bytes.length >= 12 && (ext === 'svg' || bytes[0] === 0x3c || (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf))) {
    const headText = utf8Decoder.decode(bytes.subarray(0, Math.min(bytes.length, 4096))).replace(/^\uFEFF/, '').trimStart();
    if (/^(?:<\?xml[\s\S]*?\?>|<!DOCTYPE\s+svg|<!--[\s\S]*?-->|\s)*<svg\b/i.test(headText)) {
      return 'svg';
    }
  }

  return null;
}

/**
 * Checks whether a file extension is in the supported image extension set.
 */
export function isSupportedExtension(fileName: string): boolean {
  const ext = getExtensionLower(fileName);
  return ext.length > 0 && ACCEPTED_EXTENSIONS.has(ext);
}

/**
 * Builds clean download filename: [original name]_clean.[ext]
 */
export function buildCleanFileName(originalName: string, format: SupportedImageFormat): string {
  const sanitized = (originalName || 'photo').trim().replace(/[\\/:*?"<>|]/g, '_');
  const dot = sanitized.lastIndexOf('.');
  const defaultExt = format === 'jpeg' ? 'jpg' : format === 'tiff' ? 'tif' : format === 'raw' ? 'dng' : format;

  if (dot > 0) {
    const base = sanitized.slice(0, dot);
    const ext = sanitized.slice(dot + 1).toLowerCase();
    const safeExt = ACCEPTED_EXTENSIONS.has(ext) ? ext : defaultExt;
    return `${base}_clean.${safeExt}`;
  }

  return `${sanitized}_clean.${defaultExt}`;
}

export function getMimeType(format: SupportedImageFormat, fileName?: string): string {
  const ext = getExtensionLower(fileName);
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'apng':
      return 'image/apng';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'bmp':
      return 'image/bmp';
    case 'svg':
      return 'image/svg+xml';
    case 'tiff':
      return 'image/tiff';
    case 'avif':
      return 'image/avif';
    case 'heic':
      return ext === 'heif' ? 'image/heif' : 'image/heic';
    case 'jxl':
      return 'image/jxl';
    case 'ico':
      return ext === 'cur' ? 'image/x-icon' : 'image/x-icon';
    case 'raw':
      return ext === 'dng' ? 'image/x-adobe-dng' : 'application/octet-stream';
  }
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function readAsciiString(bytes: Uint8Array, start = 0, end = bytes.length): string {
  const clampedEnd = Math.min(bytes.length, end);
  let out = '';
  for (let i = start; i < clampedEnd; i++) {
    const code = bytes[i];
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out;
}

const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
const latin1Decoder = new TextDecoder('latin1', { fatal: false });

export function decodeUtf8(bytes: Uint8Array): string {
  return utf8Decoder.decode(bytes).replace(/\0+$/g, '').trim();
}

export function decodeLatin1(bytes: Uint8Array): string {
  return latin1Decoder.decode(bytes).replace(/\0+$/g, '').trim();
}

export function bytesMatchAscii(bytes: Uint8Array, offset: number, expected: string): boolean {
  if (offset < 0 || offset + expected.length > bytes.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected.charCodeAt(i)) return false;
  }
  return true;
}

export function concatUint8Arrays(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

export function readUint32BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
}

export function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
}

export function writeUint32BE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = (value >>> 24) & 0xff;
  bytes[offset + 1] = (value >>> 16) & 0xff;
  bytes[offset + 2] = (value >>> 8) & 0xff;
  bytes[offset + 3] = value & 0xff;
}

export function writeUint32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

export function formatDms(decimal: number, isLat: boolean): string {
  const dir = isLat ? (decimal >= 0 ? 'N' : 'S') : (decimal >= 0 ? 'E' : 'W');
  const abs = Math.abs(decimal);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  return `${deg}° ${min}' ${sec.toFixed(2)}" ${dir}`;
}

export function buildOpenStreetMapUrl(latitude: number, longitude: number): string {
  const lat = latitude.toFixed(6);
  const lon = longitude.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=15/${lat}/${lon}`;
}

/**
 * Decompresses zlib/deflate-compressed bytes (e.g. PNG zTXt / iTXt) using native DecompressionStream.
 */
export async function inflateDeflateBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') {
    return null;
  }

  for (const format of ['deflate', 'deflate-raw'] as const) {
    try {
      const ds = new DecompressionStream(format);
      const copy = new Uint8Array(compressed);
      const stream = new Blob([copy]).stream().pipeThrough(ds);
      const buffer = await new Response(stream).arrayBuffer();
      return new Uint8Array(buffer);
    } catch {
      // Try next deflate framing
    }
  }
  return null;
}

/**
 * Extracts a human-readable ICC profile description from raw ICC binary data (desc tag).
 */
export function parseIccProfileName(iccBytes: Uint8Array): string | undefined {
  if (iccBytes.length < 132) return undefined;
  try {
    const tagCount = readUint32BE(iccBytes, 128);
    if (tagCount > 256) return undefined;
    for (let i = 0; i < tagCount; i++) {
      const entryOff = 132 + i * 12;
      if (entryOff + 12 > iccBytes.length) break;
      const sig = readAsciiString(iccBytes, entryOff, entryOff + 4);
      if (sig === 'desc') {
        const tagOff = readUint32BE(iccBytes, entryOff + 4);
        const tagSize = readUint32BE(iccBytes, entryOff + 8);
        if (tagOff + 12 > iccBytes.length || tagSize < 12) continue;
        const typeSig = readAsciiString(iccBytes, tagOff, tagOff + 4);
        if (typeSig === 'desc') {
          const asciiLen = readUint32BE(iccBytes, tagOff + 8);
          const nameEnd = Math.min(iccBytes.length, tagOff + 12 + asciiLen);
          const name = decodeUtf8(iccBytes.subarray(tagOff + 12, nameEnd));
          if (name) return name;
        } else if (typeSig === 'mluc' && tagOff + 28 <= iccBytes.length) {
          const strLen = readUint32BE(iccBytes, tagOff + 20);
          const strOff = readUint32BE(iccBytes, tagOff + 24);
          const start = tagOff + strOff;
          const end = Math.min(iccBytes.length, start + strLen);
          if (start < end) {
            const chars: string[] = [];
            for (let p = start; p + 1 < end; p += 2) {
              const code = (iccBytes[p] << 8) | iccBytes[p + 1];
              if (code === 0) break;
              chars.push(String.fromCharCode(code));
            }
            const name = chars.join('').trim();
            if (name) return name;
          }
        }
      }
    }
  } catch {
    // Ignore malformed ICC
  }
  return undefined;
}
