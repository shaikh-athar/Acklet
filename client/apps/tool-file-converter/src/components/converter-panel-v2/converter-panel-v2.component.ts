// apps/tool-file-converter/src/components/converter-panel-v2/converter-panel-v2.component.ts
import { Component, ChangeDetectionStrategy, output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TsIconComponent, ToolI18nService } from '@acklet/tool-shell';
import {
  ConverterStateV2Service,
  AVAILABLE_OUTPUT_FORMATS
} from '../../services/converter-state-v2.service';
import { tfc } from '../../services/converter-i18n.util';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-converter-panel-v2',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="converter-panel-wrapper" [attr.aria-label]="t('image-converter.v2.panel.title')">
      <!-- Panel Header -->
      <div class="panel-header">
        <h2 class="panel-title">{{ t('image-converter.v2.panel.title') }}</h2>
        <span class="panel-subtitle">{{ t('image-converter.v2.panel.subtitle') }}</span>
      </div>

      <!-- Panel Scrollable Body -->
      <div class="panel-scroll-body">
        <!-- 1. MAIN CONTROL: Output Format -->
        <section class="panel-section">
          <label for="targetFormatSelect" class="section-label">
            <span>{{ t('image-converter.v2.panel.targetFormatLabel') }}</span>
          </label>
          <div class="format-select-wrapper">
            <select
              id="targetFormatSelect"
              class="panel-select font-mono"
              [ngModel]="state.targetFormat()"
              (ngModelChange)="onFormatChange($event)"
              [attr.aria-label]="t('image-converter.v2.panel.targetFormatLabel')"
            >
              @for (fmt of outputFormats; track fmt.value) {
                <option [value]="fmt.value">
                  {{ fmt.label }}{{ fmt.isRecommended ? ' (' + t('image-converter.v2.panel.recommendedBadge') + ')' : '' }}
                </option>
              }
            </select>
          </div>
        </section>

        <!-- 2. FORMAT-CONDITIONAL: Quality Slider (Shown only for lossy formats) -->
        @if (state.supportsQuality) {
          <section class="panel-section animate-fade-in">
            <div class="section-label-row">
              <label for="qualitySlider" class="section-label">{{ t('image-converter.v2.panel.qualityLabel') }}</label>
              <span class="slider-val-badge font-mono font-bold">{{ state.quality() }}%</span>
            </div>
            <input
              id="qualitySlider"
              type="range"
              min="10"
              max="100"
              step="1"
              class="panel-range-slider"
              [ngModel]="state.quality()"
              (ngModelChange)="state.setQuality($event)"
              [attr.aria-label]="t('image-converter.v2.panel.qualitySliderAria')"
            />
            <div class="slider-presets-row">
              <button
                type="button"
                class="preset-pill"
                [class.is-active]="state.quality() === 60"
                (click)="state.setQuality(60)"
              >
                {{ t('image-converter.v2.panel.presetSmallest') }}
              </button>
              <button
                type="button"
                class="preset-pill"
                [class.is-active]="state.quality() === 85"
                (click)="state.setQuality(85)"
              >
                {{ t('image-converter.v2.panel.presetBalanced') }}
              </button>
              <button
                type="button"
                class="preset-pill"
                [class.is-active]="state.quality() === 95"
                (click)="state.setQuality(95)"
              >
                {{ t('image-converter.v2.panel.presetMaximum') }}
              </button>
            </div>
          </section>
        }

        <!-- 3. COPY SETTINGS LINK -->
        <section class="panel-section settings-link-section">
          <button
            type="button"
            class="copy-settings-link-btn"
            (click)="state.copySettingsLink()"
            [attr.aria-label]="t('image-converter.v2.panel.copyLinkAria')"
          >
            <ts-icon [name]="state.isSettingsLinkCopied() ? 'check' : 'link'" [size]="15" />
            <span>{{ state.isSettingsLinkCopied() ? t('image-converter.v2.panel.copiedBtn') : t('image-converter.v2.panel.copyLinkBtn') }}</span>
          </button>
          <p class="settings-link-note">
            {{ t('image-converter.v2.panel.settingsLinkNote') }}
          </p>
        </section>
      </div>

      <!-- Panel Footer: Primary Action -->
      <div class="panel-footer">
        <button
          type="button"
          class="btn-convert-primary"
          [disabled]="state.isConverting() || !state.hasJobs()"
          (click)="convertRequested.emit()"
          [attr.aria-label]="t('image-converter.v2.panel.convertImagesAria')"
        >
          <ts-icon [name]="state.isConverting() ? 'refresh-cw' : 'play'" [size]="16" [class.animate-spin]="state.isConverting()" />
          <span class="convert-btn-text">
            {{ state.isConverting() ? t('image-converter.v2.panel.converting') : (state.jobs().length === 1 ? t('image-converter.v2.panel.convertSingle') : t('image-converter.v2.panel.convertCount', { count: state.jobs().length })) }}
          </span>
        </button>
      </div>
    </aside>
  `,
  styleUrls: ['./converter-panel-v2.component.css']
})
export class ConverterPanelV2Component {
  readonly state = inject(ConverterStateV2Service);
  readonly i18n = inject(ToolI18nService, { optional: true });
  readonly outputFormats = AVAILABLE_OUTPUT_FORMATS;

  t(key: string, params?: Record<string, string | number>): string {
    return tfc(this.i18n, key, params);
  }

  readonly convertRequested = output<void>();

  onFormatChange(val: string): void {
    this.state.setTargetFormat(val);
  }
}
