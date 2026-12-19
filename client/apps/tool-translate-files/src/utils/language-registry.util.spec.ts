import { describe, expect, it } from 'vitest';
import { LanguageInfo } from '../models/translate.models';
import {
  compareLanguagesForDropdown,
  getQuickChipLanguages,
  partitionDropdownLanguages,
} from './language-registry.util';

const SAMPLE_REGISTRY: LanguageInfo[] = [
  {
    code: 'zh-Hans',
    name: 'Chinese (Simplified)',
    displayName: 'Chinese (Simplified)',
    nativeName: '简体中文',
    script: 'CJK',
    rtl: false,
    popular: false,
    qualityTier: 'supported',
  },
  {
    code: 'hi',
    name: 'Hindi',
    displayName: 'Hindi',
    nativeName: 'हिन्दी',
    script: 'DEVANAGARI',
    rtl: false,
    popular: true,
    qualityTier: 'supported',
  },
  {
    code: 'ar',
    name: 'Arabic',
    displayName: 'Arabic',
    nativeName: 'العربية',
    script: 'ARABIC',
    rtl: true,
    popular: true,
    qualityTier: 'supported',
  },
  {
    code: 'th',
    name: 'Thai',
    displayName: 'Thai',
    nativeName: 'ไทย',
    script: 'THAI',
    rtl: false,
    popular: false,
    qualityTier: 'experimental',
    experimental: true,
  },
  {
    code: 'en',
    name: 'English',
    displayName: 'English',
    nativeName: 'English',
    script: 'LATIN',
    rtl: false,
    popular: true,
    qualityTier: 'supported',
  },
  {
    code: 'gu',
    name: 'Gujarati',
    displayName: 'Gujarati',
    nativeName: 'ગુજરાતી',
    script: 'GUJARATI',
    rtl: false,
    popular: true,
    qualityTier: 'supported',
  },
  {
    code: 'xx-fail',
    name: 'Broken Lang',
    displayName: 'Broken Lang',
    nativeName: 'Broken',
    script: 'LATIN',
    rtl: false,
    popular: false,
    qualityTier: 'unavailable',
  },
];

describe('language-registry STEP 7 dropdown & quick chips rules', () => {
  it('sorts dropdown strictly A to Z without hoisting popular languages to the top', () => {
    const partitioned = partitionDropdownLanguages(SAMPLE_REGISTRY);
    const names = partitioned.allSorted.map((l) => l.displayName || l.name);
    expect(names).toEqual(['Arabic', 'Chinese (Simplified)', 'English', 'Gujarati', 'Hindi', 'Thai']);
    expect(names).not.toContain('Broken Lang');
  });

  it('quick chips show only popular supported languages', () => {
    const chips = getQuickChipLanguages(SAMPLE_REGISTRY);
    expect(chips.map((c) => c.code)).toEqual(['hi', 'ar', 'en', 'gu']);
    expect(chips.some((c) => c.code === 'th')).toBe(false);
    expect(chips.some((c) => c.code === 'xx-fail')).toBe(false);
  });

  it('compareLanguagesForDropdown is strictly alphabetical regardless of popular flag', () => {
    const sorted = [...SAMPLE_REGISTRY].sort(compareLanguagesForDropdown);
    expect(sorted[0].code).toBe('ar');
    expect(sorted[1].code).toBe('xx-fail');
    expect(sorted[2].code).toBe('zh-Hans');
  });
});
