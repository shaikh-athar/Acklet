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
    @if (state.selectedFile(); as file) {
      <div class="rc-analyze-stage">
        <header class="rc-analyze-topbar">
          <div class="rc-file-badge">
            <span class="rc-file-badge-icon">
              <ts-icon name="file-user" [size]="18" />
            </span>
            <div class="rc-file-badge-copy">
              <h1 tabindex="-1" class="rc-title">{{ file.name }}</h1>
              <p class="rc-subtitle">
                {{ i18n.t('resumeChecker.analyze.title') }} · {{ activeStepLabel() }}
              </p>
            </div>
          </div>

          <button type="button" hlmBtn variant="outline" size="sm" (click)="goUpload()">
            <ts-icon name="arrow-left" [size]="14" />
            <span>{{ i18n.t('resumeChecker.analyze.backToUpload') }}</span>
          </button>
        </header>

        <div class="rc-analyze-grid">
          <!-- LEFT PANEL: Your Score Skeleton Card (mirrors Enhancv & transitions smoothly into Report) -->
          <aside class="rc-score-skel-card" aria-hidden="true">
            <h2 class="rc-skel-heading">{{ i18n.t('resumeChecker.analyze.yourScore') }}</h2>

            <div class="rc-skel-gauge-wrap">
              <svg viewBox="0 0 200 116" class="rc-skel-gauge-svg">
                <path
                  d="M 22 98 A 78 78 0 0 1 178 98"
                  fill="none"
                  stroke="var(--border-strong, rgba(148, 163, 184, 0.25))"
                  stroke-width="18"
                  stroke-linecap="round"
                />
                <path
                  d="M 22 98 A 78 78 0 0 1 178 98"
                  fill="none"
                  stroke="var(--accent)"
                  stroke-width="18"
                  stroke-linecap="round"
                  class="rc-skel-gauge-sweep"
                />
              </svg>
              <div class="rc-skel-ticks">
                <span class="rc-skel-pill rc-skel-pill-lg"></span>
                <span class="rc-skel-pill rc-skel-pill-md"></span>
              </div>
            </div>

            <div class="rc-skel-divider"></div>

            <ul class="rc-skel-cats">
              @for (cat of skeletonCategories; track cat) {
                <li class="rc-skel-cat-row">
                  <span class="rc-skel-cat-label">{{ cat }}</span>
                  <span class="rc-skel-pill rc-skel-pill-sm"></span>
                </li>
              }
            </ul>

            <div class="rc-skel-cta-wrap">
              <div class="rc-skel-cta">
                {{ i18n.t('resumeChecker.analyze.preparingButton') }}
              </div>
            </div>
          </aside>

          <!-- RIGHT PANEL: Animated Step Checklist -->
          <section class="rc-analyze-card" aria-live="polite">
            <ts-progress-bar
              [value]="progressPercent()"
              [label]="activeStepLabel()"
              [showPercent]="true"
            />

            <ol class="rc-steps-list">
              @for (step of state.analysisSteps(); track step.id; let idx = $index) {
                <li
                  class="rc-step-row"
                  [style.--step-idx]="idx"
                  [class.is-done]="step.status === 'done'"
                  [class.is-running]="step.status === 'running'"
                  [class.is-failed]="step.status === 'failed'"
                >
                  <span class="rc-step-badge" aria-hidden="true">
                    @if (step.status === 'done') {
                      <ts-icon name="check" [size]="16" class="rc-check-pop" />
                    } @else if (step.status === 'failed') {
                      <ts-icon name="x" [size]="16" />
                    } @else if (step.status === 'running') {
                      <ts-icon name="loader" [size]="16" class="rc-spin" />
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

                @if (idx === 0) {
                  <li class="rc-step-divider" role="separator" aria-hidden="true"></li>
                }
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
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rc-analyze-stage {
      max-width: 1180px;
      margin: 0 auto;
      padding: 12px 4px 36px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      animation: rcStageIn 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    .rc-analyze-topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .rc-file-badge {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .rc-file-badge-icon {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
      color: var(--accent-strong, var(--accent));
      flex-shrink: 0;
    }

    .rc-file-badge-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .rc-title {
      margin: 0;
      font-size: 20px;
      line-height: 1.25;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
      outline: none;
      word-break: break-word;
    }

    .rc-subtitle {
      margin: 0;
      font-size: 13px;
      color: var(--text-2);
    }

    .rc-analyze-grid {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    @media (min-width: 960px) {
      .rc-analyze-grid {
        display: grid;
        grid-template-columns: 310px minmax(0, 1fr);
        gap: 20px;
        align-items: stretch;
      }
    }

    .rc-score-skel-card,
    .rc-analyze-card {
      padding: 24px;
      border-radius: var(--ts-radius-card, 20px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      box-shadow: var(--shell-card-shadow);
      display: flex;
      flex-direction: column;
    }

    .rc-score-skel-card {
      gap: 18px;
    }

    .rc-skel-heading {
      margin: 0;
      text-align: center;
      font-size: 20px;
      font-weight: 700;
      color: var(--text);
    }

    .rc-skel-gauge-wrap {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }

    .rc-skel-gauge-svg {
      width: 180px;
      height: 106px;
      display: block;
    }

    .rc-skel-gauge-sweep {
      stroke-dasharray: 90 245;
      stroke-dashoffset: 0;
      opacity: 0.55;
      animation: rcGaugeSweep 1.7s ease-in-out infinite;
    }

    .rc-skel-ticks {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      width: 100%;
    }

    .rc-skel-pill {
      display: inline-block;
      border-radius: 999px;
      background: linear-gradient(
        90deg,
        var(--surface-hover, rgba(148, 163, 184, 0.16)) 25%,
        var(--border-strong, rgba(148, 163, 184, 0.34)) 50%,
        var(--surface-hover, rgba(148, 163, 184, 0.16)) 75%
      );
      background-size: 220% 100%;
      animation: rcShimmer 1.5s linear infinite;
    }

    .rc-skel-pill-lg { width: 92px; height: 14px; }
    .rc-skel-pill-md { width: 64px; height: 11px; }
    .rc-skel-pill-sm { width: 42px; height: 16px; }

    .rc-skel-divider {
      height: 1px;
      background: var(--border);
    }

    .rc-skel-cats {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .rc-skel-cat-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .rc-skel-cat-label {
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-2);
    }

    .rc-skel-cta-wrap {
      margin-top: auto;
      padding-top: 8px;
    }

    .rc-skel-cta {
      width: 100%;
      height: 40px;
      border-radius: 12px;
      background: var(--surface-hover, rgba(148, 163, 184, 0.18));
      color: var(--text-3);
      font-size: 13px;
      font-weight: 600;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .rc-analyze-card {
      gap: 20px;
      justify-content: center;
    }

    .rc-steps-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rc-step-divider {
      height: 1px;
      background: var(--border);
      margin: 4px 8px;
    }

    .rc-step-row {
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: flex-start;
      gap: 14px;
      padding: 14px 16px;
      border-radius: 14px;
      border: 1px solid transparent;
      background: transparent;
      opacity: 0.72;
      animation: rcStepEnter 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
      transition:
        opacity 280ms ease,
        background-color 280ms ease,
        border-color 280ms ease,
        box-shadow 280ms ease,
        transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .rc-step-row.is-running {
      opacity: 1;
      border-color: var(--accent-border);
      background: var(--accent-soft);
      box-shadow: 0 4px 18px color-mix(in srgb, var(--accent) 12%, transparent);
      transform: translateX(4px);
    }

    .rc-step-row.is-running::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(
        105deg,
        transparent 20%,
        color-mix(in srgb, var(--accent) 12%, transparent) 50%,
        transparent 80%
      );
      transform: translateX(-100%);
      animation: rcScanSweep 1.2s ease-in-out infinite;
      pointer-events: none;
    }

    .rc-step-row.is-done {
      opacity: 1;
      border-color: var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
    }

    .rc-step-row.is-failed {
      opacity: 1;
      border-color: var(--danger-border);
      background: var(--danger-soft);
    }

    .rc-step-badge {
      width: 30px;
      height: 30px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--surface-hover);
      color: var(--text-2);
      flex-shrink: 0;
      margin-top: 1px;
      transition: background-color 220ms ease, color 220ms ease, transform 220ms ease;
    }

    .rc-step-row.is-done .rc-step-badge {
      background: var(--success-soft);
      color: var(--success);
    }

    .rc-step-row.is-running .rc-step-badge {
      background: var(--accent);
      color: var(--accent-ink);
      box-shadow: 0 0 0 4px var(--accent-soft);
    }

    .rc-step-row.is-failed .rc-step-badge {
      background: var(--danger-soft);
      color: var(--danger);
    }

    .rc-check-pop {
      animation: rcCheckPop 300ms cubic-bezier(0.34, 1.56, 0.64, 1) both;
    }

    .rc-dot-pending {
      width: 8px;
      height: 8px;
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
      font-size: 16px;
      font-weight: 600;
      color: var(--text);
      letter-spacing: -0.01em;
    }

    .rc-step-status {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
      flex-shrink: 0;
    }

    .rc-step-row.is-running .rc-step-status {
      color: var(--accent-strong, var(--accent));
    }

    .rc-step-row.is-done .rc-step-status {
      color: var(--success);
    }

    .rc-step-row.is-failed .rc-step-status {
      color: var(--danger);
    }

    .rc-step-detail {
      margin: 0;
      font-size: 13px;
      color: var(--text-2);
      line-height: 1.45;
      animation: rcDetailIn 200ms ease both;
    }

    .rc-step-row.is-running .rc-step-detail {
      color: var(--text);
    }

    .rc-fail-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    :host ::ng-deep ts-progress-bar [role="progressbar"] > div,
    :host ::ng-deep ts-progress-bar .ts-progress-bar-fill {
      transition: width 420ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .rc-spin {
      animation: rcSpin 1s linear infinite;
    }

    @keyframes rcStageIn {
      from { transform: translateY(6px); }
      to { transform: translateY(0); }
    }

    @keyframes rcStepEnter {
      from { opacity: 0.65; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @keyframes rcCheckPop {
      from { transform: scale(0.5); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }

    @keyframes rcDetailIn {
      from { opacity: 0; transform: translateY(-3px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @keyframes rcShimmer {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }

    @keyframes rcGaugeSweep {
      0% { stroke-dashoffset: 245; }
      50% { stroke-dashoffset: 0; }
      100% { stroke-dashoffset: -245; }
    }

    @keyframes rcScanSweep {
      0% { transform: translateX(-100%); }
      100% { transform: translateX(100%); }
    }

    @keyframes rcSpin {
      to { transform: rotate(360deg); }
    }

    @media (prefers-reduced-motion: reduce) {
      .rc-analyze-stage,
      .rc-step-row,
      .rc-check-pop,
      .rc-step-detail,
      .rc-skel-pill,
      .rc-skel-gauge-sweep,
      .rc-step-row.is-running::after,
      .rc-spin {
        animation: none !important;
        transition: none !important;
      }
    }
  `],
})
export class CheckerAnalyzeComponent implements OnInit {
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);

  readonly skeletonCategories = [
    this.i18n.t('resumeChecker.analyze.steps.content').replace(/^Checking\s+/i, ''),
    'Structure',
    'ATS Essentials',
    'Job Match',
  ];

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
      : this.i18n.t('resumeChecker.analyze.title');
  });

  readonly failedStepTitle = computed(() => {
    const fail = this.state.analysisFailure();
    if (!fail) return '';
    const step = this.state.analysisSteps().find((s) => s.id === fail.stepId);
    return step ? `${step.label} failed` : 'Analysis failed';
  });

  ngOnInit(): void {
    if (!this.state.selectedFile()) {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
      return;
    }
    if (!this.state.analysisRunning() && !this.state.report()) {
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
