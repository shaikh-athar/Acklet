// packages/tool-shell/src/services/tool-auth.service.ts
import { Injectable, computed, signal } from '@angular/core';
import {
  AUTH_ERROR_QUERY_PARAM,
  buildCurrentRelativeReturnUrl,
  buildPortalLoginRedirectUrl,
  resolveAuthApiBaseUrl,
  validateReturnUrl,
} from '@acklet/shared';

export type AuthProviderId = 'google' | string;

export interface AuthProviderDescriptor {
  readonly id: AuthProviderId;
  readonly label: string;
  readonly enabled: boolean;
}

/**
 * Provider registry for tools sign-in.
 * Google is currently the only active provider; future OAuth providers can register here
 * without rewriting the header, profile menu, or auth flow.
 */
export const TOOL_AUTH_PROVIDERS: readonly AuthProviderDescriptor[] = [
  { id: 'google', label: 'Sign in with Google', enabled: true },
];

export interface ToolAuthUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly avatarUrl?: string | null;
  readonly provider?: string;
  readonly createdAt?: string;
}

export interface ToolAuthNotice {
  readonly message: string;
  readonly variant: 'info' | 'warning';
}

export type SecondaryDrawerPanel = 'saved' | 'share' | 'languages' | 'help' | null;

export const TOOLS_FAVORITES_STORAGE_KEY = 'acklet.tools.favorites';

const AVATAR_COLORS = [
  '#1D4ED8', // Blue
  '#0F766E', // Teal
  '#6D28D9', // Violet
  '#B45309', // Amber-dark (>=4.5:1 with white text)
  '#BE123C', // Rose
  '#047857', // Emerald
  '#3730A3', // Indigo
  '#9D174D', // Pink
];

/**
 * Deterministic accessible background color derived from user email for avatar fallback circles.
 */
export function computeAvatarColor(email: string): string {
  const input = (email || 'acklet').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % AVATAR_COLORS.length;
  return AVATAR_COLORS[index];
}

/**
 * Extracts 1-2 uppercase initials from display name or email.
 */
export function computeAvatarInitials(displayName?: string | null, email?: string | null): string {
  const cleanName = (displayName || '').trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanEmail = (email || '').trim();
  if (cleanEmail) {
    return cleanEmail.slice(0, 2).toUpperCase();
  }
  return 'U';
}

interface SessionApiPayload {
  success?: boolean;
  data?: {
    authenticated?: boolean;
    profile?: ToolAuthUser | null;
  } | null;
}

@Injectable({
  providedIn: 'root',
})
export class ToolAuthService {
  readonly user = signal<ToolAuthUser | null>(null);
  readonly isLoading = signal<boolean>(false);
  readonly hasChecked = signal<boolean>(false);
  readonly isSigningOut = signal<boolean>(false);
  readonly authNotice = signal<ToolAuthNotice | null>(null);

  // Shared header overlay state across profile menu & secondary drawer
  readonly drawerOpen = signal<boolean>(false);
  readonly activeDrawerPanel = signal<SecondaryDrawerPanel>(null);
  readonly profileModalOpen = signal<boolean>(false);

  // Known limitation: Guest saved tools remain in browser localStorage and are NOT merged into the user account at sign-in.
  readonly favoriteSlugs = signal<string[]>(this.loadLocalFavorites());

  readonly isAuthenticated = computed(() => this.user() !== null);
  readonly activeProviders = TOOL_AUTH_PROVIDERS.filter((p) => p.enabled);

  private inFlightSessionCheck: Promise<ToolAuthUser | null> | null = null;
  private initialized = false;

  // Test hook for full-page navigation without mutating JSDOM window.location
  private navigateFn: (url: string) => void = (url: string) => {
    if (typeof window !== 'undefined') {
      window.location.assign(url);
    }
  };

  // Trigger refs registered by header controls for deterministic focus return
  private menuTriggerEl: HTMLElement | null = null;
  private avatarTriggerEl: HTMLElement | null = null;

  registerMenuTrigger(el: HTMLElement | null): void {
    this.menuTriggerEl = el;
  }

  registerAvatarTrigger(el: HTMLElement | null): void {
    this.avatarTriggerEl = el;
  }

  focusMenuTrigger(): void {
    queueMicrotask(() => this.menuTriggerEl?.focus());
  }

  focusAvatarTrigger(): void {
    queueMicrotask(() => this.avatarTriggerEl?.focus());
  }

  setNavigatorForTest(fn: (url: string) => void): void {
    this.navigateFn = fn;
  }

  /**
   * Initializes auth state once per app load: reads any transient authError param and
   * silently resolves the current HttpOnly cookie session without 401 console spam.
   */
  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.consumeAuthErrorFromUrl();
    this.purgeAnyLegacyLocalStorageTokens();
    void this.checkSession();
  }

  /**
   * Checks GET /api/v1/auth/session with HttpOnly cookies. Safe to call repeatedly.
   */
  checkSession(force = false): Promise<ToolAuthUser | null> {
    if (!force && this.inFlightSessionCheck) {
      return this.inFlightSessionCheck;
    }

    this.isLoading.set(true);
    const endpoint = `${resolveAuthApiBaseUrl()}/auth/session`;

    const promise = (async () => {
      try {
        if (typeof fetch !== 'function') {
          this.user.set(null);
          return null;
        }
        const response = await fetch(endpoint, {
          method: 'GET',
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
          this.user.set(null);
          return null;
        }
        const payload = (await response.json()) as SessionApiPayload;
        const profile = payload?.success && payload?.data?.authenticated ? payload.data.profile ?? null : null;
        this.user.set(profile);
        return profile;
      } catch {
        this.user.set(null);
        return null;
      } finally {
        this.hasChecked.set(true);
        this.isLoading.set(false);
        this.inFlightSessionCheck = null;
      }
    })();

    this.inFlightSessionCheck = promise;
    return promise;
  }

  /**
   * Starts full-page redirect sign-in via the existing Portal login route (/auth/login),
   * storing the validated current relative URL (path, query, hash) in returnUrl.
   */
  signIn(provider: AuthProviderId = 'google'): void {
    if (provider !== 'google') {
      this.authNotice.set({
        message: 'Only Google sign-in is available right now.',
        variant: 'info',
      });
      return;
    }
    const relativeReturn = validateReturnUrl(buildCurrentRelativeReturnUrl());
    const targetUrl = buildPortalLoginRedirectUrl(relativeReturn);
    this.navigateFn(targetUrl);
  }

  /**
   * Invalidates the session server-side, clears cookies, and keeps the user on the current page.
   */
  async signOut(): Promise<void> {
    if (this.isSigningOut()) return;
    this.isSigningOut.set(true);
    const endpoint = `${resolveAuthApiBaseUrl()}/auth/logout`;
    try {
      if (typeof fetch === 'function') {
        await fetch(endpoint, {
          method: 'POST',
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
      }
    } catch {
      // Clear local signal even if network request fails so UI responds immediately
    } finally {
      this.user.set(null);
      this.profileModalOpen.set(false);
      this.isSigningOut.set(false);
      this.authNotice.set({
        message: 'You have been signed out.',
        variant: 'info',
      });
    }
  }

  dismissAuthNotice(): void {
    this.authNotice.set(null);
  }

  openDrawer(panel: SecondaryDrawerPanel = null): void {
    this.profileModalOpen.set(false);
    this.activeDrawerPanel.set(panel);
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    this.drawerOpen.set(false);
    this.activeDrawerPanel.set(null);
  }

  /**
   * Opens the shared Saved tools view (used identically by both Profile menu and Drawer).
   */
  openSavedTools(): void {
    this.openDrawer('saved');
  }

  openProfileInfo(): void {
    this.drawerOpen.set(false);
    this.activeDrawerPanel.set(null);
    this.profileModalOpen.set(true);
  }

  closeProfileInfo(): void {
    this.profileModalOpen.set(false);
  }

  syncFavoritesFromStorage(): void {
    this.favoriteSlugs.set(this.loadLocalFavorites());
  }

  toggleFavoriteTool(slug: string): boolean {
    const clean = (slug || '').trim();
    if (!clean) return false;
    const current = new Set(this.loadLocalFavorites());
    let added = false;
    if (current.has(clean)) {
      current.delete(clean);
    } else {
      current.add(clean);
      added = true;
    }
    const next = Array.from(current);
    this.favoriteSlugs.set(next);
    this.saveLocalFavorites(next);
    return added;
  }

  private consumeAuthErrorFromUrl(): void {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      const authError = url.searchParams.get(AUTH_ERROR_QUERY_PARAM);
      if (!authError) return;

      if (authError === 'cancelled') {
        this.authNotice.set({
          message: 'Google sign-in was cancelled. You can continue using tools without signing in.',
          variant: 'info',
        });
      } else {
        this.authNotice.set({
          message: 'Sign-in could not be completed. Please try again.',
          variant: 'warning',
        });
      }

      url.searchParams.delete(AUTH_ERROR_QUERY_PARAM);
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
    } catch {
      // Ignore malformed URLs in non-browser harnesses
    }
  }

  private loadLocalFavorites(): string[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(TOOLS_FAVORITES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }

  private saveLocalFavorites(slugs: string[]): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(TOOLS_FAVORITES_STORAGE_KEY, JSON.stringify(slugs));
      window.dispatchEvent(new CustomEvent('acklet-favorites-changed', { detail: { slugs } }));
    } catch {
      // Ignore quota errors
    }
  }

  private purgeAnyLegacyLocalStorageTokens(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.removeItem('acklet_access_token');
      localStorage.removeItem('acklet_refresh_token');
    } catch {
      // Ignore restricted storage environments
    }
  }
}
