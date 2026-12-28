// apps/tool-resume-builder/src/components/onboarding/resume-onboarding-shell.component.ts
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet } from '@angular/router';
import { TsIconComponent } from '@acklet/tool-shell';
import { ResumeOnboardingService } from '../../services/resume-onboarding.service';
import { ResumeStateService } from '../../services/resume-state.service';

@Component({
  selector: 'app-resume-onboarding-shell',
  standalone: true,
  imports: [CommonModule, RouterOutlet, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-onboard-backdrop">
      <div class="rb-onboard-frame">
        <header class="rb-onboard-top">
          <div class="rb-onboard-brand-row">
            @if (onboarding.backUrlForCurrentStep(); as backUrl) {
              <button
                type="button"
                class="rb-onboard-back"
                aria-label="Go to previous step"
                (click)="goBack(backUrl)"
              >
                <ts-icon name="chevron-left" [size]="18" />
              </button>
            } @else {
              <span class="rb-onboard-spacer" aria-hidden="true"></span>
            }

            <button
              type="button"
              class="rb-onboard-mark"
              aria-label="Return to Resume Builder landing"
              (click)="goLanding()"
            >
              <span class="rb-onboard-badge">
                <ts-icon name="file-user" [size]="15" />
              </span>
              <span>Resume Builder</span>
            </button>

            <span class="rb-onboard-step-label">
              Step {{ onboarding.currentStepIndex() }} of 6
            </span>
          </div>

          <div
            class="rb-onboard-track"
            role="progressbar"
            aria-label="Resume onboarding progress"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="onboarding.progressPercent()"
          >
            <div
              class="rb-onboard-fill"
              [style.transform]="'scaleX(' + (onboarding.progressPercent() / 100) + ')'"
            ></div>
          </div>
        </header>

        <main class="rb-onboard-main">
          <router-outlet />
        </main>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rb-onboard-backdrop {
      min-height: calc(100dvh - 88px);
      width: 100%;
      background: transparent;
      color: var(--text, #0f172a);
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      padding: 10px 16px 16px;
    }

    .rb-onboard-frame {
      width: 100%;
      max-width: 960px;
      margin: 0 auto;
      flex: 1;
      display: flex;
      flex-direction: column;
    }

    .rb-onboard-top {
      width: 100%;
      max-width: 480px;
      margin: 0 auto 4px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-onboard-brand-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .rb-onboard-back {
      width: 34px;
      height: 34px;
      border-radius: 999px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.12));
      background: var(--shell-card, #ffffff);
      color: var(--text, #0f172a);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 180ms ease, border-color 180ms ease;
    }

    .rb-onboard-back:hover {
      transform: translateX(-2px);
      border-color: var(--accent, #2563eb);
    }

    .rb-onboard-spacer {
      width: 34px;
      height: 34px;
    }

    .rb-onboard-mark {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      border: 0;
      background: transparent;
      color: inherit;
      font-size: 15px;
      font-weight: 700;
      letter-spacing: -0.02em;
      cursor: pointer;
      padding: 4px 8px;
      border-radius: 10px;
    }

    .rb-onboard-badge {
      width: 26px;
      height: 26px;
      border-radius: 8px;
      background: var(--accent, #2563eb);
      color: var(--accent-ink, #ffffff);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .rb-onboard-step-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2, #475569);
      min-width: 66px;
      text-align: right;
    }

    .rb-onboard-track {
      height: 6px;
      width: 100%;
      border-radius: 999px;
      background: var(--surface-hover, rgba(148, 163, 184, 0.24));
      overflow: hidden;
    }

    .rb-onboard-fill {
      width: 100%;
      height: 100%;
      border-radius: 999px;
      background: var(--accent, #2563eb);
      transform-origin: left center;
      transition: transform 300ms ease-out;
    }

    .rb-onboard-main {
      flex: 1;
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 6px 0 4px;
    }

    @media (max-width: 640px) {
      .rb-onboard-backdrop {
        padding: 16px 16px 24px;
        border-radius: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-onboard-fill,
      .rb-onboard-back {
        transition: none !important;
      }
    }
  `],
})
export class ResumeOnboardingShellComponent {
  readonly onboarding = inject(ResumeOnboardingService);
  private readonly state = inject(ResumeStateService);
  private readonly router = inject(Router);

  goBack(url: string): void {
    void this.router.navigateByUrl(url);
  }

  goLanding(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
  }
}
