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
  toolTitle: 'Background Remover — Acklet',
  landing: {
    heroHeadlines: [
      { text: 'Remove image backgrounds in seconds.', highlight: 'backgrounds in seconds.' },
      { text: 'Sharp hair & fur cutouts with alpha matting.', highlight: 'alpha matting.' },
      { text: 'Transparent PNGs, gradients & batch ZIPs.', highlight: 'Transparent PNGs,' },
    ] as HeroLine[],
    subtext: 'Supports JPG, PNG, and WebP up to 8000 px (25 MB).',
    selectButtonLabel: 'Select Images',
    selectButtonAriaLabel: 'Select JPG, PNG, or WebP images to remove backgrounds',
    popularLabel: 'POPULAR PRESETS',
    popularAriaLabel: 'Popular background removal presets',
    popularChipGroups: [
      [
        {
          id: 'transparent-fast',
          label: 'Transparent PNG',
          title: 'Fast one-pass transparent cutout',
          payload: { mode: 'fast', bgType: 'transparent', bgValue: '', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'hair-precise',
          label: 'Portrait & Hair',
          title: 'Alpha matting for hair, fur, and fine edges',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'white-studio',
          label: 'White Studio',
          title: 'Clean e-commerce white backdrop',
          payload: { mode: 'precise', bgType: 'color', bgValue: '#FFFFFF', edgeCleanup: 20, defringe: true },
        },
        {
          id: 'ocean-gradient',
          label: 'Daylight Mist',
          title: 'Calm pearl-to-sky studio gradient for profiles',
          payload: { mode: 'fast', bgType: 'gradient', bgValue: '135deg,#F8FAFC,#E0ECFF,#F3EDE2', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'product-crisp',
          label: 'Product Cutout',
          title: 'Tight edge cleanup for product photos',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 25, defringe: true },
        },
        {
          id: 'dark-backdrop',
          label: 'Dark Backdrop',
          title: 'Deep slate studio background',
          payload: { mode: 'precise', bgType: 'color', bgValue: '#0F172A', edgeCleanup: 20, defringe: true },
        },
      ],
      [
        {
          id: 'linkedin-blue',
          label: 'Profile Blue',
          title: 'Portrait cutout with clean blue backdrop',
          payload: { mode: 'precise', bgType: 'color', bgValue: '#2563EB', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'sunset-gradient',
          label: 'Coastal Calm',
          title: 'Calm blue, sage, and warm cream studio backdrop',
          payload: { mode: 'fast', bgType: 'gradient', bgValue: '135deg,#DBEAFE,#DCEFE6,#F5EFE6', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'pet-fur',
          label: 'Pet & Fur',
          title: 'Fine fur alpha matting with edge defringe',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 10, defringe: true },
        },
        {
          id: 'studio-gray',
          label: 'Warm Silk',
          title: 'Soft neutral cream-to-slate portrait backdrop',
          payload: { mode: 'precise', bgType: 'gradient', bgValue: '135deg,#FBF5EC,#F3E8E2,#E8ECF4', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'defringe-max',
          label: 'Clean Halo-Free',
          title: 'Higher edge cleanup for bright backgrounds',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 35, defringe: true },
        },
        {
          id: 'violet-glow',
          label: 'Lavender Cloud',
          title: 'Calm pastel periwinkle and blush wash for profiles',
          payload: { mode: 'fast', bgType: 'gradient', bgValue: '135deg,#EEF2FF,#F3E8FF,#FCE7F3', edgeCleanup: 15, defringe: true },
        },
      ],
      [
        {
          id: 'sticker-cutout',
          label: 'Sticker Cutout',
          title: 'Fast transparent cutout for stickers and graphics',
          payload: { mode: 'fast', bgType: 'transparent', bgValue: '', edgeCleanup: 20, defringe: false },
        },
        {
          id: 'soft-feather',
          label: 'Soft Feathered Edge',
          title: 'Gentle feathered border for natural blending',
          payload: { mode: 'precise', bgType: 'transparent', bgValue: '', edgeCleanup: 40, defringe: true },
        },
        {
          id: 'midnight-slate',
          label: 'Twilight Studio',
          title: 'Calm deep navy-to-indigo portrait backdrop',
          payload: { mode: 'precise', bgType: 'gradient', bgValue: '135deg,#0F172A,#1E3A5F,#332D56', edgeCleanup: 20, defringe: true },
        },
        {
          id: 'emerald-card',
          label: 'Emerald Backdrop',
          title: 'Solid emerald background color',
          payload: { mode: 'fast', bgType: 'color', bgValue: '#10B981', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'amber-promo',
          label: 'Warm Amber',
          title: 'Solid amber background for promos',
          payload: { mode: 'fast', bgType: 'color', bgValue: '#F59E0B', edgeCleanup: 15, defringe: true },
        },
        {
          id: 'batch-ecommerce',
          label: 'Batch E-Commerce',
          title: 'Consistent white studio cutouts for multiple items',
          payload: { mode: 'precise', bgType: 'color', bgValue: '#FFFFFF', edgeCleanup: 25, defringe: true },
        },
      ],
    ] as BgPresetChip[][],
  },
};
