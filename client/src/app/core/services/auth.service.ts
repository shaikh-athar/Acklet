import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { resolveAuthApiBaseUrl } from '@acklet/shared';
import { SyncService } from './sync.service';

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  role: string;
  status: string;
  provider?: string;
  createdAt?: string;
  preferences: Record<string, any>;
  notificationSettings: Record<string, any>;
}

export interface SessionStatusResponse {
  authenticated: boolean;
  profile: UserProfile | null;
}

export interface TokenRefreshResponse {
  accessToken: string;
  refreshToken?: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta: Record<string, any>;
  timestamp: string;
  traceId: string;
}

export interface OAuthPkceState {
  authUrl: string;
  state: string;
  codeVerifier: string;
  codeChallenge: string;
  safeReturnUrl?: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken?: string;
  isNewUser?: boolean;
  profile: UserProfile;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly syncSvc = inject(SyncService);

  private readonly baseUrl = resolveAuthApiBaseUrl();

  private readonly _currentUser = signal<UserProfile | null>(null);
  private readonly _accessToken = signal<string | null>(null);
  readonly currentUser = this._currentUser.asReadonly();
  readonly isAuthenticated = computed(() => this._currentUser() !== null);

  constructor() {
    // Purge legacy tokens and cached PII from localStorage; sessions use HttpOnly cookies only.
    this.purgeLegacyStorage();

    // Silent session check via HttpOnly cookie on startup (returns 200 even for guests)
    this.checkSession().subscribe({ error: () => {} });
  }

  getAccessToken(): string | null {
    return this._accessToken();
  }

  /** Checks current HttpOnly session cookie without triggering 401 console errors for guests */
  checkSession(): Observable<ApiResponse<SessionStatusResponse>> {
    return this.http.get<ApiResponse<SessionStatusResponse>>(`${this.baseUrl}/auth/session`, {
      withCredentials: true
    }).pipe(
      tap(res => {
        if (res.success && res.data?.authenticated && res.data.profile) {
          this._currentUser.set(res.data.profile);
        } else {
          this._currentUser.set(null);
          this._accessToken.set(null);
        }
      })
    );
  }

  /** Gets PKCE state and Google OAuth 2.0 authorization URL from backend */
  getGoogleAuthUrl(redirectUri?: string, returnUrl?: string): Observable<ApiResponse<OAuthPkceState>> {
    const query = new URLSearchParams();
    if (redirectUri) query.set('redirectUri', redirectUri);
    if (returnUrl) query.set('returnUrl', returnUrl);
    const qs = query.toString();
    return this.http.get<ApiResponse<OAuthPkceState>>(
      `${this.baseUrl}/auth/google/authorize${qs ? `?${qs}` : ''}`,
      { withCredentials: true }
    );
  }

  /** Exchanges PKCE authorization code + verifier for session JWT tokens */
  exchangeGoogleCode(code: string, codeVerifier: string, redirectUri?: string, rememberMe = true): Observable<ApiResponse<LoginResponse>> {
    return this.http.post<ApiResponse<LoginResponse>>(`${this.baseUrl}/auth/google/code`, {
      code,
      codeVerifier,
      redirectUri
    }, { withCredentials: true }).pipe(
      tap(res => {
        if (res.success && res.data) {
          this.setSession(res.data, rememberMe);
        }
      })
    );
  }

  loginWithGoogle(credential: string, rememberMe = true): Observable<ApiResponse<LoginResponse>> {
    return this.http.post<ApiResponse<LoginResponse>>(`${this.baseUrl}/auth/google`, {
      credential
    }, { withCredentials: true }).pipe(
      tap(res => {
        if (res.success && res.data) {
          this.setSession(res.data, rememberMe);
        }
      })
    );
  }

  savePreferences(preferences: Record<string, any>): Observable<ApiResponse<any>> {
    return this.http.put<ApiResponse<any>>(`${this.baseUrl}/users/me/preferences`, { preferences });
  }

  refreshToken(): Observable<ApiResponse<TokenRefreshResponse>> {
    return this.http.post<ApiResponse<TokenRefreshResponse>>(`${this.baseUrl}/auth/refresh`, {}, { withCredentials: true }).pipe(
      tap(res => {
        if (res.success && res.data?.accessToken) {
          this._accessToken.set(res.data.accessToken);
        }
      })
    );
  }

  getActiveSessions(): Observable<ApiResponse<any[]>> {
    return this.http.get<ApiResponse<any[]>>(`${this.baseUrl}/auth/sessions`, { withCredentials: true });
  }

  revokeSession(sessionId: string): Observable<ApiResponse<void>> {
    return this.http.delete<ApiResponse<void>>(`${this.baseUrl}/auth/sessions/${sessionId}`, { withCredentials: true });
  }

  revokeAllSessions(): Observable<ApiResponse<void>> {
    return this.http.post<ApiResponse<void>>(`${this.baseUrl}/auth/sessions/revoke-all`, {}, { withCredentials: true });
  }

  logout(): void {
    this.http.post(`${this.baseUrl}/auth/logout`, {}, { withCredentials: true }).subscribe({
      complete: () => {
        this.clearSession();
        this.router.navigate(['/auth/login']);
      },
      error: () => {
        this.clearSession();
        this.router.navigate(['/auth/login']);
      }
    });
  }

  /** Called by auth interceptor on 401 — clears state without triggering a logout API call. */
  handleExpiredSession(): void {
    this._accessToken.set(null);
    this._currentUser.set(null);
  }

  setSession(authData: LoginResponse, _rememberMe = true, _provider = 'Google'): void {
    this._accessToken.set(authData.accessToken || null);
    this._currentUser.set(authData.profile || null);
    this.syncSvc.onLogin();
  }

  getLastLoginInfo(): { email: string | null; name: string | null; avatarUrl: string | null; provider: string | null } {
    const current = this._currentUser();
    if (!current) {
      return { email: null, name: null, avatarUrl: null, provider: null };
    }
    return {
      email: current.email,
      name: current.displayName,
      avatarUrl: current.avatarUrl || null,
      provider: current.provider || 'Google'
    };
  }

  private clearSession(): void {
    this._accessToken.set(null);
    this._currentUser.set(null);
    this.purgeLegacyStorage();
    this.syncSvc.onLogout();
  }

  private purgeLegacyStorage(): void {
    localStorage.removeItem('acklet_session_active');
    localStorage.removeItem('acklet_access_token');
    localStorage.removeItem('acklet_refresh_token');
    localStorage.removeItem('acklet_remember_me_expiry');
    localStorage.removeItem('acklet_last_login_email');
    localStorage.removeItem('acklet_last_login_name');
    localStorage.removeItem('acklet_last_login_avatar');
    localStorage.removeItem('acklet_last_login_provider');
  }
}
