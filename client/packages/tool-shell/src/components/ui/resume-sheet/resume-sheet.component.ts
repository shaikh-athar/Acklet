// packages/tool-shell/src/components/ui/resume-sheet/resume-sheet.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewChild,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  buildResumeLayout,
  type CountryCode,
  type ResumeAccentSpec,
  type ResumeData,
  type ResumePageSize,
  type ResumeSectionKey,
  type ResumeTemplateSpec,
} from '@acklet/shared/resume';

/**
 * Single shared paginated resume renderer driven strictly by ResumeTemplateSpec + buildResumeLayout().
 * Used identically across template thumbnails, Resume ATS Checker output, and Resume Builder preview.
 */
@Component({
  selector: 'ts-resume-sheet',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #stageRef
      class="ts-sheet-stage"
      [class.has-exact-scale]="exactScale() !== null"
      [style.gap.px]="pageGapPx()"
      [attr.aria-label]="ariaLabel()"
    >
      @for (page of visiblePages(); track page.pageNumber) {
        <div class="ts-sheet-unit">
          @if (showPageBanner()) {
            <div class="ts-sheet-banner">
              <span>{{ formatPageLabel(page.pageNumber, layout().totalPages) }}</span>
            </div>
          }

          <div
            class="ts-sheet-frame"
            [class.is-thumbnail]="thumbnailMode()"
            [style.width.px]="pageWidthPx(page.widthPt)"
            [style.height.px]="pageHeightPx(page.heightPt)"
          >
            <article
              class="ts-paper-sheet"
              [attr.data-template-id]="template().id"
              [attr.data-header-align]="template().header.alignment"
              [attr.data-heading-style]="template().sections.headingStyle"
              [style.width.pt]="page.widthPt"
              [style.height.pt]="page.heightPt"
              [style.transform]="'scale(' + scale() + ')'"
              [style.font-family]="template().typography.fontFamilyCss"
            >
              @for (el of page.elements; track $index) {
                @switch (el.kind) {
                  @case ('header-band') {
                    <div
                      class="ts-el-band"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.height.pt]="el.heightPt"
                      [style.background]="el.bgHex"
                    ></div>
                  }
                  @case ('grid-box') {
                    <div
                      class="ts-el-gridbox"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.height.pt]="el.heightPt"
                      [style.border-color]="el.borderHex"
                      [style.background]="el.fillHex || 'transparent'"
                    ></div>
                  }
                  @case ('header-name') {
                    <h2
                      class="ts-el-name"
                      [class.is-center]="el.align === 'center'"
                      [class.is-focus-highlighted]="isFocusHighlighted(el.focusTag)"
                      [attr.data-focus-tag]="el.focusTag ?? null"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.font-size.pt]="el.fontSizePt"
                      [style.color]="el.colorHex"
                    >
                      {{ el.text }}
                    </h2>
                  }
                  @case ('header-role') {
                    <p
                      class="ts-el-role"
                      [class.is-center]="el.align === 'center'"
                      [class.is-uppercase]="el.uppercase"
                      [class.is-focus-highlighted]="isFocusHighlighted(el.focusTag)"
                      [attr.data-focus-tag]="el.focusTag ?? null"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.font-size.pt]="el.fontSizePt"
                      [style.color]="el.colorHex"
                    >
                      {{ el.text }}
                    </p>
                  }
                  @case ('divider') {
                    <div
                      class="ts-el-line"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.height.pt]="el.thicknessPt"
                      [style.background]="el.colorHex"
                    ></div>
                  }
                  @case ('section-heading') {
                    <h3
                      class="ts-el-heading"
                      [class.is-accent-left]="el.headingStyle === 'accent-left'"
                      [class.is-uppercase-bar]="el.headingStyle === 'uppercase-bar'"
                      [class.is-subtle-caps]="el.headingStyle === 'subtle-caps'"
                      [class.is-boxed-header]="el.headingStyle === 'boxed-header'"
                      [class.is-focus-highlighted]="isFocusHighlighted(el.focusTag)"
                      [attr.data-focus-tag]="el.focusTag ?? null"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.color]="el.accentHex"
                      [style.--ts-sheet-accent]="el.accentHex"
                      [style.--ts-sheet-rule]="el.ruleHex"
                    >
                      {{ el.title }}
                    </h3>
                  }
                  @case ('text-line') {
                    <p
                      class="ts-el-text"
                      [class.is-bold]="el.bold"
                      [class.is-italic]="el.italic"
                      [class.is-focus-highlighted]="isFocusHighlighted(el.focusTag)"
                      [attr.data-focus-tag]="el.focusTag ?? null"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="page.widthPt - page.marginXPt * 2"
                      [style.font-size.pt]="el.fontSizePt"
                      [style.color]="el.colorHex"
                    >
                      {{ el.text }}
                    </p>
                  }
                  @case ('entry-header') {
                    <div
                      class="ts-el-entry-row"
                      [class.is-focus-highlighted]="isFocusHighlighted(el.focusTag)"
                      [attr.data-focus-tag]="el.focusTag ?? null"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.font-size.pt]="el.fontSizePt"
                    >
                      <span
                        class="ts-entry-title"
                        [class.is-bold]="el.roleBold"
                        [style.color]="el.darkHex"
                      >{{ el.title }}</span>
                      @if (el.dateText) {
                        <span class="ts-entry-date" [style.font-size.pt]="el.smallSizePt" [style.color]="el.mutedHex">
                          {{ el.dateText }}
                        </span>
                      }
                    </div>
                  }
                  @case ('token-line') {
                    <p
                      class="ts-el-tokens"
                      [class.is-center]="el.align === 'center'"
                      [class.is-italic]="el.italic"
                      [class.is-focus-highlighted]="isFocusHighlighted(el.focusTag)"
                      [attr.data-focus-tag]="el.focusTag ?? null"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.font-size.pt]="el.fontSizePt"
                    >
                      @for (tok of el.tokens; track $index) {
                        @if (tok.href && clickableLinks()) {
                          <a
                            class="ts-el-link"
                            [class.is-focus-highlighted]="isFocusHighlighted(tok.focusTag)"
                            [attr.data-focus-tag]="tok.focusTag ?? null"
                            [href]="tok.href"
                            [style.color]="tok.colorHex || accent().hex"
                            target="_blank"
                            rel="noopener noreferrer"
                          >{{ tok.text }}</a>
                        } @else {
                          <span
                            [class.is-focus-highlighted]="isFocusHighlighted(tok.focusTag)"
                            [attr.data-focus-tag]="tok.focusTag ?? null"
                            [style.color]="tok.colorHex || '#475569'"
                          >{{ tok.text }}</span>
                        }
                      }
                    </p>
                  }
                  @case ('bullet-line') {
                    <div
                      class="ts-el-bullet"
                      [class.is-focus-highlighted]="isFocusHighlighted(el.focusTag)"
                      [attr.data-focus-tag]="el.focusTag ?? null"
                      [style.top.pt]="el.topPt"
                      [style.font-size.pt]="el.fontSizePt"
                    >
                      @if (el.showBulletMark) {
                        <span
                          class="ts-bullet-dot"
                          [style.left.pt]="el.bulletXPt"
                          [style.color]="el.bulletColorHex"
                        >{{ el.bulletMarker }}</span>
                      }
                      <span
                        class="ts-bullet-text"
                        [style.left.pt]="el.textXPt"
                        [style.width.pt]="page.widthPt - el.textXPt - page.marginXPt"
                      >
                        @for (tok of el.tokens; track $index) {
                          @if (tok.href && clickableLinks()) {
                            <a
                              class="ts-el-link"
                              [href]="tok.href"
                              [style.color]="tok.colorHex || accent().hex"
                              target="_blank"
                              rel="noopener noreferrer"
                            >{{ tok.text }}</a>
                          } @else {
                            <span [style.color]="tok.colorHex || el.darkHex">{{ tok.text }}</span>
                          }
                        }
                      </span>
                    </div>
                  }
                }
              }

              @if (page.pageNumber === 1 && layout().photoBox; as photo) {
                <div
                  class="ts-photo-box"
                  [class.is-circle]="photo.shape === 'circle'"
                  [class.is-placeholder]="photo.isPlaceholder"
                  aria-hidden="true"
                  [style.top.pt]="photo.topPt"
                  [style.left.pt]="photo.leftPt"
                  [style.width.pt]="photo.widthPt"
                  [style.height.pt]="photo.heightPt"
                >
                  @if (photo.dataUrl) {
                    <img [src]="photo.dataUrl" alt="" />
                  } @else {
                    <svg viewBox="0 0 48 48" class="ts-photo-placeholder-svg">
                      <circle cx="24" cy="18" r="8.5" fill="currentColor" opacity="0.48" />
                      <path
                        d="M10 41c0-7.7 6.3-12 14-12s14 4.3 14 12"
                        fill="currentColor"
                        opacity="0.38"
                      />
                    </svg>
                  }
                </div>
              }

              @if (page.pageNumber === 1 && !hasAnyBodyContent() && emptyStateText()) {
                <p
                  class="ts-paper-empty"
                  [style.top.pt]="160"
                  [style.left.pt]="page.marginXPt"
                  [style.width.pt]="page.widthPt - page.marginXPt * 2"
                >
                  {{ emptyStateText() }}
                </p>
              }

              @if (showPageFooter()) {
                <footer
                  class="ts-paper-footer"
                  [style.top.pt]="page.footerTopPt"
                  [style.left.pt]="page.marginXPt"
                  [style.width.pt]="page.widthPt - page.marginXPt * 2"
                >
                  <span>{{ formatPageLabel(page.pageNumber, layout().totalPages) }}</span>
                </footer>
              }
            </article>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ts-sheet-stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      width: 100%;
    }

    .ts-sheet-stage.has-exact-scale {
      width: max-content;
      min-width: 100%;
      margin: 0 auto;
    }

    .ts-sheet-unit {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      max-width: 100%;
    }

    .ts-sheet-stage.has-exact-scale .ts-sheet-unit {
      max-width: none;
    }

    .ts-sheet-banner {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2, #475569);
      padding: 0 2px;
    }

    .ts-sheet-frame {
      overflow: visible;
      border-radius: 6px;
      border: 1px solid rgba(15, 23, 42, 0.14);
      box-shadow: 0 10px 28px rgba(15, 23, 42, 0.12);
      background: #ffffff;
    }

    .ts-sheet-frame.is-thumbnail {
      border-radius: 4px;
      box-shadow: 0 6px 16px rgba(15, 23, 42, 0.14);
    }

    .ts-paper-sheet {
      position: relative;
      transform-origin: top left;
      background: #ffffff;
      color: #18181b;
      text-align: left;
      border-radius: 6px;
    }

    .ts-paper-sheet * {
      box-sizing: border-box;
    }

    .ts-el-band,
    .ts-el-gridbox,
    .ts-el-name,
    .ts-el-role,
    .ts-el-line,
    .ts-el-heading,
    .ts-el-text,
    .ts-el-entry-row,
    .ts-el-tokens,
    .ts-el-bullet,
    .ts-paper-empty,
    .ts-paper-footer {
      position: absolute;
      margin: 0;
    }

    .ts-el-band {
      border-radius: 4pt;
    }

    .ts-el-gridbox {
      border: 0.75pt solid #334155;
      border-radius: 1pt;
    }

    .ts-el-name {
      font-weight: 700;
      letter-spacing: -0.015em;
      line-height: 1.05;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-align: left;
    }

    .ts-el-name.is-center,
    .ts-el-role.is-center,
    .ts-el-tokens.is-center {
      text-align: center;
    }

    .ts-el-role {
      font-weight: 500;
      line-height: 1.2;
      text-align: left;
    }

    .ts-el-role.is-uppercase {
      letter-spacing: 0.06em;
      font-size: 9.5pt !important;
      font-weight: 600;
    }

    .ts-el-heading {
      font-size: 10.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      line-height: 1.2;
      padding-bottom: 3pt;
      text-align: left;
      border-bottom: 0.8pt solid var(--ts-sheet-accent, #111827);
    }

    .ts-el-heading.is-accent-left {
      border-bottom: 0.5pt solid var(--ts-sheet-rule, #cbd5e1);
      border-left: 3pt solid var(--ts-sheet-accent, #111827);
      padding-left: 7pt;
    }

    .ts-el-heading.is-uppercase-bar {
      background: #f1f5f9;
      padding: 2pt 6pt;
      border-bottom: 0;
    }

    .ts-el-heading.is-subtle-caps {
      border-bottom: 0.6pt solid var(--ts-sheet-rule, #cbd5e1);
    }

    .ts-el-heading.is-boxed-header {
      background: #f8fafc;
      border: 0.75pt solid #475569;
      padding: 2.5pt 6pt;
    }

    .ts-el-text {
      line-height: 1.32;
      text-align: left;
      white-space: nowrap;
    }

    .ts-el-text.is-bold { font-weight: 700; }
    .ts-el-text.is-italic,
    .ts-el-tokens.is-italic { font-style: italic; }

    .ts-el-entry-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8pt;
      line-height: 1.25;
      text-align: left;
    }

    .ts-entry-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: left;
    }

    .ts-entry-title.is-bold {
      font-weight: 700;
    }

    .ts-entry-date {
      white-space: nowrap;
      flex-shrink: 0;
      text-align: right;
    }

    .ts-el-tokens {
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      text-align: left;
    }

    .ts-el-link {
      text-decoration: underline;
      text-underline-offset: 1.5pt;
    }

    .ts-el-bullet {
      left: 0;
      width: 100%;
      line-height: 1.3;
      text-align: left;
    }

    .ts-bullet-dot {
      position: absolute;
      top: 0;
      text-align: left;
    }

    .ts-bullet-text {
      position: absolute;
      top: 0;
      text-align: left;
      white-space: nowrap;
    }

    .ts-photo-box {
      position: absolute;
      border: 0.75pt solid #cbd5e1;
      border-radius: 3pt;
      overflow: hidden;
      background: #f1f5f9;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #64748b;
    }

    .ts-photo-box.is-circle {
      border-radius: 999px;
      border-color: #94a3b8;
    }

    .ts-photo-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .ts-photo-placeholder-svg {
      width: 72%;
      height: 72%;
      display: block;
    }

    .ts-paper-empty {
      font-size: 10pt;
      color: #64748b;
      text-align: center;
      line-height: 1.5;
    }

    .ts-paper-footer {
      border-top: 0.5pt solid #e2e8f0;
      padding-top: 4pt;
      text-align: right;
      font-size: 8pt;
      color: #64748b;
    }

    .is-focus-highlighted {
      outline: 2px solid var(--accent, #2563eb);
      outline-offset: 2px;
      border-radius: 3px;
      background-color: color-mix(in srgb, var(--accent, #2563eb) 8%, transparent);
      animation: ts-focus-fade 1.5s ease-out forwards;
    }

    @keyframes ts-focus-fade {
      0%, 40% {
        outline-color: var(--accent, #2563eb);
        background-color: color-mix(in srgb, var(--accent, #2563eb) 10%, transparent);
      }
      100% {
        outline-color: transparent;
        background-color: transparent;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .is-focus-highlighted {
        animation: none;
        outline: 2px solid var(--accent, #2563eb);
      }
    }
  `],
})
export class ResumeSheetComponent implements AfterViewInit {
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('stageRef') stageRef?: ElementRef<HTMLDivElement>;

  readonly data = input.required<ResumeData>();
  readonly template = input.required<ResumeTemplateSpec>();
  readonly accent = input.required<ResumeAccentSpec>();
  readonly pageSize = input<ResumePageSize | undefined>(undefined);
  readonly country = input<CountryCode>('US');
  readonly sectionOrder = input<ResumeSectionKey[] | null>(null);
  readonly showFullUrls = input<boolean>(false);
  readonly photoDataUrl = input<string>('');
  readonly showPhotoSlotPlaceholder = input<boolean>(false);
  readonly singlePageNumber = input<number | null>(null);
  readonly minWidthPx = input<number>(150);
  readonly thumbnailMode = input<boolean>(false);
  readonly clickableLinks = input<boolean>(false);
  readonly showPageBanner = input<boolean>(false);
  readonly showPageFooter = input<boolean>(false);
  readonly pageLabelPattern = input<string>('Page {page} of {total}');
  readonly emptyStateText = input<string>('');
  readonly ariaLabel = input<string>('Resume preview');
  readonly highlightTag = input<string | null>(null);
  readonly highlightNonce = input<number>(0);
  readonly exactScale = input<number | null>(null);
  readonly pageGapPx = input<number>(12);

  private readonly stageWidthPx = signal(420);

  readonly layout = computed(() =>
    buildResumeLayout(this.data(), this.template(), this.accent(), this.pageSize(), {
      country: this.country(),
      sectionOrder: this.sectionOrder() ?? undefined,
      showFullUrls: this.showFullUrls(),
      photoDataUrl: this.photoDataUrl(),
      showPhotoSlotPlaceholder: this.showPhotoSlotPlaceholder(),
      mode: 'preview',
    })
  );

  readonly hasAnyBodyContent = computed(() => {
    const d = this.data();
    return Boolean(
      d.personal.fullName.trim() ||
        d.summary.trim() ||
        d.experience.length > 0 ||
        d.education.length > 0 ||
        d.skills.length > 0 ||
        d.projects.length > 0 ||
        d.certifications.length > 0
    );
  });

  readonly visiblePages = computed(() => {
    const pages = this.layout().pages;
    const target = this.singlePageNumber();
    if (target === null) return pages;
    const clamped = Math.max(1, Math.min(pages.length, target));
    return pages.slice(clamped - 1, clamped);
  });

  readonly scale = computed(() => {
    const exact = this.exactScale();
    if (exact !== null && exact > 0) return exact;
    const natPx = this.layout().pageWidthPt * (96 / 72);
    const avail = Math.max(this.minWidthPx(), this.stageWidthPx());
    return Math.min(1, avail / natPx);
  });

  ngAfterViewInit(): void {
    const el = this.stageRef?.nativeElement;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const w = el.clientWidth;
      if (w > 0) this.stageWidthPx.set(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    this.destroyRef.onDestroy(() => ro.disconnect());
  }

  formatPageLabel(page: number, total: number): string {
    return this.pageLabelPattern()
      .replace('{page}', String(page))
      .replace('{total}', String(total));
  }

  pageWidthPx(widthPt: number): number {
    return Math.round(widthPt * (96 / 72) * this.scale());
  }

  pageHeightPx(heightPt: number): number {
    return Math.round(heightPt * (96 / 72) * this.scale());
  }

  isFocusHighlighted(tag?: string): boolean {
    const target = this.highlightTag();
    if (!target || !tag) return false;
    return tag === target || tag.startsWith(`${target}:`);
  }
}
