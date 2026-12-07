// apps/tool-photo-metadata/src/engine/preview-decoder.util.ts
import { SupportedImageFormat } from './metadata.models';
import { extractEmbeddedJpegPreviewFromRaw } from './raw-metadata.handler';

const NATIVE_BROWSER_FORMATS = new Set<SupportedImageFormat>([
  'jpeg',
  'png',
  'apng',
  'webp',
  'gif',
  'bmp',
  'svg',
  'avif',
  'ico',
]);

/**
 * Decodes uncompressed 8-bit RGB/RGBA baseline TIFF strips to a PNG blob URL for previewing.
 */
function decodeSimpleTiffToPreviewUrl(bytes: Uint8Array): string {
  if (typeof document === 'undefined' || bytes.length < 16) return '';
  const isLe = bytes[0] === 0x49 && bytes[1] === 0x49;
  const isBe = bytes[0] === 0x4d && bytes[1] === 0x4d;
  if (!isLe && !isBe) return '';

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(2, isLe) !== 0x002a) return '';
  const ifdOff = view.getUint32(4, isLe);
  if (ifdOff + 2 > bytes.length) return '';

  const readArr = (entryOff: number): number[] => {
    const type = view.getUint16(entryOff + 2, isLe);
    const count = view.getUint32(entryOff + 4, isLe);
    const unit = type === 3 ? 2 : type === 4 ? 4 : 1;
    const total = unit * count;
    const dataOff = total <= 4 ? entryOff + 8 : view.getUint32(entryOff + 8, isLe);
    if (dataOff + total > bytes.length) return [];
    const out: number[] = [];
    for (let i = 0; i < count; i++) {
      if (type === 3) out.push(view.getUint16(dataOff + i * 2, isLe));
      else if (type === 4) out.push(view.getUint32(dataOff + i * 4, isLe));
      else out.push(bytes[dataOff + i]);
    }
    return out;
  };

  let width = 0;
  let height = 0;
  let spp = 3;
  let compression = 1;
  let photometric = 2;
  let stripOffsets: number[] = [];
  let stripCounts: number[] = [];

  const count = view.getUint16(ifdOff, isLe);
  for (let i = 0; i < count; i++) {
    const eo = ifdOff + 2 + i * 12;
    if (eo + 12 > bytes.length) break;
    const tag = view.getUint16(eo, isLe);
    if (tag === 0x0100) width = readArr(eo)[0] ?? 0;
    else if (tag === 0x0101) height = readArr(eo)[0] ?? 0;
    else if (tag === 0x0103) compression = readArr(eo)[0] ?? 1;
    else if (tag === 0x0106) photometric = readArr(eo)[0] ?? 2;
    else if (tag === 0x0111) stripOffsets = readArr(eo);
    else if (tag === 0x0115) spp = readArr(eo)[0] ?? 3;
    else if (tag === 0x0117) stripCounts = readArr(eo);
  }

  if (width <= 0 || height <= 0 || width * height > 24_000_000 || compression !== 1 || stripOffsets.length === 0) {
    return '';
  }

  // Assemble uncompressed strip bytes
  let totalRaw = 0;
  for (const c of stripCounts) totalRaw += c;
  const raw = new Uint8Array(totalRaw);
  let cursor = 0;
  for (let i = 0; i < stripOffsets.length; i++) {
    const off = stripOffsets[i];
    const len = stripCounts[i] ?? 0;
    if (off + len > bytes.length) return '';
    raw.set(bytes.subarray(off, off + len), cursor);
    cursor += len;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const imgData = ctx.createImageData(width, height);
  const dst = imgData.data;
  const pxCount = width * height;

  for (let i = 0; i < pxCount; i++) {
    if (spp >= 4 && i * spp + 3 < raw.length) {
      dst[i * 4] = raw[i * spp];
      dst[i * 4 + 1] = raw[i * spp + 1];
      dst[i * 4 + 2] = raw[i * spp + 2];
      dst[i * 4 + 3] = raw[i * spp + 3];
    } else if (spp === 3 && i * 3 + 2 < raw.length) {
      dst[i * 4] = raw[i * 3];
      dst[i * 4 + 1] = raw[i * 3 + 1];
      dst[i * 4 + 2] = raw[i * 3 + 2];
      dst[i * 4 + 3] = 255;
    } else if ((spp === 1 || photometric <= 1) && i < raw.length) {
      const gray = photometric === 0 ? 255 - raw[i] : raw[i];
      dst[i * 4] = gray;
      dst[i * 4 + 1] = gray;
      dst[i * 4 + 2] = gray;
      dst[i * 4 + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Creates a safe UI preview object/data URL for all supported formats, including
 * extracted JPEG previews from RAW/HEIC/TIFF or decoded uncompressed TIFF canvases.
 */
export function buildSafePreviewUrl(
  file: File,
  bytes: Uint8Array,
  format: SupportedImageFormat
): string {
  if (typeof URL === 'undefined' || !URL.createObjectURL) {
    return '';
  }

  if (NATIVE_BROWSER_FORMATS.has(format)) {
    return URL.createObjectURL(file);
  }

  if (format === 'tiff') {
    const tiffPreview = decodeSimpleTiffToPreviewUrl(bytes);
    if (tiffPreview) return tiffPreview;
  }

  if (format === 'raw' || format === 'heic' || format === 'jxl') {
    const embeddedJpeg = extractEmbeddedJpegPreviewFromRaw(bytes);
    if (embeddedJpeg) {
      const copy = new Uint8Array(embeddedJpeg);
      return URL.createObjectURL(new Blob([copy], { type: 'image/jpeg' }));
    }
  }

  if (format === 'heic') {
    // Safari renders HEIC natively; Chromium/Firefox trigger card fallback cleanly on <img> error
    return URL.createObjectURL(file);
  }

  return '';
}
