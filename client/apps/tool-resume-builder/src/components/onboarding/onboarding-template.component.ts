// apps/tool-resume-builder/src/components/onboarding/onboarding-template.component.ts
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
import { HlmButtonImports, ResumeSheetComponent, TsIconComponent } from '@acklet/tool-shell';
import {
  createTemplateThumbnailSampleData,
  getAccentSpec,
} from '@acklet/shared/resume';
import { ResumeOnboardingService } from '../../services/resume-onboarding.service';
import { ResumeStateService } from '../../services/resume-state.service';

@Component({
  selector: 'app-onboarding-template',
  standalone: true,
  imports: [CommonModule, ResumeSheetComponent, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-tpl-wrap">
      <h1 tabindex="-1" class="rb-tpl-headline">
        For {{ onboarding.countryRule().name }}, these templates get the most interviews!
      </h1>
      <p class="rb-tpl-subline">
        Use arrows or swipe to preview each layout on your resume before choosing.
      </p>

      <section
        class="rb-carousel-stage"
        data-no-swipe
        aria-roledescription="carousel"
        aria-label="Resume templates"
        (touchstart)="onTouchStart($event)"
        (touchend)="onTouchEnd($event)"
      >
        <button
          type="button"
          class="rb-carousel-arrow is-left"
          aria-label="Previous template"
          (click)="prev()"
        >
          <ts-icon name="chevron-left" [size]="20" />
        </button>

        <div class="rb-carousel-viewport">
          <div class="rb-carousel-track" [style.transform]="trackTransform()">
            @for (tpl of templates(); track tpl.id; let idx = $index) {
              @let offset = idx - activeIndex();
              <button
                type="button"
                class="rb-carousel-card"
                [class.is-center]="idx === activeIndex()"
                [class.is-neighbor]="Math.abs(offset) === 1"
                [class.is-distant]="Math.abs(offset) > 1"
                [attr.aria-pressed]="idx === activeIndex()"
                [attr.aria-label]="tpl.name + ' (' + tpl.atsBadge + ')'"
                (click)="setActive(idx)"
              >
                <div class="rb-card-preview" [style.background-image]="'url(' + tpl.cardArtUrl + ')'">
                  <div class="rb-card-sheet-wrap" aria-hidden="true">
                    <ts-resume-sheet
                      [data]="sampleThumbnailData"
                      [template]="tpl"
                      [accent]="cardAccent(tpl.id)"
                      [country]="onboarding.country()"
                      [sectionOrder]="tpl.sections.order"
                      [singlePageNumber]="1"
                      [thumbnailMode]="true"
                      [minWidthPx]="168"
                      [ariaLabel]="tpl.name"
                    />
                  </div>
                </div>

                <div class="rb-card-meta">
                  <strong class="rb-card-name">{{ tpl.name }}</strong>
                  <span
                    class="rb-ats-badge"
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
          class="rb-carousel-arrow is-right"
          aria-label="Next template"
          (click)="next()"
        >
          <ts-icon name="chevron-right" [size]="20" />
        </button>
      </section>

      <div class="rb-carousel-dots" aria-hidden="true">
        @for (tpl of templates(); track tpl.id; let idx = $index) {
          <span class="rb-dot" [class.is-active]="idx === activeIndex()"></span>
        }
      </div>

      <div class="rb-primary-action-wrap">
        <button type="button" hlmBtn size="lg" class="rb-cta-primary" (click)="useSelected()">
          Use template
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rb-tpl-wrap {
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 10px;
    }

    .rb-tpl-headline {
      margin: 0;
      max-width: 560px;
      font-size: clamp(24px, 3.8vw, 32px);
      line-height: 1.18;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--text, #111827);
      outline: none;
    }

    .rb-tpl-subline {
      margin: 0;
      font-size: 13.5px;
      color: var(--text-2, #475569);
    }

    .rb-carousel-stage {
      position: relative;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px 0;
      user-select: none;
    }

    .rb-carousel-viewport {
      width: 100%;
      max-width: 720px;
      overflow: hidden;
      padding: 8px 0;
    }

    .rb-carousel-track {
      --card-w: 204px;
      --card-gap: 16px;
      display: flex;
      align-items: center;
      gap: var(--card-gap);
      margin-left: calc(50% - var(--card-w) / 2);
      transition: transform 350ms ease-in-out;
      will-change: transform;
    }

    .rb-carousel-card {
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

    .rb-carousel-card.is-center {
      transform: scale(1);
      opacity: 1;
      border-color: var(--accent, #2563eb);
      box-shadow: 0 16px 36px rgba(37, 99, 235, 0.18);
      z-index: 2;
    }

    .rb-carousel-card.is-distant {
      opacity: 0;
      pointer-events: none;
    }

    .rb-card-preview {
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

    :host-context([data-theme="dark"]) .rb-card-preview::before {
      content: '';
      position: absolute;
      inset: 0;
      background: rgba(15, 23, 42, 0.72);
      pointer-events: none;
    }

    .rb-card-sheet-wrap {
      position: relative;
      z-index: 1;
      width: 100%;
      max-width: 176px;
      pointer-events: none;
    }

    .rb-card-meta {
      padding: 11px 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: var(--shell-card, #ffffff);
    }

    .rb-card-name {
      font-size: 14px;
      font-weight: 700;
      color: var(--text, #111827);
    }

    .rb-ats-badge {
      align-self: flex-start;
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      line-height: 1.2;
    }

    .rb-ats-badge.is-safe {
      background: rgba(16, 185, 129, 0.14);
      color: #065f46;
      border: 1px solid rgba(16, 185, 129, 0.35);
    }

    .rb-ats-badge.is-creative {
      background: rgba(245, 158, 11, 0.16);
      color: #92400e;
      border: 1px solid rgba(245, 158, 11, 0.38);
    }

    :host-context([data-theme="dark"]) .rb-ats-badge.is-safe {
      color: #6ee7b7;
    }

    :host-context([data-theme="dark"]) .rb-ats-badge.is-creative {
      color: #fcd34d;
    }

    .rb-carousel-arrow {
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

    .rb-carousel-arrow:hover {
      transform: translateY(-50%) scale(1.06);
    }

    .rb-carousel-arrow.is-left { left: 4px; }
    .rb-carousel-arrow.is-right { right: 4px; }

    .rb-carousel-dots {
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }

    .rb-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: rgba(100, 116, 139, 0.3);
      transition: transform 180ms ease, background-color 180ms ease;
    }

    .rb-dot.is-active {
      background: var(--accent, #2563eb);
      transform: scale(1.35);
    }

    .rb-primary-action-wrap {
      width: 100%;
      display: flex;
      justify-content: center;
    }

    .rb-cta-primary {
      width: 100%;
      max-width: 340px;
      height: 48px;
    }

    @media (max-width: 560px) {
      .rb-carousel-track {
        --card-w: 184px;
        --card-gap: 12px;
      }

      .rb-card-preview {
        height: 200px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-carousel-track {
        transition: none !important;
      }

      .rb-carousel-card {
        transition: opacity 220ms ease !important;
      }

      .rb-carousel-arrow,
      .rb-cta-primary,
      .rb-dot {
        transition: none !important;
      }
    }
  `],
})
export class OnboardingTemplateComponent implements OnInit {
  readonly Math = Math;
  readonly onboarding = inject(ResumeOnboardingService);
  readonly state = inject(ResumeStateService);
  private readonly router = inject(Router);

  readonly templates = this.onboarding.availableTemplates;
  readonly activeIndex = signal(0);
  readonly sampleThumbnailData = createTemplateThumbnailSampleData();

  cardAccent(templateId: string) {
    if (templateId === this.state.templateId()) {
      return getAccentSpec(this.state.accentId());
    }
    const spec = this.templates().find((t) => t.id === templateId);
    return getAccentSpec(spec?.paletteIds[0] ?? 'charcoal');
  }

  private touchStartX: number | null = null;

  readonly trackTransform = computed(() => {
    const idx = this.activeIndex();
    return `translateX(calc(${idx} * -1 * (var(--card-w) + var(--card-gap))))`;
  });

  ngOnInit(): void {
    const list = this.templates();
    const curId = this.state.templateId();
    const foundIdx = list.findIndex((t) => t.id === curId);
    // Start centered on index 1 (Modern Minimal) when at initial default so left+right 85% neighbor cards are immediately visible
    const initialIdx = foundIdx > 0 ? foundIdx : Math.min(1, Math.max(0, list.length - 1));
    this.activeIndex.set(initialIdx);
    if (list[initialIdx]) {
      this.onboarding.selectTemplate(list[initialIdx].id);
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
    this.onboarding.selectTemplate(list[bounded].id);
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
      this.onboarding.selectTemplate(chosen.id);
    }
    void this.router.navigateByUrl(this.onboarding.startUrl('celebrate'));
  }
}
