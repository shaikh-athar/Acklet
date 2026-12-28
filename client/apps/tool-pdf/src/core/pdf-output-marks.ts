// apps/tool-pdf/src/core/pdf-output-marks.ts
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

export type PdfPageNumberPosition = 'bottom-center' | 'bottom-right';
export type PdfPageNumberFormat = 'number' | 'page-of-total';
export type PdfWatermarkRotation = 0 | 45;

export interface PdfOutputMarksOptions {
  pageNumbersEnabled: boolean;
  pageNumberPosition: PdfPageNumberPosition;
  pageNumberFormat: PdfPageNumberFormat;
  headerText: string;
  watermarkText: string;
  watermarkOpacityPercent: number;
  watermarkRotation: PdfWatermarkRotation;
}

export interface PdfOutputMarksValidation {
  headerError: string | null;
  watermarkError: string | null;
  effectiveOptions: PdfOutputMarksOptions;
}

export const NON_LATIN_MARK_ERROR = 'Use Latin characters for this option.';
export const HEADER_MAX_LENGTH = 80;
export const WATERMARK_MAX_LENGTH = 40;
export const WATERMARK_MIN_OPACITY = 5;
export const WATERMARK_MAX_OPACITY = 50;

const WIN_ANSI_EXTRAS = new Set<number>([
  0x2013, // en-dash
  0x2014, // em-dash
  0x2018, // left single quote
  0x2019, // right single quote
  0x201c, // left double quote
  0x201d, // right double quote
  0x2022, // bullet
  0x2026, // ellipsis
  0x20ac, // euro sign
  0x2122  // trademark
]);

export function createDefaultOutputMarksOptions(): PdfOutputMarksOptions {
  return {
    pageNumbersEnabled: false,
    pageNumberPosition: 'bottom-center',
    pageNumberFormat: 'number',
    headerText: '',
    watermarkText: '',
    watermarkOpacityPercent: 20,
    watermarkRotation: 45
  };
}

/**
 * Checks whether every character can be encoded by PDF StandardFonts.Helvetica (WinAnsi / Latin-1).
 * Rejects non-Latin scripts (Gujarati, Devanagari/Hindi, etc.) and emoji without silently dropping characters.
 */
export function isLatinWinAnsiText(value: string): boolean {
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (code === undefined) continue;
    const isAsciiPrintable = code >= 0x0020 && code <= 0x007e;
    const isLatin1Supplement = code >= 0x00a0 && code <= 0x00ff;
    if (!isAsciiPrintable && !isLatin1Supplement && !WIN_ANSI_EXTRAS.has(code)) {
      return false;
    }
  }
  return true;
}

/**
 * Validates header & watermark options independently so invalid non-Latin text blocks only
 * the affected option and keeps Merge/Split action buttons enabled.
 */
export function validateOutputMarks(
  options: PdfOutputMarksOptions
): PdfOutputMarksValidation {
  const headerRaw = options.headerText ?? '';
  const watermarkRaw = options.watermarkText ?? '';

  let headerError: string | null = null;
  if (headerRaw.length > HEADER_MAX_LENGTH) {
    headerError = `Header must be ${HEADER_MAX_LENGTH} characters or less.`;
  } else if (headerRaw && !isLatinWinAnsiText(headerRaw)) {
    headerError = NON_LATIN_MARK_ERROR;
  }

  let watermarkError: string | null = null;
  if (watermarkRaw.length > WATERMARK_MAX_LENGTH) {
    watermarkError = `Watermark must be ${WATERMARK_MAX_LENGTH} characters or less.`;
  } else if (watermarkRaw && !isLatinWinAnsiText(watermarkRaw)) {
    watermarkError = NON_LATIN_MARK_ERROR;
  }

  const clampedOpacity = Math.max(
    WATERMARK_MIN_OPACITY,
    Math.min(WATERMARK_MAX_OPACITY, Math.round(options.watermarkOpacityPercent || 20))
  );

  return {
    headerError,
    watermarkError,
    effectiveOptions: {
      pageNumbersEnabled: Boolean(options.pageNumbersEnabled),
      pageNumberPosition: options.pageNumberPosition === 'bottom-right' ? 'bottom-right' : 'bottom-center',
      pageNumberFormat: options.pageNumberFormat === 'page-of-total' ? 'page-of-total' : 'number',
      headerText: headerError ? '' : headerRaw.trim(),
      watermarkText: watermarkError ? '' : watermarkRaw.trim(),
      watermarkOpacityPercent: clampedOpacity,
      watermarkRotation: options.watermarkRotation === 0 ? 0 : 45
    }
  };
}

export function hasActiveOutputMarks(options: PdfOutputMarksOptions): boolean {
  const { effectiveOptions } = validateOutputMarks(options);
  return (
    effectiveOptions.pageNumbersEnabled ||
    Boolean(effectiveOptions.headerText) ||
    Boolean(effectiveOptions.watermarkText)
  );
}

/**
 * Draws page numbers, header text, and/or watermark directly onto the output PDF copy
 * using StandardFonts.Helvetica without modifying source files.
 */
export async function applyOutputMarksToPdf(
  doc: PDFDocument,
  rawOptions?: Partial<PdfOutputMarksOptions>
): Promise<void> {
  if (!rawOptions) return;

  const mergedOpts: PdfOutputMarksOptions = {
    ...createDefaultOutputMarksOptions(),
    ...rawOptions
  };
  const { effectiveOptions } = validateOutputMarks(mergedOpts);

  const hasPageNumbers = effectiveOptions.pageNumbersEnabled;
  const headerText = effectiveOptions.headerText;
  const watermarkText = effectiveOptions.watermarkText;
  if (!hasPageNumbers && !headerText && !watermarkText) return;

  const pages = doc.getPages();
  const totalPages = pages.length;
  if (totalPages === 0) return;

  const font = await doc.embedFont(StandardFonts.Helvetica);
  const fixedFontSize = 10;
  const marginX = 28;
  const topMarginY = 20;
  const bottomMarginY = 18;
  const markColor = rgb(0.22, 0.25, 0.30);
  const watermarkColor = rgb(0.42, 0.45, 0.50);

  for (let i = 0; i < totalPages; i++) {
    const page = pages[i];
    const { width, height } = page.getSize();

    // 1. Watermark first so body & header remain clearly readable above it
    if (watermarkText) {
      const minDim = Math.max(120, Math.min(width, height));
      let wmSize = Math.max(22, Math.min(52, Math.round(minDim * 0.085)));
      const maxSpan = width * 0.78;
      let wmWidth = font.widthOfTextAtSize(watermarkText, wmSize);
      if (wmWidth > maxSpan && wmWidth > 0) {
        wmSize = Math.max(14, Math.floor(wmSize * (maxSpan / wmWidth)));
        wmWidth = font.widthOfTextAtSize(watermarkText, wmSize);
      }

      const angleDeg = effectiveOptions.watermarkRotation;
      const rad = (angleDeg * Math.PI) / 180;
      const textHeight = wmSize * 0.72;
      const cx = width / 2;
      const cy = height / 2;
      // Rotate baseline vector so visual center stays aligned at (cx, cy)
      const x = cx - (wmWidth / 2) * Math.cos(rad) + (textHeight / 2) * Math.sin(rad);
      const y = cy - (wmWidth / 2) * Math.sin(rad) - (textHeight / 2) * Math.cos(rad);

      page.drawText(watermarkText, {
        x,
        y,
        size: wmSize,
        font,
        color: watermarkColor,
        opacity: effectiveOptions.watermarkOpacityPercent / 100,
        rotate: degrees(angleDeg)
      });
    }

    // 2. Top-center Header text
    if (headerText) {
      const headerWidth = font.widthOfTextAtSize(headerText, fixedFontSize);
      const x = Math.max(marginX, (width - headerWidth) / 2);
      const y = Math.max(bottomMarginY + 12, height - topMarginY);
      page.drawText(headerText, {
        x,
        y,
        size: fixedFontSize,
        font,
        color: markColor
      });
    }

    // 3. Fixed-size Page Numbers (bottom center or bottom right)
    if (hasPageNumbers) {
      const label =
        effectiveOptions.pageNumberFormat === 'page-of-total'
          ? `Page ${i + 1} of ${totalPages}`
          : `${i + 1}`;
      const numWidth = font.widthOfTextAtSize(label, fixedFontSize);
      const x =
        effectiveOptions.pageNumberPosition === 'bottom-right'
          ? Math.max(marginX, width - marginX - numWidth)
          : Math.max(marginX, (width - numWidth) / 2);
      page.drawText(label, {
        x,
        y: bottomMarginY,
        size: fixedFontSize,
        font,
        color: markColor
      });
    }
  }
}
