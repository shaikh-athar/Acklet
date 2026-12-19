// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEnvironmentInjector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getToolBySlug } from '@acklet/tool-registry';
import { ToolI18nService } from './tool-i18n.service';
import { ToolContextService } from './tool-context.service';
import { HubHomeComponent } from '../hub/hub-home.component';
import { LOCALE_STORAGE_KEY } from '../i18n/languages.config';

const I18N_DIR = resolve(__dirname, '../../../../public/assets/i18n');

describe('Platform & Hub i18n reactivity', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('localizes categories, tool names, and ToolContextService titles when switching languages', async () => {
    const esDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'es.json'), 'utf8'));
    const jaDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'ja.json'), 'utf8'));
    const arDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'ar.json'), 'utf8'));

    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        ToolI18nService,
        ToolContextService,
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    const i18n = runInInjectionContext(injector, () => injector.get(ToolI18nService));
    const ctx = runInInjectionContext(injector, () => injector.get(ToolContextService));
    i18n.registerDictionary('es', esDict);
    i18n.registerDictionary('ja', jaDict);
    i18n.registerDictionary('ar', arDict);

    const tzTool = getToolBySlug('timezone-converter')!;
    expect(tzTool).toBeDefined();

    ctx.setTool(tzTool);
    expect(i18n.resolveCategory('Utilities')).toBe('Utilities');
    expect(ctx.toolTitle()).toBe('Time Zone Converter');

    await i18n.setLocale('es');
    ctx.setTool(tzTool);
    expect(i18n.resolveCategory('Utilities')).toBe(esDict.shell.categories.utilities);
    expect(i18n.resolveToolName(tzTool)).toBe(esDict.tools['timezone-converter'].name);
    expect(ctx.toolTitle()).toBe(esDict.tools['timezone-converter'].name);
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('es');

    await i18n.setLocale('ar');
    ctx.setTool(tzTool);
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(document.documentElement.getAttribute('lang')).toBe('ar');
    expect(i18n.resolveCategory('Utilities')).toBe(arDict.shell.categories.utilities);
    expect(ctx.toolTitle()).toBe(arDict.tools['timezone-converter'].name);

    await i18n.setLocale('ja');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(i18n.resolveToolText(tzTool.slug, 'shortDescription', tzTool.shortDescription)).toBe(
      jaDict.tools['timezone-converter'].shortDescription
    );
  });

  it('localizes HubHomeComponent category tabs, counts, and search while preserving active tab & query', async () => {
    const esDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'es.json'), 'utf8'));
    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        ToolI18nService,
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    const i18n = runInInjectionContext(injector, () => injector.get(ToolI18nService));
    i18n.registerDictionary('es', esDict);

    const hub = runInInjectionContext(injector, () => new HubHomeComponent());
    expect(hub.tabsList().find((t) => t.id === 'all')?.label).toBe('All');
    expect(hub.pluralWord(1, 'shell.hub.toolCountWord', 'tool', 'tools')).toBe('tool');
    expect(hub.pluralWord(2, 'shell.hub.toolCountWord', 'tool', 'tools')).toBe('tools');

    hub.selectCategory('utilities');
    hub.onSearchChange(esDict.tools['qr-generator'].name.split(' ')[0]);
    await i18n.setLocale('es');

    expect(hub.activeTab()).toBe('utilities');
    expect(hub.tabsList().find((t) => t.id === 'all')?.label).toBe(esDict.shell.categories.all);
    expect(hub.tabsList().find((t) => t.id === 'utilities')?.label).toBe(esDict.shell.categories.utilities);
    expect(hub.pluralWord(1, 'shell.hub.toolCountWord', 'tool', 'tools')).toBe(esDict.shell.hub.toolCountWord_one);
    expect(hub.pluralWord(3, 'shell.hub.toolCountWord', 'tool', 'tools')).toBe(esDict.shell.hub.toolCountWord_other);
    expect(hub.displayedTools().some((t) => t.slug === 'qr-generator')).toBe(true);
  });
});
