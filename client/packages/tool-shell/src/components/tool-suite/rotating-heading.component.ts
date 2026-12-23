// packages/tool-shell/src/components/tool-suite/rotating-heading.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  signal,
  computed,
  OnInit,
  OnDestroy,
  PLATFORM_ID,
  inject,
  HostListener
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
export interface HeroLine {
  text: string;
  highlight?: string;
  tone?: 'accent' | 'plain';
}

export interface LineSegments {
  before: string;
  highlight?: string;
  after: string;
}

const DEFAULT_HERO_LINES: HeroLine[] = [
  { text: 'Transform files effortlessly.', highlight: 'effortlessly.' }
];

@Component({
  selector: 'ts-rotating-heading, app-rotating-heading',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1
      [id]="headingId()"
      class="rotating-heading-root"
      tabindex="0"
      aria-live="off"
      [attr.aria-label]="currentLine().text"
    >
      <span class="heading-sizer" aria-hidden="true">
        {{ longestLineText() }}
      </span>

      @if (previousIndex() !== null && !isReducedMotion()) {
        <span class="heading-layer is-exiting" aria-hidden="true">
          <span class="heading-text-content">{{ prevSegments().before }}<span class="heading-accent">{{ prevSegments().highlight }}</span>{{ prevSegments().after }}</span>
        </span>
      }

      <span
        class="heading-layer"
        [class.is-entering]="previousIndex() !== null && !isReducedMotion()"
      >
        <span class="heading-text-content">{{ currentSegments().before }}<span class="heading-accent">{{ currentSegments().highlight }}</span>{{ currentSegments().after }}</span>
      </span>
    </h1>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rotating-heading-root {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      max-width: 900px;
      margin: 0 auto;
      text-align: center;
      font-size: var(--tool-type-display-size, 48px);
      font-weight: var(--tool-type-display-weight, 700);
      letter-spacing: var(--tool-type-display-tracking, -0.02em);
      line-height: var(--tool-type-display-lh, 56px);
      color: var(--text, #0F172A);
      min-height: 1.3em;
      overflow: hidden;
      cursor: default;
      outline: none !important;
      border: none !important;
      box-shadow: none !important;
      -webkit-tap-highlight-color: transparent;
    }

    .rotating-heading-root:focus,
    .rotating-heading-root:focus-visible,
    .rotating-heading-root:active {
      outline: none !important;
      border: none !important;
      box-shadow: none !important;
    }

    :host-context([data-theme="dark"]) .rotating-heading-root,
    [data-theme="dark"] .rotating-heading-root,
    :host-context(.dark) .rotating-heading-root,
    .dark .rotating-heading-root {
      color: #F8FAFC;
    }

    .heading-sizer {
      visibility: hidden;
      pointer-events: none;
      user-select: none;
      line-height: inherit;
      font-size: inherit;
      font-weight: inherit;
      letter-spacing: inherit;
      padding: 0 4px;
    }

    .heading-layer {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      text-align: center;
      line-height: inherit;
      font-size: inherit;
      font-weight: inherit;
      letter-spacing: inherit;
      padding: 0 4px;
      will-change: transform, opacity, filter;
    }

    .heading-text-content {
      white-space: pre-wrap;
      display: inline;
    }

    .heading-layer.is-entering {
      animation: headingSoftSlideIn 700ms cubic-bezier(0.2, 0.6, 0.2, 1) forwards;
    }

    .heading-layer.is-exiting {
      animation: headingSoftSlideOut 700ms cubic-bezier(0.2, 0.6, 0.2, 1) forwards;
    }

    .heading-accent {
      color: var(--tool-accent, var(--accent, #2563EB));
      padding: 0 4px;
      display: inline;
    }

    :host-context([data-theme="dark"]) .heading-accent,
    [data-theme="dark"] .heading-accent,
    :host-context(.dark) .heading-accent,
    .dark .heading-accent {
      color: var(--tool-accent, var(--accent, #3B82F6));
    }

    @keyframes headingSoftSlideIn {
      from {
        opacity: 0;
        transform: translateY(12px);
        filter: blur(6px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
    }

    @keyframes headingSoftSlideOut {
      from {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
      to {
        opacity: 0;
        transform: translateY(-12px);
        filter: blur(6px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .heading-layer {
        animation: none !important;
        transform: none !important;
        filter: none !important;
        opacity: 1 !important;
      }
    }

    @media (max-width: 640px) {
      .rotating-heading-root {
        font-size: clamp(22px, 6vw, 28px);
        line-height: 1.25;
        letter-spacing: -0.02em;
        min-height: 2.4em;
        max-width: 340px;
        word-break: break-word;
      }
    }
  `]
})
export class RotatingHeadingComponent implements OnInit, OnDestroy {
  readonly headingId = input<string>('tool-hero-heading');
  readonly lines = input<HeroLine[]>(DEFAULT_HERO_LINES);
  readonly interval = input<number>(5000);
  readonly paused = input<boolean>(false);

  readonly linesList = computed<HeroLine[]>(() => {
    this.i18n?.locale();
    const l = this.lines();
    const source = l && l.length > 0 ? l : DEFAULT_HERO_LINES;
    if (!this.i18n) return source;
    return source.map((item) => ({
      ...item,
      text: this.i18n!.hasKey(item.text) ? this.i18n!.t(item.text) : item.text,
      highlight: item.highlight
        ? (this.i18n!.hasKey(item.highlight) ? this.i18n!.t(item.highlight) : item.highlight)
        : undefined,
    }));
  });

  readonly longestLineText = computed<string>(() => {
    const list = this.linesList();
    return list.reduce((longest, curr) => (curr.text.length > longest.length ? curr.text : longest), list[0].text);
  });

  readonly currentIndex = signal<number>(0);
  readonly previousIndex = signal<number | null>(null);
  readonly isReducedMotion = signal<boolean>(false);
  readonly isInteractionPaused = signal<boolean>(false);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private timerId: ReturnType<typeof setInterval> | null = null;
  private animTimerId: ReturnType<typeof setTimeout> | null = null;

  @HostListener('mouseenter')
  onMouseEnter(): void {
    this.isInteractionPaused.set(true);
  }

  @HostListener('mouseleave')
  onMouseLeave(): void {
    this.isInteractionPaused.set(false);
  }

  @HostListener('focusin')
  onFocusIn(): void {
    this.isInteractionPaused.set(true);
  }

  @HostListener('focusout')
  onFocusOut(): void {
    this.isInteractionPaused.set(false);
  }

  readonly currentLine = computed<HeroLine>(() => {
    const list = this.linesList();
    return list[this.currentIndex()] || list[0];
  });

  readonly prevLine = computed<HeroLine>(() => {
    const idx = this.previousIndex();
    const list = this.linesList();
    return idx !== null ? (list[idx] || list[0]) : list[0];
  });

  readonly currentSegments = computed<LineSegments>(() => this.splitLine(this.currentLine()));
  readonly prevSegments = computed<LineSegments>(() => this.splitLine(this.prevLine()));

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) return;

    this.isReducedMotion.set(
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
    );

    if (this.linesList().length > 1) {
      this.timerId = setInterval(() => {
        if (!this.paused() && !this.isInteractionPaused()) {
          this.advanceLine();
        }
      }, this.interval());
    }
  }

  ngOnDestroy(): void {
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.animTimerId) {
      clearTimeout(this.animTimerId);
      this.animTimerId = null;
    }
  }

  private advanceLine(): void {
    const list = this.linesList();
    if (list.length <= 1) return;

    const current = this.currentIndex();
    const next = (current + 1) % list.length;
    this.previousIndex.set(current);
    this.currentIndex.set(next);

    if (this.animTimerId) clearTimeout(this.animTimerId);
    this.animTimerId = setTimeout(() => {
      this.previousIndex.set(null);
      this.animTimerId = null;
    }, this.isReducedMotion() ? 60 : 720);
  }

  private splitLine(line: HeroLine): LineSegments {
    const highlight = line.highlight;
    if (!highlight) {
      return { before: line.text, highlight: '', after: '' };
    }
    const idx = line.text.indexOf(highlight);
    if (idx === -1) {
      return { before: line.text, highlight: '', after: '' };
    }
    return {
      before: line.text.slice(0, idx),
      highlight,
      after: line.text.slice(idx + highlight.length)
    };
  }
}
