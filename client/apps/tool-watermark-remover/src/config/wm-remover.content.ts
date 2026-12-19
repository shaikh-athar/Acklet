// apps/tool-watermark-remover/src/config/wm-remover.content.ts
import type { HeroLine, PresetChipItem } from '@acklet/tool-shell';
import type { WmOutputFormat, WmRemovalMode, WmSensitivity } from '../models/wm-remover.models';

export interface WmPresetChip extends PresetChipItem {
  payload?: {
    mode?: WmRemovalMode;
    useOcr?: boolean;
    sensitivity?: WmSensitivity;
    outputFormat?: WmOutputFormat;
  };
}

export const WM_REMOVER_CONTENT = {
  toolTitle: 'Watermark Remover — Acklet',
  landing: {
    heroHeadlines: [
      { text: 'Remove watermarks with crop-level AI clarity.', highlight: 'crop-level AI clarity.' },
      { text: 'Auto-detect text with OCR, refine with brush.', highlight: 'OCR, refine with brush.' },
      { text: 'Invert semi-transparent marks across batches.', highlight: 'semi-transparent marks' },
    ] as HeroLine[],
    subtext: 'Supports JPG, PNG, and WebP up to 8000 px (25 MB).',
    selectButtonLabel: 'Select Images',
    selectButtonAriaLabel: 'Select JPG, PNG, or WebP images to remove watermarks',
    popularLabel: 'POPULAR PRESETS',
    popularAriaLabel: 'Popular watermark removal presets',
    popularChipGroups: [
      [
        {
          id: 'auto-ocr',
          label: 'Text & Logo Auto-Detect',
          title: 'Detect text watermarks with OCR and corner logos automatically',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'manual-brush',
          label: 'Precision Brush Mask',
          title: 'Paint exact watermark mask and inpaint with LaMa ONNX',
          payload: { mode: 'inpaint', useOcr: false, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'semi-transparent-batch',
          label: 'Semi-Transparent Batch',
          title: 'Invert translucent watermarks across multiple images',
          payload: { mode: 'semi-transparent', useOcr: true, sensitivity: 'high', outputFormat: 'original' },
        },
        {
          id: 'corner-stamp',
          label: 'Corner Timestamp Clean',
          title: 'Target camera dates and corner branding without touching textures',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'low', outputFormat: 'original' },
        },
        {
          id: 'diagonal-tiled',
          label: 'Tiled Text Overlay',
          title: 'High-sensitivity OCR detection for repeated slanted text marks',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'high', outputFormat: 'original' },
        },
        {
          id: 'lossless-png',
          label: 'Lossless PNG Export',
          title: 'Clean watermark and export lossless PNG output',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'png' },
        },
      ],
      [
        {
          id: 'product-clean',
          label: 'Product Photo Clean',
          title: 'Clean e-commerce catalog badges with crop-only LaMa',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'jpg' },
        },
        {
          id: 'signature-remove',
          label: 'Handwritten Signature',
          title: 'Manual brush/rectangle cleanup for fine pen strokes',
          payload: { mode: 'inpaint', useOcr: false, sensitivity: 'low', outputFormat: 'original' },
        },
        {
          id: 'stock-blend-invert',
          label: 'Translucent Overlay Invert',
          title: 'Estimate alpha watermark layer across matching batch frames',
          payload: { mode: 'semi-transparent', useOcr: false, sensitivity: 'high', outputFormat: 'png' },
        },
        {
          id: 'social-caption',
          label: 'Banner & Caption Clean',
          title: 'OCR text detection for bottom caption overlays',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'webp-compact',
          label: 'Clean & Save WebP',
          title: 'Remove mark and download lightweight WebP',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'webp' },
        },
        {
          id: 'logo-sticker',
          label: 'Opaque Logo Patch',
          title: 'Manual box mask reconstruction over solid badges',
          payload: { mode: 'inpaint', useOcr: false, sensitivity: 'medium', outputFormat: 'original' },
        },
      ],
      [
        {
          id: 'document-stamp',
          label: 'Document Draft Stamp',
          title: 'Detect high-contrast text stamps on clean backgrounds',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'high', outputFormat: 'png' },
        },
        {
          id: 'faint-mark',
          label: 'Faint Watermark Sweep',
          title: 'High sensitivity sweep for subtle low-contrast text',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'high', outputFormat: 'original' },
        },
        {
          id: 'portrait-retouch',
          label: 'Portrait Mark Clean',
          title: 'Keep skin & hair outside crop bit-exact',
          payload: { mode: 'inpaint', useOcr: false, sensitivity: 'low', outputFormat: 'original' },
        },
        {
          id: 'batch-archive',
          label: 'Batch ZIP Pipeline',
          title: 'Auto-clean up to 20 photos and export one ZIP archive',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'invert-ocr-combo',
          label: 'Auto-Detect + Invert',
          title: 'Combine OCR box seeding with semi-transparent inversion',
          payload: { mode: 'semi-transparent', useOcr: true, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'quick-jpg',
          label: 'Clean & Export JPG',
          title: 'Auto-detect overlay and save cleaned JPG',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'jpg' },
        },
      ],
    ] as WmPresetChip[][],
  },
};
