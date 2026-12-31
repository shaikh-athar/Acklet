// apps/tool-resume-builder/src/components/onboarding/onboarding-score.component.ts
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
import { HlmButtonImports } from '@acklet/tool-shell';
import { ResumeOnboardingService } from '../../services/resume-onboarding.service';

@Component({
  selector: 'app-onboarding-score',
  standalone: true,
  imports: [CommonModule, HlmButtonImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-score-wrap">
      <h1 tabindex="-1" class="rb-score-headline">{{ onboarding.verdictHeadline() }}</h1>
      <p class="rb-score-subline">
        Scored with the same deterministic ATS rubric used across Acklet.
      </p>

      <section class="rb-score-card" [attr.aria-label]="onboarding.verdictHeadline()">
        <!-- Animated Score Ring (0 -> final score over 1.2s ease-out) -->
        <div class="rb-ring-box">
          <svg
            viewBox="0 0 132 132"
            class="rb-ring-svg"
            role="img"
            [attr.aria-label]="'ATS score ' + onboarding.overallScore() + ' out of 100'"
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
              class="rb-ring-arc"
              [attr.stroke]="ringStrokeColor()"
              stroke-width="10"
              stroke-linecap="round"
              [attr.stroke-dasharray]="circumference"
              [attr.stroke-dashoffset]="ringDashOffset()"
              transform="rotate(-90 66 66)"
            />
          </svg>
          <div class="rb-ring-center">
            <strong class="rb-ring-num">{{ animatedScore() }}</strong>
            <span class="rb-ring-den">/100</span>
          </div>
        </div>

        <p class="rb-verdict-status">
          Your score:
          <strong [style.color]="ringStrokeColor()">{{ onboarding.verdictStatus() }}</strong>
        </p>

        <!-- 6 Sub-score bars animating left-to-right staggered by 120ms (transform only) -->
        <ul class="rb-subbar-list">
          @for (bar of onboarding.subBars(); track bar.id; let idx = $index) {
            <li class="rb-subbar-row">
              <div class="rb-subbar-head">
                <span class="rb-subbar-name">{{ bar.label }}</span>
                <span
                  class="rb-subbar-pct"
                  [class.is-good]="bar.percent >= 80"
                  [class.is-warn]="bar.percent < 80"
                >
                  {{ bar.percent }}%
                </span>
              </div>
              <div class="rb-subbar-track">
                <div
                  class="rb-subbar-fill"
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

      <div class="rb-primary-action-wrap">
        <button type="button" hlmBtn size="lg" class="rb-cta-primary" (click)="goNext()">
          Continue
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rb-score-wrap {
      width: 100%;
      max-width: 460px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
    }

    .rb-score-headline {
      margin: 0;
      font-size: clamp(22px, 3.4vw, 29px);
      line-height: 1.15;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rb-score-subline {
      margin: 0;
      font-size: 13px;
      color: var(--text-2, #475569);
    }

    .rb-score-card {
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

    :host-context([data-theme="dark"]) .rb-score-card {
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.42);
    }

    .rb-ring-box {
      position: relative;
      width: 104px;
      height: 104px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .rb-ring-svg {
      width: 104px;
      height: 104px;
      display: block;
    }

    .rb-ring-arc {
      transition: stroke-dashoffset 1200ms ease-out;
    }

    .rb-ring-center {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }

    .rb-ring-num {
      font-size: 27px;
      font-weight: 800;
      color: var(--text, #111827);
      font-variant-numeric: tabular-nums;
    }

    .rb-ring-den {
      margin-top: 2px;
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2, #64748b);
    }

    .rb-verdict-status {
      margin: 0;
      font-size: 13px;
      color: var(--text-2, #475569);
    }

    .rb-subbar-list {
      width: 100%;
      list-style: none;
      margin: 2px 0 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 7px;
      text-align: left;
    }

    .rb-subbar-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rb-subbar-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12.5px;
    }

    .rb-subbar-name {
      color: var(--text-2, #475569);
      font-weight: 500;
    }

    .rb-subbar-pct {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .rb-subbar-pct.is-good {
      color: #16a34a;
    }

    .rb-subbar-pct.is-warn {
      color: #d97706;
    }

    :host-context([data-theme="dark"]) .rb-subbar-pct.is-good {
      color: #34d399;
    }

    :host-context([data-theme="dark"]) .rb-subbar-pct.is-warn {
      color: #fbbf24;
    }

    .rb-subbar-track {
      width: 100%;
      height: 5px;
      border-radius: 999px;
      background: var(--surface-hover, rgba(148, 163, 184, 0.2));
      overflow: hidden;
    }

    .rb-subbar-fill {
      width: 100%;
      height: 100%;
      border-radius: 999px;
      transform-origin: left center;
      transition: transform 350ms ease-out;
    }

    .rb-subbar-fill.is-good {
      background: #10b981;
    }

    .rb-subbar-fill.is-warn {
      background: #f59e0b;
    }

    :host-context([data-theme="dark"]) .rb-subbar-fill.is-good {
      background: #34d399;
    }

    :host-context([data-theme="dark"]) .rb-subbar-fill.is-warn {
      background: #fbbf24;
    }

    .rb-primary-action-wrap {
      width: 100%;
      display: flex;
      justify-content: center;
      margin-top: 2px;
    }

    .rb-cta-primary {
      width: 100%;
      max-width: 340px;
      height: 44px;
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-ring-arc,
      .rb-subbar-fill,
      .rb-cta-primary {
        transition: none !important;
        transition-delay: 0ms !important;
      }
    }
  `],
})
export class OnboardingScoreComponent implements OnInit, OnDestroy {
  readonly onboarding = inject(ResumeOnboardingService);
  private readonly router = inject(Router);

  readonly circumference = 2 * Math.PI * 54;
  readonly animatedScore = signal<number>(0);
  readonly barsRevealed = signal<boolean>(false);

  private rafId: number | null = null;

  readonly ringDashOffset = computed(() => {
    const score = this.barsRevealed() ? this.onboarding.overallScore() : 0;
    const clamped = Math.max(0, Math.min(100, score));
    return this.circumference * (1 - clamped / 100);
  });

  readonly ringStrokeColor = computed(() => {
    const s = this.onboarding.overallScore();
    if (s >= 70) return '#10b981';
    return '#f59e0b';
  });

  ngOnInit(): void {
    const target = Math.max(0, Math.min(100, this.onboarding.overallScore()));
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced || typeof requestAnimationFrame !== 'function') {
      this.animatedScore.set(target);
      this.barsRevealed.set(true);
      return;
    }

    // Trigger CSS transitions after initial paint
    requestAnimationFrame(() => {
      this.barsRevealed.set(true);
    });

    const duration = 1200;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // ease-out cubic synced with 1.2s ring sweep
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
    void this.router.navigateByUrl(this.onboarding.startUrl('position'));
  }
}
