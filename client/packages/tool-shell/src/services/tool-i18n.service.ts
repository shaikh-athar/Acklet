// packages/tool-shell/src/services/tool-i18n.service.ts
import {
  Injectable,
  PLATFORM_ID,
  computed,
  inject,
  isDevMode,
  signal,
} from '@angular/core';
import { isPlatformBrowser, DOCUMENT } from '@angular/common';
import {
  DEFAULT_LOCALE,
  LOCALE_STORAGE_KEY,
  LanguageOption,
  SUPPORTED_LANGUAGES,
  SupportedLocale,
  TextDirection,
  TranslationDictionary,
  resolveSupportedLanguage,
} from '../i18n/languages.config';
import { EN_TRANSLATIONS } from '../i18n/en';
import { LanguageService } from './language.service';
import { setActiveI18nState } from '../../../shared/src/i18n/translate.util';

@Injectable({ providedIn: 'root' })
export class ToolI18nService {
  private readonly langSvc = inject(LanguageService, { optional: true });
  private readonly platformId = inject(PLATFORM_ID);
  private readonly document =
    inject(DOCUMENT, { optional: true }) ??
    (typeof document !== 'undefined' ? document : null);

  private readonly loadedDictionaries = signal<Partial<Record<SupportedLocale, TranslationDictionary>>>({
    en: EN_TRANSLATIONS as unknown as TranslationDictionary,
  });

  private readonly fallbackLocale = signal<SupportedLocale>(DEFAULT_LOCALE);
  private readonly fallbackLoading = signal<boolean>(false);

  readonly locale = computed<SupportedLocale>(() =>
    this.langSvc ? this.langSvc.locale() : this.fallbackLocale()
  );
  readonly languages: readonly LanguageOption[] = SUPPORTED_LANGUAGES;
  readonly visibleLanguages = computed<readonly LanguageOption[]>(() =>
    this.langSvc ? this.langSvc.visibleLanguages() : SUPPORTED_LANGUAGES.filter((l) => l.approved)
  );
  readonly isLoadingLocale = computed<boolean>(() =>
    this.langSvc ? this.langSvc.isLoading() : this.fallbackLoading()
  );

  readonly activeLanguage = computed<LanguageOption>(() => resolveSupportedLanguage(this.locale()));
  readonly dir = computed<TextDirection>(() => this.activeLanguage().dir);
  readonly intlLocale = computed<string>(() => this.activeLanguage().intlLocale);

  private readonly warnedMissingKeys = new Set<string>();
  private inFlightLoads = new Map<SupportedLocale, Promise<void>>();

  constructor() {
    if (this.langSvc) return;
    if (isPlatformBrowser(this.platformId)) {
      const saved = this.readSavedLocale();
      if (saved) {
        const resolved = resolveSupportedLanguage(saved);
        if (resolved.code !== DEFAULT_LOCALE) {
          this.applyDocumentAttributes(resolved.code);
          void this.setLocale(resolved.code, false);
          return;
        }
      }
      this.applyDocumentAttributes(DEFAULT_LOCALE);
    }
  }

  /**
   * Registers a dictionary synchronously (used for unit tests or preloaded SSR bundles).
   */
  registerDictionary(code: SupportedLocale, dict: TranslationDictionary): void {
    if (this.langSvc) {
      this.langSvc.registerDictionary(code, dict);
    }
    this.loadedDictionaries.update((prev) => ({ ...prev, [code]: dict }));
    if (!this.langSvc && code === this.fallbackLocale()) {
      setActiveI18nState(code, dict, resolveSupportedLanguage(code).intlLocale);
    }
  }

  /**
   * Switches active interface language in-place (loads runtime JSON when needed, preserves all app state).
   */
  async setLocale(rawCode: string, persist = true): Promise<SupportedLocale> {
    if (this.langSvc) {
      return this.langSvc.setLanguage(rawCode, persist);
    }
    const lang = resolveSupportedLanguage(rawCode);
    if (lang.code !== 'en' && !this.loadedDictionaries()[lang.code]) {
      await this.loadRuntimeLocaleJson(lang.code);
    }
    this.fallbackLocale.set(lang.code);
    setActiveI18nState(lang.code, this.loadedDictionaries()[lang.code], lang.intlLocale);
    this.applyDocumentAttributes(lang.code);
    if (persist) {
      this.saveLocale(lang.code);
    }
    return lang.code;
  }

  /**
   * Translates a dot-separated key with {{param}} interpolation and English fallback.
   */
  t(key: string, params?: Record<string, string | number>): string {
    if (this.langSvc) {
      return this.langSvc.translate(key, params);
    }
    const code = this.locale();
    const activeDict = this.loadedDictionaries()[code];
    let resolved = this.lookupPath(activeDict, key);

    if (typeof resolved !== 'string') {
      if (code !== DEFAULT_LOCALE && isDevMode()) {
        const warnKey = `${code}:${key}`;
        if (!this.warnedMissingKeys.has(warnKey)) {
          this.warnedMissingKeys.add(warnKey);
          console.warn(`[ToolI18n] Missing translation key "${key}" for locale "${code}". Falling back to English.`);
        }
      }
      resolved = this.lookupPath(EN_TRANSLATIONS as unknown as TranslationDictionary, key);
    }

    const template = typeof resolved === 'string' ? resolved : key;
    if (!params) return template;

    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, name: string) => {
      const val = params[name];
      return val !== undefined && val !== null ? String(val) : '';
    });
  }

  /**
   * Formats a pluralized translation using Intl.PluralRules (`<keyPrefix>_one`, `_few`, `_many`, `_other`, ...).
   */
  plural(count: number, keyPrefix: string, params?: Record<string, string | number>): string {
    if (this.langSvc) {
      return this.langSvc.plural(count, keyPrefix, params);
    }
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
            `[ToolI18n] Missing plural translation key "${specificKey}" for locale "${code}". Falling back to English.`
          );
        }
      }
      const enDict = EN_TRANSLATIONS as unknown as TranslationDictionary;
      resolved = this.lookupPath(enDict, specificKey);
      if (typeof resolved !== 'string') {
        resolved = this.lookupPath(enDict, otherKey);
      }
    }

    const formattedCount = this.formatNumber(count);
    const merged: Record<string, string | number> = {
      ...params,
      count: formattedCount,
    };
    const template = typeof resolved === 'string' ? resolved : otherKey;
    return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, name: string) => {
      const val = merged[name];
      return val !== undefined && val !== null ? String(val) : '';
    });
  }

  /**
   * Reads a translated array (e.g., features, howTo steps, or FAQ items) with English fallback.
   */
  getArray<T = unknown>(key: string): readonly T[] {
    if (this.langSvc) {
      return this.langSvc.getArray<T>(key);
    }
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
        console.warn(`[ToolI18n] Missing translation array "${key}" for locale "${code}". Falling back to English.`);
      }
    }
    const enFallback = this.lookupPath(EN_TRANSLATIONS as unknown as TranslationDictionary, key);
    return Array.isArray(enFallback) ? (enFallback as readonly T[]) : [];
  }

  /**
   * Returns true if a string or array key exists in either the active dictionary or English fallback
   * without emitting missing-key warnings.
   */
  hasKey(key: string): boolean {
    if (!key) return false;
    if (this.langSvc) {
      return this.langSvc.hasKey(key);
    }
    const code = this.locale();
    const activeVal = this.lookupPath(this.loadedDictionaries()[code], key);
    if (typeof activeVal === 'string' || Array.isArray(activeVal)) {
      return true;
    }
    const enVal = this.lookupPath(EN_TRANSLATIONS as unknown as TranslationDictionary, key);
    return typeof enVal === 'string' || Array.isArray(enVal);
  }

  /**
   * Resolves a localized tool name (`tools.<slug>.sidebarLabel` / `tools.<slug>.name`) with manifest fallback.
   */
  resolveToolName(
    tool: { slug?: string; name?: string; sidebarLabel?: string; breadcrumbLabel?: string } | null | undefined,
    preferShortLabel = false
  ): string {
    if (!tool) return '';
    const slug = tool.slug || '';
    if (slug) {
      if (preferShortLabel) {
        const shortKey = `tools.${slug}.sidebarLabel`;
        if (this.hasKey(shortKey)) return this.t(shortKey);
      }
      const nameKey = `tools.${slug}.name`;
      if (this.hasKey(nameKey)) return this.t(nameKey);
      if (slug === 'temp-email' && this.hasKey('tempEmail.manifest.name')) {
        return this.t('tempEmail.manifest.name');
      }
    }
    if (preferShortLabel && tool.sidebarLabel) {
      return this.hasKey(tool.sidebarLabel) ? this.t(tool.sidebarLabel) : tool.sidebarLabel;
    }
    if (tool.name && this.hasKey(tool.name)) {
      return this.t(tool.name);
    }
    return tool.name || '';
  }

  /**
   * Resolves a localized tool description field (`shortDescription`, `description`, or `about`).
   */
  resolveToolText(
    slug: string | null | undefined,
    field: 'shortDescription' | 'description' | 'about' | 'hubDescription',
    fallback = ''
  ): string {
    if (slug) {
      const key = `tools.${slug}.${field}`;
      if (this.hasKey(key)) return this.t(key);
      if (field === 'hubDescription' && this.hasKey(`tools.${slug}.shortDescription`)) {
        return this.t(`tools.${slug}.shortDescription`);
      }
      if (slug === 'temp-email') {
        if (field === 'shortDescription' && this.hasKey('tempEmail.seo.description')) {
          return this.t('tempEmail.seo.description');
        }
        if ((field === 'description' || field === 'about') && this.hasKey(`tempEmail.manifest.${field}`)) {
          return this.t(`tempEmail.manifest.${field}`);
        }
      }
    }
    return fallback && this.hasKey(fallback) ? this.t(fallback) : fallback;
  }

  /**
   * Resolves a localized array field (`features`, `howTo`, `faqs`) for a tool manifest.
   */
  resolveToolArray<T = unknown>(
    slug: string | null | undefined,
    field: 'features' | 'howTo' | 'howItWorks' | 'faqs',
    fallback: readonly T[] = []
  ): readonly T[] {
    if (slug) {
      const key = `tools.${slug}.${field}`;
      if (this.hasKey(key)) return this.getArray<T>(key);
      if (field === 'howTo' && this.hasKey(`tools.${slug}.howItWorks`)) {
        return this.getArray<T>(`tools.${slug}.howItWorks`);
      }
      if (slug === 'temp-email' && this.hasKey(`tempEmail.manifest.${field}`)) {
        return this.getArray<T>(`tempEmail.manifest.${field}`);
      }
    }
    return fallback;
  }

  /**
   * Resolves a localized sidebar/hub/command-palette category name.
   */
  resolveCategory(rawCategory: string | null | undefined): string {
    if (!rawCategory) return '';
    const norm = rawCategory.trim().toLowerCase();
    const map: Record<string, string> = {
      all: 'all',
      utilities: 'utilities',
      developer: 'developer',
      design: 'design',
      diagnostics: 'diagnostics',
      security: 'security',
      documents: 'documents',
      converters: 'converters',
      formatters: 'formatters',
      media: 'media',
      images: 'images',
      'links/web': 'linksWeb',
      'links-web': 'linksWeb',
      studios: 'studios',
      calculators: 'calculators',
      ai: 'ai',
      favorites: 'favorites',
      recent: 'recent',
      actions: 'actions',
      navigation: 'navigation',
      operations: 'operations',
    };
    const keySuffix = map[norm];
    if (keySuffix) {
      const fullKey = `shell.categories.${keySuffix}`;
      if (this.hasKey(fullKey)) return this.t(fullKey);
    }
    return rawCategory;
  }

  /**
   * Resolves localized SEO metadata (`title`, `h1`, `metaDescription`) for an operation page.
   */
  resolveOperationSeo<
    T extends { toolSlug: string; operationSlug: string; title: string; h1: string; metaDescription: string }
  >(op: T): T {
    const base = `operations.${op.toolSlug}.${op.operationSlug}`;
    const titleKey = `${base}.title`;
    const h1Key = `${base}.h1`;
    const descKey = `${base}.metaDescription`;
    return {
      ...op,
      title: this.hasKey(titleKey) ? this.t(titleKey) : op.title,
      h1: this.hasKey(h1Key) ? this.t(h1Key) : op.h1,
      metaDescription: this.hasKey(descKey) ? this.t(descKey) : op.metaDescription,
    };
  }

  /**
   * Updates document title and meta description using active locale translations.
   */
  applyDocumentMeta(titleKey: string, descriptionKey: string, params?: Record<string, string | number>): void {
    if (this.langSvc) {
      this.langSvc.applyDocumentMeta(titleKey, descriptionKey, params);
      return;
    }
    const title = this.t(titleKey, params);
    const description = this.t(descriptionKey, params);
    if (this.document) {
      if (title && title !== titleKey) {
        this.document.title = title;
      }
      if (description && description !== descriptionKey) {
        const meta = this.document.querySelector('meta[name="description"]');
        if (meta) {
          meta.setAttribute('content', description);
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
      return new Intl.DateTimeFormat(
        this.intlLocale(),
        options ?? { dateStyle: 'medium' }
      ).format(d);
    } catch {
      return String(dateOrIso);
    }
  }

  formatDateTime(isoDate: string, options?: Intl.DateTimeFormatOptions): string {
    if (!isoDate) return '';
    try {
      const d = new Date(isoDate);
      if (Number.isNaN(d.getTime())) return isoDate;
      return new Intl.DateTimeFormat(
        this.intlLocale(),
        options ?? { dateStyle: 'medium', timeStyle: 'short' }
      ).format(d);
    } catch {
      return isoDate;
    }
  }

  formatRelativeTime(isoDate: string): string;
  formatRelativeTime(value: number, unit: Intl.RelativeTimeFormatUnit): string;
  formatRelativeTime(valueOrIso: string | number, unit?: Intl.RelativeTimeFormatUnit): string {
    if (typeof valueOrIso === 'number' && unit) {
      try {
        return new Intl.RelativeTimeFormat(this.intlLocale(), { numeric: 'auto', style: 'short' }).format(valueOrIso, unit);
      } catch {
        return '';
      }
    }
    const isoDate = String(valueOrIso ?? '');
    if (!isoDate) return '';
    try {
      const diffSec = Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000);
      if (!Number.isFinite(diffSec)) return '';
      if (diffSec < 60) {
        return this.t('tempEmail.inbox.justNow');
      }
      const rtf = new Intl.RelativeTimeFormat(this.intlLocale(), { numeric: 'auto', style: 'short' });
      if (diffSec < 3600) {
        return rtf.format(-Math.floor(diffSec / 60), 'minute');
      }
      if (diffSec < 86400) {
        return rtf.format(-Math.floor(diffSec / 3600), 'hour');
      }
      return rtf.format(-Math.floor(diffSec / 86400), 'day');
    } catch {
      return '';
    }
  }

  formatDurationHoursMins(hours: number, mins: number): string {
    const hFmt = this.formatNumber(hours);
    const mFmt = this.formatNumber(mins);
    const hUnit = this.t('tempEmail.header.unitHoursShort');
    const mUnit = this.t('tempEmail.header.unitMinsShort');
    const minLong = this.t('tempEmail.header.unitMinLong');
    if (hours > 0) {
      return `${hFmt}${hUnit} ${mFmt}${mUnit}`;
    }
    return `${mFmt} ${minLong}`;
  }

  private async loadRuntimeLocaleJson(code: SupportedLocale): Promise<void> {
    if (typeof fetch !== 'function') return;
    const pending = this.inFlightLoads.get(code);
    if (pending) return pending;

    const task = (async () => {
      this.fallbackLoading.set(true);
      try {
        const res = await fetch(`/assets/i18n/${encodeURIComponent(code)}.json`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const json = (await res.json()) as TranslationDictionary;
        if (json && typeof json === 'object') {
          this.registerDictionary(code, json);
        }
      } catch {
        // Fallback to English happens cleanly in t()
      } finally {
        this.fallbackLoading.set(false);
        this.inFlightLoads.delete(code);
      }
    })();

    this.inFlightLoads.set(code, task);
    return task;
  }

  private lookupPath(root: TranslationDictionary | undefined, key: string): unknown {
    if (!root || !key) return undefined;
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
  }

  private readSavedLocale(): string | null {
    if (typeof localStorage === 'undefined') return null;
    try {
      return localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      return null;
    }
  }

  private saveLocale(code: SupportedLocale): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, code);
    } catch {
      // Ignore storage quota / privacy mode failures
    }
  }
}
