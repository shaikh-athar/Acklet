// apps/tool-file-converter/src/config/platform-registry.config.ts
import { TS_ICON_MAP } from '@acklet/tool-shell';
import { PlatformAppId, PlatformProvider } from '../converter.models';

export interface PlatformAppSpec {
  id: PlatformAppId;
  provider: PlatformProvider;
  label: string;
  iconKey: string;
}

export const PLATFORM_APP_CATALOG: Record<PlatformAppId, PlatformAppSpec> = {
  gdocs: {
    id: 'gdocs',
    provider: 'google',
    label: 'Open in Google Docs',
    iconKey: 'google-docs'
  },
  msword: {
    id: 'msword',
    provider: 'microsoft',
    label: 'Open in Word Online',
    iconKey: 'microsoft-word'
  },
  gsheets: {
    id: 'gsheets',
    provider: 'google',
    label: 'Open in Google Sheets',
    iconKey: 'google-sheet'
  },
  msexcel: {
    id: 'msexcel',
    provider: 'microsoft',
    label: 'Open in Excel Online',
    iconKey: 'microsoft-excel'
  },
  gslides: {
    id: 'gslides',
    provider: 'google',
    label: 'Open in Google Slides',
    iconKey: 'google-slides'
  },
  msppt: {
    id: 'msppt',
    provider: 'microsoft',
    label: 'Open in PowerPoint Online',
    iconKey: 'microsoft-powerpoint'
  }
};

/**
 * Single source of truth mapping output file formats to compatible online platforms.
 */
export const FORMAT_COMPATIBLE_PLATFORMS: Readonly<Record<string, readonly PlatformAppId[]>> = {
  docx: ['gdocs', 'msword'],
  doc: ['gdocs', 'msword'],
  odt: ['gdocs', 'msword'],
  rtf: ['gdocs', 'msword'],
  xlsx: ['gsheets', 'msexcel'],
  xls: ['gsheets', 'msexcel'],
  ods: ['gsheets', 'msexcel'],
  csv: ['gsheets', 'msexcel'],
  tsv: ['gsheets', 'msexcel'],
  pptx: ['gslides', 'msppt'],
  ppt: ['gslides', 'msppt'],
  odp: ['gslides', 'msppt'],
  pdf: ['gdocs']
};

export function resolvePlatformIconKey(iconKey: string): string {
  return TS_ICON_MAP[iconKey] ? iconKey : 'external-link';
}

export function getCompatiblePlatformApps(format?: string): PlatformAppSpec[] {
  const fmt = (format || '').toLowerCase().trim();
  const ids = FORMAT_COMPATIBLE_PLATFORMS[fmt];
  if (!ids || ids.length === 0) return [];
  return ids.map(id => PLATFORM_APP_CATALOG[id]);
}
