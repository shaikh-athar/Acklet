import type { LanguageInfo } from '../models/translate.models';

export interface PartitionedDropdownLanguages {
  supported: LanguageInfo[];
  experimental: LanguageInfo[];
  allSorted: LanguageInfo[];
  hasHiddenRegional: boolean;
}

export interface DynamicPresetChip {
  id: string;
  label: string;
  title: string;
  targetLang: string;
}

function labelOf(lang: LanguageInfo): string {
  return (lang.displayName || lang.name || lang.code).trim();
}

function tierOf(lang: LanguageInfo): 'supported' | 'experimental' | 'unavailable' {
  if (lang.qualityTier === 'unavailable') return 'unavailable';
  if (lang.qualityTier === 'experimental' || lang.experimental) return 'experimental';
  return 'supported';
}

function isRegional(lang: LanguageInfo): boolean {
  return lang.regionScope === 'regional';
}

function matchesSearch(lang: LanguageInfo, query: string): boolean {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  return (
    labelOf(lang).toLowerCase().includes(q) ||
    (lang.nativeName || '').toLowerCase().includes(q) ||
    lang.code.toLowerCase().includes(q) ||
    (lang.iso639_3 || '').toLowerCase().includes(q)
  );
}

/**
 * Sorts languages with popular entries at the top, then alphabetical by display_name.
 */
export function compareLanguagesForDropdown(a: LanguageInfo, b: LanguageInfo): number {
  return labelOf(a).localeCompare(labelOf(b), 'en', { sensitivity: 'base' });
}

/**
 * Quick chips: popular, supported, global entries excluding the currently active source language.
 */
export function getQuickChipLanguages(
  languages: LanguageInfo[],
  excludeCode?: string | null
): LanguageInfo[] {
  const excluded = (excludeCode || '').trim().toLowerCase();
  return languages.filter(
    (l) =>
      l.popular &&
      !isRegional(l) &&
      tierOf(l) === 'supported' &&
      l.code.toLowerCase() !== excluded
  );
}

/**
 * Filters & partitions dropdown options:
 * - Excludes `unavailable`
 * - Hides `regional` unless `showRegional` is enabled
 * - Puts popular-first alphabetically sorted supported global languages in `supported`
 * - Places `experimental` languages in a separate group sorted alphabetically
 */
export function partitionDropdownLanguages(
  languages: LanguageInfo[],
  options: {
    excludeCode?: string | null;
    searchQuery?: string;
    showRegional?: boolean;
  } = {}
): PartitionedDropdownLanguages {
  const excluded = (options.excludeCode || '').trim().toLowerCase();
  const q = options.searchQuery || '';
  const showRegional = Boolean(options.showRegional);

  let hasHiddenRegional = false;
  const supported: LanguageInfo[] = [];
  const experimental: LanguageInfo[] = [];

  for (const lang of languages) {
    if (lang.code.toLowerCase() === excluded) continue;
    const tier = tierOf(lang);
    if (tier === 'unavailable') continue;

    if (isRegional(lang) && !showRegional) {
      hasHiddenRegional = true;
      continue;
    }
    if (!matchesSearch(lang, q)) continue;

    if (tier === 'experimental') {
      experimental.push(lang);
    } else {
      supported.push(lang);
    }
  }

  supported.sort(compareLanguagesForDropdown);
  experimental.sort(compareLanguagesForDropdown);
  const allSorted = [...supported, ...experimental].sort(compareLanguagesForDropdown);
  return { supported, experimental, allSorted, hasHiddenRegional };
}

/**
 * Builds Landing preset chip rows dynamically from popular supported global registry entries.
 */
export function buildLandingChipGroups(
  languages: LanguageInfo[],
  groupSize = 6
): DynamicPresetChip[][] {
  const popular = getQuickChipLanguages(languages, null);
  const chips: DynamicPresetChip[] = popular.map((l) => {
    const name = labelOf(l);
    return {
      id: `to-${l.code}`,
      label: `To ${name}`,
      title: `Translate document to ${name}${l.rtl ? ' (RTL)' : ''}`,
      targetLang: l.code,
    };
  });
  const rows: DynamicPresetChip[][] = [];
  for (let i = 0; i < chips.length; i += Math.max(1, groupSize)) {
    rows.push(chips.slice(i, i + Math.max(1, groupSize)));
  }
  return rows;
}
