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
import { AckletTranslocoLoader, provideAckletI18n } from './transloco-loader';
import { LANG_STORAGE_KEY, LOCALE_STORAGE_KEY, SUPPORTED_LANGUAGES } from './languages.config';
import { EN_TRANSLATIONS } from './en';

describe('Shared @acklet/shared LanguageService & Registry', () => {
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
    document.documentElement.removeAttribute('data-script');
    document.title = 'Acklet';
    document.head.innerHTML = '<meta name="description" content="Initial" />';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to English, persists to acklet-lang, emits changes, updates attributes, and falls back on missing keys', async () => {
    const requestedUrls: string[] = [];
    const mockHttp = {
      get: vi.fn((url: string) => {
        requestedUrls.push(url);
        if (url === '/assets/i18n/draft/hi.json' || url === '/assets/i18n/hi.json') {
          return of({
            shell: { nav: { signIn: 'साइन इन करें' } },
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
    expect(document.documentElement.getAttribute('data-script')).toBe('latin');
    expect(requestedUrls).toEqual([]);

    await svc.setLanguage('hi');
    expect(svc.getLanguage()).toBe('hi');
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('hi');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('hi');
    expect(document.documentElement.getAttribute('lang')).toBe('hi');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(document.documentElement.getAttribute('data-script')).toBe('devanagari');
    expect(emitted).toEqual(['en', 'hi']);
    expect(svc.translate('shell.nav.signIn')).toBe('साइन इन करें');
    expect(transloco.translate('shell.nav.signIn')).toBe('साइन इन करें');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(svc.translate('shell.topbar.hubLabel')).toBe(EN_TRANSLATIONS.shell.topbar.hubLabel);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    await svc.setLanguage('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(document.documentElement.getAttribute('data-script')).toBe('arabic');
    expect(svc.visibleLanguages().map((l) => l.code)).toEqual(['en', 'es', 'fr', 'de', 'it', 'pt', 'hi']);
    sub.unsubscribe();
  });

  it('every language entry defines code, nativeName, dir, fontStackKey, and approved boolean', () => {
    for (const lang of SUPPORTED_LANGUAGES) {
      expect(lang.code).toBeTruthy();
      expect(lang.nativeName).toBeTruthy();
      expect(['ltr', 'rtl']).toContain(lang.dir);
      expect(lang.fontStackKey).toBeTruthy();
      expect(typeof lang.approved).toBe('boolean');
    }
    expect(SUPPORTED_LANGUAGES.find((l) => l.code === 'en')?.approved).toBe(true);
  });

  it('AckletTranslocoLoader skips HTTP for bundled en.json', () => {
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
