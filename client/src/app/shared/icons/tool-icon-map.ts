import type { Type } from '@angular/core';
import type { IconData } from '@animateicons/vanilla';
import {
  AudioLines,
  Barcode,
  Blend,
  Contrast,
  DatabaseSearch,
  Eraser,
  Eye,
  Gauge,
  Globe,
  History,
  Layers,
  Link,
  MailClock,
  Mic,
  MonitorSmartphone,
  Palette,
  Pipette,
  QrCode,
  Rainbow,
  ScreenShare,
  Shrink,
  Webcam,
} from '@animateicons/angular/lucide';
import { Passport } from '@animateicons/angular/huge';

import { AudioConverterIconComponent } from './audio-converter-icon.component';
import { AudioTrimmerIconComponent } from './audio-trimmer-icon.component';
import { ClipboardSyncIconComponent } from './clipboard-sync-icon.component';
import { FileConverterIconComponent } from './file-converter-icon.component';
import { ImageConverterIconComponent } from './image-converter-icon.component';
import { ImageExtractorIconComponent } from './image-extractor-icon.component';
import { PdfCompressIconComponent } from './pdf-compress-icon.component';
import { PdfCropIconComponent } from './pdf-crop-icon.component';
import { PdfMergeIconComponent } from './pdf-merge-icon.component';
import { PdfOrganizeIconComponent } from './pdf-organize-icon.component';
import { PdfSplitIconComponent } from './pdf-split-icon.component';
import { PhotoMetadataIconComponent } from './photo-metadata-icon.component';
import { TimezoneConverterIconComponent } from './timezone-converter-icon.component';
import { TranslateFilesIconComponent } from './translate-files-icon.component';
import { ResumeBuilderIconComponent } from './resume-builder-icon.component';
import { ResumeCheckerIconComponent } from './resume-checker-icon.component';

export type ToolIconCategory = 'Utilities' | 'Developer' | 'Design' | 'Diagnostics' | 'Security';

export type ToolAccentKey = 'blue' | 'violet' | 'teal' | 'green' | 'amber' | 'red' | 'rose' | 'orange';

export interface AccentModeTokens {
  base: string;
  strong: string;
  soft: string;
  border: string;
  glow: string;
  solidBg: string;
  solidHover: string;
  solidInk: string;
}

export interface CategoryAccentPalette {
  accentKey: ToolAccentKey;
  light: AccentModeTokens;
  dark: AccentModeTokens;
}

function buildSolidPalette(
  solidBg: string,
  solidHover: string,
  solidInk: string,
  lightBase: string,
  lightStrong: string,
  darkBase: string,
  darkStrong: string,
  lightRgb: string,
  darkRgb = lightRgb
): { light: AccentModeTokens; dark: AccentModeTokens } {
  return {
    light: {
      base: lightBase,
      strong: lightStrong,
      soft: `rgba(${lightRgb}, 0.09)`,
      border: `rgba(${lightRgb}, 0.22)`,
      glow: `rgba(${lightRgb}, 0.16)`,
      solidBg,
      solidHover,
      solidInk,
    },
    dark: {
      base: darkBase,
      strong: darkStrong,
      soft: `rgba(${darkRgb}, 0.13)`,
      border: `rgba(${darkRgb}, 0.28)`,
      glow: `rgba(${darkRgb}, 0.20)`,
      solidBg,
      solidHover,
      solidInk,
    },
  };
}

/**
 * Curated 8-color vibrant solid palette (amber gold, orange, red, rose, violet, blue, teal, green).
 * Every tile strictly uses pure white (#FFFFFF) logo ink and meets WCAG 2.1 Non-Text Contrast (>= 3.0:1).
 */
export const DOMAIN_SOLID_PALETTES: Readonly<Record<ToolAccentKey, { light: AccentModeTokens; dark: AccentModeTokens }>> = {
  blue: buildSolidPalette('#2563EB', '#1D4ED8', '#FFFFFF', '#2563EB', '#1D4ED8', '#60A5FA', '#93C5FD', '37, 99, 235', '96, 165, 250'),
  violet: buildSolidPalette('#7C3AED', '#6D28D9', '#FFFFFF', '#7C3AED', '#6D28D9', '#A78BFA', '#C4B5FD', '124, 58, 237', '167, 139, 250'),
  teal: buildSolidPalette('#0D9488', '#0F766E', '#FFFFFF', '#0F766E', '#115E59', '#2DD4BF', '#5EEAD4', '13, 148, 136', '45, 212, 191'),
  green: buildSolidPalette('#16A34A', '#15803D', '#FFFFFF', '#15803D', '#166534', '#4ADE80', '#86EFAC', '22, 163, 74', '74, 222, 128'),
  amber: buildSolidPalette('#D97706', '#B45309', '#FFFFFF', '#B45309', '#92400E', '#FBBF24', '#FCD34D', '217, 119, 6', '251, 191, 36'),
  orange: buildSolidPalette('#EA580C', '#C2410C', '#FFFFFF', '#C2410C', '#9A3412', '#FB923C', '#FDBA74', '234, 88, 12', '251, 146, 60'),
  red: buildSolidPalette('#EF4444', '#DC2626', '#FFFFFF', '#DC2626', '#B91C1C', '#F87171', '#FCA5A5', '239, 68, 68', '248, 113, 113'),
  rose: buildSolidPalette('#E11D48', '#BE123C', '#FFFFFF', '#E11D48', '#BE123C', '#FB7185', '#FDA4AF', '225, 29, 72', '251, 113, 133'),
};

export const CATEGORY_ACCENTS: Readonly<Record<ToolIconCategory, CategoryAccentPalette>> = {
  Utilities: { accentKey: 'blue', ...DOMAIN_SOLID_PALETTES['blue'] },
  Developer: { accentKey: 'teal', ...DOMAIN_SOLID_PALETTES['teal'] },
  Design: { accentKey: 'violet', ...DOMAIN_SOLID_PALETTES['violet'] },
  Diagnostics: { accentKey: 'amber', ...DOMAIN_SOLID_PALETTES['amber'] },
  Security: { accentKey: 'red', ...DOMAIN_SOLID_PALETTES['red'] },
};

export interface ToolIconEntry {
  toolId: string;
  displayName: string;
  category: ToolIconCategory;
  baseIcon: string;
  overlayIcon?: string;
  compositionType: 'single' | 'combined';
  accentColor: ToolAccentKey;
  source: '@animateicons/angular/lucide' | '@animateicons/angular/huge' | 'ng-animated-icons' | 'lucide' | 'composed-svg';
  animateIcon?: IconData;
  /** Scales the underlying @animateicons transition timeline strictly under 400ms. */
  durationMultiplier?: number;
  composedComponent?: Type<unknown>;
  aliases?: readonly string[];
  isSubTool?: boolean;
  parentToolId?: string;
  isHiddenTool?: boolean;
}

export const TOOL_ICON_ENTRIES: readonly ToolIconEntry[] = [
  // ── Utilities ──
  {
    toolId: 'clipboard',
    displayName: 'Online Clipboard',
    category: 'Utilities',
    baseIcon: 'Clipboard',
    overlayIcon: 'RefreshCw',
    compositionType: 'combined',
    accentColor: 'blue',
    source: 'composed-svg',
    composedComponent: ClipboardSyncIconComponent,
    aliases: ['online-clipboard'],
  },
  {
    toolId: 'qr-generator',
    displayName: 'QR Code Generator',
    category: 'Utilities',
    baseIcon: 'QrCode',
    compositionType: 'single',
    accentColor: 'amber',
    source: '@animateicons/angular/lucide',
    animateIcon: QrCode,
    durationMultiplier: 0.52,
    aliases: ['qr'],
  },
  {
    toolId: 'barcode-generator',
    displayName: 'Barcode Generator',
    category: 'Utilities',
    baseIcon: 'Barcode',
    compositionType: 'single',
    accentColor: 'red',
    source: '@animateicons/angular/lucide',
    animateIcon: Barcode,
    durationMultiplier: 0.50,
    aliases: ['barcode'],
  },
  {
    toolId: 'temp-email',
    displayName: 'Temporary Email',
    category: 'Utilities',
    baseIcon: 'MailClock',
    compositionType: 'single',
    accentColor: 'rose',
    source: '@animateicons/angular/lucide',
    animateIcon: MailClock,
    durationMultiplier: 0.40,
    aliases: ['temp-mail', 'tempmail'],
  },
  {
    toolId: 'file-converter',
    displayName: 'File Converter',
    category: 'Utilities',
    baseIcon: 'FileText',
    overlayIcon: 'ArrowLeftRight',
    compositionType: 'combined',
    accentColor: 'violet',
    source: 'composed-svg',
    composedComponent: FileConverterIconComponent,
    aliases: ['converter', 'document-converter'],
  },
  {
    toolId: 'timezone-converter',
    displayName: 'Time Zone Converter',
    category: 'Utilities',
    baseIcon: 'GlobeClock',
    compositionType: 'single',
    accentColor: 'orange',
    source: 'lucide',
    composedComponent: TimezoneConverterIconComponent,
    aliases: ['timezone', 'tz'],
  },
  {
    toolId: 'url-shortener',
    displayName: 'URL Shortener',
    category: 'Utilities',
    baseIcon: 'Link',
    compositionType: 'single',
    accentColor: 'green',
    source: '@animateicons/angular/lucide',
    animateIcon: Link,
    durationMultiplier: 0.40,
    aliases: ['urlshortener', 'short'],
  },
  {
    toolId: 'image-converter',
    displayName: 'Image Converter',
    category: 'Utilities',
    baseIcon: 'Image',
    overlayIcon: 'RefreshCcw',
    compositionType: 'combined',
    accentColor: 'blue',
    source: 'composed-svg',
    composedComponent: ImageConverterIconComponent,
    aliases: ['img-converter'],
  },
  {
    toolId: 'image-compressor',
    displayName: 'Image Compressor',
    category: 'Utilities',
    baseIcon: 'Shrink',
    compositionType: 'single',
    accentColor: 'amber',
    source: '@animateicons/angular/lucide',
    animateIcon: Shrink,
    durationMultiplier: 0.50,
    aliases: ['imagecompressor', 'img-compressor'],
  },
  {
    toolId: 'audio-trimmer',
    displayName: 'Audio Trimmer',
    category: 'Utilities',
    baseIcon: 'SoundWave',
    overlayIcon: 'Scissors',
    compositionType: 'combined',
    accentColor: 'red',
    source: 'composed-svg',
    composedComponent: AudioTrimmerIconComponent,
    aliases: ['trim-audio'],
  },
  {
    toolId: 'audio-converter',
    displayName: 'Audio Converter',
    category: 'Utilities',
    baseIcon: 'AudioWaveform',
    overlayIcon: 'RefreshCcw',
    compositionType: 'combined',
    accentColor: 'blue',
    source: 'composed-svg',
    composedComponent: AudioConverterIconComponent,
  },
  {
    toolId: 'pdf-merge',
    displayName: 'PDF Merge',
    category: 'Utilities',
    baseIcon: 'FileStack',
    compositionType: 'single',
    accentColor: 'rose',
    source: 'ng-animated-icons',
    composedComponent: PdfMergeIconComponent,
  },
  {
    toolId: 'pdf-split',
    displayName: 'PDF Split',
    category: 'Utilities',
    baseIcon: 'File',
    overlayIcon: 'SplitLine',
    compositionType: 'combined',
    accentColor: 'violet',
    source: 'composed-svg',
    composedComponent: PdfSplitIconComponent,
  },
  {
    toolId: 'pdf-compress',
    displayName: 'PDF Compress',
    category: 'Utilities',
    baseIcon: 'FileArchive',
    overlayIcon: 'Shrink',
    compositionType: 'combined',
    accentColor: 'teal',
    source: 'composed-svg',
    composedComponent: PdfCompressIconComponent,
  },
  {
    toolId: 'pdf-organize',
    displayName: 'PDF Organize',
    category: 'Utilities',
    baseIcon: 'LayoutGrid',
    overlayIcon: 'ArrowUpDown',
    compositionType: 'combined',
    accentColor: 'blue',
    source: 'composed-svg',
    composedComponent: PdfOrganizeIconComponent,
    aliases: ['organize-pdf'],
  },
  {
    toolId: 'pdf-crop',
    displayName: 'PDF Crop',
    category: 'Utilities',
    baseIcon: 'Frame',
    overlayIcon: 'Crop',
    compositionType: 'combined',
    accentColor: 'amber',
    source: 'composed-svg',
    composedComponent: PdfCropIconComponent,
    aliases: ['crop-pdf'],
  },

  // ── Developer ────────────────────────────────────────────────
  {
    toolId: 'datalens',
    displayName: 'DataLens',
    category: 'Developer',
    baseIcon: 'DatabaseSearch',
    compositionType: 'single',
    accentColor: 'teal',
    source: '@animateicons/angular/lucide',
    animateIcon: DatabaseSearch,
    durationMultiplier: 0.45,
    aliases: ['json-formatter', 'data-lens'],
  },

  // ── Design ───────────────────────────────────────────────────
  {
    toolId: 'color-studio',
    displayName: 'Color Studio',
    category: 'Design',
    baseIcon: 'Palette',
    compositionType: 'single',
    accentColor: 'violet',
    source: '@animateicons/angular/lucide',
    animateIcon: Palette,
    durationMultiplier: 0.45,
    aliases: ['colorstudio'],
  },
  {
    toolId: 'color-studio/color-picker',
    displayName: 'Color Picker',
    category: 'Design',
    baseIcon: 'Pipette',
    compositionType: 'single',
    accentColor: 'rose',
    source: '@animateicons/angular/lucide',
    animateIcon: Pipette,
    durationMultiplier: 0.50,
    isSubTool: true,
    parentToolId: 'color-studio',
    aliases: ['color-studio:picker'],
  },
  {
    toolId: 'color-studio/image-extractor',
    displayName: 'Image Extractor',
    category: 'Design',
    baseIcon: 'Crop',
    overlayIcon: 'Droplet',
    compositionType: 'combined',
    accentColor: 'orange',
    source: 'composed-svg',
    composedComponent: ImageExtractorIconComponent,
    isSubTool: true,
    parentToolId: 'color-studio',
    aliases: ['color-studio:extractor'],
  },
  {
    toolId: 'color-studio/gradient-generator',
    displayName: 'Gradient Generator',
    category: 'Design',
    baseIcon: 'Blend',
    compositionType: 'single',
    accentColor: 'violet',
    source: '@animateicons/angular/lucide',
    animateIcon: Blend,
    durationMultiplier: 0.50,
    isSubTool: true,
    parentToolId: 'color-studio',
    aliases: ['color-studio:gradient'],
  },
  {
    toolId: 'color-studio/contrast-checker',
    displayName: 'Contrast Checker',
    category: 'Design',
    baseIcon: 'Contrast',
    compositionType: 'single',
    accentColor: 'green',
    source: '@animateicons/angular/lucide',
    animateIcon: Contrast,
    durationMultiplier: 0.45,
    isSubTool: true,
    parentToolId: 'color-studio',
    aliases: ['color-studio:contrast'],
  },
  {
    toolId: 'color-studio/palette-generator',
    displayName: 'Palette Generator',
    category: 'Design',
    baseIcon: 'Rainbow',
    compositionType: 'single',
    accentColor: 'amber',
    source: '@animateicons/angular/lucide',
    animateIcon: Rainbow,
    durationMultiplier: 0.47,
    isSubTool: true,
    parentToolId: 'color-studio',
    aliases: ['color-studio:palette'],
  },
  {
    toolId: 'color-studio/vision-simulator',
    displayName: 'Vision Simulator',
    category: 'Design',
    baseIcon: 'Eye',
    compositionType: 'single',
    accentColor: 'blue',
    source: '@animateicons/angular/lucide',
    animateIcon: Eye,
    durationMultiplier: 0.40,
    isSubTool: true,
    parentToolId: 'color-studio',
    aliases: ['color-studio:simulator'],
  },
  {
    toolId: 'background-remover',
    displayName: 'Background Remover',
    category: 'Design',
    baseIcon: 'Layers',
    compositionType: 'single',
    accentColor: 'blue',
    source: '@animateicons/angular/lucide',
    animateIcon: Layers,
    durationMultiplier: 0.45,
    aliases: ['remove-bg'],
  },
  {
    toolId: 'watermark-remover',
    displayName: 'Watermark Remover',
    category: 'Design',
    baseIcon: 'Eraser',
    compositionType: 'single',
    accentColor: 'teal',
    source: '@animateicons/angular/lucide',
    animateIcon: Eraser,
    durationMultiplier: 0.50,
    aliases: ['watermark'],
  },
  {
    toolId: 'passport-photo',
    displayName: 'Passport & ID Photo Resizer',
    category: 'Design',
    baseIcon: 'Passport',
    compositionType: 'single',
    accentColor: 'red',
    source: '@animateicons/angular/huge',
    animateIcon: Passport,
    durationMultiplier: 0.70,
    aliases: ['passport', 'passport-resizer'],
  },

  // ── Diagnostics ──────────────────────────────────────────────
  {
    toolId: 'device-studio',
    displayName: 'Device Studio',
    category: 'Diagnostics',
    baseIcon: 'MonitorSmartphone',
    compositionType: 'single',
    accentColor: 'amber',
    source: '@animateicons/angular/lucide',
    animateIcon: MonitorSmartphone,
    durationMultiplier: 0.50,
    aliases: ['devicestudio'],
  },
  {
    toolId: 'device-studio/webcam',
    displayName: 'Webcam Test',
    category: 'Diagnostics',
    baseIcon: 'Webcam',
    compositionType: 'single',
    accentColor: 'red',
    source: '@animateicons/angular/lucide',
    animateIcon: Webcam,
    durationMultiplier: 0.45,
    isSubTool: true,
    parentToolId: 'device-studio',
    aliases: ['device-studio:webcam'],
  },
  {
    toolId: 'device-studio/microphone',
    displayName: 'Microphone Test',
    category: 'Diagnostics',
    baseIcon: 'Mic',
    compositionType: 'single',
    accentColor: 'orange',
    source: '@animateicons/angular/lucide',
    animateIcon: Mic,
    durationMultiplier: 0.50,
    isSubTool: true,
    parentToolId: 'device-studio',
    aliases: ['device-studio:microphone'],
  },
  {
    toolId: 'device-studio/speaker',
    displayName: 'Speaker & Audio',
    category: 'Diagnostics',
    baseIcon: 'AudioLines',
    compositionType: 'single',
    accentColor: 'teal',
    source: '@animateicons/angular/lucide',
    animateIcon: AudioLines,
    durationMultiplier: 0.42,
    isSubTool: true,
    parentToolId: 'device-studio',
    aliases: ['device-studio:speaker'],
  },
  {
    toolId: 'device-studio/speed',
    displayName: 'Internet Speed',
    category: 'Diagnostics',
    baseIcon: 'Gauge',
    compositionType: 'single',
    accentColor: 'amber',
    source: '@animateicons/angular/lucide',
    animateIcon: Gauge,
    durationMultiplier: 0.40,
    isSubTool: true,
    parentToolId: 'device-studio',
    aliases: ['device-studio:speed'],
  },
  {
    toolId: 'device-studio/ip',
    displayName: 'Public IP Lookup',
    category: 'Diagnostics',
    baseIcon: 'Globe',
    compositionType: 'single',
    accentColor: 'blue',
    source: '@animateicons/angular/lucide',
    animateIcon: Globe,
    durationMultiplier: 0.40,
    isSubTool: true,
    parentToolId: 'device-studio',
    aliases: ['device-studio:ip'],
  },
  {
    toolId: 'device-studio/screen',
    displayName: 'Screen Sharing',
    category: 'Diagnostics',
    baseIcon: 'ScreenShare',
    compositionType: 'single',
    accentColor: 'violet',
    source: '@animateicons/angular/lucide',
    animateIcon: ScreenShare,
    durationMultiplier: 0.58,
    isSubTool: true,
    parentToolId: 'device-studio',
    aliases: ['device-studio:screen'],
  },
  {
    toolId: 'device-studio/history',
    displayName: 'Diagnostic History & Reports',
    category: 'Diagnostics',
    baseIcon: 'History',
    compositionType: 'single',
    accentColor: 'amber',
    source: '@animateicons/angular/lucide',
    animateIcon: History,
    durationMultiplier: 0.40,
    isSubTool: true,
    parentToolId: 'device-studio',
    aliases: ['device-studio:history'],
  },

  // ── Security ─────────────────────────────────────────────────
  {
    toolId: 'photo-metadata',
    displayName: 'Photo Metadata Viewer & Remover',
    category: 'Security',
    baseIcon: 'BookImage',
    compositionType: 'single',
    accentColor: 'orange',
    source: 'ng-animated-icons',
    composedComponent: PhotoMetadataIconComponent,
    aliases: ['photo-metadata-viewer', 'metadata-remover', 'exif-remover'],
  },
  {
    toolId: 'translate-files',
    displayName: 'Translate Files',
    category: 'Utilities',
    baseIcon: 'Languages',
    compositionType: 'single',
    accentColor: 'blue',
    source: 'ng-animated-icons',
    composedComponent: TranslateFilesIconComponent,
    aliases: ['file-translator'],
  },
  {
    toolId: 'resume-builder',
    displayName: 'Resume Builder',
    category: 'Utilities',
    baseIcon: 'FileUser',
    compositionType: 'single',
    accentColor: 'blue',
    source: 'ng-animated-icons',
    composedComponent: ResumeBuilderIconComponent,
    aliases: ['resume', 'ats-resume-builder'],
  },
  {
    toolId: 'resume-checker',
    displayName: 'Resume ATS Checker',
    category: 'Utilities',
    baseIcon: 'FileCheck',
    compositionType: 'single',
    accentColor: 'teal',
    source: 'composed-svg',
    composedComponent: ResumeCheckerIconComponent,
    aliases: ['ats-checker', 'resume-ats-checker'],
  },
];

export const TOOL_ICON_MAP: Readonly<Record<string, ToolIconEntry>> = (() => {
  const map: Record<string, ToolIconEntry> = {};
  for (const entry of TOOL_ICON_ENTRIES) {
    map[entry.toolId.toLowerCase()] = entry;
    if (entry.aliases) {
      for (const alias of entry.aliases) {
        map[alias.toLowerCase()] = entry;
      }
    }
  }
  return map;
})();

export function resolveToolIconEntry(toolIdOrSlug: string | null | undefined): ToolIconEntry | null {
  if (!toolIdOrSlug) return null;
  const key = toolIdOrSlug.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  return TOOL_ICON_MAP[key] ?? null;
}

export function getCategoryAccent(
  categoryOrToolId: string | null | undefined,
  mode: 'light' | 'dark' = 'light'
) {
  const entry = resolveToolIconEntry(categoryOrToolId);
  if (entry) {
    const palette = DOMAIN_SOLID_PALETTES[entry.accentColor];
    if (palette) {
      return mode === 'dark' ? palette.dark : palette.light;
    }
  }

  const resolvedCategory: ToolIconCategory =
    entry?.category ??
    ((categoryOrToolId &&
      (['Utilities', 'Developer', 'Design', 'Diagnostics', 'Security'].find(
        c => c.toLowerCase() === categoryOrToolId.trim().toLowerCase()
      ) as ToolIconCategory | undefined)) ||
      'Utilities');

  const palette = CATEGORY_ACCENTS[resolvedCategory];
  return mode === 'dark' ? palette.dark : palette.light;
}

export interface ToolIconDuplicateReport {
  duplicateBaseIcons: Array<{ baseIcon: string; toolIds: string[] }>;
  duplicateCombinations: Array<{ combination: string; toolIds: string[] }>;
}

/** Verifies every tool and sub-tool uses a unique baseIcon and a unique (baseIcon, overlayIcon) combination. */
export function findDuplicateToolIcons(
  entries: readonly ToolIconEntry[] = TOOL_ICON_ENTRIES
): ToolIconDuplicateReport {
  const byBase = new Map<string, string[]>();
  const byCombo = new Map<string, string[]>();

  for (const entry of entries) {
    const baseKey = entry.baseIcon.trim().toLowerCase();
    byBase.set(baseKey, [...(byBase.get(baseKey) ?? []), entry.toolId]);

    const comboKey = entry.overlayIcon
      ? `${baseKey}+${entry.overlayIcon.trim().toLowerCase()}`
      : baseKey;
    byCombo.set(comboKey, [...(byCombo.get(comboKey) ?? []), entry.toolId]);
  }

  return {
    duplicateBaseIcons: Array.from(byBase.entries())
      .filter(([, ids]) => ids.length > 1)
      .map(([baseIcon, toolIds]) => ({ baseIcon, toolIds })),
    duplicateCombinations: Array.from(byCombo.entries())
      .filter(([, ids]) => ids.length > 1)
      .map(([combination, toolIds]) => ({ combination, toolIds })),
  };
}
