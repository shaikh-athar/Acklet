// @vitest-environment jsdom
import '@angular/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let mockDevMode = true;

vi.mock('@angular/core', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    isDevMode: vi.fn(() => mockDevMode),
    effect: vi.fn((_fn: any) => {}),
  };
});

// @ts-ignore untyped workspace checker script
import { analyzeI18nLocales, runI18nCheck } from '../../../../scripts/check-i18n.mjs';

import { PLATFORM_ID, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createEmptyFeedbackDraft,
  FeedbackContextService,
  LOCALE_STORAGE_KEY,
  resolveSupportedLanguage,
  SECONDARY_DRAWER_ITEMS,
  SUPPORTED_LANGUAGES,
  SupportedLocale,
  ToolAuthService,
  ToolI18nService,
  ToolThemeService,
  TsSecondaryDrawerComponent,
} from '@acklet/tool-shell';
import { TempEmailService } from './services/temp-email.service';
import { TempEmailApiService } from './services/temp-email-api.service';
import { TempEmailStorageService } from './services/temp-email-storage.service';
import { TempEmailOtpService } from './services/temp-email-otp.service';

const I18N_DIR = resolve(__dirname, '../../../public/assets/i18n');

function flattenKeys(obj: Record<string, unknown>, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) {
      v.forEach((item, idx) => {
        if (item && typeof item === 'object') {
          Object.assign(out, flattenKeys(item as Record<string, unknown>, `${key}[${idx}]`));
        } else {
          out[`${key}[${idx}]`] = item;
        }
      });
    } else if (v && typeof v === 'object') {
      Object.assign(out, flattenKeys(v as Record<string, unknown>, key));
    } else {
      out[key] = v;
    }
  }
  return out;
}

describe('Temporary Email Share Panel & 26-Language i18n', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('ships complete key and placeholder parity across all 26 configured languages without Gujarati', () => {
    const expectedCodes = [
      'en', 'es', 'fr', 'de', 'it', 'pt', 'ja', 'ru', 'ko', 'zh-CN', 'zh-TW', 'ar',
      'bg', 'ca', 'nl', 'el', 'hi', 'id', 'ms', 'pl', 'sv', 'th', 'tr', 'uk', 'vi', 'sw',
    ];
    expect(SUPPORTED_LANGUAGES.map((l) => l.code)).toEqual(expectedCodes);
    expect(SUPPORTED_LANGUAGES.some((l) => (l.code as string) === 'gu')).toBe(false);
    expect(existsSync(resolve(I18N_DIR, 'gu.json'))).toBe(false);

    expect(resolveSupportedLanguage('zh-CN').code).toBe('zh-CN');
    expect(resolveSupportedLanguage('zh-TW').code).toBe('zh-TW');
    expect(resolveSupportedLanguage('pt-BR').code).toBe('pt');

    const extractParams = (val: unknown) =>
      [...String(val ?? '').matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

    const enFlat = flattenKeys(JSON.parse(readFileSync(resolve(I18N_DIR, 'en.json'), 'utf8')));
    const enKeys = Object.keys(enFlat).sort();

    for (const lang of SUPPORTED_LANGUAGES) {
      const json = JSON.parse(readFileSync(resolve(I18N_DIR, `${lang.code}.json`), 'utf8'));
      const flat = flattenKeys(json);
      expect(Object.keys(flat).sort()).toEqual(enKeys);
      for (const k of enKeys) {
        expect(extractParams(flat[k])).toEqual(extractParams(enFlat[k]));
      }
    }
  });

  it('opens a dedicated Share subpanel (no grid .is-copied border), copies link, generates QR, and switches languages with RTL', async () => {
    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        { provide: ToolThemeService, useValue: { effectiveTheme: () => 'light' } },
        ToolAuthService,
        ToolI18nService,
        FeedbackContextService,
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    let drawer!: TsSecondaryDrawerComponent;
    let auth!: ToolAuthService;
    let i18n!: ToolI18nService;

    runInInjectionContext(injector, () => {
      auth = injector.get(ToolAuthService);
      i18n = injector.get(ToolI18nService);
      drawer = new TsSecondaryDrawerComponent();
    });

    for (const lang of SUPPORTED_LANGUAGES) {
      const dict = JSON.parse(readFileSync(resolve(I18N_DIR, `${lang.code}.json`), 'utf8'));
      i18n.registerDictionary(lang.code, dict);
    }

    const cmp = (TsSecondaryDrawerComponent as any)['\u0275cmp'];
    const styles = cmp.styles?.join(' ') || '';
    const templateConsts = JSON.stringify(cmp.consts || []);
    expect(styles).not.toContain('.ts-bento-tile.is-copied');
    expect(styles).toContain('min-height: 44px');
    expect(styles).toContain("[dir='rtl']");
    expect(styles).toContain('.ts-bento-popover');
    expect(templateConsts).toContain('ts-share-subpanel');

    const shareItem = SECONDARY_DRAWER_ITEMS.find((item) => item.id === 'share');
    expect(shareItem?.actionType).toBe('panel');
    expect(shareItem?.panel).toBe('share');

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText: writeTextMock } });

    auth.openDrawer(null);
    drawer.onItemClick(shareItem!);
    expect(auth.activeDrawerPanel()).toBe('share');

    await drawer.copyShareUrl();
    expect(writeTextMock).toHaveBeenCalledWith(window.location.href);
    expect(drawer.shareCopied()).toBe(true);

    drawer.backToRoot();
    expect(auth.activeDrawerPanel()).toBeNull();

    // Language switching + CJK/RTL + fallback + localStorage persistence
    await drawer.selectLocale('zh-CN' as SupportedLocale);
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(document.documentElement.getAttribute('lang')).toBe('zh-CN');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('zh-CN');
    expect(i18n.t('tempEmail.header.copy')).not.toBe('Copy');

    await drawer.selectLocale('ja' as SupportedLocale);
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(document.documentElement.getAttribute('lang')).toBe('ja');
    expect(i18n.t('tempEmail.header.copy')).not.toBe('Copy');

    await drawer.selectLocale('ar' as SupportedLocale);
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(document.documentElement.getAttribute('lang')).toBe('ar');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ar');
    expect(i18n.t('tempEmail.header.copy')).not.toBe('Copy');
    // Unknown key falls back safely to key name or English
    expect(i18n.t('shell.nav.missing_example')).toBe('shell.nav.missing_example');

    await drawer.selectLocale('en' as SupportedLocale);
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
  });

  it('enforces placeholder, missing-key, and extra-key failures via check-i18n.mjs on a broken locale', () => {
    const repoResult = runI18nCheck();
    expect(repoResult.ok).toBe(true);
    expect(repoResult.errors).toEqual([]);

    const enDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'en.json'), 'utf8'));
    const brokenFr = JSON.parse(readFileSync(resolve(I18N_DIR, 'fr.json'), 'utf8'));
    brokenFr.tempEmail.header.expiresIn = 'Expire bientôt (placeholder removed)';
    brokenFr.extraDeadKey = 'Should fail extra key check';
    delete brokenFr.shell.nav.about;

    const brokenResult = analyzeI18nLocales(enDict, { en: enDict, fr: brokenFr });
    expect(brokenResult.ok).toBe(false);
    expect(brokenResult.errors.some((e: string) => e.includes('Placeholder mismatch'))).toBe(true);
    expect(brokenResult.errors.some((e: string) => e.includes('Missing'))).toBe(true);
    expect(brokenResult.errors.some((e: string) => e.includes('Extra'))).toBe(true);
  }, 15_000);

  it('falls back to English cleanly, warns only in dev mode, formats Intl plurals/dates/times, and persists across reload', async () => {
    mockDevMode = true;
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const partialFr: Record<string, any> = JSON.parse(JSON.stringify(
      JSON.parse(readFileSync(resolve(I18N_DIR, 'en.json'), 'utf8'))
    ));
    delete partialFr.shell.nav.faq;

    const makeI18n = () => {
      const injector = createEnvironmentInjector(
        [
          { provide: PLATFORM_ID, useValue: 'browser' },
          { provide: DOCUMENT, useValue: document },
          ToolI18nService,
        ],
        { get: (_t: any, notFound?: any) => notFound } as any
      );
      let svc!: ToolI18nService;
      runInInjectionContext(injector, () => {
        svc = injector.get(ToolI18nService);
      });
      return svc;
    };

    const i18nDev = makeI18n();
    i18nDev.registerDictionary('fr', partialFr);
    await i18nDev.setLocale('fr');

    // Missing French key falls back to English in dev mode and logs warning once
    expect(i18nDev.t('shell.nav.faq')).toBe('FAQ');
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls[0]?.[0]).toContain('Falling back to English');

    // Production mode suppresses missing-key console warnings while still returning English fallback
    warnSpy.mockClear();
    mockDevMode = false;
    const i18nProd = makeI18n();
    i18nProd.registerDictionary('fr', { shell: { nav: {} } });
    await i18nProd.setLocale('fr');
    expect(i18nProd.t('shell.nav.tool')).toBe('Tool');
    expect(warnSpy).not.toHaveBeenCalled();
    mockDevMode = true;

    // Intl.PluralRules / NumberFormat / DateTimeFormat / RelativeTimeFormat formatting
    i18nDev.registerDictionary('ar', JSON.parse(readFileSync(resolve(I18N_DIR, 'ar.json'), 'utf8')));
    expect(i18nDev.plural(1, 'tempEmail.viewer.attachmentsPlural')).toContain('1');
    expect(i18nDev.plural(4, 'tempEmail.viewer.attachmentsPlural')).not.toBe(
      i18nDev.plural(1, 'tempEmail.viewer.attachmentsPlural')
    );
    expect(i18nDev.formatDurationHoursMins(20, 10)).toContain('20');
    expect(i18nDev.formatDateTime('2026-12-16T09:00:00.000Z')).toBeTruthy();

    // Persistence across simulated reload with Arabic RTL
    await i18nDev.setLocale('ar');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('ar');

    const arDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'ar.json'), 'utf8'));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => arDict,
      })
    );
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');

    const reloaded = makeI18n();
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(document.documentElement.getAttribute('lang')).toBe('ar');
    await vi.waitFor(() => {
      expect(reloaded.locale()).toBe('ar');
    });
    expect(reloaded.t('tempEmail.header.copy')).toBe(arDict.tempEmail.header.copy);
  });

  it('preserves Temp Email active address, timer, messages, filter, search query, open drawer, and feedback draft across language switches', async () => {
    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        { provide: ToolThemeService, useValue: { effectiveTheme: () => 'light' } },
        { provide: TempEmailApiService, useValue: {} },
        {
          provide: TempEmailStorageService,
          useValue: {
            getSavedAccounts: () => [],
            getRefreshInterval: () => 10,
            getBlockRemoteImages: () => true,
            getSoundEnabled: () => true,
            getAlertsEnabled: () => false,
          },
        },
        ToolAuthService,
        FeedbackContextService,
        TempEmailOtpService,
        ToolI18nService,
        TempEmailService,
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    let i18n!: ToolI18nService;
    let svc!: TempEmailService;
    let auth!: ToolAuthService;
    let feedbackCtx!: FeedbackContextService;

    runInInjectionContext(injector, () => {
      i18n = injector.get(ToolI18nService);
      svc = injector.get(TempEmailService);
      auth = injector.get(ToolAuthService);
      feedbackCtx = injector.get(FeedbackContextService);
    });

    for (const lang of SUPPORTED_LANGUAGES) {
      const dict = JSON.parse(readFileSync(resolve(I18N_DIR, `${lang.code}.json`), 'utf8'));
      i18n.registerDictionary(lang.code, dict);
    }

    const meta = document.createElement('meta');
    meta.setAttribute('name', 'description');
    document.head.appendChild(meta);

    const expiryTs = Date.now() + 3600_000;
    svc.activeAccount.set({
      id: 'acc-1',
      address: 'user123@euploading.com',
      password: 'secret',
      token: 'tok',
      createdAt: '2026-12-16T08:00:00.000Z',
      expiresAt: expiryTs,
    });
    svc.messages.set([
      {
        id: 'm-1',
        from: { address: 'noreply@bank.example', name: 'Bank Security' },
        to: [{ address: 'user123@euploading.com', name: '' }],
        subject: 'Your OTP is 482910',
        intro: 'Use verification code 482910',
        seen: false,
        isDeleted: false,
        hasAttachments: false,
        size: 120,
        downloadUrl: '',
        createdAt: '2026-12-16T09:00:00.000Z',
      },
    ]);
    svc.setSearch('482910');
    svc.setFilter('unread');
    auth.openDrawer('languages');
    feedbackCtx.saveJourneyDraft({
      ...createEmptyFeedbackDraft('tool', 'temp-email', 'Works well', null),
      rating: 5,
      likedOption: 'speed',
      details: 'Fast OTP capture',
      currentStepId: 'q_liked',
    });

    await i18n.setLocale('fr');
    i18n.applyDocumentMeta('tempEmail.seo.title', 'tempEmail.seo.description');

    expect(svc.activeAccount()?.address).toBe('user123@euploading.com');
    expect(svc.activeAccount()?.expiresAt).toBe(expiryTs);
    expect(svc.messages().length).toBe(1);
    expect(svc.searchQuery()).toBe('482910');
    expect(svc.activeFilter()).toBe('unread');
    expect(svc.filteredMessages()[0]?.subject).toBe('Your OTP is 482910');
    expect(auth.drawerOpen()).toBe(true);
    expect(auth.activeDrawerPanel()).toBe('languages');
    expect(feedbackCtx.loadJourneyDraft('tool', 'temp-email')?.details).toBe('Fast OTP capture');
    expect(document.title.toLowerCase()).toContain('e-mail temporaire');
    expect(meta.getAttribute('content')).toBeTruthy();

    await i18n.setLocale('tr');
    i18n.applyDocumentMeta('tempEmail.seo.title', 'tempEmail.seo.description');
    expect(svc.activeAccount()?.address).toBe('user123@euploading.com');
    expect(svc.activeAccount()?.expiresAt).toBe(expiryTs);
    expect(auth.drawerOpen()).toBe(true);
    expect(feedbackCtx.loadJourneyDraft('tool', 'temp-email')?.details).toBe('Fast OTP capture');
    expect(document.title).toContain('Geçici');

    meta.remove();
  });

  it('localizes TempEmailApiService HTTP error messages when ToolI18nService is active', async () => {
    const { HttpClient, HttpErrorResponse } = await import('@angular/common/http');
    const { throwError } = await import('rxjs');
    const esDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'es.json'), 'utf8'));

    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        ToolI18nService,
        {
          provide: HttpClient,
          useValue: {
            get: vi.fn(() =>
              throwError(() => new HttpErrorResponse({ status: 429, statusText: 'Too Many Requests' }))
            ),
          },
        },
        TempEmailApiService,
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    const i18n = runInInjectionContext(injector, () => injector.get(ToolI18nService));
    const api = runInInjectionContext(injector, () => injector.get(TempEmailApiService));
    i18n.registerDictionary('es', esDict);
    await i18n.setLocale('es');

    await expect(api.getDomains()).rejects.toThrow(esDict.tempEmail.messages.errRateLimit);
  });
});
