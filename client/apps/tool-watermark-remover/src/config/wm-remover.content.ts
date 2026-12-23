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
  toolTitle: 'watermark-remover.wmRemover.watermarkRemoverAcklet',
  landing: {
    heroHeadlines: [
      { text: 'watermark-remover.wmRemover.removeWatermarksWithCropLevelAi', highlight: 'watermark-remover.wmRemover.cropLevelAiClarity' },
      { text: 'watermark-remover.wmRemover.autoDetectTextWithOcrRefine', highlight: 'watermark-remover.wmRemover.ocrRefineWithBrush' },
      { text: 'watermark-remover.wmRemover.invertSemiTransparentMarksAcrossBatches', highlight: 'watermark-remover.wmRemover.semiTransparentMarks' },
    ] as HeroLine[],
    subtext: 'watermark-remover.wmRemover.supportsJpgPngAndWebpUp',
    selectButtonLabel: 'watermark-remover.wmRemover.selectImages',
    selectButtonAriaLabel: 'watermark-remover.wmRemover.selectJpgPngOrWebpImages',
    popularLabel: 'watermark-remover.wmRemover.popularPresets',
    popularAriaLabel: 'watermark-remover.wmRemover.popularWatermarkRemovalPresets',
    popularChipGroups: [
      [
        {
          id: 'auto-ocr',
          label: 'watermark-remover.wmRemover.textLogoAutoDetect',
          title: 'watermark-remover.wmRemover.detectTextWatermarksWithOcrAnd',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'manual-brush',
          label: 'watermark-remover.wmRemover.precisionBrushMask',
          title: 'watermark-remover.wmRemover.paintExactWatermarkMaskAndInpaint',
          payload: { mode: 'inpaint', useOcr: false, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'semi-transparent-batch',
          label: 'watermark-remover.wmRemover.semiTransparentBatch',
          title: 'watermark-remover.wmRemover.invertTranslucentWatermarksAcrossMultipl',
          payload: { mode: 'semi-transparent', useOcr: true, sensitivity: 'high', outputFormat: 'original' },
        },
        {
          id: 'corner-stamp',
          label: 'watermark-remover.wmRemover.cornerTimestampClean',
          title: 'watermark-remover.wmRemover.targetCameraDatesAndCornerBranding',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'low', outputFormat: 'original' },
        },
        {
          id: 'diagonal-tiled',
          label: 'watermark-remover.wmRemover.tiledTextOverlay',
          title: 'watermark-remover.wmRemover.highSensitivityOcrDetectionForRepeated',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'high', outputFormat: 'original' },
        },
        {
          id: 'lossless-png',
          label: 'watermark-remover.wmRemover.losslessPngExport',
          title: 'watermark-remover.wmRemover.cleanWatermarkAndExportLosslessPng',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'png' },
        },
      ],
      [
        {
          id: 'product-clean',
          label: 'watermark-remover.wmRemover.productPhotoClean',
          title: 'watermark-remover.wmRemover.cleanECommerceCatalogBadgesWith',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'jpg' },
        },
        {
          id: 'signature-remove',
          label: 'watermark-remover.wmRemover.handwrittenSignature',
          title: 'watermark-remover.wmRemover.manualBrushRectangleCleanupForFine',
          payload: { mode: 'inpaint', useOcr: false, sensitivity: 'low', outputFormat: 'original' },
        },
        {
          id: 'stock-blend-invert',
          label: 'watermark-remover.wmRemover.translucentOverlayInvert',
          title: 'watermark-remover.wmRemover.estimateAlphaWatermarkLayerAcrossMatchin',
          payload: { mode: 'semi-transparent', useOcr: false, sensitivity: 'high', outputFormat: 'png' },
        },
        {
          id: 'social-caption',
          label: 'watermark-remover.wmRemover.bannerCaptionClean',
          title: 'watermark-remover.wmRemover.ocrTextDetectionForBottomCaption',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'webp-compact',
          label: 'watermark-remover.wmRemover.cleanSaveWebp',
          title: 'watermark-remover.wmRemover.removeMarkAndDownloadLightweightWebp',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'webp' },
        },
        {
          id: 'logo-sticker',
          label: 'watermark-remover.wmRemover.opaqueLogoPatch',
          title: 'watermark-remover.wmRemover.manualBoxMaskReconstructionOverSolid',
          payload: { mode: 'inpaint', useOcr: false, sensitivity: 'medium', outputFormat: 'original' },
        },
      ],
      [
        {
          id: 'document-stamp',
          label: 'watermark-remover.wmRemover.documentDraftStamp',
          title: 'watermark-remover.wmRemover.detectHighContrastTextStampsOn',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'high', outputFormat: 'png' },
        },
        {
          id: 'faint-mark',
          label: 'watermark-remover.wmRemover.faintWatermarkSweep',
          title: 'watermark-remover.wmRemover.highSensitivitySweepForSubtleLow',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'high', outputFormat: 'original' },
        },
        {
          id: 'portrait-retouch',
          label: 'watermark-remover.wmRemover.portraitMarkClean',
          title: 'watermark-remover.wmRemover.keepSkinHairOutsideCropBit',
          payload: { mode: 'inpaint', useOcr: false, sensitivity: 'low', outputFormat: 'original' },
        },
        {
          id: 'batch-archive',
          label: 'watermark-remover.wmRemover.batchZipPipeline',
          title: 'watermark-remover.wmRemover.autoCleanUpTo20Photos',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'invert-ocr-combo',
          label: 'watermark-remover.wmRemover.autoDetectInvert',
          title: 'watermark-remover.wmRemover.combineOcrBoxSeedingWithSemi',
          payload: { mode: 'semi-transparent', useOcr: true, sensitivity: 'medium', outputFormat: 'original' },
        },
        {
          id: 'quick-jpg',
          label: 'watermark-remover.wmRemover.cleanExportJpg',
          title: 'watermark-remover.wmRemover.autoDetectOverlayAndSaveCleaned',
          payload: { mode: 'inpaint', useOcr: true, sensitivity: 'medium', outputFormat: 'jpg' },
        },
      ],
    ] as WmPresetChip[][],
  },
};
