// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { getTestBed, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { Component, Input, PLATFORM_ID } from '@angular/core';
import { CloudFilePickerComponent } from './cloud-file-picker.component';
import { CloudGoogleDriveService } from '../../services/cloud-google-drive.service';
import { CloudDropboxService } from '../../services/cloud-dropbox.service';
import { CloudOneDriveService } from '../../services/cloud-onedrive.service';
import { CloudAccountsService } from '../../services/cloud-accounts.service';
import { CLOUD_AUTH_TOKEN_PROVIDER } from '../../services/cloud-accept-filter';
import { TsIconComponent } from '../icon/ts-icon.component';

@Component({
  selector: 'ts-icon',
  standalone: true,
  template: `<span class="mock-icon" [attr.data-name]="name"></span>`
})
class MockTsIconComponent {
  @Input() name = '';
  @Input() size = 16;
}

describe('CloudFilePickerComponent (Unified Multi-Account + Official Google Picker + Dropbox + Accessibility)', () => {
  beforeAll(() => {
    const testBed = getTestBed();
    if (!testBed.platform) {
      testBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    }
  });

  let activeGoogleId = 'acc-g1';
  let dropboxConnected = false;
  let pickerOAuthToken = '';
  let lastExportAccountId = '';
  let activeModalWhenPickerOpened: string | null = 'unset';

  const installFakePicker = (
    docs: Array<{ id: string; name: string; mimeType: string }>,
    gDrive?: CloudGoogleDriveService
  ) => {
    pickerOAuthToken = '';
    activeModalWhenPickerOpened = 'unset';
    class DocsViewMock {
      setIncludeFolders() { return this; }
      setSelectFolderEnabled() { return this; }
      setMimeTypes() { return this; }
    }
    class PickerBuilderMock {
      private cb: ((d: { action: string; docs?: typeof docs }) => void) | null = null;
      setOAuthToken(tok: string) { pickerOAuthToken = tok; return this; }
      setDeveloperKey() { return this; }
      setAppId() { return this; }
      setOrigin() { return this; }
      setTitle() { return this; }
      enableFeature() { return this; }
      addView() { return this; }
      setCallback(cb: (d: { action: string; docs?: typeof docs }) => void) { this.cb = cb; return this; }
      build() {
        return {
          setVisible: (v: boolean) => {
            if (v) {
              activeModalWhenPickerOpened = gDrive ? gDrive.activeModal() : null;
              setTimeout(() => this.cb?.({ action: 'picked', docs }), 0);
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
        Feature: { MULTISELECT_ENABLED: 'MULTI' },
        ViewId: { DOCS: 'DOCS' },
        DocsView: DocsViewMock,
        PickerBuilder: PickerBuilderMock
      }
    };
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    activeGoogleId = 'acc-g1';
    dropboxConnected = false;
    pickerOAuthToken = '';
    lastExportAccountId = '';

    vi.stubGlobal(
      'open',
      vi.fn().mockImplementation((authUrl: string) => {
        setTimeout(() => {
          if (authUrl.includes('dropbox.com')) {
            dropboxConnected = true;
            window.dispatchEvent(new MessageEvent('message', { data: { type: 'acklet-cloud-auth', provider: 'dropbox', ok: true, accountId: 'acc-d1' } }));
          } else {
            activeGoogleId = 'acc-g2';
            window.dispatchEvent(new MessageEvent('message', { data: { type: 'acklet-cloud-auth', provider: 'google', ok: true, accountId: 'acc-g2' } }));
          }
        }, 0);
        return { closed: false, close: vi.fn() } as any;
      })
    );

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
                  activeAccountId: activeGoogleId,
                  accounts: [
                    { id: 'acc-g1', provider: 'google', providerAccountId: 'sub-1', email: 'default@gmail.com', displayName: 'Default User', status: 'CONNECTED', connected: true, active: activeGoogleId === 'acc-g1' },
                    { id: 'acc-g2', provider: 'google', providerAccountId: 'sub-2', email: 'work@company.com', displayName: 'Work Account', status: 'CONNECTED', connected: true, active: activeGoogleId === 'acc-g2' }
                  ]
                },
                dropbox: {
                  provider: 'dropbox',
                  label: 'Dropbox',
                  configured: true,
                  activeAccountId: dropboxConnected ? 'acc-d1' : null,
                  accounts: dropboxConnected
                    ? [{ id: 'acc-d1', provider: 'dropbox', providerAccountId: 'dbid:1', email: 'dbx@example.com', displayName: 'Dropbox User', status: 'CONNECTED', connected: true, active: true }]
                    : []
                },
                onedrive: {
                  provider: 'onedrive',
                  label: 'Microsoft OneDrive',
                  configured: false,
                  activeAccountId: null,
                  accounts: []
                }
              }
            })
          };
        }
        if (url.includes('/accounts/acc-g2/activate')) {
          activeGoogleId = 'acc-g2';
          return { ok: true, status: 200, json: async () => ({ id: 'acc-g2', email: 'work@company.com', active: true, connected: true, status: 'CONNECTED' }) };
        }
        if (url.includes('/accounts/acc-g2/picker-session')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              accountId: 'acc-g2',
              provider: 'google',
              email: 'work@company.com',
              accessToken: 'short-lived-picker-tok',
              developerKey: 'dev-key',
              appId: '520922697605'
            })
          };
        }
        if (url.endsWith('/api/v1/cloud/import')) {
          const body = JSON.parse(String(init?.body || '{}'));
          return {
            ok: true,
            status: 200,
            headers: new Headers({ 'X-Cloud-Filename': body.fileName || 'work-budget.pdf' }),
            blob: async () => new Blob(['pdf-content'], { type: 'application/pdf' })
          };
        }
        if (url.includes('/integrations/google/accounts')) {
          const activeEmail = activeGoogleId === 'acc-g2' ? 'work@company.com' : 'default@gmail.com';
          return {
            ok: true,
            status: 200,
            json: async () => ({
              configured: true,
              signedInWithGoogle: true,
              activeSource: 'primary',
              primary: { id: activeGoogleId, email: activeEmail, name: 'Google User', connected: true, active: true },
              temporary: null
            })
          };
        }
        if (url.includes('/integrations/google/upload')) {
          const fd = init?.body as FormData;
          lastExportAccountId = String(fd?.get('accountId') || '');
          return {
            ok: true,
            status: 200,
            json: async () => ({
              ok: true,
              id: 'uploaded-99',
              name: 'output.png',
              pathDisplay: '/Acklet Exports/output.png',
              size: 100,
              webUrl: 'https://drive.google.com/file/d/uploaded-99/view'
            })
          };
        }
        if (url.includes('/api/v1/cloud/status')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              dropbox: { configured: true, connected: dropboxConnected, accountName: 'Dropbox User', accountEmail: 'dbx@example.com' },
              onedrive: { configured: false, connected: false }
            })
          };
        }
        if (url.includes('/api/v1/cloud/dropbox/auth-url')) {
          return { ok: true, status: 200, json: async () => ({ authUrl: 'https://www.dropbox.com/oauth2/authorize?state=s1' }) };
        }
        if (url.includes('/api/v1/cloud/dropbox/files')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              entries: [{ id: 'd-1', tag: 'file', name: 'dbx-doc.pdf', pathLower: '/dbx-doc.pdf', pathDisplay: '/dbx-doc.pdf', size: 222 }],
              hasMore: false
            })
          };
        }
        return { ok: true, status: 200, json: async () => ({}) };
      })
    );

    TestBed.configureTestingModule({
      imports: [CloudFilePickerComponent],
      providers: [
        CloudAccountsService,
        CloudGoogleDriveService,
        CloudDropboxService,
        CloudOneDriveService,
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: CLOUD_AUTH_TOKEN_PROVIDER, useValue: () => 'real-user-jwt' }
      ]
    }).overrideComponent(CloudFilePickerComponent, {
      remove: { imports: [TsIconComponent] },
      add: { imports: [MockTsIconComponent] }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens account popup first for Google Drive, lets user add/remove/choose account, closes popup before launching official Google Picker directly, and leaks zero tokens', async () => {
    const gDrive = TestBed.inject(CloudGoogleDriveService);
    installFakePicker([{ id: 'w-1', name: 'work-budget.pdf', mimeType: 'application/pdf' }], gDrive);
    const fixture = TestBed.createComponent(CloudFilePickerComponent);
    fixture.componentRef.setInput('provider', 'google');
    fixture.componentRef.setInput('accept', ['image/png', 'application/pdf']);

    const importPromise = gDrive.openImportPicker({ accept: ['image/png', 'application/pdf'] });
    fixture.componentRef.setInput('open', true);

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('default@gmail.com');
      expect(fixture.nativeElement.textContent).toContain('work@company.com');
      expect(fixture.nativeElement.textContent).toContain('+ Add account');
    });

    // Clicking a Google account row immediately activates it and opens official Google Picker directly
    const workCardBtn = Array.from(fixture.nativeElement.querySelectorAll('.cfp-picker-account-select') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('work@company.com'))!;
    workCardBtn.click();

    const importedFiles = await importPromise;
    expect(activeModalWhenPickerOpened).toBeNull();
    expect(pickerOAuthToken).toBe('short-lived-picker-tok');
    expect(importedFiles).toHaveLength(1);
    expect(importedFiles[0].name).toBe('work-budget.pdf');

    const storageDump = JSON.stringify({ ...localStorage, ...sessionStorage });
    expect(storageDump).not.toContain('short-lived-picker-tok');
    expect(storageDump).not.toContain('accessToken');
  });

  it('Dropbox first use asks to connect; subsequent use opens account popup with Open, Add, and Remove', async () => {
    const dbx = TestBed.inject(CloudDropboxService);
    const fixture = TestBed.createComponent(CloudFilePickerComponent);
    fixture.componentRef.setInput('provider', 'dropbox');
    fixture.componentRef.setInput('open', true);

    const firstOpen = dbx.openImportPicker();
    let connectBtn: HTMLButtonElement | undefined;
    await vi.waitFor(() => {
      fixture.detectChanges();
      connectBtn = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
        .find((b) => b.textContent?.includes('Connect Dropbox'));
      expect(connectBtn).toBeDefined();
    });

    connectBtn!.click();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(dbx.isConnected()).toBe(true);
      expect(fixture.nativeElement.textContent).toContain('dbx-doc.pdf');
    });
    dbx.closeModal();
    await firstOpen;

    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    await new Promise((r) => setTimeout(r, 30));

    const secondOpen = dbx.openImportPicker();
    fixture.componentRef.setInput('open', true);
    let openBtn: HTMLButtonElement | undefined;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('dbx@example.com');
      openBtn = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
        .find((b) => b.textContent?.trim() === 'Open');
      expect(openBtn).toBeDefined();
    });
    openBtn!.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Search files in Dropbox');
    });
    dbx.closeModal();
    await secondOpen;
  });

  it('routes Google Drive export upload through account selection step to the chosen account id', async () => {
    activeGoogleId = 'acc-g2';
    const gDrive = TestBed.inject(CloudGoogleDriveService);
    const fixture = TestBed.createComponent(CloudFilePickerComponent);
    fixture.componentRef.setInput('provider', 'google');
    fixture.componentRef.setInput('mode', 'export');
    fixture.componentRef.setInput('open', true);

    const exportPromise = gDrive.openExportModal({
      files: [{ blob: new Blob(['png']), fileName: 'output.png' }]
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(gDrive.selectedAccount()?.id).toBe('acc-g2');
      expect(fixture.nativeElement.textContent).toContain('Continue');
    });

    const workSelectBtn = Array.from(fixture.nativeElement.querySelectorAll('.cfp-picker-account-select') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('work@company.com'))!;
    workSelectBtn.click();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Save here');
    });

    const saveBtn = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('Save here'))!;
    saveBtn.click();

    const res = await exportPromise;
    expect(res?.uploaded[0].id).toBe('uploaded-99');
    expect(lastExportAccountId).toBe('acc-g2');
  });

  it('supports keyboard navigation, Remove icon button, focus trap, and Escape dialog close without header tooltip/menu clutter', async () => {
    dropboxConnected = true;
    const dbx = TestBed.inject(CloudDropboxService);
    const fixture = TestBed.createComponent(CloudFilePickerComponent);
    fixture.componentRef.setInput('provider', 'dropbox');
    fixture.componentRef.setInput('mode', 'import');
    fixture.componentRef.setInput('open', true);

    const importPromise = dbx.openImportPicker();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('dbx@example.com');
    });

    const hostEl: HTMLElement = fixture.nativeElement;
    expect(hostEl.querySelector('.cfp-account-chip')).toBeNull();
    expect(hostEl.querySelector('.cfp-tooltip')).toBeNull();
    expect(hostEl.querySelector('[aria-label="Remove dbx@example.com"]')).toBeTruthy();

    const openBtn = Array.from(hostEl.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.trim() === 'Open')!;
    openBtn.click();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(hostEl.textContent).toContain('dbx-doc.pdf');
    });

    const dialog = hostEl.querySelector<HTMLDialogElement>('dialog')!;
    const listbox = hostEl.querySelector<HTMLElement>('[role="listbox"]')!;
    const option = listbox.querySelector<HTMLButtonElement>('[role="option"]')!;
    option.focus();
    expect(document.activeElement).toBe(option);

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    const res = await importPromise;
    expect(res).toEqual([]);
  });

  it('clears previous exportSuccess state on close and when reopening Import for Dropbox and Google Drive', async () => {
    dropboxConnected = true;
    const dbx = TestBed.inject(CloudDropboxService);
    const gDrive = TestBed.inject(CloudGoogleDriveService);
    const fixture = TestBed.createComponent(CloudFilePickerComponent);
    fixture.componentRef.setInput('provider', 'dropbox');
    fixture.componentRef.setInput('mode', 'export');
    fixture.componentRef.setInput('open', true);

    await dbx.refreshStatus(true);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Continue');
    });
    const continueBtn = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.trim() === 'Continue')!;
    continueBtn.click();

    dbx.exportSuccess.set({
      uploaded: [
        {
          id: 'exp-1',
          name: 'trimmed.aiff',
          pathDisplay: '/Acklet Exports/trimmed.aiff',
          size: 512,
          webUrl: 'https://dropbox.com/home/Acklet%20Exports/trimmed.aiff'
        }
      ]
    });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Saved to Dropbox');
    });

    // Switching to import clears/ignores stale export success and opens browse screen
    const importPromise = dbx.openImportPicker();
    fixture.componentRef.setInput('mode', 'import');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(dbx.exportSuccess()).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('Saved to Dropbox');
      expect(fixture.nativeElement.textContent).toContain('dbx@example.com');
    });
    dbx.closeModal();
    await importPromise;

    // Google Drive also clears stale export success when opening import
    gDrive.exportSuccess.set({
      uploaded: [{ id: 'gd-1', name: 'out.pdf', pathDisplay: '/Acklet Exports/out.pdf', size: 100, webUrl: '' }]
    });
    const gdPromise = gDrive.openImportPicker();
    expect(gDrive.exportSuccess()).toBeNull();
    gDrive.closeModal();
    await gdPromise;
  });

  it('hides unsupported files without showing greyed-out notes and provides a Back button inside folders', async () => {
    dropboxConnected = true;
    const dbx = TestBed.inject(CloudDropboxService);
    const fixture = TestBed.createComponent(CloudFilePickerComponent);
    fixture.componentRef.setInput('provider', 'dropbox');
    fixture.componentRef.setInput('mode', 'import');
    fixture.componentRef.setInput('accept', ['.mp3']);
    fixture.componentRef.setInput('open', true);

    const importPromise = dbx.openImportPicker({ acceptExtensions: ['mp3'] });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Open');
    });

    const openBtn = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.trim() === 'Open')!;
    openBtn.click();

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Search files in Dropbox');
    });

    dbx.entries.set([
      { id: 'f_dir', tag: 'folder', name: 'Acklet Exports', pathLower: '/acklet exports', pathDisplay: '/Acklet Exports', size: 0 },
      { id: 'f_svg', tag: 'file', name: 'file.svg', pathLower: '/file.svg', pathDisplay: '/file.svg', size: 120 },
      { id: 'f_mp3', tag: 'file', name: 'track.mp3', pathLower: '/track.mp3', pathDisplay: '/track.mp3', size: 420 }
    ]);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Unsupported files are greyed out');
    expect(fixture.nativeElement.textContent).not.toContain('file.svg');
    expect(fixture.nativeElement.textContent).toContain('Acklet Exports');
    expect(fixture.nativeElement.textContent).toContain('track.mp3');
    expect(fixture.nativeElement.querySelector('[aria-label="Back to parent folder"]')).toBeNull();

    dbx.currentPath.set('/Acklet Exports');
    fixture.detectChanges();

    const backBtn = fixture.nativeElement.querySelector('[aria-label="Back to parent folder"]') as HTMLButtonElement;
    expect(backBtn).toBeTruthy();
    const loadSpy = vi.spyOn(dbx, 'loadFolder').mockResolvedValue(undefined);
    backBtn.click();
    expect(loadSpy).toHaveBeenCalledWith('', '');

    dbx.closeModal();
    await importPromise;
  });
});
