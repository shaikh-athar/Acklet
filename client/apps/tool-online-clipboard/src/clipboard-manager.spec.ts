// @vitest-environment jsdom
import '@angular/compiler';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimpleChange, createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { of, throwError } from 'rxjs';
import { DeviceClipboardReaderService } from './services/device-clipboard-reader.service';
import { ClipboardManagerModalComponent } from './components/clipboard-manager-modal/clipboard-manager-modal.component';
import { ClipboardApiService, ClipboardItem, ClipboardShare } from './services/clipboard-api.service';
import { ClipboardHistoryService, LocalClipboardRecord } from './services/clipboard-history.service';
import { ClipboardComponent } from './clipboard.component';
import { ClipboardSyncService } from './services/clipboard-sync.service';
import { QrLoaderService } from './services/qr-loader.service';
import type { ClipboardSearchMetadata } from './models/clipboard-manager.models';

describe('Clipboard Import & Export Manager', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  describe('DeviceClipboardReaderService', () => {
    let reader: DeviceClipboardReaderService;

    beforeEach(() => {
      reader = new DeviceClipboardReaderService();
    });

    it('reports permission_denied gracefully when browser rejects clipboard read', async () => {
      const deniedErr = new Error('Permission denied');
      deniedErr.name = 'NotAllowedError';

      Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          read: vi.fn().mockRejectedValue(deniedErr),
          readText: vi.fn().mockRejectedValue(deniedErr)
        },
        configurable: true
      });

      const res = await reader.readDeviceClipboard();
      expect(res.status).toBe('permission_denied');
      expect(res.message).toContain('permission');
      expect(res.candidates).toEqual([]);
    });

    it('reports empty cleanly when clipboard has no items', async () => {
      Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          read: vi.fn().mockResolvedValue([]),
          readText: vi.fn().mockResolvedValue('')
        },
        configurable: true
      });

      const res = await reader.readDeviceClipboard();
      expect(res.status).toBe('empty');
      expect(res.candidates).toEqual([]);
    });

    it('detects supported text, URL links, images, duplicates, and unsupported MIME types', async () => {
      const pngBlob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
      const textBlob = new Blob(['https://tools.acklet.com/clipboard/abc'], { type: 'text/plain' });
      const unsupportedBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'application/x-custom-bin' });

      Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          read: vi.fn().mockResolvedValue([
            {
              types: ['image/png', 'text/plain'],
              getType: vi.fn((type: string) =>
                Promise.resolve(type === 'image/png' ? pngBlob : textBlob)
              )
            },
            {
              types: ['application/x-custom-bin'],
              getType: vi.fn().mockResolvedValue(unsupportedBlob)
            }
          ]),
          readText: vi.fn()
        },
        configurable: true
      });

      const res = await reader.readDeviceClipboard({
        existingText: 'https://tools.acklet.com/clipboard/abc'
      });

      expect(res.status).toBe('ready');
      expect(res.candidates.length).toBe(3);
      const imageCand = res.candidates.find((c) => c.kind === 'image');
      const linkCand = res.candidates.find((c) => c.kind === 'link');
      const badCand = res.candidates.find((c) => c.mimeType === 'application/x-custom-bin');

      expect(imageCand?.supported).toBe(true);
      expect(imageCand?.selected).toBe(true);
      expect(linkCand?.duplicateReason).toContain('Identical');
      expect(linkCand?.selected).toBe(false);
      expect(badCand?.supported).toBe(false);
      expect(badCand?.unsupportedReason).toContain('not supported');
    });

    it('blocks binary files on writeToDeviceClipboard and succeeds for text', async () => {
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: writeTextMock,
          write: vi.fn()
        },
        configurable: true
      });

      const binRes = await reader.writeToDeviceClipboard({
        id: 'f1',
        kind: 'file',
        name: 'report.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 1024,
        isEncrypted: false,
        selected: true,
        compatibleWithDeviceClipboard: false,
        status: 'idle'
      });
      expect(binRes.ok).toBe(false);
      expect(binRes.message).toContain('Binary files cannot');

      const txtRes = await reader.writeToDeviceClipboard({
        id: 't1',
        kind: 'text',
        name: 'Clipboard Text',
        mimeType: 'text/plain',
        sizeBytes: 11,
        isEncrypted: false,
        textContent: 'hello world',
        selected: true,
        compatibleWithDeviceClipboard: true,
        status: 'idle'
      });
      expect(txtRes.ok).toBe(true);
      expect(writeTextMock).toHaveBeenCalledWith('hello world');
    });
  });

  describe('ClipboardManagerModalComponent flows & isolation', () => {
    let apiSpy: {
      searchClipboards: ReturnType<typeof vi.fn>;
      getShareMetadata: ReturnType<typeof vi.fn>;
      getShare: ReturnType<typeof vi.fn>;
      importFromClipboard: ReturnType<typeof vi.fn>;
      exportToClipboard: ReturnType<typeof vi.fn>;
      downloadZipBlob: ReturnType<typeof vi.fn>;
      getDownloadUrl: ReturnType<typeof vi.fn>;
    };
    let historyStub: {
      getRecentRecords: ReturnType<typeof vi.fn>;
      deleteRecord: ReturnType<typeof vi.fn>;
    };
    let modal: ClipboardManagerModalComponent;

    const recentList: LocalClipboardRecord[] = [
      { code: 'room1', createdAt: 1700000000000, itemCount: 2, isSender: true },
      { code: 'dead9', createdAt: 1700000001000, itemCount: 1, isSender: false }
    ];

    beforeEach(() => {
      apiSpy = {
        searchClipboards: vi.fn(),
        getShareMetadata: vi.fn(),
        getShare: vi.fn(),
        importFromClipboard: vi.fn(),
        exportToClipboard: vi.fn(),
        downloadZipBlob: vi.fn(),
        getDownloadUrl: vi.fn((c: string, id: string) => `/api/v1/clipboard/shares/${c}/items/${id}/download`)
      };
      historyStub = {
        getRecentRecords: vi.fn(async () => recentList),
        deleteRecord: vi.fn(async () => {})
      };

      const injector = createEnvironmentInjector(
        [
          { provide: ClipboardApiService, useValue: apiSpy },
          { provide: ClipboardHistoryService, useValue: historyStub },
          { provide: DeviceClipboardReaderService, useValue: new DeviceClipboardReaderService() }
        ],
        getTestBed().inject(EnvironmentInjector)
      );
      modal = runInInjectionContext(injector, () => new ClipboardManagerModalComponent());
      modal.activeCode = 'cur01';
    });

    it('renders recently used clipboards statically with zero automatic network prefetching', async () => {
      modal.initialMode = 'import';
      modal.initialImportTab = 'recent';
      modal.isOpen = true;
      modal.ngOnChanges({ isOpen: new SimpleChange(false, true, true) });
      await Promise.resolve();

      expect(modal.recentRecords().length).toBe(2);
      expect(apiSpy.getShareMetadata).not.toHaveBeenCalled();
      expect(apiSpy.getShare).not.toHaveBeenCalled();
      expect(apiSpy.searchClipboards).not.toHaveBeenCalled();
    });

    it('fetches recent clipboard data only after explicit user click and handles deleted/expired gracefully', async () => {
      const deadMeta: ClipboardSearchMetadata = {
        code: 'dead9',
        ownedByCurrentUser: false,
        sourceType: 'ACKLET',
        status: 'EXPIRED',
        hasPin: false,
        isEncrypted: false,
        itemCount: 0,
        textCount: 0,
        imageCount: 0,
        fileCount: 0,
        totalSizeBytes: 0,
        maxTotalShareSizeBytes: 500 * 1024 * 1024,
        remainingBytes: 500 * 1024 * 1024
      };
      apiSpy.getShareMetadata.mockReturnValue(of(deadMeta));

      await modal.onClickRecentClipboard(recentList[1]);

      expect(apiSpy.getShareMetadata).toHaveBeenCalledTimes(1);
      expect(apiSpy.getShareMetadata).toHaveBeenCalledWith('dead9', undefined, undefined);
      expect(apiSpy.getShare).not.toHaveBeenCalled();
      expect(modal.remoteLoadError()).toContain('expired');
    });

    it('search fetches metadata only until Load Contents is explicitly clicked', async () => {
      const activeMeta: ClipboardSearchMetadata = {
        code: 'src99',
        title: 'Design Brief',
        ownedByCurrentUser: true,
        visibility: 'PRIVATE',
        sourceType: 'ACKLET',
        status: 'ACTIVE',
        hasPin: false,
        isEncrypted: false,
        itemCount: 1,
        textCount: 1,
        imageCount: 0,
        fileCount: 0,
        totalSizeBytes: 12,
        maxTotalShareSizeBytes: 500 * 1024 * 1024,
        remainingBytes: 500 * 1024 * 1024
      };
      const loadedShare: ClipboardShare = {
        code: 'src99',
        createdAt: new Date().toISOString(),
        expiresAt: new Date().toISOString(),
        burnAfterReading: false,
        liveMode: true,
        hasPin: false,
        items: [
          {
            id: 't1',
            shareCode: 'src99',
            itemType: 'TEXT',
            textContent: 'Spec payload',
            sizeBytes: 12,
            detectedMime: 'text/plain',
            createdAt: new Date().toISOString(),
            downloadCount: 0,
            viewCount: 0,
            isEncrypted: false
          }
        ],
        textCount: 1,
        imageCount: 0,
        fileCount: 0,
        totalSizeBytes: 12
      };

      apiSpy.searchClipboards.mockReturnValue(of([activeMeta]));
      apiSpy.getShare.mockReturnValue(of(loadedShare));

      modal.searchQuery.set('src99');
      await modal.searchAnotherClipboard();

      expect(apiSpy.searchClipboards).toHaveBeenCalledWith('src99', undefined);
      expect(apiSpy.getShare).not.toHaveBeenCalled();

      await modal.loadRemoteClipboardContents();
      expect(apiSpy.getShare).toHaveBeenCalledWith('src99', undefined, undefined, false);
      expect(modal.remoteCandidates().length).toBe(1);
    });

    it('maps 429 rate limits and 403 unauthorized errors without leaking raw API traces', async () => {
      apiSpy.searchClipboards.mockReturnValue(
        throwError(() => ({ status: 429, message: 'Http failure response for /shares/search: 429 Too Many Requests' }))
      );
      modal.searchQuery.set('abc');
      await modal.searchAnotherClipboard();
      expect(modal.searchError()).toContain('Too many requests');
      expect(modal.searchError()).not.toContain('Http failure');

      apiSpy.getShareMetadata.mockReturnValue(
        throwError(() => ({ status: 403, error: { message: 'Private clipboard access denied' } }))
      );
      await modal.onClickRecentClipboard(recentList[0]);
      expect(modal.remoteLoadError()).toContain('Private clipboard access denied');
    });

    it('preserves partial successes and allows retrying only failed device imports', async () => {
      let failFirstTime = true;
      modal.importDeviceCandidateHandler = vi.fn(async (cand) => {
        if (cand.id === 'dev_2' && failFirstTime) {
          failFirstTime = false;
          throw new Error('Network glitch');
        }
        return { status: 'done' as const, message: 'Uploaded cleanly' };
      });

      modal.deviceCandidates.set([
        {
          id: 'dev_1',
          kind: 'text',
          label: 'Text 1',
          mimeType: 'text/plain',
          formatLabel: 'Plain Text',
          sizeBytes: 5,
          supported: true,
          textContent: 'hello',
          selected: true,
          importStatus: 'idle'
        },
        {
          id: 'dev_2',
          kind: 'image',
          label: 'clip.png',
          filename: 'clip.png',
          mimeType: 'image/png',
          formatLabel: 'PNG Image',
          sizeBytes: 10,
          supported: true,
          file: new File([new Uint8Array([1, 2, 3])], 'clip.png', { type: 'image/png' }),
          selected: true,
          importStatus: 'idle'
        }
      ]);

      await modal.importSelectedDeviceCandidates(false);
      expect(modal.deviceCandidates()[0].importStatus).toBe('done');
      expect(modal.deviceCandidates()[1].importStatus).toBe('error');
      expect(modal.failedDeviceCandidates().length).toBe(1);

      await modal.importSelectedDeviceCandidates(true);
      expect(modal.importDeviceCandidateHandler).toHaveBeenCalledTimes(3); // 2 initial + 1 retry
      expect(modal.deviceCandidates()[1].importStatus).toBe('done');
    });

    it('blocks exporting multiple items to device clipboard and requires replace confirmation for remote overwrite', async () => {
      modal.items = [
        {
          id: 'f1',
          shareCode: 'cur01',
          itemType: 'FILE',
          originalName: 'a.pdf',
          sizeBytes: 1000,
          detectedMime: 'application/pdf',
          createdAt: new Date().toISOString(),
          downloadCount: 0,
          viewCount: 0,
          isEncrypted: false
        } as ClipboardItem
      ];
      modal.sharedText = 'hello';
      modal.buildExportableItems(true);
      modal.selectAllExportItems(true);
      modal.setExportDestination('device_clipboard');

      await modal.executeExport(false);
      expect(modal.exportError()).toContain('one item at a time');

      // Remote clipboard overwrite guard
      modal.setExportDestination('remote_clipboard');
      modal.selectedExportTarget.set({
        code: 'dst02',
        ownedByCurrentUser: true,
        sourceType: 'ACKLET',
        status: 'ACTIVE',
        hasPin: false,
        isEncrypted: false,
        itemCount: 1,
        textCount: 1,
        imageCount: 0,
        fileCount: 0,
        totalSizeBytes: 100,
        maxTotalShareSizeBytes: 500 * 1024 * 1024,
        remainingBytes: 500 * 1024 * 1024
      });
      modal.textConflictPolicy.set('REPLACE');
      modal.confirmReplaceOverwrite.set(false);

      await modal.executeExport(false);
      expect(modal.exportError()).toContain('confirm replacing');
      expect(apiSpy.exportToClipboard).not.toHaveBeenCalled();
    });
  });

  describe('ClipboardComponent integration', () => {
    it('opens manager on pasteFromClipboard and honors SKIP vs APPEND when importing text', async () => {
      const injector = createEnvironmentInjector(
        [
          {
            provide: ClipboardApiService,
            useValue: {
              addTextItem: vi.fn().mockReturnValue(of({ id: 'txt1', shareCode: 'abc12', itemType: 'TEXT' }))
            }
          },
          { provide: ClipboardSyncService, useValue: { notifyLocalChange: vi.fn(), clientId: 'c1' } },
          { provide: ClipboardHistoryService, useValue: { isPrivateMode: () => false, getRecentRecords: () => [] } },
          { provide: QrLoaderService, useValue: {} }
        ],
        getTestBed().inject(EnvironmentInjector)
      );
      const comp = runInInjectionContext(injector, () => new ClipboardComponent());
      comp.shareCode.set('abc12');
      comp.sharedText.set('existing line');

      comp.pasteFromClipboard();
      expect(comp.showClipboardManager()).toBe(true);
      expect(comp.managerInitialMode()).toBe('import');
      expect(comp.managerInitialImportTab()).toBe('device');
      expect(comp.managerAutoReadDevice()).toBe(true);

      const skippedRes = await comp.handleImportDeviceCandidate(
        {
          id: 'd1',
          kind: 'text',
          label: 'Text',
          mimeType: 'text/plain',
          formatLabel: 'Plain Text',
          sizeBytes: 8,
          supported: true,
          textContent: 'incoming',
          selected: true
        },
        'SKIP'
      );
      expect(skippedRes.status).toBe('skipped');
      expect(comp.sharedText()).toBe('existing line');
    });
  });
});
