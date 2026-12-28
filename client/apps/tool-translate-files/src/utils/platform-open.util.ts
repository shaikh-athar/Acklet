export type TranslatePlatformAppId = 'gdocs' | 'gsheets' | 'gslides';
export type TranslatePlatformProvider = 'google';
export type TranslatePlatformButtonState =
  | 'idle'
  | 'preparing'
  | 'uploading'
  | 'ready_to_launch'
  | 'opening'
  | 'opened'
  | 'failed';

export interface TranslatePlatformSpec {
  id: TranslatePlatformAppId;
  provider: TranslatePlatformProvider;
  label: string;
  targetName: string;
  iconKey: string;
}

export interface TranslatePlatformStatusResponse {
  google: {
    configured: boolean;
    connected: boolean;
  };
}

export interface TranslatePlatformOpenResponse {
  needsAuth?: boolean;
  authUrl?: string;
  url?: string;
  outputSha256?: string;
  fileName?: string;
  sizeBytes?: number;
  message?: string;
}

/** Shared with File Converter so users only accept once across Acklet tools. */
export const PLATFORM_CONSENT_STORAGE_KEY = 'acklet_fc_platform_consent_v1';
export const PLATFORM_CONSENT_SESSION_KEY = 'acklet_fc_platform_consent';
export const PLATFORM_CONSENT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const TRANSLATE_PLATFORM_CATALOG: Record<TranslatePlatformAppId, TranslatePlatformSpec> = {
  gdocs: {
    id: 'gdocs',
    provider: 'google',
    label: 'Open in Google Docs',
    targetName: 'Google Docs',
    iconKey: 'google-docs',
  },
  gsheets: {
    id: 'gsheets',
    provider: 'google',
    label: 'Open in Google Sheets',
    targetName: 'Google Sheets',
    iconKey: 'google-sheet',
  },
  gslides: {
    id: 'gslides',
    provider: 'google',
    label: 'Open in Google Slides',
    targetName: 'Google Slides',
    iconKey: 'google-slides',
  },
};

/** Exact parity with File Converter's FORMAT_COMPATIBLE_PLATFORMS mapping. */
const FORMAT_TO_PLATFORM: Readonly<Record<string, TranslatePlatformAppId>> = {
  docx: 'gdocs',
  doc: 'gdocs',
  odt: 'gdocs',
  rtf: 'gdocs',
  xlsx: 'gsheets',
  xls: 'gsheets',
  ods: 'gsheets',
  csv: 'gsheets',
  tsv: 'gsheets',
  pptx: 'gslides',
  ppt: 'gslides',
  odp: 'gslides',
};

export function resolveCompatiblePlatform(formatOrExt?: string | null): TranslatePlatformSpec | null {
  const clean = (formatOrExt || '').toLowerCase().replace(/^\.+/, '').trim();
  const id = FORMAT_TO_PLATFORM[clean];
  return id ? TRANSLATE_PLATFORM_CATALOG[id] : null;
}

export function hasValidPlatformConsent(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage?.getItem(PLATFORM_CONSENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { expiresAt?: number };
      if (parsed?.expiresAt && parsed.expiresAt > Date.now()) {
        return true;
      }
      window.localStorage?.removeItem(PLATFORM_CONSENT_STORAGE_KEY);
    }
    return window.sessionStorage?.getItem(PLATFORM_CONSENT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function savePlatformConsent(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(
      PLATFORM_CONSENT_STORAGE_KEY,
      JSON.stringify({ expiresAt: Date.now() + PLATFORM_CONSENT_TTL_MS })
    );
  } catch {
    // ignore storage errors
  }
  try {
    window.sessionStorage?.setItem(PLATFORM_CONSENT_SESSION_KEY, '1');
  } catch {
    // ignore storage errors
  }
}
