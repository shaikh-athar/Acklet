// apps/tool-resume-builder/src/components/resume-preview.component.ts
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
import type {
  CountryCode,
  ResumeAccentSpec,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateSpec,
} from '../models/resume.models';
import { buildResumeLayout } from '../utils/resume-layout.util';

@Component({
  selector: 'app-resume-preview',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #stageRef class="rb-preview-stage" aria-label="Paginated resume preview">
      @for (page of layout().pages; track page.pageNumber) {
        <div class="rb-page-unit">
          <div class="rb-page-banner rb-no-print">
            <span>Page {{ page.pageNumber }} of {{ layout().totalPages }}</span>
          </div>

          <div
            class="rb-page-frame"
            [style.width.px]="pageWidthPx(page.widthPt)"
            [style.height.px]="pageHeightPx(page.heightPt)"
          >
            <article
              class="rb-paper-sheet"
              [style.width.pt]="page.widthPt"
              [style.height.pt]="page.heightPt"
              [style.transform]="'scale(' + scale() + ')'"
              [style.font-family]="template().fontFamilyCss"
              [attr.aria-label]="'Resume page ' + page.pageNumber + ' of ' + layout().totalPages"
            >
              @for (el of page.elements; track $index) {
                @switch (el.kind) {
                  @case ('header-name') {
                    <h2
                      class="rb-el-name"
                      [class.is-center]="el.align === 'center'"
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
                      class="rb-el-role"
                      [class.is-center]="el.align === 'center'"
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
                      class="rb-el-line"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.height.pt]="el.thicknessPt"
                      [style.background]="el.colorHex"
                    ></div>
                  }
                  @case ('section-heading') {
                    <h3
                      class="rb-el-heading"
                      [class.is-accent-left]="el.headingStyle === 'accent-left'"
                      [class.is-uppercase-bar]="el.headingStyle === 'uppercase-bar'"
                      [class.is-subtle-caps]="el.headingStyle === 'subtle-caps'"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.color]="el.accentHex"
                      [style.--rb-accent]="el.accentHex"
                      [style.--rb-rule]="el.ruleHex"
                    >
                      {{ el.title }}
                    </h3>
                  }
                  @case ('text-line') {
                    <p
                      class="rb-el-text"
                      [class.is-bold]="el.bold"
                      [class.is-italic]="el.italic"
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
                      class="rb-el-entry-row"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.font-size.pt]="el.fontSizePt"
                    >
                      <strong [style.color]="el.darkHex">{{ el.title }}</strong>
                      @if (el.dateText) {
                        <span [style.font-size.pt]="el.smallSizePt" [style.color]="el.mutedHex">
                          {{ el.dateText }}
                        </span>
                      }
                    </div>
                  }
                  @case ('token-line') {
                    <p
                      class="rb-el-tokens"
                      [class.is-center]="el.align === 'center'"
                      [class.is-italic]="el.italic"
                      [style.top.pt]="el.topPt"
                      [style.left.pt]="el.leftPt"
                      [style.width.pt]="el.widthPt"
                      [style.font-size.pt]="el.fontSizePt"
                    >
                      @for (tok of el.tokens; track $index) {
                        @if (tok.href) {
                          <a
                            class="rb-el-link"
                            [href]="tok.href"
                            [style.color]="tok.colorHex || accent().hex"
                            target="_blank"
                            rel="noopener noreferrer"
                          >{{ tok.text }}</a>
                        } @else {
                          <span [style.color]="tok.colorHex || '#475569'">{{ tok.text }}</span>
                        }
                      }
                    </p>
                  }
                  @case ('bullet-line') {
                    <div
                      class="rb-el-bullet"
                      [style.top.pt]="el.topPt"
                      [style.font-size.pt]="el.fontSizePt"
                    >
                      @if (el.showBulletMark) {
                        <span
                          class="rb-bullet-dot"
                          [style.left.pt]="el.bulletXPt"
                          [style.color]="el.bulletColorHex"
                        >•</span>
                      }
                      <span
                        class="rb-bullet-text"
                        [style.left.pt]="el.textXPt"
                        [style.width.pt]="page.widthPt - el.textXPt - page.marginXPt"
                      >
                        @for (tok of el.tokens; track $index) {
                          @if (tok.href) {
                            <a
                              class="rb-el-link"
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
                  class="rb-photo-box"
                  aria-label="Applicant headshot"
                  [style.top.pt]="photo.topPt"
                  [style.left.pt]="photo.leftPt"
                  [style.width.pt]="photo.widthPt"
                  [style.height.pt]="photo.heightPt"
                >
                  <img [src]="photo.dataUrl" alt="Applicant headshot" />
                </div>
              }

              @if (page.pageNumber === 1 && !hasAnyBodyContent()) {
                <p
                  class="rb-paper-empty"
                  [style.top.pt]="160"
                  [style.left.pt]="page.marginXPt"
                  [style.width.pt]="page.widthPt - page.marginXPt * 2"
                >
                  Add your summary, experience, education, or skills to see your formatted resume pages here.
                </p>
              }

              <footer
                class="rb-paper-footer"
                [style.top.pt]="page.footerTopPt"
                [style.left.pt]="page.marginXPt"
                [style.width.pt]="page.widthPt - page.marginXPt * 2"
              >
                <span>Page {{ page.pageNumber }} of {{ layout().totalPages }}</span>
              </footer>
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

    .rb-preview-stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      width: 100%;
    }

    .rb-page-unit {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      max-width: 100%;
    }

    .rb-page-banner {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
      padding: 0 2px;
    }

    .rb-page-frame {
      overflow: hidden;
      border-radius: 6px;
      border: 1px solid rgba(15, 23, 42, 0.14);
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.12);
      background: #ffffff;
    }

    .rb-paper-sheet {
      position: relative;
      transform-origin: top left;
      background: #ffffff;
      color: #18181b;
    }

    .rb-paper-sheet * {
      box-sizing: border-box;
    }

    .rb-el-name,
    .rb-el-role,
    .rb-el-line,
    .rb-el-heading,
    .rb-el-text,
    .rb-el-entry-row,
    .rb-el-tokens,
    .rb-el-bullet,
    .rb-paper-empty {
      position: absolute;
      margin: 0;
    }

    .rb-el-name {
      font-weight: 700;
      letter-spacing: -0.015em;
      line-height: 1.05;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .rb-el-name.is-center,
    .rb-el-role.is-center,
    .rb-el-tokens.is-center {
      text-align: center;
    }

    .rb-el-role {
      line-height: 1.2;
    }

    .rb-el-heading {
      font-size: 10.5pt;
      font-weight: 700;
      letter-spacing: 0.05em;
      line-height: 1.1;
      padding-bottom: 3pt;
      border-bottom: 0.8pt solid var(--rb-accent, #111827);
    }

    .rb-el-heading.is-accent-left {
      border-bottom: 0.5pt solid var(--rb-rule, #cbd5e1);
      border-left: 3pt solid var(--rb-accent, #111827);
      padding-left: 6pt;
    }

    .rb-el-heading.is-uppercase-bar {
      background: #f2f5fa;
      border-bottom: 0;
      padding: 2pt 4pt;
    }

    .rb-el-heading.is-subtle-caps {
      border-bottom: 0.6pt solid var(--rb-rule, #cbd5e1);
    }

    .rb-el-text {
      line-height: 1.25;
    }

    .rb-el-text.is-bold { font-weight: 700; }
    .rb-el-text.is-italic,
    .rb-el-tokens.is-italic { font-style: italic; }

    .rb-el-entry-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8pt;
      line-height: 1.15;
    }

    .rb-el-entry-row strong {
      font-weight: 700;
    }

    .rb-el-entry-row span {
      flex-shrink: 0;
    }

    .rb-el-tokens {
      line-height: 1.25;
      white-space: nowrap;
      overflow: hidden;
    }

    .rb-el-bullet {
      left: 0;
      width: 100%;
      line-height: 1.25;
    }

    .rb-bullet-dot,
    .rb-bullet-text {
      position: absolute;
      top: 0;
    }

    .rb-bullet-text {
      white-space: nowrap;
    }

    .rb-el-link {
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: pointer;
    }

    .rb-paper-empty {
      text-align: center;
      color: #64748b;
      font-size: 10pt;
      line-height: 1.4;
    }

    .rb-paper-footer {
      position: absolute;
      margin: 0;
      padding-top: 6pt;
      border-top: 0.5pt solid #e2e8f0;
      text-align: right;
      font-size: 8.5pt;
      color: #64748b;
      line-height: 1.1;
    }

    .rb-photo-box {
      position: absolute;
      border: 0.75pt solid #cbd5e1;
      background: #f8fafc;
      overflow: hidden;
    }

    .rb-photo-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    @media print {
      .rb-page-unit {
        break-after: page;
        gap: 0;
      }

      .rb-page-unit:last-child {
        break-after: auto;
      }

      .rb-page-frame {
        border: 0;
        box-shadow: none;
        width: auto !important;
        height: auto !important;
      }

      .rb-paper-sheet {
        transform: none !important;
      }
    }
  `],
})
export class ResumePreviewComponent implements AfterViewInit {
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('stageRef') stageRef?: ElementRef<HTMLDivElement>;

  readonly data = input.required<ResumeData>();
  readonly template = input.required<ResumeTemplateSpec>();
  readonly accent = input.required<ResumeAccentSpec>();
  readonly pageSize = input<ResumePageSize | undefined>(undefined);
  readonly country = input<CountryCode>('US');
  readonly sectionOrder = input<ResumeSectionKey[] | null>(null);
  readonly photoDataUrl = input<string>('');
  readonly showFullUrls = input<boolean>(false);
  readonly zoomMode = input<'fit' | 1 | 0.75>('fit');

  private readonly stageWidthPx = signal(794);

  readonly layout = computed(() =>
    buildResumeLayout(this.data(), this.template(), this.accent(), this.pageSize(), {
      country: this.country(),
      sectionOrder: this.sectionOrder() ?? undefined,
      showFullUrls: this.showFullUrls(),
      photoDataUrl: this.photoDataUrl(),
    })
  );

  readonly scale = computed(() => {
    const natPx = this.layout().pageWidthPt * (96 / 72);
    const avail = Math.max(260, this.stageWidthPx());
    const fitScale = Math.min(1, avail / natPx);
    const z = this.zoomMode();
    if (z === 'fit') return fitScale;
    if (z === 1) return 1;
    return Math.min(z, avail / natPx);
  });

  readonly hasAnyBodyContent = computed(() => {
    const d = this.data();
    return Boolean(
      d.summary.trim() ||
        d.skills.length ||
        d.experience.length ||
        d.education.length ||
        d.projects.length ||
        d.certifications.length
    );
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

  pageWidthPx(widthPt: number): number {
    return Math.round(widthPt * (96 / 72) * this.scale());
  }

  pageHeightPx(heightPt: number): number {
    return Math.round(heightPt * (96 / 72) * this.scale());
  }
}
