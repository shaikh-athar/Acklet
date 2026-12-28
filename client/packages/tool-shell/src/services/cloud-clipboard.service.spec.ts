// @vitest-environment jsdom
import '@angular/compiler';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { CloudClipboardService } from './cloud-clipboard.service';
import { AckletClipboardPickerComponent, resolveClipboardEntryIcon } from '../components/cloud/acklet-clipboard-picker.component';
import { normalizeAcceptTokens } from './cloud-accept-filter';

describe('CloudClipboardService (Cross-Tool Acklet & Device Clipboard Import)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  let service: CloudClipboardService;

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    const injector = createEnvironmentInjector(
      [CloudClipboardService],
      getTestBed().inject(EnvironmentInjector)
    );
    service = runInInjectionContext(injector, () => injector.get(CloudClipboardService));
  });

  it('reads active code and recent clipboard records from localStorage synchronously with zero network prefetch', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    localStorage.setItem('acklet_clipboard_active_code', '7gkrr');
    localStorage.setItem(
      'acklet_clipboard_recent_history',
      JSON.stringify([
        { code: 'old11', createdAt: 1700000000000, itemCount: 1 },
        { code: '7gkrr', createdAt: 1700000002000, itemCount: 2, ownerToken: 'tok_7gkrr' }
      ])
    );

    const local = service.getLocalRecentClipboards();
    expect(service.isConfigured()).toBe(true);
    expect(local.activeCode).toBe('7gkrr');
    expect(local.records.map((r) => r.code)).toEqual(['7gkrr', 'old11']);
    expect(service.findLocalOwnerToken('7gkrr')).toBe('tok_7gkrr');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('filters clipboard items by caller acceptExtensions and downloads selected file into File[]', async () => {
    localStorage.setItem(
      'acklet_clipboard_recent_history',
      JSON.stringify([{ code: '7gkrr', ownerToken: 'tok_7gkrr', createdAt: Date.now(), itemCount: 2 }])
    );

    const pdfFilter = normalizeAcceptTokens(['pdf']);
    const pdfItem = {
      id: 'it_pdf',
      shareCode: '7gkrr',
      itemType: 'FILE',
      originalName: 'alankar.pdf',
      sizeBytes: 24,
      detectedMime: 'application/pdf'
    };
    const mp3Item = {
      id: 'it_mp3',
      shareCode: '7gkrr',
      itemType: 'FILE',
      originalName: 'tu_kuja_man_kuja.mp3',
      sizeBytes: 64,
      detectedMime: 'audio/mpeg'
    };

    expect(service.isItemAcceptedByFilter(pdfItem, pdfFilter)).toBe(true);
    expect(service.isItemAcceptedByFilter(mp3Item, pdfFilter)).toBe(false);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(new Uint8Array([37, 80, 68, 70]), {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' }
      })
    );

    const downloaded = await service.downloadClipboardItemAsFile('7gkrr', pdfItem);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/api/v1/clipboard/shares/7gkrr/items/it_pdf/download');
    expect((init?.headers as Headers).get('X-Owner-Token')).toBe('tok_7gkrr');
    expect(downloaded.name).toBe('alankar.pdf');
    expect(downloaded.type).toBe('application/pdf');
    expect(downloaded.size).toBe(4);
  });

  it('handles device clipboard permission denied gracefully without throwing', async () => {
    const err = new Error('Denied');
    err.name = 'NotAllowedError';
    Object.defineProperty(navigator, 'clipboard', {
      value: { read: vi.fn().mockRejectedValue(err) },
      configurable: true
    });

    const res = await service.readDeviceClipboardPreview(['png']);
    expect(res.status).toBe('permission_denied');
    expect(res.items).toEqual([]);
  });

  it('maps exact format icons and strictly hides unsupported items in AckletClipboardPickerComponent', () => {
    expect(resolveClipboardEntryIcon('alankar.pdf', 'application/pdf', 'FILE')).toBe('pdf');
    expect(resolveClipboardEntryIcon('tu_kuja_man_kuja.mp3', 'audio/mpeg', 'FILE')).toBe('music');
    expect(resolveClipboardEntryIcon('report.docx')).toBe('docx');
    expect(resolveClipboardEntryIcon('sheet.xlsx')).toBe('xlsx');
    expect(resolveClipboardEntryIcon('deck.pptx')).toBe('pptx');
    expect(resolveClipboardEntryIcon('photo.png', 'image/png', 'IMAGE')).toBe('image');

    const injector = createEnvironmentInjector(
      [CloudClipboardService],
      getTestBed().inject(EnvironmentInjector)
    );
    const svc = injector.get(CloudClipboardService);
    const picker = runInInjectionContext(injector, () => new AckletClipboardPickerComponent());

    svc.acceptFilters.set(normalizeAcceptTokens(['.pdf', 'application/pdf']));
    picker.loadedShare.set({
      code: '7gkrr',
      items: [
        { id: '1', shareCode: '7gkrr', itemType: 'FILE', originalName: 'alankar.pdf', sizeBytes: 100, detectedMime: 'application/pdf' },
        { id: '2', shareCode: '7gkrr', itemType: 'FILE', originalName: 'tu_kuja_man_kuja.mp3', sizeBytes: 200, detectedMime: 'audio/mpeg' }
      ]
    });

    const visiblePdf = picker.shareItems();
    expect(visiblePdf.length).toBe(1);
    expect(visiblePdf[0].name).toBe('alankar.pdf');
    expect(visiblePdf[0].iconName).toBe('pdf');

    // Switch tool filter to Audio only -> only MP3 remains
    svc.acceptFilters.set(normalizeAcceptTokens(['.mp3', 'audio/*']));
    const visibleAudio = picker.shareItems();
    expect(visibleAudio.length).toBe(1);
    expect(visibleAudio[0].name).toBe('tu_kuja_man_kuja.mp3');
    expect(visibleAudio[0].iconName).toBe('music');

    // Strictly hide unsupported device clipboard items
    picker.deviceItems.set([
      { id: 'd1', name: 'img.png', mimeType: 'image/png', sizeBytes: 10, kind: 'image', supported: false, file: new File([], 'img.png'), selected: false },
      { id: 'd2', name: 'clip.mp3', mimeType: 'audio/mpeg', sizeBytes: 10, kind: 'text', supported: true, file: new File([], 'clip.mp3'), selected: true }
    ]);
    expect(picker.acceptedDeviceItems().map((d) => d.name)).toEqual(['clip.mp3']);
  });
});
