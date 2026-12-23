import enJson from '../../../../public/assets/i18n/en.json';

export type StaticTranslationDict = Record<string, unknown>;

let activeLocaleCode = 'en';
let activeIntlLocale = 'en-US';
let activeDictionary: StaticTranslationDict = enJson as unknown as StaticTranslationDict;

export function setActiveI18nState(
  localeCode: string,
  dictionary: StaticTranslationDict | undefined,
  intlLocale = 'en-US'
): void {
  activeLocaleCode = localeCode || 'en';
  activeIntlLocale = intlLocale || 'en-US';
  activeDictionary = dictionary ?? (enJson as unknown as StaticTranslationDict);
}

export function getActiveI18nLocale(): string {
  return activeLocaleCode;
}

export function getActiveIntlLocale(): string {
  return activeIntlLocale;
}

export function lookupI18nPath(root: StaticTranslationDict | undefined, key: string): unknown {
  if (!root || !key) return undefined;
  if (Object.prototype.hasOwnProperty.call(root, key)) {
    return root[key];
  }
  const parts = key.split('.');
  let cursor: unknown = root;
  for (const part of parts) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return cursor;
}

export function hasI18nKey(key: string): boolean {
  if (!key) return false;
  if (lookupI18nPath(activeDictionary, key) !== undefined) return true;
  return lookupI18nPath(enJson as unknown as StaticTranslationDict, key) !== undefined;
}

/**
 * Resolves a translation key synchronously using the active LanguageService state
 * with English fallback from bundled en.json. Safe for pure-TS services & configs.
 */
export function tKey(key: string, params?: Record<string, string | number>): string {
  if (!key) return '';
  let resolved = lookupI18nPath(activeDictionary, key);
  if (typeof resolved !== 'string') {
    resolved = lookupI18nPath(enJson as unknown as StaticTranslationDict, key);
  }
  const template = typeof resolved === 'string' ? resolved : key;
  if (!params) return template;
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, name: string) => {
    const val = params[name];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

export function tKeyArray<T = unknown>(key: string): readonly T[] {
  const resolved = lookupI18nPath(activeDictionary, key);
  if (Array.isArray(resolved)) return resolved as readonly T[];
  const enFallback = lookupI18nPath(enJson as unknown as StaticTranslationDict, key);
  return Array.isArray(enFallback) ? (enFallback as readonly T[]) : [];
}

export function formatLocaleNumber(value: number, options?: Intl.NumberFormatOptions): string {
  try {
    return new Intl.NumberFormat(activeIntlLocale, options).format(value);
  } catch {
    return String(value);
  }
}

export function formatLocaleDate(
  dateOrIso: Date | number | string,
  options?: Intl.DateTimeFormatOptions
): string {
  if (dateOrIso === null || dateOrIso === undefined || dateOrIso === '') return '';
  try {
    const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
    if (Number.isNaN(d.getTime())) return String(dateOrIso);
    return new Intl.DateTimeFormat(activeIntlLocale, options ?? { dateStyle: 'medium' }).format(d);
  } catch {
    return String(dateOrIso);
  }
}

export function formatLocaleBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return `${formatLocaleNumber(0)} ${tKey('common.units.b')}`;
  }
  const k = 1024;
  const units = ['common.units.b', 'common.units.kb', 'common.units.mb', 'common.units.gb'] as const;
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  const maxDigits = i === 0 ? 0 : decimals;
  return `${formatLocaleNumber(val, { maximumFractionDigits: maxDigits })} ${tKey(units[i])}`;
}
