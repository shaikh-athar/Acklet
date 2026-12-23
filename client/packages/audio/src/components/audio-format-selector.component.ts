// packages/audio/src/components/audio-format-selector.component.ts
import { Component, ChangeDetectionStrategy, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AUDIO_LOSSLESS_BIT_DEPTHS,
  AUDIO_LOSSLESS_FORMATS,
  AUDIO_LOSSLESS_SAMPLE_RATES,
  AUDIO_LOSSY_BITRATES,
  AUDIO_LOSSY_FORMATS,
  AudioLosslessBitDepth,
  AudioLosslessSampleRateHz,
  AudioLossyBitrateKbps,
  AudioOutputFormatId,
  getAudioFormatMeta,
} from '../audio-formats';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'acklet-audio-format-selector',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="afs-grid" [class.is-stacked]="stacked()">
      <!-- Format Selector -->
      <div class="afs-card">
        <div class="afs-label-row">
          <span class="afs-label" id="afs-format-label">{{ 'audioShared.audioFormatSelector.outputFormat' | transloco }}</span>
          <span class="afs-kind-tag font-mono">
            {{ isLossy() ? 'Lossy' : 'Lossless' }}
          </span>
        </div>

        <div class="afs-format-rows" role="radiogroup" aria-labelledby="afs-format-label">
          <div class="afs-pill-group">
            @for (fmt of lossyFormats; track fmt.id) {
              <button
                type="button"
                role="radio"
                class="afs-pill"
                [class.is-active]="format() === fmt.id"
                [attr.aria-checked]="format() === fmt.id"
                [disabled]="disabled()"
                (click)="formatChange.emit(fmt.id)"
              >
                {{ fmt.label }}
              </button>
            }
          </div>

          <div class="afs-pill-group">
            @for (fmt of losslessFormats; track fmt.id) {
              <button
                type="button"
                role="radio"
                class="afs-pill"
                [class.is-active]="format() === fmt.id"
                [attr.aria-checked]="format() === fmt.id"
                [disabled]="disabled()"
                (click)="formatChange.emit(fmt.id)"
              >
                {{ fmt.label }}
              </button>
            }
          </div>
        </div>
      </div>

      <!-- Quality Selector (Conditional: Bitrate for Lossy | Bit Depth + Sample Rate for Lossless) -->
      <div class="afs-card">
        @if (isLossy()) {
          <div class="afs-label-row afs-label-between">
            <span class="afs-label" id="afs-bitrate-label">{{ 'audioShared.audioFormatSelector.bitrate' | transloco }}</span>
            <span class="afs-hint">
              {{ showKeepOriginalBitrate() && keepOriginalBitrate() && sourceBitrateHint() ? ('Source: ' + sourceBitrateHint()) : 'Default sample rate' }}
            </span>
          </div>
          <div
            class="afs-pill-group"
            [class.is-overridden]="showKeepOriginalBitrate() && keepOriginalBitrate()"
            role="radiogroup"
            aria-labelledby="afs-bitrate-label"
          >
            @for (kbps of lossyBitrates; track kbps) {
              <button
                type="button"
                role="radio"
                class="afs-pill font-mono"
                [class.is-active]="!(showKeepOriginalBitrate() && keepOriginalBitrate()) && bitrateKbps() === kbps"
                [attr.aria-checked]="!(showKeepOriginalBitrate() && keepOriginalBitrate()) && bitrateKbps() === kbps"
                [disabled]="disabled()"
                (click)="onSelectBitrate(kbps)"
              >
                {{ kbps }} kbps
              </button>
            }
          </div>

          @if (showKeepOriginalBitrate()) {
            <label class="afs-keep-bitrate-row">
              <input
                type="checkbox"
                class="afs-keep-checkbox"
                [checked]="keepOriginalBitrate()"
                [disabled]="disabled()"
                (change)="onKeepBitrateToggle($event)"
              />
              <span>
                {{ 'audioShared.audioFormatSelector.keepOriginalBitrate' | transloco }}
                @if (sourceBitrateHint()) {
                  <span class="afs-keep-hint font-mono">({{ sourceBitrateHint() }})</span>
                }
              </span>
            </label>
          }
        } @else {
          <div class="afs-lossless-controls">
            <div class="afs-sub-block">
              <span class="afs-label" id="afs-depth-label">{{ 'audioShared.audioFormatSelector.bitDepth' | transloco }}</span>
              <div class="afs-pill-group" role="radiogroup" aria-labelledby="afs-depth-label">
                @for (depth of losslessBitDepths; track depth) {
                  <button
                    type="button"
                    role="radio"
                    class="afs-pill font-mono"
                    [class.is-active]="bitDepth() === depth"
                    [attr.aria-checked]="bitDepth() === depth"
                    [disabled]="disabled()"
                    (click)="bitDepthChange.emit(depth)"
                  >
                    {{ depth }}-bit
                  </button>
                }
              </div>
            </div>

            <div class="afs-sub-block">
              <span class="afs-label" id="afs-sr-label">{{ 'audioShared.audioFormatSelector.sampleRate' | transloco }}</span>
              <div class="afs-pill-group" role="radiogroup" aria-labelledby="afs-sr-label">
                @for (sr of losslessSampleRates; track sr.value) {
                  <button
                    type="button"
                    role="radio"
                    class="afs-pill font-mono"
                    [class.is-active]="sampleRateHz() === sr.value"
                    [attr.aria-checked]="sampleRateHz() === sr.value"
                    [disabled]="disabled()"
                    (click)="sampleRateChange.emit(sr.value)"
                  >
                    {{ sr.label }}
                  </button>
                }
              </div>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .afs-grid {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 12px;
      align-items: stretch;
    }

    .afs-grid.is-stacked {
      grid-template-columns: 1fr;
    }

    .afs-card {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 14px;
      border-radius: var(--ts-radius-inner, 14px);
      background: color-mix(
        in srgb,
        var(--accent-soft, rgba(37, 99, 235, 0.08)) 42%,
        color-mix(in srgb, var(--ts-surface-raised, #FFFFFF) 86%, transparent)
      );
      border: 1px solid color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 55%, var(--border));
    }

    :host-context([data-theme="dark"]) .afs-card,
    [data-theme="dark"] .afs-card {
      background: color-mix(in srgb, var(--accent-soft, rgba(59, 130, 246, 0.14)) 34%, rgba(255, 255, 255, 0.03));
      border-color: color-mix(in srgb, var(--accent-border, rgba(96, 165, 250, 0.28)) 52%, rgba(255, 255, 255, 0.1));
    }

    .afs-label-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .afs-label-between {
      justify-content: space-between;
      width: 100%;
    }

    .afs-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
      letter-spacing: 0.02em;
    }

    .afs-kind-tag {
      font-size: 11px;
      font-weight: 600;
      padding: 1px 7px;
      border-radius: 9999px;
      background: var(--accent-soft);
      color: var(--accent-strong);
      border: 1px solid var(--accent-border);
    }

    .afs-hint {
      font-size: 11.5px;
      font-weight: 500;
      color: var(--text-3);
    }

    .afs-format-rows,
    .afs-lossless-controls {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .afs-sub-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .afs-pill-group {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .afs-pill {
      min-height: 32px;
      padding: 0 11px;
      border-radius: var(--ts-radius-sm, 10px);
      border: 1px solid color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 40%, var(--border));
      background: var(--ts-surface-raised, #FFFFFF);
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
    }

    :host-context([data-theme="dark"]) .afs-pill,
    [data-theme="dark"] .afs-pill {
      background: rgba(255, 255, 255, 0.06);
    }

    .afs-pill:hover:not(:disabled):not(.is-active) {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong);
    }

    .afs-pill.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }

    .afs-pill:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .afs-pill:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .afs-pill-group.is-overridden .afs-pill {
      opacity: 0.72;
    }

    .afs-keep-bitrate-row {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-soft, var(--text-2));
      cursor: pointer;
      user-select: none;
      margin-top: 2px;
    }

    .afs-keep-checkbox {
      width: 14px;
      height: 14px;
      accent-color: var(--accent);
      cursor: pointer;
    }

    .afs-keep-hint {
      color: var(--text-3);
      font-size: 11px;
    }

    @media (max-width: 720px) {
      .afs-grid {
        grid-template-columns: 1fr;
      }
    }

    @media (max-width: 720px), (pointer: coarse) {
      .afs-pill {
        min-height: 44px;
      }

      .afs-keep-bitrate-row {
        min-height: 44px;
      }
    }
  `],
})
export class AudioFormatSelectorComponent {
  readonly format = input.required<AudioOutputFormatId>();
  readonly bitrateKbps = input.required<AudioLossyBitrateKbps>();
  readonly bitDepth = input.required<AudioLosslessBitDepth>();
  readonly sampleRateHz = input.required<AudioLosslessSampleRateHz>();
  readonly disabled = input<boolean>(false);
  readonly stacked = input<boolean>(false);
  readonly showKeepOriginalBitrate = input<boolean>(false);
  readonly keepOriginalBitrate = input<boolean>(false);
  readonly sourceBitrateHint = input<string | null>(null);

  readonly formatChange = output<AudioOutputFormatId>();
  readonly bitrateChange = output<AudioLossyBitrateKbps>();
  readonly bitDepthChange = output<AudioLosslessBitDepth>();
  readonly sampleRateChange = output<AudioLosslessSampleRateHz>();
  readonly keepOriginalBitrateChange = output<boolean>();

  readonly lossyFormats = AUDIO_LOSSY_FORMATS;
  readonly losslessFormats = AUDIO_LOSSLESS_FORMATS;
  readonly lossyBitrates = AUDIO_LOSSY_BITRATES;
  readonly losslessBitDepths = AUDIO_LOSSLESS_BIT_DEPTHS;
  readonly losslessSampleRates = AUDIO_LOSSLESS_SAMPLE_RATES;

  readonly isLossy = computed(() => getAudioFormatMeta(this.format()).kind === 'lossy');

  onSelectBitrate(kbps: AudioLossyBitrateKbps): void {
    if (this.keepOriginalBitrate()) {
      this.keepOriginalBitrateChange.emit(false);
    }
    this.bitrateChange.emit(kbps);
  }

  onKeepBitrateToggle(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (target) {
      this.keepOriginalBitrateChange.emit(target.checked);
    }
  }
}
