// apps/tool-resume-checker/src/pages/checker-ready.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  HlmButtonImports,
  ResumeSheetComponent,
  ToolI18nService,
  TsIconComponent,
} from '@acklet/tool-shell';
import {
  RESUME_BUILDER_HANDOFF_KEY,
  buildResumeLayout,
  generateResumePdf,
  getCountryRule,
  getTemplateSpec,
  type ResumeAccentId,
  type ResumeBuilderHandoffPayload,
} from '@acklet/shared/resume';
import { CheckerStageShellComponent } from '../components/checker-stage-shell.component';
import { ResumeCheckerStateService } from '../services/resume-checker-state.service';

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
  selector: 'app-checker-ready',
  standalone: true,
  imports: [CommonModule, CheckerStageShellComponent, ResumeSheetComponent, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (fixedData(); as data) {
      <app-checker-stage-shell [stepNumber]="4" backScreen="template">
        <div class="rc-ready-wrap">
          @if (!reducedMotion()) {
            <canvas #confettiCanvas class="rc-confetti-canvas" aria-hidden="true"></canvas>
          } @else {
            <span class="rc-static-check" aria-hidden="true">
              <ts-icon name="check" [size]="20" />
            </span>
          }

          <h1 tabindex="-1" class="rc-ready-headline">
            {{ i18n.t('resumeChecker.flow.readyHeadline') }}
          </h1>
          <p class="rc-ready-subline">
            {{ i18n.t('resumeChecker.flow.readySubline') }}
          </p>

          <!-- Colour Swatches + Page Counter -->
          <div class="rc-ready-toolbar">
            <div
              class="rc-swatches"
              role="radiogroup"
              [attr.aria-label]="i18n.t('resumeChecker.flow.paletteAria')"
            >
              @for (swatch of palette(); track swatch.id) {
                <button
                  type="button"
                  role="radio"
                  class="rc-swatch-btn"
                  [class.is-selected]="state.selectedAccentId() === swatch.id"
                  [style.background-color]="swatch.hex"
                  [attr.aria-label]="swatch.label"
                  [attr.aria-checked]="state.selectedAccentId() === swatch.id"
                  [title]="swatch.label"
                  (click)="pickAccent(swatch.id)"
                ></button>
              }
            </div>

            <div class="rc-page-pager" [attr.aria-label]="i18n.t('resumeChecker.flow.pagerAria')">
              <button
                type="button"
                class="rc-pager-arrow"
                [disabled]="currentPage() <= 1"
                [attr.aria-label]="i18n.t('resumeChecker.flow.prevPageAria')"
                (click)="prevPage()"
              >
                <ts-icon name="chevron-left" [size]="15" />
              </button>
              <span class="rc-pager-label">{{ currentPage() }} / {{ totalPages() }}</span>
              <button
                type="button"
                class="rc-pager-arrow"
                [disabled]="currentPage() >= totalPages()"
                [attr.aria-label]="i18n.t('resumeChecker.flow.nextPageAria')"
                (click)="nextPage()"
              >
                <ts-icon name="chevron-right" [size]="15" />
              </button>
            </div>
          </div>

          <!-- Live Fixed Resume Preview (reads the same selected template config) -->
          <section
            class="rc-ready-preview-card"
            [attr.aria-label]="i18n.t('resumeChecker.flow.previewAria')"
          >
            <ts-resume-sheet
              [data]="data"
              [template]="renderedTemplateSpec()"
              [accent]="accentSpec()"
              [pageSize]="pageSize()"
              [country]="state.selectedCountry()"
              [sectionOrder]="renderedTemplateSpec().sections.order"
              [singlePageNumber]="currentPage()"
              [clickableLinks]="true"
              [minWidthPx]="260"
              [ariaLabel]="i18n.t('resumeChecker.flow.previewAria')"
            />
          </section>

          <!-- Primary Download + Side Open in Resume Builder -->
          <div class="rc-ready-actions">
            <button
              type="button"
              hlmBtn
              size="lg"
              class="rc-cta-primary"
              [disabled]="downloading()"
              (click)="downloadFixedPdf()"
            >
              <ts-icon name="download-cloud" [size]="17" />
              <span>
                {{
                  downloading()
                    ? i18n.t('resumeChecker.report.downloadingPdf')
                    : i18n.t('resumeChecker.flow.downloadFixedPdf')
                }}
              </span>
            </button>

            <button
              type="button"
              hlmBtn
              variant="outline"
              size="lg"
              class="rc-cta-secondary"
              (click)="openInResumeBuilder()"
            >
              <ts-icon name="file-user" [size]="16" />
              <span>{{ i18n.t('resumeChecker.flow.openInBuilder') }}</span>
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

    .rc-ready-wrap {
      width: 100%;
      max-width: 640px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
    }

    .rc-confetti-canvas {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
      z-index: 40;
    }

    .rc-static-check {
      width: 40px;
      height: 40px;
      border-radius: 999px;
      background: rgba(16, 185, 129, 0.14);
      color: #059669;
      border: 1.5px solid rgba(16, 185, 129, 0.35);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .rc-ready-headline {
      margin: 0;
      font-size: clamp(24px, 3.8vw, 32px);
      line-height: 1.18;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rc-ready-subline {
      margin: 0;
      font-size: 13.5px;
      color: var(--text-2, #475569);
    }

    .rc-layout-applied {
      margin: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 600;
      background: rgba(16, 185, 129, 0.12);
      color: #16a34a;
      border: 1px solid rgba(16, 185, 129, 0.3);
    }

    :host-context([data-theme="dark"]) .rc-layout-applied {
      color: #34d399;
    }

    .rc-ready-toolbar {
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

    .rc-swatches {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .rc-swatch-btn {
      position: relative;
      width: 26px;
      height: 26px;
      border-radius: 999px;
      border: 2px solid #ffffff;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.25);
      cursor: pointer;
      padding: 0;
    }

    .rc-swatch-btn::after {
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

    .rc-swatch-btn.is-selected::after {
      opacity: 1;
      transform: scale(1);
    }

    .rc-page-pager {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      border-radius: 10px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.12));
      background: var(--ts-surface-inset, #f8fafc);
    }

    .rc-pager-arrow {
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

    .rc-pager-arrow:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .rc-pager-label {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text, #111827);
      min-width: 34px;
      font-variant-numeric: tabular-nums;
    }

    .rc-ready-preview-card {
      width: 100%;
      max-width: 460px;
      max-height: 340px;
      overflow-y: auto;
      padding: 10px;
      border-radius: 16px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.1));
      background: var(--shell-card, #ffffff);
      box-shadow: 0 14px 36px rgba(15, 23, 42, 0.1);
      box-sizing: border-box;
    }

    .rc-ready-actions {
      width: 100%;
      max-width: 540px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 10px;
      margin-top: 2px;
    }

    .rc-cta-primary,
    .rc-cta-secondary {
      height: 46px;
      padding: 0 22px;
      gap: 8px;
    }

    @media (prefers-reduced-motion: reduce) {
      .rc-swatch-btn::after,
      .rc-cta-primary,
      .rc-cta-secondary {
        transition: none !important;
      }
    }
  `],
})
export class CheckerReadyComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);

  @ViewChild('confettiCanvas') canvasRef?: ElementRef<HTMLCanvasElement>;

  readonly reducedMotion = signal(
    typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  readonly fixedData = this.state.fixedResumeData;
  readonly palette = computed(() => this.state.getActivePalette());
  readonly renderedTemplateSpec = computed(() => getTemplateSpec(this.state.selectedTemplateId()));
  readonly layoutAppliedText = computed(() =>
    this.i18n
      .t('resumeChecker.flow.layoutApplied')
      .replace('{{name}}', this.renderedTemplateSpec().name)
  );
  readonly accentSpec = computed(() => {
    const allowed = this.palette();
    const cur = this.state.selectedAccentId();
    return allowed.find((a) => a.id === cur) ?? allowed[0];
  });
  readonly pageSize = computed(() => getCountryRule(this.state.selectedCountry()).defaultPageSize);

  readonly rawPage = signal(1);
  readonly downloading = signal(false);

  private rafId: number | null = null;

  readonly totalPages = computed(() => {
    const data = this.fixedData();
    if (!data) return 1;
    const tpl = this.renderedTemplateSpec();
    const layout = buildResumeLayout(data, tpl, this.accentSpec(), this.pageSize(), {
      country: this.state.selectedCountry(),
      sectionOrder: tpl.sections.order,
    });
    return Math.max(1, layout.totalPages);
  });

  readonly currentPage = computed(() => Math.min(this.rawPage(), this.totalPages()));

  ngOnInit(): void {
    if (!this.state.report()) {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
      return;
    }
    if (!this.fixedData()) {
      this.state.applyAutoFixesAndPrepare();
    }
  }

  ngAfterViewInit(): void {
    if (this.reducedMotion()) return;
    const canvas = this.canvasRef?.nativeElement;
    if (!canvas || typeof requestAnimationFrame !== 'function') return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = (canvas.width = window.innerWidth || 1280);
    const h = (canvas.height = window.innerHeight || 800);

    const particles: ConfettiParticle[] = Array.from({ length: 92 }, (_, i) => ({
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

      if (elapsed < duration) {
        this.rafId = requestAnimationFrame(draw);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
    };

    this.rafId = requestAnimationFrame(draw);
  }

  ngOnDestroy(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
  }

  pickAccent(id: ResumeAccentId): void {
    this.state.selectAccent(id);
  }

  prevPage(): void {
    this.rawPage.set(Math.max(1, this.currentPage() - 1));
  }

  nextPage(): void {
    this.rawPage.set(Math.min(this.totalPages(), this.currentPage() + 1));
  }

  async downloadFixedPdf(): Promise<void> {
    const data = this.fixedData();
    if (!data || this.downloading()) return;
    this.downloading.set(true);
    try {
      const tpl = this.renderedTemplateSpec();
      const pdf = await generateResumePdf(
        data,
        tpl,
        this.accentSpec(),
        this.pageSize(),
        {
          country: this.state.selectedCountry(),
          sectionOrder: tpl.sections.order,
        }
      );
      const blob = new Blob([pdf.bytes as unknown as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stem = (data.personal.fullName || 'resume').trim().replace(/\s+/g, '_') || 'resume';
      a.href = url;
      a.download = `${stem}-ats-optimized.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      this.downloading.set(false);
    }
  }

  openInResumeBuilder(): void {
    const data = this.fixedData();
    if (!data) return;
    const payload: ResumeBuilderHandoffPayload = {
      data,
      templateId: this.state.selectedTemplateId(),
      accentId: this.state.selectedAccentId(),
      country: this.state.selectedCountry(),
      createdAt: new Date().toISOString(),
    };
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RESUME_BUILDER_HANDOFF_KEY, JSON.stringify(payload));
    }
    if (typeof window === 'undefined') return;
    const clean = this.router.url.split('?')[0].split('#')[0];
    if (clean.startsWith('/tools/resume-checker')) {
      window.location.assign('/tools/resume-builder/input');
      return;
    }
    if (clean.startsWith('/resume-checker')) {
      window.location.assign('/resume-builder/input');
      return;
    }
    const port = window.location.port ? `:${window.location.port}` : '';
    window.location.assign(`${window.location.protocol}//resume-builder.localhost${port}/input`);
  }
}
