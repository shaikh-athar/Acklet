// apps/tool-pdf/src/components/pdf-output-options.component.ts
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HlmButtonImports, HlmInputImports, TsIconComponent } from '@acklet/tool-shell';
import { formatBlankRemovalEstimate } from '../core/pdf-blank-pages';
import { PDF_WORKSPACE_SHARED_STYLES } from '../pages/pdf-workspace.styles';
import {
  HEADER_MAX_LENGTH,
  PdfOutputMarksOptions,
  PdfPageNumberFormat,
  PdfPageNumberPosition,
  PdfWatermarkRotation,
  WATERMARK_MAX_LENGTH,
  WATERMARK_MAX_OPACITY,
  WATERMARK_MIN_OPACITY,
  createDefaultOutputMarksOptions,
  validateOutputMarks
} from '../core/pdf-output-marks';

import { TranslocoPipe } from '@jsverse/transloco';
/**
 * Shared collapsed-by-default "Output options" section under "Advanced"
 * for Merge and Split workspaces (Page numbers, Header text, Watermark).
 */
@Component({
  selector: 'app-pdf-output-options',
  standalone: true,
  imports: [CommonModule, HlmButtonImports, HlmInputImports, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="advanced-options-wrapper">
      <div class="advanced-toggle-row">
        <button
          type="button"
          hlmBtn variant="ghost"
          size="sm"
          [attr.aria-expanded]="isExpanded()"
          (click)="toggleExpanded()"
        >
          <ts-icon name="sliders-horizontal" [size]="14" />
          <span>{{ 'pdf.pdfOutputOptions.advancedOutputOptions' | transloco }}</span>
          <ts-icon [name]="isExpanded() ? 'chevron-up' : 'chevron-down'" [size]="14" />
        </button>

        @if (activeSummaryBadges().length > 0) {
          <div class="output-opt-summary-chips" [attr.aria-label]="'pdf.pdfOutputOptions.activeOutputOptionsAria' | transloco">
            @for (badge of activeSummaryBadges(); track badge) {
              <span class="seq-syntax-tag">{{ badge }}</span>
            }
          </div>
        }
      </div>

      @if (isExpanded()) {
        <section class="output-options-card" [attr.aria-label]="'pdf.pdfOutputOptions.outputOptionsAria' | transloco">
          <!-- Remove blank pages toggle (Item 4) -->
          <div class="output-opt-section">
            <div class="output-opt-switch-row">
              <label class="output-opt-toggle-label">
                <input
                  type="checkbox"
                  [checked]="removeBlankPages()"
                  (change)="removeBlankPagesChange.emit($any($event.target).checked)"
                />
                <span>{{ 'pdf.pdfOutputOptions.removeBlankPages' | transloco }}</span>
              </label>

              @if (removeBlankPages()) {
                <span class="pdf-hint-chip" aria-live="polite">
                  @if (isScanningBlank()) {
                    Checking for blank pages...
                  } @else if (blankCountEstimate() !== null) {
                    {{ blankEstimateText() }}
                  }
                </span>
              }
            </div>
          </div>

          <!-- Page numbers toggle + position & format -->
          <div class="output-opt-section">
            <div class="output-opt-switch-row">
              <label class="output-opt-toggle-label">
                <input
                  type="checkbox"
                  [checked]="options().pageNumbersEnabled"
                  (change)="patch({ pageNumbersEnabled: $any($event.target).checked })"
                />
                <span>{{ 'pdf.pdfOutputOptions.pageNumbers' | transloco }}</span>
              </label>
            </div>

            @if (options().pageNumbersEnabled) {
              <div class="output-opt-subgrid">
                <div class="output-opt-field">
                  <span class="output-opt-sublabel">{{ 'pdf.pdfOutputOptions.position' | transloco }}</span>
                  <div class="output-opt-pills" role="group" [attr.aria-label]="'pdf.pdfOutputOptions.pageNumberPositionAria' | transloco">
                    <button
                      type="button"
                      class="output-opt-pill-btn"
                      [class.is-active]="options().pageNumberPosition === 'bottom-center'"
                      (click)="setNumberPosition('bottom-center')"
                    >
                      {{ 'pdf.pdfOutputOptions.bottomCenter' | transloco }}
                    </button>
                    <button
                      type="button"
                      class="output-opt-pill-btn"
                      [class.is-active]="options().pageNumberPosition === 'bottom-right'"
                      (click)="setNumberPosition('bottom-right')"
                    >
                      {{ 'pdf.pdfOutputOptions.bottomRight' | transloco }}
                    </button>
                  </div>
                </div>

                <div class="output-opt-field">
                  <span class="output-opt-sublabel">{{ 'pdf.pdfOutputOptions.format' | transloco }}</span>
                  <div class="output-opt-pills" role="group" [attr.aria-label]="'pdf.pdfOutputOptions.pageNumberFormatAria' | transloco">
                    <button
                      type="button"
                      class="output-opt-pill-btn"
                      [class.is-active]="options().pageNumberFormat === 'number'"
                      (click)="setNumberFormat('number')"
                    >
                      &#123;n&#125;
                    </button>
                    <button
                      type="button"
                      class="output-opt-pill-btn"
                      [class.is-active]="options().pageNumberFormat === 'page-of-total'"
                      (click)="setNumberFormat('page-of-total')"
                    >
                      {{ 'pdf.pdfOutputOptions.page123N125Of123' | transloco }}
                    </button>
                  </div>
                </div>
              </div>
            }
          </div>

          <!-- Header text (top center, max 80 chars, Latin only) -->
          <div class="output-opt-section">
            <div class="output-opt-field">
              <div class="output-opt-label-row">
                <label class="control-label" [attr.for]="idPrefix() + '-header-text'">
                  {{ 'pdf.pdfOutputOptions.headerTextTopCenter' | transloco }}
                </label>
                <span class="output-opt-counter">{{ options().headerText.length }}/{{ headerMaxLen }}</span>
              </div>
              <input
                [id]="idPrefix() + '-header-text'"
                hlmInput type="text"
                [attr.maxlength]="headerMaxLen"
                [class.is-invalid]="!!validation().headerError"
                [value]="options().headerText"
                (input)="patch({ headerText: $any($event.target).value })"
                [placeholder]="'pdf.pdfOutputOptions.optionalDocumentHeaderPlaceholder' | transloco"
              />
              @if (validation().headerError; as hErr) {
                <p class="field-error-text" role="alert">{{ hErr }}</p>
              }
            </div>
          </div>

          <!-- Watermark text (max 40 chars, Latin only) + opacity + 0/45 rotation -->
          <div class="output-opt-section is-last">
            <div class="output-opt-field">
              <div class="output-opt-label-row">
                <label class="control-label" [attr.for]="idPrefix() + '-watermark-text'">
                  {{ 'pdf.pdfOutputOptions.watermark' | transloco }}
                </label>
                <span class="output-opt-counter">{{ options().watermarkText.length }}/{{ watermarkMaxLen }}</span>
              </div>
              <input
                [id]="idPrefix() + '-watermark-text'"
                hlmInput type="text"
                [attr.maxlength]="watermarkMaxLen"
                [class.is-invalid]="!!validation().watermarkError"
                [value]="options().watermarkText"
                (input)="patch({ watermarkText: $any($event.target).value })"
                [placeholder]="'pdf.pdfOutputOptions.eGConfidentialPlaceholder' | transloco"
              />
              @if (validation().watermarkError; as wErr) {
                <p class="field-error-text" role="alert">{{ wErr }}</p>
              }
            </div>

            <div class="output-opt-subgrid">
              <div class="output-opt-field">
                <div class="output-opt-label-row">
                  <label class="output-opt-sublabel" [attr.for]="idPrefix() + '-wm-opacity'">
                    {{ 'pdf.pdfOutputOptions.opacity' | transloco }}
                  </label>
                  <span class="output-opt-counter">{{ options().watermarkOpacityPercent }}%</span>
                </div>
                <input
                  [id]="idPrefix() + '-wm-opacity'"
                  type="range"
                  class="output-opacity-slider"
                  [min]="minOpacity"
                  [max]="maxOpacity"
                  step="1"
                  [value]="options().watermarkOpacityPercent"
                  (input)="onOpacityChange($any($event.target).value)"
                />
              </div>

              <div class="output-opt-field">
                <span class="output-opt-sublabel">{{ 'pdf.pdfOutputOptions.rotation' | transloco }}</span>
                <div class="output-opt-pills" role="group" [attr.aria-label]="'pdf.pdfOutputOptions.watermarkRotationAria' | transloco">
                  <button
                    type="button"
                    class="output-opt-pill-btn"
                    [class.is-active]="options().watermarkRotation === 0"
                    (click)="setWatermarkRotation(0)"
                  >
                    {{ 'pdf.pdfOutputOptions.k0Deg' | transloco }}
                  </button>
                  <button
                    type="button"
                    class="output-opt-pill-btn"
                    [class.is-active]="options().watermarkRotation === 45"
                    (click)="setWatermarkRotation(45)"
                  >
                    {{ 'pdf.pdfOutputOptions.k45Deg' | transloco }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      }
    </div>
  `,
  styles: [PDF_WORKSPACE_SHARED_STYLES, `
    .advanced-options-wrapper {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .advanced-toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .output-opt-summary-chips {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .output-options-card {
      display: flex;
      flex-direction: column;
      gap: 0;
      padding: 4px 16px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 28%, transparent);
      border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.1));
    }

    :host-context([data-theme="dark"]) .output-options-card,
    [data-theme="dark"] .output-options-card {
      background: color-mix(in srgb, var(--ts-glass, #1C2029) 36%, transparent);
      border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.12));
    }

    .output-opt-section {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 13px 0;
      border-bottom: 1px solid var(--border, rgba(15, 23, 42, 0.08));
    }

    .output-opt-section.is-last {
      border-bottom: none;
    }

    :host-context([data-theme="dark"]) .output-opt-section,
    [data-theme="dark"] .output-opt-section {
      border-bottom-color: rgba(255, 255, 255, 0.08);
    }

    .output-opt-switch-row,
    .output-opt-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .output-opt-toggle-label {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text, #0F172A);
      cursor: pointer;
    }

    .output-opt-toggle-label input[type="checkbox"] {
      width: 15px;
      height: 15px;
      accent-color: var(--tool-accent, #2563EB);
      cursor: pointer;
    }

    :host-context([data-theme="dark"]) .output-opt-toggle-label,
    [data-theme="dark"] .output-opt-toggle-label {
      color: #F8FAFC;
    }

    .output-opt-counter {
      font-size: 11.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--text-3, #64748B);
    }

    :host-context([data-theme="dark"]) .output-opt-counter,
    [data-theme="dark"] .output-opt-counter {
      color: #94A3B8;
    }

    .output-opt-subgrid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      align-items: end;
      padding-top: 2px;
    }

    .output-opt-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }

    .output-opt-sublabel {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2, #475569);
    }

    :host-context([data-theme="dark"]) .output-opt-sublabel,
    [data-theme="dark"] .output-opt-sublabel {
      color: #94A3B8;
    }

    .output-opt-pills {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .output-opt-pill-btn {
      height: 30px;
      padding: 0 10px;
      border-radius: 8px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.14));
      background: transparent;
      color: var(--text-2, #475569);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
    }

    :host-context([data-theme="dark"]) .output-opt-pill-btn,
    [data-theme="dark"] .output-opt-pill-btn {
      border-color: rgba(255, 255, 255, 0.14);
      color: #94A3B8;
    }

    .output-opt-pill-btn.is-active {
      border-color: var(--tool-accent, #2563EB);
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.12));
      color: var(--tool-accent, #2563EB);
    }

    .output-opacity-slider {
      width: 100%;
      accent-color: var(--tool-accent, #2563EB);
      cursor: pointer;
    }

    @media (max-width: 640px) {
      .output-opt-subgrid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `]
})
export class PdfOutputOptionsComponent {
  readonly options = input<PdfOutputMarksOptions>(createDefaultOutputMarksOptions());
  readonly idPrefix = input<string>('pdf-out');
  readonly removeBlankPages = input<boolean>(false);
  readonly blankCountEstimate = input<number | null>(null);
  readonly isScanningBlank = input<boolean>(false);

  readonly optionsChange = output<PdfOutputMarksOptions>();
  readonly removeBlankPagesChange = output<boolean>();

  readonly isExpanded = signal<boolean>(false);

  readonly headerMaxLen = HEADER_MAX_LENGTH;
  readonly watermarkMaxLen = WATERMARK_MAX_LENGTH;
  readonly minOpacity = WATERMARK_MIN_OPACITY;
  readonly maxOpacity = WATERMARK_MAX_OPACITY;

  readonly validation = computed(() => validateOutputMarks(this.options()));

  readonly blankEstimateText = computed(() => {
    const count = this.blankCountEstimate();
    return count === null ? '' : formatBlankRemovalEstimate(count);
  });

  readonly activeSummaryBadges = computed<string[]>(() => {
    const { effectiveOptions } = this.validation();
    const active: string[] = [];
    if (this.removeBlankPages()) active.push('Remove blanks');
    if (effectiveOptions.pageNumbersEnabled) active.push('Page #');
    if (effectiveOptions.headerText) active.push('Header');
    if (effectiveOptions.watermarkText) active.push('Watermark');
    return active;
  });

  toggleExpanded(): void {
    this.isExpanded.update(v => !v);
  }

  patch(partial: Partial<PdfOutputMarksOptions>): void {
    this.optionsChange.emit({
      ...this.options(),
      ...partial
    });
  }

  setNumberPosition(pos: PdfPageNumberPosition): void {
    this.patch({ pageNumberPosition: pos });
  }

  setNumberFormat(fmt: PdfPageNumberFormat): void {
    this.patch({ pageNumberFormat: fmt });
  }

  onOpacityChange(raw: string): void {
    const val = Number.parseInt(raw, 10);
    if (!Number.isNaN(val)) {
      this.patch({
        watermarkOpacityPercent: Math.max(WATERMARK_MIN_OPACITY, Math.min(WATERMARK_MAX_OPACITY, val))
      });
    }
  }

  setWatermarkRotation(angle: PdfWatermarkRotation): void {
    this.patch({ watermarkRotation: angle });
  }
}
