export type SupportedLocale =
  | 'en'
  | 'es'
  | 'fr'
  | 'de'
  | 'it'
  | 'pt'
  | 'ja'
  | 'ru'
  | 'ko'
  | 'zh-CN'
  | 'zh-TW'
  | 'ar'
  | 'bg'
  | 'ca'
  | 'nl'
  | 'el'
  | 'hi'
  | 'id'
  | 'ms'
  | 'pl'
  | 'sv'
  | 'th'
  | 'tr'
  | 'uk'
  | 'vi'
  | 'sw';

export type TextDirection = 'ltr' | 'rtl';

export type FontStackKey =
  | 'latin'
  | 'devanagari'
  | 'arabic'
  | 'cyrillic'
  | 'greek'
  | 'cjk-jp'
  | 'cjk-kr'
  | 'cjk-sc'
  | 'cjk-tc'
  | 'thai';

export interface LanguageOption {
  readonly code: SupportedLocale;
  readonly name: string;
  readonly nativeName: string;
  readonly dir: TextDirection;
  readonly intlLocale: string;
  readonly fontStackKey: FontStackKey;
  readonly approved: boolean;
}

/**
 * Single configurable registry for all supported interface languages.
 * Adding another language requires adding an entry here, its locale JSON, and script font rule if needed.
 */
export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr', intlLocale: 'en-US', fontStackKey: 'latin', approved: true },
  { code: 'es', name: 'Spanish', nativeName: 'Español', dir: 'ltr', intlLocale: 'es-ES', fontStackKey: 'latin', approved: true },
  { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr', intlLocale: 'fr-FR', fontStackKey: 'latin', approved: true },
  { code: 'de', name: 'German', nativeName: 'Deutsch', dir: 'ltr', intlLocale: 'de-DE', fontStackKey: 'latin', approved: true },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', dir: 'ltr', intlLocale: 'it-IT', fontStackKey: 'latin', approved: true },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', dir: 'ltr', intlLocale: 'pt-PT', fontStackKey: 'latin', approved: true },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', dir: 'ltr', intlLocale: 'ja-JP', fontStackKey: 'cjk-jp', approved: true },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', dir: 'ltr', intlLocale: 'ru-RU', fontStackKey: 'cyrillic', approved: true },
  { code: 'ko', name: 'Korean', nativeName: '한국어', dir: 'ltr', intlLocale: 'ko-KR', fontStackKey: 'cjk-kr', approved: true },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '中文 (简体)', dir: 'ltr', intlLocale: 'zh-CN', fontStackKey: 'cjk-sc', approved: true },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '中文 (繁體)', dir: 'ltr', intlLocale: 'zh-TW', fontStackKey: 'cjk-tc', approved: true },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl', intlLocale: 'ar-SA', fontStackKey: 'arabic', approved: true },
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български', dir: 'ltr', intlLocale: 'bg-BG', fontStackKey: 'cyrillic', approved: true },
  { code: 'ca', name: 'Catalan', nativeName: 'Català', dir: 'ltr', intlLocale: 'ca-ES', fontStackKey: 'latin', approved: true },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', dir: 'ltr', intlLocale: 'nl-NL', fontStackKey: 'latin', approved: true },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά', dir: 'ltr', intlLocale: 'el-GR', fontStackKey: 'greek', approved: true },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', dir: 'ltr', intlLocale: 'hi-IN', fontStackKey: 'devanagari', approved: true },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', dir: 'ltr', intlLocale: 'id-ID', fontStackKey: 'latin', approved: true },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', dir: 'ltr', intlLocale: 'ms-MY', fontStackKey: 'latin', approved: true },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', dir: 'ltr', intlLocale: 'pl-PL', fontStackKey: 'latin', approved: true },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska', dir: 'ltr', intlLocale: 'sv-SE', fontStackKey: 'latin', approved: true },
  { code: 'th', name: 'Thai', nativeName: 'ภาษาไทย', dir: 'ltr', intlLocale: 'th-TH', fontStackKey: 'thai', approved: true },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', dir: 'ltr', intlLocale: 'tr-TR', fontStackKey: 'latin', approved: true },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', dir: 'ltr', intlLocale: 'uk-UA', fontStackKey: 'cyrillic', approved: true },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', dir: 'ltr', intlLocale: 'vi-VN', fontStackKey: 'latin', approved: true },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', dir: 'ltr', intlLocale: 'sw-KE', fontStackKey: 'latin', approved: true },
] as const;

export const DEFAULT_LOCALE: SupportedLocale = 'en';
export const LANG_STORAGE_KEY = 'acklet-lang';
export const LOCALE_STORAGE_KEY = 'acklet.tool.locale.v1';

export type TranslationDictionary = Record<string, unknown>;

export function resolveSupportedLanguage(raw: string | null | undefined): LanguageOption {
  const clean = (raw || '').trim().toLowerCase().replace(/_/g, '-');
  if (!clean) return SUPPORTED_LANGUAGES[0];

  const exact = SUPPORTED_LANGUAGES.find((lang) => lang.code.toLowerCase() === clean);
  if (exact) return exact;

  if (clean === 'zh-hk' || clean === 'zh-mo' || clean.includes('hant')) {
    return SUPPORTED_LANGUAGES.find((lang) => lang.code === 'zh-TW') ?? SUPPORTED_LANGUAGES[0];
  }
  if (clean === 'zh' || clean === 'zh-sg' || clean.includes('hans')) {
    return SUPPORTED_LANGUAGES.find((lang) => lang.code === 'zh-CN') ?? SUPPORTED_LANGUAGES[0];
  }

  const base = clean.split('-')[0];
  const byBase = SUPPORTED_LANGUAGES.find((lang) => lang.code.toLowerCase() === base);
  return byBase ?? SUPPORTED_LANGUAGES[0];
}
