import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  input,
  output,
  signal,
} from '@angular/core';
import { TsIconComponent, TsTooltipDirective, createAnimatedDisclosure } from '@acklet/tool-shell';
import { clamp, formatTime } from '../lib/format';
import type { ChapterMarker, TimelineZoom } from '../lib/presets';
import { MIN_CLIP_SECONDS } from '../lib/validation';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

const ZOOM_OPTIONS: readonly TimelineZoom[] = [1, 2, 4, 8];

@Component({
  selector: 'app-vt-timeline-trim',
  standalone: true,
  imports: [TsIconComponent, TsTooltipDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt-timeline-wrap">
      <!-- Scrollable Zoom Viewport + Frame Grid -->
      <div class="vt-track-viewport">
        <div
          #trackEl
          [attr.aria-label]="copy.timelineAria"
          class="vt-track"
          [class.has-frame-grid]="zoom() >= 4"
          [style.width.%]="zoom() * 100"
          (pointerdown)="onTrackPointerDown($event)"
          (pointermove)="onPointerMove($event)"
          (pointerup)="onPointerUp()"
          (pointercancel)="onPointerUp()"
        >
          <div class="vt-filmstrip" aria-hidden="true">
            @for (frame of thumbnails(); track $index) {
              <img [src]="frame" alt="" class="vt-film-frame" />
            }
          </div>
          @if (zoom() >= 4) {
            <div class="vt-frame-grid" aria-hidden="true"></div>
          }
          <div class="vt-dim vt-dim--left" [style.width.%]="startPct()"></div>
          <div class="vt-dim vt-dim--right" [style.width.%]="100 - endPct()"></div>
          <div
            class="vt-selection"
            [style.left.%]="startPct()"
            [style.width.%]="selectionPct()"
          ></div>

          <!-- In-memory Chapter Marker Pins -->
          @for (mk of markers(); track mk.id) {
            <button
              type="button"
              class="vt-marker-pin"
              [style.left.%]="markerPct(mk.time)"
              [tsTooltip]="mk.label + ' (' + format(mk.time) + ')'"
              [attr.aria-label]="mk.label"
              (pointerdown)="$event.stopPropagation()"
              (click)="seek.emit(mk.time)"
            >
              <ts-icon name="flag" [size]="10" />
            </button>
          }

          <div class="vt-playhead" [style.left.%]="playPct()">
            <span class="vt-playhead-dot"></span>
          </div>

          <button
            type="button"
            data-handle="start"
            role="slider"
            [attr.aria-label]="copy.startSliderAria"
            [attr.aria-valuemin]="0"
            [attr.aria-valuemax]="duration().toFixed(2)"
            [attr.aria-valuenow]="start().toFixed(2)"
            [attr.aria-valuetext]="format(start())"
            [style.left.%]="startPct()"
            class="vt-handle vt-handle--start"
            (pointerdown)="onHandlePointerDown($event, 'start')"
            (pointermove)="onPointerMove($event)"
            (pointerup)="onPointerUp()"
            (pointercancel)="onPointerUp()"
            (keydown)="onHandleKeydown($event, 'start')"
          >
            <span class="vt-handle-grip"></span>
          </button>

          <button
            type="button"
            data-handle="end"
            role="slider"
            [attr.aria-label]="copy.endSliderAria"
            [attr.aria-valuemin]="0"
            [attr.aria-valuemax]="duration().toFixed(2)"
            [attr.aria-valuenow]="end().toFixed(2)"
            [attr.aria-valuetext]="format(end())"
            [style.left.%]="endPct()"
            class="vt-handle vt-handle--end"
            (pointerdown)="onHandlePointerDown($event, 'end')"
            (pointermove)="onPointerMove($event)"
            (pointerup)="onPointerUp()"
            (pointercancel)="onPointerUp()"
            (keydown)="onHandleKeydown($event, 'end')"
          >
            <span class="vt-handle-grip"></span>
          </button>
        </div>
      </div>

      <!-- Single Compact Timeline Toolbar: Zoom (1x..8x) + Combined Markers Popover -->
      @if (showZoomAndMarkers()) {
        <div class="vt-ticks">
          <div class="vt-zoom-segmented" role="group" [attr.aria-label]="copy.zoomLabel">
            @for (z of zoomOptions; track z) {
              <button
                type="button"
                class="vt-zoom-btn"
                [class.is-active]="zoom() === z"
                (click)="zoomChange.emit(z)"
              >
                {{ z }}×
              </button>
            }
          </div>

          <div #markerPopoverWrap class="vt-marker-popover-wrap">
            <button
              type="button"
              class="vt-tick-btn"
              [class.is-active]="markersDisclosure.open()"
              [attr.aria-expanded]="markersDisclosure.open()"
              (click)="toggleMarkersPopover($event)"
            >
              <ts-icon name="flag" [size]="12" />
              <span>{{ copy.markersBtn }} ({{ markers().length }})</span>
            </button>
            @if (markersDisclosure.rendered()) {
              <div
                class="vt-marker-popover"
                [class.is-closing]="markersDisclosure.closing()"
                role="dialog"
                [attr.aria-label]="copy.markersBtn"
                (click)="$event.stopPropagation()"
              >
                <div class="vt-marker-popover-actions">
                  <button
                    type="button"
                    class="vt-popover-action-btn vt-popover-add-btn"
                    [disabled]="duration() <= 0"
                    (click)="markerAdd.emit()"
                  >
                    <ts-icon name="plus" [size]="12" />
                    <span>{{ copy.addMarkerBtn }}</span>
                  </button>
                  <button
                    type="button"
                    class="vt-popover-action-btn"
                    [disabled]="markers().length === 0"
                    (click)="markerExport.emit()"
                  >
                    <ts-icon name="file-text" [size]="12" />
                    <span>{{ copy.exportMarkersBtn }}</span>
                  </button>
                </div>
                @if (markers().length === 0) {
                  <p class="vt-marker-empty">{{ copy.markersEmptyHint }}</p>
                } @else {
                  <div class="vt-marker-popover-list">
                    @for (mk of markers(); track mk.id) {
                      <div class="vt-marker-row">
                        <button
                          type="button"
                          class="vt-marker-time"
                          (click)="seek.emit(mk.time)"
                        >
                          {{ format(mk.time) }}
                        </button>
                        @if (editingMarkerId() === mk.id) {
                          <input
                            type="text"
                            class="vt-marker-input"
                            maxlength="48"
                            [value]="mk.label"
                            aria-label="Marker title"
                            (keydown.enter)="$any($event.target).blur()"
                            (keydown.escape)="cancelMarkerEdit($event)"
                            (blur)="commitMarkerEdit(mk.id, $any($event.target).value)"
                          />
                        } @else {
                          <button
                            type="button"
                            class="vt-marker-label"
                            (click)="startMarkerEdit(mk.id)"
                          >
                            {{ mk.label }}
                          </button>
                        }
                        <button
                          type="button"
                          class="vt-marker-del"
                          aria-label="Delete marker"
                          (click)="markerDelete.emit(mk.id)"
                        >
                          <ts-icon name="x" [size]="11" />
                        </button>
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </div>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .vt-timeline-wrap {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
      }

      .vt-track-viewport {
        width: 100%;
        overflow-x: auto;
        overflow-y: visible;
        padding-inline: 14px;
        box-sizing: border-box;
      }

      .vt-track {
        position: relative;
        height: 52px;
        min-width: 100%;
        background: var(--bg-surface-subtle);
        border-top: 1px solid var(--border-subtle);
        border-bottom: 1px solid var(--border-subtle);
        touch-action: none;
        user-select: none;
        cursor: pointer;
      }

      .vt-filmstrip {
        position: absolute;
        inset: 0;
        display: flex;
        overflow: hidden;
        pointer-events: none;
      }

      .vt-film-frame {
        flex: 1 1 0;
        min-width: 0;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .vt-frame-grid {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 2;
        background-image: repeating-linear-gradient(
          to right,
          rgba(255, 255, 255, 0.22) 0,
          rgba(255, 255, 255, 0.22) 1px,
          transparent 1px,
          transparent 16px
        );
      }

      .vt-dim {
        position: absolute;
        inset-block: 0;
        background: rgba(15, 23, 42, 0.56);
        pointer-events: none;
        z-index: 1;
      }

      .vt-dim--left {
        left: 0;
      }

      .vt-dim--right {
        right: 0;
      }

      .vt-selection {
        position: absolute;
        inset-block: -1px;
        border-top: 2px solid var(--accent);
        border-bottom: 2px solid var(--accent);
        background: color-mix(in srgb, var(--accent) 12%, transparent);
        pointer-events: none;
        z-index: 2;
      }

      .vt-marker-pin {
        position: absolute;
        top: -2px;
        transform: translateX(-50%);
        width: 16px;
        height: 16px;
        padding: 0;
        border: 1px solid var(--surface);
        border-radius: 999px;
        background: var(--tool-accent, var(--accent, #2563EB));
        color: #ffffff;
        display: grid;
        place-items: center;
        cursor: pointer;
        z-index: 4;
      }

      .vt-playhead {
        position: absolute;
        inset-block: -4px;
        width: 2px;
        background: var(--text);
        transform: translateX(-1px);
        pointer-events: none;
        z-index: 3;
      }

      .vt-playhead-dot {
        position: absolute;
        top: -3px;
        left: 50%;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--text);
        transform: translateX(-50%);
      }

      .vt-handle {
        position: absolute;
        inset-block: -2px;
        width: 14px;
        padding: 0;
        border: 0;
        background: var(--accent);
        display: grid;
        place-items: center;
        cursor: ew-resize;
        z-index: 4;
        touch-action: none;
      }

      .vt-handle:hover {
        background: var(--accent-hover);
      }

      .vt-handle--start {
        transform: translateX(-100%);
        border-radius: 6px 0 0 6px;
      }

      .vt-handle--end {
        border-radius: 0 6px 6px 0;
      }

      .vt-handle-grip {
        width: 2px;
        height: 16px;
        border-radius: 1px;
        background: var(--accent-ink);
        opacity: 0.92;
      }

      .vt-ticks {
        display: flex;
        flex-wrap: nowrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
        font-variant-numeric: tabular-nums;
      }

      .vt-marker-popover-actions {
        display: flex;
        align-items: center;
        gap: var(--ts-space-8, 8px);
        padding-bottom: 10px;
        margin-bottom: 10px;
        border-bottom: 1px solid var(--border-subtle);
      }

      .vt-popover-action-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        height: 30px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
        flex-shrink: 0;
        transition: border-color 140ms ease, background-color 140ms ease;
      }

      .vt-popover-add-btn {
        flex: 1 1 auto;
        min-width: 0;
      }

      .vt-popover-action-btn:hover:not(:disabled) {
        border-color: var(--accent-border);
        background: var(--accent-soft);
      }

      .vt-popover-action-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-tick-btn {
        display: inline-flex;
        align-items: center;
        gap: var(--ts-space-4, 4px);
        padding: var(--ts-space-4, 4px) var(--ts-space-8, 8px);
        border-radius: 7px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
      }

      .vt-tick-btn:hover:not(:disabled),
      .vt-tick-btn.is-active {
        border-color: var(--accent-border);
        background: var(--accent-soft);
      }

      .vt-tick-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-zoom-segmented {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        padding: 2px;
        border-radius: 7px;
        background: var(--surface-2, rgba(15, 23, 42, 0.05));
      }

      :host-context([data-theme='dark']) .vt-zoom-segmented,
      [data-theme='dark'] .vt-zoom-segmented {
        background: rgba(255, 255, 255, 0.06);
      }

      .vt-zoom-btn {
        min-width: 26px;
        height: 22px;
        padding: 0 5px;
        border: 0;
        border-radius: 5px;
        background: transparent;
        color: var(--text-3);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-zoom-btn.is-active {
        background: var(--surface);
        color: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-marker-popover-wrap {
        position: relative;
        display: inline-flex;
      }

      .vt-marker-popover {
        position: absolute;
        right: 0;
        bottom: calc(100% + 8px);
        width: 288px;
        max-width: calc(100vw - 32px);
        max-height: 240px;
        overflow-y: auto;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid var(--border-subtle);
        background: var(--ts-surface-raised, var(--surface));
        box-shadow: 0 14px 32px rgba(15, 23, 42, 0.16);
        z-index: 40;
        transform-origin: bottom right;
        animation: vtMarkerOpen 180ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }

      .vt-marker-popover.is-closing {
        pointer-events: none;
        animation: vtMarkerClose 155ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
      }

      @keyframes vtMarkerOpen {
        from {
          opacity: 0;
          translate: 0 6px;
          scale: 0.95;
        }
        to {
          opacity: 1;
          translate: 0 0;
          scale: 1;
        }
      }

      @keyframes vtMarkerClose {
        from {
          opacity: 1;
          translate: 0 0;
          scale: 1;
        }
        to {
          opacity: 0;
          translate: 0 6px;
          scale: 0.95;
        }
      }

      :host-context([data-theme='dark']) .vt-marker-popover,
      [data-theme='dark'] .vt-marker-popover {
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45);
      }

      .vt-marker-empty {
        margin: 0;
        font-size: 12px;
        color: var(--text-3);
      }

      .vt-marker-popover-list {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-4, 4px);
      }

      .vt-marker-row {
        display: flex;
        align-items: center;
        gap: var(--ts-space-8, 8px);
        padding: 4px 6px;
        border-radius: 6px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        font-size: 11.5px;
      }

      .vt-marker-time {
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--tool-accent, var(--accent, #2563EB));
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        cursor: pointer;
        flex-shrink: 0;
      }

      .vt-marker-label {
        flex: 1;
        min-width: 0;
        text-align: left;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--text);
        font-size: 11.5px;
        cursor: pointer;
      }

      .vt-marker-input {
        flex: 1;
        min-width: 0;
        height: 20px;
        padding: 0 4px;
        border-radius: 4px;
        border: 1px solid var(--tool-accent, var(--accent, #2563EB));
        background: var(--surface);
        color: var(--text);
        font-size: 11.5px;
      }

      .vt-marker-del {
        display: grid;
        place-items: center;
        width: 18px;
        height: 18px;
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--text-3);
        cursor: pointer;
        flex-shrink: 0;
      }
    `,
  ],
})
export class TimelineTrimComponent implements OnDestroy {
  readonly duration = input<number>(0);
  readonly start = input<number>(0);
  readonly end = input<number>(0);
  readonly currentTime = input<number>(0);
  readonly thumbnails = input<readonly string[]>([]);
  readonly zoom = input<TimelineZoom>(1);
  readonly markers = input<readonly ChapterMarker[]>([]);
  readonly showZoomAndMarkers = input<boolean>(false);

  readonly startChange = output<number>();
  readonly endChange = output<number>();
  readonly seek = output<number>();
  readonly zoomChange = output<TimelineZoom>();
  readonly markerAdd = output<void>();
  readonly markerRename = output<{ id: string; label: string }>();
  readonly markerDelete = output<string>();
  readonly markerExport = output<void>();

  @ViewChild('trackEl') trackEl?: ElementRef<HTMLDivElement>;
  @ViewChild('markerPopoverWrap') markerPopoverWrap?: ElementRef<HTMLElement>;

  readonly copy = VIDEO_TRIMMER_CONTENT.editor;
  readonly zoomOptions = ZOOM_OPTIONS;
  readonly editingMarkerId = signal<string | null>(null);
  readonly markersDisclosure = createAnimatedDisclosure(170);
  private cancelMarker = false;
  private dragKind: 'start' | 'end' | 'scrub' | null = null;

  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: Event): void {
    if (!this.markersDisclosure.open()) return;
    const target = event.target as Node | null;
    if (target && !this.markerPopoverWrap?.nativeElement.contains(target)) {
      this.markersDisclosure.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.markersDisclosure.open()) {
      this.markersDisclosure.close();
    }
  }

  ngOnDestroy(): void {
    this.markersDisclosure.destroy();
  }

  toggleMarkersPopover(event?: Event): void {
    event?.stopPropagation();
    this.markersDisclosure.toggle();
  }

  startPct(): number {
    const dur = this.duration() > 0 ? this.duration() : 1;
    return clamp((this.start() / dur) * 100, 0, 100);
  }

  endPct(): number {
    const dur = this.duration() > 0 ? this.duration() : 1;
    return clamp((this.end() / dur) * 100, 0, 100);
  }

  markerPct(time: number): number {
    const dur = this.duration() > 0 ? this.duration() : 1;
    return clamp((time / dur) * 100, 0, 100);
  }

  selectionPct(): number {
    return Math.max(0, this.endPct() - this.startPct());
  }

  playPct(): number {
    const dur = this.duration() > 0 ? this.duration() : 1;
    return clamp((this.currentTime() / dur) * 100, 0, 100);
  }

  format(seconds: number): string {
    return formatTime(seconds);
  }

  startMarkerEdit(id: string): void {
    this.cancelMarker = false;
    this.editingMarkerId.set(id);
  }

  cancelMarkerEdit(event: Event): void {
    event.stopPropagation();
    this.cancelMarker = true;
    this.editingMarkerId.set(null);
  }

  commitMarkerEdit(id: string, value: string): void {
    const canceled = this.cancelMarker;
    this.cancelMarker = false;
    this.editingMarkerId.set(null);
    if (!canceled) {
      this.markerRename.emit({ id, label: value });
    }
  }

  private timeFromClientX(clientX: number): number {
    const rect = this.trackEl?.nativeElement.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return ratio * this.duration();
  }

  onTrackPointerDown(event: PointerEvent): void {
    const dur = this.duration();
    if (dur <= 0) return;
    if ((event.target as HTMLElement).closest('[data-handle]')) return;
    this.dragKind = 'scrub';
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    this.seek.emit(this.timeFromClientX(event.clientX));
  }

  onHandlePointerDown(event: PointerEvent, kind: 'start' | 'end'): void {
    if (this.duration() <= 0) return;
    event.stopPropagation();
    event.preventDefault();
    this.dragKind = kind;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  onPointerMove(event: PointerEvent): void {
    const dur = this.duration();
    if (!this.dragKind || dur <= 0) return;
    const minGap = Math.min(MIN_CLIP_SECONDS, dur);
    const t = this.timeFromClientX(event.clientX);
    if (this.dragKind === 'start') {
      const next = clamp(t, 0, Math.max(0, this.end() - minGap));
      this.startChange.emit(next);
      this.seek.emit(next);
    } else if (this.dragKind === 'end') {
      const next = clamp(t, Math.min(dur, this.start() + minGap), dur);
      this.endChange.emit(next);
      this.seek.emit(next);
    } else {
      this.seek.emit(t);
    }
  }

  onPointerUp(): void {
    this.dragKind = null;
  }

  onHandleKeydown(event: KeyboardEvent, kind: 'start' | 'end'): void {
    const dur = this.duration();
    if (dur <= 0) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const minGap = Math.min(MIN_CLIP_SECONDS, dur);
    const step = (event.shiftKey ? 1 : 0.1) * (event.key === 'ArrowRight' ? 1 : -1);
    if (kind === 'start') {
      const next = clamp(this.start() + step, 0, Math.max(0, this.end() - minGap));
      this.startChange.emit(next);
      this.seek.emit(next);
    } else {
      const next = clamp(this.end() + step, Math.min(dur, this.start() + minGap), dur);
      this.endChange.emit(next);
      this.seek.emit(next);
    }
  }
}
