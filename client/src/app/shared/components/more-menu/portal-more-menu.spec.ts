// @vitest-environment jsdom
import '@angular/compiler';
import { ElementRef, PLATFORM_ID } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { of } from 'rxjs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageService, provideAckletI18n } from '@acklet/tool-shell';
import { PortalMoreMenuComponent } from './portal-more-menu';
import { NavbarComponent } from '../navbar/navbar';
import { ShellLayoutComponent } from '../../../layout/shell/shell';

describe('PortalMoreMenuComponent & Portal Navbar Integration', () => {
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

  it('wires PortalMoreMenuComponent into Portal Navbar and Workspace Shell instead of navbar language dropdown', () => {
    for (const cmpClass of [NavbarComponent, ShellLayoutComponent]) {
      const cmp = (cmpClass as any)['\u0275cmp'];
      const deps = typeof cmp.dependencies === 'function' ? cmp.dependencies() : (cmp.dependencies || []);
      expect(deps).toContain(PortalMoreMenuComponent);
      expect(JSON.stringify(cmp.consts)).not.toContain('ts-language-switcher');
    }
  });

  it('opens the Language list inside More menu and updates LanguageService without reload', async () => {
    const mockHttp = {
      get: vi.fn(() => of({ shell: { drawer: { languagesTitle: 'भाषा चुनें' } } })),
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
    const menu = getTestBed().runInInjectionContext(() => new PortalMoreMenuComponent());

    expect(menu.isOpen()).toBe(false);
    expect(menu.view()).toBe('root');

    menu.toggle();
    expect(menu.isOpen()).toBe(true);
    expect(menu.view()).toBe('root');

    menu.view.set('languages');
    await menu.selectLanguage('hi');
    expect(menu.isOpen()).toBe(false);
    expect(menu.view()).toBe('root');
    expect(langSvc.getLanguage()).toBe('hi');
    expect(document.documentElement.getAttribute('lang')).toBe('hi');
  });
});
