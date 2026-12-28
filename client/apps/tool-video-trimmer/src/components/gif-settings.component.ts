import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TsIconComponent } from '@acklet/tool-shell';
import type { GifDirection } from '../lib/presets';
import type { GifConfig } from '../services/video-trimmer-state.service';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

const LOOP_TYPE_OPTIONS: readonly { value: Extract<GifDirection, 'forward' | 'reverse'>; label: string }[] = [
  { value: 'forward', label: 'Normal' },
  { value: 'reverse', label: 'Reverse' },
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

      <!-- Loop type: Normal vs Reverse + Play once checkbox -->
      <div class="vt-field">
        <div class="vt-field-row">
          <span class="vt-label">Loop type</span>
          <label for="vt-gif-play-once" class="vt-play-once-label">
            <input
              id="vt-gif-play-once"
              type="checkbox"
              [disabled]="disabled()"
              [checked]="config().playOnce"
              (change)="onPlayOnceChange($event)"
              class="vt-checkbox"
            />
            <span>Play once</span>
          </label>
        </div>
        <div class="vt-pill-row" role="group" aria-label="Loop type">
          @for (opt of loopTypes; track opt.value) {
            <button
              type="button"
              class="vt-pill-btn"
              [class.is-active]="effectiveDirection() === opt.value"
              [disabled]="disabled()"
              [attr.aria-pressed]="effectiveDirection() === opt.value"
              (click)="configChange.emit({ direction: opt.value })"
            >
              {{ opt.label }}
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .vt-gif-settings {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-12, 12px);
      }

      .vt-undo-bar {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--ts-space-8, 8px);
      }

      .vt-undo-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 30px;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text-2);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: all 140ms ease;
      }

      .vt-undo-btn:hover:not(:disabled) {
        border-color: var(--accent);
        color: var(--text);
      }

      .vt-undo-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-field {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
      }

      .vt-field-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .vt-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-2);
      }

      .vt-play-once-label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 600;
        color: var(--text-2);
        cursor: pointer;
      }

      .vt-checkbox {
        width: 15px;
        height: 15px;
        accent-color: var(--accent);
        cursor: pointer;
      }

      .vt-pill-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 4px;
        padding: 3px;
        border-radius: 10px;
        background: var(--bg-surface-subtle);
        border: 1px solid var(--border-subtle);
      }

      .vt-pill-btn {
        border: 0;
        background: transparent;
        color: var(--text-2);
        font-size: 12px;
        font-weight: 600;
        padding: 7px 6px;
        border-radius: 7px;
        cursor: pointer;
        transition: all 140ms ease;
      }

      .vt-pill-btn:hover:not(:disabled) {
        color: var(--text);
      }

      .vt-pill-btn.is-active {
        background: var(--surface);
        color: var(--text);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
      }
    `,
  ],
})
export class GifSettingsComponent {
  readonly config = input.required<GifConfig>();
  readonly disabled = input<boolean>(false);
  readonly canUndo = input<boolean>(false);
  readonly canRedo = input<boolean>(false);

  readonly configChange = output<Partial<GifConfig>>();
  readonly undoRequested = output<void>();
  readonly redoRequested = output<void>();

  readonly copy = VIDEO_TRIMMER_CONTENT.editor;
  readonly loopTypes = LOOP_TYPE_OPTIONS;

  effectiveDirection(): 'forward' | 'reverse' {
    return this.config().direction === 'reverse' ? 'reverse' : 'forward';
  }

  onPlayOnceChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.configChange.emit({
      playOnce: checked,
      loopMode: checked ? '1' : 'infinite',
    });
  }
}
