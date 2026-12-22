// apps/tool-background-remover/src/config/bg-remover.content.ts
import type { HeroLine, PresetChipItem } from '@acklet/tool-shell';
import type { BgQualityMode, BgType } from '../models/bg-remover.models';

export interface BgPresetChip extends PresetChipItem {
  payload?: {
    mode?: BgQualityMode;
    bgType?: BgType;
    bgValue?: string;
    edgeCleanup?: number;
    defringe?: boolean;
  };
}

export const BG_REMOVER_CONTENT = {
  toolTitle: 'background-remover.bgRemover.backgroundRemoverAcklet',
  landing: {
    heroHeadlines: [
      { text: 'background-remover.bgRemover.removeImageBackgroundsInSeconds', highlight: 'background-remover.bgRemover.backgroundsInSeconds' },
      { text: 'background-remover.bgRemover.sharpHairFurCutoutsWithAlpha', highlight: 'background-remover.bgRemover.alphaMatting' },
      { text: 'background-remover.bgRemover.transparentPngsGradientsBatchZips', highlight: 'background-remover.bgRemover.transparentPngs' },
    ] as HeroLine[],
    subtext: 'background-remover.bgRemover.supportsJpgPngAndWebpUp',
    selectButtonLabel: 'background-remover.bgRemover.selectImages',
    selectButtonAriaLabel: 'background-remover.bgRemover.selectJpgPngOrWebpImages',
    popularLabel: 'background-remover.bgRemover.popularPresets',
    popularAriaLabel: 'background-remover.bgRemover.popularBackgroundRemovalPresets',
    popularChipGroups: [
      [
        {
          id: 'transparent-fast',
          label: 'background-remover.bgRemover.transparentPng',
          title: 'background-remover.bgRemover.fastOnePassTransparentCutout',
          payload: { mode: 'fast', bgType: 'transparent', bgValue: '', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'hair-precise',
          label: 'background-remover.bgRemover.portraitHair',
          title: 'background-remover.bgRemover.alphaMattingForHairFurAnd',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'white-studio',
          label: 'background-remover.bgRemover.whiteStudio',
          title: 'background-remover.bgRemover.cleanECommerceWhiteBackdrop',
          payload: { mode: 'precise', bgType: 'color', bgValue: '#FFFFFF', edgeCleanup: 20, defringe: true },
        },
        {
          id: 'ocean-gradient',
          label: 'background-remover.bgRemover.daylightMist',
          title: 'background-remover.bgRemover.calmPearlToSkyStudioGradient',
          payload: { mode: 'fast', bgType: 'gradient', bgValue: '135deg,#F8FAFC,#E0ECFF,#F3EDE2', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'product-crisp',
          label: 'background-remover.bgRemover.productCutout',
          title: 'background-remover.bgRemover.tightEdgeCleanupForProductPhotos',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 25, defringe: true },
        },
        {
          id: 'dark-backdrop',
          label: 'background-remover.bgRemover.darkBackdrop',
          title: 'background-remover.bgRemover.deepSlateStudioBackground',
          payload: { mode: 'precise', bgType: 'color', bgValue: '#0F172A', edgeCleanup: 20, defringe: true },
        },
      ],
      [
        {
          id: 'linkedin-blue',
          label: 'background-remover.bgRemover.profileBlue',
          title: 'background-remover.bgRemover.portraitCutoutWithCleanBlueBackdrop',
          payload: { mode: 'precise', bgType: 'color', bgValue: '#2563EB', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'sunset-gradient',
          label: 'background-remover.bgRemover.coastalCalm',
          title: 'background-remover.bgRemover.calmBlueSageAndWarmCream',
          payload: { mode: 'fast', bgType: 'gradient', bgValue: '135deg,#DBEAFE,#DCEFE6,#F5EFE6', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'pet-fur',
          label: 'background-remover.bgRemover.petFur',
          title: 'background-remover.bgRemover.fineFurAlphaMattingWithEdge',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 10, defringe: true },
        },
        {
          id: 'studio-gray',
          label: 'background-remover.bgRemover.warmSilk',
          title: 'background-remover.bgRemover.softNeutralCreamToSlatePortrait',
          payload: { mode: 'precise', bgType: 'gradient', bgValue: '135deg,#FBF5EC,#F3E8E2,#E8ECF4', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'defringe-max',
          label: 'background-remover.bgRemover.cleanHaloFree',
          title: 'background-remover.bgRemover.higherEdgeCleanupForBrightBackgrounds',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 35, defringe: true },
        },
        {
          id: 'violet-glow',
          label: 'background-remover.bgRemover.lavenderCloud',
          title: 'background-remover.bgRemover.calmPastelPeriwinkleAndBlushWash',
          payload: { mode: 'fast', bgType: 'gradient', bgValue: '135deg,#EEF2FF,#F3E8FF,#FCE7F3', edgeCleanup: 15, defringe: true },
        },
      ],
      [
        {
          id: 'sticker-cutout',
          label: 'background-remover.bgRemover.stickerCutout',
          title: 'background-remover.bgRemover.fastTransparentCutoutForStickersAnd',
          payload: { mode: 'fast', bgType: 'transparent', bgValue: '', edgeCleanup: 20, defringe: false },
        },
        {
          id: 'soft-feather',
          label: 'background-remover.bgRemover.softFeatheredEdge',
          title: 'background-remover.bgRemover.gentleFeatheredBorderForNaturalBlending',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 40, defringe: true },
        },
        {
          id: 'midnight-slate',
          label: 'background-remover.bgRemover.twilightStudio',
          title: 'background-remover.bgRemover.calmDeepNavyToIndigoPortrait',
          payload: { mode: 'precise', bgType: 'gradient', bgValue: '135deg,#0F172A,#1E3A5F,#332D56', edgeCleanup: 20, defringe: true },
        },
        {
          id: 'emerald-card',
          label: 'background-remover.bgRemover.emeraldBackdrop',
          title: 'background-remover.bgRemover.solidEmeraldBackgroundColor',
          payload: { mode: 'fast', bgType: 'color', bgValue: '#10B981', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'amber-promo',
          label: 'background-remover.bgRemover.warmAmber',
          title: 'background-remover.bgRemover.solidAmberBackgroundForPromos',
          payload: { mode: 'fast', bgType: 'color', bgValue: '#F59E0B', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'batch-ecommerce',
          label: 'background-remover.bgRemover.batchECommerce',
          title: 'background-remover.bgRemover.consistentWhiteStudioCutoutsForMultiple',
          payload: { mode: 'precise', bgType: 'color', bgValue: '#FFFFFF', edgeCleanup: 25, defringe: true },
        },
      ],
    ] as BgPresetChip[][],
  },
};
