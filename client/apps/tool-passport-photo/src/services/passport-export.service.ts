// apps/tool-passport-photo/src/services/passport-export.service.ts
import { Injectable } from '@angular/core';
import {
  CropRect,
  OutputFormat,
  RenderedOutputResult
} from '../models/passport-photo.models';
import { formatFileSize } from '../utils/dimension.util';
import { injectDpiIntoBlob } from '../utils/dpi-metadata.util';
import { SheetExportFormat } from '../config/print-sheet.config';
import { SheetLayoutResult } from '../utils/print-sheet-layout.util';
import { buildSinglePagePdfFromJpeg } from '../utils/pdf-export.util';

export const MIN_ACCEPTABLE_JPEG_QUALITY = 0.35;
export const INITIAL_JPEG_QUALITY = 0.92;
export const MAX_COMPRESSION_ITERATIONS = 8;

export type CanvasEncodeFn = (
  format: OutputFormat,
  quality: number
) => Promise<Blob>;

export interface CompressToTargetOptions {
  format: OutputFormat;
  dpi: number;
  targetMaxBytes: number;
  encodeCanvas: CanvasEncodeFn;
  injectDpi?: (blob: Blob, format: OutputFormat, dpi: number) => Promise<Blob>;
}

export interface CompressToTargetResult {
  blob: Blob;
  qualityUsed: number;
  underTarget: boolean;
  iterations: number;
  warningMessage: string | null;
}

/**
 * Pure iterative/binary compression loop targeting a byte ceiling.
 * Exported standalone so unit tests can exercise all branches deterministically.
 */
export async function compressToTargetSize(
  options: CompressToTargetOptions
): Promise<CompressToTargetResult> {
  const {
    format,
    dpi,
    targetMaxBytes,
    encodeCanvas,
    injectDpi = injectDpiIntoBlob
  } = options;

  const safeTargetBytes = Math.max(1024, Math.round(targetMaxBytes));

  if (format === 'png') {
    const rawBlob = await encodeCanvas('png', 1);
    const taggedBlob = await injectDpi(rawBlob, 'png', dpi);
    const underTarget = taggedBlob.size <= safeTargetBytes;
    const warningMessage = underTarget
      ? null
      : `PNG output is ${formatFileSize(taggedBlob.size)}, which is over your ${formatFileSize(safeTargetBytes)} limit. Switch format to JPG or raise the max file size.`;

    return {
      blob: taggedBlob,
      qualityUsed: 1,
      underTarget,
      iterations: 1,
      warningMessage
    };
  }

  // 1. Try high-quality starting point first
  let iterations = 1;
  const highRaw = await encodeCanvas('jpg', INITIAL_JPEG_QUALITY);
  const highTagged = await injectDpi(highRaw, 'jpg', dpi);

  if (highTagged.size <= safeTargetBytes) {
    return {
      blob: highTagged,
      qualityUsed: INITIAL_JPEG_QUALITY,
      underTarget: true,
      iterations,
      warningMessage: null
    };
  }

  // 2. Check minimum acceptable quality floor
  iterations++;
  const minRaw = await encodeCanvas('jpg', MIN_ACCEPTABLE_JPEG_QUALITY);
  const minTagged = await injectDpi(minRaw, 'jpg', dpi);

  if (minTagged.size > safeTargetBytes) {
    return {
      blob: minTagged,
      qualityUsed: MIN_ACCEPTABLE_JPEG_QUALITY,
      underTarget: false,
      iterations,
      warningMessage: `Could not reach under ${formatFileSize(safeTargetBytes)} at acceptable quality (smallest: ${formatFileSize(minTagged.size)}). Try a larger file size limit or smaller output dimensions.`
    };
  }

  // 3. Binary search between MIN_ACCEPTABLE_JPEG_QUALITY and INITIAL_JPEG_QUALITY
  //    to pick the highest quality that still fits within safeTargetBytes.
  let low = MIN_ACCEPTABLE_JPEG_QUALITY;
  let high = INITIAL_JPEG_QUALITY;
  let bestBlob = minTagged;
  let bestQuality = MIN_ACCEPTABLE_JPEG_QUALITY;

  for (let i = 0; i < MAX_COMPRESSION_ITERATIONS - 2; i++) {
    const mid = Number(((low + high) / 2).toFixed(3));
    if (mid <= low || mid >= high) break;

    iterations++;
    const raw = await encodeCanvas('jpg', mid);
    const tagged = await injectDpi(raw, 'jpg', dpi);

    if (tagged.size <= safeTargetBytes) {
      bestBlob = tagged;
      bestQuality = mid;
      low = mid;
    } else {
      high = mid;
    }
  }

  return {
    blob: bestBlob,
    qualityUsed: bestQuality,
    underTarget: true,
    iterations,
    warningMessage: null
  };
}

export interface PrintSheetSlotSource {
  sourceCanvas: HTMLCanvasElement;
  cropRect: CropRect;
  backgroundColorHex: string;
}

export interface PrintSheetResult {
  blob: Blob;
  objectUrl: string;
  previewUrl: string;
  sizeBytes: number;
  sheetWidth: number;
  sheetHeight: number;
  dpi: number;
  format: SheetExportFormat;
  layout: SheetLayoutResult;
  cols: number;
  rows: number;
  count: number;
}

@Injectable({
  providedIn: 'root'
})
export class PassportExportService {
  /**
   * Renders the cropped region at exact (pixelWidth, pixelHeight), embeds DPI metadata,
   * and compresses JPG outputs to stay under targetMaxBytes when possible.
   */
  async renderAndCompress(params: {
    sourceCanvas: HTMLCanvasElement;
    cropRect: CropRect;
    pixelWidth: number;
    pixelHeight: number;
    dpi: number;
    format: OutputFormat;
    targetMaxKb: number;
    backgroundColorHex: string;
  }): Promise<RenderedOutputResult> {
    const {
      sourceCanvas,
      cropRect,
      pixelWidth,
      pixelHeight,
      dpi,
      format,
      targetMaxKb,
      backgroundColorHex
    } = params;

    const outputCanvas = this.renderExactOutputCanvas(
      sourceCanvas,
      cropRect,
      pixelWidth,
      pixelHeight,
      backgroundColorHex
    );

    const encodeCanvas: CanvasEncodeFn = (fmt, quality) =>
      new Promise<Blob>((resolve, reject) => {
        const mime = fmt === 'jpg' ? 'image/jpeg' : 'image/png';
        outputCanvas.toBlob(
          blob => {
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error('Failed to encode passport photo output.'));
            }
          },
          mime,
          fmt === 'jpg' ? quality : undefined
        );
      });

    const targetMaxBytes = Math.max(10, targetMaxKb) * 1024;
    const compressed = await compressToTargetSize({
      format,
      dpi,
      targetMaxBytes,
      encodeCanvas
    });

    const objectUrl = URL.createObjectURL(compressed.blob);

    return {
      blob: compressed.blob,
      objectUrl,
      sizeBytes: compressed.blob.size,
      pixelWidth,
      pixelHeight,
      dpi,
      format,
      qualityUsed: compressed.qualityUsed,
      targetMaxBytes,
      underTarget: compressed.underTarget,
      warningMessage: compressed.warningMessage
    };
  }

  /**
   * Generates a full print sheet (JPG, PNG, or PDF) strictly matching SheetLayoutResult.
   * Cut guides are drawn exclusively in the page margin/gap layer without overlapping photo pixels.
   */
  async renderPrintSheet(params: {
    layout: SheetLayoutResult;
    slotSources: PrintSheetSlotSource[];
    format: SheetExportFormat;
    showCutGuides: boolean;
  }): Promise<PrintSheetResult> {
    const { layout, slotSources, format, showCutGuides } = params;

    const sheet = document.createElement('canvas');
    sheet.width = layout.pageWidthPx;
    sheet.height = layout.pageHeightPx;
    const ctx = sheet.getContext('2d');
    if (!ctx) {
      throw new Error('Could not create printable sheet canvas.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, layout.pageWidthPx, layout.pageHeightPx);

    if (layout.fits && slotSources.length > 0) {
      const renderedTiles = slotSources.map(src =>
        this.renderExactOutputCanvas(
          src.sourceCanvas,
          src.cropRect,
          layout.photoWidthPx,
          layout.photoHeightPx,
          src.backgroundColorHex
        )
      );

      for (const slot of layout.slots) {
        const tile = renderedTiles[slot.index % renderedTiles.length];
        ctx.drawImage(tile, slot.xPx, slot.yPx, slot.widthPx, slot.heightPx);
      }

      if (showCutGuides && layout.slots.length > 0) {
        this.drawPageLayerCutGuides(ctx, layout);
      }
    }

    const encodeBlob = (mime: 'image/jpeg' | 'image/png', quality?: number): Promise<Blob> =>
      new Promise<Blob>((resolve, reject) => {
        sheet.toBlob(
          b => (b ? resolve(b) : reject(new Error('Failed to encode printable sheet.'))),
          mime,
          quality
        );
      });

    if (format === 'pdf') {
      const rawJpg = await encodeBlob('image/jpeg', 0.94);
      const taggedJpg = await injectDpiIntoBlob(rawJpg, 'jpg', layout.dpi);
      const jpgBytes = new Uint8Array(await taggedJpg.arrayBuffer());
      const pdfBlob = buildSinglePagePdfFromJpeg(
        jpgBytes,
        layout.pageWidthPx,
        layout.pageHeightPx,
        layout.pageWidthMm,
        layout.pageHeightMm
      );
      const previewUrl = URL.createObjectURL(taggedJpg);
      const objectUrl = URL.createObjectURL(pdfBlob);

      return {
        blob: pdfBlob,
        objectUrl,
        previewUrl,
        sizeBytes: pdfBlob.size,
        sheetWidth: layout.pageWidthPx,
        sheetHeight: layout.pageHeightPx,
        dpi: layout.dpi,
        format,
        layout,
        cols: layout.cols,
        rows: layout.rows,
        count: layout.count
      };
    }

    const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
    const rawBlob = await encodeBlob(mime, format === 'jpg' ? 0.94 : undefined);
    const taggedBlob = await injectDpiIntoBlob(rawBlob, format, layout.dpi);
    const objectUrl = URL.createObjectURL(taggedBlob);

    return {
      blob: taggedBlob,
      objectUrl,
      previewUrl: objectUrl,
      sizeBytes: taggedBlob.size,
      sheetWidth: layout.pageWidthPx,
      sheetHeight: layout.pageHeightPx,
      dpi: layout.dpi,
      format,
      layout,
      cols: layout.cols,
      rows: layout.rows,
      count: layout.count
    };
  }

  /**
   * Draws thin light-gray dashed cut guides strictly in gaps and margins,
   * never overlapping any pixel inside [slot.xPx, slot.xPx + slot.widthPx).
   */
  private drawPageLayerCutGuides(ctx: CanvasRenderingContext2D, layout: SheetLayoutResult): void {
    const slots = layout.slots;
    if (slots.length === 0) return;

    const minX = Math.min(...slots.map(s => s.xPx));
    const maxX = Math.max(...slots.map(s => s.xPx + s.widthPx));
    const minY = Math.min(...slots.map(s => s.yPx));
    const maxY = Math.max(...slots.map(s => s.yPx + s.heightPx));

    const tickLen = Math.min(24, Math.max(8, Math.floor(layout.marginPx * 0.55)));
    const dash = Math.max(4, Math.round(layout.dpi / 50));

    ctx.save();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.setLineDash([dash, dash]);

    // Vertical guides down interior gaps (never overlapping photo widths)
    const firstRowSlots = slots.filter(s => s.row === 0);
    if (layout.gapPx >= 2) {
      for (let i = 0; i < firstRowSlots.length - 1; i++) {
        const s = firstRowSlots[i];
        const midX = s.xPx + s.widthPx + Math.floor(layout.gapPx / 2) + 0.5;
        ctx.beginPath();
        ctx.moveTo(midX, Math.max(0, minY - tickLen));
        ctx.lineTo(midX, Math.min(layout.pageHeightPx, maxY + tickLen));
        ctx.stroke();
      }
    }

    // Vertical margin ticks aligned outside outer grid left/right edges
    const edgeXs = Array.from(
      new Set([
        ...firstRowSlots.map(s => s.xPx - 0.5),
        ...firstRowSlots.map(s => s.xPx + s.widthPx + 0.5)
      ])
    ).filter(x => x >= 0 && x <= layout.pageWidthPx);

    for (const x of edgeXs) {
      if (minY >= 2) {
        ctx.beginPath();
        ctx.moveTo(x, Math.max(0, minY - tickLen));
        ctx.lineTo(x, minY - 1);
        ctx.stroke();
      }
      if (layout.pageHeightPx - maxY >= 2) {
        ctx.beginPath();
        ctx.moveTo(x, maxY + 1);
        ctx.lineTo(x, Math.min(layout.pageHeightPx, maxY + tickLen));
        ctx.stroke();
      }
    }

    // Horizontal guides down interior gaps (never overlapping photo heights)
    const firstColSlots = slots.filter(s => s.col === 0);
    if (layout.gapPx >= 2) {
      for (let i = 0; i < firstColSlots.length - 1; i++) {
        const s = firstColSlots[i];
        const midY = s.yPx + s.heightPx + Math.floor(layout.gapPx / 2) + 0.5;
        ctx.beginPath();
        ctx.moveTo(Math.max(0, minX - tickLen), midY);
        ctx.lineTo(Math.min(layout.pageWidthPx, maxX + tickLen), midY);
        ctx.stroke();
      }
    }

    // Horizontal margin ticks aligned outside top/bottom row edges
    const edgeYs = Array.from(
      new Set([
        ...firstColSlots.map(s => s.yPx - 0.5),
        ...firstColSlots.map(s => s.yPx + s.heightPx + 0.5)
      ])
    ).filter(y => y >= 0 && y <= layout.pageHeightPx);

    for (const y of edgeYs) {
      if (minX >= 2) {
        ctx.beginPath();
        ctx.moveTo(Math.max(0, minX - tickLen), y);
        ctx.lineTo(minX - 1, y);
        ctx.stroke();
      }
      if (layout.pageWidthPx - maxX >= 2) {
        ctx.beginPath();
        ctx.moveTo(maxX + 1, y);
        ctx.lineTo(Math.min(layout.pageWidthPx, maxX + tickLen), y);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  /**
   * Draws the cropped source rectangle onto an exact-dimension canvas,
   * using progressive two-step downscaling when shrinking by more than 2x for crisp edges.
   */
  renderExactOutputCanvas(
    sourceCanvas: HTMLCanvasElement,
    cropRect: CropRect,
    targetWidth: number,
    targetHeight: number,
    backgroundColorHex: string
  ): HTMLCanvasElement {
    const sx = Math.max(0, cropRect.x);
    const sy = Math.max(0, cropRect.y);
    const sw = Math.max(1, Math.min(sourceCanvas.width - sx, cropRect.width));
    const sh = Math.max(1, Math.min(sourceCanvas.height - sy, cropRect.height));

    const out = document.createElement('canvas');
    out.width = targetWidth;
    out.height = targetHeight;
    const outCtx = out.getContext('2d');
    if (!outCtx) {
      throw new Error('Could not create output canvas.');
    }

    // Fill background color (ensures clean white/light backdrop for any transparent edges)
    outCtx.fillStyle = backgroundColorHex || '#FFFFFF';
    outCtx.fillRect(0, 0, targetWidth, targetHeight);
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';

    // Progressive step-down when downscaling > 2x to avoid aliasing artifacts
    if (sw > targetWidth * 2 && sh > targetHeight * 2) {
      const midW = Math.round(targetWidth * 2);
      const midH = Math.round(targetHeight * 2);
      const midCanvas = document.createElement('canvas');
      midCanvas.width = midW;
      midCanvas.height = midH;
      const midCtx = midCanvas.getContext('2d');
      if (midCtx) {
        midCtx.fillStyle = backgroundColorHex || '#FFFFFF';
        midCtx.fillRect(0, 0, midW, midH);
        midCtx.imageSmoothingEnabled = true;
        midCtx.imageSmoothingQuality = 'high';
        midCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, midW, midH);
        outCtx.drawImage(midCanvas, 0, 0, midW, midH, 0, 0, targetWidth, targetHeight);
        return out;
      }
    }

    outCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
    return out;
  }
}
