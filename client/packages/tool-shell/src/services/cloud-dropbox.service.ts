import { Injectable, signal, computed, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  CLOUD_AUTH_TOKEN_PROVIDER,
  CloudAccountsState,
  CloudPickerBreadcrumb,
  CloudPickerEntry,
  CloudPickerError,
  UnifiedCloudAccount,
  buildCloudFetchInitAsync,
  inferMimeFromFilename,
  isCloudEntryAccepted,
  normalizeAcceptTokens
} from './cloud-accept-filter';
import { CloudAccountsService } from './cloud-accounts.service';
import { CloudFileImportService } from './cloud-file-import.service';

import { tKey } from '@acklet/shared';
export interface CloudProviderStatus {
  configured: boolean;
  connected: boolean;
  appKey?: string;
  accountName?: string;
  accountEmail?: string;
}

export interface CloudStatusResponse {
  dropbox: CloudProviderStatus;
  onedrive: CloudProviderStatus;
}

export interface DropboxEntry {
  id: string;
  tag: 'folder' | 'file' | string;
  name: string;
  pathLower: string;
  pathDisplay: string;
  size: number;
  serverModified?: string;
}

export interface CloudExportFilePayload {
  blob: Blob;
  fileName: string;
}

export interface CloudExportJobPayload {
  jobId: string;
  fileId: string;
  fileName: string;
}

export interface CloudExportOptions {
  title?: string;
  files?: CloudExportFilePayload[];
  jobFile?: CloudExportJobPayload;
  defaultFolder?: string;
}

export interface CloudImportOptions {
  title?: string;
  accept?: readonly string[];
  acceptExtensions?: readonly string[];
  multiple?: boolean;
  accountId?: string;
}

export interface CloudExportResult {
  uploaded: Array<{
    id: string;
    name: string;
    pathDisplay: string;
    size: number;
    webUrl: string;
  }>;
}

@Injectable({ providedIn: 'root' })
export class CloudDropboxService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly getToken = inject(CLOUD_AUTH_TOKEN_PROVIDER, { optional: true });
  private readonly cloudAccounts = inject(CloudAccountsService);
  private readonly fileImportService = inject(CloudFileImportService);
  private readonly apiBase = '/api/v1/cloud';

  readonly isConfigured = signal<boolean>(false);
  readonly isConnected = signal<boolean>(false);
  readonly accountName = signal<string>('');
  readonly accountEmail = signal<string>('');
  readonly selectedAccountId = signal<string | null>(null);
  readonly statusLoaded = signal<boolean>(false);

  readonly connectedAccounts = computed<UnifiedCloudAccount[]>(() =>
    this.cloudAccounts.dropboxSnapshot().accounts
  );

  readonly activeAccount = computed<UnifiedCloudAccount | null>(() => {
    const accounts = this.connectedAccounts();
    const chosenId = this.selectedAccountId();
    if (chosenId) {
      const explicit = accounts.find((a) => a.id === chosenId && a.status === 'CONNECTED');
      if (explicit) return explicit;
    }
    return this.cloudAccounts.activeAccountFor('dropbox');
  });

  // Active modal state
  readonly activeModal = signal<'import' | 'export' | null>(null);
  readonly modalTitle = signal<string>('Dropbox');
  readonly multipleSelect = signal<boolean>(true);
  readonly acceptExtensions = signal<readonly string[]>([]);

  readonly currentPath = signal<string>('');
  readonly searchQuery = signal<string>('');
  readonly entries = signal<DropboxEntry[]>([]);
  readonly cursor = signal<string | null>(null);
  readonly hasMore = signal<boolean>(false);
  readonly selectedPaths = signal<string[]>([]);
  readonly isLoadingList = signal<boolean>(false);
  readonly isLoadingMore = signal<boolean>(false);
  readonly isTransferring = signal<boolean>(false);
  readonly errorState = signal<CloudPickerError | null>(null);
  readonly errorMessage = signal<string>('');

  readonly pickerEntries = computed<CloudPickerEntry[]>(() =>
    this.entries().map((entry) => ({
      id: entry.pathLower || entry.pathDisplay || entry.id,
      name: entry.name,
      isFolder: entry.tag === 'folder',
      mimeType: entry.tag === 'folder' ? 'application/vnd.dropbox.folder' : inferMimeFromFilename(entry.name),
      size: entry.size || 0,
      modifiedTime: entry.serverModified,
      path: entry.pathDisplay || entry.pathLower
    }))
  );

  readonly breadcrumbs = computed<CloudPickerBreadcrumb[]>(() => {
    const raw = this.currentPath();
    const parts = raw.split('/').filter(Boolean);
    const crumbs: CloudPickerBreadcrumb[] = [{ id: '', label: 'Dropbox', path: '' }];
    let acc = '';
    for (const part of parts) {
      acc += `/${part}`;
      crumbs.push({ id: acc, label: part, path: acc });
    }
    return crumbs;
  });

  readonly accountsState = computed<CloudAccountsState>(() => {
    const active = this.activeAccount();
    const connected = Boolean(active) || this.isConnected();
    const email = active?.email || this.accountEmail();
    const name = active?.displayName || active?.name || this.accountName();
    return {
      configured: this.isConfigured() || this.cloudAccounts.dropboxSnapshot().configured,
      signedInWithGoogle: false,
      activeSource: connected ? 'primary' : 'none',
      primary: connected
        ? {
            id: active?.id,
            providerAccountId: active?.providerAccountId,
            email: email || name || 'Connected Dropbox',
            name,
            avatarUrl: active?.avatarUrl,
            status: active?.status,
            connected: true,
            isDefault: true,
            active: true
          }
        : null,
      temporary: null
    };
  });

  // Export state
  readonly exportFolder = signal<string>('/Acklet Exports');
  readonly exportFileName = signal<string>('');
  readonly exportFileCount = signal<number>(1);
  readonly exportSuccess = signal<CloudExportResult | null>(null);

  private statusPromise: Promise<CloudStatusResponse> | null = null;
  private importResolver: ((files: File[]) => void) | null = null;
  private exportResolver: ((res: CloudExportResult | null) => void) | null = null;
  private pendingExportOptions: CloudExportOptions | null = null;

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      void this.refreshStatus();
    }
  }

  async refreshStatus(force = false): Promise<CloudStatusResponse> {
    if (!isPlatformBrowser(this.platformId)) {
      return {
        dropbox: { configured: false, connected: false },
        onedrive: { configured: false, connected: false }
      };
    }
    if (!force && this.statusPromise) {
      return this.statusPromise;
    }

    this.statusPromise = (async () => {
      try {
        const resp = await fetch(`${this.apiBase}/status`, await buildCloudFetchInitAsync(this.getToken, {
          method: 'GET'
        }));
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        const data = (await resp.json()) as CloudStatusResponse;
        const dbx = data?.dropbox ?? { configured: false, connected: false };
        this.isConfigured.set(Boolean(dbx.configured));
        this.isConnected.set(Boolean(dbx.connected));
        this.accountName.set(dbx.accountName || '');
        this.accountEmail.set(dbx.accountEmail || '');
        this.statusLoaded.set(true);
        void this.cloudAccounts.refresh(force);
        return data;
      } catch {
        this.statusLoaded.set(true);
        return {
          dropbox: { configured: false, connected: false },
          onedrive: { configured: false, connected: false }
        };
      }
    })();

    return this.statusPromise;
  }

  async addAnotherAccount(): Promise<boolean> {
    const res = await this.cloudAccounts.connectAccount('dropbox', { mode: 'add' });
    if (res.ok) {
      if (res.accountId) this.selectedAccountId.set(res.accountId);
      await this.refreshStatus(true);
      this.setError(null);
      if (this.activeModal()) {
        await this.loadFolder('', this.searchQuery());
      }
      return true;
    }
    if (this.cloudAccounts.errorMessage()) {
      this.setError({ message: this.cloudAccounts.errorMessage() });
    }
    return false;
  }

  async selectAccount(accountId: string): Promise<boolean> {
    const ok = await this.cloudAccounts.activateAccount(accountId);
    if (!ok) {
      if (this.cloudAccounts.errorMessage()) {
        this.setError({ message: this.cloudAccounts.errorMessage(), needsReauth: true });
      }
      return false;
    }
    this.selectedAccountId.set(accountId);
    await this.refreshStatus(true);
    this.selectedPaths.set([]);
    this.searchQuery.set('');
    if (this.activeModal()) {
      await this.loadFolder('', '');
    }
    return true;
  }

  async reconnectAccount(accountId: string): Promise<boolean> {
    const res = await this.cloudAccounts.reconnectAccount(accountId, 'dropbox');
    if (res.ok) {
      if (res.accountId) this.selectedAccountId.set(res.accountId);
      await this.refreshStatus(true);
      this.setError(null);
      if (this.activeModal()) {
        await this.loadFolder(this.currentPath(), this.searchQuery());
      }
      return true;
    }
    if (this.cloudAccounts.errorMessage()) {
      this.setError({ message: this.cloudAccounts.errorMessage() });
    }
    return false;
  }

  async disconnectAccount(accountId?: string): Promise<void> {
    if (!accountId) {
      await this.disconnect();
      return;
    }
    await this.cloudAccounts.disconnectAccount(accountId);
    if (this.selectedAccountId() === accountId) {
      this.selectedAccountId.set(null);
    }
    await this.refreshStatus(true);
    if (!this.isConnected()) {
      this.entries.set([]);
      this.selectedPaths.set([]);
    } else if (this.activeModal()) {
      await this.loadFolder('', '');
    }
  }

  async connect(): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) return false;
    this.errorMessage.set('');

    try {
      const origin = encodeURIComponent(window.location.origin);
      const resp = await fetch(`${this.apiBase}/dropbox/auth-url?origin=${origin}`, await buildCloudFetchInitAsync(this.getToken, {
        method: 'GET'
      }));
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        this.errorMessage.set(err?.message || 'Dropbox integration is not configured on the server yet.');
        return false;
      }
      const { authUrl } = (await resp.json()) as { authUrl: string };
      if (!authUrl) {
        this.errorMessage.set(tKey('shell.cloudDropbox.unableToInitializeDropboxLogin'));
        return false;
      }

      const width = 620;
      const height = 700;
      const left = Math.max(0, Math.round((window.screen.width - width) / 2));
      const top = Math.max(0, Math.round((window.screen.height - height) / 2));
      const popup = window.open(
        authUrl,
        'acklet-dropbox-auth',
        `width=${width},height=${height},left=${left},top=${top},noopener=no`
      );
      if (!popup) {
        this.errorMessage.set(tKey('shell.cloudDropbox.popUpBlockedByYourBrowser'));
        return false;
      }

      const ok = await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (result: boolean) => {
          if (settled) return;
          settled = true;
          window.removeEventListener('message', onMessage);
          window.clearInterval(pollTimer);
          resolve(result);
        };

        const onMessage = (event: MessageEvent) => {
          const payload = event.data;
          if (
            payload &&
            typeof payload === 'object' &&
            payload.type === 'acklet-cloud-auth' &&
            payload.provider === 'dropbox'
          ) {
            finish(Boolean(payload.ok));
          }
        };

        window.addEventListener('message', onMessage);

        const pollTimer = window.setInterval(() => {
          if (popup.closed) {
            // Give postMessage 250ms grace in case message arrived right as popup closed
            window.setTimeout(() => finish(false), 250);
          }
        }, 300);
      });

      const status = await this.refreshStatus(true);
      const connected = ok || Boolean(status?.dropbox?.connected);
      if (!connected) {
        this.errorMessage.set(tKey('shell.cloudDropbox.dropboxConnectionWasCancelled'));
      } else {
        this.errorMessage.set('');
      }
      return connected;
    } catch {
      this.errorMessage.set(tKey('shell.cloudDropbox.failedToConnectToDropbox'));
      return false;
    }
  }

  async disconnect(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      await fetch(`${this.apiBase}/dropbox/disconnect`, await buildCloudFetchInitAsync(this.getToken, {
        method: 'POST'
      }));
    } catch {
      // Ignore network errors while clearing local view
    }
    this.isConnected.set(false);
    this.accountName.set('');
    this.accountEmail.set('');
    this.entries.set([]);
    this.selectedPaths.set([]);
  }

  async openImportPicker(options: CloudImportOptions = {}): Promise<File[]> {
    if (!isPlatformBrowser(this.platformId)) return [];

    if (this.importResolver) {
      this.importResolver([]);
      this.importResolver = null;
    }

    if (options.accountId) {
      this.selectedAccountId.set(options.accountId);
    }

    this.modalTitle.set(options.title || 'Import from Dropbox');
    this.acceptExtensions.set(
      normalizeAcceptTokens([...(options.accept || []), ...(options.acceptExtensions || [])])
    );
    this.multipleSelect.set(options.multiple !== false);
    this.currentPath.set('');
    this.searchQuery.set('');
    this.cursor.set(null);
    this.hasMore.set(false);
    this.selectedPaths.set([]);
    this.exportSuccess.set(null);
    this.setError(null);
    this.entries.set([]);
    this.activeModal.set('import');

    const resultPromise = new Promise<File[]>((resolve) => {
      this.importResolver = resolve;
    });

    const status = await this.refreshStatus(Boolean(options.accountId));
    if (status.dropbox?.connected && this.activeModal() === 'import') {
      void this.loadFolder('');
    }

    return resultPromise;
  }

  async openExportModal(options: CloudExportOptions): Promise<CloudExportResult | null> {
    if (!isPlatformBrowser(this.platformId)) return null;

    if (this.exportResolver) {
      this.exportResolver(null);
      this.exportResolver = null;
    }

    const fileCount = options.jobFile ? 1 : (options.files?.length || 0);
    if (fileCount === 0) return null;

    this.pendingExportOptions = options;
    this.modalTitle.set(options.title || 'Save to Dropbox');
    this.exportFolder.set(options.defaultFolder || '/Acklet Exports');
    const firstName = options.jobFile?.fileName || options.files?.[0]?.fileName || 'export';
    this.exportFileName.set(firstName);
    this.exportFileCount.set(fileCount);
    this.exportSuccess.set(null);
    this.setError(null);
    this.currentPath.set('');
    this.searchQuery.set('');
    this.cursor.set(null);
    this.hasMore.set(false);
    this.entries.set([]);
    this.activeModal.set('export');

    const resultPromise = new Promise<CloudExportResult | null>((resolve) => {
      this.exportResolver = resolve;
    });

    const status = await this.refreshStatus();
    if (status.dropbox?.connected && this.activeModal() === 'export') {
      void this.loadFolder('');
    }

    return resultPromise;
  }

  async loadFolder(path: string, query = '', append = false): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    if (append) {
      this.isLoadingMore.set(true);
    } else {
      this.isLoadingList.set(true);
      this.cursor.set(null);
      this.hasMore.set(false);
    }
    this.setError(null);
    this.currentPath.set(path);

    try {
      const params = new URLSearchParams();
      const accId = this.activeAccount()?.id || this.selectedAccountId();
      if (accId) params.set('accountId', accId);
      if (path) params.set('path', path);
      if (query.trim()) params.set('query', query.trim());
      if (append && this.cursor()) params.set('cursor', this.cursor()!);

      const resp = await fetch(`${this.apiBase}/dropbox/files?${params.toString()}`, await buildCloudFetchInitAsync(this.getToken, {
        method: 'GET'
      }));

      if (resp.status === 401) {
        this.isConnected.set(false);
        this.setError({
          code: 'REAUTH_REQUIRED',
          message: 'Your Dropbox session expired. Please reconnect Dropbox to continue.',
          needsReauth: true
        });
        return;
      }
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        this.setError({ code: err?.code, message: err?.message || 'Unable to load Dropbox files.' });
        return;
      }

      const data = (await resp.json()) as { entries: DropboxEntry[]; cursor?: string; hasMore?: boolean };
      const sorted = [...(data.entries || [])].sort((a, b) => {
        if (a.tag === 'folder' && b.tag !== 'folder') return -1;
        if (a.tag !== 'folder' && b.tag === 'folder') return 1;
        return a.name.localeCompare(b.name);
      });
      this.entries.set(append ? [...this.entries(), ...sorted] : sorted);
      this.cursor.set(data.cursor || null);
      this.hasMore.set(Boolean(data.hasMore && data.cursor));
    } catch {
      this.setError({ message: 'Network error while listing Dropbox files.' });
    } finally {
      this.isLoadingList.set(false);
      this.isLoadingMore.set(false);
    }
  }

  async loadMore(): Promise<void> {
    if (!this.hasMore() || !this.cursor() || this.isLoadingMore()) return;
    await this.loadFolder(this.currentPath(), this.searchQuery(), true);
  }

  async connectAndReload(): Promise<boolean> {
    const ok = await this.connect();
    if (ok) {
      this.setError(null);
      await this.loadFolder(this.currentPath(), this.searchQuery());
    }
    return ok;
  }

  toggleFileSelection(entry: DropboxEntry): void {
    if (entry.tag === 'folder') {
      if (this.activeModal() === 'export') {
        this.exportFolder.set(entry.pathDisplay || `/${entry.name}`);
      }
      void this.loadFolder(entry.pathDisplay || entry.pathLower);
      return;
    }

    if (this.activeModal() !== 'import') return;
    if (!this.isEntryAccepted(entry)) return;

    const targetPath = entry.pathLower || entry.pathDisplay;
    if (!this.multipleSelect()) {
      this.selectedPaths.set([targetPath]);
      return;
    }

    this.selectedPaths.update((current) =>
      current.includes(targetPath)
        ? current.filter((p) => p !== targetPath)
        : [...current, targetPath]
    );
  }

  isEntryAccepted(entry: Pick<DropboxEntry, 'tag' | 'name'>): boolean {
    if (entry.tag === 'folder') return true;
    return isCloudEntryAccepted(
      { isFolder: false, name: entry.name, mimeType: inferMimeFromFilename(entry.name) },
      this.acceptExtensions()
    );
  }

  private setError(err: CloudPickerError | null): void {
    this.errorState.set(err);
    this.errorMessage.set(err?.message || '');
  }

  async confirmImport(): Promise<File[]> {
    const paths = this.selectedPaths();
    if (paths.length === 0 || this.isTransferring()) return [];

    this.isTransferring.set(true);
    this.setError(null);

    try {
      const files: File[] = [];
      const accId = this.activeAccount()?.id || this.selectedAccountId() || undefined;
      for (const path of paths) {
        const resp = await fetch(`${this.apiBase}/dropbox/import`, await buildCloudFetchInitAsync(this.getToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path, accountId: accId })
        }));
        if (resp.status === 401) {
          this.isConnected.set(false);
          this.setError({
            code: 'REAUTH_REQUIRED',
            message: 'Dropbox session expired. Please reconnect Dropbox.',
            needsReauth: true
          });
          return [];
        }
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          this.setError({ code: err?.code, message: err?.message || 'Failed to download file from Dropbox.' });
          return [];
        }
        const blob = await resp.blob();
        const headerName = resp.headers.get('X-Dropbox-Filename');
        const fallbackName = path.split('/').pop() || 'dropbox-file';
        const fileName = headerName || fallbackName;
        files.push(new File([blob], fileName, { type: blob.type || 'application/octet-stream' }));
      }

      const resolve = this.importResolver;
      this.importResolver = null;
      this.activeModal.set(null);
      resolve?.(files);
      return files;
    } catch {
      this.setError({ message: 'Network error while importing from Dropbox.' });
      return [];
    } finally {
      this.isTransferring.set(false);
    }
  }

  async confirmExport(): Promise<void> {
    const opts = this.pendingExportOptions;
    if (!opts || this.isTransferring()) return;

    this.isTransferring.set(true);
    this.errorMessage.set('');
    const folder = this.exportFolder().trim() || '/Acklet Exports';

    try {
      const uploaded: CloudExportResult['uploaded'] = [];

      const accId = this.activeAccount()?.id || this.selectedAccountId() || undefined;
      if (opts.jobFile) {
        const resp = await fetch(`${this.apiBase}/dropbox/export-job`, await buildCloudFetchInitAsync(this.getToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            accountId: accId,
            jobId: opts.jobFile.jobId,
            fileId: opts.jobFile.fileId,
            folderPath: folder,
            fileName: this.exportFileName().trim() || opts.jobFile.fileName
          })
        }));
        if (resp.status === 401) {
          this.isConnected.set(false);
          this.setError({ code: 'REAUTH_REQUIRED', message: 'Dropbox session expired. Please reconnect.', needsReauth: true });
          return;
        }
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          this.setError({ code: err?.code, message: err?.message || 'Failed to save file to Dropbox.' });
          return;
        }
        uploaded.push(await resp.json());
      } else if (opts.files && opts.files.length > 0) {
        for (let i = 0; i < opts.files.length; i++) {
          const item = opts.files[i];
          const chosenName = opts.files.length === 1
            ? (this.exportFileName().trim() || item.fileName)
            : item.fileName;
          const form = new FormData();
          if (accId) form.append('accountId', accId);
          form.append('file', item.blob, chosenName);
          form.append('folderPath', folder);
          form.append('fileName', chosenName);

          const resp = await fetch(`${this.apiBase}/dropbox/export`, await buildCloudFetchInitAsync(this.getToken, {
            method: 'POST',
            body: form
          }));
          if (resp.status === 401) {
            this.isConnected.set(false);
            this.setError({ code: 'REAUTH_REQUIRED', message: 'Dropbox session expired. Please reconnect.', needsReauth: true });
            return;
          }
          if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            this.setError({ code: err?.code, message: err?.message || 'Failed to save file to Dropbox.' });
            return;
          }
          uploaded.push(await resp.json());
        }
      }

      const result: CloudExportResult = { uploaded };
      this.exportSuccess.set(result);
      this.exportResolver?.(result);
      this.exportResolver = null;
    } catch {
      this.errorMessage.set(tKey('shell.cloudDropbox.networkErrorWhileUploadingToDropbox'));
    } finally {
      this.isTransferring.set(false);
    }
  }

  closeModal(): void {
    const mode = this.activeModal();
    const completedExport = this.exportSuccess();
    this.activeModal.set(null);
    this.isTransferring.set(false);
    if (mode === 'import' && this.importResolver) {
      this.importResolver([]);
      this.importResolver = null;
    }
    if (mode === 'export' && this.exportResolver) {
      this.exportResolver(completedExport);
      this.exportResolver = null;
    }
    this.pendingExportOptions = null;
    setTimeout(() => {
      if (this.activeModal() === null) {
        this.exportSuccess.set(null);
      }
    }, 240);
  }
}
