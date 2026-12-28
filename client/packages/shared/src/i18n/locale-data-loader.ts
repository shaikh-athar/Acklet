import { registerLocaleData } from '@angular/common';
import { SupportedLocale, resolveSupportedLanguage } from './languages.config';

const registeredCodes = new Set<string>(['en', 'en-US']);

async function loadLocaleModule(code: SupportedLocale): Promise<any | null> {
  switch (code) {
    case 'es': return import('@angular/common/locales/es');
    case 'fr': return import('@angular/common/locales/fr');
    case 'de': return import('@angular/common/locales/de');
    case 'it': return import('@angular/common/locales/it');
    case 'pt': return import('@angular/common/locales/pt');
    case 'ja': return import('@angular/common/locales/ja');
    case 'ru': return import('@angular/common/locales/ru');
    case 'ko': return import('@angular/common/locales/ko');
    case 'zh-CN': return import('@angular/common/locales/zh-Hans');
    case 'zh-TW': return import('@angular/common/locales/zh-Hant');
    case 'ar': return import('@angular/common/locales/ar');
    case 'bg': return import('@angular/common/locales/bg');
    case 'ca': return import('@angular/common/locales/ca');
    case 'nl': return import('@angular/common/locales/nl');
    case 'el': return import('@angular/common/locales/el');
    case 'hi': return import('@angular/common/locales/hi');
    case 'id': return import('@angular/common/locales/id');
    case 'ms': return import('@angular/common/locales/ms');
    case 'pl': return import('@angular/common/locales/pl');
    case 'sv': return import('@angular/common/locales/sv');
    case 'th': return import('@angular/common/locales/th');
    case 'tr': return import('@angular/common/locales/tr');
    case 'uk': return import('@angular/common/locales/uk');
    case 'vi': return import('@angular/common/locales/vi');
    case 'sw': return import('@angular/common/locales/sw');
    default: return null;
  }
}

export async function ensureAngularLocaleData(rawCode: SupportedLocale): Promise<void> {
  const lang = resolveSupportedLanguage(rawCode);
  if (registeredCodes.has(lang.code) && registeredCodes.has(lang.intlLocale)) {
    return;
  }
  try {
    const mod = await loadLocaleModule(lang.code);
    const data = mod?.default;
    if (data) {
      registerLocaleData(data, lang.code);
      registerLocaleData(data, lang.intlLocale);
      registeredCodes.add(lang.code);
      registeredCodes.add(lang.intlLocale);
    }
  } catch {
    // Non-fatal: Intl formatting or default English locale data remains available.
  }
}
