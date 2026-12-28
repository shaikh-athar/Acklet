import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  CLOUD_AUTH_TOKEN_PROVIDER,
  CloudProviderId,
  UnifiedAccountsResponse,
  UnifiedCloudAccount,
  UnifiedProviderAccountsSnapshot,
  buildCloudFetchInitAsync
} from './cloud-accept-filter';

import { tKey } from '@acklet/shared';
export interface PickerSessionPayload {
  accountId: string;
  provider: CloudProviderId;
  providerAccountId: string;
  email?: string;
  displayName?: string;
  accessToken: string;
  expiresAt?: string;
  clientId?: string;
  appId?: string;
  developerKey?: string;
}

function emptyProviderSnapshot(provider: CloudProviderId, label: string): UnifiedProviderAccountsSnapshot {
  return {
    provider,
    label,
    configured: false,
    activeAccountId: null,
    accounts: []
  };
}

@Injectable({ providedIn: 'root' })
export class CloudAccountsService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly getToken = inject(CLOUD_AUTH_TOKEN_PROVIDER, { optional: true });
  private readonly apiBase = '/api/v1/cloud';

  readonly googleSnapshot = signal<UnifiedProviderAccountsSnapshot>(emptyProviderSnapshot('google', 'Google Drive'));
  readonly dropboxSnapshot = signal<UnifiedProviderAccountsSnapshot>(emptyProviderSnapshot('dropbox', 'Dropbox'));
  readonly onedriveSnapshot = signal<UnifiedProviderAccountsSnapshot>(emptyProviderSnapshot('onedrive', 'Microsoft OneDrive'));
  readonly signedInWithGoogle = signal<boolean>(false);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly statusLoaded = signal<boolean>(false);

  readonly allProviders = computed<UnifiedProviderAccountsSnapshot[]>(() => [
    this.googleSnapshot(),
    this.dropboxSnapshot(),
    this.onedriveSnapshot()
  ]);

  readonly configuredProviders = computed<UnifiedProviderAccountsSnapshot[]>(() =>
    this.allProviders().filter((p) => p.configured)
  );

  readonly connectedAccountsCount = computed<number>(() =>
    this.allProviders().reduce(
      (sum, p) => sum + p.accounts.filter((a) => a.status === 'CONNECTED').length,
      0
    )
  );

  private refreshPromise: Promise<UnifiedAccountsResponse> | null = null;

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      void this.refresh();
    }
  }

  snapshotFor(provider: CloudProviderId): UnifiedProviderAccountsSnapshot {
    switch (provider) {
      case 'google':
        return this.googleSnapshot();
      case 'dropbox':
        return this.dropboxSnapshot();
      case 'onedrive':
        return this.onedriveSnapshot();
    }
  }

  activeAccountFor(provider: CloudProviderId): UnifiedCloudAccount | null {
    const snap = this.snapshotFor(provider);
    if (snap.activeAccountId) {
      const match = snap.accounts.find((a) => a.id === snap.activeAccountId && a.status === 'CONNECTED');
      if (match) return match;
    }
    return snap.accounts.find((a) => a.active && a.status === 'CONNECTED')
      ?? snap.accounts.find((a) => a.status === 'CONNECTED')
      ?? null;
  }

  async refresh(force = false): Promise<UnifiedAccountsResponse> {
    if (!isPlatformBrowser(this.platformId)) {
      return {
        providers: {
          google: this.googleSnapshot(),
          dropbox: this.dropboxSnapshot(),
          onedrive: this.onedriveSnapshot()
        },
        signedInWithGoogle: false
      };
    }
    if (!force && this.refreshPromise) {
      return this.refreshPromise;
    }

    this.isLoading.set(true);
    this.refreshPromise = (async () => {
      try {
        const resp = await fetch(
          `${this.apiBase}/accounts`,
          await buildCloudFetchInitAsync(this.getToken, { method: 'GET' })
        );
        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }
        const payload = (await resp.json()) as UnifiedAccountsResponse;
        if (payload?.providers?.google) this.googleSnapshot.set(payload.providers.google);
        if (payload?.providers?.dropbox) this.dropboxSnapshot.set(payload.providers.dropbox);
        if (payload?.providers?.onedrive) this.onedriveSnapshot.set(payload.providers.onedrive);
        this.signedInWithGoogle.set(Boolean(payload?.signedInWithGoogle));
        this.statusLoaded.set(true);
        return payload;
      } catch {
        this.statusLoaded.set(true);
        return {
          providers: {
            google: this.googleSnapshot(),
            dropbox: this.dropboxSnapshot(),
            onedrive: this.onedriveSnapshot()
          },
          signedInWithGoogle: this.signedInWithGoogle()
        };
      } finally {
        this.isLoading.set(false);
        this.refreshPromise = null;
      }
    })();

    return this.refreshPromise;
  }

  async connectAccount(
    provider: CloudProviderId,
    options: { mode?: 'add' | 'default' | 'reconnect'; targetAccountId?: string; loginHint?: string } = {}
  ): Promise<{ ok: boolean; accountId?: string }> {
    if (!isPlatformBrowser(this.platformId)) return { ok: false };
    this.errorMessage.set('');
    const preOpened = this.openAuthPopupWindow(provider);
    if (!preOpened) {
      this.errorMessage.set(tKey('shell.cloudAccounts.popUpBlockedByYourBrowser'));
      return { ok: false };
    }

    try {
      const resp = await fetch(
        `${this.apiBase}/accounts/${provider}/connect`,
        await buildCloudFetchInitAsync(this.getToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            origin: window.location.origin,
            mode: options.mode || 'add',
            targetAccountId: options.targetAccountId,
            loginHint: options.loginHint
          })
        })
      );
      if (!resp.ok) {
        this.closePopupSafely(preOpened);
        const err = await resp.json().catch(() => ({}));
        this.errorMessage.set(err?.message || `Unable to start ${provider} authorization.`);
        return { ok: false };
      }
      const { authUrl } = (await resp.json()) as { authUrl?: string };
      if (!authUrl) {
        this.closePopupSafely(preOpened);
        this.errorMessage.set(`Unable to obtain authorization URL for ${provider}.`);
        return { ok: false };
      }
      return this.runPopupFlow(provider, authUrl, preOpened);
    } catch {
      this.closePopupSafely(preOpened);
      this.errorMessage.set(`Failed to connect ${provider}.`);
      return { ok: false };
    }
  }

  async reconnectAccount(accountId: string, provider: CloudProviderId): Promise<{ ok: boolean; accountId?: string }> {
    if (!isPlatformBrowser(this.platformId)) return { ok: false };
    this.errorMessage.set('');
    const preOpened = this.openAuthPopupWindow(provider);
    if (!preOpened) {
      this.errorMessage.set(tKey('shell.cloudAccounts.popUpBlockedByYourBrowser2'));
      return { ok: false };
    }

    try {
      const resp = await fetch(
        `${this.apiBase}/accounts/${encodeURIComponent(accountId)}/reconnect`,
        await buildCloudFetchInitAsync(this.getToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ origin: window.location.origin })
        })
      );
      if (!resp.ok) {
        this.closePopupSafely(preOpened);
        const err = await resp.json().catch(() => ({}));
        this.errorMessage.set(err?.message || 'Unable to reconnect account.');
        return { ok: false };
      }
      const { authUrl } = (await resp.json()) as { authUrl?: string };
      if (!authUrl) {
        this.closePopupSafely(preOpened);
        return { ok: false };
      }
      return this.runPopupFlow(provider, authUrl, preOpened);
    } catch {
      this.closePopupSafely(preOpened);
      this.errorMessage.set(tKey('shell.cloudAccounts.networkErrorWhileReconnectingAccount'));
      return { ok: false };
    }
  }

  async activateAccount(accountId: string): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) return false;
    this.errorMessage.set('');
    try {
      const resp = await fetch(
        `${this.apiBase}/accounts/${encodeURIComponent(accountId)}/activate`,
        await buildCloudFetchInitAsync(this.getToken, { method: 'POST' })
      );
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        this.errorMessage.set(err?.message || 'Unable to select account.');
        await this.refresh(true);
        return false;
      }
      await this.refresh(true);
      return true;
    } catch {
      this.errorMessage.set(tKey('shell.cloudAccounts.networkErrorWhileActivatingAccount'));
      return false;
    }
  }

  async disconnectAccount(accountId: string): Promise<boolean> {
    if (!isPlatformBrowser(this.platformId)) return false;
    this.errorMessage.set('');
    try {
      const resp = await fetch(
        `${this.apiBase}/accounts/${encodeURIComponent(accountId)}`,
        await buildCloudFetchInitAsync(this.getToken, { method: 'DELETE' })
      );
      await this.refresh(true);
      return resp.ok;
    } catch {
      this.errorMessage.set(tKey('shell.cloudAccounts.failedToDisconnectCloudAccount'));
      return false;
    }
  }

  async fetchPickerSession(accountId: string): Promise<PickerSessionPayload | null> {
    if (!isPlatformBrowser(this.platformId)) return null;
    this.errorMessage.set('');
    try {
      const resp = await fetch(
        `${this.apiBase}/accounts/${encodeURIComponent(accountId)}/picker-session`,
        await buildCloudFetchInitAsync(this.getToken, { method: 'GET', cache: 'no-store' })
      );
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        this.errorMessage.set(err?.message || 'Account authorization expired. Please reconnect.');
        await this.refresh(true);
        return null;
      }
      return (await resp.json()) as PickerSessionPayload;
    } catch {
      this.errorMessage.set(tKey('shell.cloudAccounts.unableToInitializeProviderFilePicker'));
      return null;
    }
  }

  private openAuthPopupWindow(provider: CloudProviderId): Window | null {
    const width = 620;
    const height = 700;
    const left = Math.max(0, Math.round((window.screen.width - width) / 2));
    const top = Math.max(0, Math.round((window.screen.height - height) / 2));
    return window.open(
      '',
      `acklet-${provider}-auth`,
      `width=${width},height=${height},left=${left},top=${top},noopener=no`
    );
  }

  private closePopupSafely(popup: Window | null): void {
    try {
      if (popup && !popup.closed) popup.close();
    } catch {
      // Ignore cross-origin window close errors
    }
  }

  private async runPopupFlow(
    provider: CloudProviderId,
    authUrl: string,
    existingPopup?: Window | null
  ): Promise<{ ok: boolean; accountId?: string }> {
    const popup = existingPopup ?? this.openAuthPopupWindow(provider);
    if (!popup) {
      this.errorMessage.set(tKey('shell.cloudAccounts.popUpBlockedByYourBrowser'));
      return { ok: false };
    }
    try {
      popup.location.href = authUrl;
    } catch {
      const reopened = window.open(authUrl, `acklet-${provider}-auth`, 'noopener=no');
      if (!reopened) {
        this.closePopupSafely(popup);
        this.errorMessage.set(tKey('shell.cloudAccounts.popUpBlockedByYourBrowser'));
        return { ok: false };
      }
    }

    const result = await new Promise<{ ok: boolean; accountId?: string }>((resolve) => {
      let settled = false;
      const finish = (outcome: { ok: boolean; accountId?: string }) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMessage);
        window.clearInterval(pollTimer);
        resolve(outcome);
      };
      const onMessage = (event: MessageEvent) => {
        if (event.origin && event.origin !== window.location.origin) {
          return;
        }
        const data = event.data;
        if (data && typeof data === 'object' && data.type === 'acklet-cloud-auth' && data.provider === provider) {
          finish({ ok: Boolean(data.ok), accountId: typeof data.accountId === 'string' ? data.accountId : undefined });
        }
      };
      window.addEventListener('message', onMessage);
      const pollTimer = window.setInterval(() => {
        if (popup.closed) {
          window.setTimeout(() => finish({ ok: false }), 250);
        }
      }, 300);
    });

    await this.refresh(true);
    if (!result.ok && !this.errorMessage()) {
      this.errorMessage.set(tKey('shell.cloudAccounts.accountAuthorizationWasCancelledOrDid'));
    }
    return result;
  }
}
