// apps/tool-passport-photo/src/services/passport-image-loader.service.ts
import { Injectable } from '@angular/core';
import { LoadedPhoto } from '../models/passport-photo.models';

export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const MAX_WORKING_EDGE_PX = 2800;
export const MAX_WORKING_PIXELS = 8_000_000;

export const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'] as const;
export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif'
] as const;

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  detectedType?: 'jpeg' | 'png' | 'webp' | 'heic' | 'unknown';
}

/**
 * Detects image type from file header magic bytes.
 */
export function detectImageSignature(
  bytes: Uint8Array
): 'jpeg' | 'png' | 'webp' | 'heic' | 'unknown' {
  if (bytes.length < 12) return 'unknown';

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'webp';
  }

  // ISO BMFF ftyp (HEIC / HEIF)
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (
      brand.startsWith('heic') ||
      brand.startsWith('heix') ||
      brand.startsWith('hevc') ||
      brand.startsWith('mif1') ||
      brand.startsWith('msf1') ||
      brand.startsWith('heis')
    ) {
      return 'heic';
    }
  }

  return 'unknown';
}

/**
 * Parses JPEG EXIF Orientation (tag 0x0112) from the first APP1 segment.
 * Returns 1 when absent or unreadable.
 */
export function parseJpegExifOrientation(bytes: Uint8Array): number {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return 1;
  }

  let idx = 2;
  while (idx + 4 < bytes.length) {
    if (bytes[idx] !== 0xff) break;
    const marker = bytes[idx + 1];
    if (marker === 0xda) break; // SOS
    const segLen = (bytes[idx + 2] << 8) | bytes[idx + 3];
    if (segLen < 2) break;

    if (
      marker === 0xe1 &&
      idx + 10 < bytes.length &&
      bytes[idx + 4] === 0x45 &&
      bytes[idx + 5] === 0x78 &&
      bytes[idx + 6] === 0x69 &&
      bytes[idx + 7] === 0x66 &&
      bytes[idx + 8] === 0x00 &&
      bytes[idx + 9] === 0x00
    ) {
      const tiffOffset = idx + 10;
      if (tiffOffset + 8 > bytes.length) return 1;
      const isLe = bytes[tiffOffset] === 0x49 && bytes[tiffOffset + 1] === 0x49;
      const isBe = bytes[tiffOffset] === 0x4d && bytes[tiffOffset + 1] === 0x4d;
      if (!isLe && !isBe) return 1;

      const view = new DataView(
        bytes.buffer,
        bytes.byteOffset + tiffOffset,
        bytes.byteLength - tiffOffset
      );
      const ifd0Offset = view.getUint32(4, isLe);
      if (ifd0Offset + 2 > view.byteLength) return 1;

      const entries = view.getUint16(ifd0Offset, isLe);
      let cursor = ifd0Offset + 2;
      for (let i = 0; i < entries; i++) {
        if (cursor + 12 > view.byteLength) break;
        const tag = view.getUint16(cursor, isLe);
        if (tag === 0x0112) {
          const val = view.getUint16(cursor + 8, isLe);
          return val >= 1 && val <= 8 ? val : 1;
        }
        cursor += 12;
      }
      return 1;
    }

    idx += 2 + segLen;
  }

  return 1;
}

@Injectable({
  providedIn: 'root'
})
export class PassportImageLoaderService {
  /**
   * Validates basic file metadata (extension, MIME type, size) before decoding.
   */
  validateBasicFile(file: File | null | undefined): FileValidationResult {
    if (!file) {
      return { valid: false, error: 'Please select a photo to upload.' };
    }

    if (file.size === 0) {
      return { valid: false, error: 'This file is empty (0 bytes).' };
    }

    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      return {
        valid: false,
        error: `Photo is too large (${mb} MB). Maximum supported size is 50 MB.`
      };
    }

    const ext = file.name.includes('.') ? file.name.split('.').pop()!.toLowerCase() : '';
    const mime = (file.type || '').toLowerCase();
    const extAllowed = (ALLOWED_EXTENSIONS as readonly string[]).includes(ext);
    const mimeAllowed = !mime || (ALLOWED_MIME_TYPES as readonly string[]).includes(mime);

    if (!extAllowed && !mimeAllowed) {
      return {
        valid: false,
        error: `Unsupported file type${ext ? ` (.${ext})` : ''}. Please upload a JPG, PNG, WebP, or HEIC photo.`
      };
    }

    return { valid: true };
  }

  /**
   * Validates file header bytes and decodes the image into a bounded working canvas
   * with EXIF orientation preserved and object URLs cleaned up.
   */
  async loadPhoto(file: File): Promise<LoadedPhoto> {
    const basic = this.validateBasicFile(file);
    if (!basic.valid) {
      throw new Error(basic.error);
    }

    const headerSlice = file.slice(0, Math.min(file.size, 131072));
    const headerBuffer = await headerSlice.arrayBuffer();
    const headerBytes = new Uint8Array(headerBuffer);
    const signature = detectImageSignature(headerBytes);

    if (signature === 'unknown') {
      throw new Error(
        'This file does not appear to be a valid JPG, PNG, WebP, or HEIC image.'
      );
    }

    const exifOrientation = signature === 'jpeg' ? parseJpegExifOrientation(headerBytes) : 1;

    let bitmap: ImageBitmap | null = null;
    let imgElement: HTMLImageElement | null = null;
    let tempUrl: string | null = null;

    try {
      if (typeof createImageBitmap === 'function') {
        try {
          bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        } catch {
          // Fallback for browsers or formats (like HEIC on non-Safari) where options or decode fails
          bitmap = null;
        }
      }

      if (!bitmap) {
        tempUrl = URL.createObjectURL(file);
        imgElement = await this.decodeWithImageElement(tempUrl);
      }

      const rawW = bitmap ? bitmap.width : imgElement!.naturalWidth;
      const rawH = bitmap ? bitmap.height : imgElement!.naturalHeight;

      if (!rawW || !rawH || rawW <= 0 || rawH <= 0) {
        throw new Error('Could not read photo dimensions. The file may be corrupted.');
      }

      const { width: workW, height: workH, downscaled } = this.computeBoundedSize(rawW, rawH);

      const canvas = document.createElement('canvas');
      canvas.width = workW;
      canvas.height = workH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Your browser could not initialize an image canvas.');
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap ?? imgElement!, 0, 0, workW, workH);

      const previewDataUrl = canvas.toDataURL('image/jpeg', 0.9);

      return {
        fileName: file.name,
        mimeType: file.type || `image/${signature}`,
        originalBytes: file.size,
        originalWidth: rawW,
        originalHeight: rawH,
        workingWidth: workW,
        workingHeight: workH,
        wasDownscaledForMemory: downscaled,
        exifOrientation,
        canvas,
        previewDataUrl
      };
    } catch (err: any) {
      if (signature === 'heic') {
        throw new Error(
          'Your browser cannot decode HEIC photos directly. Please convert it to JPG or PNG first.'
        );
      }
      if (err instanceof Error && err.message) {
        throw err;
      }
      throw new Error('Failed to load this photo. The image file may be corrupted.');
    } finally {
      if (bitmap) {
        bitmap.close();
      }
      if (tempUrl) {
        URL.revokeObjectURL(tempUrl);
      }
    }
  }

  private computeBoundedSize(
    width: number,
    height: number
  ): { width: number; height: number; downscaled: boolean } {
    let scale = 1;
    const maxEdge = Math.max(width, height);
    if (maxEdge > MAX_WORKING_EDGE_PX) {
      scale = Math.min(scale, MAX_WORKING_EDGE_PX / maxEdge);
    }
    const pixels = width * height;
    if (pixels * scale * scale > MAX_WORKING_PIXELS) {
      scale = Math.min(scale, Math.sqrt(MAX_WORKING_PIXELS / pixels));
    }

    if (scale >= 0.999) {
      return { width, height, downscaled: false };
    }

    return {
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale)),
      downscaled: true
    };
  }

  private decodeWithImageElement(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image. The file may be corrupted.'));
      img.src = url;
    });
  }
}
