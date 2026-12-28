import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TsIconComponent, TsTooltipDirective } from '@acklet/tool-shell';
import {
  TRANSITION_MAX_DURATION_SEC,
  TRANSITION_MIN_DURATION_SEC,
  TRANSITION_OPTIONS,
  type TransitionSpec,
  type TransitionType,
} from '../lib/transitions';

@Component({
  selector: 'app-vt-transition-panel',
  standalone: true,
  imports: [TsIconComponent, TsTooltipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="vt-studio-panel" [attr.aria-label]="heading() + ' transition controls'">
      <div class="vt-studio-panel-head">
        <div class="vt-studio-panel-title-wrap">
          <ts-icon name="arrow-right-left" [size]="14" class="vt-trans-head-icon" />
          <h3 class="vt-studio-panel-title">{{ heading() }}</h3>
        </div>
      </div>

      <div class="vt-panel-body">
        <div class="vt-trans-grid" role="group" [attr.aria-label]="heading() + ' transition type'">
          @for (opt of options; track opt.id) {
            <button
              type="button"
              class="vt-trans-tile"
              [class.is-active]="spec().type === opt.id"
              [disabled]="disabled()"
              [tsTooltip]="opt.label"
              [attr.aria-label]="opt.label"
              [attr.aria-pressed]="spec().type === opt.id"
              (click)="selectType(opt.id)"
            >
              <ts-icon [name]="opt.icon" [size]="15" />
              <span class="vt-trans-tile-label">{{ opt.label }}</span>
            </button>
          }
        </div>

        <div class="vt-trans-dur-block">
          <div class="vt-trans-dur-head">
            <label for="vt-transition-duration" class="vt-style-label">Duration</label>
            <span class="vt-style-val">{{ effectiveDurationSec().toFixed(2) }} s</span>
          </div>
          <input
            id="vt-transition-duration"
            type="range"
            [min]="minSec"
            [max]="maxSec"
            step="0.05"
            [disabled]="disabled() || spec().type === 'none'"
            [value]="spec().durationSec"
            [style.--slider-progress.%]="sliderPct()"
            (input)="onDurationInput($event)"
            class="vt-slider"
            aria-label="Transition duration in seconds"
          />
        </div>

        @if (spec().type !== 'none' && shortened()) {
          <p class="vt-trans-short-note" role="status">
            Transition shortened to fit clip length.
          </p>
        }
      </div>
    </section>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 0 0 auto;
        width: 100%;
      }

      .vt-studio-panel {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-12, 12px);
      }

      .vt-studio-panel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .vt-studio-panel-title-wrap {
        display: flex;
        align-items: center;
        gap: 7px;
      }

      .vt-trans-head-icon {
        color: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-studio-panel-title {
        margin: 0;
        font-size: 13px;
        font-weight: 700;
        color: var(--text);
      }

      .vt-panel-body {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-12, 12px);
      }

      .vt-trans-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
      }

      .vt-trans-tile {
        display: flex;
        align-items: center;
        gap: 8px;
        height: 36px;
        padding: 0 10px;
        border-radius: 9px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        color: var(--text-2);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        text-align: left;
        transition: all 140ms ease;
      }

      .vt-trans-tile:hover:not(:disabled) {
        border-color: var(--border-strong);
        color: var(--text);
        background: var(--bg-surface-subtle);
      }

      .vt-trans-tile.is-active {
        border-color: var(--tool-accent, var(--accent, #2563EB));
        background: color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 16%, var(--surface));
        color: var(--tool-accent, var(--accent, #2563EB));
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 35%, transparent);
      }

      .vt-trans-tile:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-trans-tile-label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .vt-trans-dur-block {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .vt-trans-dur-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .vt-style-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-2);
      }

      .vt-style-val {
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
        font-variant-numeric: tabular-nums;
      }

      .vt-slider {
        --slider-progress: 25%;
        -webkit-appearance: none;
        appearance: none;
        width: 100%;
        height: 20px;
        background: transparent;
        cursor: pointer;
      }

      .vt-slider:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-slider::-webkit-slider-runnable-track {
        height: 4px;
        border-radius: 999px;
        background: linear-gradient(
          to right,
          var(--tool-accent, var(--accent, #2563EB)) var(--slider-progress),
          var(--border-strong) var(--slider-progress)
        );
      }

      .vt-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        margin-top: -5px;
        border-radius: 50%;
        border: 2px solid var(--surface);
        background: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-trans-short-note {
        margin: 0;
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid color-mix(in srgb, #f59e0b 45%, var(--border-subtle));
        background: color-mix(in srgb, #f59e0b 10%, var(--surface));
        color: var(--text);
        font-size: 11.5px;
        font-weight: 500;
        line-height: 1.35;
      }
    `,
  ],
})
export class TransitionPanelComponent {
  readonly heading = input.required<string>();
  readonly spec = input.required<TransitionSpec>();
  readonly effectiveDurationSec = input<number>(0.5);
  readonly shortened = input<boolean>(false);
  readonly disabled = input<boolean>(false);

  readonly specChange = output<Partial<TransitionSpec>>();

  readonly options = TRANSITION_OPTIONS;
  readonly minSec = TRANSITION_MIN_DURATION_SEC;
  readonly maxSec = TRANSITION_MAX_DURATION_SEC;

  readonly sliderPct = computed(() => {
    const val = this.spec().durationSec;
    return ((val - this.minSec) / (this.maxSec - this.minSec)) * 100;
  });

  selectType(type: TransitionType): void {
    this.specChange.emit({ type });
  }

  onDurationInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(val)) {
      this.specChange.emit({ durationSec: val });
    }
  }
}
