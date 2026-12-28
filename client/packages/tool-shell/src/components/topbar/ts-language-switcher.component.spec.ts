// @vitest-environment jsdom
import '@angular/compiler';
import { ElementRef, PLATFORM_ID } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { of } from 'rxjs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageService } from '../../services/language.service';
import { provideAckletI18n } from '../../i18n/transloco-loader';
import { TsLanguageSwitcherComponent } from './ts-language-switcher.component';
import { TsHeaderUtilityBarComponent } from './ts-header-utility-bar.component';
import { TsSecondaryDrawerComponent } from './ts-secondary-drawer.component';
import { SECONDARY_DRAWER_ITEMS } from './ts-secondary-drawer.config';

describe('Language Switching in More Menu & TsLanguageSwitcherComponent', () => {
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
  });

  it('removes TsLanguageSwitcherComponent from TsHeaderUtilityBarComponent navbar and keeps Languages in the More drawer', () => {
    const cmp = (TsHeaderUtilityBarComponent as any)['\u0275cmp'];
    expect(cmp).toBeDefined();
    const deps = typeof cmp.dependencies === 'function' ? cmp.dependencies() : (cmp.dependencies || []);
    expect(deps).not.toContain(TsLanguageSwitcherComponent);

    const drawerItem = SECONDARY_DRAWER_ITEMS.find((item) => item.id === 'languages');
    expect(drawerItem).toBeDefined();
    expect(drawerItem?.panel).toBe('languages');

    const drawerCmp = (TsSecondaryDrawerComponent as any)['\u0275cmp'];
    expect(JSON.stringify(drawerCmp.consts)).toContain('ts-drawer-lang-list');
  });

  it('toggles open state, switches language in place without reload, and closes on Escape', async () => {
    const mockHttp = {
      get: vi.fn(() => of({ shell: { drawer: { languages: 'भाषाएं', languagesTitle: 'भाषा चुनें' } } })),
    };

    getTestBed().configureTestingModule({
      providers: [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        { provide: HttpClient, useValue: mockHttp },
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) },
        ...provideAckletI18n(),
      ],
    });

    const langSvc = getTestBed().inject(LanguageService);
    const switcher = getTestBed().runInInjectionContext(() => new TsLanguageSwitcherComponent());

    expect(switcher.shortCode()).toBe('EN');
    expect(switcher.isOpen()).toBe(false);

    switcher.toggleMenu();
    expect(switcher.isOpen()).toBe(true);

    await switcher.selectLanguage('hi');
    expect(switcher.isOpen()).toBe(false);
    expect(switcher.shortCode()).toBe('HI');
    expect(langSvc.getLanguage()).toBe('hi');
    expect(document.documentElement.getAttribute('lang')).toBe('hi');

    switcher.toggleMenu();
    expect(switcher.isOpen()).toBe(true);
    switcher.onDocumentEscape();
    expect(switcher.isOpen()).toBe(false);
  });
});
