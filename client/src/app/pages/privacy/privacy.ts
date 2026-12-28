import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/components/icon/icon';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-privacy',
  standalone: true,
  imports: [CommonModule, RouterLink, IconComponent, TranslocoPipe],
  template: `
    <div class="legal-page page-enter">
      <div class="legal-hero gradient-mesh">
        <div class="container-main legal-hero-inner">
          <span class="badge badge-brand">
            <app-icon name="shield" class="size-3.5 mr-1.5" />
            {{ 'portal.privacy.securityPrivacy' | transloco }}
          </span>
          <h1 class="legal-title">{{ 'portal.login.privacyPolicy' | transloco }}</h1>
          <p class="legal-subtitle">{{ 'portal.privacy.lastUpdatedOctober2026' | transloco }}</p>
        </div>
      </div>

      <div class="container-main legal-body">
        <div class="legal-card glass-strong">
          <div class="highlight-callout">
            <app-icon name="check-circle" class="size-5 text-emerald-400 flex-shrink-0" />
            <div>
              <strong>{{ 'portal.privacy.corePrivacyPrinciple' | transloco }}</strong> {{ 'portal.privacy.allUserInputIsProcessedStrictly' | transloco }}
            </div>
          </div>

          <section class="legal-section">
            <h2>{{ 'portal.privacy.k1InformationWeDoNotCollect' | transloco }}</h2>
            <p>
              {{ 'portal.privacy.ackletWasEngineeredWithAnOffline' | transloco }}
            </p>
          </section>

          <section class="legal-section">
            <h2>{{ 'portal.privacy.k2UserInputProcessing' | transloco }}</h2>
            <p>
              {{ 'portal.privacy.yourInputDataIsHeldIn' | transloco }}
            </p>
          </section>

          <section class="legal-section">
            <h2>{{ 'portal.privacy.k3AccountAuthentication' | transloco }}</h2>
            <p>
              {{ 'portal.privacy.ifYouOptionallyCreateAnAcklet' | transloco }}
            </p>
          </section>

          <section class="legal-section">
            <h2>{{ 'portal.privacy.k4SecurityThirdParties' | transloco }}</h2>
            <p>
              {{ 'portal.privacy.ackletUtilizesHttpsSecureHttpOnly' | transloco }}
            </p>
          </section>

          <section class="legal-section">
            <h2>{{ 'portal.privacy.k5ContactUs' | transloco }}</h2>
            <p>
              {{ 'portal.privacy.ifYouHaveAnyQuestionsOr' | transloco }} <a routerLink="/contact">{{ 'portal.privacy.contactPage' | transloco }}</a>.
            </p>
          </section>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .legal-page { min-height: 100vh; padding-bottom: 5rem; }
    .legal-hero { padding: 9rem 0 3rem; border-bottom: 1px solid rgba(255,255,255,0.05); }
    .legal-hero-inner { display: flex; flex-direction: column; gap: 0.75rem; }
    .legal-title { font-size: clamp(2rem, 5vw, 3rem); font-weight: 800; color: var(--color-neutral-50); margin: 0; }
    .legal-subtitle { font-size: 0.95rem; color: var(--color-neutral-400); margin: 0; }

    .legal-body { padding-top: 3rem; max-width: 860px; margin: 0 auto; }
    .legal-card { padding: 2.5rem; border-radius: var(--radius-2xl); background: var(--color-surface-900); border: 1px solid rgba(255,255,255,0.06); display: flex; flex-direction: column; gap: 2rem; }

    .highlight-callout {
      display: flex; align-items: flex-start; gap: 1rem;
      padding: 1.25rem 1.5rem; border-radius: var(--radius-xl);
      background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.2);
      color: var(--color-neutral-200); font-size: 0.95rem; line-height: 1.6;
    }

    .legal-section h2 { font-size: 1.25rem; font-weight: 700; color: var(--color-neutral-100); margin-bottom: 0.75rem; }
    .legal-section p { font-size: 0.925rem; line-height: 1.7; color: var(--color-neutral-300); margin: 0; }
    .legal-section a { color: #818cf8; text-decoration: underline; }
  `]
})
export class PrivacyComponent {}
