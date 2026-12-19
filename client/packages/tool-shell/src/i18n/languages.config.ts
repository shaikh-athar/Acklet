// packages/tool-shell/src/i18n/languages.config.ts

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

export interface LanguageOption {
  readonly code: SupportedLocale;
  readonly name: string;
  readonly nativeName: string;
  readonly dir: TextDirection;
  readonly intlLocale: string;
}

/**
 * Single configurable registry for supported interface languages.
 * Adding another language requires only adding an entry here and its runtime JSON file at public/assets/i18n/<code>.json.
 */
export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr', intlLocale: 'en-US' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', dir: 'ltr', intlLocale: 'es-ES' },
  { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr', intlLocale: 'fr-FR' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', dir: 'ltr', intlLocale: 'de-DE' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', dir: 'ltr', intlLocale: 'it-IT' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', dir: 'ltr', intlLocale: 'pt-PT' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', dir: 'ltr', intlLocale: 'ja-JP' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', dir: 'ltr', intlLocale: 'ru-RU' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', dir: 'ltr', intlLocale: 'ko-KR' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '中文 (简体)', dir: 'ltr', intlLocale: 'zh-CN' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '中文 (繁體)', dir: 'ltr', intlLocale: 'zh-TW' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl', intlLocale: 'ar-SA' },
  { code: 'bg', name: 'Bulgarian', nativeName: 'Български', dir: 'ltr', intlLocale: 'bg-BG' },
  { code: 'ca', name: 'Catalan', nativeName: 'Català', dir: 'ltr', intlLocale: 'ca-ES' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', dir: 'ltr', intlLocale: 'nl-NL' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά', dir: 'ltr', intlLocale: 'el-GR' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', dir: 'ltr', intlLocale: 'hi-IN' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', dir: 'ltr', intlLocale: 'id-ID' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', dir: 'ltr', intlLocale: 'ms-MY' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', dir: 'ltr', intlLocale: 'pl-PL' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska', dir: 'ltr', intlLocale: 'sv-SE' },
  { code: 'th', name: 'Thai', nativeName: 'ภาษาไทย', dir: 'ltr', intlLocale: 'th-TH' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', dir: 'ltr', intlLocale: 'tr-TR' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', dir: 'ltr', intlLocale: 'uk-UA' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', dir: 'ltr', intlLocale: 'vi-VN' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', dir: 'ltr', intlLocale: 'sw-KE' },
] as const;

export const DEFAULT_LOCALE: SupportedLocale = 'en';
export const LOCALE_STORAGE_KEY = 'acklet.tool.locale.v1';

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
  return (
    SUPPORTED_LANGUAGES.find((lang) => lang.code.toLowerCase() === base) ??
    SUPPORTED_LANGUAGES[0]
  );
}
