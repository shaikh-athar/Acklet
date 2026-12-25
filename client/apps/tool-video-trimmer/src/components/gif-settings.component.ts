import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TsIconComponent } from '@acklet/tool-shell';
import { clamp } from '../lib/format';
import type {
  CaptionPosition,
  CaptionSize,
  CropAspect,
  FrameDropStep,
  GifDirection,
  GifQuality,
  LoopCountMode,
} from '../lib/presets';
import type { GifConfig } from '../services/video-trimmer-state.service';
import { computeScaledHeight } from '../lib/estimate';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

const DIRECTION_OPTIONS: readonly { value: GifDirection; labelKey: 'dirForward' | 'dirReverse' | 'dirBoomerang' }[] = [
  { value: 'forward', labelKey: 'dirForward' },
  { value: 'reverse', labelKey: 'dirReverse' },
  { value: 'boomerang', labelKey: 'dirBoomerang' },
];

const QUALITY_OPTIONS: readonly { value: GifQuality; labelKey: 'qualitySharp' | 'qualityBalanced' | 'qualityCompact' }[] = [
  { value: 'sharp', labelKey: 'qualitySharp' },
  { value: 'balanced', labelKey: 'qualityBalanced' },
  { value: 'compact', labelKey: 'qualityCompact' },
];

const LOOP_OPTIONS: readonly { value: LoopCountMode; label: string }[] = [
  { value: 'infinite', label: '∞' },
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: 'custom', label: 'Custom' },
];

const FRAME_DROP_OPTIONS: readonly { value: FrameDropStep; labelKey: 'frameDrop1' | 'frameDrop2' | 'frameDrop3' }[] = [
  { value: 1, labelKey: 'frameDrop1' },
  { value: 2, labelKey: 'frameDrop2' },
  { value: 3, labelKey: 'frameDrop3' },
];

const CAPTION_POS_OPTIONS: readonly { value: CaptionPosition; label: string }[] = [
  { value: 'top', label: 'Top' },
  { value: 'center', label: 'Center' },
  { value: 'bottom', label: 'Bottom' },
];

const CAPTION_SIZE_OPTIONS: readonly { value: CaptionSize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' },
];

const SPEED_OPTIONS = [0.5, 1, 1.5, 2] as const;
const CROP_OPTIONS: readonly { value: CropAspect; label: string }[] = [
  { value: 'original', label: 'Auto' },
  { value: '1:1', label: '1:1' },
  { value: '16:9', label: '16:9' },
  { value: '4:5', label: '4:5' },
];

@Component({
  selector: 'app-vt-gif-settings',
  standalone: true,
  imports: [TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt-gif-settings">
      <!-- Top Undo / Redo Row -->
      <div class="vt-undo-bar">
        <button
          type="button"
          class="vt-undo-btn"
          [disabled]="disabled() || !canUndo()"
          (click)="undoRequested.emit()"
        >
          <ts-icon name="undo" [size]="13" />
          <span>{{ copy.undoBtn }}</span>
        </button>
        <button
          type="button"
          class="vt-undo-btn"
          [disabled]="disabled() || !canRedo()"
          (click)="redoRequested.emit()"
        >
          <ts-icon name="redo" [size]="13" />
          <span>{{ copy.redoBtn }}</span>
        </button>
      </div>

      <!-- Direction -->
      <div class="vt-field">
        <span class="vt-label">{{ copy.directionLabel }}</span>
        <div class="vt-pill-row" role="group" [attr.aria-label]="copy.directionLabel">
          @for (dir of directionOptions; track dir.value) {
            <button
              type="button"
              class="vt-pill-btn"
              [class.is-active]="config().direction === dir.value"
              [disabled]="disabled()"
              [attr.aria-pressed]="config().direction === dir.value"
              (click)="configChange.emit({ direction: dir.value })"
            >
              {{ copy[dir.labelKey] }}
            </button>
          }
        </div>
      </div>

      <!-- Sliders: FPS & Width side-by-side -->
      <div class="vt-two-col">
        <div class="vt-field">
          <div class="vt-field-row">
            <label for="vt-gif-fps" class="vt-label">{{ copy.fpsLabel }}</label>
            <span class="vt-val">{{ config().fps }} {{ copy.fpsUnit }}</span>
          </div>
          <input
            id="vt-gif-fps"
            type="range"
            min="5"
            max="30"
            step="1"
            [disabled]="disabled()"
            [value]="config().fps"
            [style.--slider-progress.%]="fpsPct()"
            (input)="onFpsInput($event)"
            class="vt-slider"
          />
        </div>

        <div class="vt-field">
          <div class="vt-field-row">
            <label for="vt-gif-width" class="vt-label">{{ copy.widthLabel }}</label>
            <span class="vt-val">{{ config().width }} {{ copy.widthUnit }}</span>
          </div>
          <input
            id="vt-gif-width"
            type="range"
            min="240"
            max="720"
            step="10"
            [disabled]="disabled()"
            [value]="config().width"
            [style.--slider-progress.%]="widthPct()"
            (input)="onWidthInput($event)"
            class="vt-slider"
          />
        </div>
      </div>

      <!-- Loop Count + Export as MP4 -->
      <div class="vt-field">
        <div class="vt-field-row">
          <span class="vt-label">{{ copy.loopCountLabel }}</span>
          <label for="vt-gif-export-mp4" class="vt-inline-switch">
            <span>{{ copy.exportMp4ToggleLabel }}</span>
            <input
              id="vt-gif-export-mp4"
              type="checkbox"
              role="switch"
              [disabled]="disabled()"
              [checked]="config().exportFormat === 'mp4'"
              (change)="onExportFormatChange($event)"
              class="vt-switch"
            />
          </label>
        </div>
        <div class="vt-pill-row vt-pill-row--5">
          @for (opt of loopOptions; track opt.value) {
            <button
              type="button"
              class="vt-pill-btn"
              [class.is-active]="config().loopMode === opt.value"
              [disabled]="disabled() || config().exportFormat === 'mp4'"
              (click)="configChange.emit({ loopMode: opt.value })"
            >
              {{ opt.label }}
            </button>
          }
        </div>
        @if (config().loopMode === 'custom' && config().exportFormat === 'gif') {
          <input
            id="vt-custom-loop"
            type="number"
            min="1"
            max="20"
            [disabled]="disabled()"
            [placeholder]="copy.loopCustomPlaceholder"
            [value]="config().customLoopCount"
            (input)="onCustomLoopInput($event)"
            class="vt-text-input"
          />
        }
      </div>

      <!-- Target MB + Caption Input -->
      <div class="vt-two-col">
        <div class="vt-field">
          <label for="vt-gif-target" class="vt-label">{{ copy.targetSizeLabel }}</label>
          <div class="vt-input-group">
            <input
              id="vt-gif-target"
              type="number"
              min="0.2"
              max="50"
              step="0.5"
              inputmode="decimal"
              [disabled]="disabled() || config().exportFormat === 'mp4'"
              [placeholder]="copy.targetSizePlaceholder"
              [value]="config().targetMB"
              (input)="onTargetInput($event)"
              class="vt-number-input"
            />
            <span class="vt-unit">{{ copy.targetSizeUnit }}</span>
          </div>
        </div>

        <div class="vt-field">
          <label for="vt-gif-caption" class="vt-label">{{ copy.captionLabel }}</label>
          <input
            id="vt-gif-caption"
            type="text"
            maxlength="60"
            [disabled]="disabled()"
            [placeholder]="copy.captionPlaceholder"
            [value]="config().captionText"
            (input)="onCaptionInput($event)"
            class="vt-text-input"
          />
        </div>
      </div>

      <!-- Collapsible Advanced Section -->
      <div class="vt-adv-wrap">
        <button
          type="button"
          class="vt-adv-toggle"
          [attr.aria-expanded]="advancedOpen()"
          (click)="advancedOpen.set(!advancedOpen())"
        >
          <span>{{ copy.advancedToggleLabel }}</span>
          <span class="vt-hint">{{ dimsHint() }}</span>
          <ts-icon [name]="advancedOpen() ? 'chevron-up' : 'chevron-down'" [size]="14" />
        </button>

        @if (advancedOpen()) {
          <div class="vt-adv-body">
            <!-- Frame drop -->
            <div class="vt-field">
              <span class="vt-label">{{ copy.frameDropLabel }}</span>
              <div class="vt-pill-row" role="group" [attr.aria-label]="copy.frameDropLabel">
                @for (fd of frameDropOptions; track fd.value) {
                  <button
                    type="button"
                    class="vt-pill-btn"
                    [class.is-active]="config().frameDrop === fd.value"
                    [disabled]="disabled()"
                    (click)="configChange.emit({ frameDrop: fd.value })"
                  >
                    {{ copy[fd.labelKey] }}
                  </button>
                }
              </div>
            </div>

            <!-- Palette Quality -->
            <div class="vt-field">
              <span class="vt-label">{{ copy.qualityLabel }}</span>
              <div class="vt-pill-row" role="group" [attr.aria-label]="copy.qualityLabel">
                @for (q of qualityOptions; track q.value) {
                  <button
                    type="button"
                    class="vt-pill-btn"
                    [class.is-active]="config().quality === q.value"
                    [disabled]="disabled() || config().exportFormat === 'mp4'"
                    (click)="configChange.emit({ quality: q.value })"
                  >
                    {{ copy[q.labelKey] }}
                  </button>
                }
              </div>
            </div>

            <!-- Speed + Aspect Crop -->
            <div class="vt-two-col">
              <div class="vt-field">
                <span class="vt-label">{{ copy.speedLabel }}</span>
                <div class="vt-mini-pills">
                  @for (spd of speedOptions; track spd) {
                    <button
                      type="button"
                      class="vt-mini-btn"
                      [class.is-active]="config().speed === spd"
                      [disabled]="disabled()"
                      (click)="configChange.emit({ speed: spd })"
                    >
                      {{ spd }}×
                    </button>
                  }
                </div>
              </div>

              <div class="vt-field">
                <span class="vt-label">{{ copy.cropLabel }}</span>
                <div class="vt-mini-pills">
                  @for (opt of cropOptions; track opt.value) {
                    <button
                      type="button"
                      class="vt-mini-btn"
                      [class.is-active]="config().crop === opt.value && !config().cropRect"
                      [disabled]="disabled()"
                      (click)="configChange.emit({ crop: opt.value, cropRect: null })"
                    >
                      {{ opt.label }}
                    </button>
                  }
                </div>
              </div>
            </div>

            <!-- Caption Position & Size -->
            <div class="vt-two-col">
              <div class="vt-field">
                <span class="vt-label">{{ copy.captionPositionLabel }}</span>
                <div class="vt-pill-row" role="group" [attr.aria-label]="copy.captionPositionLabel">
                  @for (pos of captionPosOptions; track pos.value) {
                    <button
                      type="button"
                      class="vt-pill-btn"
                      [class.is-active]="config().captionPosition === pos.value"
                      [disabled]="disabled()"
                      (click)="configChange.emit({ captionPosition: pos.value })"
                    >
                      {{ pos.label }}
                    </button>
                  }
                </div>
              </div>

              <div class="vt-field">
                <span class="vt-label">{{ copy.captionSizeLabel }}</span>
                <div class="vt-pill-row" role="group" [attr.aria-label]="copy.captionSizeLabel">
                  @for (sz of captionSizeOptions; track sz.value) {
                    <button
                      type="button"
                      class="vt-pill-btn"
                      [class.is-active]="config().captionSize === sz.value"
                      [disabled]="disabled()"
                      (click)="configChange.emit({ captionSize: sz.value })"
                    >
                      {{ sz.label }}
                    </button>
                  }
                </div>
              </div>
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .vt-gif-settings {
        display: flex;
        flex-direction: column;
        gap: 9px;
      }

      .vt-undo-bar {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
      }

      .vt-undo-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-height: 26px;
        padding: 0 8px;
        border-radius: 7px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-undo-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-two-col {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
      }

      .vt-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .vt-field-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .vt-label {
        display: block;
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
      }

      .vt-val {
        font-size: 12px;
        font-weight: 600;
        color: var(--accent-strong);
        font-variant-numeric: tabular-nums;
      }

      .vt-hint {
        display: block;
        font-size: 11px;
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
      }

      .vt-pill-row {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 5px;
      }

      .vt-pill-row--5 {
        grid-template-columns: repeat(5, minmax(0, 1fr));
      }

      .vt-pill-btn {
        min-height: 30px;
        padding: 0 6px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text-2);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }

      .vt-pill-btn.is-active {
        border-color: var(--tool-accent, var(--accent));
        background: var(--accent-soft);
        color: var(--tool-accent, var(--accent));
      }

      .vt-pill-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-mini-pills {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 4px;
      }

      .vt-mini-btn {
        min-height: 28px;
        padding: 0 4px;
        border-radius: 7px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text-2);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-mini-btn.is-active {
        border-color: var(--tool-accent, var(--accent));
        background: var(--accent-soft);
        color: var(--tool-accent, var(--accent));
      }

      .vt-slider {
        --slider-progress: 0%;
        -webkit-appearance: none;
        appearance: none;
        width: 100%;
        height: 20px;
        margin: 0;
        background: transparent;
        cursor: pointer;
      }

      .vt-slider::-webkit-slider-runnable-track {
        height: 5px;
        border-radius: 999px;
        background: linear-gradient(
          to right,
          var(--accent) var(--slider-progress),
          var(--border-strong) var(--slider-progress)
        );
      }

      .vt-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 15px;
        height: 15px;
        margin-top: -5px;
        border-radius: 50%;
        border: 2px solid var(--surface);
        background: var(--accent);
      }

      .vt-inline-switch {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11.5px;
        font-weight: 600;
        color: var(--text-2);
        cursor: pointer;
      }

      .vt-switch {
        -webkit-appearance: none;
        appearance: none;
        position: relative;
        width: 34px;
        height: 18px;
        border-radius: 999px;
        background: var(--border-strong);
        border: 0;
        margin: 0;
        cursor: pointer;
        flex-shrink: 0;
      }

      .vt-switch::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: #ffffff;
        transition: transform 140ms ease;
      }

      .vt-switch:checked {
        background: var(--accent);
      }

      .vt-switch:checked::after {
        transform: translateX(16px);
      }

      .vt-input-group {
        display: flex;
        align-items: center;
        overflow: hidden;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
      }

      .vt-input-group:focus-within,
      .vt-text-input:focus {
        border-color: var(--accent);
        box-shadow: 0 0 0 3px var(--accent-soft);
        outline: none;
      }

      .vt-number-input {
        flex: 1;
        min-width: 0;
        border: 0;
        background: transparent;
        color: var(--text);
        padding: 5px 8px;
        font-size: 12.5px;
        font-variant-numeric: tabular-nums;
      }

      .vt-number-input:focus {
        outline: none;
      }

      .vt-unit {
        padding: 5px 8px;
        font-size: 11px;
        color: var(--text-3);
        border-left: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
      }

      .vt-text-input {
        width: 100%;
        box-sizing: border-box;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text);
        padding: 5px 9px;
        font-size: 12.5px;
      }

      .vt-adv-wrap {
        border-radius: 10px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        overflow: hidden;
      }

      .vt-adv-toggle {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 7px 10px;
        border: 0;
        background: transparent;
        color: var(--text);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-adv-toggle > span:first-child {
        margin-right: auto;
      }

      .vt-adv-body {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 9px 10px 10px;
        border-top: 1px solid var(--border-subtle);
        background: var(--surface);
      }
    `,
  ],
})
export class GifSettingsComponent {
  readonly config = input.required<GifConfig>();
  readonly sourceWidth = input<number>(0);
  readonly sourceHeight = input<number>(0);
  readonly disabled = input<boolean>(false);
  readonly canUndo = input<boolean>(false);
  readonly canRedo = input<boolean>(false);

  readonly configChange = output<Partial<GifConfig>>();
  readonly undoRequested = output<void>();
  readonly redoRequested = output<void>();

  readonly copy = VIDEO_TRIMMER_CONTENT.editor;
  readonly advancedOpen = signal(false);

  readonly directionOptions = DIRECTION_OPTIONS;
  readonly qualityOptions = QUALITY_OPTIONS;
  readonly loopOptions = LOOP_OPTIONS;
  readonly frameDropOptions = FRAME_DROP_OPTIONS;
  readonly captionPosOptions = CAPTION_POS_OPTIONS;
  readonly captionSizeOptions = CAPTION_SIZE_OPTIONS;
  readonly speedOptions = SPEED_OPTIONS;
  readonly cropOptions = CROP_OPTIONS;

  fpsPct(): number {
    return ((this.config().fps - 5) / 25) * 100;
  }

  widthPct(): number {
    return ((this.config().width - 240) / 480) * 100;
  }

  dimsHint(): string {
    const c = this.config();
    const h = computeScaledHeight(c.width, this.sourceWidth(), this.sourceHeight(), c.crop, c.cropRect);
    return `${c.width} × ${h} px`;
  }

  onFpsInput(event: Event): void {
    this.configChange.emit({ fps: Number((event.target as HTMLInputElement).value) });
  }

  onWidthInput(event: Event): void {
    this.configChange.emit({ width: Number((event.target as HTMLInputElement).value) });
  }

  onExportFormatChange(event: Event): void {
    this.configChange.emit({
      exportFormat: (event.target as HTMLInputElement).checked ? 'mp4' : 'gif',
    });
  }

  onCustomLoopInput(event: Event): void {
    const val = clamp(Math.round(Number((event.target as HTMLInputElement).value) || 1), 1, 20);
    this.configChange.emit({ customLoopCount: val });
  }

  onTargetInput(event: Event): void {
    this.configChange.emit({ targetMB: (event.target as HTMLInputElement).value });
  }

  onCaptionInput(event: Event): void {
    this.configChange.emit({ captionText: (event.target as HTMLInputElement).value });
  }
}
