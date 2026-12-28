import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { clamp } from '../lib/format';

@Component({
  selector: 'app-vt-progress-bar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt-progress-box">
      <div class="vt-progress-meta">
        <span role="status" aria-live="polite">{{ stage() }}</span>
        <div class="vt-progress-right">
          @if (percent() !== null) {
            <span>{{ percent() }}%</span>
          }
          @if (showCancel()) {
            <button
              type="button"
              class="vt-inline-cancel"
              (click)="cancelRequested.emit()"
            >
              {{ cancelLabel() }}
            </button>
          }
        </div>
      </div>
      <progress
        class="vt-progress"
        max="100"
        [attr.aria-label]="stage()"
        [attr.value]="percent()"
      ></progress>
    </div>
  `,
  styles: [
    `
      .vt-progress-box {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
      }

      .vt-progress-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 12px;
        color: var(--text-2);
        font-variant-numeric: tabular-nums;
      }

      .vt-progress-right {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .vt-inline-cancel {
        padding: 2px 8px;
        border-radius: 6px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-inline-cancel:hover {
        background: var(--bg-surface-subtle);
      }

      .vt-progress {
        -webkit-appearance: none;
        appearance: none;
        border: 0 solid;
        overflow: clip;
        width: 100%;
        height: 8px;
        border-radius: 999px;
        background: var(--border-subtle);
        container-type: inline-size;
      }

      .vt-progress:indeterminate {
        --vt-indeterminate-anim: vt-indeterminate 1.4s infinite linear;
      }

      .vt-progress::-webkit-progress-bar {
        background: transparent;
      }

      .vt-progress::-webkit-progress-value {
        background: var(--accent);
        border-radius: 999px;
        transition: inline-size 220ms ease;
        animation: var(--vt-indeterminate-anim, revert-rule);
      }

      .vt-progress::-moz-progress-bar {
        background: var(--accent);
        border-radius: 999px;
        transition: inline-size 220ms ease;
        animation: var(--vt-indeterminate-anim, revert-rule);
      }

      @keyframes vt-indeterminate {
        from,
        to {
          inline-size: 32%;
          margin-right: auto;
        }
        from {
          translate: -100%;
        }
        to {
          translate: 100cqi;
        }
      }
    `,
  ],
})
export class ProgressBarComponent {
  readonly stage = input.required<string>();
  readonly ratio = input<number | null>(null);
  readonly showCancel = input<boolean>(false);
  readonly cancelLabel = input<string>('Cancel');
  readonly cancelRequested = output<void>();

  percent(): number | null {
    const r = this.ratio();
    if (r === null || !Number.isFinite(r)) return null;
    return clamp(Math.round(r * 100), 0, 100);
  }
}
