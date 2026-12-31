// apps/tool-resume-builder/src/components/resume-template-gallery.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  HlmButtonImports,
  ResumeSheetComponent,
  TsIconComponent,
} from '@acklet/tool-shell';
import {
  RESUME_ACCENTS,
  createTemplateThumbnailSampleData,
  getAccentSpec,
  getTemplatesForCountry,
  type ResumeAccentId,
  type ResumeTemplateId,
  type ResumeTemplateSpec,
} from '@acklet/shared/resume';
import { ResumeStateService } from '../services/resume-state.service';

export type LayoutFilter = 'all' | 'single-column' | 'two-column';
export type ColumnsFilter = 'all' | 1 | 2;

@Component({
  selector: 'app-resume-template-gallery',
  standalone: true,
  imports: [CommonModule, HlmButtonImports, TsIconComponent, ResumeSheetComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="rb-gallery-card"
      [class.is-compact]="compact()"
      [class.is-embedded]="hideHeader()"
      aria-labelledby="rb-gallery-title"
    >
      @if (!hideHeader()) {
        <div class="rb-gallery-head">
          <div>
            <h2 id="rb-gallery-title" class="rb-card-title">Template gallery</h2>
            <p class="rb-field-hint">
              Filter by layout, columns, or colour. ATS-safe layouts always appear first.
            </p>
          </div>
          @if (hasActiveFilters()) {
            <button type="button" hlmBtn variant="ghost" size="sm" (click)="clearFilters()">
              Clear filters
            </button>
          }
        </div>
      } @else {
        <span id="rb-gallery-title" class="rb-sr-only">Template gallery</span>
      }

      <!-- COMBINABLE FILTERS BAR -->
      <div class="rb-gallery-filters" role="group" aria-label="Filter resume templates">
        <div class="rb-filter-group">
          <span class="rb-filter-label">Layout</span>
          <div class="rb-filter-pills">
            <button
              type="button"
              class="rb-filter-pill"
              [class.is-active]="layoutFilter() === 'all'"
              (click)="layoutFilter.set('all')"
            >
              All
            </button>
            <button
              type="button"
              class="rb-filter-pill"
              [class.is-active]="layoutFilter() === 'single-column'"
              (click)="layoutFilter.set('single-column')"
            >
              Single column
            </button>
            <button
              type="button"
              class="rb-filter-pill"
              [class.is-active]="layoutFilter() === 'two-column'"
              (click)="layoutFilter.set('two-column')"
            >
              Two column
            </button>
          </div>
        </div>

        <div class="rb-filter-group">
          <span class="rb-filter-label">Columns</span>
          <div class="rb-filter-pills">
            <button
              type="button"
              class="rb-filter-pill"
              [class.is-active]="columnsFilter() === 'all'"
              (click)="columnsFilter.set('all')"
            >
              All
            </button>
            <button
              type="button"
              class="rb-filter-pill"
              [class.is-active]="columnsFilter() === 1"
              (click)="columnsFilter.set(1)"
            >
              1 column
            </button>
            <button
              type="button"
              class="rb-filter-pill"
              [class.is-active]="columnsFilter() === 2"
              (click)="columnsFilter.set(2)"
            >
              2 columns
            </button>
          </div>
        </div>

        <div class="rb-filter-group">
          <span class="rb-filter-label">Colour</span>
          <div class="rb-color-dots">
            <button
              type="button"
              class="rb-filter-pill"
              [class.is-active]="colorFilter() === 'all'"
              (click)="colorFilter.set('all')"
            >
              All
            </button>
            @for (accent of accents; track accent.id) {
              <button
                type="button"
                class="rb-color-dot"
                [class.is-active]="colorFilter() === accent.id"
                [style.--dot-hex]="accent.hex"
                [attr.aria-label]="'Filter colour ' + accent.label"
                [attr.title]="accent.label"
                (click)="toggleColor(accent.id)"
              >
                <span class="rb-dot-swatch"></span>
              </button>
            }
          </div>
        </div>
      </div>

      <!-- EMPTY FILTER STATE -->
      @if (filteredTemplates().length === 0) {
        <div class="rb-gallery-empty" role="status">
          <p>No templates match. Clear filters</p>
          <button type="button" hlmBtn variant="outline" size="sm" (click)="clearFilters()">
            Clear filters
          </button>
        </div>
      } @else {
        <div class="rb-gallery-grid">
          @for (tpl of filteredTemplates(); track tpl.id) {
            @let selected = selectedId() === tpl.id;
            @let applied = state.templateId() === tpl.id;
            <article
              class="rb-tpl-card"
              [class.is-selected]="selected"
              [class.is-applied]="applied"
              [attr.data-template-id]="tpl.id"
              tabindex="0"
              role="button"
              [attr.aria-pressed]="selected"
              (click)="selectCard(tpl.id)"
              (keydown.enter)="selectCard(tpl.id)"
              (keydown.space)="$event.preventDefault(); selectCard(tpl.id)"
            >
              <div class="rb-tpl-thumb-wrap">
                <ts-resume-sheet
                  [data]="sampleData"
                  [template]="tpl"
                  [accent]="previewAccentFor(tpl)"
                  [country]="state.country()"
                  [photoDataUrl]="''"
                  [showPhotoSlotPlaceholder]="tpl.header.photoSlot !== 'none'"
                  [singlePageNumber]="1"
                  [minWidthPx]="160"
                  [thumbnailMode]="true"
                  [clickableLinks]="false"
                  [showPageBanner]="false"
                  [showPageFooter]="false"
                  [ariaLabel]="tpl.name + ' sample template preview'"
                />
              </div>

              <div class="rb-tpl-meta">
                <div class="rb-tpl-title-row">
                  <strong class="rb-tpl-name">{{ tpl.name }}</strong>
                  <span
                    class="rb-tpl-badge"
                    [class.is-safe]="tpl.atsSafe"
                    [class.is-warn]="!tpl.atsSafe"
                  >
                    {{ tpl.atsSafe ? 'ATS-safe' : 'May not parse well' }}
                  </span>
                </div>

                <p class="rb-tpl-tag">{{ tpl.tagline }}</p>

                <button
                  type="button"
                  hlmBtn
                  [variant]="applied ? 'outline' : 'default'"
                  size="sm"
                  class="rb-use-tpl-btn"
                  (click)="$event.stopPropagation(); applyTemplate(tpl.id)"
                >
                  @if (applied) {
                    <ts-icon name="check" [size]="14" tone="inherit" />
                    {{ activeLabel() }}
                  } @else {
                    {{ actionLabel() }}
                  }
                </button>
              </div>
            </article>
          }
        </div>
      }
    </section>
  `,
  styles: [`
    .rb-gallery-card {
      border-radius: var(--ts-radius-card, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .rb-gallery-card.is-embedded {
      border: 0;
      padding: 0;
      background: transparent;
      gap: 12px;
    }

    .rb-sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
    }

    .rb-gallery-head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }

    .rb-card-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-field-hint {
      margin: 2px 0 0;
      font-size: 12.5px;
      color: var(--text-2);
    }

    .rb-gallery-filters {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      padding: 10px 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
    }

    .rb-filter-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-filter-label {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-2);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .rb-filter-pills,
    .rb-color-dots {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .rb-filter-pill {
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      color: var(--text-2);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background 150ms ease, border-color 150ms ease, color 150ms ease;
    }

    .rb-filter-pill.is-active {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 12%, transparent);
      color: var(--text);
    }

    .rb-color-dot {
      width: 24px;
      height: 24px;
      border-radius: 999px;
      border: 2px solid var(--border);
      background: transparent;
      padding: 2px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: border-color 150ms ease, transform 150ms ease;
    }

    .rb-color-dot.is-active {
      border-color: var(--accent);
      transform: scale(1.08);
    }

    .rb-dot-swatch {
      width: 100%;
      height: 100%;
      border-radius: 999px;
      background: var(--dot-hex);
    }

    .rb-gallery-empty {
      padding: 28px 16px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px dashed var(--border);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      text-align: center;
      color: var(--text-2);
      font-size: 13.5px;
    }

    .rb-gallery-empty p {
      margin: 0;
    }

    .rb-gallery-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
      gap: 12px;
    }

    .rb-gallery-card.is-compact .rb-gallery-grid {
      grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
      gap: 10px;
    }

    .rb-tpl-card {
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      cursor: pointer;
      transition: border-color 160ms ease, box-shadow 160ms ease;
    }

    .rb-tpl-card:hover {
      border-color: var(--accent);
    }

    .rb-tpl-card.is-selected {
      border: 2px solid var(--accent);
      padding: 9px;
    }

    .rb-tpl-card.is-applied {
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 45%, transparent);
    }

    .rb-tpl-thumb-wrap {
      width: 100%;
      max-height: 225px;
      overflow: hidden;
      border-radius: 6px;
      pointer-events: none;
    }

    .rb-tpl-meta {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: auto;
    }

    .rb-tpl-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }

    .rb-tpl-name {
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-tpl-badge {
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 700;
      white-space: nowrap;
    }

    .rb-tpl-badge.is-safe {
      background: var(--success-soft, rgba(16, 185, 129, 0.14));
      color: var(--success, #047857);
      border: 1px solid var(--success-border, rgba(16, 185, 129, 0.32));
    }

    .rb-tpl-badge.is-warn {
      background: var(--warn-soft, rgba(245, 158, 11, 0.14));
      color: var(--warn, #b45309);
      border: 1px solid var(--warn-border, rgba(245, 158, 11, 0.32));
    }

    .rb-tpl-tag {
      margin: 0;
      font-size: 11.5px;
      line-height: 1.4;
      color: var(--text-2);
    }

    .rb-use-tpl-btn {
      width: 100%;
    }

    @media (prefers-reduced-motion: reduce) {
      .rb-filter-pill,
      .rb-color-dot,
      .rb-tpl-card {
        transition: none;
      }
    }
  `],
})
export class ResumeTemplateGalleryComponent {
  readonly state = inject(ResumeStateService);
  readonly hideHeader = input<boolean>(false);
  readonly compact = input<boolean>(false);
  readonly actionLabel = input<string>('Use this template');
  readonly activeLabel = input<string>('Active template');
  readonly templateApplied = output<ResumeTemplateId>();

  readonly accents = RESUME_ACCENTS;
  readonly sampleData = createTemplateThumbnailSampleData();

  readonly layoutFilter = signal<LayoutFilter>('all');
  readonly columnsFilter = signal<ColumnsFilter>('all');
  readonly colorFilter = signal<'all' | ResumeAccentId>('all');
  readonly selectedId = signal<ResumeTemplateId>(this.state.templateId());

  readonly hasActiveFilters = computed(
    () =>
      this.layoutFilter() !== 'all' ||
      this.columnsFilter() !== 'all' ||
      this.colorFilter() !== 'all'
  );

  readonly filteredTemplates = computed<ResumeTemplateSpec[]>(() => {
    const layout = this.layoutFilter();
    const cols = this.columnsFilter();
    const color = this.colorFilter();
    const base = getTemplatesForCountry(this.state.country());

    return base
      .filter((tpl) => {
        const tplLayout = tpl.layoutKind ?? (tpl.columns === 2 ? 'two-column' : 'single-column');
        const tplCols = tpl.columns ?? (tplLayout === 'two-column' ? 2 : 1);
        if (layout !== 'all' && tplLayout !== layout) return false;
        if (cols !== 'all' && tplCols !== cols) return false;
        if (color !== 'all' && !tpl.paletteIds.includes(color)) return false;
        return true;
      })
      .sort((a, b) => Number(b.atsSafe) - Number(a.atsSafe));
  });

  previewAccentFor(tpl: ResumeTemplateSpec) {
    const cf = this.colorFilter();
    if (cf !== 'all' && tpl.paletteIds.includes(cf)) {
      return getAccentSpec(cf);
    }
    return this.state.accentSpec();
  }

  toggleColor(id: ResumeAccentId): void {
    this.colorFilter.update((prev) => (prev === id ? 'all' : id));
  }

  clearFilters(): void {
    this.layoutFilter.set('all');
    this.columnsFilter.set('all');
    this.colorFilter.set('all');
  }

  selectCard(id: ResumeTemplateId): void {
    this.selectedId.set(id);
  }

  applyTemplate(id: ResumeTemplateId): void {
    this.selectedId.set(id);
    this.state.setTemplate(id);
    const cf = this.colorFilter();
    if (cf !== 'all') {
      this.state.setAccent(cf);
    }
    this.templateApplied.emit(id);
  }
}
