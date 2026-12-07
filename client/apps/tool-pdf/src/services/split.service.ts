// apps/tool-pdf/src/services/split.service.ts
// Plain TypeScript operation service with one entry function, zero UI code.
import { SplitOutputFile, splitPdf } from '../core/split';
import { PdfPagePlanEntry } from '../core/pdf-common';
import { PdfOutputMarksOptions } from '../core/pdf-output-marks';
import { PDF_TOOL_LIMITS, PdfSplitMode } from '../config/pdf-tools.config';

export interface SplitServiceInput {
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
  pagePlan?: readonly PdfPagePlanEntry[];
}

export interface SplitServiceOptions {
  mode: PdfSplitMode;
  rangeExpression?: string;
  everyN?: number;
  outputMarks?: Partial<PdfOutputMarksOptions>;
  removeBlankPages?: boolean;
  onProgress?: (percent: number, statusLabel?: string) => void;
}

export interface SplitServiceResult {
  outputFileName: string;
  blob: Blob;
  outputFormat: 'pdf' | 'zip';
  partCount: number;
  totalOutputPages: number;
  sizeBytes: number;
  removedBlankCount: number;
  outputs: SplitOutputFile[];
  primaryBytes: Uint8Array | null;
  message: string;
}

export class SplitService {
  /**
   * Single entry function for PDF Split.
   * Splits a validated PDF by range, interval, or per-page into a single PDF or ZIP.
   */
  static async run(
    file: SplitServiceInput,
    options: SplitServiceOptions
  ): Promise<SplitServiceResult> {
    const res = await splitPdf({
      name: file.name,
      bytes: file.bytes,
      mode: options.mode,
      pageRange: options.rangeExpression,
      everyN: options.everyN,
      pagePlan: file.pagePlan,
      outputMarks: options.outputMarks,
      removeBlankPages: options.removeBlankPages,
      maxPages: PDF_TOOL_LIMITS.maxPages,
      preserveMetadata: true,
      onProgress: (pct, label) => options.onProgress?.(pct, label)
    });

    const partCount = res.outputs.length;
    const outputFormat: 'pdf' | 'zip' = res.isZip ? 'zip' : 'pdf';
    const message =
      outputFormat === 'pdf'
        ? `Extracted ${res.totalOutputPages} page${res.totalOutputPages === 1 ? '' : 's'} into 1 PDF.`
        : `Split into ${partCount} PDF file${partCount === 1 ? '' : 's'} packaged as ZIP.`;

    return {
      outputFileName: res.downloadFilename,
      blob: res.downloadBlob,
      outputFormat,
      partCount,
      totalOutputPages: res.totalOutputPages,
      sizeBytes: res.sizeBytes,
      removedBlankCount: res.removedBlankCount,
      outputs: res.outputs,
      primaryBytes: res.outputs[0]?.bytes ?? null,
      message
    };
  }
}
