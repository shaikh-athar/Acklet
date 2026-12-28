import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { HlmButtonImports, TsIconComponent, TsTooltipDirective } from '@acklet/tool-shell';
import { formatTime } from '../lib/format';
import type { SequenceClipEntry } from '../services/video-trimmer-state.service';

@Component({
  selector: 'app-vt-sequence-panel',
  standalone: true,
  imports: [TsIconComponent, TsTooltipDirective, HlmButtonImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="vt-studio-panel" aria-label="Sequence controls">
      <div class="vt-studio-panel-head">
        <div class="vt-studio-panel-title-wrap">
          <h3 class="vt-studio-panel-title">Sequence ({{ clips().length }})</h3>
        </div>
      </div>

      <div class="vt-panel-body">
        <p class="vt-seq-hint">
          Each clip keeps its own trim, crop, filters, and layers. Drag handles to reorder.
        </p>

        <button
          type="button"
          hlmBtn
          variant="outline"
          size="sm"
          class="vt-seq-add-btn"
          [disabled]="disabled()"
          [tsTooltip]="'Add another video or image to this sequence without replacing the current clip'"
          (click)="addClipRequested.emit()"
        >
          <span class="vt-film-plus-icon" aria-hidden="true">
            <ts-icon name="film" [size]="15" />
            <ts-icon name="plus" [size]="8" class="vt-film-plus-badge" />
          </span>
          <span>Add clip to sequence</span>
        </button>

        @if (clips().length > 1) {
          <label class="vt-seq-toggle-row" [class.is-disabled]="disabled()">
            <span class="vt-seq-toggle-text">Crossfade transitions</span>
            <input
              type="checkbox"
              role="switch"
              [checked]="transitionsEnabled()"
              [disabled]="disabled()"
              (change)="transitionsChange.emit($any($event.target).checked)"
              class="vt-seq-switch"
              aria-label="Toggle crossfade transitions between sequence clips"
            />
          </label>
        }

        <div class="vt-seq-list" role="list" aria-label="Sequence clips">
          @for (clip of clips(); track clip.id; let i = $index) {
            <div
              role="listitem"
              class="vt-seq-row"
              [class.is-active]="clip.id === activeClipId()"
              [class.is-drop-target]="dragOverIndex() === i"
              draggable="true"
              (dragstart)="onDragStart(i, $event)"
              (dragover)="onDragOver(i, $event)"
              (drop)="onDrop(i, $event)"
              (dragend)="dragIndex.set(null); dragOverIndex.set(null)"
              (click)="selectClip.emit(clip.id)"
            >
              <span class="vt-grip" title="Drag to reorder">
                <ts-icon name="grip-vertical" [size]="14" />
              </span>

              <span class="vt-seq-thumb">
                @if (clip.thumbnailUrl) {
                  <img [src]="clip.thumbnailUrl" [alt]="clip.name" class="vt-seq-thumb-img" />
                } @else {
                  <ts-icon [name]="clip.sourceKind === 'image' ? 'image' : 'film'" [size]="14" />
                }
              </span>

              <div class="vt-seq-info">
                <span class="vt-seq-name">{{ i + 1 }}. {{ clip.name }}</span>
                <span class="vt-seq-meta">
                  {{ formatDur(Math.max(0.1, clip.trimEnd - clip.trimStart)) }}
                  @if (clip.sourceKind === 'image') {
                    · Image
                  }
                </span>
              </div>

              @if (clips().length > 1) {
                <button
                  type="button"
                  class="vt-seq-del"
                  aria-label="Remove clip from sequence"
                  [disabled]="disabled()"
                  (click)="$event.stopPropagation(); removeClip.emit(clip.id)"
                >
                  <ts-icon name="trash-2" [size]="13" />
                </button>
              }
            </div>
          }
        </div>
      </div>
    </section>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-height: 0;
        width: 100%;
      }

      .vt-studio-panel {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
        flex: 1 1 auto;
        min-height: 0;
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
        gap: 8px;
      }

      .vt-studio-panel-title {
        margin: 0;
        font-size: 13px;
        font-weight: 700;
        color: var(--text);
      }

      .vt-studio-close-btn {
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        border: 1px solid var(--border-subtle);
        border-radius: 6px;
        background: var(--surface);
        color: var(--text-2);
        cursor: pointer;
      }

      .vt-studio-close-btn:hover {
        color: var(--text);
        border-color: var(--border-strong);
      }

      .vt-panel-body {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
        flex: 1 1 auto;
        min-height: 0;
      }

      .vt-seq-hint {
        margin: 0;
        font-size: 11.5px;
        line-height: 1.4;
        color: var(--text-2);
      }

      .vt-seq-add-btn {
        width: 100%;
        justify-content: center;
        gap: 8px;
      }

      .vt-film-plus-icon {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 16px;
      }

      .vt-film-plus-badge {
        position: absolute;
        right: -2px;
        bottom: -2px;
        background: var(--accent, #2563eb);
        color: #ffffff;
        border-radius: 999px;
        width: 10px;
        height: 10px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 0 0 1.5px var(--surface, #ffffff);
      }

      .vt-seq-toggle-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 10px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
        cursor: pointer;
      }

      .vt-seq-switch {
        width: 32px;
        height: 18px;
        accent-color: var(--accent, #2563eb);
        cursor: pointer;
      }

      .vt-seq-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        overflow-y: auto;
        min-height: 0;
        padding-right: 2px;
      }

      .vt-seq-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 8px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        cursor: pointer;
        transition: border-color 140ms ease, background 140ms ease;
      }

      .vt-seq-row:hover {
        border-color: var(--border-strong);
      }

      .vt-seq-row.is-active {
        border-color: var(--accent, #2563eb);
        background: color-mix(in srgb, var(--accent, #2563eb) 10%, transparent);
      }

      .vt-seq-row.is-drop-target {
        border-style: dashed;
        border-color: var(--accent, #2563eb);
      }

      .vt-grip {
        display: inline-flex;
        color: var(--text-3);
        cursor: grab;
        flex-shrink: 0;
      }

      .vt-seq-thumb {
        width: 44px;
        height: 28px;
        border-radius: 5px;
        background: var(--bg-surface-subtle);
        border: 1px solid var(--border-subtle);
        overflow: hidden;
        display: grid;
        place-items: center;
        color: var(--text-2);
        flex-shrink: 0;
      }

      .vt-seq-thumb-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .vt-seq-info {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .vt-seq-name {
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .vt-seq-meta {
        font-size: 11px;
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
      }

      .vt-seq-del {
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--text-3);
        cursor: pointer;
        flex-shrink: 0;
      }

      .vt-seq-del:hover:not(:disabled) {
        color: var(--error, #ef4444);
        background: color-mix(in srgb, var(--error, #ef4444) 12%, transparent);
      }
    `,
  ],
})
export class SequencePanelComponent {
  readonly clips = input.required<readonly SequenceClipEntry[]>();
  readonly activeClipId = input<string | null>(null);
  readonly transitionsEnabled = input<boolean>(false);
  readonly disabled = input<boolean>(false);

  readonly closePanel = output<void>();
  readonly addClipRequested = output<void>();
  readonly selectClip = output<string>();
  readonly removeClip = output<string>();
  readonly reorderClips = output<{ fromIndex: number; toIndex: number }>();
  readonly transitionsChange = output<boolean>();

  readonly Math = Math;
  readonly dragIndex = signal<number | null>(null);
  readonly dragOverIndex = signal<number | null>(null);

  formatDur(seconds: number): string {
    return formatTime(seconds);
  }

  onDragStart(index: number, event: DragEvent): void {
    this.dragIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onDragOver(index: number, event: DragEvent): void {
    event.preventDefault();
    if (this.dragOverIndex() !== index) {
      this.dragOverIndex.set(index);
    }
  }

  onDrop(index: number, event: DragEvent): void {
    event.preventDefault();
    const from = this.dragIndex();
    this.dragIndex.set(null);
    this.dragOverIndex.set(null);
    if (from !== null && from !== index) {
      this.reorderClips.emit({ fromIndex: from, toIndex: index });
    }
  }
}
