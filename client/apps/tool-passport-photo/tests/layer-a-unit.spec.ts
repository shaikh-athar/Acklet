// apps/tool-passport-photo/tests/layer-a-unit.spec.ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  convertUnitToPixels,
  clampDpi,
  clampPixelEdge,
  resolveTargetPixelSpec,
  formatPhysicalDimensions,
  formatFileSize,
  MIN_DPI,
  MAX_DPI,
  MIN_PIXEL_EDGE,
  MAX_PIXEL_EDGE
} from '../src/utils/dimension.util';
import { PASSPORT_PRESETS } from '../src/config/passport-presets.config';
import {
  CustomDimensionSpec,
  DimensionUnit,
  PresetId
} from '../src/models/passport-photo.models';
import {
  CropHandle,
  MIN_CROP_EDGE_PX,
  MAX_ZOOM_FACTOR,
  applyZoomToCropRect,
  clampCropRect,
  computeZoomFromCrop,
  createDefaultCropRect,
  getMaxInscribedCropSize,
  getRotatedDimensions,
  resizeCropFromHandle
} from '../src/utils/crop-math.util';
import {
  compressToTargetSize,
  INITIAL_JPEG_QUALITY,
  MAX_COMPRESSION_ITERATIONS,
  MIN_ACCEPTABLE_JPEG_QUALITY
} from '../src/services/passport-export.service';
import { computeSheetLayout } from '../src/utils/print-sheet-layout.util';
import { buildSinglePagePdfFromJpeg } from '../src/utils/pdf-export.util';
import { PAPER_SIZE_OPTIONS } from '../src/config/print-sheet.config';
import {
  MAX_UPLOAD_SIZE_BYTES,
  MAX_WORKING_EDGE_PX,
  MAX_WORKING_PIXELS,
  PassportImageLoaderService,
  detectImageSignature,
  parseJpegExifOrientation
} from '../src/services/passport-image-loader.service';
import { injectDpiIntoJpegBytes, injectDpiIntoPngBytes } from '../src/utils/dpi-metadata.util';

/**
 * Independent mathematical oracle for physical-to-pixel conversion.
 * Never reuses app logic.
 */
function oraclePixels(value: number, unit: DimensionUnit, dpi: number): number {
  if (unit === 'px') return Math.round(value);
  if (unit === 'in') return Math.round(value * dpi);
  if (unit === 'cm') return Math.round(((value * 10) / 25.4) * dpi);
  return Math.round((value / 25.4) * dpi);
}

/**
 * Independent oracle fixture table for all 20 built-in passport/visa presets at 300 DPI.
 * Expected pixel dimensions are hardcoded from independent official dimension math:
 * round(mm / 25.4 * 300) or round(in * 300).
 */
interface PresetOracleRow {
  id: Exclude<PresetId, 'custom'>;
  width: number;
  height: number;
  unit: DimensionUnit;
  expectedPxW300: number;
  expectedPxH300: number;
  expectedMaxKb: number;
  expectedBgHex: string;
}

const PRESET_ORACLE_TABLE_300DPI: PresetOracleRow[] = [
  { id: 'india-passport', width: 35, height: 35, unit: 'mm', expectedPxW300: 413, expectedPxH300: 413, expectedMaxKb: 200, expectedBgHex: '#FFFFFF' },
  { id: 'india-oci-visa', width: 2, height: 2, unit: 'in', expectedPxW300: 600, expectedPxH300: 600, expectedMaxKb: 300, expectedBgHex: '#FFFFFF' },
  { id: 'india-pan-form', width: 25, height: 35, unit: 'mm', expectedPxW300: 295, expectedPxH300: 413, expectedMaxKb: 50, expectedBgHex: '#FFFFFF' },
  { id: 'india-upsc-ssc', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 50, expectedBgHex: '#FFFFFF' },
  { id: 'india-stamp', width: 20, height: 25, unit: 'mm', expectedPxW300: 236, expectedPxH300: 295, expectedMaxKb: 100, expectedBgHex: '#FFFFFF' },
  { id: 'india-signature', width: 50, height: 20, unit: 'mm', expectedPxW300: 591, expectedPxH300: 236, expectedMaxKb: 30, expectedBgHex: '#FFFFFF' },
  { id: 'us-passport', width: 2, height: 2, unit: 'in', expectedPxW300: 600, expectedPxH300: 600, expectedMaxKb: 240, expectedBgHex: '#FFFFFF' },
  { id: 'us-dv-lottery', width: 600, height: 600, unit: 'px', expectedPxW300: 600, expectedPxH300: 600, expectedMaxKb: 240, expectedBgHex: '#FFFFFF' },
  { id: 'uk-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#F3F4F6' },
  { id: 'schengen-visa', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#F3F4F6' },
  { id: 'canada-passport', width: 50, height: 70, unit: 'mm', expectedPxW300: 591, expectedPxH300: 827, expectedMaxKb: 500, expectedBgHex: '#FFFFFF' },
  { id: 'australia-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#F3F4F6' },
  { id: 'uae-visa', width: 43, height: 55, unit: 'mm', expectedPxW300: 508, expectedPxH300: 650, expectedMaxKb: 300, expectedBgHex: '#FFFFFF' },
  { id: 'singapore-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 300, expectedBgHex: '#FFFFFF' },
  { id: 'malaysia-passport', width: 35, height: 50, unit: 'mm', expectedPxW300: 413, expectedPxH300: 591, expectedMaxKb: 500, expectedBgHex: '#FFFFFF' },
  { id: 'indonesia-passport', width: 30, height: 40, unit: 'mm', expectedPxW300: 354, expectedPxH300: 472, expectedMaxKb: 500, expectedBgHex: '#FFFFFF' },
  { id: 'vietnam-visa', width: 40, height: 60, unit: 'mm', expectedPxW300: 472, expectedPxH300: 709, expectedMaxKb: 500, expectedBgHex: '#FFFFFF' },
  { id: 'philippines-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 300, expectedBgHex: '#FFFFFF' },
  { id: 'hong-kong-passport', width: 40, height: 50, unit: 'mm', expectedPxW300: 472, expectedPxH300: 591, expectedMaxKb: 500, expectedBgHex: '#FFFFFF' },
  { id: 'china-visa', width: 33, height: 48, unit: 'mm', expectedPxW300: 390, expectedPxH300: 567, expectedMaxKb: 240, expectedBgHex: '#FFFFFF' },
  { id: 'japan-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#F3F4F6' },
  { id: 'germany-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#F3F4F6' },
  { id: 'france-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#F3F4F6' },
  { id: 'ireland-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#F3F4F6' },
  { id: 'south-korea-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#FFFFFF' },
  { id: 'saudi-visa', width: 2, height: 2, unit: 'in', expectedPxW300: 600, expectedPxH300: 600, expectedMaxKb: 300, expectedBgHex: '#FFFFFF' },
  { id: 'turkey-biometric', width: 50, height: 60, unit: 'mm', expectedPxW300: 591, expectedPxH300: 709, expectedMaxKb: 500, expectedBgHex: '#FFFFFF' },
  { id: 'pakistan-cnic-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 200, expectedBgHex: '#FFFFFF' },
  { id: 'bangladesh-passport', width: 40, height: 50, unit: 'mm', expectedPxW300: 472, expectedPxH300: 591, expectedMaxKb: 300, expectedBgHex: '#FFFFFF' },
  { id: 'new-zealand-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 500, expectedBgHex: '#F3F4F6' },
  { id: 'brazil-visa', width: 50, height: 70, unit: 'mm', expectedPxW300: 591, expectedPxH300: 827, expectedMaxKb: 500, expectedBgHex: '#FFFFFF' },
  { id: 'nigeria-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 300, expectedBgHex: '#FFFFFF' },
  { id: 'south-africa-passport', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 300, expectedBgHex: '#FFFFFF' },
  { id: 'standard-id', width: 35, height: 45, unit: 'mm', expectedPxW300: 413, expectedPxH300: 531, expectedMaxKb: 300, expectedBgHex: '#F3F4F6' }
];

const DEFAULT_CUSTOM_SPEC: CustomDimensionSpec = {
  width: 35,
  height: 45,
  unit: 'mm',
  dpi: 300,
  maxSizeKb: 300
};

describe('Layer A: Dimension Conversion & Oracle Math', () => {
  const dpis = [72, 150, 300, 600] as const;

  it('converts mm, cm, in, and px accurately across 72, 150, 300, and 600 DPI', () => {
    const mmCases = [25, 33, 35, 43, 45, 48, 50, 55, 70];
    const cmCases = [2.5, 3.5, 4.5, 5.0, 7.0];
    const inCases = [1, 1.5, 2, 2.5];
    const pxCases = [100, 413, 600, 1200];

    for (const dpi of dpis) {
      for (const mm of mmCases) {
        expect(convertUnitToPixels(mm, 'mm', dpi)).toBe(oraclePixels(mm, 'mm', dpi));
      }
      for (const cm of cmCases) {
        expect(convertUnitToPixels(cm, 'cm', dpi)).toBe(oraclePixels(cm, 'cm', dpi));
      }
      for (const inches of inCases) {
        expect(convertUnitToPixels(inches, 'in', dpi)).toBe(oraclePixels(inches, 'in', dpi));
      }
      for (const px of pxCases) {
        expect(convertUnitToPixels(px, 'px', dpi)).toBe(oraclePixels(px, 'px', dpi));
      }
    }
  });

  it('handles rounding boundary edges accurately (round-half-up via Math.round)', () => {
    // 35 mm @ 300 DPI = 413.3858... -> 413
    expect(convertUnitToPixels(35, 'mm', 300)).toBe(413);
    // 50 mm @ 300 DPI = 590.5511... -> 591 (rounds up)
    expect(convertUnitToPixels(50, 'mm', 300)).toBe(591);
    // 45 mm @ 300 DPI = 531.4960... -> 531 (rounds down)
    expect(convertUnitToPixels(45, 'mm', 300)).toBe(531);
    // 70 mm @ 300 DPI = 826.7716... -> 827 (rounds up)
    expect(convertUnitToPixels(70, 'mm', 300)).toBe(827);
    // 35 mm @ 72 DPI = 99.2125... -> 99
    expect(convertUnitToPixels(35, 'mm', 72)).toBe(99);
    // 35 mm @ 150 DPI = 206.6929... -> 207
    expect(convertUnitToPixels(35, 'mm', 150)).toBe(207);
    // 35 mm @ 600 DPI = 826.7716... -> 827
    expect(convertUnitToPixels(35, 'mm', 600)).toBe(827);
    // 25.4 mm = exact 1 inch -> exact DPI in pixels
    for (const dpi of dpis) {
      expect(convertUnitToPixels(25.4, 'mm', dpi)).toBe(dpi);
      expect(convertUnitToPixels(2.54, 'cm', dpi)).toBe(dpi);
    }
    // Exact 0.5 boundary: 12.7 mm = 0.5 in @ 75 DPI = 37.5 -> 38
    expect(convertUnitToPixels(12.7, 'mm', 75)).toBe(38);
    // Very small positive measurement floors to 1 px (never 0)
    expect(convertUnitToPixels(0.01, 'mm', 72)).toBe(1);
    // Non-positive or non-finite returns 0
    expect(convertUnitToPixels(0, 'mm', 300)).toBe(0);
    expect(convertUnitToPixels(-10, 'mm', 300)).toBe(0);
    expect(convertUnitToPixels(Number.NaN, 'mm', 300)).toBe(0);
    expect(convertUnitToPixels(Number.POSITIVE_INFINITY, 'in', 300)).toBe(0);
  });

  it('clamps DPI and pixel edges to configured bounds', () => {
    expect(clampDpi(10)).toBe(MIN_DPI);
    expect(clampDpi(5000)).toBe(MAX_DPI);
    expect(clampDpi(Number.NaN)).toBe(300);
    expect(clampDpi(0)).toBe(300);

    expect(clampPixelEdge(10)).toBe(MIN_PIXEL_EDGE);
    expect(clampPixelEdge(9999)).toBe(MAX_PIXEL_EDGE);
    expect(clampPixelEdge(0)).toBe(MIN_PIXEL_EDGE);
  });

  it('formats physical dimensions and file sizes consistently', () => {
    expect(formatPhysicalDimensions(35, 45, 'mm')).toBe('35 × 45 mm');
    expect(formatPhysicalDimensions(2, 2, 'in')).toBe('2 × 2 in (51 × 51 mm)');
    expect(formatFileSize(0)).toBe('0 KB');
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(50 * 1024)).toBe('50.0 KB');
    expect(formatFileSize(200 * 1024)).toBe('200 KB');
  });
});

describe('Layer A: Preset Table Verification Against Independent Oracle', () => {
  it('contains all 34 built-in presets plus custom (35 total) with unique IDs', () => {
    const builtInPresets = PASSPORT_PRESETS.filter(p => p.id !== 'custom');
    expect(builtInPresets).toHaveLength(34);
    expect(PASSPORT_PRESETS).toHaveLength(35);

    const uniqueIds = new Set(PASSPORT_PRESETS.map(p => p.id));
    expect(uniqueIds.size).toBe(35);
  });

  it('computes accurate print sheet layouts (A4, 4x6, Letter, Portrait, Landscape, Auto, Gaps, Warnings) and PDF MediaBox', async () => {
    const a4 = PAPER_SIZE_OPTIONS.find(p => p.id === 'a4')!;
    const p4x6 = PAPER_SIZE_OPTIONS.find(p => p.id === '4x6')!;
    const letter = PAPER_SIZE_OPTIONS.find(p => p.id === 'letter')!;

    // 1. India 35x35 mm on A4 @ 300 DPI, 10mm margin, 3mm gap -> 2480x3508 px, 5x7 = 35 photos
    const a4India = computeSheetLayout({
      paper: { widthMm: a4.widthMm, heightMm: a4.heightMm },
      photo: { widthMm: 35, heightMm: 35 },
      dpi: 300,
      marginMm: 10,
      gapMm: 3,
      orientation: 'portrait'
    });
    expect(a4India.pageWidthPx).toBe(2480);
    expect(a4India.pageHeightPx).toBe(3508);
    expect(a4India.photoWidthPx).toBe(413);
    expect(a4India.photoHeightPx).toBe(413);
    expect(a4India.cols).toBe(5);
    expect(a4India.rows).toBe(7);
    expect(a4India.count).toBe(35);
    expect(a4India.fits).toBe(true);

    // Verify equal horizontal and vertical gaps & symmetrical grid centering
    const row0Diff = a4India.slots[1].xPx - (a4India.slots[0].xPx + a4India.slots[0].widthPx);
    const col0Diff = a4India.slots[5].yPx - (a4India.slots[0].yPx + a4India.slots[0].heightPx);
    expect(row0Diff).toBe(a4India.gapPx);
    expect(col0Diff).toBe(a4India.gapPx);
    const rightSpace = a4India.pageWidthPx - (a4India.slots[4].xPx + a4India.slots[4].widthPx);
    expect(Math.abs(a4India.slots[0].xPx - rightSpace)).toBeLessThanOrEqual(1);

    // 2. UK 35x45 mm on A4 @ 300 DPI, 10mm margin, 3mm gap:
    // Portrait = 5x5 (25), Landscape = 7x4 (28), Auto picks Landscape (28) & preserves 413x531 photo size
    const a4UkPortrait = computeSheetLayout({
      paper: { widthMm: a4.widthMm, heightMm: a4.heightMm },
      photo: { widthMm: 35, heightMm: 45 },
      dpi: 300,
      marginMm: 10,
      gapMm: 3,
      orientation: 'portrait'
    });
    expect(a4UkPortrait.cols).toBe(5);
    expect(a4UkPortrait.rows).toBe(5);
    expect(a4UkPortrait.count).toBe(25);
    expect(a4UkPortrait.photoWidthPx).toBe(413);
    expect(a4UkPortrait.photoHeightPx).toBe(531);

    const a4UkAuto = computeSheetLayout({
      paper: { widthMm: a4.widthMm, heightMm: a4.heightMm },
      photo: { widthMm: 35, heightMm: 45 },
      dpi: 300,
      marginMm: 10,
      gapMm: 3,
      orientation: 'auto'
    });
    expect(a4UkAuto.resolvedOrientation).toBe('landscape');
    expect(a4UkAuto.pageWidthPx).toBe(3508);
    expect(a4UkAuto.pageHeightPx).toBe(2480);
    expect(a4UkAuto.cols).toBe(7);
    expect(a4UkAuto.rows).toBe(4);
    expect(a4UkAuto.count).toBe(28);
    expect(a4UkAuto.photoWidthPx).toBe(413);
    expect(a4UkAuto.photoHeightPx).toBe(531);

    // 3. 4x6 in @ 300 DPI = 1200 x 1800 px; with gap=0 & margin=0 fits 2x3 = 6 US 2x2in photos
    const sheet4x6 = computeSheetLayout({
      paper: { widthMm: p4x6.widthMm, heightMm: p4x6.heightMm },
      photo: { widthMm: 50.8, heightMm: 50.8 },
      dpi: 300,
      marginMm: 0,
      gapMm: 0,
      orientation: 'portrait'
    });
    expect(sheet4x6.pageWidthPx).toBe(1200);
    expect(sheet4x6.pageHeightPx).toBe(1800);
    expect(sheet4x6.count).toBe(6);

    // 4. Letter + gap 10 mm test
    const letterGap10 = computeSheetLayout({
      paper: { widthMm: letter.widthMm, heightMm: letter.heightMm },
      photo: { widthMm: 35, heightMm: 45 },
      dpi: 300,
      marginMm: 10,
      gapMm: 10,
      orientation: 'portrait'
    });
    expect(letterGap10.pageWidthPx).toBe(2550);
    expect(letterGap10.pageHeightPx).toBe(3300);
    expect(letterGap10.cols).toBe(4);
    expect(letterGap10.rows).toBe(4);
    expect(letterGap10.count).toBe(16);

    // 5. Fixed count smaller than max capacity stays centered
    const fixedA4 = computeSheetLayout({
      paper: { widthMm: a4.widthMm, heightMm: a4.heightMm },
      photo: { widthMm: 35, heightMm: 35 },
      dpi: 300,
      marginMm: 10,
      gapMm: 3,
      orientation: 'portrait',
      fixedCount: 8
    });
    expect(fixedA4.count).toBe(8);
    expect(fixedA4.leftoverSlots).toBe(27);

    // 6. Photo too big for page returns fits=false & clear warning
    const tooBig = computeSheetLayout({
      paper: { widthMm: p4x6.widthMm, heightMm: p4x6.heightMm },
      photo: { widthMm: 120, heightMm: 180 },
      dpi: 300,
      marginMm: 10,
      gapMm: 3,
      orientation: 'auto'
    });
    expect(tooBig.fits).toBe(false);
    expect(tooBig.count).toBe(0);
    expect(tooBig.warningMessage).toContain('exceeds');

    // 7. A4 PDF MediaBox exact 210 x 297 mm in points (595.2756 x 841.8898)
    const pdfBlob = buildSinglePagePdfFromJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 2480, 3508, 210, 297);
    const pdfText = new TextDecoder().decode(new Uint8Array(await pdfBlob.arrayBuffer()));
    expect(pdfBlob.type).toBe('application/pdf');
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('/MediaBox [0 0 595.2756 841.8898]');
    expect(pdfText).toContain('/Filter /DCTDecode');
    expect(pdfText).toContain('%%EOF');
  });

  it.each(PRESET_ORACLE_TABLE_300DPI)(
    'preset "$id" matches independent oracle at 300 DPI ($expectedPxW300×$expectedPxH300 px)',
    oracle => {
      const preset = PASSPORT_PRESETS.find(p => p.id === oracle.id);
      expect(preset).toBeDefined();
      expect(preset!.width).toBe(oracle.width);
      expect(preset!.height).toBe(oracle.height);
      expect(preset!.unit).toBe(oracle.unit);
      expect(preset!.defaultDpi).toBe(300);
      expect(preset!.defaultMaxSizeKb).toBe(oracle.expectedMaxKb);
      expect(preset!.backgroundColorHex).toBe(oracle.expectedBgHex);

      const resolved = resolveTargetPixelSpec(preset!, DEFAULT_CUSTOM_SPEC, 300);
      expect(resolved.pixelWidth).toBe(oracle.expectedPxW300);
      expect(resolved.pixelHeight).toBe(oracle.expectedPxH300);
      expect(resolved.dpi).toBe(300);
      expect(resolved.aspectRatio).toBeCloseTo(
        oracle.expectedPxW300 / oracle.expectedPxH300,
        8
      );
    }
  );
});

describe('Layer A: Aspect Ratio Lock & Crop Math', () => {
  const aspectRatios = [
    { name: '1:1 (India/US)', ratio: 1 },
    { name: '35:45 (UK/Schengen)', ratio: 413 / 531 },
    { name: '25:35 (India PAN)', ratio: 295 / 413 },
    { name: '50:70 (Canada)', ratio: 591 / 827 }
  ];

  it('maintains exact preset aspect ratio on default creation and bounding-box clamps (drag)', () => {
    const imageSizes = [
      { w: 800, h: 600 },
      { w: 600, h: 800 },
      { w: 2800, h: 2100 },
      { w: 1000, h: 1000 }
    ];

    for (const { ratio } of aspectRatios) {
      for (const { w, h } of imageSizes) {
        const def = createDefaultCropRect(w, h, ratio);
        expect(def.width / def.height).toBeCloseTo(ratio, 5);
        expect(def.x).toBeGreaterThanOrEqual(0);
        expect(def.y).toBeGreaterThanOrEqual(0);
        expect(def.x + def.width).toBeLessThanOrEqual(w + 1e-6);
        expect(def.y + def.height).toBeLessThanOrEqual(h + 1e-6);

        // Simulate dragging outside every edge/corner
        const dragAttempts = [
          { ...def, x: -500, y: -500 },
          { ...def, x: w + 500, y: -200 },
          { ...def, x: -200, y: h + 500 },
          { ...def, x: w + 500, y: h + 500 },
          { ...def, x: def.x + 123, y: def.y - 47 }
        ];

        for (const moved of dragAttempts) {
          const clamped = clampCropRect(moved, w, h, ratio);
          expect(clamped.width / clamped.height).toBeCloseTo(ratio, 5);
          expect(clamped.width).toBeCloseTo(def.width, 5);
          expect(clamped.height).toBeCloseTo(def.height, 5);
          expect(clamped.x).toBeGreaterThanOrEqual(0);
          expect(clamped.y).toBeGreaterThanOrEqual(0);
          expect(clamped.x + clamped.width).toBeLessThanOrEqual(w + 1e-6);
          expect(clamped.y + clamped.height).toBeLessThanOrEqual(h + 1e-6);
        }
      }
    }
  });

  it('maintains exact preset aspect ratio across all 4 corner handle moves (nw, ne, sw, se) and extreme deltas', () => {
    const handles: CropHandle[] = ['nw', 'ne', 'sw', 'se'];
    const deltas = [
      { dx: 40, dy: 20 },
      { dx: -60, dy: 90 },
      { dx: 120, dy: -150 },
      { dx: -9999, dy: -9999 },
      { dx: 9999, dy: 9999 },
      { dx: -9999, dy: 9999 },
      { dx: 9999, dy: -9999 }
    ];

    for (const { ratio } of aspectRatios) {
      const imgW = 1200;
      const imgH = 900;
      const start = {
        x: 300,
        y: 200,
        width: 300,
        height: 300 / ratio
      };

      for (const handle of handles) {
        for (const { dx, dy } of deltas) {
          const next = resizeCropFromHandle(start, handle, dx, dy, imgW, imgH, ratio);
          expect(next.width / next.height).toBeCloseTo(ratio, 4);
          expect(next.width).toBeGreaterThanOrEqual(
            Math.min(MIN_CROP_EDGE_PX, getMaxInscribedCropSize(imgW, imgH, ratio).width) - 1e-6
          );
          expect(next.x).toBeGreaterThanOrEqual(-1e-6);
          expect(next.y).toBeGreaterThanOrEqual(-1e-6);
          expect(next.x + next.width).toBeLessThanOrEqual(imgW + 1e-6);
          expect(next.y + next.height).toBeLessThanOrEqual(imgH + 1e-6);
        }
      }
    }
  });

  it('preserves aspect ratio across zoom levels 1..MAX_ZOOM_FACTOR and 90-degree rotations', () => {
    const ratio = 413 / 531;
    let rect = createDefaultCropRect(1600, 1200, ratio);
    for (const z of [1, 1.5, 2, 3, MAX_ZOOM_FACTOR, 10]) {
      rect = applyZoomToCropRect(rect, z, 1600, 1200, ratio);
      expect(rect.width / rect.height).toBeCloseTo(ratio, 5);
      const computed = computeZoomFromCrop(rect, 1600, 1200, ratio);
      expect(computed).toBeGreaterThanOrEqual(1);
      expect(computed).toBeLessThanOrEqual(MAX_ZOOM_FACTOR);
    }

    expect(getRotatedDimensions(1600, 1200, 90)).toEqual({ width: 1200, height: 1600 });
    expect(getRotatedDimensions(1600, 1200, -90)).toEqual({ width: 1200, height: 1600 });
    expect(getRotatedDimensions(1600, 1200, 180)).toEqual({ width: 1600, height: 1200 });
  });
});

describe('Layer A: Compression Loop', () => {
  it('hits <= target bytes with binary search and stops at or above MIN_ACCEPTABLE_JPEG_QUALITY', async () => {
    const probedQualities: number[] = [];
    const targetBytes = 120 * 1024;

    const res = await compressToTargetSize({
      format: 'jpg',
      dpi: 300,
      targetMaxBytes: targetBytes,
      encodeCanvas: async (_fmt, q) => {
        probedQualities.push(q);
        // Realistic monotonic size curve: 40 KB base + 220 KB * q^1.4
        const size = Math.round(40 * 1024 + Math.pow(q, 1.4) * 220 * 1024);
        return new Blob([new Uint8Array(size)], { type: 'image/jpeg' });
      },
      injectDpi: async blob => blob
    });

    expect(res.underTarget).toBe(true);
    expect(res.blob.size).toBeLessThanOrEqual(targetBytes);
    expect(res.qualityUsed).toBeGreaterThanOrEqual(MIN_ACCEPTABLE_JPEG_QUALITY);
    expect(res.qualityUsed).toBeLessThanOrEqual(INITIAL_JPEG_QUALITY);
    expect(res.iterations).toBeLessThanOrEqual(MAX_COMPRESSION_ITERATIONS);
    expect(res.warningMessage).toBeNull();
    expect(probedQualities[0]).toBe(INITIAL_JPEG_QUALITY);
    expect(probedQualities[1]).toBe(MIN_ACCEPTABLE_JPEG_QUALITY);
  });

  it('decreases final qualityUsed monotonically as target byte ceiling tightens and floors at MIN_ACCEPTABLE_JPEG_QUALITY', async () => {
    const targetsKb = [260, 200, 150, 100, 70, 40, 10];
    const usedQualities: number[] = [];

    for (const kb of targetsKb) {
      const res = await compressToTargetSize({
        format: 'jpg',
        dpi: 300,
        targetMaxBytes: kb * 1024,
        encodeCanvas: async (_fmt, q) => {
          const size = Math.round(50 * 1024 + q * 200 * 1024);
          return new Blob([new Uint8Array(size)], { type: 'image/jpeg' });
        },
        injectDpi: async blob => blob
      });
      usedQualities.push(res.qualityUsed);
      expect(res.qualityUsed).toBeGreaterThanOrEqual(MIN_ACCEPTABLE_JPEG_QUALITY);
    }

    for (let i = 1; i < usedQualities.length; i++) {
      expect(usedQualities[i]).toBeLessThanOrEqual(usedQualities[i - 1]);
    }
    expect(usedQualities[usedQualities.length - 1]).toBe(MIN_ACCEPTABLE_JPEG_QUALITY);
  });

  it('returns explicit failure state (underTarget=false + warning) when target is unreachable even at minimum quality', async () => {
    for (const tinyTarget of [200, 1024, 10 * 1024]) {
      const res = await compressToTargetSize({
        format: 'jpg',
        dpi: 300,
        targetMaxBytes: tinyTarget,
        encodeCanvas: async (_fmt, q) => {
          const size = Math.round(30 * 1024 + q * 100 * 1024);
          return new Blob([new Uint8Array(size)], { type: 'image/jpeg' });
        },
        injectDpi: async blob => blob
      });

      expect(res.underTarget).toBe(false);
      expect(res.qualityUsed).toBe(MIN_ACCEPTABLE_JPEG_QUALITY);
      expect(res.warningMessage).toBeTruthy();
      expect(res.warningMessage).toContain('Could not reach under');
    }
  });

  it('produces deterministic output for identical inputs across repeated runs', async () => {
    const makeOpts = () => ({
      format: 'jpg' as const,
      dpi: 300,
      targetMaxBytes: 135 * 1024,
      encodeCanvas: async (_fmt: 'jpg' | 'png', q: number) => {
        const size = Math.round(25 * 1024 + q * 200 * 1024);
        const bytes = new Uint8Array(size);
        bytes[0] = 0xff;
        bytes[1] = 0xd8;
        bytes[2] = 0xff;
        bytes[3] = 0xdb;
        bytes.fill(Math.round(q * 100), 4);
        return new Blob([bytes], { type: 'image/jpeg' });
      }
    });

    const r1 = await compressToTargetSize(makeOpts());
    const r2 = await compressToTargetSize(makeOpts());

    expect(r1.qualityUsed).toBe(r2.qualityUsed);
    expect(r1.iterations).toBe(r2.iterations);
    expect(r1.underTarget).toBe(r2.underTarget);
    expect(r1.blob.size).toBe(r2.blob.size);

    const b1 = new Uint8Array(await r1.blob.arrayBuffer());
    const b2 = new Uint8Array(await r2.blob.arrayBuffer());
    expect(Buffer.from(b1).equals(Buffer.from(b2))).toBe(true);
  });

  it('embeds valid DPI metadata for JPEG JFIF APP0 and PNG pHYs chunks', () => {
    const rawJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x04, 0x00, 0x00]);
    const taggedJpg = injectDpiIntoJpegBytes(rawJpg, 600);
    expect(taggedJpg[13]).toBe(1);
    expect((taggedJpg[14] << 8) | taggedJpg[15]).toBe(600);
    expect((taggedJpg[16] << 8) | taggedJpg[17]).toBe(600);

    const rawPng = new Uint8Array(45);
    rawPng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    rawPng[11] = 13;
    rawPng.set([0x49, 0x48, 0x44, 0x52], 12);
    rawPng.set([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44], 33);
    const taggedPng = injectDpiIntoPngBytes(rawPng, 600);
    const view = new DataView(taggedPng.buffer);
    const expectedPpm600 = Math.round(600 / 0.0254);
    expect(view.getUint32(41, false)).toBe(expectedPpm600);
    expect(view.getUint32(45, false)).toBe(expectedPpm600);
  });
});

describe('Layer A: Input Validation & Memory Guard', () => {
  const loader = new PassportImageLoaderService();

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rejects null, zero-byte, oversized (>50 MB), and unsupported MIME/extension files', () => {
    expect(loader.validateBasicFile(null).valid).toBe(false);
    expect(loader.validateBasicFile(undefined).valid).toBe(false);

    const empty = new File([], 'empty.jpg', { type: 'image/jpeg' });
    const emptyRes = loader.validateBasicFile(empty);
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.error).toContain('empty (0 bytes)');

    // Exact 50 MB boundary passes basic check; 50 MB + 1 byte fails
    const exact50Mb = { name: 'exact.jpg', type: 'image/jpeg', size: MAX_UPLOAD_SIZE_BYTES } as File;
    expect(loader.validateBasicFile(exact50Mb).valid).toBe(true);

    const over50Mb = { name: 'huge.jpg', type: 'image/jpeg', size: MAX_UPLOAD_SIZE_BYTES + 1 } as File;
    const overRes = loader.validateBasicFile(over50Mb);
    expect(overRes.valid).toBe(false);
    expect(overRes.error).toContain('Maximum supported size is 50 MB');

    const unsupportedFiles = [
      new File([new Uint8Array(64)], 'notes.txt', { type: 'text/plain' }),
      new File([new Uint8Array(64)], 'doc.pdf', { type: 'application/pdf' }),
      new File([new Uint8Array(64)], 'anim.gif', { type: 'image/gif' }),
      new File([new Uint8Array(64)], 'vector.svg', { type: 'image/svg+xml' }),
      new File([new Uint8Array(64)], 'bitmap.bmp', { type: 'image/bmp' })
    ];

    for (const f of unsupportedFiles) {
      const res = loader.validateBasicFile(f);
      expect(res.valid).toBe(false);
      expect(res.error).toContain('Unsupported file type');
    }
  });

  it('rejects spoofed/invalid magic bytes during loadPhoto', async () => {
    const fakeJpg = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 0, 0, 0, 0, 0, 0, 0, 0])], 'fake.jpg', {
      type: 'image/jpeg'
    });
    expect(detectImageSignature(new Uint8Array(await fakeJpg.arrayBuffer()))).toBe('unknown');
    await expect(loader.loadPhoto(fakeJpg)).rejects.toThrow(/valid JPG, PNG, WebP, or HEIC/i);
  });

  it('parses all EXIF orientations 1..8 from little-endian and big-endian TIFF headers', () => {
    for (let orientation = 1; orientation <= 8; orientation++) {
      // Little-endian
      const le = new Uint8Array(48);
      le.set([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x26], 0);
      le.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);
      le.set([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00], 12);
      le.set([0x01, 0x00], 20);
      le.set([0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, orientation, 0x00, 0x00, 0x00], 22);
      expect(parseJpegExifOrientation(le)).toBe(orientation);

      // Big-endian
      const be = new Uint8Array(48);
      be.set([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x26], 0);
      be.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 6);
      be.set([0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08], 12);
      be.set([0x00, 0x01], 20);
      be.set([0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00], 22);
      expect(parseJpegExifOrientation(be)).toBe(orientation);
    }
  });

  it('downscales inputs exceeding max pixel/edge bounds and sets wasDownscaledForMemory=true', async () => {
    const validJpgHeader = new Uint8Array(64);
    validJpgHeader.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00], 0);
    const file = new File([validJpgHeader], 'large.jpg', { type: 'image/jpeg' });

    const stubCanvas = () => {
      const ctx = {
        imageSmoothingEnabled: false,
        imageSmoothingQuality: 'low',
        drawImage: vi.fn()
      };
      return {
        width: 0,
        height: 0,
        getContext: () => ctx,
        toDataURL: () => 'data:image/jpeg;base64,stub'
      } as unknown as HTMLCanvasElement;
    };

    vi.stubGlobal('document', { createElement: () => stubCanvas() });

    // Case 1: 800x600 -> within bounds, NOT downscaled
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 800, height: 600, close: vi.fn() }))
    );
    const small = await loader.loadPhoto(file);
    expect(small.wasDownscaledForMemory).toBe(false);
    expect(small.workingWidth).toBe(800);
    expect(small.workingHeight).toBe(600);

    // Case 2: 3000x4000 (12 MP) -> downscaled to <= 2800 edge and <= 8M px
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 3000, height: 4000, close: vi.fn() }))
    );
    const twelveMp = await loader.loadPhoto(file);
    expect(twelveMp.wasDownscaledForMemory).toBe(true);
    expect(twelveMp.originalWidth).toBe(3000);
    expect(twelveMp.originalHeight).toBe(4000);
    expect(twelveMp.workingWidth).toBe(2100);
    expect(twelveMp.workingHeight).toBe(2800);
    expect(Math.max(twelveMp.workingWidth, twelveMp.workingHeight)).toBeLessThanOrEqual(
      MAX_WORKING_EDGE_PX
    );
    expect(twelveMp.workingWidth * twelveMp.workingHeight).toBeLessThanOrEqual(MAX_WORKING_PIXELS);

    // Case 3: 8000x6000 (48 MP) -> downscaled to 2800x2100
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 8000, height: 6000, close: vi.fn() }))
    );
    const huge = await loader.loadPhoto(file);
    expect(huge.wasDownscaledForMemory).toBe(true);
    expect(huge.workingWidth).toBe(2800);
    expect(huge.workingHeight).toBe(2100);
    expect(huge.workingWidth * huge.workingHeight).toBeLessThanOrEqual(MAX_WORKING_PIXELS);
  });
});
