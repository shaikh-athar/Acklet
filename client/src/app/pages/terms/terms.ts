import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/components/icon/icon';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-terms',
  standalone: true,
  imports: [CommonModule, RouterLink, IconComponent, TranslocoPipe],
  template: `
    <div class="legal-page page-enter">
      <div class="legal-hero gradient-mesh">
        <div class="container-main legal-hero-inner">
          <span class="badge badge-brand">
            <app-icon name="file-text" class="size-3.5 mr-1.5" />
            {{ 'portal.terms.termsAgreement' | transloco }}
          </span>
          <h1 class="legal-title">{{ 'portal.login.termsOfService' | transloco }}</h1>
          <p class="legal-subtitle">{{ 'portal.privacy.lastUpdatedOctober2026' | transloco }}</p>
        </div>
      </div>

      <div class="container-main legal-body">
        <div class="legal-card glass-strong">
          <section class="legal-section">
            <h2>{{ 'portal.terms.k1AcceptanceOfTerms' | transloco }}</h2>
            <p>
              {{ 'portal.terms.byAccessingOrUsingAckletAnd' | transloco }}
            </p>
          </section>

          <section class="legal-section">
            <h2>{{ 'portal.terms.k2PermittedUseSecurity' | transloco }}</h2>
            <p>
              {{ 'portal.terms.ackletProvidesDeveloperAndProductivitySo' | transloco }}
            </p>
          </section>

          <section class="legal-section">
            <h2>{{ 'portal.terms.k3DisclaimersWarranties' | transloco }}</h2>
            <p>
              {{ 'portal.terms.theToolsAndPlatformAreProvided' | transloco }}
            </p>
          </section>

          <section class="legal-section">
            <h2>{{ 'portal.terms.k4Modifications' | transloco }}</h2>
            <p>
              {{ 'portal.terms.weReserveTheRightToModify' | transloco }}
            </p>
          </section>

          <section class="legal-section">
            <h2>{{ 'portal.terms.k5Questions' | transloco }}</h2>
            <p>
              {{ 'portal.terms.forInquiriesRegardingTheseTermsVisit' | transloco }} <a routerLink="/contact">{{ 'portal.privacy.contactPage' | transloco }}</a>.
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

    .legal-section h2 { font-size: 1.25rem; font-weight: 700; color: var(--color-neutral-100); margin-bottom: 0.75rem; }
    .legal-section p { font-size: 0.925rem; line-height: 1.7; color: var(--color-neutral-300); margin: 0; }
    .legal-section a { color: #818cf8; text-decoration: underline; }
  `]
})
export class TermsComponent {}
