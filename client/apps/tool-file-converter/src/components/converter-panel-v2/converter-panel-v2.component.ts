// apps/tool-file-converter/src/components/converter-panel-v2/converter-panel-v2.component.ts
import { Component, ChangeDetectionStrategy, output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TsIconComponent } from '@acklet/tool-shell';
import {
  ConverterStateV2Service,
  AVAILABLE_OUTPUT_FORMATS
} from '../../services/converter-state-v2.service';

@Component({
  selector: 'app-converter-panel-v2',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="converter-panel-wrapper" aria-label="Conversion Settings">
      <!-- Panel Header -->
      <div class="panel-header">
        <h2 class="panel-title">Conversion Settings</h2>
        <span class="panel-subtitle">Applies to all images</span>
      </div>

      <!-- Panel Scrollable Body -->
      <div class="panel-scroll-body">
        <!-- 1. MAIN CONTROL: Output Format -->
        <section class="panel-section">
          <label for="targetFormatSelect" class="section-label">
            <span>Target Output Format</span>
          </label>
          <div class="format-select-wrapper">
            <select
              id="targetFormatSelect"
              class="panel-select font-mono"
              [ngModel]="state.targetFormat()"
              (ngModelChange)="onFormatChange($event)"
              aria-label="Target Output Format"
            >
              @for (fmt of outputFormats; track fmt.value) {
                <option [value]="fmt.value">
                  {{ fmt.label }}{{ fmt.badge ? ' (' + fmt.badge + ')' : '' }}
                </option>
              }
            </select>
          </div>
        </section>

        <!-- 2. FORMAT-CONDITIONAL: Quality Slider (Shown only for lossy formats) -->
        @if (state.supportsQuality) {
          <section class="panel-section animate-fade-in">
            <div class="section-label-row">
              <label for="qualitySlider" class="section-label">Quality</label>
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
              aria-label="Quality slider"
            />
            <div class="slider-presets-row">
              <button
                type="button"
                class="preset-pill"
                [class.is-active]="state.quality() === 60"
                (click)="state.setQuality(60)"
              >
                Smallest (60%)
              </button>
              <button
                type="button"
                class="preset-pill"
                [class.is-active]="state.quality() === 85"
                (click)="state.setQuality(85)"
              >
                Balanced (85%)
              </button>
              <button
                type="button"
                class="preset-pill"
                [class.is-active]="state.quality() === 95"
                (click)="state.setQuality(95)"
              >
                Maximum (95%)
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
            aria-label="Copy settings link"
          >
            <ts-icon [name]="state.isSettingsLinkCopied() ? 'check' : 'link'" [size]="15" />
            <span>{{ state.isSettingsLinkCopied() ? 'Copied!' : 'Copy settings link' }}</span>
          </button>
          <p class="settings-link-note">
            Anyone with this link will open the converter with your exact settings already selected.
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
          aria-label="Convert images"
        >
          <ts-icon [name]="state.isConverting() ? 'refresh-cw' : 'play'" [size]="16" [class.animate-spin]="state.isConverting()" />
          <span class="convert-btn-text">
            {{ state.isConverting() ? 'Converting...' : (state.jobs().length === 1 ? 'Convert' : 'Convert (' + state.jobs().length + ')') }}
          </span>
        </button>
      </div>
    </aside>
  `,
  styleUrls: ['./converter-panel-v2.component.css']
})
export class ConverterPanelV2Component {
  readonly state = inject(ConverterStateV2Service);
  readonly outputFormats = AVAILABLE_OUTPUT_FORMATS;

  readonly convertRequested = output<void>();

  onFormatChange(val: string): void {
    this.state.setTargetFormat(val);
  }
}
