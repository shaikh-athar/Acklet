// apps/tool-pdf/src/services/crop.service.ts
// Plain TypeScript operation service + helpers, zero UI code.
import { parsePageRanges } from '@acklet/shared';
import { PDF_TOOL_LIMITS } from '../config/pdf-tools.config';
import {
  CropScope,
  RotateScope,
  cropPdf
} from '../core/crop';
import {
  CropMarginUnit,
  CropMargins,
  hasNonZeroCropMargins
} from '../core/crop-geometry';
import { PdfPageRotationDelta } from '../core/pdf-common';
import { sanitizeOutputFilename } from './pdf-validation';

export interface CropServiceInput {
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
}

export interface CropServiceOptions {
  margins: CropMargins;
  unit: CropMarginUnit;
  cropScope: CropScope;
  cropRangeExpression?: string;
  rotationDelta: PdfPageRotationDelta;
  rotateScope: RotateScope;
  rotateRangeExpression?: string;
  perPageRotationOverrides?: Readonly<Record<number, PdfPageRotationDelta>>;
  outputFilename?: string;
  onProgress?: (percent: number, statusLabel?: string) => void;
}

export interface CropServiceResult {
  outputFileName: string;
  blob: Blob;
  bytes: Uint8Array;
  pageCount: number;
  croppedPageCount: number;
  rotatedPageCount: number;
  sizeBytes: number;
  summaryLine: string;
}

export function sanitizeCroppedFilename(rawName: string): { filename: string; error: string | null } {
  return sanitizeOutputFilename(rawName, 'pdf');
}

export function parseSelectedPageSet(rangeExpr: string, totalPages: number): number[] {
  const clean = (rangeExpr ?? '').trim();
  if (!clean || totalPages < 1) return [];
  const parsed = parsePageRanges(clean, totalPages);
  if (!parsed.valid) return [];
  return parsed.pages;
}

export function countScopedRotatePages(
  totalPages: number,
  scope: RotateScope,
  selectedPages: readonly number[],
  landscapePageNumbers: readonly number[]
): number {
  if (totalPages < 1) return 0;
  switch (scope) {
    case 'all':
      return totalPages;
    case 'selected':
      return selectedPages.length;
    case 'odd':
      return Math.ceil(totalPages / 2);
    case 'even':
      return Math.floor(totalPages / 2);
    case 'landscape':
      return landscapePageNumbers.length;
    default:
      return 0;
  }
}

export function buildCropSummaryLine(croppedCount: number, rotatedCount: number): string {
  const parts: string[] = [];
  if (croppedCount > 0) {
    parts.push(`Cropped ${croppedCount} ${croppedCount === 1 ? 'page' : 'pages'}`);
  }
  if (rotatedCount > 0) {
    parts.push(`Rotated ${rotatedCount} ${rotatedCount === 1 ? 'page' : 'pages'}`);
  }
  return parts.join(' · ');
}

export class CropService {
  /**
   * Single entry function for PDF Crop (and optional Rotate).
   */
  static async run(
    file: CropServiceInput,
    options: CropServiceOptions
  ): Promise<CropServiceResult> {
    const cropSelectedPages =
      options.cropScope === 'selected'
        ? parseSelectedPageSet(options.cropRangeExpression || '', file.pageCount)
        : [];
    const rotateSelectedPages =
      options.rotateScope === 'selected'
        ? parseSelectedPageSet(options.rotateRangeExpression || '', file.pageCount)
        : [];

    const hasOverrides = Boolean(
      options.perPageRotationOverrides &&
        Object.keys(options.perPageRotationOverrides).length > 0
    );
    if (!hasNonZeroCropMargins(options.margins) && options.rotationDelta === 0 && !hasOverrides) {
      throw new Error('Set a crop or a rotation first.');
    }

    const sanitized = sanitizeCroppedFilename(options.outputFilename || 'cropped.pdf');
    const outputFilename = sanitized.filename || 'cropped.pdf';

    const res = await cropPdf(
      { name: file.name, bytes: file.bytes },
      {
        margins: options.margins,
        unit: options.unit,
        cropScope: options.cropScope,
        cropSelectedPages,
        rotationDelta: options.rotationDelta,
        rotateScope: options.rotateScope,
        rotateSelectedPages,
        perPageRotationOverrides: options.perPageRotationOverrides,
        outputFilename,
        maxPages: PDF_TOOL_LIMITS.maxPages,
        preserveMetadata: true,
        onProgress: (pct, label) => options.onProgress?.(pct, label)
      }
    );

    return {
      outputFileName: res.filename,
      blob: res.blob,
      bytes: res.bytes,
      pageCount: res.pageCount,
      croppedPageCount: res.croppedPageCount,
      rotatedPageCount: res.rotatedPageCount,
      sizeBytes: res.sizeBytes,
      summaryLine: buildCropSummaryLine(res.croppedPageCount, res.rotatedPageCount)
    };
  }
}
