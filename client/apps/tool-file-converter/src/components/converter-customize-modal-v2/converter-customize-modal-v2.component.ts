// apps/tool-file-converter/src/components/converter-customize-modal-v2/converter-customize-modal-v2.component.ts
import { Component, ChangeDetectionStrategy, input, output, computed, signal, OnInit, HostListener, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TsIconComponent, ToolI18nService } from '@acklet/tool-shell';
import { ConversionJob } from '../../models/converter.models';
import { AVAILABLE_OUTPUT_FORMATS } from '../../services/converter-state-v2.service';
import { formatConverterBytes, tfc } from '../../services/converter-i18n.util';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-converter-customize-modal-v2',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (job(); as currentJob) {
      <div
        class="modal-backdrop"
        (click)="cancel()"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="t('image-converter.v2.customizeModal.ariaLabel', { name: currentJob.file.name })"
      >
        <div class="modal-dialog" (click)="$event.stopPropagation()">
          <!-- Header -->
          <div class="modal-header">
            <h3 class="modal-title">{{ t('image-converter.v2.customizeModal.title') }}</h3>
            <button
              type="button"
              class="modal-close-btn"
              (click)="cancel()"
              [title]="t('image-converter.v2.customizeModal.closeAria')"
              [attr.aria-label]="t('image-converter.v2.customizeModal.closeAria')"
            >
              <ts-icon name="x" [size]="16" />
            </button>
          </div>

          <!-- Body: Original Data Only displayed in summary card -->
          <div class="modal-body">
            <!-- Original Data Card -->
            <div class="original-data-card">
              <span class="original-badge font-mono font-bold">{{ t('image-converter.v2.customizeModal.originalBadge') }}</span>
              <div class="original-data-grid">
                <div class="data-item">
                  <span class="data-label">{{ t('image-converter.v2.customizeModal.fileName') }}</span>
                  <span class="data-value font-medium" [title]="currentJob.file.name">{{ currentJob.file.name }}</span>
                </div>
                <div class="data-item">
                  <span class="data-label">{{ t('image-converter.v2.customizeModal.originalFormat') }}</span>
                  <span class="data-value font-mono font-bold">{{ origFormatUpper() }}</span>
                </div>
                <div class="data-item">
                  <span class="data-label">{{ t('image-converter.v2.customizeModal.originalSize') }}</span>
                  <span class="data-value font-mono">{{ formattedOrigSize() }}</span>
                </div>
                @if (dimensionsText()) {
                  <div class="data-item">
                    <span class="data-label">{{ t('image-converter.v2.customizeModal.originalDimensions') }}</span>
                    <span class="data-value font-mono">{{ dimensionsText() }}</span>
                  </div>
                }
              </div>
            </div>

            <!-- Custom Target Output Settings -->
            <div class="custom-settings-form">
              <div class="form-group">
                <label for="customTargetFormat" class="form-label">{{ t('image-converter.v2.customizeModal.targetFormatLabel') }}</label>
                <select
                  id="customTargetFormat"
                  class="custom-select font-mono"
                  [ngModel]="selectedFormat()"
                  (ngModelChange)="onFormatChange($event)"
                >
                  @for (fmt of availableFormats; track fmt.value) {
                    <option [value]="fmt.value">
                      {{ fmt.label }}{{ fmt.isRecommended ? ' (' + t('image-converter.v2.panel.recommendedBadge') + ')' : '' }}
                    </option>
                  }
                </select>
              </div>

              @if (supportsQuality()) {
                <div class="form-group animate-fade-in">
                  <div class="form-label-row">
                    <label for="customQuality" class="form-label">{{ t('image-converter.v2.panel.qualityLabel') }}</label>
                    <span class="quality-badge font-mono font-bold">{{ selectedQuality() }}%</span>
                  </div>
                  <input
                    id="customQuality"
                    type="range"
                    min="10"
                    max="100"
                    step="1"
                    class="custom-slider"
                    [ngModel]="selectedQuality()"
                    (ngModelChange)="selectedQuality.set($event)"
                  />
                </div>
              }
            </div>
          </div>

          <!-- Footer -->
          <div class="modal-footer">
            <button
              type="button"
              class="modal-btn btn-secondary"
              (click)="cancel()"
            >
              {{ t('common.actions.cancel') }}
            </button>
            <button
              type="button"
              class="modal-btn btn-primary"
              (click)="save()"
            >
              {{ t('image-converter.v2.customizeModal.applyBtn') }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styleUrls: ['./converter-customize-modal-v2.component.css']
})
export class ConverterCustomizeModalV2Component implements OnInit {
  readonly i18n = inject(ToolI18nService, { optional: true });

  t(key: string, params?: Record<string, string | number>): string {
    return tfc(this.i18n, key, params);
  }

  readonly job = input.required<ConversionJob | null>();
  readonly initialFormat = input<string>('webp');
  readonly initialQuality = input<number>(85);

  readonly close = output<void>();
  readonly applied = output<{ jobId: string; format: string; quality?: number }>();

  readonly selectedFormat = signal<string>('webp');
  readonly selectedQuality = signal<number>(85);

  readonly availableFormats = AVAILABLE_OUTPUT_FORMATS;

  private readonly lossyFormats = new Set(['jpg', 'jpeg', 'webp', 'avif', 'jxl', 'tiff']);

  ngOnInit(): void {
    const j = this.job();
    if (j) {
      this.selectedFormat.set(j.targetFormat?.format || this.initialFormat());
      this.selectedQuality.set(this.initialQuality());
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cancel();
  }

  readonly origFormatUpper = computed(() => {
    return (this.job()?.detectedFormat?.format || 'img').toUpperCase();
  });

  readonly formattedOrigSize = computed(() => {
    this.i18n?.locale();
    return formatConverterBytes(this.job()?.file.size || 0, this.i18n);
  });

  readonly dimensionsText = computed(() => {
    const d = this.job()?.originalDimensions;
    if (d && d.width && d.height) {
      return `${d.width} × ${d.height} px`;
    }
    return '';
  });

  readonly supportsQuality = computed(() => {
    return this.lossyFormats.has(this.selectedFormat().toLowerCase());
  });

  onFormatChange(val: string): void {
    this.selectedFormat.set(val);
  }

  cancel(): void {
    this.close.emit();
  }

  save(): void {
    const j = this.job();
    if (!j) return;
    this.applied.emit({
      jobId: j.id,
      format: this.selectedFormat(),
      quality: this.supportsQuality() ? this.selectedQuality() : undefined
    });
    this.close.emit();
  }
}
