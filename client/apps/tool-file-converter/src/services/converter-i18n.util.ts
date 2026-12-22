import enDict from '../../../../public/assets/i18n/en.json';

export interface ConverterI18nBridge {
  t(key: string, params?: Record<string, string | number>): string;
  plural(count: number, keyPrefix: string, params?: Record<string, string | number>): string;
  getArray<T = unknown>(key: string): readonly T[];
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
}

let activeBridge: ConverterI18nBridge | null = null;

export function registerConverterI18n(bridge: ConverterI18nBridge | null | undefined): void {
  activeBridge = bridge ?? null;
}

export function getConverterI18n(): ConverterI18nBridge | null {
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
 * Resolves an i18n key through the active ToolI18nService bridge,
 * falling back cleanly to en.json so pure Vitest specs remain HTTP/JIT-free.
 */
export function tfc(
  i18n: ConverterI18nBridge | null | undefined,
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

export function tfcPlural(
  i18n: ConverterI18nBridge | null | undefined,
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

export function tfcArray<T = unknown>(
  i18n: ConverterI18nBridge | null | undefined,
  key: string
): readonly T[] {
  const bridge = i18n ?? activeBridge;
  if (bridge) {
    return bridge.getArray<T>(key);
  }
  const resolved = resolvePath(enDict, key);
  return Array.isArray(resolved) ? (resolved as readonly T[]) : [];
}

export function tfcNum(
  i18n: ConverterI18nBridge | null | undefined,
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

export function formatConverterBytes(
  bytes: number,
  i18n?: ConverterI18nBridge | null,
  zeroDecimalsForBytes = true
): string {
  const bridge = i18n ?? activeBridge;
  if (!bytes || bytes <= 0) {
    return `${tfcNum(bridge, 0)} ${tfc(bridge, 'common.units.b')}`;
  }
  const k = 1024;
  const unitKeys = ['common.units.b', 'common.units.kb', 'common.units.mb', 'common.units.gb'] as const;
  const i = Math.min(unitKeys.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const val = bytes / Math.pow(k, i);
  const decimals = i === 0 && zeroDecimalsForBytes ? 0 : 1;
  const numStr = bridge
    ? bridge.formatNumber(val, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : val.toFixed(decimals);
  return `${numStr} ${tfc(bridge, unitKeys[i])}`;
}
