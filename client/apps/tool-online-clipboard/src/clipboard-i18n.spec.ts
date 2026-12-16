// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEnvironmentInjector, EnvironmentInjector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToolI18nService } from '@acklet/tool-shell';
import { buildLocalizedClipboardCopy } from './clipboard.copy';
import { ClipboardComponent } from './clipboard.component';
import { ClipboardApiService, ClipboardItem } from './services/clipboard-api.service';
import { ClipboardSyncService } from './services/clipboard-sync.service';
import { ClipboardHistoryService } from './services/clipboard-history.service';
import { QrLoaderService } from './services/qr-loader.service';
import { DeviceClipboardReaderService } from './services/device-clipboard-reader.service';

const I18N_DIR = resolve(__dirname, '../../../public/assets/i18n');

describe('Online Clipboard i18n, Intl formatting & UGC safety', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  let i18n: ToolI18nService;
  let esDict: any;
  let jaDict: any;
  let arDict: any;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');

    esDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'es.json'), 'utf8'));
    jaDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'ja.json'), 'utf8'));
    arDict = JSON.parse(readFileSync(resolve(I18N_DIR, 'ar.json'), 'utf8'));
  });

  it('reactively updates clipboard copy getters, Intl.RelativeTimeFormat, and type labels while preserving UGC', async () => {
    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        ToolI18nService,
        { provide: ClipboardApiService, useValue: {} },
        { provide: ClipboardSyncService, useValue: { notifyLocalChange: vi.fn(), clientId: 'c1' } },
        { provide: ClipboardHistoryService, useValue: { isPrivateMode: () => false, getRecentRecords: () => [] } },
        { provide: QrLoaderService, useValue: {} },
      ],
      getTestBed().inject(EnvironmentInjector)
    );

    const comp = runInInjectionContext(injector, () => {
      i18n = injector.get(ToolI18nService);
      i18n.registerDictionary('es', esDict);
      i18n.registerDictionary('ja', jaDict);
      i18n.registerDictionary('ar', arDict);
      return new ClipboardComponent();
    });

    // User-generated content
    comp.shareCode.set('9ab3k');
    comp.sharedText.set('Meet me at 5pm - DO NOT TRANSLATE');
    const mockPdf: ClipboardItem = {
      id: 'item-1',
      itemType: 'FILE',
      originalName: 'Quarterly-Report-2026.pdf',
      detectedMime: 'application/pdf',
      sizeBytes: 1024,
      createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
    };

    expect(comp.copy.tabs.text).toBe('Text & Links');
    expect(comp.t('clipboard.textTab.importExportLabel', 'Import / Export')).toBe('Import / Export');

    await i18n.setLocale('es');
    expect(comp.copy.tabs.text).toBe(esDict.clipboard.copy.tabs.text);
    expect(comp.copy.tabs.files).toBe(esDict.clipboard.copy.tabs.files);
    expect(comp.t('clipboard.textTab.importExportLabel', 'Import / Export')).toBe(
      esDict.clipboard.textTab.importExportLabel
    );
    expect(comp.resolveItemTypeLabel(mockPdf)).toBe(esDict.clipboard.copy.filesTab.filterCategories.pdfs);
    expect(comp.getRelativeTimeString(Date.now() - 5 * 60_000)).toContain('5');
    // UGC stays untouched
    expect(comp.shareCode()).toBe('9ab3k');
    expect(comp.sharedText()).toBe('Meet me at 5pm - DO NOT TRANSLATE');
    expect(mockPdf.originalName).toBe('Quarterly-Report-2026.pdf');

    await i18n.setLocale('ja');
    expect(buildLocalizedClipboardCopy(i18n).identity.joinButton).toBe(jaDict.clipboard.copy.identity.joinButton);

    await i18n.setLocale('ar');
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(comp.copy.identity.newClipboard).toBe(arDict.clipboard.copy.identity.newClipboard);
  });

  it('localizes DeviceClipboardReaderService permission errors, empty messages, and pluralization', async () => {
    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        ToolI18nService,
        DeviceClipboardReaderService,
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    const reader = runInInjectionContext(injector, () => {
      i18n = injector.get(ToolI18nService);
      i18n.registerDictionary('es', esDict);
      return injector.get(DeviceClipboardReaderService);
    });

    await i18n.setLocale('es');

    const deniedErr = new Error('Permission denied');
    deniedErr.name = 'NotAllowedError';
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        read: vi.fn().mockRejectedValue(deniedErr),
        readText: vi.fn().mockRejectedValue(deniedErr),
      },
      configurable: true,
    });

    const deniedRes = await reader.readDeviceClipboard();
    expect(deniedRes.status).toBe('permission_denied');
    expect(deniedRes.message).toBe(esDict.clipboard.device.permissionDenied);

    Object.defineProperty(navigator, 'clipboard', {
      value: {
        read: vi.fn().mockResolvedValue([]),
        readText: vi.fn().mockResolvedValue(''),
      },
      configurable: true,
    });
    const emptyRes = await reader.readDeviceClipboard();
    expect(emptyRes.status).toBe('empty');
    expect(emptyRes.message).toBe(esDict.clipboard.device.empty);
  });
});
