// apps/tool-resume-builder/src/components/onboarding/onboarding-editor.component.ts
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HlmButtonImports, ToastService, ToolAuthService, TsIconComponent } from '@acklet/tool-shell';
import { buildResumeLayout, type ResumeAccentId } from '@acklet/shared/resume';
import { ResumePreviewComponent } from '../resume-preview.component';
import { ResumeOnboardingService } from '../../services/resume-onboarding.service';
import { ResumeStateService } from '../../services/resume-state.service';

@Component({
  selector: 'app-onboarding-editor',
  standalone: true,
  imports: [CommonModule, ResumePreviewComponent, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-editor-wrap">
      <h1 tabindex="-1" class="rb-editor-headline">Wow! Your resume looks great now</h1>
      <p class="rb-editor-subline">
        Pick an ATS-safe colour palette and inspect every page before full editing.
      </p>

      <!-- Toolbar: 5 ATS-safe colour swatches + live page counter -->
      <div class="rb-editor-toolbar">
        <div class="rb-swatches" role="radiogroup" aria-label="Accent colour palette">
          @for (swatch of palette(); track swatch.id) {
            <button
              type="button"
              role="radio"
              class="rb-swatch-btn"
              [class.is-selected]="state.accentId() === swatch.id"
              [style.background-color]="swatch.hex"
              [attr.aria-label]="swatch.label"
              [attr.aria-checked]="state.accentId() === swatch.id"
              [title]="swatch.label"
              (click)="pickAccent(swatch.id)"
            ></button>
          }
        </div>

        <div class="rb-page-pager" aria-label="Resume page navigation">
          <button
            type="button"
            class="rb-pager-arrow"
            [disabled]="currentPage() <= 1"
            aria-label="Previous page"
            (click)="prevPage()"
          >
            <ts-icon name="chevron-left" [size]="15" />
          </button>
          <span class="rb-pager-label">{{ currentPage() }} / {{ totalPages() }}</span>
          <button
            type="button"
            class="rb-pager-arrow"
            [disabled]="currentPage() >= totalPages()"
            aria-label="Next page"
            (click)="nextPage()"
          >
            <ts-icon name="chevron-right" [size]="15" />
          </button>
        </div>
      </div>

      <!-- Shared layout-engine preview -->
      <section class="rb-editor-preview-card" aria-label="Formatted resume preview">
        <app-resume-preview
          [data]="state.resumeData()"
          [template]="onboarding.activeTemplate()"
          [accent]="state.accentSpec()"
          [pageSize]="state.pageSize()"
          [country]="onboarding.country()"
          [sectionOrder]="onboarding.activeTemplate().sectionOrder"
          [singlePageNumber]="currentPage()"
          [hideBanner]="true"
          [minWidthPx]="260"
        />
      </section>

      <!-- Primary CTA: Continue directly to full Resume Builder without requiring login -->
      <div class="rb-editor-actions">
        <button type="button" hlmBtn size="lg" class="rb-cta-primary" (click)="continueToEdit()">
          Continue to edit
        </button>

        <!-- Secondary Optional Sign-In Gate -->
        <div class="rb-optional-auth">
          <span class="rb-auth-heading">Save your resume (optional)</span>
          <div class="rb-auth-btns">
            <button type="button" class="rb-auth-btn" (click)="continueWithGoogle()">
              <ts-icon name="user" [size]="14" />
              <span>Continue with Google</span>
            </button>
            <button type="button" class="rb-auth-btn" (click)="continueWithEmail()">
              <ts-icon name="mail" [size]="14" />
              <span>Continue with email</span>
            </button>
          </div>
          @if (emailNoticeOpen()) {
            <p class="rb-email-note">
              Email sign-in is coming soon — your resume stays safely saved in your browser while you edit.
            </p>
          }
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rb-editor-wrap {
      width: 100%;
      max-width: 620px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 14px;
    }

    .rb-editor-headline {
      margin: 0;
      font-size: clamp(24px, 3.8vw, 32px);
      line-height: 1.18;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rb-editor-subline {
      margin: 0;
      font-size: 13.5px;
      color: var(--text-2, #475569);
    }

    .rb-editor-toolbar {
      width: 100%;
      max-width: 460px;
      padding: 10px 14px;
      border-radius: 16px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.08));
      background: var(--shell-card, #ffffff);
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      box-sizing: border-box;
    }

    .rb-swatches {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .rb-swatch-btn {
      position: relative;
      width: 26px;
      height: 26px;
      border-radius: 999px;
      border: 2px solid #ffffff;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.25);
      cursor: pointer;
      padding: 0;
    }

    .rb-swatch-btn::after {
      content: '';
      position: absolute;
      inset: -5px;
      border-radius: 999px;
      border: 2px solid var(--accent, #2563eb);
      opacity: 0;
      transform: scale(0.8);
      transition: transform 200ms ease, opacity 200ms ease;
      pointer-events: none;
    }

    .rb-swatch-btn.is-selected::after {
      opacity: 1;
      transform: scale(1);
    }

    .rb-page-pager {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      border-radius: 10px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.12));
      background: var(--ts-surface-inset, #f8fafc);
    }

    .rb-pager-arrow {
      width: 24px;
      height: 24px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--text, #111827);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .rb-pager-arrow:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .rb-pager-label {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text, #111827);
      min-width: 34px;
      font-variant-numeric: tabular-nums;
    }

    .rb-editor-preview-card {
      width: 100%;
      max-width: 460px;
      max-height: 330px;
      overflow-y: auto;
      padding: 10px;
      border-radius: 16px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.1));
      background: var(--shell-card, #ffffff);
      box-shadow: 0 14px 36px rgba(15, 23, 42, 0.1);
      box-sizing: border-box;
    }

    .rb-editor-actions {
      width: 100%;
      max-width: 420px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
    }

    .rb-cta-primary {
      width: 100%;
      max-width: 340px;
      height: 48px;
    }

    .rb-optional-auth {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }

    .rb-auth-heading {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-2, #475569);
    }

    .rb-auth-btns {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
    }

    .rb-auth-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 14px;
      border-radius: 999px;
      border: 1px solid var(--border-strong, rgba(15, 23, 42, 0.16));
      background: var(--shell-card, #ffffff);
      color: var(--text, #111827);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .rb-email-note {
      margin: 0;
      font-size: 12px;
      color: var(--text-2, #475569);
      max-width: 360px;
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-swatch-btn::after,
      .rb-cta-primary {
        transition: none !important;
      }
    }
  `],
})
export class OnboardingEditorComponent {
  readonly onboarding = inject(ResumeOnboardingService);
  readonly state = inject(ResumeStateService);
  private readonly router = inject(Router);
  private readonly auth = inject(ToolAuthService, { optional: true });
  private readonly toast = inject(ToastService, { optional: true });

  readonly palette = this.onboarding.activePalette;
  readonly rawPage = signal(1);
  readonly emailNoticeOpen = signal(false);

  readonly totalPages = computed(() => {
    const layout = buildResumeLayout(
      this.state.resumeData(),
      this.onboarding.activeTemplate(),
      this.state.accentSpec(),
      this.state.pageSize(),
      {
        country: this.onboarding.country(),
        sectionOrder: this.onboarding.activeTemplate().sectionOrder,
      }
    );
    return Math.max(1, layout.totalPages);
  });

  readonly currentPage = computed(() => Math.min(this.rawPage(), this.totalPages()));

  pickAccent(id: ResumeAccentId): void {
    this.onboarding.selectAccent(id);
  }

  prevPage(): void {
    this.rawPage.set(Math.max(1, this.currentPage() - 1));
  }

  nextPage(): void {
    this.rawPage.set(Math.min(this.totalPages(), this.currentPage() + 1));
  }

  continueToEdit(): void {
    this.state.setCountry(this.onboarding.country());
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  continueWithGoogle(): void {
    if (this.auth) {
      this.auth.signIn('google');
    } else {
      this.toast?.info('Your resume is saved in this browser.');
    }
  }

  continueWithEmail(): void {
    this.emailNoticeOpen.set(true);
    this.toast?.info('Email sign-in is coming soon — your resume stays saved in your browser.');
  }
}
