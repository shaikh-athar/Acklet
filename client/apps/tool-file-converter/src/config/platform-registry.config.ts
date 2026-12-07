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
  gsheets: {
    id: 'gsheets',
    provider: 'google',
    label: 'Open in Google Sheets',
    iconKey: 'google-sheet'
  },
  gslides: {
    id: 'gslides',
    provider: 'google',
    label: 'Open in Google Slides',
    iconKey: 'google-slides'
  }
};

/**
 * Single source of truth mapping output file formats to compatible online platforms.
 */
export const FORMAT_COMPATIBLE_PLATFORMS: Readonly<Record<string, readonly PlatformAppId[]>> = {
  docx: ['gdocs'],
  doc: ['gdocs'],
  odt: ['gdocs'],
  rtf: ['gdocs'],
  xlsx: ['gsheets'],
  xls: ['gsheets'],
  ods: ['gsheets'],
  csv: ['gsheets'],
  tsv: ['gsheets'],
  pptx: ['gslides'],
  ppt: ['gslides'],
  odp: ['gslides']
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
