// apps/tool-photo-metadata/src/components/rotating-heading/metadata-rotating-heading.component.ts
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
  HostListener,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ToolI18nService } from '@acklet/tool-shell';
import {
  MetadataHeroLine,
  PHOTO_METADATA_HERO_LINES,
} from '../../config/hero-lines.config';

import { TranslocoPipe } from '@jsverse/transloco';
interface LineSegments {
  before: string;
  highlight?: string;
  after: string;
}

@Component({
  selector: 'app-metadata-rotating-heading',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1
      class="pm-rotating-heading"
      aria-live="polite"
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

    .pm-rotating-heading {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      text-align: center;
      font-family: var(--ts-font-heading, 'Scoutie Sans', sans-serif);
      font-size: clamp(28px, 4vw, 46px);
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.18;
      color: var(--text, #0F172A);
      min-height: 1.3em;
      overflow: hidden;
      cursor: default;
      user-select: none;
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

    .heading-accent {
      color: var(--tool-accent, var(--accent, #2563EB));
      display: inline;
    }

    .heading-layer.is-entering {
      animation: pmHeadingIn 650ms cubic-bezier(0.2, 0.6, 0.2, 1) forwards;
    }

    .heading-layer.is-exiting {
      animation: pmHeadingOut 650ms cubic-bezier(0.2, 0.6, 0.2, 1) forwards;
    }

    @keyframes pmHeadingIn {
      from {
        opacity: 0;
        transform: translateY(6px);
        filter: blur(5px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
    }

    @keyframes pmHeadingOut {
      from {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
      to {
        opacity: 0;
        transform: translateY(-6px);
        filter: blur(5px);
      }
    }

    @media (max-width: 639px) {
      .pm-rotating-heading {
        font-size: clamp(23px, 6.2vw, 32px);
        min-height: 2.2em;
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
  `],
})
export class MetadataRotatingHeadingComponent implements OnInit, OnDestroy {
  readonly lines = input<MetadataHeroLine[]>(PHOTO_METADATA_HERO_LINES);
  readonly interval = input<number>(4200);

  readonly linesList = computed<MetadataHeroLine[]>(() => {
    this.i18n?.locale();
    const l = this.lines();
    const rawList = l && l.length > 0 ? l : PHOTO_METADATA_HERO_LINES;
    if (!this.i18n) return rawList;
    return rawList.map((item) => ({
      ...item,
      text: this.i18n!.hasKey(item.text) ? this.i18n!.t(item.text) : item.text,
      highlight: item.highlight
        ? (this.i18n!.hasKey(item.highlight) ? this.i18n!.t(item.highlight) : item.highlight)
        : undefined,
    }));
  });

  readonly longestLineText = computed<string>(() => {
    const list = this.linesList();
    return list.reduce(
      (longest, curr) => (curr.text.length > longest.length ? curr.text : longest),
      list[0].text
    );
  });

  readonly currentIndex = signal<number>(0);
  readonly previousIndex = signal<number | null>(null);
  readonly isReducedMotion = signal<boolean>(false);
  readonly isPaused = signal<boolean>(false);

  private readonly platformId = inject(PLATFORM_ID);
  private readonly i18n = inject(ToolI18nService, { optional: true });
  private timerId: ReturnType<typeof setInterval> | null = null;
  private animTimerId: ReturnType<typeof setTimeout> | null = null;

  @HostListener('mouseenter')
  onMouseEnter(): void {
    this.isPaused.set(true);
  }

  @HostListener('mouseleave')
  onMouseLeave(): void {
    this.isPaused.set(false);
  }

  readonly currentLine = computed<MetadataHeroLine>(() => {
    const list = this.linesList();
    return list[this.currentIndex()] || list[0];
  });

  readonly currentSegments = computed<LineSegments>(() =>
    this.parseSegments(this.currentLine())
  );

  readonly prevSegments = computed<LineSegments>(() => {
    const prev = this.previousIndex();
    if (prev === null) return { before: '', after: '' };
    const list = this.linesList();
    return this.parseSegments(list[prev] || list[0]);
  });

  private parseSegments(line: MetadataHeroLine): LineSegments {
    if (!line.highlight || !line.text.includes(line.highlight)) {
      return { before: line.text, after: '' };
    }
    const idx = line.text.indexOf(line.highlight);
    return {
      before: line.text.slice(0, idx),
      highlight: line.highlight,
      after: line.text.slice(idx + line.highlight.length),
    };
  }

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId) && typeof window !== 'undefined') {
      let isReduced = false;
      try {
        if (typeof window.matchMedia === 'function') {
          isReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        }
      } catch {}
      this.isReducedMotion.set(isReduced);
      if (!isReduced) {
        this.startCycle();
      }
    }
  }

  ngOnDestroy(): void {
    if (this.timerId) clearInterval(this.timerId);
    if (this.animTimerId) clearTimeout(this.animTimerId);
  }

  private startCycle(): void {
    this.timerId = setInterval(() => {
      if (this.isPaused()) return;
      const list = this.linesList();
      if (list.length <= 1) return;

      const prev = this.currentIndex();
      const next = (prev + 1) % list.length;
      this.previousIndex.set(prev);
      this.currentIndex.set(next);

      if (this.animTimerId) clearTimeout(this.animTimerId);
      this.animTimerId = setTimeout(() => {
        this.previousIndex.set(null);
      }, 700);
    }, this.interval());
  }
}
