import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { GifEstimateResult } from '../lib/estimate';
import { formatBytes } from '../lib/format';
import type { GifExportFormat } from '../lib/presets';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

@Component({
  selector: 'app-vt-size-estimate',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt-estimate-box" aria-live="polite">
      <div class="vt-estimate-grid">
        <div class="vt-estimate-item">
          <span class="vt-est-label">{{ copy.estFramesLabel }}</span>
          <span class="vt-est-val">{{ estimate().frames.toLocaleString() }}</span>
        </div>
        <div class="vt-estimate-item" [class.is-active-fmt]="exportFormat() === 'gif'">
          <span class="vt-est-label">{{ copy.estGifSizeLabel }}</span>
          <span class="vt-est-val">{{ formattedGifSize() }}</span>
        </div>
        <div class="vt-estimate-item" [class.is-active-fmt]="exportFormat() === 'mp4'">
          <span class="vt-est-label">{{ copy.estMp4SizeLabel }}</span>
          <span class="vt-est-val">{{ formattedMp4Size() }}</span>
        </div>
      </div>

      @if (exportFormat() === 'gif' && estimate().withinTarget !== null && targetMB() !== null) {
        <div
          class="vt-est-status"
          [class.is-ok]="estimate().withinTarget === true"
          [class.is-over]="estimate().withinTarget === false"
        >
          <span>{{ targetStatusText() }}</span>
          @if (estimate().withinTarget === false) {
            <button type="button" class="vt-fit-btn" (click)="fitToTarget.emit()">
              {{ copy.fitTargetLabel }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      .vt-estimate-box {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
      }

      .vt-estimate-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 8px;
      }

      .vt-estimate-item {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 4px 6px;
        border-radius: 8px;
      }

      .vt-estimate-item.is-active-fmt {
        background: var(--surface);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.05);
      }

      .vt-est-label {
        font-size: 11px;
        color: var(--text-3);
      }

      .vt-est-val {
        font-size: 14px;
        font-weight: 700;
        color: var(--text);
        font-variant-numeric: tabular-nums;
      }

      .vt-est-status {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-top: 8px;
        border-top: 1px solid var(--border-subtle);
        font-size: 12px;
      }

      .vt-est-status.is-ok {
        color: var(--success);
      }

      .vt-est-status.is-over {
        color: var(--warning);
      }

      .vt-fit-btn {
        background: transparent;
        border: 0;
        padding: 0;
        color: var(--accent-strong);
        font-size: 12px;
        font-weight: 600;
        text-decoration: underline;
        cursor: pointer;
      }
    `,
  ],
})
export class SizeEstimateComponent {
  readonly estimate = input.required<GifEstimateResult>();
  readonly targetMB = input<number | null>(null);
  readonly exportFormat = input<GifExportFormat>('gif');
  readonly fitToTarget = output<void>();

  readonly copy = VIDEO_TRIMMER_CONTENT.editor;

  formattedGifSize(): string {
    const bytes = this.estimate().estimatedBytes;
    return bytes > 0 ? `~${formatBytes(bytes)}` : '—';
  }

  formattedMp4Size(): string {
    const bytes = this.estimate().estimatedMp4Bytes;
    return bytes > 0 ? `~${formatBytes(bytes)}` : '—';
  }

  targetStatusText(): string {
    const within = this.estimate().withinTarget;
    const t = this.targetMB();
    if (within === true) return `Within ${t} MB target`;
    return `May exceed ${t} MB target`;
  }
}
