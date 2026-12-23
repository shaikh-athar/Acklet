// client/src/app/pages/auth/login/login.ts
import { Component, inject, signal, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { buildToolsReturnUrl, validateReturnUrl } from '@acklet/shared';
import { IconComponent } from '../../../shared/components/icon/icon';
import { ViewportDirective } from '../../../shared/viewport/viewport.directive';
import { MagneticDirective } from '../../../shared/directives/magnetic.directive';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { gsap } from 'gsap';

import { FeatureService } from '../../../core/services/feature.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, IconComponent, ViewportDirective, MagneticDirective, FormsModule, TranslocoPipe],
  template: `
    <div class="auth-page-root gradient-mesh">
      <div class="orb orb-brand auth-orb-1"></div>
      <div class="orb orb-accent auth-orb-2"></div>

      <div class="auth-card glass-strong text-center" appViewport viewportId="loginCard" (enter)="playEntrance()">
        <!-- Logo -->
        <div class="logo-wrap mb-4 justify-center">
          <div class="logo-icon">
            <app-icon name="key-round" class="size-5 text-white" />
          </div>
          <span class="logo-text">ACKLET<span class="logo-accent">.</span></span>
        </div>

        <div class="text-center mb-6">
          <p class="auth-subtitle">{{ 'portal.login.instantFrictionlessDeveloperWorkspace' | transloco }}</p>
        </div>

        <div class="oauth-container mb-6" aria-live="polite">
          @if (isVerifying()) {
            <div class="loading-state flex flex-col items-center justify-center gap-3 py-4">
              <app-icon name="loader-2" class="size-8 text-indigo-500 animate-spin" />
              <span class="text-sm text-neutral-400 font-medium font-mono">{{ 'portal.login.verifyingWithGoogle' | transloco }}</span>
            </div>
          } @else {
            <div class="flex flex-col items-center justify-center gap-3 w-full">
              @if (featureSvc.isEnabled('lastLoginAccountHint') && lastLoginEmail()) {
                <div 
                  class="returning-account-card"
                  (click)="loginWithReturningAccount()"
                  [attr.aria-label]="'portal.login.continueWithReturningAccountAria' | transloco"
                >
                  <div class="account-left">
                    @if (lastLoginAvatar()) {
                      <img [src]="lastLoginAvatar()" [attr.alt]="'portal.login.avatar' | transloco" class="account-avatar" />
                    } @else {
                      <div class="account-avatar-fallback">
                        {{ (lastLoginName() || lastLoginEmail() || 'A')[0] | uppercase }}
                      </div>
                    }
                    <div class="account-info">
                      <div class="account-name">
                        Continue as {{ lastLoginName() || (lastLoginEmail()?.split('@')?.[0]) }}
                      </div>
                      <div class="account-email">
                        <span>{{ lastLoginEmail() }}</span>
                        <app-icon name="chevron-down" class="size-3 opacity-60" />
                      </div>
                    </div>
                  </div>

                  <!-- Platform Provider Icon -->
                  <div class="provider-badge">
                    @if (lastLoginProvider() === 'GitHub') {
                      <app-icon name="github" class="size-4" />
                    } @else {
                      <svg class="size-4" viewBox="0 0 24 24" width="16" height="16">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                      </svg>
                    }
                  </div>
                </div>

                <div class="divider-wrap">
                  <div class="divider-line"></div>
                  <span class="divider-text">{{ 'portal.login.orSignInWith' | transloco }}</span>
                  <div class="divider-line"></div>
                </div>
              }

              <!-- Enterprise Google OAuth PKCE Button -->
              <button 
                class="google-pkce-btn w-full flex items-center justify-center gap-3 py-3 px-6 rounded-full font-semibold text-sm transition-all duration-200"
                appMagnetic [appMagnetic]="0.45"
                (click)="loginWithGooglePkce()"
                [disabled]="isVerifying()"
                [attr.aria-label]="'portal.login.continueWithGoogleAuthenticationAria' | transloco"
              >
                <svg class="w-5 h-5" viewBox="0 0 24 24" width="20" height="20">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                </svg>
                <span>{{ 'portal.login.continueWithGoogle' | transloco }}</span>
              </button>

              <!-- Remember Me Custom Button -->
              @if (featureSvc.isEnabled('rememberMe')) {
                <button 
                  type="button"
                  class="remember-me-btn mt-2"
                  [class.selected]="rememberMe"
                  (click)="toggleRememberMe()"
                  [attr.aria-label]="'portal.login.rememberMeFor7DaysAria' | transloco"
                >
                  <div class="remember-checkbox" [class.checked]="rememberMe">
                    @if (rememberMe) {
                      <app-icon name="check" class="size-3 text-white" />
                    }
                  </div>
                  <span>{{ 'portal.login.rememberMe' | transloco }}</span>
                </button>
              }
            </div>
          }
        </div>

        <!-- Privacy Policy and Terms of Service -->
        <div class="legal-footer mt-6 text-center text-xs">
          <a href="#" class="legal-link" (click)="$event.preventDefault()">{{ 'portal.login.privacyPolicy' | transloco }}</a>
          <span class="separator">{{ 'portal.login.middot' | transloco }}</span>
          <a href="#" class="legal-link" (click)="$event.preventDefault()">{{ 'portal.login.termsOfService' | transloco }}</a>
        </div>
        
        <footer class="small-footer mt-4 text-center">
          <span class="text-neutral-500">{{ 'portal.login.ackletDeveloperWorkspaceCopy2026' | transloco }}</span>
        </footer>
      </div>
    </div>
  `,
  styles: [`
    .auth-page-root {
      height: 100vh;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2rem;
      position: relative;
      background: var(--color-surface-950);
    }
    .auth-orb-1 { width: 450px; height: 450px; top: -10%; left: -10%; opacity: 0.15; }
    .auth-orb-2 { width: 400px; height: 400px; bottom: -10%; right: -10%; opacity: 0.15; }
    
    .auth-card {
      width: 100%;
      max-width: 440px;
      padding: 2.5rem 2.25rem;
      border-radius: var(--radius-2xl);
      z-index: 2;
      background: var(--color-surface-900);
      border: 1px solid var(--border-soft);
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.08);
      opacity: 0;
    }
    
    .logo-wrap { display: flex; align-items: center; gap: 0.625rem; text-decoration: none; }
    .logo-icon {
      width: 34px; height: 34px; border-radius: var(--radius-md);
      background: linear-gradient(135deg, #6366f1, #8b5cf6);
      display: flex; align-items: center; justify-content: center; color: white;
    }
    .logo-text { font-size: 1.1rem; font-weight: 700; color: var(--color-neutral-50); letter-spacing: -0.02em; }
    .logo-accent { color: #818cf8; }

    .auth-subtitle { font-size: 0.875rem; font-weight: 500; color: var(--color-neutral-400); line-height: 1.4; margin-top: 0.25rem; }
    
    .oauth-container {
      min-height: 80px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-direction: column;
    }

    .returning-account-card {
      width: 100%;
      padding: 0.75rem 1rem;
      border-radius: var(--radius-xl);
      border: 1px solid var(--border-soft);
      background: var(--surface-hover);
      display: flex;
      align-items: center;
      justify-content: space-between;
      cursor: pointer;
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .returning-account-card:hover {
      border-color: #8b5cf6;
      background: rgba(139, 92, 246, 0.08);
      box-shadow: 0 4px 16px rgba(139, 92, 246, 0.15);
    }
    .account-left {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .account-avatar {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      object-fit: cover;
      border: 1px solid var(--border-soft);
      flex-shrink: 0;
    }
    .account-avatar-fallback {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: linear-gradient(135deg, #6366f1, #8b5cf6);
      color: white;
      font-weight: 700;
      font-size: 0.875rem;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid rgba(255, 255, 255, 0.2);
      flex-shrink: 0;
    }
    .account-info {
      text-align: left;
    }
    .account-name {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--color-neutral-100);
      line-height: 1.25;
    }
    .account-email {
      font-size: 0.725rem;
      color: var(--color-neutral-400);
      display: flex;
      align-items: center;
      gap: 0.25rem;
      margin-top: 0.15rem;
    }
    .provider-badge {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--color-surface-800);
      border: 1px solid var(--border-soft);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .divider-wrap {
      display: flex;
      align-items: center;
      width: 100%;
      margin: 0.25rem 0 0.5rem 0;
    }
    .divider-line {
      flex: 1;
      height: 1px;
      background: var(--border-soft);
    }
    .divider-text {
      padding: 0 0.75rem;
      font-size: 0.675rem;
      font-family: var(--font-mono);
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--color-neutral-400);
    }

    .google-pkce-btn {
      background: var(--color-surface-800);
      color: var(--color-neutral-100);
      border: 1px solid var(--border-medium);
      border-radius: var(--radius-full);
      padding: 0.8rem 1.75rem;
      font-size: 0.9rem;
      font-weight: 600;
      letter-spacing: -0.01em;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.1);
      cursor: pointer;
      font-family: inherit;
      position: relative;
      overflow: hidden;
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
    }
    .google-pkce-btn::before {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(135deg, rgba(99,102,241,0.08), rgba(139,92,246,0.08));
      opacity: 0;
      transition: opacity 0.25s ease;
    }
    .google-pkce-btn:hover {
      background: var(--color-surface-200);
      color: var(--color-neutral-50);
      border-color: #8b5cf6;
      box-shadow: 0 8px 24px rgba(139, 92, 246, 0.18), 0 0 0 1px #8b5cf6;
      transform: translateY(-2px) scale(1.01);
    }

    .remember-me-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.4rem 0.85rem;
      border-radius: var(--radius-full);
      background: transparent;
      border: 1px solid var(--border-soft);
      color: var(--color-neutral-300);
      font-size: 0.8rem;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
      user-select: none;
    }
    .remember-me-btn:hover {
      border-color: #8b5cf6;
      color: #a78bfa;
      box-shadow: 0 0 12px rgba(139, 92, 246, 0.2);
    }
    .remember-me-btn.selected {
      background: rgba(139, 92, 246, 0.15);
      border-color: #8b5cf6;
      color: #2c2a33ff;
      font-weight: 600;
    }
    .remember-checkbox {
      width: 16px;
      height: 16px;
      border-radius: 4px;
      border: 1px solid var(--border-medium);
      background: var(--color-surface-800);
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.2s ease;
    }
    .remember-checkbox.checked {
      background: #8b5cf6;
      border-color: #8b5cf6;
    }
    .google-pkce-btn:hover::before {
      opacity: 1;
    }
    .google-pkce-btn:focus-visible {
      outline: 2px solid var(--color-brand-500);
      outline-offset: 3px;
    }
    .google-pkce-btn:active {
      transform: translateY(0) scale(0.99);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
    }

    .google-btn-wrapper {
      min-height: 40px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .legal-footer {
      font-size: 0.75rem;
      color: var(--color-neutral-500);
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
    }
    
    .legal-link {
      color: var(--color-neutral-400);
      text-decoration: none;
      font-weight: 500;
      transition: color 0.2s ease;
    }
    .legal-link:hover {
      color: var(--color-brand-400);
      text-decoration: underline;
    }

    .separator {
      color: var(--color-neutral-600);
    }

    .small-footer {
      font-size: 0.7rem;
      color: var(--color-neutral-600);
    }

    .w-full { width: 100%; }
    .mb-2 { margin-bottom: 0.5rem; }
    .mb-6 { margin-bottom: 1.5rem; }
    .mb-8 { margin-bottom: 2rem; }
    .mt-4 { margin-top: 1rem; }
    .mt-8 { margin-top: 2rem; }
    .justify-center { justify-content: center; }
    .text-center { text-align: center; }
    .text-xs { font-size: 0.75rem; }
    .flex { display: flex; }
    .flex-col { flex-direction: column; }
    .items-center { align-items: center; }
    .gap-3 { gap: 0.75rem; }
    .hidden { display: none; }
  `],
})
export class LoginComponent implements OnInit {
  private readonly authSvc = inject(AuthService);
  private readonly toastSvc = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly featureSvc = inject(FeatureService);

  readonly isVerifying = signal(false);
  readonly lastLoginEmail = signal<string | null>(null);
  readonly lastLoginName = signal<string | null>(null);
  readonly lastLoginAvatar = signal<string | null>(null);
  readonly lastLoginProvider = signal<string | null>(null);
  rememberMe = true;
  private entrancePlayed = false;
  private returnUrl = '/';
  private authSource: 'tools' | 'portal' = 'portal';

  toggleRememberMe(): void {
    this.rememberMe = !this.rememberMe;
  }

  ngOnInit(): void {
    const params = this.route.snapshot.queryParams;
    this.authSource = params['source'] === 'tools' ? 'tools' : 'portal';
    this.returnUrl = params['returnUrl'] ? validateReturnUrl(String(params['returnUrl'])) : '/';

    if (this.authSource === 'tools') {
      // Tools sign-in runs a single full-page OAuth redirect and returns back to the validated returnUrl.
      this.isVerifying.set(true);
      this.authSvc.checkSession().subscribe({
        next: res => {
          if (res.success && res.data?.authenticated) {
            window.location.assign(buildToolsReturnUrl(this.returnUrl));
            return;
          }
          this.executePkceRedirect();
        },
        error: () => {
          this.executePkceRedirect();
        }
      });
    }
  }

  playEntrance(): void {
    if (this.entrancePlayed) return;
    this.entrancePlayed = true;
    const card = document.querySelector('.auth-card');
    if (card) {
      gsap.fromTo(card,
        { scale: 0.96, opacity: 0, y: 30 },
        { scale: 1, opacity: 1, y: 0, duration: 0.8, ease: 'power3.out' }
      );
    }
  }

  loginWithReturningAccount(): void {
    this.executePkceRedirect();
  }

  /**
   * Primary authentication handler: Initiates full-page Google OAuth 2.0 PKCE redirect flow.
   */
  loginWithGooglePkce(): void {
    this.executePkceRedirect();
  }

  private executePkceRedirect(): void {
    this.isVerifying.set(true);
    const redirectUri = window.location.origin + '/auth/callback';

    sessionStorage.setItem('acklet_oauth_return_url', this.returnUrl);
    sessionStorage.setItem('acklet_oauth_source', this.authSource);

    this.authSvc.getGoogleAuthUrl(redirectUri, this.returnUrl).subscribe({
      next: res => {
        if (res.success && res.data) {
          sessionStorage.setItem('acklet_oauth_state', res.data.state);
          sessionStorage.setItem('acklet_code_verifier', res.data.codeVerifier);
          if (res.data.safeReturnUrl) {
            sessionStorage.setItem('acklet_oauth_return_url', validateReturnUrl(res.data.safeReturnUrl));
          }
          window.location.href = res.data.authUrl;
        } else {
          this.isVerifying.set(false);
          if (this.authSource === 'tools') {
            window.location.assign(buildToolsReturnUrl(this.returnUrl, 'failed'));
          } else {
            this.toastSvc.error('OAuth Error', 'Failed to generate OAuth PKCE authorization parameters.');
          }
        }
      },
      error: () => {
        this.isVerifying.set(false);
        if (this.authSource === 'tools') {
          window.location.assign(buildToolsReturnUrl(this.returnUrl, 'failed'));
        } else {
          this.toastSvc.error('OAuth Connection Error', 'Unable to reach backend OAuth gateway.');
        }
      }
    });
  }
}
