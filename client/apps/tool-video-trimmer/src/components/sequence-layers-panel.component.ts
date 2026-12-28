import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TsIconComponent, TsTooltipDirective } from '@acklet/tool-shell';
import { formatTime } from '../lib/format';
import { getBundledSticker, getStickerAssetUrl } from '../lib/gif-studio';
import type { GifLayerItem, VideoAnnotation } from '../lib/presets';
import type { SequenceClipEntry } from '../services/video-trimmer-state.service';

export interface SequenceLayerRowItem {
  readonly rowKey: string;
  readonly clipId: string;
  readonly clipIndex: number;
  readonly clipLabel: string;
  readonly source: 'layer' | 'annotation';
  readonly sourceIndex: number;
  readonly itemId: string;
  readonly typeLabel: string;
  readonly name: string;
  readonly startTime: number;
  readonly endTime: number;
  readonly thumbUrl: string | null;
  readonly color: string | null;
  readonly icon: string;
  readonly isSelected: boolean;
}

function resolveGifLayerTypeLabel(layer: GifLayerItem): string {
  if (layer.kind === 'caption') return 'Caption';
  if (layer.provider === 'giphy') {
    const id = (layer.externalId ?? '').toLowerCase();
    const nm = layer.name.toLowerCase();
    if (id.includes('emoji') || nm.includes('emoji')) return 'Emoji';
    return 'GIF';
  }
  if (layer.stickerId) {
    const st = getBundledSticker(layer.stickerId);
    if (st?.category === 'emoji') return 'Emoji';
  }
  return 'Sticker';
}

function resolveAnnotationIcon(ann: VideoAnnotation): string {
  switch (ann.type) {
    case 'rectangle':
      return 'square';
    case 'circle':
      return 'circle';
    case 'arrow':
      return 'arrow-up-right';
    case 'freehand':
      return 'signature';
    case 'blur':
      return 'opacity';
    case 'pixelate':
      return 'grid-3x3';
    case 'solid':
      return 'paint-bucket';
    default:
      return 'pen-tool';
  }
}

function resolveAnnotationTypeLabel(ann: VideoAnnotation): string {
  switch (ann.type) {
    case 'rectangle':
      return 'Rectangle';
    case 'circle':
      return 'Circle';
    case 'arrow':
      return 'Arrow';
    case 'freehand':
      return 'Freehand';
    case 'blur':
      return 'Blur';
    case 'pixelate':
      return 'Pixelate';
    case 'solid':
      return 'Solid fill';
    default:
      return 'Annotation';
  }
}

@Component({
  selector: 'app-vt-sequence-layers-panel',
  standalone: true,
  imports: [TsIconComponent, TsTooltipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="vt-studio-panel" aria-label="Sequence layers panel">
      <div class="vt-studio-panel-head">
        <div class="vt-studio-panel-title-wrap">
          <h3 class="vt-studio-panel-title">Layers ({{ rows().length }})</h3>
        </div>
      </div>

      <div class="vt-panel-body">
        @if (rows().length === 0) {
          <p class="vt-layers-empty">
            Nothing added yet. Captions, stickers, and annotations appear here.
          </p>
        } @else {
          <div class="vt-seq-layers-list" role="list" aria-label="All sequence layers">
            @for (row of rows(); track row.rowKey) {
              <div
                role="listitem"
                class="vt-sl-row"
                [class.is-selected]="row.isSelected"
                [class.is-drop-target]="isDropAllowed(row) && dropTargetKey() === row.rowKey"
                [class.is-drop-blocked]="dragItem() !== null && !isDropAllowed(row) && hoverBlockedKey() === row.rowKey"
                [attr.data-clip-id]="row.clipId"
                [attr.data-source]="row.source"
                draggable="true"
                (dragstart)="onDragStart(row, $event)"
                (dragover)="onDragOver(row, $event)"
                (dragleave)="onDragLeave(row)"
                (drop)="onDrop(row, $event)"
                (dragend)="clearDrag()"
                (click)="onSelectRow(row)"
              >
                <span
                  class="vt-sl-grip"
                  [tsTooltip]="'Drag to reorder within ' + row.clipLabel"
                  [attr.aria-label]="'Drag to reorder within ' + row.clipLabel"
                >
                  <ts-icon name="grip-vertical" [size]="14" />
                </span>

                <span class="vt-sl-thumb" aria-hidden="true">
                  @if (row.thumbUrl) {
                    <img [src]="row.thumbUrl" [alt]="row.name" class="vt-sl-thumb-img" />
                  } @else if (row.source === 'layer' && row.typeLabel === 'Caption') {
                    <span class="vt-sl-thumb-aa" [style.color]="row.color || '#ffffff'">Aa</span>
                  } @else {
                    <ts-icon [name]="row.icon" [size]="14" />
                  }
                </span>

                <div class="vt-sl-main">
                  <div class="vt-sl-top">
                    <span class="vt-sl-name">{{ row.name }}</span>
                    <span class="vt-sl-clip-pill">{{ row.clipLabel }}</span>
                  </div>
                  <div class="vt-sl-meta">
                    <span class="vt-sl-type">{{ row.typeLabel }}</span>
                    <span class="vt-sl-time">{{ format(row.startTime) }} – {{ format(row.endTime) }}</span>
                  </div>
                </div>

                <button
                  type="button"
                  class="vt-sl-del"
                  [disabled]="disabled()"
                  [tsTooltip]="'Delete ' + row.typeLabel.toLowerCase()"
                  [attr.aria-label]="'Delete ' + row.name"
                  (click)="$event.stopPropagation(); deleteItem.emit({ clipId: row.clipId, source: row.source, itemId: row.itemId })"
                >
                  <ts-icon name="trash-2" [size]="13" />
                </button>
              </div>
            }
          </div>
        }
      </div>
    </section>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        min-height: 0;
        width: 100%;
      }

      .vt-studio-panel {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
        flex: 1 1 0%;
        min-height: 0;
      }

      .vt-studio-panel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        flex-shrink: 0;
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

      .vt-panel-body {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
        flex: 1 1 0%;
        min-height: 0;
      }

      .vt-layers-empty {
        margin: 0;
        padding: 16px 12px;
        border-radius: 10px;
        border: 1px dashed var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text-2);
        font-size: 12px;
        line-height: 1.45;
        text-align: center;
      }

      .vt-seq-layers-list {
        display: flex;
        flex-direction: column;
        gap: 6px;
        flex: 1 1 0%;
        min-height: 0;
        overflow-y: auto;
        padding-right: 2px;
        scrollbar-width: thin;
        scrollbar-color: var(--border-strong) transparent;
      }

      .vt-sl-row {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 8px;
        border-radius: 9px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        cursor: pointer;
        transition: border-color 140ms ease, background 140ms ease, opacity 140ms ease;
      }

      .vt-sl-row:hover {
        border-color: var(--border-strong);
        background: var(--bg-surface-subtle);
      }

      .vt-sl-row.is-selected {
        border-color: var(--tool-accent, var(--accent, #2563EB));
        background: var(--accent-soft);
      }

      .vt-sl-row.is-drop-target {
        border-color: var(--tool-accent, var(--accent, #2563EB));
        box-shadow: 0 -2px 0 0 var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-sl-row.is-drop-blocked {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-sl-grip {
        color: var(--text-3);
        cursor: grab;
        display: grid;
        place-items: center;
        flex-shrink: 0;
      }

      .vt-sl-thumb {
        width: 28px;
        height: 28px;
        border-radius: 6px;
        border: 1px solid var(--border-subtle);
        background: #0f172a;
        color: #ffffff;
        display: grid;
        place-items: center;
        overflow: hidden;
        flex-shrink: 0;
      }

      .vt-sl-thumb-img {
        width: 24px;
        height: 24px;
        object-fit: contain;
      }

      .vt-sl-thumb-aa {
        font-size: 11px;
        font-weight: 800;
      }

      .vt-sl-main {
        flex: 1 1 0%;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .vt-sl-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        min-width: 0;
      }

      .vt-sl-name {
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .vt-sl-clip-pill {
        flex-shrink: 0;
        padding: 1px 6px;
        border-radius: 999px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text-2);
        font-size: 10px;
        font-weight: 600;
      }

      .vt-sl-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        font-size: 11px;
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
      }

      .vt-sl-type {
        color: var(--text-2);
        font-weight: 500;
      }

      .vt-sl-del {
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        padding: 0;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--text-3);
        cursor: pointer;
        flex-shrink: 0;
      }

      .vt-sl-del:hover:not(:disabled) {
        background: rgba(239, 68, 68, 0.12);
        color: #ef4444;
      }

      .vt-sl-del:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
    `,
  ],
})
export class SequenceLayersPanelComponent {
  readonly clips = input.required<readonly SequenceClipEntry[]>();
  readonly activeClipId = input<string | null>(null);
  readonly activeLayers = input<readonly GifLayerItem[]>([]);
  readonly activeAnnotations = input<readonly VideoAnnotation[]>([]);
  readonly selectedLayerId = input<string | null>(null);
  readonly selectedAnnotationId = input<string | null>(null);
  readonly disabled = input<boolean>(false);

  readonly selectItem = output<{
    clipId: string;
    source: 'layer' | 'annotation';
    itemId: string;
    startTime: number;
  }>();
  readonly deleteItem = output<{
    clipId: string;
    source: 'layer' | 'annotation';
    itemId: string;
  }>();
  readonly reorderItem = output<{
    clipId: string;
    source: 'layer' | 'annotation';
    fromIndex: number;
    toIndex: number;
  }>();

  readonly dragItem = signal<SequenceLayerRowItem | null>(null);
  readonly dropTargetKey = signal<string | null>(null);
  readonly hoverBlockedKey = signal<string | null>(null);

  readonly rows = computed<readonly SequenceLayerRowItem[]>(() => {
    const list = this.clips();
    const actId = this.activeClipId();
    const selLayerId = this.selectedLayerId();
    const selAnnId = this.selectedAnnotationId();
    const out: SequenceLayerRowItem[] = [];

    list.forEach((clip, clipIndex) => {
      const isAct = clip.id === actId;
      const clipLabel = `Clip ${clipIndex + 1}`;
      const layers = isAct ? this.activeLayers() : clip.gif.layers;
      const anns = isAct ? this.activeAnnotations() : clip.annotations;
      const clipItems: SequenceLayerRowItem[] = [];

      layers.forEach((layer, sourceIndex) => {
        const stUrl =
          layer.kind === 'sticker'
            ? (layer.externalPreviewUrl ||
              layer.externalAnimatedUrl ||
              (layer.stickerId ? getStickerAssetUrl(getBundledSticker(layer.stickerId)!) : null))
            : null;
        clipItems.push({
          rowKey: `${clip.id}:layer:${layer.id}`,
          clipId: clip.id,
          clipIndex,
          clipLabel,
          source: 'layer',
          sourceIndex,
          itemId: layer.id,
          typeLabel: resolveGifLayerTypeLabel(layer),
          name: layer.name || layer.text || 'Layer',
          startTime: Math.min(layer.startTime, layer.endTime),
          endTime: Math.max(layer.startTime, layer.endTime),
          thumbUrl: stUrl && stUrl.length > 0 ? stUrl : null,
          color: layer.color ?? null,
          icon: layer.kind === 'caption' ? 'type' : 'smile',
          isSelected: isAct && selLayerId === layer.id,
        });
      });

      anns.forEach((ann, sourceIndex) => {
        const clipMaxDur = Math.max(0.1, clip.meta.duration || clip.trimEnd || 0);
        const startT = Math.max(0, Math.min(ann.startTime, ann.endTime));
        const endT = Math.min(clipMaxDur, Math.max(ann.startTime, ann.endTime));
        clipItems.push({
          rowKey: `${clip.id}:annotation:${ann.id}`,
          clipId: clip.id,
          clipIndex,
          clipLabel,
          source: 'annotation',
          sourceIndex,
          itemId: ann.id,
          typeLabel: resolveAnnotationTypeLabel(ann),
          name: resolveAnnotationTypeLabel(ann),
          startTime: startT,
          endTime: Math.max(startT, endT),
          thumbUrl: null,
          color: ann.color,
          icon: resolveAnnotationIcon(ann),
          isSelected: isAct && selAnnId === ann.id,
        });
      });

      out.push(...clipItems);
    });

    return out;
  });

  format(seconds: number): string {
    return formatTime(Math.max(0, seconds));
  }

  onSelectRow(row: SequenceLayerRowItem): void {
    this.selectItem.emit({
      clipId: row.clipId,
      source: row.source,
      itemId: row.itemId,
      startTime: row.startTime,
    });
  }

  isDropAllowed(target: SequenceLayerRowItem): boolean {
    const src = this.dragItem();
    return Boolean(
      src &&
      src.clipId === target.clipId &&
      src.source === target.source &&
      src.rowKey !== target.rowKey
    );
  }

  onDragStart(row: SequenceLayerRowItem, event: DragEvent): void {
    if (this.disabled()) {
      event.preventDefault();
      return;
    }
    this.dragItem.set(row);
    event.dataTransfer?.setData('text/plain', row.rowKey);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
    }
  }

  onDragOver(target: SequenceLayerRowItem, event: DragEvent): void {
    const src = this.dragItem();
    if (!src) return;
    if (this.isDropAllowed(target)) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      this.dropTargetKey.set(target.rowKey);
      this.hoverBlockedKey.set(null);
    } else {
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
      this.dropTargetKey.set(null);
      this.hoverBlockedKey.set(target.rowKey);
    }
  }

  onDragLeave(target: SequenceLayerRowItem): void {
    if (this.dropTargetKey() === target.rowKey) this.dropTargetKey.set(null);
    if (this.hoverBlockedKey() === target.rowKey) this.hoverBlockedKey.set(null);
  }

  onDrop(target: SequenceLayerRowItem, event: DragEvent): void {
    const src = this.dragItem();
    this.clearDrag();
    if (!src || src.clipId !== target.clipId || src.source !== target.source) return;
    event.preventDefault();
    if (src.sourceIndex === target.sourceIndex) return;
    this.reorderItem.emit({
      clipId: src.clipId,
      source: src.source,
      fromIndex: src.sourceIndex,
      toIndex: target.sourceIndex,
    });
  }

  clearDrag(): void {
    this.dragItem.set(null);
    this.dropTargetKey.set(null);
    this.hoverBlockedKey.set(null);
  }
}
