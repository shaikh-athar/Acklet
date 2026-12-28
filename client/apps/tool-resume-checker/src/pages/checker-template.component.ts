// apps/tool-resume-checker/src/pages/checker-template.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnInit,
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
  createTemplateThumbnailSampleData,
  getAccentSpec,
  getCountryRule,
} from '@acklet/shared/resume';
import { CheckerStageShellComponent } from '../components/checker-stage-shell.component';
import { ResumeCheckerStateService } from '../services/resume-checker-state.service';

@Component({
  selector: 'app-checker-template',
  standalone: true,
  imports: [CommonModule, CheckerStageShellComponent, ResumeSheetComponent, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.report()) {
      <app-checker-stage-shell [stepNumber]="3" backScreen="position">
        <div class="rc-tpl-wrap">
          <h1 tabindex="-1" class="rc-tpl-headline">
            {{ headlineText() }}
          </h1>
          <p class="rc-tpl-subline">
            {{ i18n.t('resumeChecker.flow.templateSubline') }}
          </p>

          <section
            class="rc-carousel-stage"
            data-no-swipe
            aria-roledescription="carousel"
            [attr.aria-label]="i18n.t('resumeChecker.flow.templateAria')"
            (touchstart)="onTouchStart($event)"
            (touchend)="onTouchEnd($event)"
          >
            <button
              type="button"
              class="rc-carousel-arrow is-left"
              [attr.aria-label]="i18n.t('resumeChecker.flow.prevTemplateAria')"
              (click)="prev()"
            >
              <ts-icon name="chevron-left" [size]="20" />
            </button>

            <div class="rc-carousel-viewport">
              <div class="rc-carousel-track" [style.transform]="trackTransform()">
                @for (tpl of templates(); track tpl.id; let idx = $index) {
                  @let offset = idx - activeIndex();
                  <button
                    type="button"
                    class="rc-carousel-card"
                    [class.is-center]="idx === activeIndex()"
                    [class.is-neighbor]="Math.abs(offset) === 1"
                    [class.is-distant]="Math.abs(offset) > 1"
                    [attr.aria-pressed]="idx === activeIndex()"
                    [attr.aria-label]="tpl.name + ' (' + tpl.atsBadge + ')'"
                    (click)="setActive(idx)"
                  >
                    <div class="rc-card-preview" [style.background-image]="'url(' + tpl.cardArtUrl + ')'">
                      <div class="rc-card-sheet-wrap" aria-hidden="true">
                        <ts-resume-sheet
                          [data]="sampleThumbnailData"
                          [template]="tpl"
                          [accent]="activeAccent(tpl.id)"
                          [country]="state.selectedCountry()"
                          [sectionOrder]="tpl.sections.order"
                          [singlePageNumber]="1"
                          [thumbnailMode]="true"
                          [minWidthPx]="168"
                          [ariaLabel]="tpl.name"
                        />
                      </div>
                    </div>

                    <div class="rc-card-meta">
                      <strong class="rc-card-name">{{ tpl.name }}</strong>
                      <span
                        class="rc-ats-badge"
                        [class.is-safe]="tpl.atsSafe"
                        [class.is-creative]="!tpl.atsSafe"
                      >
                        {{ tpl.atsBadge }}
                      </span>
                    </div>
                  </button>
                }
              </div>
            </div>

            <button
              type="button"
              class="rc-carousel-arrow is-right"
              [attr.aria-label]="i18n.t('resumeChecker.flow.nextTemplateAria')"
              (click)="next()"
            >
              <ts-icon name="chevron-right" [size]="20" />
            </button>
          </section>

          <div class="rc-carousel-dots" aria-hidden="true">
            @for (tpl of templates(); track tpl.id; let idx = $index) {
              <span class="rc-dot" [class.is-active]="idx === activeIndex()"></span>
            }
          </div>

          <div class="rc-primary-action-wrap">
            <button type="button" hlmBtn size="lg" class="rc-cta-primary" (click)="useSelected()">
              {{ i18n.t('resumeChecker.flow.useTemplate') }}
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

    .rc-tpl-wrap {
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
    }

    .rc-tpl-headline {
      margin: 0;
      max-width: 560px;
      font-size: clamp(24px, 3.8vw, 32px);
      line-height: 1.18;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rc-tpl-subline {
      margin: 0;
      font-size: 13.5px;
      color: var(--text-2, #475569);
    }

    .rc-carousel-stage {
      position: relative;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px 0;
      user-select: none;
    }

    .rc-carousel-viewport {
      width: 100%;
      max-width: 720px;
      overflow: hidden;
      padding: 8px 0;
    }

    .rc-carousel-track {
      --card-w: 204px;
      --card-gap: 16px;
      display: flex;
      align-items: center;
      gap: var(--card-gap);
      margin-left: calc(50% - var(--card-w) / 2);
      transition: transform 350ms ease-in-out;
      will-change: transform;
    }

    .rc-carousel-card {
      flex: 0 0 var(--card-w);
      width: var(--card-w);
      padding: 0;
      border-radius: 16px;
      border: 2.5px solid var(--border, rgba(15, 23, 42, 0.1));
      background: var(--shell-card, #ffffff);
      box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08);
      overflow: hidden;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      text-align: left;
      transform: scale(0.85);
      opacity: 0.4;
      transition: transform 350ms ease-in-out, opacity 350ms ease-in-out, border-color 200ms ease;
    }

    .rc-carousel-card.is-center {
      transform: scale(1);
      opacity: 1;
      border-color: var(--accent, #2563eb);
      box-shadow: 0 16px 36px rgba(37, 99, 235, 0.18);
      z-index: 2;
    }

    .rc-carousel-card.is-distant {
      opacity: 0;
      pointer-events: none;
    }

    .rc-card-preview {
      position: relative;
      width: 100%;
      height: 220px;
      padding: 12px 12px 0;
      background-color: var(--ts-surface-inset, #f1f5f9);
      background-size: cover;
      background-position: center;
      overflow: hidden;
      box-sizing: border-box;
      display: flex;
      justify-content: center;
      align-items: flex-start;
    }

    :host-context([data-theme="dark"]) .rc-card-preview::before {
      content: '';
      position: absolute;
      inset: 0;
      background: rgba(15, 23, 42, 0.72);
      pointer-events: none;
    }

    .rc-card-sheet-wrap {
      position: relative;
      z-index: 1;
      width: 100%;
      max-width: 176px;
      pointer-events: none;
    }

    .rc-card-meta {
      padding: 11px 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: var(--shell-card, #ffffff);
    }

    .rc-card-name {
      font-size: 14px;
      font-weight: 700;
      color: var(--text, #111827);
    }

    .rc-ats-badge {
      align-self: flex-start;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.2;
    }

    .rc-ats-badge.is-safe {
      background: rgba(16, 185, 129, 0.14);
      color: #065f46;
      border: 1px solid rgba(16, 185, 129, 0.35);
    }

    .rc-ats-badge.is-creative {
      background: rgba(245, 158, 11, 0.16);
      color: #92400e;
      border: 1px solid rgba(245, 158, 11, 0.38);
    }

    :host-context([data-theme="dark"]) .rc-ats-badge.is-safe {
      color: #6ee7b7;
    }

    :host-context([data-theme="dark"]) .rc-ats-badge.is-creative {
      color: #fcd34d;
    }

    .rc-carousel-arrow {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 38px;
      height: 38px;
      border-radius: 999px;
      border: 1px solid var(--border-strong, rgba(15, 23, 42, 0.14));
      background: var(--shell-card, #ffffff);
      color: var(--text, #111827);
      box-shadow: 0 6px 16px rgba(15, 23, 42, 0.12);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 4;
      transition: transform 160ms ease;
    }

    .rc-carousel-arrow:hover {
      transform: translateY(-50%) scale(1.06);
    }

    .rc-carousel-arrow.is-left { left: 4px; }
    .rc-carousel-arrow.is-right { right: 4px; }

    .rc-carousel-dots {
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }

    .rc-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: rgba(100, 116, 139, 0.3);
      transition: transform 180ms ease, background-color 180ms ease;
    }

    .rc-dot.is-active {
      background: var(--accent, #2563eb);
      transform: scale(1.35);
    }

    .rc-primary-action-wrap {
      width: 100%;
      display: flex;
      justify-content: center;
    }

    .rc-cta-primary {
      width: 100%;
      max-width: 340px;
      height: 48px;
    }

    @media (max-width: 560px) {
      .rc-carousel-track {
        --card-w: 184px;
        --card-gap: 12px;
      }

      .rc-card-preview {
        height: 200px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .rc-carousel-track {
        transition: none !important;
      }

      .rc-carousel-card {
        transition: opacity 220ms ease !important;
      }

      .rc-carousel-arrow,
      .rc-cta-primary,
      .rc-dot {
        transition: none !important;
      }
    }
  `],
})
export class CheckerTemplateComponent implements OnInit {
  readonly Math = Math;
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);

  readonly templates = computed(() => this.state.getCountryTemplates());
  readonly activeIndex = signal(0);
  readonly sampleThumbnailData = createTemplateThumbnailSampleData();

  activeAccent(templateId: string) {
    const chosen = this.state.selectedAccentId();
    if (templateId === this.state.selectedTemplateId()) {
      return getAccentSpec(chosen);
    }
    const spec = this.templates().find((t) => t.id === templateId);
    return getAccentSpec(spec?.paletteIds[0] ?? 'charcoal');
  }

  readonly headlineText = computed(() => {
    const countryName = getCountryRule(this.state.selectedCountry()).name;
    return this.i18n
      .t('resumeChecker.flow.templateHeadline')
      .replace('{{country}}', countryName);
  });

  private touchStartX: number | null = null;

  readonly trackTransform = computed(() => {
    const idx = this.activeIndex();
    return `translateX(calc(${idx} * -1 * (var(--card-w) + var(--card-gap))))`;
  });

  ngOnInit(): void {
    if (!this.state.report()) {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
      return;
    }
    const list = this.templates();
    const curId = this.state.selectedTemplateId();
    const foundIdx = list.findIndex((t) => t.id === curId);
    const initialIdx = foundIdx > 0 ? foundIdx : Math.min(1, Math.max(0, list.length - 1));
    this.activeIndex.set(initialIdx);
    if (list[initialIdx]) {
      this.state.selectTemplate(list[initialIdx].id);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.prev();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.next();
    }
  }

  setActive(index: number): void {
    const list = this.templates();
    if (list.length === 0) return;
    const bounded = Math.max(0, Math.min(list.length - 1, index));
    this.activeIndex.set(bounded);
    this.state.selectTemplate(list[bounded].id);
  }

  prev(): void {
    const len = this.templates().length;
    if (len === 0) return;
    this.setActive((this.activeIndex() - 1 + len) % len);
  }

  next(): void {
    const len = this.templates().length;
    if (len === 0) return;
    this.setActive((this.activeIndex() + 1) % len);
  }

  onTouchStart(event: TouchEvent): void {
    this.touchStartX = event.changedTouches[0]?.clientX ?? null;
  }

  onTouchEnd(event: TouchEvent): void {
    if (this.touchStartX === null) return;
    const endX = event.changedTouches[0]?.clientX ?? this.touchStartX;
    const delta = endX - this.touchStartX;
    this.touchStartX = null;
    if (Math.abs(delta) > 36) {
      if (delta < 0) this.next();
      else this.prev();
    }
  }

  useSelected(): void {
    const chosen = this.templates()[this.activeIndex()];
    if (chosen) {
      this.state.selectTemplate(chosen.id);
    }
    // Automatically apply deterministic ATS fixes silently in the background before revealing result
    this.state.applyAutoFixesAndPrepare();
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'ready'));
  }
}
