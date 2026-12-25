// apps/tool-resume-checker/src/pages/checker-analyze.component.ts
import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  HlmButtonImports,
  ToolI18nService,
  TsErrorBannerComponent,
  TsIconComponent,
  TsProgressBarComponent,
} from '@acklet/tool-shell';
import { ResumeCheckerStateService } from '../services/resume-checker-state.service';

@Component({
  selector: 'app-checker-analyze',
  standalone: true,
  imports: [
    CommonModule,
    HlmButtonImports,
    TsErrorBannerComponent,
    TsIconComponent,
    TsProgressBarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rc-analyze-page">
      @if (!state.selectedFile()) {
        <section class="rc-analyze-card rc-empty-card">
          <h1 tabindex="-1" class="rc-title">{{ i18n.t('resumeChecker.appTitle') }}</h1>
          <p class="rc-subtitle">{{ i18n.t('resumeChecker.analyze.noFileMessage') }}</p>
          <div>
            <button type="button" hlmBtn (click)="goUpload()">
              <ts-icon name="arrow-left" [size]="15" />
              <span>{{ i18n.t('resumeChecker.analyze.backToUpload') }}</span>
            </button>
          </div>
        </section>
      } @else {
        <header class="rc-analyze-header">
          <h1 tabindex="-1" class="rc-title">{{ i18n.t('resumeChecker.analyze.title') }}</h1>
          <p class="rc-subtitle">
            {{ state.selectedFile()?.name }} · {{ i18n.t('resumeChecker.analyze.subtitle') }}
          </p>
        </header>

        <section class="rc-analyze-card" aria-live="polite">
          <ts-progress-bar
            [value]="progressPercent()"
            [label]="activeStepLabel()"
            [showPercent]="true"
          />

          <ol class="rc-steps-list">
            @for (step of state.analysisSteps(); track step.id) {
              <li
                class="rc-step-row"
                [class.is-done]="step.status === 'done'"
                [class.is-running]="step.status === 'running'"
                [class.is-failed]="step.status === 'failed'"
              >
                <span class="rc-step-badge" aria-hidden="true">
                  @if (step.status === 'done') {
                    <ts-icon name="check" [size]="15" />
                  } @else if (step.status === 'failed') {
                    <ts-icon name="x" [size]="15" />
                  } @else if (step.status === 'running') {
                    <ts-icon name="loader" [size]="15" class="rc-spin" />
                  } @else {
                    <span class="rc-dot-pending"></span>
                  }
                </span>

                <div class="rc-step-body">
                  <div class="rc-step-top">
                    <strong class="rc-step-title">{{ step.label }}</strong>
                    <span class="rc-step-status">
                      @if (step.status === 'done') {
                        {{ i18n.t('resumeChecker.analyze.statusDone') }}
                      } @else if (step.status === 'running') {
                        {{ i18n.t('resumeChecker.analyze.statusRunning') }}
                      } @else if (step.status === 'failed') {
                        {{ i18n.t('resumeChecker.analyze.statusFailed') }}
                      } @else {
                        {{ i18n.t('resumeChecker.analyze.statusPending') }}
                      }
                    </span>
                  </div>
                  @if (step.detail) {
                    <p class="rc-step-detail">{{ step.detail }}</p>
                  }
                </div>
              </li>
            }
          </ol>

          @if (state.analysisFailure(); as fail) {
            <ts-error-banner
              variant="error"
              [title]="failedStepTitle()"
              [message]="fail.message"
              [dismissible]="false"
              [showErrorReport]="false"
            />

            <div class="rc-fail-actions">
              <button type="button" hlmBtn (click)="retry()">
                <ts-icon name="rotate-ccw" [size]="15" />
                <span>{{ i18n.t('resumeChecker.analyze.retryButton') }}</span>
              </button>
              <button type="button" hlmBtn variant="outline" (click)="goUpload()">
                <ts-icon name="arrow-left" [size]="15" />
                <span>{{ i18n.t('resumeChecker.analyze.backToUpload') }}</span>
              </button>
              @if (fail.isScannedPdf && state.report()) {
                <button type="button" hlmBtn variant="ghost" (click)="goReport()">
                  <span>{{ i18n.t('resumeChecker.analyze.viewPartialReport') }}</span>
                  <ts-icon name="arrow-right" [size]="15" />
                </button>
              }
            </div>
          }
        </section>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rc-analyze-page {
      max-width: 720px;
      margin: 0 auto;
      padding: 20px 4px 32px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .rc-analyze-header {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rc-title {
      margin: 0;
      font-size: var(--ts-type-page-title-size, 26px);
      line-height: 1.25;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
      outline: none;
    }

    .rc-subtitle {
      margin: 0;
      font-size: 14px;
      color: var(--text-2);
      word-break: break-word;
    }

    .rc-analyze-card {
      padding: 22px;
      border-radius: var(--ts-radius-card, 20px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      box-shadow: var(--shell-card-shadow);
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .rc-empty-card {
      text-align: center;
      align-items: center;
      padding: 36px 24px;
    }

    .rc-steps-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rc-step-row {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 12px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      opacity: 0.72;
      transition: border-color 160ms ease, opacity 160ms ease, background-color 160ms ease;
    }

    .rc-step-row.is-running {
      opacity: 1;
      border-color: var(--accent-border);
      background: var(--accent-soft);
    }

    .rc-step-row.is-done {
      opacity: 1;
      border-color: var(--success-border);
      background: var(--ts-surface-raised, var(--surface));
    }

    .rc-step-row.is-failed {
      opacity: 1;
      border-color: var(--danger-border);
      background: var(--danger-soft);
    }

    .rc-step-badge {
      width: 26px;
      height: 26px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--surface-hover);
      color: var(--text-2);
      flex-shrink: 0;
      margin-top: 1px;
    }

    .rc-step-row.is-done .rc-step-badge {
      background: var(--success-soft);
      color: var(--success);
    }

    .rc-step-row.is-running .rc-step-badge {
      background: var(--accent);
      color: var(--accent-ink);
    }

    .rc-step-row.is-failed .rc-step-badge {
      background: var(--danger-soft);
      color: var(--danger);
    }

    .rc-dot-pending {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--text-3);
    }

    .rc-step-body {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .rc-step-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .rc-step-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--text);
    }

    .rc-step-status {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
    }

    .rc-step-row.is-done .rc-step-status {
      color: var(--success);
    }

    .rc-step-row.is-failed .rc-step-status {
      color: var(--danger);
    }

    .rc-step-detail {
      margin: 0;
      font-size: 12.5px;
      color: var(--text-2);
      line-height: 1.45;
    }

    .rc-fail-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    .rc-spin {
      animation: rcSpin 1s linear infinite;
    }

    @keyframes rcSpin {
      to { transform: rotate(360deg); }
    }

    @media (prefers-reduced-motion: reduce) {
      .rc-spin {
        animation: none;
      }
    }
  `],
})
export class CheckerAnalyzeComponent implements OnInit {
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);

  readonly progressPercent = computed(() => {
    const steps = this.state.analysisSteps();
    if (steps.length === 0) return 0;
    const done = steps.filter((s) => s.status === 'done').length;
    return Math.round((done / steps.length) * 100);
  });

  readonly activeStepLabel = computed(() => {
    const steps = this.state.analysisSteps();
    const running = steps.find((s) => s.status === 'running');
    if (running) return running.label;
    const failed = steps.find((s) => s.status === 'failed');
    if (failed) return failed.label;
    return steps.length > 0 && steps.every((s) => s.status === 'done')
      ? this.i18n.t('resumeChecker.analyze.statusDone')
      : '';
  });

  readonly failedStepTitle = computed(() => {
    const fail = this.state.analysisFailure();
    if (!fail) return '';
    const step = this.state.analysisSteps().find((s) => s.id === fail.stepId);
    return step ? `${step.label} failed` : 'Analysis failed';
  });

  ngOnInit(): void {
    if (this.state.selectedFile() && !this.state.analysisRunning() && !this.state.report()) {
      void this.execute();
    }
  }

  async retry(): Promise<void> {
    await this.execute();
  }

  goUpload(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
  }

  goReport(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'report'));
  }

  private async execute(): Promise<void> {
    const ok = await this.state.runAnalysis();
    if (ok) {
      await this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'report'));
    }
  }
}
