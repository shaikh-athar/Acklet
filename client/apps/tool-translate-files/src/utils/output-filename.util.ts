import type { LanguageInfo } from '../models/translate.models';

const RESERVED_CHARS = /[<>:"|?*\x00-\x1F]/;
const WINDOWS_RESERVED_BASES = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

export interface ParsedOutputFileName {
  base: string;
  extension: string; // locked file extension (e.g. ".pdf", ".md")
}

export interface OutputBaseNameValidation {
  valid: boolean;
  base: string;
  extension: string;
  fullName: string;
  error?: string;
}

/**
 * Formats an underscore filename suffix using the registry's `iso639_3` tag
 * plus any BCP-47 region/script subtag (e.g. hin, eng, zho_Hans, por_BR).
 */
export function formatLanguageFileTag(code: string, registry: LanguageInfo[] = []): string {
  const raw = (code || 'out').trim();
  const normalizedBcp = raw.toLowerCase().replace(/_/g, '-');
  const match =
    registry.find((l) => l.code.toLowerCase() === normalizedBcp) ??
    registry.find((l) => l.code.toLowerCase() === normalizedBcp.split('-')[0]);

  const canonical = match?.code ?? raw;
  const cleaned = canonical.replace(/-/g, '_');
  const idx = cleaned.indexOf('_');
  if (idx > 0 && idx < cleaned.length - 1) {
    const primary = match?.iso639_3 ?? cleaned.slice(0, idx).toLowerCase();
    const sub = cleaned.slice(idx + 1);
    if (sub.length === 2) {
      return `${primary}_${sub.toUpperCase()}`;
    }
    return `${primary}_${sub.charAt(0).toUpperCase()}${sub.slice(1).toLowerCase()}`;
  }
  return match?.iso639_3 ?? cleaned.toLowerCase();
}

export function parseOutputFileName(fileName: string): ParsedOutputFileName {
  const safe = (fileName || 'translated-file').trim();
  const lastDot = safe.lastIndexOf('.');

  if (lastDot > 0 && lastDot < safe.length - 1) {
    return {
      base: safe.slice(0, lastDot),
      extension: safe.slice(lastDot),
    };
  }
  return { base: safe, extension: '' };
}

export function validateOutputBaseName(
  candidateBase: string,
  defaultFullName: string
): OutputBaseNameValidation {
  const parsed = parseOutputFileName(defaultFullName);
  const raw = candidateBase ?? '';
  const trimmed = raw.trim();

  if (!trimmed) {
    return {
      valid: false,
      base: parsed.base,
      extension: parsed.extension,
      fullName: defaultFullName,
      error: `File name cannot be empty — reverted to ${defaultFullName}.`,
    };
  }

  if (
    raw.includes('/') ||
    raw.includes('\\') ||
    trimmed.includes('..') ||
    RESERVED_CHARS.test(trimmed) ||
    WINDOWS_RESERVED_BASES.test(trimmed) ||
    trimmed === '.'
  ) {
    return {
      valid: false,
      base: parsed.base,
      extension: parsed.extension,
      fullName: defaultFullName,
      error: `Invalid characters in file name — reverted to ${defaultFullName}.`,
    };
  }

  return {
    valid: true,
    base: trimmed,
    extension: parsed.extension,
    fullName: `${trimmed}${parsed.extension}`,
  };
}
