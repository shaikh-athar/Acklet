// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { PLATFORM_ID } from '@angular/core';
import { CloudDropboxService } from './cloud-dropbox.service';

describe('CloudDropboxService', () => {
  let service: CloudDropboxService;

  beforeAll(() => {
    const testBed = getTestBed();
    if (!testBed.platform) {
      testBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    }
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          dropbox: { configured: true, connected: true, accountName: 'Ayaz', accountEmail: 'a@acklet.com' },
          onedrive: { configured: false, connected: false }
        })
      })
    );

    TestBed.configureTestingModule({
      providers: [
        CloudDropboxService,
        { provide: PLATFORM_ID, useValue: 'browser' }
      ]
    });
    service = TestBed.inject(CloudDropboxService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('refreshes cloud status with OneDrive disabled and Dropbox configured', async () => {
    const status = await service.refreshStatus(true);
    expect(status.dropbox.configured).toBe(true);
    expect(status.dropbox.connected).toBe(true);
    expect(status.onedrive.configured).toBe(false);
    expect(service.isConfigured()).toBe(true);
    expect(service.isConnected()).toBe(true);
  });

  it('sorts folders before files and filters entries by accepted extensions', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          entries: [
            { id: '1', tag: 'file', name: 'notes.txt', pathLower: '/notes.txt', pathDisplay: '/notes.txt', size: 12 },
            { id: '2', tag: 'folder', name: 'Assets', pathLower: '/assets', pathDisplay: '/Assets', size: 0 },
            { id: '3', tag: 'file', name: 'photo.png', pathLower: '/photo.png', pathDisplay: '/photo.png', size: 2048 }
          ]
        })
      })
    );

    service.acceptExtensions.set(['png', 'jpg']);
    await service.loadFolder('');

    expect(service.entries().map((e) => e.name)).toEqual(['Assets', 'notes.txt', 'photo.png']);
    expect(service.isEntryAccepted(service.entries()[1])).toBe(false);
    expect(service.isEntryAccepted(service.entries()[2])).toBe(true);
  });

  it('imports selected files from backend and resolves real File objects', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/status')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            dropbox: { configured: true, connected: true },
            onedrive: { configured: false, connected: false }
          })
        };
      }
      if (url.includes('/dropbox/files')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ entries: [] })
        };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'X-Dropbox-Filename': 'sample.pdf' }),
        blob: async () => new Blob(['pdf-bytes'], { type: 'application/pdf' })
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const importPromise = service.openImportPicker({ acceptExtensions: ['pdf'] });
    await Promise.resolve();
    service.selectedPaths.set(['/docs/sample.pdf']);
    await service.confirmImport();

    const files = await importPromise;
    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('sample.pdf');
    expect(service.activeModal()).toBeNull();
  });

  it('exports files via multipart upload and resolves upload metadata', async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/status')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            dropbox: { configured: true, connected: true },
            onedrive: { configured: false, connected: false }
          })
        };
      }
      if (url.includes('/dropbox/files')) {
        return { ok: true, status: 200, json: async () => ({ entries: [] }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          id: 'id:99',
          name: 'out.png',
          pathDisplay: '/Acklet Exports/out.png',
          size: 512,
          webUrl: 'https://www.dropbox.com/home/Acklet%20Exports'
        })
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const exportPromise = service.openExportModal({
      files: [{ blob: new Blob(['img']), fileName: 'out.png' }]
    });
    await Promise.resolve();
    await service.confirmExport();

    const res = await exportPromise;
    expect(res?.uploaded[0].pathDisplay).toBe('/Acklet Exports/out.png');
    expect(service.exportSuccess()?.uploaded[0].name).toBe('out.png');
  });
});
