import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  CLOUD_AUTH_TOKEN_PROVIDER,
  CloudAccountInfo,
  CloudAccountsState,
  CloudPickerError,
  EXTENSION_TO_MIME_MAP,
  UnifiedCloudAccount,
  buildCloudFetchInitAsync,
  normalizeAcceptTokens
} from './cloud-accept-filter';
import { CloudAccountsService, PickerSessionPayload } from './cloud-accounts.service';
import { CloudFileImportService, CloudImportSelectionItem } from './cloud-file-import.service';
import {
  CloudExportOptions,
  CloudExportResult,
  CloudImportOptions,
  CloudProviderStatus
} from './cloud-dropbox.service';

export interface GoogleCloudProviderStatus extends CloudProviderStatus {
  sub?: string;
  avatarUrl?: string;
  isTemporary?: boolean;
  clientId?: string;
}

interface GooglePickerDoc {
  id?: string;
  name?: string;
  mimeType?: string;
}

interface GooglePickerCallbackData {
  action?: string;
  docs?: GooglePickerDoc[];
}

interface GoogleGlobal {
  picker?: {
    Action: { PICKED: string; CANCEL: string };
    Feature: { MULTISELECT_ENABLED: unknown };
    ViewId: { DOCS: unknown };
    DocsView: new (viewId?: unknown) => {
      setIncludeFolders(flag: boolean): unknown;
      setSelectFolderEnabled(flag: boolean): unknown;
      setMimeTypes(mimes: string): unknown;
    };
    PickerBuilder: new () => {
      setOAuthToken(token: string): unknown;
      setDeveloperKey(key: string): unknown;
      setAppId(appId: string): unknown;
      setOrigin(origin: string): unknown;
      setTitle(title: string): unknown;
      enableFeature(feature: unknown): unknown;
      addView(view: unknown): unknown;
      setCallback(cb: (data: GooglePickerCallbackData) => void): unknown;
      build(): { setVisible(visible: boolean): void };
    };
  };
}

interface GapiGlobal {
  load(api: string, opts: { callback: () => void; onerror?: () => void }): void;
}

@Injectable({ providedIn: 'root' })
export class CloudGoogleDriveService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly getToken = inject(CLOUD_AUTH_TOKEN_PROVIDER, { optional: true });
  private readonly cloudAccounts = inject(CloudAccountsService);
  private readonly fileImportService = inject(CloudFileImportService);
  private readonly integrationBase = '/api/v1/integrations/google';

  readonly accountsState = signal<CloudAccountsState>({
    configured: false,
    signedInWithGoogle: false,
    activeSource: 'none',
    primary: null,
    temporary: null
  });

  readonly selectedAccountId = signal<string | null>(null);
  readonly isConfigured = computed<boolean>(
    () => this.cloudAccounts.googleSnapshot().configured || this.accountsState().configured
  );
  readonly isPickerConfigured = this.isConfigured;

  readonly connectedAccounts = computed<UnifiedCloudAccount[]>(() =>
    this.cloudAccounts.googleSnapshot().accounts
  );

  readonly selectedAccount = computed<UnifiedCloudAccount | null>(() => {
    const accounts = this.connectedAccounts();
    const explicitId = this.selectedAccountId();
    if (explicitId) {
      const match = accounts.find((a) => a.id === explicitId);
      if (match) return match;
    }
    const active = this.cloudAccounts.activeAccountFor('google');
    if (active) return active;
    if (accounts.length > 0) return accounts[0];
    const state = this.accountsState();
    const legacy = state.activeSource === 'temporary' ? state.temporary : state.primary;
    if (legacy && legacy.connected) {
      return {
        id: legacy.id || legacy.sub || 'primary',
        provider: 'google',
        providerAccountId: legacy.providerAccountId || legacy.sub || legacy.email,
        email: legacy.email,
        displayName: legacy.name,
        name: legacy.name,
        avatarUrl: legacy.avatarUrl,
        status: legacy.status || 'CONNECTED',
        connected: true,
        active: true,
        isTemporary: legacy.isTemporary
      };
    }
    return null;
  });

  readonly isConnected = computed<boolean>(() => {
    const selected = this.selectedAccount();
    if (selected) return selected.status === 'CONNECTED' && selected.connected;
    return this.accountsState().activeSource !== 'none';
  });

  readonly activeAccount = computed<CloudAccountInfo | null>(() => {
    const unified = this.selectedAccount();
    if (unified) {
      return {
        id: unified.id,
        providerAccountId: unified.providerAccountId,
        sub: unified.providerAccountId,
        email: unified.email,
        name: unified.displayName || unified.name,
        avatarUrl: unified.avatarUrl,
        status: unified.status,
        connected: unified.connected,
        needsReconnect: unified.needsReconnect,
        isDefault: !unified.isTemporary,
        isTemporary: unified.isTemporary,
        active: unified.active
      };
    }
    const state = this.accountsState();
    if (state.activeSource === 'temporary' && state.temporary) return state.temporary;
    return state.primary;
  });

  readonly accountName = computed<string>(() => this.activeAccount()?.name || '');
  readonly accountEmail = computed<string>(() => this.activeAccount()?.email || '');
  readonly accountAvatarUrl = computed<string>(() => this.activeAccount()?.avatarUrl || '');
  readonly isTemporaryAccount = computed<boolean>(() => Boolean(this.activeAccount()?.isTemporary));
  readonly statusLoaded = signal<boolean>(false);

  // Modal state (Account Confirmation + Official Google Picker Launch / Export)
  readonly activeModal = signal<'import' | 'export' | null>(null);
  readonly modalTitle = signal<string>('Google Drive');
  readonly acceptFilters = signal<readonly string[]>([]);
  readonly multipleSelect = signal<boolean>(true);
  readonly isLaunchingPicker = signal<boolean>(false);
  readonly isTransferring = signal<boolean>(false);
  readonly errorState = signal<CloudPickerError | null>(null);
  readonly errorMessage = signal<string>('');

  // Export state
  readonly exportFolder = signal<string>('Acklet Exports');
  readonly exportFileName = signal<string>('');
  readonly exportFileCount = signal<number>(1);
  readonly exportSuccess = signal<CloudExportResult | null>(null);

  private statusPromise: Promise<CloudAccountsState> | null = null;
  private pickerSdkPromise: Promise<void> | null = null;
  private importResolver: ((files: File[]) => void) | null = null;
  private exportResolver: ((res: CloudExportResult | null) => void) | null = null;
  private pendingExportOptions: CloudExportOptions | null = null;

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      void this.refreshAccounts();
    }
  }

  async refreshStatus(force = false): Promise<GoogleCloudProviderStatus> {
    const accounts = await this.refreshAccounts(force);
    const active = this.selectedAccount();
    return {
      configured: accounts.configured || this.cloudAccounts.googleSnapshot().configured,
      connected: Boolean(active && active.status === 'CONNECTED') || accounts.activeSource !== 'none',
      accountName: active?.displayName || active?.name || accounts.primary?.name,
      accountEmail: active?.email || accounts.primary?.email,
      sub: active?.providerAccountId || accounts.primary?.sub,
      avatarUrl: active?.avatarUrl || accounts.primary?.avatarUrl,
      isTemporary: active?.isTemporary ?? accounts.activeSource === 'temporary'
    };
  }

  async refreshAccounts(force = false): Promise<CloudAccountsState> {
    if (!isPlatformBrowser(this.platformId)) {
      return this.accountsState();
    }
    if (!force && this.statusPromise) {
      return this.statusPromise;
    }

    this.statusPromise = (async () => {
      try {
        const [unifiedRes, legacyResp] = await Promise.allSettled([
          this.cloudAccounts.refresh(force),
          fetch(`${this.integrationBase}/accounts`, await buildCloudFetchInitAsync(this.getToken, { method: 'GET' }))
        ]);

        if (legacyResp.status === 'fulfilled' && legacyResp.value.ok) {
          const data = (await legacyResp.value.json()) as CloudAccountsState;
          this.applyAccountsState(data);
        } else if (unifiedRes.status === 'fulfilled') {
          const snap = unifiedRes.value.providers.google;
          const active = snap.accounts.find((a) => a.active && a.status === 'CONNECTED') || null;
          this.applyAccountsState({
            configured: snap.configured,
            signedInWithGoogle: Boolean(unifiedRes.value.signedInWithGoogle),
            activeSource: active ? (active.isTemporary ? 'temporary' : 'primary') : 'none',
            primary: active ? {
              id: active.id,
              sub: active.providerAccountId,
              email: active.email,
              name: active.displayName || active.name,
              avatarUrl: active.avatarUrl,
              connected: true,
              isDefault: true,
              active: true
            } : null,
            temporary: null
          });
        }
        this.statusLoaded.set(true);
        return this.accountsState();
      } catch {
        this.statusLoaded.set(true);
        return this.accountsState();
      } finally {
        this.statusPromise = null;
      }
    })();

    return this.statusPromise;
  }

  async connect(): Promise<boolean> {
    return this.addAnotherAccount('default');
  }

  async addAnotherAccount(mode: 'add' | 'default' = 'add'): Promise<boolean> {
    const res = await this.cloudAccounts.connectAccount('google', { mode });
    if (res.ok) {
      if (res.accountId) this.selectedAccountId.set(res.accountId);
      await this.refreshAccounts(true);
      this.setError(null);
      return true;
    }
    if (this.cloudAccounts.errorMessage()) {
      this.setError({ message: this.cloudAccounts.errorMessage() });
    }
    return false;
  }

  async switchAccount(): Promise<boolean> {
    return this.addAnotherAccount('add');
  }

  async selectAccount(accountId: string): Promise<boolean> {
    this.setError(null);
    const ok = await this.cloudAccounts.activateAccount(accountId);
    if (!ok) {
      this.setError({
        message: this.cloudAccounts.errorMessage() || 'This Google connection needs to be reconnected.',
        needsReauth: true
      });
      return false;
    }
    this.selectedAccountId.set(accountId);
    await this.refreshAccounts(true);
    return true;
  }

  async reconnectAccount(accountId?: string): Promise<boolean> {
    const targetId = accountId || this.selectedAccount()?.id;
    const res = targetId
      ? await this.cloudAccounts.reconnectAccount(targetId, 'google')
      : await this.cloudAccounts.connectAccount('google', { mode: 'add' });
    if (res.ok) {
      if (res.accountId) this.selectedAccountId.set(res.accountId);
      await this.refreshAccounts(true);
      this.setError(null);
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
    await this.refreshAccounts(true);
  }

  async disconnect(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return;
    try {
      await fetch(
        `${this.integrationBase}/account`,
        await buildCloudFetchInitAsync(this.getToken, { method: 'DELETE' })
      );
    } catch {
      // Ignore network errors while clearing local state
    }
    this.selectedAccountId.set(null);
    await this.refreshAccounts(true);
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

    const combinedFilters = normalizeAcceptTokens([
      ...(options.accept || []),
      ...(options.acceptExtensions || [])
    ]);
    this.modalTitle.set(options.title || 'Import from Google Drive');
    this.acceptFilters.set(combinedFilters);
    this.multipleSelect.set(options.multiple !== false);
    this.exportSuccess.set(null);
    this.setError(null);
    this.activeModal.set('import');

    const resultPromise = new Promise<File[]>((resolve) => {
      this.importResolver = resolve;
    });

    await this.refreshAccounts(true);
    return resultPromise;
  }

  /**
   * Opens the official Google Picker API using the selected account's short-lived OAuth access token
   * (retrieved in memory only via /api/v1/cloud/accounts/{id}/picker-session, never saved in browser storage).
   */
  async launchGooglePickerForSelectedAccount(): Promise<File[]> {
    if (!isPlatformBrowser(this.platformId) || this.isLaunchingPicker() || this.isTransferring()) {
      return [];
    }

    const account = this.selectedAccount();
    if (!account || account.status !== 'CONNECTED') {
      this.setError({
        code: 'REAUTH_REQUIRED',
        message: account
          ? `Google account ${account.email} needs reconnection before opening Google Picker.`
          : 'Connect a Google account first to open Google Picker.',
        needsReauth: true
      });
      return [];
    }

    this.isLaunchingPicker.set(true);
    this.setError(null);

    try {
      const session = await this.cloudAccounts.fetchPickerSession(account.id);
      if (!session || !session.accessToken) {
        this.setError({
          code: 'REAUTH_REQUIRED',
          message: this.cloudAccounts.errorMessage() || 'Google session expired. Please reconnect your account.',
          needsReauth: true
        });
        return [];
      }

      await this.loadGooglePickerSdk();
      // Close the account modal before showing native Google Picker so Picker renders cleanly on top
      this.activeModal.set(null);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      const picked = await this.openNativeGooglePickerDialog(session);
      if (picked.length === 0) {
        const resolve = this.importResolver;
        this.importResolver = null;
        resolve?.([]);
        return [];
      }

      this.isTransferring.set(true);
      const outcome = await this.fileImportService.importCloudSelections(
        'google',
        session.accountId,
        picked,
        {
          accept: this.acceptFilters(),
          multiple: this.multipleSelect()
        }
      );

      if (outcome.imported.length === 0) {
        this.setError({
          code: outcome.failed[0]?.code,
          message: outcome.failed[0]?.message || 'Could not import selected files from Google Drive.',
          needsReauth: outcome.failed[0]?.code === 'REAUTH_REQUIRED'
        });
        const resolve = this.importResolver;
        this.importResolver = null;
        resolve?.([]);
        return [];
      }

      if (outcome.failed.length > 0) {
        this.setError({
          message: `Imported ${outcome.imported.length} file(s); ${outcome.failed.length} skipped (${outcome.failed[0].message}).`
        });
      }

      const resolve = this.importResolver;
      this.importResolver = null;
      this.activeModal.set(null);
      resolve?.(outcome.imported);
      return outcome.imported;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to open Google Picker.';
      this.setError({ message: msg });
      const resolve = this.importResolver;
      this.importResolver = null;
      resolve?.([]);
      return [];
    } finally {
      this.isLaunchingPicker.set(false);
      this.isTransferring.set(false);
    }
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
    this.modalTitle.set(options.title || 'Save to Google Drive');
    this.exportFolder.set((options.defaultFolder || 'Acklet Exports').replace(/^\/+/, ''));
    const firstName = options.jobFile?.fileName || options.files?.[0]?.fileName || 'export';
    this.exportFileName.set(firstName);
    this.exportFileCount.set(fileCount);
    this.exportSuccess.set(null);
    this.setError(null);
    this.activeModal.set('export');

    const resultPromise = new Promise<CloudExportResult | null>((resolve) => {
      this.exportResolver = resolve;
    });

    await this.refreshAccounts(true);
    return resultPromise;
  }

  async confirmExport(): Promise<void> {
    const opts = this.pendingExportOptions;
    if (!opts || this.isTransferring()) return;

    this.isTransferring.set(true);
    this.setError(null);
    const folderPath = this.exportFolder().trim() || 'Acklet Exports';
    const accountId = this.selectedAccount()?.id || undefined;

    try {
      const uploaded: CloudExportResult['uploaded'] = [];

      if (opts.jobFile) {
        const resp = await fetch(
          `${this.integrationBase}/upload`,
          await buildCloudFetchInitAsync(this.getToken, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              accountId,
              jobId: opts.jobFile.jobId,
              fileId: opts.jobFile.fileId,
              folderPath,
              fileName: this.exportFileName().trim() || opts.jobFile.fileName
            })
          })
        );
        if (!resp.ok) {
          await this.applyHttpError(resp, 'Failed to save file to Google Drive.');
          return;
        }
        uploaded.push(await resp.json());
      } else if (opts.files && opts.files.length > 0) {
        for (const item of opts.files) {
          const chosenName = opts.files.length === 1
            ? (this.exportFileName().trim() || item.fileName)
            : item.fileName;
          const form = new FormData();
          if (accountId) form.append('accountId', accountId);
          form.append('file', item.blob, chosenName);
          form.append('folderPath', folderPath);
          form.append('fileName', chosenName);

          const resp = await fetch(
            `${this.integrationBase}/upload`,
            await buildCloudFetchInitAsync(this.getToken, {
              method: 'POST',
              body: form
            })
          );
          if (!resp.ok) {
            await this.applyHttpError(resp, 'Failed to save file to Google Drive.');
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
      this.setError({ message: 'Network error while uploading to Google Drive.' });
    } finally {
      this.isTransferring.set(false);
    }
  }

  closeModal(): void {
    const mode = this.activeModal();
    const completedExport = this.exportSuccess();
    this.activeModal.set(null);
    this.isTransferring.set(false);
    this.isLaunchingPicker.set(false);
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

  private loadGooglePickerSdk(): Promise<void> {
    const win = window as unknown as { gapi?: GapiGlobal; google?: GoogleGlobal };
    if (win.google?.picker) {
      return Promise.resolve();
    }
    if (this.pickerSdkPromise) {
      return this.pickerSdkPromise;
    }

    this.pickerSdkPromise = new Promise<void>((resolve, reject) => {
      const loadPickerModule = () => {
        const gapi = (window as unknown as { gapi?: GapiGlobal }).gapi;
        if (!gapi || typeof gapi.load !== 'function') {
          reject(new Error('Google API script loaded without gapi.load support.'));
          return;
        }
        gapi.load('picker', {
          callback: () => resolve(),
          onerror: () => reject(new Error('Unable to load Google Picker module.'))
        });
      };

      if (win.gapi && typeof win.gapi.load === 'function') {
        loadPickerModule();
        return;
      }

      const existing = document.querySelector<HTMLScriptElement>('script[src*="apis.google.com/js/api.js"]');
      if (existing) {
        existing.addEventListener('load', loadPickerModule, { once: true });
        existing.addEventListener('error', () => reject(new Error('Failed to load Google Picker script.')), { once: true });
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://apis.google.com/js/api.js';
      script.async = true;
      script.defer = true;
      script.onload = loadPickerModule;
      script.onerror = () => reject(new Error('Failed to load Google Picker script.'));
      document.head.appendChild(script);
    }).catch((err) => {
      this.pickerSdkPromise = null;
      throw err;
    });

    return this.pickerSdkPromise;
  }

  private openNativeGooglePickerDialog(session: PickerSessionPayload): Promise<CloudImportSelectionItem[]> {
    const win = window as unknown as { google?: GoogleGlobal };
    const pickerNs = win.google?.picker;
    if (!pickerNs) {
      throw new Error('Google Picker SDK is unavailable.');
    }

    return new Promise<CloudImportSelectionItem[]>((resolve) => {
      const view = new pickerNs.DocsView(pickerNs.ViewId.DOCS);
      view.setIncludeFolders(true);
      view.setSelectFolderEnabled(false);

      const pickerMimes = this.resolvePickerMimeTypes();
      if (pickerMimes) {
        view.setMimeTypes(pickerMimes);
      }

      const builder = new pickerNs.PickerBuilder();
      builder.setOAuthToken(session.accessToken);
      if (session.developerKey) {
        builder.setDeveloperKey(session.developerKey);
      }
      if (session.appId) {
        builder.setAppId(session.appId);
      }
      builder.setOrigin(window.location.origin);
      builder.setTitle(
        session.email ? `Google Drive — ${session.email}` : 'Select files from Google Drive'
      );
      if (this.multipleSelect()) {
        builder.enableFeature(pickerNs.Feature.MULTISELECT_ENABLED);
      }
      builder.addView(view);
      builder.setCallback((data: GooglePickerCallbackData) => {
        if (data?.action === pickerNs.Action.PICKED) {
          const items: CloudImportSelectionItem[] = (data.docs || [])
            .filter((d) => Boolean(d?.id))
            .map((d) => ({
              id: d.id!,
              fileName: d.name,
              mimeType: d.mimeType
            }));
          resolve(items);
        } else if (data?.action === pickerNs.Action.CANCEL) {
          resolve([]);
        }
      });

      const picker = builder.build();
      picker.setVisible(true);
    });
  }

  private resolvePickerMimeTypes(): string {
    const filters = this.acceptFilters();
    if (!filters || filters.length === 0) return '';
    const collected: string[] = [];
    for (const token of filters) {
      if (token.includes('/') && !token.endsWith('/*')) {
        collected.push(token);
      } else if (token === 'image/*') {
        collected.push('image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'image/bmp', 'image/tiff', 'image/avif');
      } else if (token === 'audio/*') {
        collected.push('audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/flac', 'audio/aac', 'audio/mp4', 'audio/webm', 'audio/opus');
      } else {
        const ext = token.replace(/^\./, '');
        const mapped = EXTENSION_TO_MIME_MAP[ext];
        if (mapped) collected.push(...mapped);
      }
    }
    return Array.from(new Set(collected)).join(',');
  }

  private async applyHttpError(resp: Response, fallbackMessage: string): Promise<void> {
    const err = await resp.json().catch(() => ({}));
    const code = err?.code as string | undefined;
    const retryHeader = resp.headers?.get('Retry-After');
    const retryAfterSeconds = err?.retryAfterSeconds || (retryHeader ? Number(retryHeader) : undefined);

    if (resp.status === 401 || code === 'REAUTH_REQUIRED' || code === 'SCOPE_MISSING' || err?.needsReconsent) {
      this.setError({
        code: code || 'REAUTH_REQUIRED',
        message: err?.message || 'Your Google Drive session expired. Please reconnect your Google account.',
        needsReauth: true
      });
      return;
    }
    if (resp.status === 429) {
      this.setError({
        code: 'RATE_LIMITED',
        message: err?.message || `Google Drive is temporarily busy. Please wait ${retryAfterSeconds || 5}s and retry.`,
        retryAfterSeconds: retryAfterSeconds || 5
      });
      return;
    }
    if (resp.status === 404) {
      this.setError({
        code: 'FILE_NOT_FOUND',
        message: err?.message || 'This file was deleted or is no longer available in Google Drive.'
      });
      return;
    }
    this.setError({
      code,
      message: err?.message || fallbackMessage
    });
  }

  private applyAccountsState(data: CloudAccountsState | null | undefined): void {
    const next: CloudAccountsState = {
      configured: Boolean(data?.configured),
      signedInWithGoogle: Boolean(data?.signedInWithGoogle),
      activeSource: data?.activeSource || 'none',
      primary: data?.primary || null,
      temporary: data?.temporary || null
    };
    this.accountsState.set(next);
  }

  private setError(err: CloudPickerError | null): void {
    this.errorState.set(err);
    this.errorMessage.set(err?.message || '');
  }
}
