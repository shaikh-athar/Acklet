// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { PLATFORM_ID } from '@angular/core';
import { CloudGoogleDriveService } from './cloud-google-drive.service';
import { CloudAccountsService } from './cloud-accounts.service';
import { CloudFileImportService } from './cloud-file-import.service';
import { CLOUD_AUTH_TOKEN_PROVIDER } from './cloud-accept-filter';

describe('CloudGoogleDriveService (Multi-Account + Official Google Picker)', () => {
  let service: CloudGoogleDriveService;
  let cloudAccounts: CloudAccountsService;
  let pickerTokenPassed = '';
  let pickerMultiEnabled = false;
  let pickerTitle = '';
  let lastImportAccountId = '';

  const installFakeGooglePicker = (docsToReturn: Array<{ id: string; name: string; mimeType: string }>) => {
    pickerTokenPassed = '';
    pickerMultiEnabled = false;
    pickerTitle = '';

    class DocsViewMock {
      setIncludeFolders() { return this; }
      setSelectFolderEnabled() { return this; }
      setMimeTypes() { return this; }
    }

    class PickerBuilderMock {
      private cb: ((data: { action: string; docs?: typeof docsToReturn }) => void) | null = null;
      setOAuthToken(tok: string) { pickerTokenPassed = tok; return this; }
      setDeveloperKey() { return this; }
      setAppId() { return this; }
      setOrigin() { return this; }
      setTitle(t: string) { pickerTitle = t; return this; }
      enableFeature(f: string) {
        if (f === 'MULTISELECT_ENABLED') pickerMultiEnabled = true;
        return this;
      }
      addView() { return this; }
      setCallback(cb: (data: { action: string; docs?: typeof docsToReturn }) => void) {
        this.cb = cb;
        return this;
      }
      build() {
        return {
          setVisible: (visible: boolean) => {
            if (visible && this.cb) {
              setTimeout(() => this.cb?.({ action: 'picked', docs: docsToReturn }), 0);
            }
          }
        };
      }
    }

    (window as unknown as { gapi: unknown; google: unknown }).gapi = {
      load: (_name: string, opts: { callback: () => void }) => opts.callback()
    };
    (window as unknown as { google: unknown }).google = {
      picker: {
        Action: { PICKED: 'picked', CANCEL: 'cancel' },
        Feature: { MULTISELECT_ENABLED: 'MULTISELECT_ENABLED' },
        ViewId: { DOCS: 'DOCS' },
        DocsView: DocsViewMock,
        PickerBuilder: PickerBuilderMock
      }
    };
  };

  beforeAll(() => {
    const testBed = getTestBed();
    if (!testBed.platform) {
      testBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    }
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    lastImportAccountId = '';

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/api/v1/cloud/accounts')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              signedInWithGoogle: true,
              providers: {
                google: {
                  provider: 'google',
                  label: 'Google Drive',
                  configured: true,
                  activeAccountId: 'acc-g1',
                  accounts: [
                    {
                      id: 'acc-g1',
                      provider: 'google',
                      providerAccountId: 'sub-1',
                      email: 'personal@gmail.com',
                      displayName: 'Personal',
                      status: 'CONNECTED',
                      connected: true,
                      active: true
                    },
                    {
                      id: 'acc-g2',
                      provider: 'google',
                      providerAccountId: 'sub-2',
                      email: 'work@company.com',
                      displayName: 'Work',
                      status: 'CONNECTED',
                      connected: true,
                      active: false
                    }
                  ]
                },
                dropbox: { provider: 'dropbox', label: 'Dropbox', configured: true, activeAccountId: null, accounts: [] },
                onedrive: { provider: 'onedrive', label: 'Microsoft OneDrive', configured: false, activeAccountId: null, accounts: [] }
              }
            })
          };
        }
        if (url.includes('/integrations/google/accounts')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              configured: true,
              signedInWithGoogle: true,
              activeSource: 'primary',
              primary: { id: 'acc-g1', sub: 'sub-1', email: 'personal@gmail.com', name: 'Personal', connected: true, active: true },
              temporary: null
            })
          };
        }
        if (url.includes('/accounts/acc-g2/activate')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'acc-g2', email: 'work@company.com', active: true, status: 'CONNECTED', connected: true })
          };
        }
        if (url.includes('/accounts/acc-g2/picker-session')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              accountId: 'acc-g2',
              provider: 'google',
              email: 'work@company.com',
              accessToken: 'ephemeral-work-access-token',
              developerKey: 'picker-dev-key',
              appId: '520922697605'
            })
          };
        }
        if (url.endsWith('/api/v1/cloud/import')) {
          const body = JSON.parse(String(init?.body || '{}'));
          lastImportAccountId = body.accountId || '';
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'X-Cloud-Filename': body.fileName || 'doc.pdf' }),
            blob: async () => new Blob(['bytes'], { type: 'application/pdf' })
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    TestBed.configureTestingModule({
      providers: [
        CloudAccountsService,
        CloudFileImportService,
        CloudGoogleDriveService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: CLOUD_AUTH_TOKEN_PROVIDER, useValue: () => 'real-jwt-token' }
      ]
    });
    cloudAccounts = TestBed.inject(CloudAccountsService);
    service = TestBed.inject(CloudGoogleDriveService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads multiple Google accounts, opens official Google Picker with selected account token, imports via backend, and keeps zero tokens in storage', async () => {
    await cloudAccounts.refresh(true);
    await service.refreshAccounts(true);

    expect(service.connectedAccounts()).toHaveLength(2);
    expect(service.selectedAccount()?.email).toBe('personal@gmail.com');

    await service.selectAccount('acc-g2');
    expect(service.selectedAccount()?.email).toBe('work@company.com');

    installFakeGooglePicker([
      { id: 'doc-1', name: 'Q4-Plan.docx', mimeType: 'application/vnd.google-apps.document' },
      { id: 'doc-2', name: 'budget.pdf', mimeType: 'application/pdf' }
    ]);

    const importPromise = service.openImportPicker({ accept: ['application/pdf', 'docx'], multiple: true });
    await Promise.resolve();
    const files = await service.launchGooglePickerForSelectedAccount();
    const resolved = await importPromise;

    expect(pickerTokenPassed).toBe('ephemeral-work-access-token');
    expect(pickerTitle).toContain('work@company.com');
    expect(pickerMultiEnabled).toBe(true);
    expect(lastImportAccountId).toBe('acc-g2');
    expect(files).toHaveLength(2);
    expect(resolved).toHaveLength(2);
    expect(resolved[0].name).toBe('Q4-Plan.docx');
    expect(resolved[1].name).toBe('budget.pdf');

    // Zero OAuth tokens persisted to browser storage
    const storageDump = JSON.stringify({ ...localStorage, ...sessionStorage });
    expect(storageDump).not.toContain('ephemeral-work-access-token');
    expect(storageDump).not.toContain('accessToken');
  });

  it('routes single-account export to the chosen Google account id', async () => {
    let exportedFormData: FormData | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
        if (url.includes('/integrations/google/upload')) {
          exportedFormData = init?.body as FormData;
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              id: 'up-1',
              name: 'export.pdf',
              pathDisplay: '/Acklet Exports/export.pdf',
              size: 12,
              webUrl: 'https://drive.google.com/file/d/up-1/view'
            })
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            configured: true,
            signedInWithGoogle: false,
            activeSource: 'primary',
            primary: { id: 'acc-g1', email: 'personal@gmail.com', connected: true, active: true },
            temporary: null,
            providers: {
              google: {
                provider: 'google',
                label: 'Google Drive',
                configured: true,
                activeAccountId: 'acc-g1',
                accounts: [{ id: 'acc-g1', provider: 'google', providerAccountId: 'sub-1', email: 'personal@gmail.com', status: 'CONNECTED', connected: true, active: true }]
              },
              dropbox: { provider: 'dropbox', label: 'Dropbox', configured: false, activeAccountId: null, accounts: [] },
              onedrive: { provider: 'onedrive', label: 'Microsoft OneDrive', configured: false, activeAccountId: null, accounts: [] }
            }
          })
        };
      })
    );

    const exportPromise = service.openExportModal({
      files: [{ blob: new Blob(['abc']), fileName: 'export.pdf' }]
    });
    await service.refreshAccounts(true);
    await service.confirmExport();
    const res = await exportPromise;

    expect(res?.uploaded[0].id).toBe('up-1');
    expect(exportedFormData?.get('accountId')).toBe('acc-g1');
  });
});
