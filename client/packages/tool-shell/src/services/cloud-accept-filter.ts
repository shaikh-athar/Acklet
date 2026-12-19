import { InjectionToken } from '@angular/core';

export type CloudProviderId = 'google' | 'dropbox' | 'onedrive';
export type CloudImportSourceId = CloudProviderId | 'local';
export type CloudConnectionStatus = 'CONNECTED' | 'EXPIRED' | 'RECONNECT_REQUIRED' | 'DISCONNECTED';

export interface UnifiedCloudAccount {
  id: string;
  provider: CloudProviderId;
  providerAccountId: string;
  email: string;
  displayName?: string;
  name?: string;
  avatarUrl?: string;
  status: CloudConnectionStatus;
  connected: boolean;
  needsReconnect?: boolean;
  active: boolean;
  isTemporary?: boolean;
  tokenExpiry?: string;
  updatedAt?: string;
}

export interface UnifiedProviderAccountsSnapshot {
  provider: CloudProviderId;
  label: string;
  configured: boolean;
  activeAccountId: string | null;
  accounts: UnifiedCloudAccount[];
}

export interface UnifiedAccountsResponse {
  providers: {
    google: UnifiedProviderAccountsSnapshot;
    dropbox: UnifiedProviderAccountsSnapshot;
    onedrive: UnifiedProviderAccountsSnapshot;
  };
  signedInWithGoogle?: boolean;
}

export interface CloudAccountInfo {
  id?: string;
  providerAccountId?: string;
  sub?: string;
  email: string;
  name?: string;
  avatarUrl?: string;
  status?: CloudConnectionStatus;
  connected: boolean;
  needsConsent?: boolean;
  needsReconnect?: boolean;
  isDefault?: boolean;
  isTemporary?: boolean;
  active?: boolean;
  expiresAt?: string;
}

export interface CloudAccountsState {
  configured: boolean;
  signedInWithGoogle?: boolean;
  activeSource: 'primary' | 'temporary' | 'none';
  primary: CloudAccountInfo | null;
  temporary: CloudAccountInfo | null;
}

export interface CloudPickerEntry {
  id: string;
  name: string;
  isFolder: boolean;
  mimeType: string;
  size: number;
  modifiedTime?: string;
  path?: string;
  iconLink?: string;
  thumbnailLink?: string;
}

export interface CloudPickerBreadcrumb {
  id: string;
  label: string;
  path?: string;
}

export interface CloudPickerError {
  code?: string;
  message: string;
  needsReauth?: boolean;
  retryAfterSeconds?: number;
}

/**
 * Provides the signed-in Acklet JWT access token to cloud storage services
 * when the user is authenticated (omitting local placeholder demo tokens so
 * anonymous visitors remain isolated to ACKLET_CLOUD_SESSION cookies).
 */
export const CLOUD_AUTH_TOKEN_PROVIDER = new InjectionToken<() => string | null>(
  'CLOUD_AUTH_TOKEN_PROVIDER'
);

let cachedStandaloneJwt: string | null = null;
let standaloneRefreshPromise: Promise<string | null> | null = null;

async function resolveBearerToken(getToken: (() => string | null) | null | undefined): Promise<string | null> {
  const direct = getToken?.();
  if (direct && direct !== 'demo_dev_access_token') {
    cachedStandaloneJwt = direct;
    return direct;
  }
  if (typeof localStorage !== 'undefined' && localStorage.getItem('acklet_session_active') === '1') {
    if (cachedStandaloneJwt) return cachedStandaloneJwt;
    if (!standaloneRefreshPromise && typeof fetch === 'function') {
      standaloneRefreshPromise = fetch('/api/v1/auth/refresh', {
        method: 'POST',
        credentials: 'include'
      })
        .then(async (resp) => {
          if (!resp.ok) {
            localStorage.removeItem('acklet_session_active');
            return null;
          }
          const payload = (await resp.json().catch(() => null)) as { data?: { accessToken?: string } } | null;
          const refreshed = payload?.data?.accessToken || null;
          cachedStandaloneJwt = refreshed;
          return refreshed;
        })
        .catch(() => null)
        .finally(() => {
          standaloneRefreshPromise = null;
        });
    }
    if (standaloneRefreshPromise) {
      return standaloneRefreshPromise;
    }
  } else {
    cachedStandaloneJwt = null;
  }
  return null;
}

export async function buildCloudFetchInitAsync(
  getToken: (() => string | null) | null | undefined,
  init: RequestInit = {}
): Promise<RequestInit> {
  const token = await resolveBearerToken(getToken);
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return {
    ...init,
    credentials: 'include',
    headers
  };
}

export function buildCloudFetchInit(
  getToken: (() => string | null) | null | undefined,
  init: RequestInit = {}
): RequestInit {
  const token = getToken?.();
  const headers = new Headers(init.headers || {});
  if (token && token !== 'demo_dev_access_token' && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return {
    ...init,
    credentials: 'include',
    headers
  };
}

export const EXTENSION_TO_MIME_MAP: Record<string, string[]> = {
  pdf: ['application/pdf'],
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  webp: ['image/webp'],
  gif: ['image/gif'],
  bmp: ['image/bmp'],
  svg: ['image/svg+xml'],
  tiff: ['image/tiff'],
  tif: ['image/tiff'],
  avif: ['image/avif'],
  heic: ['image/heic', 'image/heif'],
  heif: ['image/heif', 'image/heic'],
  ico: ['image/x-icon', 'image/vnd.microsoft.icon'],
  jxl: ['image/jxl'],
  mp3: ['audio/mpeg', 'audio/mp3'],
  wav: ['audio/wav', 'audio/x-wav', 'audio/vnd.wave'],
  m4a: ['audio/mp4', 'audio/x-m4a'],
  ogg: ['audio/ogg', 'application/ogg'],
  flac: ['audio/flac', 'audio/x-flac'],
  aac: ['audio/aac', 'audio/x-aac'],
  opus: ['audio/opus'],
  aiff: ['audio/aiff', 'audio/x-aiff'],
  webm: ['audio/webm', 'video/webm'],
  mp4: ['video/mp4'],
  json: ['application/json', 'text/json'],
  yaml: ['text/yaml', 'application/x-yaml', 'application/yaml'],
  yml: ['text/yaml', 'application/x-yaml', 'application/yaml'],
  xml: ['application/xml', 'text/xml'],
  csv: ['text/csv'],
  tsv: ['text/tab-separated-values', 'text/tsv'],
  toml: ['application/toml', 'text/plain'],
  txt: ['text/plain'],
  md: ['text/markdown', 'text/plain'],
  html: ['text/html'],
  rtf: ['application/rtf', 'text/rtf'],
  odt: ['application/vnd.oasis.opendocument.text'],
  ods: ['application/vnd.oasis.opendocument.spreadsheet'],
  odp: ['application/vnd.oasis.opendocument.presentation'],
  doc: ['application/msword'],
  docx: [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.google-apps.document'
  ],
  xls: ['application/vnd.ms-excel'],
  xlsx: [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.google-apps.spreadsheet'
  ],
  ppt: ['application/vnd.ms-powerpoint'],
  pptx: [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.google-apps.presentation'
  ],
  zip: ['application/zip', 'application/x-zip-compressed']
};

const WORKSPACE_MIME_COMPATIBILITY: Record<string, string[]> = {
  'application/vnd.google-apps.document': [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/pdf',
    'text/plain'
  ],
  'application/vnd.google-apps.spreadsheet': [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv'
  ],
  'application/vnd.google-apps.presentation': [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/pdf'
  ],
  'application/vnd.google-apps.drawing': ['image/png', 'image/svg+xml', 'application/pdf']
};

/**
 * Normalizes a mixed list of MIME types and/or extensions (e.g. `['image/*', 'application/pdf', '.png', 'jpg']`).
 */
export function normalizeAcceptTokens(tokens?: readonly string[]): string[] {
  if (!tokens || tokens.length === 0) return [];
  const out: string[] = [];
  for (const raw of tokens) {
    for (const part of String(raw || '').split(',')) {
      const clean = part.trim().toLowerCase();
      if (clean) out.push(clean);
    }
  }
  return Array.from(new Set(out));
}

export function isCloudEntryAccepted(
  entry: Pick<CloudPickerEntry, 'isFolder' | 'name' | 'mimeType'>,
  acceptList?: readonly string[]
): boolean {
  if (entry.isFolder) return true;
  const normalized = normalizeAcceptTokens(acceptList);
  if (normalized.length === 0) return true;

  const dotIdx = entry.name.lastIndexOf('.');
  const fileExt = dotIdx >= 0 ? entry.name.slice(dotIdx + 1).toLowerCase() : '';
  const entryMime = (entry.mimeType || '').toLowerCase();
  const mappedMimes = fileExt ? (EXTENSION_TO_MIME_MAP[fileExt] || []) : [];
  const workspaceExportMimes = entryMime ? (WORKSPACE_MIME_COMPATIBILITY[entryMime] || []) : [];
  const candidateMimes = Array.from(new Set([entryMime, ...mappedMimes, ...workspaceExportMimes].filter(Boolean)));

  for (const filter of normalized) {
    if (filter.includes('/')) {
      // MIME pattern e.g. 'image/*' or exact MIME
      if (filter.endsWith('/*')) {
        const prefix = filter.slice(0, -1); // e.g. 'image/'
        if (candidateMimes.some((m) => m.startsWith(prefix))) {
          return true;
        }
      } else if (candidateMimes.includes(filter)) {
        return true;
      }
      // Also match if filter MIME maps to fileExt
      if (fileExt && (EXTENSION_TO_MIME_MAP[fileExt] || []).includes(filter)) {
        return true;
      }
    } else {
      const cleanExt = filter.replace(/^\./, '');
      if (fileExt && fileExt === cleanExt) {
        return true;
      }
      const allowedMimes = EXTENSION_TO_MIME_MAP[cleanExt] || [];
      if (entryMime && allowedMimes.includes(entryMime)) {
        return true;
      }
    }
  }
  return false;
}

export function formatAcceptSummary(acceptList?: readonly string[]): string {
  const normalized = normalizeAcceptTokens(acceptList);
  if (normalized.length === 0) return 'all files';
  const labels = normalized.map((t) => {
    if (t.endsWith('/*')) return t.replace('/*', '').toUpperCase();
    if (t === 'application/pdf') return 'PDF';
    if (t.startsWith('image/')) return t.slice(6).toUpperCase();
    if (t.startsWith('audio/')) return t.slice(6).toUpperCase();
    if (t.includes('/')) {
      const matched = Object.entries(EXTENSION_TO_MIME_MAP).find(([, mimes]) => mimes.includes(t));
      return matched ? `.${matched[0]}` : t;
    }
    return `.${t.replace(/^\./, '')}`;
  });
  const unique = Array.from(new Set(labels));
  return unique.length <= 5 ? unique.join(', ') : `${unique.slice(0, 4).join(', ')} +${unique.length - 4} more`;
}

export function computeAccountInitials(name?: string | null, email?: string | null): string {
  const cleanName = (name || '').trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanEmail = (email || '').trim();
  if (cleanEmail) {
    return cleanEmail.slice(0, 2).toUpperCase();
  }
  return '?';
}

export function inferMimeFromFilename(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx < 0) return 'application/octet-stream';
  const ext = name.slice(idx + 1).toLowerCase();
  return EXTENSION_TO_MIME_MAP[ext]?.[0] || 'application/octet-stream';
}
