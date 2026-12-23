import enDict from '../../../../public/assets/i18n/en.json';

export interface CompressorI18nBridge {
  t(key: string, params?: Record<string, string | number>): string;
  plural(count: number, keyPrefix: string, params?: Record<string, string | number>): string;
  getArray<T = unknown>(key: string): readonly T[];
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
}

let activeBridge: CompressorI18nBridge | null = null;

export function registerCompressorI18n(bridge: CompressorI18nBridge | null | undefined): void {
  activeBridge = bridge ?? null;
}

export function getCompressorI18n(): CompressorI18nBridge | null {
  return activeBridge;
}

function resolvePath(root: unknown, key: string): unknown {
  if (!root || typeof root !== 'object' || !key) return undefined;
  let cursor: unknown = root;
  for (const part of key.split('.')) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor;
}

function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) => {
    const val = params[k];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

/**
 * Resolves an i18n key through the provided or active ToolI18nService bridge,
 * falling back cleanly to en.json without pulling Angular HTTP/JIT runtime into pure services.
 */
export function tc(
  i18n: CompressorI18nBridge | null | undefined,
  key: string,
  params?: Record<string, string | number>
): string {
  const bridge = i18n ?? activeBridge;
  if (bridge) {
    return bridge.t(key, params);
  }
  const resolved = resolvePath(enDict, key);
  return typeof resolved === 'string' ? interpolate(resolved, params) : key;
}

export function tcPlural(
  i18n: CompressorI18nBridge | null | undefined,
  count: number,
  keyPrefix: string,
  params?: Record<string, string | number>
): string {
  const bridge = i18n ?? activeBridge;
  if (bridge) {
    return bridge.plural(count, keyPrefix, params);
  }
  const suffix = count === 1 ? 'one' : 'other';
  const resolved = resolvePath(enDict, `${keyPrefix}_${suffix}`) ?? resolvePath(enDict, `${keyPrefix}_other`);
  const merged = { ...params, count: String(count) };
  return typeof resolved === 'string' ? interpolate(resolved, merged) : `${keyPrefix}_other`;
}

export function tcArray<T = unknown>(
  i18n: CompressorI18nBridge | null | undefined,
  key: string
): readonly T[] {
  const bridge = i18n ?? activeBridge;
  if (bridge) {
    return bridge.getArray<T>(key);
  }
  const resolved = resolvePath(enDict, key);
  return Array.isArray(resolved) ? (resolved as readonly T[]) : [];
}

export function tcNum(
  i18n: CompressorI18nBridge | null | undefined,
  value: number,
  options?: Intl.NumberFormatOptions
): string {
  const bridge = i18n ?? activeBridge;
  if (bridge) {
    return bridge.formatNumber(value, options);
  }
  return options?.maximumFractionDigits !== undefined
    ? value.toFixed(options.maximumFractionDigits)
    : String(value);
}

export function formatLocalizedBytes(
  bytes: number,
  i18n?: CompressorI18nBridge | null,
  compactThreshold = false
): string {
  const bridge = i18n ?? activeBridge;
  if (!bytes || bytes <= 0) {
    return `${tcNum(bridge, 0)} ${tc(bridge, 'common.units.b')}`;
  }
  const k = 1024;
  const unitKeys = ['common.units.b', 'common.units.kb', 'common.units.mb', 'common.units.gb'] as const;
  const i = Math.min(unitKeys.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  const decimals = i === 0 ? 0 : (compactThreshold && val >= 10 ? 0 : 1);
  const numStr = bridge
    ? bridge.formatNumber(val, {
        minimumFractionDigits: i === 0 ? 0 : (compactThreshold ? 0 : 1),
        maximumFractionDigits: decimals
      })
    : val.toFixed(decimals);
  return `${numStr} ${tc(bridge, unitKeys[i])}`;
}

export const DEVELOPER_PRESET_I18N_MAP: Record<string, string> = {
  website: 'website',
  blog: 'blog',
  ecommerce: 'ecommerce',
  social: 'social',
  thumbnails: 'thumbnails',
  retina: 'retina',
  'webp-lossy': 'webpLossy',
  'avif-photo': 'avifPhoto',
  'jpeg-standard': 'jpegStandard',
  'png-lossless': 'pngLossless',
  email: 'email',
  mobile: 'mobile',
  'reduce-50': 'reduce50',
  'reduce-70': 'reduce70',
  'under-100kb': 'under100kb',
  hero: 'hero',
  portfolio: 'portfolio',
  avatar: 'avatar',
};

export const SYSTEM_PROFILE_I18N_MAP: Record<string, { nameKey: string; descKey: string }> = {
  'system-web-balanced': {
    nameKey: 'image-compressor.profileModal.system.webBalancedName',
    descKey: 'image-compressor.profileModal.system.webBalancedDesc',
  },
  'system-ecommerce-hd': {
    nameKey: 'image-compressor.profileModal.system.ecommerceHdName',
    descKey: 'image-compressor.profileModal.system.ecommerceHdDesc',
  },
  'system-ultra-compressed': {
    nameKey: 'image-compressor.profileModal.system.ultraCompressedName',
    descKey: 'image-compressor.profileModal.system.ultraCompressedDesc',
  },
  'system-lossless-archival': {
    nameKey: 'image-compressor.profileModal.system.losslessArchivalName',
    descKey: 'image-compressor.profileModal.system.losslessArchivalDesc',
  },
  'system-social-opengraph': {
    nameKey: 'image-compressor.profileModal.system.socialOpengraphName',
    descKey: 'image-compressor.profileModal.system.socialOpengraphDesc',
  },
};

export function resolveDeveloperPresetLabel(
  i18n: CompressorI18nBridge | null | undefined,
  key: string,
  fallback: string
): string {
  const mapped = DEVELOPER_PRESET_I18N_MAP[key];
  if (!mapped) return fallback;
  const keyPath = `image-compressor.settings.developerPresets.${mapped}.label`;
  const val = tc(i18n, keyPath);
  return val !== keyPath ? val : fallback;
}

export function resolveDeveloperPresetDescription(
  i18n: CompressorI18nBridge | null | undefined,
  key: string,
  fallback: string
): string {
  const mapped = DEVELOPER_PRESET_I18N_MAP[key];
  if (!mapped) return fallback;
  const keyPath = `image-compressor.settings.developerPresets.${mapped}.description`;
  const val = tc(i18n, keyPath);
  return val !== keyPath ? val : fallback;
}

export function resolveSystemProfileName(
  i18n: CompressorI18nBridge | null | undefined,
  profile: { id: string; name: string }
): string {
  const mapped = SYSTEM_PROFILE_I18N_MAP[profile.id];
  return mapped ? tc(i18n, mapped.nameKey) : profile.name;
}

export function resolveSystemProfileDescription(
  i18n: CompressorI18nBridge | null | undefined,
  profile: { id: string; description: string }
): string {
  const mapped = SYSTEM_PROFILE_I18N_MAP[profile.id];
  return mapped ? tc(i18n, mapped.descKey) : profile.description;
}
