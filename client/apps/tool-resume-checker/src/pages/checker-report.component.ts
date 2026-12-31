// apps/tool-resume-checker/src/pages/checker-report.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HlmButtonImports, ToolI18nService } from '@acklet/tool-shell';
import { CheckerStageShellComponent } from '../components/checker-stage-shell.component';
import { ResumeCheckerStateService } from '../services/resume-checker-state.service';

@Component({
  selector: 'app-checker-report',
  standalone: true,
  imports: [CommonModule, CheckerStageShellComponent, HlmButtonImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.report()) {
      <app-checker-stage-shell [stepNumber]="1" [backScreen]="''">
        <div class="rc-score-wrap">
          <h1 tabindex="-1" class="rc-score-headline">{{ state.getVerdictHeadline() }}</h1>
          <p class="rc-score-subline">
            {{ i18n.t('resumeChecker.flow.scoreSubline') }}
          </p>

          <section class="rc-score-card" [attr.aria-label]="state.getVerdictHeadline()">
            <!-- Score Ring (0 -> final score over 1.2s ease-out) -->
            <div class="rc-ring-box">
              <svg
                viewBox="0 0 132 132"
                class="rc-ring-svg"
                role="img"
                [attr.aria-label]="i18n.t('resumeChecker.report.overallTitle') + ': ' + state.getOverallScoreNumber() + '/100'"
              >
                <circle
                  cx="66"
                  cy="66"
                  r="54"
                  fill="none"
                  stroke="var(--border, rgba(15, 23, 42, 0.1))"
                  stroke-width="10"
                />
                <circle
                  cx="66"
                  cy="66"
                  r="54"
                  fill="none"
                  class="rc-ring-arc"
                  [attr.stroke]="ringStrokeColor()"
                  stroke-width="10"
                  stroke-linecap="round"
                  [attr.stroke-dasharray]="circumference"
                  [attr.stroke-dashoffset]="ringDashOffset()"
                  transform="rotate(-90 66 66)"
                />
              </svg>
              <div class="rc-ring-center">
                <strong class="rc-ring-num">{{ animatedScore() }}</strong>
                <span class="rc-ring-den">{{ i18n.t('resumeChecker.flow.scoreDenominator') }}</span>
              </div>
            </div>

            <p class="rc-verdict-status">
              {{ i18n.t('resumeChecker.flow.yourScorePrefix') }}
              <strong [style.color]="ringStrokeColor()">{{ state.getVerdictStatus() }}</strong>
            </p>

            <!-- 6 Sub-score bars animating left-to-right staggered by 120ms (transform only) -->
            <ul class="rc-subbar-list">
              @for (bar of subBars(); track bar.id; let idx = $index) {
                <li class="rc-subbar-row">
                  <div class="rc-subbar-head">
                    <span class="rc-subbar-name">{{ bar.label }}</span>
                    <span
                      class="rc-subbar-pct"
                      [class.is-good]="bar.percent >= 80"
                      [class.is-warn]="bar.percent < 80"
                    >
                      {{ bar.percent }}%
                    </span>
                  </div>
                  <div class="rc-subbar-track">
                    <div
                      class="rc-subbar-fill"
                      [class.is-good]="bar.percent >= 80"
                      [class.is-warn]="bar.percent < 80"
                      [style.transition-delay]="barsRevealed() ? (idx * 120) + 'ms' : '0ms'"
                      [style.transform]="'scaleX(' + (barsRevealed() ? bar.percent / 100 : 0) + ')'"
                    ></div>
                  </div>
                </li>
              }
            </ul>
          </section>

          <div class="rc-primary-action-wrap">
            <button type="button" hlmBtn size="lg" class="rc-cta-primary" (click)="goNext()">
              {{ i18n.t('resumeChecker.flow.continue') }}
            </button>
          </div>
        </div>
      </app-checker-stage-shell>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rc-score-wrap {
      width: 100%;
      max-width: 460px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
    }

    .rc-score-headline {
      margin: 0;
      font-size: clamp(22px, 3.4vw, 29px);
      line-height: 1.15;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rc-score-subline {
      margin: 0;
      font-size: 13px;
      color: var(--text-2, #475569);
    }

    .rc-score-card {
      width: 100%;
      padding: 16px 20px 14px;
      border-radius: 20px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.08));
      background: var(--shell-card, #ffffff);
      box-shadow: 0 14px 34px rgba(15, 23, 42, 0.08);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .rc-score-card {
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.42);
    }

    .rc-ring-box {
      position: relative;
      width: 104px;
      height: 104px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .rc-ring-svg {
      width: 104px;
      height: 104px;
      display: block;
    }

    .rc-ring-arc {
      transition: stroke-dashoffset 1200ms ease-out;
    }

    .rc-ring-center {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }

    .rc-ring-num {
      font-size: 27px;
      font-weight: 800;
      color: var(--text, #111827);
      font-variant-numeric: tabular-nums;
    }

    .rc-ring-den {
      margin-top: 2px;
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2, #64748b);
    }

    .rc-verdict-status {
      margin: 0;
      font-size: 13px;
      color: var(--text-2, #475569);
    }

    .rc-subbar-list {
      width: 100%;
      list-style: none;
      margin: 2px 0 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 7px;
      text-align: left;
    }

    .rc-subbar-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rc-subbar-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12.5px;
    }

    .rc-subbar-name {
      color: var(--text-2, #475569);
      font-weight: 500;
    }

    .rc-subbar-pct {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .rc-subbar-pct.is-good { color: #16a34a; }
    .rc-subbar-pct.is-warn { color: #d97706; }

    :host-context([data-theme="dark"]) .rc-subbar-pct.is-good { color: #34d399; }
    :host-context([data-theme="dark"]) .rc-subbar-pct.is-warn { color: #fbbf24; }

    .rc-subbar-track {
      width: 100%;
      height: 5px;
      border-radius: 999px;
      background: var(--surface-hover, rgba(148, 163, 184, 0.2));
      overflow: hidden;
    }

    .rc-subbar-fill {
      width: 100%;
      height: 100%;
      border-radius: 999px;
      transform-origin: left center;
      transition: transform 350ms ease-out;
    }

    .rc-subbar-fill.is-good { background: #10b981; }
    .rc-subbar-fill.is-warn { background: #f59e0b; }

    :host-context([data-theme="dark"]) .rc-subbar-fill.is-good { background: #34d399; }
    :host-context([data-theme="dark"]) .rc-subbar-fill.is-warn { background: #fbbf24; }

    .rc-primary-action-wrap {
      width: 100%;
      display: flex;
      justify-content: center;
      margin-top: 2px;
    }

    .rc-cta-primary {
      width: 100%;
      max-width: 340px;
      height: 44px;
    }

    @media (prefers-reduced-motion: reduce) {
      .rc-ring-arc,
      .rc-subbar-fill,
      .rc-cta-primary {
        transition: none !important;
        transition-delay: 0ms !important;
      }
    }
  `],
})
export class CheckerReportComponent implements OnInit, OnDestroy {
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);

  readonly circumference = 2 * Math.PI * 54;
  readonly animatedScore = signal<number>(0);
  readonly barsRevealed = signal<boolean>(false);
  readonly subBars = computed(() => this.state.getSubBars());

  private rafId: number | null = null;

  readonly ringDashOffset = computed(() => {
    const score = this.barsRevealed() ? this.state.getOverallScoreNumber() : 0;
    return this.circumference * (1 - score / 100);
  });

  readonly ringStrokeColor = computed(() => {
    const s = this.state.getOverallScoreNumber();
    return s >= 70 ? '#10b981' : '#f59e0b';
  });

  ngOnInit(): void {
    if (!this.state.report()) {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
      return;
    }

    const target = this.state.getOverallScoreNumber();
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced || typeof requestAnimationFrame !== 'function') {
      this.animatedScore.set(target);
      this.barsRevealed.set(true);
      return;
    }

    requestAnimationFrame(() => {
      this.barsRevealed.set(true);
    });

    const duration = 1200;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      this.animatedScore.set(Math.round(target * eased));
      if (t < 1) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.animatedScore.set(target);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  ngOnDestroy(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
  }

  goNext(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'position'));
  }
}
