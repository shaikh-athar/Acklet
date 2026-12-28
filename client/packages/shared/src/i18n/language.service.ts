import {
  DestroyRef,
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  isDevMode,
  signal,
} from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { TranslocoService, Translation } from '@jsverse/transloco';
import { BehaviorSubject, Observable, firstValueFrom } from 'rxjs';
import {
  DEFAULT_LOCALE,
  FontStackKey,
  LANG_STORAGE_KEY,
  LOCALE_STORAGE_KEY,
  LanguageOption,
  SUPPORTED_LANGUAGES,
  SupportedLocale,
  TextDirection,
  TranslationDictionary,
  resolveSupportedLanguage,
} from './languages.config';
import { EN_TRANSLATIONS } from './en';
import { ensureAngularLocaleData } from './locale-data-loader';
import { setActiveI18nState } from './translate.util';

export function isStagingEnvironment(): boolean {
  if (isDevMode()) return true;
  if (typeof window === 'undefined') return false;
  const host = (window.location?.hostname || '').toLowerCase();
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.localhost') ||
    host.startsWith('staging.') ||
    host.includes('.staging.')
  );
}

@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document =
    inject(DOCUMENT, { optional: true }) ??
    (typeof document !== 'undefined' ? document : null);
  private readonly transloco = inject(TranslocoService, { optional: true });
  private readonly titleService = inject(Title, { optional: true });
  private readonly metaService = inject(Meta, { optional: true });
  private readonly destroyRef = inject(DestroyRef, { optional: true });

  private readonly loadedDictionaries = signal<Partial<Record<SupportedLocale, TranslationDictionary>>>({
    en: EN_TRANSLATIONS as unknown as TranslationDictionary,
  });

  readonly locale = signal<SupportedLocale>(DEFAULT_LOCALE);
  readonly languages: readonly LanguageOption[] = SUPPORTED_LANGUAGES;
  readonly visibleLanguages = computed<readonly LanguageOption[]>(() =>
    SUPPORTED_LANGUAGES.filter((l) => l.approved)
  );
  readonly isLoading = signal<boolean>(false);

  readonly activeLanguage = computed<LanguageOption>(() => resolveSupportedLanguage(this.locale()));
  readonly dir = computed<TextDirection>(() => this.activeLanguage().dir);
  readonly intlLocale = computed<string>(() => this.activeLanguage().intlLocale);
  readonly fontStackKey = computed<FontStackKey>(() => this.activeLanguage().fontStackKey);

  private readonly localeSubject = new BehaviorSubject<SupportedLocale>(DEFAULT_LOCALE);
  readonly localeChanges$: Observable<SupportedLocale> = this.localeSubject.asObservable();

  private readonly warnedMissingKeys = new Set<string>();
  private readonly inFlightLoads = new Map<SupportedLocale, Promise<void>>();
  private initialized = false;
  private initPromise: Promise<SupportedLocale> | null = null;

  constructor() {
    if (this.transloco) {
      this.transloco.setTranslation(EN_TRANSLATIONS as unknown as Translation, DEFAULT_LOCALE, { merge: false });
    }

    if (isPlatformBrowser(this.platformId)) {
      const saved = this.readSavedLanguage();
      if (saved) {
        const resolved = resolveSupportedLanguage(saved);
        this.applyDocumentAttributes(resolved.code);
        if (resolved.code !== DEFAULT_LOCALE) {
          void this.init();
        }
      } else {
        this.applyDocumentAttributes(DEFAULT_LOCALE);
      }

      if (typeof window !== 'undefined') {
        const onStorage = (event: StorageEvent) => {
          if (event.key === LANG_STORAGE_KEY || event.key === LOCALE_STORAGE_KEY) {
            const next = resolveSupportedLanguage(event.newValue).code;
            if (next !== this.locale()) {
              void this.setLanguage(next, false);
            }
          }
        };
        window.addEventListener('storage', onStorage);
        this.destroyRef?.onDestroy(() => window.removeEventListener('storage', onStorage));
      }
    }
  }

  /**
   * App initializer entrypoint: reads saved language on boot before first render,
   * sets `<html lang>`, `<html dir>`, & `data-script`, and loads ONLY that active locale JSON.
   */
  init(): Promise<SupportedLocale> {
    if (this.initialized) {
      return Promise.resolve(this.locale());
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = (async () => {
      try {
        if (!isPlatformBrowser(this.platformId)) {
          this.initialized = true;
          return DEFAULT_LOCALE;
        }
        const saved = this.readSavedLanguage();
        const resolved = saved ? resolveSupportedLanguage(saved) : null;
        const usableTarget =
          resolved && (resolved.approved || isStagingEnvironment())
            ? resolved.code
            : DEFAULT_LOCALE;
        await this.setLanguage(usableTarget, Boolean(saved && usableTarget === resolved?.code && !this.hasCanonicalStorageKey()));
        this.initialized = true;
        return this.locale();
      } catch {
        this.initialized = true;
        return DEFAULT_LOCALE;
      }
    })();

    return this.initPromise;
  }

  getLanguage(): SupportedLocale {
    return this.locale();
  }

  registerDictionary(code: SupportedLocale, dict: TranslationDictionary): void {
    this.loadedDictionaries.update((prev) => ({ ...prev, [code]: dict }));
    if (this.transloco) {
      this.transloco.setTranslation(dict as Translation, code, { merge: false });
    }
    if (code === this.locale()) {
      setActiveI18nState(code, dict, this.activeLanguage().intlLocale);
    }
  }

  async setLanguage(rawCode: string, persist = true): Promise<SupportedLocale> {
    const requested = resolveSupportedLanguage(rawCode);
    const lang = !requested.approved && !isStagingEnvironment() ? resolveSupportedLanguage(DEFAULT_LOCALE) : requested;

    if (lang.code !== DEFAULT_LOCALE && !this.loadedDictionaries()[lang.code]) {
      await this.loadLocaleOnDemand(lang.code);
    }

    await ensureAngularLocaleData(lang.code);

    const activeDict = this.loadedDictionaries()[lang.code];
    setActiveI18nState(lang.code, activeDict, lang.intlLocale);

    if (this.transloco) {
      if (activeDict) {
        this.transloco.setTranslation(activeDict as Translation, lang.code, { merge: false });
      }
      this.transloco.setActiveLang(lang.code);
    }

    this.locale.set(lang.code);
    this.applyDocumentAttributes(lang.code);

    if (persist) {
      this.saveLanguage(lang.code);
    }

    if (this.localeSubject.value !== lang.code) {
      this.localeSubject.next(lang.code);
    }

    return lang.code;
  }

  translate(key: string, params?: Record<string, string | number>): string {
    const code = this.locale();
    const activeDict = this.loadedDictionaries()[code];
    let resolved = this.lookupPath(activeDict, key);

    if (typeof resolved !== 'string') {
      if (code !== DEFAULT_LOCALE && isDevMode()) {
        const warnKey = `${code}:${key}`;
        if (!this.warnedMissingKeys.has(warnKey)) {
          this.warnedMissingKeys.add(warnKey);
          console.warn(
            `[LanguageService] Missing translation key "${key}" for locale "${code}". Falling back to English.`
          );
        }
      }
      resolved = this.lookupPath(EN_TRANSLATIONS as unknown as TranslationDictionary, key);
    }

    const template = typeof resolved === 'string' ? resolved : key;
    return this.interpolate(template, params);
  }

  plural(count: number, keyPrefix: string, params?: Record<string, string | number>): string {
    let category: Intl.LDMLPluralRule = 'other';
    try {
      category = new Intl.PluralRules(this.intlLocale()).select(count);
    } catch {
      category = count === 1 ? 'one' : 'other';
    }

    const code = this.locale();
    const activeDict = this.loadedDictionaries()[code];
    const specificKey = `${keyPrefix}_${category}`;
    const otherKey = `${keyPrefix}_other`;

    let resolved = this.lookupPath(activeDict, specificKey);
    if (typeof resolved !== 'string') {
      resolved = this.lookupPath(activeDict, otherKey);
    }

    if (typeof resolved !== 'string') {
      if (code !== DEFAULT_LOCALE && isDevMode()) {
        const warnKey = `${code}:${specificKey}`;
        if (!this.warnedMissingKeys.has(warnKey)) {
          this.warnedMissingKeys.add(warnKey);
          console.warn(
            `[LanguageService] Missing plural translation key "${specificKey}" for locale "${code}". Falling back to English.`
          );
        }
      }
      const enDict = EN_TRANSLATIONS as unknown as TranslationDictionary;
      resolved = this.lookupPath(enDict, specificKey);
      if (typeof resolved !== 'string') {
        resolved = this.lookupPath(enDict, otherKey);
      }
    }

    const merged: Record<string, string | number> = {
      ...params,
      count: this.formatNumber(count),
    };
    const template = typeof resolved === 'string' ? resolved : otherKey;
    return this.interpolate(template, merged);
  }

  getArray<T = unknown>(key: string): readonly T[] {
    const code = this.locale();
    const activeDict = this.loadedDictionaries()[code];
    const resolved = this.lookupPath(activeDict, key);
    if (Array.isArray(resolved)) {
      return resolved as readonly T[];
    }
    if (code !== DEFAULT_LOCALE && isDevMode()) {
      const warnKey = `${code}:${key}`;
      if (!this.warnedMissingKeys.has(warnKey)) {
        this.warnedMissingKeys.add(warnKey);
        console.warn(
          `[LanguageService] Missing translation array "${key}" for locale "${code}". Falling back to English.`
        );
      }
    }
    const enFallback = this.lookupPath(EN_TRANSLATIONS as unknown as TranslationDictionary, key);
    return Array.isArray(enFallback) ? (enFallback as readonly T[]) : [];
  }

  hasKey(key: string): boolean {
    const code = this.locale();
    const active = this.lookupPath(this.loadedDictionaries()[code], key);
    if (active !== undefined) return true;
    return this.lookupPath(EN_TRANSLATIONS as unknown as TranslationDictionary, key) !== undefined;
  }

  applyDocumentMeta(
    titleKey: string,
    descriptionKey?: string,
    params?: Record<string, string | number>
  ): void {
    const title = this.translate(titleKey, params);
    if (title && title !== titleKey) {
      if (this.titleService) {
        this.titleService.setTitle(title);
      }
      if (this.document) {
        this.document.title = title;
      }
    }

    if (descriptionKey) {
      const description = this.translate(descriptionKey, params);
      if (description && description !== descriptionKey) {
        if (this.metaService) {
          this.metaService.updateTag({ name: 'description', content: description });
        } else if (this.document) {
          const meta = this.document.querySelector('meta[name="description"]');
          if (meta) {
            meta.setAttribute('content', description);
          }
        }
      }
    }
  }

  formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
    try {
      return new Intl.NumberFormat(this.intlLocale(), options).format(value);
    } catch {
      return String(value);
    }
  }

  formatDate(dateOrIso: Date | number | string, options?: Intl.DateTimeFormatOptions): string {
    if (dateOrIso === null || dateOrIso === undefined || dateOrIso === '') return '';
    try {
      const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
      if (Number.isNaN(d.getTime())) return String(dateOrIso);
      return new Intl.DateTimeFormat(this.intlLocale(), options ?? { dateStyle: 'medium' }).format(d);
    } catch {
      return String(dateOrIso);
    }
  }

  private async loadLocaleOnDemand(code: SupportedLocale): Promise<void> {
    const pending = this.inFlightLoads.get(code);
    if (pending) return pending;

    const task = (async () => {
      this.isLoading.set(true);
      try {
        let json: TranslationDictionary | null = null;
        if (this.transloco) {
          await firstValueFrom(this.transloco.load(code));
          const loaded = this.transloco.getTranslation(code);
          if (loaded && typeof loaded === 'object') {
            json = loaded as TranslationDictionary;
          }
        } else if (typeof fetch === 'function') {
          const langMeta = resolveSupportedLanguage(code);
          const url = langMeta.approved
            ? `/assets/i18n/${encodeURIComponent(code)}.json`
            : isStagingEnvironment()
              ? `/assets/i18n/draft/${encodeURIComponent(code)}.json`
              : '';
          if (url) {
            const res = await fetch(url, { headers: { Accept: 'application/json' } });
            if (res.ok) {
              json = (await res.json()) as TranslationDictionary;
            }
          }
        }

        if (json && typeof json === 'object') {
          this.loadedDictionaries.update((prev) => ({ ...prev, [code]: json }));
        }
      } catch {
        // Fallback to English happens cleanly in translate()
      } finally {
        this.isLoading.set(false);
        this.inFlightLoads.delete(code);
      }
    })();

    this.inFlightLoads.set(code, task);
    return task;
  }

  private interpolate(template: string, params?: Record<string, string | number>): string {
    if (!params) return template;
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, name: string) => {
      const val = params[name];
      return val !== undefined && val !== null ? String(val) : '';
    });
  }

  private lookupPath(root: TranslationDictionary | undefined, key: string): unknown {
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

  private applyDocumentAttributes(code: SupportedLocale): void {
    const lang = resolveSupportedLanguage(code);
    const html = this.document?.documentElement;
    if (!html) return;
    html.setAttribute('lang', lang.code);
    html.setAttribute('dir', lang.dir);
    html.setAttribute('data-script', lang.fontStackKey);
  }

  private hasCanonicalStorageKey(): boolean {
    if (typeof localStorage === 'undefined') return false;
    try {
      return localStorage.getItem(LANG_STORAGE_KEY) !== null;
    } catch {
      return false;
    }
  }

  private readSavedLanguage(): string | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      return localStorage.getItem(LANG_STORAGE_KEY) ?? localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private saveLanguage(code: SupportedLocale): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, code);
      localStorage.setItem(LOCALE_STORAGE_KEY, code);
    } catch {
      // Ignore storage quota / privacy mode failures
    }
  }
}
