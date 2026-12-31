// apps/tool-resume-builder/src/components/onboarding/onboarding-celebrate.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TsIconComponent } from '@acklet/tool-shell';
import { ResumeOnboardingService } from '../../services/resume-onboarding.service';

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  angle: number;
  spin: number;
}

const CONFETTI_COLORS = ['#2563eb', '#10b981', '#0ea5e9', '#f59e0b', '#6366f1', '#14b8a6'];

@Component({
  selector: 'app-onboarding-celebrate',
  standalone: true,
  imports: [CommonModule, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      role="button"
      tabindex="0"
      class="rb-celebrate-stage"
      aria-label="Celebration complete, tap to preview your resume"
      (click)="goNext()"
      (keydown.enter)="goNext()"
      (keydown.space)="goNext()"
    >
      @if (!reducedMotion()) {
        <canvas #confettiCanvas class="rb-confetti-canvas" aria-hidden="true"></canvas>
      } @else {
        <span class="rb-static-check" aria-hidden="true">
          <ts-icon name="check" [size]="28" />
        </span>
      }

      <h1 tabindex="-1" class="rb-celebrate-headline">
        Wow! Your resume looks great now
      </h1>
      <p class="rb-celebrate-sub">Tap anywhere or wait a moment to review & style your pages.</p>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rb-celebrate-stage {
      position: relative;
      width: 100%;
      min-height: 360px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      gap: 14px;
      cursor: pointer;
      color: inherit;
      padding: 24px 16px;
      outline: none;
    }

    .rb-confetti-canvas {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
      z-index: 40;
    }

    .rb-static-check {
      width: 64px;
      height: 64px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.14);
      color: #059669;
      border: 2px solid rgba(16, 185, 129, 0.35);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .rb-celebrate-headline {
      margin: 0;
      font-size: clamp(28px, 4.5vw, 38px);
      line-height: 1.16;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
      animation: rbCelebrateFade 320ms ease-out both;
    }

    .rb-celebrate-sub {
      margin: 0;
      font-size: 14px;
      color: var(--text-2, #475569);
      animation: rbCelebrateFade 420ms ease-out both;
    }

    @keyframes rbCelebrateFade {
      from { opacity: 0.25; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-celebrate-headline,
      .rb-celebrate-sub {
        animation: none !important;
      }
    }
  `],
})
export class OnboardingCelebrateComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly onboarding = inject(ResumeOnboardingService);
  private readonly router = inject(Router);

  @ViewChild('confettiCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  readonly reducedMotion = signal(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  private advanceTimer: ReturnType<typeof setTimeout> | null = null;
  private rafId: number | null = null;
  private navigated = false;

  ngOnInit(): void {
    this.advanceTimer = setTimeout(() => {
      this.goNext();
    }, 2500);
  }

  ngAfterViewInit(): void {
    if (this.reducedMotion()) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas || typeof requestAnimationFrame !== 'function') return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = (canvas.width = window.innerWidth || 1280);
    const h = (canvas.height = window.innerHeight || 800);

    // Seed particles right across the top burst zone so confetti is immediately visible
    const particles: ConfettiParticle[] = Array.from({ length: 96 }, (_, i) => ({
      x: (w * ((i % 24) + 0.5)) / 24 + (Math.random() - 0.5) * 32,
      y: Math.random() * 140,
      vx: (Math.random() - 0.5) * 4.2,
      vy: 2.2 + Math.random() * 4.0,
      w: 7 + Math.random() * 6,
      h: 4 + Math.random() * 5,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.18,
    }));

    const start = performance.now();
    const duration = 2500;

    const draw = (now: number) => {
      const elapsed = now - start;
      const alpha = elapsed > duration - 450 ? Math.max(0, (duration - elapsed) / 450) : 1;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = alpha;

      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.05;
        p.angle += p.spin;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      ctx.restore();

      if (elapsed < duration && !this.navigated) {
        this.rafId = requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
    };

    this.rafId = requestAnimationFrame(draw);
  }

  ngOnDestroy(): void {
    if (this.advanceTimer) clearTimeout(this.advanceTimer);
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
  }

  goNext(): void {
    if (this.navigated) return;
    this.navigated = true;
    this.onboarding.celebrationDone.set(true);
    void this.router.navigateByUrl(this.onboarding.startUrl('editor'));
  }
}
