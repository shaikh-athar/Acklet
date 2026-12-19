// @vitest-environment jsdom
import '@angular/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ToolAuthService,
  computeAvatarColor,
  computeAvatarInitials,
} from './tool-auth.service';

describe('ToolAuthService', () => {
  let service: ToolAuthService;

  beforeEach(() => {
    localStorage.clear();
    service = new ToolAuthService();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('redirects full page to Portal /auth/login with validated relative returnUrl preserving path, query, and hash', () => {
    const navigated: string[] = [];
    service.setNavigatorForTest((url) => navigated.push(url));
    window.history.replaceState({}, '', '/image-compressor/compress-image-to-20-kb?quality=80#preview');

    service.signIn('google');

    expect(navigated.length).toBe(1);
    const parsed = new URL(navigated[0]);
    expect(parsed.pathname).toBe('/auth/login');
    expect(parsed.searchParams.get('source')).toBe('tools');
    expect(parsed.searchParams.get('returnUrl')).toBe('/image-compressor/compress-image-to-20-kb?quality=80#preview');
  });

  it('resolves authenticated user silently from GET /auth/session without writing tokens to localStorage', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          authenticated: true,
          profile: {
            id: 'u-1',
            email: 'alex@example.com',
            displayName: 'Alex Mercer',
            avatarUrl: 'https://lh3.googleusercontent.com/avatar',
            provider: 'google',
            createdAt: '2026-01-15T10:00:00Z',
          },
        },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const profile = await service.checkSession();

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/auth/session'),
      expect.objectContaining({ method: 'GET', credentials: 'include' })
    );
    expect(profile?.email).toBe('alex@example.com');
    expect(service.isAuthenticated()).toBe(true);
    expect(localStorage.getItem('acklet_access_token')).toBeNull();
    expect(localStorage.getItem('acklet_refresh_token')).toBeNull();
  });

  it('keeps guest state cleanly when session check indicates unauthenticated', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { authenticated: false, profile: null },
      }),
    });
    vi.stubGlobal('fetch', mockFetch);

    const profile = await service.checkSession();

    expect(profile).toBeNull();
    expect(service.isAuthenticated()).toBe(false);
    expect(service.hasChecked()).toBe(true);
  });

  it('consumes authError query param into non-blocking notice and strips it from URL while preserving query and hash', () => {
    window.history.replaceState({}, '', '/qr-generator?size=512&authError=cancelled#export');

    service.init();

    expect(service.authNotice()?.message).toContain('cancelled');
    expect(window.location.pathname).toBe('/qr-generator');
    expect(window.location.search).toBe('?size=512');
    expect(window.location.hash).toBe('#export');
  });

  it('calls POST /auth/logout with credentials and clears signed-in state without leaving current page', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    vi.stubGlobal('fetch', mockFetch);
    service.user.set({
      id: 'u-1',
      email: 'alex@example.com',
      displayName: 'Alex',
      provider: 'google',
    });

    await service.signOut();

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/auth/logout'),
      expect.objectContaining({ method: 'POST', credentials: 'include' })
    );
    expect(service.isAuthenticated()).toBe(false);
    expect(service.user()).toBeNull();
  });

  it('computes deterministic avatar color and initials from email/name', () => {
    expect(computeAvatarInitials('Alex Mercer', 'alex@example.com')).toBe('AM');
    expect(computeAvatarInitials('', 'zara@example.com')).toBe('ZA');
    expect(computeAvatarColor('alex@example.com')).toBe(computeAvatarColor('alex@example.com'));
  });
});
