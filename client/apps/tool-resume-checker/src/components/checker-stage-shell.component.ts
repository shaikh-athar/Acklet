// apps/tool-resume-checker/src/components/checker-stage-shell.component.ts
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { ToolI18nService, TsIconComponent } from '@acklet/tool-shell';
import { ResumeCheckerStateService, type CheckerFlowScreen } from '../services/resume-checker-state.service';

@Component({
  selector: 'app-checker-stage-shell',
  standalone: true,
  imports: [CommonModule, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rc-flow-backdrop">
      <div class="rc-flow-frame">
        <header class="rc-flow-top">
          <div class="rc-flow-brand-row">
            @if (backScreen(); as target) {
              <button
                type="button"
                class="rc-flow-back"
                [attr.aria-label]="i18n.t('resumeChecker.flow.backAria')"
                (click)="goTo(target)"
              >
                <ts-icon name="chevron-left" [size]="18" />
              </button>
            } @else {
              <span class="rc-flow-spacer" aria-hidden="true"></span>
            }

            <button
              type="button"
              class="rc-flow-mark"
              [attr.aria-label]="i18n.t('resumeChecker.appTitle')"
              (click)="goTo('')"
            >
              <span class="rc-flow-badge">
                <ts-icon name="file-check" [size]="15" />
              </span>
              <span>{{ i18n.t('resumeChecker.appTitle') }}</span>
            </button>

            <span class="rc-flow-step-text">
              {{ i18n.t('resumeChecker.flow.stepWord') }} {{ stepNumber() }} / 4
            </span>
          </div>

          <div
            class="rc-flow-track"
            role="progressbar"
            [attr.aria-label]="i18n.t('resumeChecker.flow.progressAria')"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-valuenow]="progressPercent()"
          >
            <div
              class="rc-flow-fill"
              [style.transform]="'scaleX(' + (progressPercent() / 100) + ')'"
            ></div>
          </div>
        </header>

        <main class="rc-flow-main">
          <ng-content />
        </main>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rc-flow-backdrop {
      min-height: calc(100dvh - 88px);
      width: 100%;
      background: transparent;
      color: var(--text, #0f172a);
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      padding: 10px 16px 16px;
    }

    .rc-flow-frame {
      width: 100%;
      max-width: 920px;
      margin: 0 auto;
      flex: 1;
      display: flex;
      flex-direction: column;
    }

    .rc-flow-top {
      width: 100%;
      max-width: 480px;
      margin: 0 auto 4px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rc-flow-brand-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .rc-flow-back {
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
      transition: border-color 160ms ease, background-color 160ms ease;
    }

    .rc-flow-back:hover {
      border-color: var(--accent, #2563eb);
    }

    .rc-flow-spacer {
      width: 34px;
      height: 34px;
    }

    .rc-flow-mark {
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

    .rc-flow-badge {
      width: 26px;
      height: 26px;
      border-radius: 8px;
      background: var(--accent, #2563eb);
      color: var(--accent-ink, #ffffff);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .rc-flow-step-text {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2, #475569);
      min-width: 66px;
      text-align: right;
    }

    .rc-flow-track {
      height: 6px;
      width: 100%;
      border-radius: 999px;
      background: var(--surface-hover, rgba(148, 163, 184, 0.24));
      overflow: hidden;
    }

    .rc-flow-fill {
      width: 100%;
      height: 100%;
      border-radius: 999px;
      background: var(--accent, #2563eb);
      transform-origin: left center;
      transition: transform 300ms ease-out;
    }

    .rc-flow-main {
      flex: 1;
      width: 100%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 6px 0 4px;
    }

    @media (max-width: 640px) {
      .rc-flow-backdrop {
        padding: 16px 16px 24px;
        border-radius: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .rc-flow-fill {
        transition: none !important;
      }
    }
  `],
})
export class CheckerStageShellComponent {
  readonly i18n = inject(ToolI18nService);
  private readonly state = inject(ResumeCheckerStateService);
  private readonly router = inject(Router);

  readonly stepNumber = input.required<1 | 2 | 3 | 4>();
  readonly backScreen = input<CheckerFlowScreen | null>(null);

  progressPercent(): number {
    return Math.round((this.stepNumber() / 4) * 100);
  }

  goTo(screen: CheckerFlowScreen): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, screen));
  }
}
