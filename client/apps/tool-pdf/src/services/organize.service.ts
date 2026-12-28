// apps/tool-pdf/src/services/organize.service.ts
// Plain TypeScript operation service with single entry function, zero UI code.
import { PDF_TOOL_LIMITS, PdfOrganizePresetAction } from '../config/pdf-tools.config';
import { organizePdf } from '../core/organize';
import {
  PdfPagePlanEntry,
  createDefaultPagePlan,
  normalizeRotationDelta
} from '../core/pdf-common';
import { sanitizeOutputFilename } from './pdf-validation';

export interface OrganizeServiceInput {
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
}

export interface OrganizeServiceOptions {
  outputFilename?: string;
  preserveMetadata?: boolean;
  onProgress?: (percent: number, statusLabel?: string) => void;
}

export interface OrganizeServiceResult {
  outputFileName: string;
  blob: Blob;
  bytes: Uint8Array;
  pageCount: number;
  originalPageCount: number;
  sizeBytes: number;
  deletedCount: number;
  rotatedCount: number;
  reordered: boolean;
  summaryLabel: string;
  message: string;
}

/**
 * Sanitizes an output PDF filename using the shared PDF validation rules.
 */
export function sanitizeOrganizedFilename(rawName: string): { filename: string; error: string | null } {
  return sanitizeOutputFilename(rawName, 'pdf');
}

/**
 * Applies a landing preset or SEO prefill action to a page plan without mutating source bytes.
 */
export function applyOrganizePresetToPlan(
  plan: readonly PdfPagePlanEntry[],
  action: PdfOrganizePresetAction | undefined
): PdfPagePlanEntry[] {
  const base = plan.length > 0 ? plan.map(entry => ({ ...entry })) : createDefaultPagePlan(0);
  if (!action || base.length === 0) return base;

  switch (action) {
    case 'reverse':
      return [...base].reverse();
    case 'rotate-all-right':
      return base.map(entry =>
        entry.deleted
          ? entry
          : { ...entry, rotation: normalizeRotationDelta(entry.rotation + 90) }
      );
    case 'move-last-first':
      if (base.length <= 1) return base;
      return [base[base.length - 1], ...base.slice(0, -1)];
    case 'delete-even':
      if (base.length <= 1) return base;
      return base.map((entry, idx) =>
        idx % 2 === 1 ? { ...entry, deleted: true } : entry
      );
    case 'reorder':
    default:
      return base;
  }
}

export class OrganizeService {
  /**
   * Single entry function for PDF Organize.
   */
  static async run(
    file: OrganizeServiceInput,
    plan: readonly PdfPagePlanEntry[],
    options: OrganizeServiceOptions = {}
  ): Promise<OrganizeServiceResult> {
    const sanitized = sanitizeOrganizedFilename(options.outputFilename || 'organized.pdf');
    const outputFilename = sanitized.filename || 'organized.pdf';

    const res = await organizePdf(
      {
        name: file.name,
        bytes: file.bytes
      },
      plan,
      {
        outputFilename,
        maxPages: PDF_TOOL_LIMITS.maxPages,
        preserveMetadata: options.preserveMetadata ?? true,
        onProgress: (pct, label) => options.onProgress?.(pct, label)
      }
    );

    const pageWord = res.pageCount === 1 ? 'page' : 'pages';
    const message = res.summaryLabel
      ? `Organized ${res.pageCount} ${pageWord} · ${res.summaryLabel}`
      : `Organized ${res.pageCount} ${pageWord}.`;

    return {
      outputFileName: res.filename,
      blob: res.blob,
      bytes: res.bytes,
      pageCount: res.pageCount,
      originalPageCount: res.originalPageCount,
      sizeBytes: res.sizeBytes,
      deletedCount: res.deletedCount,
      rotatedCount: res.rotatedCount,
      reordered: res.reordered,
      summaryLabel: res.summaryLabel,
      message
    };
  }
}
