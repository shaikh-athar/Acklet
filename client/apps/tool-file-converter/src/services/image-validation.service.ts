// client/apps/tool-file-converter/src/services/image-validation.service.ts
import { Injectable } from '@angular/core';
import { getConverterI18n, tfc, tfcNum } from './converter-i18n.util';

export const MAX_IMAGE_FILE_SIZE = 50 * 1024 * 1024; // 50 MB
export const MAX_DIMENSION = 16384; // 16K pixels max per edge
export const MAX_PIXELS = 100000000; // 100 Megapixels max (decompression bomb protection)

@Injectable({
  providedIn: 'root'
})
export class ImageValidationService {
  /**
   * Validates file size and constraints before commencing conversion.
   */
  validateFileSize(file: File): void {
    if (file.size > MAX_IMAGE_FILE_SIZE) {
      const i18n = getConverterI18n();
      const mb = tfcNum(i18n, file.size / (1024 * 1024), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      throw new Error(tfc(i18n, 'image-converter.errors.fileValidationLimit', { sizeMb: mb }));
    }
  }

  /**
   * Checks dimensions to prevent decompression bombs and out-of-memory browser crashes.
   */
  validateDimensions(width: number, height: number): void {
    const i18n = getConverterI18n();
    if (width <= 0 || height <= 0) {
      throw new Error(tfc(i18n, 'image-converter.errors.invalidDimensions', { width, height }));
    }

    if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
      throw new Error(tfc(i18n, 'image-converter.errors.dimensionsExceedMax', { width, height, max: MAX_DIMENSION }));
    }

    const totalPixels = width * height;
    if (totalPixels > MAX_PIXELS) {
      const mp = tfcNum(i18n, totalPixels / 1000000, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      throw new Error(tfc(i18n, 'image-converter.errors.pixelsExceedLimit', { mp }));
    }
  }
}

