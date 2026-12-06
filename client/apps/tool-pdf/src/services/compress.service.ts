// apps/tool-pdf/src/services/compress.service.ts
// Plain TypeScript operation service with one entry function, zero UI code.
import { compressPdf } from '../core/compress';
import { PDF_TOOL_LIMITS, PdfCompressLevel } from '../config/pdf-tools.config';

export interface CompressServiceInput {
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
}

export interface CompressServiceOptions {
  level: PdfCompressLevel;
  onProgress?: (percent: number, statusLabel?: string) => void;
}

export interface CompressServiceResult {
  outputFileName: string;
  blob: Blob;
  bytes: Uint8Array;
  level: PdfCompressLevel;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  usedOriginalFallback: boolean;
  notice?: string;
  message: string;
}

export class CompressService {
  /**
   * Single entry function for PDF Compress.
   * Compresses the PDF client-side and falls back to the original file if no reduction is achieved.
   */
  static async run(
    file: CompressServiceInput,
    options: CompressServiceOptions
  ): Promise<CompressServiceResult> {
    const res = await compressPdf({
      name: file.name,
      bytes: file.bytes,
      level: options.level,
      maxPages: PDF_TOOL_LIMITS.maxPages,
      preserveMetadata: true,
      onProgress: (pct, label) => options.onProgress?.(pct, label)
    });

    const message = res.usedOriginalFallback
      ? res.notice || 'This PDF is already compact — offering original file.'
      : `Reduced by ${res.savedPercent}% using ${options.level} compression (${res.strategyLabel}).`;

    return {
      outputFileName: res.filename,
      blob: res.blob,
      bytes: res.bytes,
      level: res.level,
      originalBytes: res.originalSizeBytes,
      compressedBytes: res.compressedSizeBytes,
      savedPercent: res.savedPercent,
      usedOriginalFallback: res.usedOriginalFallback,
      notice: res.notice,
      message
    };
  }
}
