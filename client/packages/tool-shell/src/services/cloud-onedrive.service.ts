import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  CLOUD_AUTH_TOKEN_PROVIDER,
  CloudPickerBreadcrumb,
  CloudPickerEntry,
  CloudPickerError,
  buildCloudFetchInitAsync,
  normalizeAcceptTokens
} from './cloud-accept-filter';
import { CloudAccountsService } from './cloud-accounts.service';
import { CloudFileImportService } from './cloud-file-import.service';
import { CloudImportOptions } from './cloud-dropbox.service';

interface OneDriveItemApi {
  id: string;
  name: string;
  mimeType: string;
  folder: boolean;
  size: number;
  modifiedTime?: string;
}

interface OneDriveListingResponse {
  entries: OneDriveItemApi[];
  nextLink?: string;
  folderId?: string;
  folderName?: string;
}

@Injectable({ providedIn: 'root' })
export class CloudOneDriveService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly getToken = inject(CLOUD_AUTH_TOKEN_PROVIDER, { optional: true });
  private readonly cloudAccounts = inject(CloudAccountsService);
  private readonly fileImportService = inject(CloudFileImportService);

  readonly isConfigured = computed<boolean>(() => this.cloudAccounts.onedriveSnapshot().configured);
  readonly isConnected = computed<boolean>(() => Boolean(this.activeAccount()));
  readonly activeAccount = computed(() => {
    const selectedId = this.selectedAccountId();
    const snap = this.cloudAccounts.onedriveSnapshot();
    if (selectedId) {
      const explicit = snap.accounts.find((a) => a.id === selectedId && a.status === 'CONNECTED');
      if (explicit) return explicit;
    }
    return this.cloudAccounts.activeAccountFor('onedrive');
  });

  readonly selectedAccountId = signal<string | null>(null);
  readonly activeModal = signal<'import' | null>(null);
  readonly modalTitle = signal<string>('Import from Microsoft OneDrive');
  readonly acceptFilters = signal<readonly string[]>([]);
  readonly multipleSelect = signal<boolean>(true);

  readonly currentFolderId = signal<string>('root');
  readonly breadcrumbs = signal<CloudPickerBreadcrumb[]>([{ id: 'root', label: 'OneDrive' }]);
  readonly searchQuery = signal<string>('');
  readonly entries = signal<CloudPickerEntry[]>([]);
  readonly nextLink = signal<string | null>(null);
  readonly selectedIds = signal<string[]>([]);
  readonly isLoadingList = signal<boolean>(false);
  readonly isLoadingMore = signal<boolean>(false);
  readonly isTransferring = signal<boolean>(false);
  readonly errorState = signal<CloudPickerError | null>(null);
  readonly errorMessage = signal<string>('');

  private importResolver: ((files: File[]) => void) | null = null;

  async openImportPicker(options: CloudImportOptions = {}, accountId?: string): Promise<File[]> {
    if (!isPlatformBrowser(this.platformId)) return [];
    if (this.importResolver) {
      this.importResolver([]);
      this.importResolver = null;
    }

    if (accountId) {
      this.selectedAccountId.set(accountId);
    }
    this.modalTitle.set(options.title || 'Import from Microsoft OneDrive');
    this.acceptFilters.set(normalizeAcceptTokens([...(options.accept || []), ...(options.acceptExtensions || [])]));
    this.multipleSelect.set(options.multiple !== false);
    this.currentFolderId.set('root');
    this.breadcrumbs.set([{ id: 'root', label: 'OneDrive' }]);
    this.searchQuery.set('');
    this.entries.set([]);
    this.nextLink.set(null);
    this.selectedIds.set([]);
    this.setError(null);
    this.activeModal.set('import');

    const promise = new Promise<File[]>((resolve) => {
      this.importResolver = resolve;
    });

    await this.cloudAccounts.refresh(true);
    if (this.isConfigured() && this.isConnected() && this.activeModal() === 'import') {
      void this.loadFolder('root', '');
    }
    return promise;
  }

  async selectAccount(accountId: string): Promise<void> {
    this.selectedAccountId.set(accountId);
    await this.cloudAccounts.activateAccount(accountId);
    this.currentFolderId.set('root');
    this.breadcrumbs.set([{ id: 'root', label: 'OneDrive' }]);
    this.selectedIds.set([]);
    await this.loadFolder('root', '');
  }

  async connectAccount(mode: 'add' | 'reconnect' = 'add', accountId?: string): Promise<boolean> {
    const res = mode === 'reconnect' && accountId
      ? await this.cloudAccounts.reconnectAccount(accountId, 'onedrive')
      : await this.cloudAccounts.connectAccount('onedrive', { mode });
    if (res.ok && res.accountId) {
      this.selectedAccountId.set(res.accountId);
      this.setError(null);
      await this.loadFolder(this.currentFolderId() || 'root', this.searchQuery());
    } else if (!res.ok && this.cloudAccounts.errorMessage()) {
      this.setError({ message: this.cloudAccounts.errorMessage() });
    }
    return res.ok;
  }

  async loadFolder(folderId = 'root', query = '', append = false): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    if (!this.isConfigured()) {
      this.setError({ message: 'Microsoft OneDrive is not configured on the server yet.' });
      return;
    }

    if (append) {
      this.isLoadingMore.set(true);
    } else {
      this.isLoadingList.set(true);
      this.nextLink.set(null);
    }
    this.setError(null);
    this.currentFolderId.set(folderId || 'root');

    try {
      const params = new URLSearchParams();
      params.set('folderId', folderId || 'root');
      const accId = this.activeAccount()?.id;
      if (accId) params.set('accountId', accId);
      if (query.trim()) params.set('q', query.trim());
      if (append && this.nextLink()) params.set('nextLink', this.nextLink()!);

      const resp = await fetch(
        `/api/v1/cloud/onedrive/files?${params.toString()}`,
        await buildCloudFetchInitAsync(this.getToken, { method: 'GET' })
      );
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        this.setError({
          code: err?.code,
          message: err?.message || 'Unable to load files from Microsoft OneDrive.',
          needsReauth: resp.status === 401
        });
        return;
      }

      const data = (await resp.json()) as OneDriveListingResponse;
      const mapped: CloudPickerEntry[] = (data.entries || []).map((item) => ({
        id: item.id,
        name: item.name,
        isFolder: Boolean(item.folder),
        mimeType: item.mimeType || 'application/octet-stream',
        size: item.size || 0,
        modifiedTime: item.modifiedTime
      }));
      mapped.sort((a, b) => (a.isFolder === b.isFolder ? a.name.localeCompare(b.name) : a.isFolder ? -1 : 1));
      this.entries.set(append ? [...this.entries(), ...mapped] : mapped);
      this.nextLink.set(data.nextLink || null);
    } catch {
      this.setError({ message: 'Network error while loading OneDrive files.' });
    } finally {
      this.isLoadingList.set(false);
      this.isLoadingMore.set(false);
    }
  }

  async openEntryFolder(entry: CloudPickerEntry): Promise<void> {
    if (!entry.isFolder) return;
    this.selectedIds.set([]);
    this.searchQuery.set('');
    this.breadcrumbs.update((list) => [...list, { id: entry.id, label: entry.name }]);
    await this.loadFolder(entry.id, '');
  }

  async navigateToBreadcrumb(index: number): Promise<void> {
    const list = this.breadcrumbs();
    if (index < 0 || index >= list.length) return;
    const next = list.slice(0, index + 1);
    this.breadcrumbs.set(next);
    this.selectedIds.set([]);
    this.searchQuery.set('');
    await this.loadFolder(next[next.length - 1].id, '');
  }

  async confirmImport(): Promise<void> {
    const ids = this.selectedIds();
    if (ids.length === 0) return;

    this.isTransferring.set(true);
    this.setError(null);
    const items = ids.map((id) => {
      const entry = this.entries().find((e) => e.id === id);
      return { id, fileName: entry?.name, mimeType: entry?.mimeType };
    });

    const outcome = await this.fileImportService.importCloudSelections(
      'onedrive',
      this.activeAccount()?.id,
      items,
      { accept: this.acceptFilters(), multiple: this.multipleSelect() }
    );
    this.isTransferring.set(false);

    if (outcome.imported.length === 0) {
      this.setError({
        message: outcome.failed[0]?.message || 'Failed to import selected OneDrive files.',
        needsReauth: outcome.failed[0]?.code === 'REAUTH_REQUIRED'
      });
      return;
    }

    if (outcome.failed.length > 0) {
      this.setError({
        message: `Imported ${outcome.imported.length} file(s); ${outcome.failed.length} failed (${outcome.failed[0].message}).`
      });
    }

    const resolve = this.importResolver;
    this.importResolver = null;
    this.activeModal.set(null);
    resolve?.(outcome.imported);
  }

  closeModal(): void {
    const resolve = this.importResolver;
    this.importResolver = null;
    this.activeModal.set(null);
    this.setError(null);
    resolve?.([]);
  }

  private setError(err: CloudPickerError | null): void {
    this.errorState.set(err);
    this.errorMessage.set(err?.message || '');
  }
}
