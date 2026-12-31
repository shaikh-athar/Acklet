// apps/tool-compiler/src/config/compiler-i18n.util.ts
import type { ToolI18nService } from '@acklet/tool-shell';

/**
 * Translates a `compiler.ui.*` key via ToolI18nService with safe English fallback
 * when dictionaries have not loaded yet (e.g. unit tests).
 */
export function trCompiler(
  i18n: ToolI18nService | null | undefined,
  key: string,
  fallback: string,
  params?: Record<string, string | number>
): string {
  const fullKey = key.startsWith('compiler.') ? key : `compiler.ui.${key}`;
  if (i18n) {
    const translated = i18n.t(fullKey, params);
    if (translated && translated !== fullKey) {
      return translated;
    }
  }
  if (!params) return fallback;
  return fallback.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, name: string) => {
    const val = params[name];
    return val !== undefined && val !== null ? String(val) : '';
  });
}
