import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TsIconComponent } from '@acklet/tool-shell';
import {
  START_ANIMATION_MAX_DURATION_SEC,
  START_ANIMATION_MIN_DURATION_SEC,
  START_ANIMATION_OPTIONS,
  clampStartAnimationDuration,
  type StartAnimationConfig,
  type StartAnimationKind,
} from '../lib/start-animation';

@Component({
  selector: 'app-vt-start-animation-control',
  standalone: true,
  imports: [TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt-start-anim-wrap">
      <div class="vt-start-anim-head">
        <span class="vt-start-anim-title-row">
          <ts-icon name="sparkles" [size]="14" class="vt-start-anim-icon" />
          <span class="vt-start-anim-title">Start animation</span>
        </span>
        @if (value().kind !== 'none') {
          <span class="vt-start-anim-val">{{ value().durationSec.toFixed(1) }} s</span>
        }
      </div>

      <div class="vt-start-anim-chips" role="group" aria-label="Start animation">
        @for (opt of options; track opt.id) {
          <button
            type="button"
            class="vt-chip-btn"
            [class.is-active]="value().kind === opt.id"
            [disabled]="disabled()"
            (click)="selectKind(opt.id)"
          >
            {{ opt.label }}
          </button>
        }
      </div>

      @if (value().kind !== 'none') {
        <div class="vt-start-anim-dur-row">
          <label [for]="inputId()" class="vt-start-anim-dur-label">Duration</label>
          <input
            [id]="inputId()"
            type="range"
            [min]="minDur"
            [max]="maxDur"
            step="0.1"
            [disabled]="disabled()"
            [value]="value().durationSec"
            [style.--slider-progress.%]="progressPct()"
            (input)="onDurationInput($event)"
            class="vt-start-anim-slider"
            aria-label="Start animation duration in seconds"
          />
        </div>
      }
    </div>
  `,
  styles: [
    `
      .vt-start-anim-wrap {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
      }

      .vt-start-anim-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .vt-start-anim-title-row {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11.5px;
        font-weight: 700;
        color: var(--text);
      }

      .vt-start-anim-icon {
        color: var(--accent, #2563eb);
        display: inline-flex;
      }

      .vt-start-anim-val {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--text-2);
        font-variant-numeric: tabular-nums;
      }

      .vt-start-anim-chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .vt-chip-btn {
        border: 1px solid var(--border-subtle);
        border-radius: 999px;
        background: var(--surface);
        color: var(--text-2);
        font-size: 11.5px;
        font-weight: 600;
        padding: 4px 9px;
        cursor: pointer;
        transition: border-color 140ms ease, background 140ms ease, color 140ms ease;
      }

      .vt-chip-btn:hover:not(:disabled) {
        color: var(--text);
        border-color: var(--border-strong);
      }

      .vt-chip-btn.is-active {
        border-color: var(--accent, #2563eb);
        background: color-mix(in srgb, var(--accent, #2563eb) 14%, transparent);
        color: var(--accent, #2563eb);
      }

      .vt-chip-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-start-anim-dur-row {
        display: flex;
        align-items: center;
        gap: 10px;
      }

      .vt-start-anim-dur-label {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--text-2);
        flex-shrink: 0;
      }

      .vt-start-anim-slider {
        flex: 1;
        min-width: 0;
        height: 4px;
        border-radius: 999px;
        appearance: none;
        background: linear-gradient(
          to right,
          var(--accent, #2563eb) 0%,
          var(--accent, #2563eb) var(--slider-progress, 25%),
          var(--border-strong) var(--slider-progress, 25%),
          var(--border-strong) 100%
        );
        cursor: pointer;
      }

      .vt-start-anim-slider::-webkit-slider-thumb {
        appearance: none;
        width: 14px;
        height: 14px;
        border-radius: 999px;
        background: var(--accent, #2563eb);
        border: 2px solid var(--surface, #ffffff);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.25);
        cursor: pointer;
      }
    `,
  ],
})
export class StartAnimationControlComponent {
  readonly value = input.required<StartAnimationConfig>();
  readonly disabled = input<boolean>(false);
  readonly inputId = input<string>('vt-start-anim-dur');
  readonly valueChange = output<StartAnimationConfig>();

  readonly options = START_ANIMATION_OPTIONS;
  readonly minDur = START_ANIMATION_MIN_DURATION_SEC;
  readonly maxDur = START_ANIMATION_MAX_DURATION_SEC;

  progressPct(): number {
    const dur = clampStartAnimationDuration(this.value().durationSec);
    return ((dur - this.minDur) / (this.maxDur - this.minDur)) * 100;
  }

  selectKind(kind: StartAnimationKind): void {
    this.valueChange.emit({
      kind,
      durationSec: clampStartAnimationDuration(this.value().durationSec),
    });
  }

  onDurationInput(event: Event): void {
    const raw = Number((event.target as HTMLInputElement).value);
    this.valueChange.emit({
      kind: this.value().kind,
      durationSec: clampStartAnimationDuration(raw),
    });
  }
}
