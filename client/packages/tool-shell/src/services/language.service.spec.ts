// @vitest-environment jsdom
import '@angular/compiler';
import { PLATFORM_ID } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { of, throwError } from 'rxjs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslocoService } from '@jsverse/transloco';
import { LanguageService } from './language.service';
import { AckletTranslocoLoader, provideAckletI18n } from '../i18n/transloco-loader';
import { LANG_STORAGE_KEY, LOCALE_STORAGE_KEY } from '../i18n/languages.config';
import { EN_TRANSLATIONS } from '../i18n/en';

describe('LanguageService & Transloco Phase 1 Infrastructure', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  beforeEach(() => {
    localStorage.clear();
    getTestBed().resetTestingModule();
    document.documentElement.removeAttribute('lang');
    document.documentElement.removeAttribute('dir');
    document.title = 'Acklet';
    document.head.innerHTML = '<meta name="description" content="Initial" />';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to English, persists to acklet-lang, loads only requested locale, emits changes, and updates html attributes', async () => {
    const requestedUrls: string[] = [];
    const mockHttp = {
      get: vi.fn((url: string) => {
        requestedUrls.push(url);
        if (url === '/assets/i18n/draft/hi.json' || url === '/assets/i18n/hi.json') {
          return of({
            shell: { nav: { signIn: 'साइन इन करें' } },
            tempEmail: { seo: { title: 'अस्थायी ईमेल — Acklet', description: 'त्वरित इनबॉक्स' } },
          });
        }
        if (url === '/assets/i18n/draft/ar.json' || url === '/assets/i18n/ar.json') {
          return of({ shell: { nav: { signIn: 'تسجيل الدخول' } } });
        }
        return throwError(() => new Error(`Unexpected URL: ${url}`));
      }),
    };

    getTestBed().configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        { provide: HttpClient, useValue: mockHttp },
        ...provideAckletI18n(),
      ],
    });

    const svc = getTestBed().inject(LanguageService);
    const transloco = getTestBed().inject(TranslocoService);
    const emitted: string[] = [];
    const sub = svc.localeChanges$.subscribe((code) => emitted.push(code));

    expect(svc.getLanguage()).toBe('en');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(requestedUrls).toEqual([]);

    await svc.setLanguage('hi');
    expect(svc.getLanguage()).toBe('hi');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('hi');
    expect(document.documentElement.getAttribute('lang')).toBe('hi');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(requestedUrls).toEqual(['/assets/i18n/hi.json']);
    expect(emitted).toEqual(['en', 'hi']);
    expect(svc.translate('shell.nav.signIn')).toBe('साइन इन करें');
    expect(transloco.translate('shell.nav.signIn')).toBe('साइन इन करें');

    svc.applyDocumentMeta('tempEmail.seo.title', 'tempEmail.seo.description');
    expect(document.title).toBe('अस्थायी ईमेल — Acklet');
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe('त्वरित इनबॉक्स');

    // Missing key falls back cleanly to English and warns in dev
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(svc.translate('shell.topbar.hubLabel')).toBe(EN_TRANSLATIONS.shell.topbar.hubLabel);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    // Switching to RTL locale updates dir="rtl" without loading unrelated locales
    await svc.setLanguage('ar');
    expect(document.documentElement.getAttribute('lang')).toBe('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(requestedUrls).toEqual(['/assets/i18n/hi.json', '/assets/i18n/ar.json']);

    sub.unsubscribe();
  });

  it('reads saved acklet-lang (and migrates legacy acklet.tool.locale.v1) on boot init() for approved locales', async () => {
    localStorage.setItem(LOCALE_STORAGE_KEY, 'hi');
    const mockHttp = {
      get: vi.fn((url: string) => {
        if (url === '/assets/i18n/hi.json') {
          return of({ shell: { nav: { signIn: 'साइन इन करें' } } });
        }
        return of({});
      }),
    };

    getTestBed().configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        { provide: HttpClient, useValue: mockHttp },
        ...provideAckletI18n(),
      ],
    });

    const svc = getTestBed().inject(LanguageService);
    const loaded = await svc.init();
    expect(loaded).toBe('hi');
    expect(svc.getLanguage()).toBe('hi');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('hi');
    expect(svc.translate('shell.nav.signIn')).toBe('साइन इन करें');
  });

  it('syncs active language when another tab updates localStorage acklet-lang', async () => {
    const mockHttp = {
      get: vi.fn(() => of({ shell: { nav: { signIn: 'साइन इन करें' } } })),
    };

    getTestBed().configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        { provide: HttpClient, useValue: mockHttp },
        ...provideAckletI18n(),
      ],
    });

    const svc = getTestBed().inject(LanguageService);
    await svc.init();

    window.dispatchEvent(
      new StorageEvent('storage', { key: LANG_STORAGE_KEY, newValue: 'hi' })
    );
    await new Promise((r) => setTimeout(r, 15));

    expect(svc.getLanguage()).toBe('hi');
    expect(document.documentElement.getAttribute('lang')).toBe('hi');
  });

  it('AckletTranslocoLoader returns bundled English synchronously without HTTP call', async () => {
    const mockHttp = { get: vi.fn() };
    getTestBed().configureTestingModule({
      providers: [{ provide: HttpClient, useValue: mockHttp }, AckletTranslocoLoader],
    });

    const loader = getTestBed().inject(AckletTranslocoLoader);
    let enResult: any;
    loader.getTranslation('en').subscribe((v) => (enResult = v));
    expect(enResult?.shell?.nav?.signIn).toBe('Sign in');
    expect(mockHttp.get).not.toHaveBeenCalled();
  });
});
