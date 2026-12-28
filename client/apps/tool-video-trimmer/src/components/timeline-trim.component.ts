import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import {
  HlmButtonImports,
  TsIconComponent,
  TsTooltipDirective,
  createAnimatedDisclosure,
} from '@acklet/tool-shell';
import { clamp, formatTime } from '../lib/format';
import type {
  ChapterMarker,
  GifLayerItem,
  TimelineHoverPreview,
  TimelineZoom,
} from '../lib/presets';
import {
  buildBoundaryKey,
  getTransitionOption,
  type TransitionSpec,
} from '../lib/transitions';
import { MIN_CLIP_SECONDS } from '../lib/validation';
import type { SequenceClipEntry } from '../services/video-trimmer-state.service';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

const ZOOM_OPTIONS: readonly TimelineZoom[] = [1, 2, 4, 8];

interface TimelineSegment {
  clip: SequenceClipEntry;
  index: number;
  isActive: boolean;
  trimStart: number;
  trimEnd: number;
  segDur: number;
  segStart: number;
  segEnd: number;
  leftPct: number;
  widthPct: number;
  thumbs: readonly string[];
}

interface RulerTick {
  pct: number;
  label: string | null;
  major: boolean;
}

@Component({
  selector: 'app-vt-timeline-trim',
  standalone: true,
  imports: [TsIconComponent, TsTooltipDirective, HlmButtonImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt-timeline-wrap">
      <!-- Optional Start & End Transition Controls above the timeline -->
      @if (showEdgeTransitions()) {
        <div class="vt-edge-trans-row" role="group" aria-label="Start and end transitions">
          <button
            type="button"
            class="vt-edge-trans-chip"
            [class.is-active]="startTransition().type !== 'none'"
            [tsTooltip]="'Configure fade in at start'"
            aria-label="Fade in at start"
            (click)="edgeTransitionSelect.emit('start')"
          >
            <ts-icon name="arrow-right-left" [size]="12" />
            <span>Fade in at start</span>
            @if (startTransition().type !== 'none') {
              <em class="vt-edge-trans-badge">{{ transitionLabel(startTransition()) }}</em>
            }
          </button>

          <button
            type="button"
            class="vt-edge-trans-chip"
            [class.is-active]="endTransition().type !== 'none'"
            [tsTooltip]="'Configure fade out at end'"
            aria-label="Fade out at end"
            (click)="edgeTransitionSelect.emit('end')"
          >
            <ts-icon name="arrow-right-left" [size]="12" />
            <span>Fade out at end</span>
            @if (endTransition().type !== 'none') {
              <em class="vt-edge-trans-badge">{{ transitionLabel(endTransition()) }}</em>
            }
          </button>
        </div>
      }

      <!-- Image 4 Inspired Transport & Split Bar Above Ruler -->
      <div class="vt-tl-bar">
        <div class="vt-tl-left">
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="sm"
            class="vt-tl-split-btn"
            [disabled]="!canSplit()"
            [tsTooltip]="'Split active clip at playhead (S)'"
            aria-label="Split clip at playhead"
            (click)="splitRequested.emit()"
          >
            <ts-icon name="scissors" [size]="13" />
            <span>Split</span>
          </button>
          <span class="vt-tl-range-meta">({{ format(start()) }} – {{ format(end()) }})</span>
        </div>

        <div class="vt-tl-center">
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="icon-sm"
            class="vt-tl-step-btn"
            [disabled]="displayTotalDuration() <= 0"
            [tsTooltip]="'Step back 1s (J or Shift+←)'"
            aria-label="Step back 1 second"
            (click)="rewindRequested.emit()"
          >
            <ts-icon name="rewind" [size]="14" />
          </button>
          <button
            type="button"
            class="vt-tl-play-btn"
            [disabled]="displayTotalDuration() <= 0"
            [attr.aria-label]="isPlaying() ? copy.pauseAria : copy.playAria"
            [tsTooltip]="isPlaying() ? 'Pause (Space)' : 'Play (Space)'"
            (click)="togglePlay.emit()"
          >
            <ts-icon [name]="isPlaying() ? 'pause' : 'play'" [size]="18" />
          </button>
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="icon-sm"
            class="vt-tl-step-btn"
            [disabled]="displayTotalDuration() <= 0"
            [tsTooltip]="'Forward 1s (L or Shift+→)'"
            aria-label="Forward 1 second"
            (click)="forwardRequested.emit()"
          >
            <ts-icon name="fast-forward" [size]="14" />
          </button>
          <span class="vt-tl-time-readout">
            {{ format(displayCurrentTime()) }} / {{ format(displayTotalDuration()) }}
          </span>
        </div>

        <div class="vt-tl-right">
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

          @if (showZoomAndMarkers()) {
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
          }
        </div>
      </div>

      <!-- Single Horizontal Scrollable Row: Timestamp Ruler + Channel Track -->
      <div class="vt-track-viewport">
        <div
          class="vt-track-scroll-inner"
          [style.width.%]="zoom() * 100"
          [style.minWidth.px]="minTrackWidthPx()"
        >
          <!-- Timestamp Ruler on Channel -->
          <div class="vt-ruler" aria-hidden="true" (pointerdown)="onRulerPointerDown($event)">
            @for (tk of rulerTicks(); track $index) {
              <span
                class="vt-ruler-tick"
                [class.is-major]="tk.major"
                [class.is-edge-end]="tk.pct > 94"
                [style.left.%]="tk.pct"
              >
                @if (tk.label !== null) {
                  <span class="vt-ruler-label">{{ tk.label }}</span>
                } @else {
                  <span class="vt-ruler-dot"></span>
                }
              </span>
            }
          </div>

          <!-- Single-Row Channel Track -->
          <div
            #trackEl
            [attr.aria-label]="copy.timelineAria"
            class="vt-track"
            [class.is-multi-clip]="isMultiClip()"
            [class.has-frame-grid]="zoom() >= 4"
            (pointerdown)="onTrackPointerDown($event)"
            (pointermove)="onTrackPointerMove($event)"
            (pointerleave)="clearHover()"
            (pointerup)="onPointerUp()"
            (pointercancel)="onPointerUp()"
          >
            @if (!isMultiClip()) {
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

              <!-- GIF Layer Duration Bars -->
              @if (gifLayers().length > 0) {
                <div class="vt-layer-bars" aria-hidden="true">
                  @for (layer of gifLayers(); track layer.id) {
                    <button
                      type="button"
                      class="vt-layer-bar"
                      [class.is-caption]="layer.kind === 'caption'"
                      [class.is-selected]="selectedGifLayerId() === layer.id"
                      [style.left.%]="layerStartPct(layer)"
                      [style.width.%]="layerWidthPct(layer)"
                      [tsTooltip]="layer.name + ' (' + format(layer.startTime) + '–' + format(layer.endTime) + ')'"
                      (pointerdown)="$event.stopPropagation()"
                      (click)="gifLayerSelect.emit(layer.id)"
                    ></button>
                  }
                </div>
              }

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
                (pointermove)="onTrackPointerMove($event)"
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
                (pointermove)="onTrackPointerMove($event)"
                (pointerup)="onPointerUp()"
                (pointercancel)="onPointerUp()"
                (keydown)="onHandleKeydown($event, 'end')"
              >
                <span class="vt-handle-grip"></span>
              </button>
            } @else {
              <div class="vt-multi-channel-row" role="list" aria-label="Sequence timeline clips">
                @for (seg of segments(); track seg.clip.id; let sIdx = $index) {
                  <div
                    role="listitem"
                    class="vt-seg-block"
                    [class.is-active]="seg.isActive"
                    [style.width.%]="seg.widthPct"
                    [attr.aria-label]="seg.clip.name + ' (' + format(seg.segDur) + ')'"
                  >
                    <div class="vt-seg-filmstrip" aria-hidden="true">
                      @for (frame of seg.thumbs; track $index) {
                        <img [src]="frame" alt="" class="vt-film-frame" />
                      }
                    </div>
                    <span class="vt-seg-chip">
                      {{ seg.index + 1 }}. {{ formatShortDur(seg.segDur) }}
                    </span>

                    @if (seg.isActive) {
                      <button
                        type="button"
                        data-handle="start"
                        role="slider"
                        [attr.aria-label]="copy.startSliderAria"
                        [attr.aria-valuemin]="0"
                        [attr.aria-valuemax]="duration().toFixed(2)"
                        [attr.aria-valuenow]="start().toFixed(2)"
                        [attr.aria-valuetext]="format(start())"
                        class="vt-handle vt-handle--start vt-handle--in-seg"
                        (pointerdown)="onHandlePointerDown($event, 'start')"
                        (pointermove)="onTrackPointerMove($event)"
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
                        class="vt-handle vt-handle--end vt-handle--in-seg"
                        (pointerdown)="onHandlePointerDown($event, 'end')"
                        (pointermove)="onTrackPointerMove($event)"
                        (pointerup)="onPointerUp()"
                        (pointercancel)="onPointerUp()"
                        (keydown)="onHandleKeydown($event, 'end')"
                      >
                        <span class="vt-handle-grip"></span>
                      </button>
                    }
                  </div>
                  @if (showEdgeTransitions() && sIdx < segments().length - 1) {
                    <button
                      type="button"
                      class="vt-boundary-marker"
                      [class.is-active]="isBoundaryActive(seg.clip.id, segments()[sIdx + 1].clip.id)"
                      [attr.data-boundary-key]="seg.clip.id + '::' + segments()[sIdx + 1].clip.id"
                      [tsTooltip]="'Transition: Clip ' + (sIdx + 1) + ' to Clip ' + (sIdx + 2)"
                      [attr.aria-label]="'Transition between Clip ' + (sIdx + 1) + ' and Clip ' + (sIdx + 2)"
                      (pointerdown)="$event.stopPropagation()"
                      (click)="$event.stopPropagation(); transitionBoundarySelect.emit({ leftClipId: seg.clip.id, rightClipId: segments()[sIdx + 1].clip.id })"
                    >
                      <ts-icon name="arrow-right-left" [size]="11" />
                    </button>
                  }
                }
              </div>
            }

            @if (hoverLine(); as hl) {
              <div class="vt-hover-line" [style.left.%]="hl.pct" aria-hidden="true">
                <span class="vt-hover-line-tag">{{ hl.label }}</span>
              </div>
            }

            <div class="vt-playhead" [style.left.%]="playPct()">
              <span class="vt-playhead-dot"></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .vt-timeline-wrap {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-4, 4px);
      }

      .vt-edge-trans-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }

      .vt-edge-trans-chip {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 24px;
        padding: 0 8px;
        border-radius: 999px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text-2);
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: all 140ms ease;
      }

      .vt-edge-trans-chip:hover {
        border-color: var(--border-strong);
        color: var(--text);
      }

      .vt-edge-trans-chip.is-active {
        border-color: var(--tool-accent, var(--accent, #2563EB));
        background: var(--accent-soft);
        color: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-edge-trans-badge {
        font-style: normal;
        font-size: 10px;
        font-weight: 700;
        padding: 0 4px;
        border-radius: 999px;
        background: color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 18%, transparent);
      }

      .vt-boundary-marker {
        position: relative;
        align-self: center;
        width: 22px;
        height: 22px;
        margin-inline: -11px;
        padding: 0;
        border-radius: 999px;
        border: 1.5px solid var(--border-strong);
        background: var(--surface);
        color: var(--text-2);
        display: grid;
        place-items: center;
        cursor: pointer;
        z-index: 8;
        flex-shrink: 0;
        box-shadow: 0 2px 6px rgba(15, 23, 42, 0.2);
        transition: transform 120ms ease, border-color 140ms ease, background 140ms ease, color 140ms ease;
      }

      .vt-boundary-marker:hover {
        transform: scale(1.12);
        border-color: var(--tool-accent, var(--accent, #2563EB));
        color: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-boundary-marker.is-active {
        border-color: var(--tool-accent, var(--accent, #2563EB));
        background: var(--tool-accent, var(--accent, #2563EB));
        color: #ffffff;
      }

      .vt-tl-bar {
        display: flex;
        flex-wrap: nowrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-6, 6px);
        min-height: 30px;
      }

      @media (max-width: 720px) {
        .vt-tl-bar {
          flex-wrap: wrap;
        }
      }

      .vt-tl-left,
      .vt-tl-center,
      .vt-tl-right {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }

      .vt-tl-split-btn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 28px;
        padding: 0 10px;
        font-size: 12px;
        font-weight: 600;
      }

      .vt-tl-range-meta {
        font-size: 11.5px;
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .vt-tl-step-btn {
        width: 30px;
        height: 30px;
        border-radius: 999px;
      }

      .vt-tl-play-btn {
        width: 38px;
        height: 38px;
        padding: 0;
        border-radius: 999px;
        border: 1px solid var(--border-strong);
        background: var(--text);
        color: var(--surface);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        box-shadow: 0 2px 8px rgba(15, 23, 42, 0.16);
        transition: opacity 140ms ease, transform 120ms ease;
      }

      .vt-tl-play-btn:hover:not(:disabled) {
        opacity: 0.9;
      }

      .vt-tl-play-btn:active:not(:disabled) {
        transform: scale(0.95);
      }

      .vt-tl-play-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }

      .vt-tl-time-readout {
        margin: 0 0 0 4px;
        font-size: 12px;
        font-weight: 600;
        color: var(--text-2);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .vt-track-viewport {
        width: 100%;
        overflow-x: auto;
        overflow-y: hidden;
        padding-inline: 12px;
        padding-bottom: 4px;
        box-sizing: border-box;
        scrollbar-width: thin;
        scrollbar-color: var(--border-strong) transparent;
      }

      .vt-track-viewport::-webkit-scrollbar {
        height: 5px;
      }

      .vt-track-viewport::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: var(--border-strong);
      }

      .vt-track-scroll-inner {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 100%;
      }

      .vt-ruler {
        position: relative;
        height: 18px;
        width: 100%;
        cursor: pointer;
        user-select: none;
      }

      .vt-ruler-tick {
        position: absolute;
        bottom: 1px;
        transform: translateX(-50%);
        display: inline-flex;
        align-items: center;
        font-size: 10.5px;
        font-weight: 500;
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
        pointer-events: none;
        white-space: nowrap;
      }

      .vt-ruler-tick.is-edge-end {
        transform: translateX(-100%);
      }

      .vt-ruler-dot {
        width: 2.5px;
        height: 2.5px;
        border-radius: 50%;
        background: var(--text-3);
        opacity: 0.65;
      }

      .vt-track {
        position: relative;
        height: 52px;
        width: 100%;
        background: var(--bg-surface-subtle);
        border: 1px solid var(--border-subtle);
        border-radius: 8px;
        touch-action: none;
        user-select: none;
        cursor: pointer;
        overflow: visible;
      }

      .vt-track.is-multi-clip {
        background: transparent;
        border-color: transparent;
      }

      .vt-filmstrip {
        position: absolute;
        inset: 0;
        display: flex;
        overflow: hidden;
        border-radius: 7px;
        pointer-events: none;
      }

      .vt-film-frame {
        flex: 1 1 0;
        min-width: 0;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .vt-multi-channel-row {
        position: relative;
        display: flex;
        flex-direction: row;
        flex-wrap: nowrap;
        align-items: stretch;
        gap: 3px;
        width: 100%;
        height: 100%;
      }

      .vt-seg-block {
        position: relative;
        flex: 0 0 auto;
        min-width: 36px;
        height: 100%;
        border-radius: 8px;
        border: 1.5px solid var(--border-strong);
        background: var(--bg-surface-subtle);
        overflow: hidden;
        box-sizing: border-box;
        transition: border-color 140ms ease, box-shadow 140ms ease;
      }

      .vt-seg-block.is-active {
        border: 2px solid var(--tool-accent, var(--accent, #2563EB));
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 25%, transparent);
      }

      .vt-seg-filmstrip {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: row;
        flex-wrap: nowrap;
        pointer-events: none;
        opacity: 0.92;
      }

      .vt-seg-chip {
        position: absolute;
        left: 6px;
        top: 4px;
        max-width: calc(100% - 12px);
        padding: 1px 5px;
        border-radius: 4px;
        background: rgba(15, 23, 42, 0.72);
        color: #ffffff;
        font-size: 10px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        pointer-events: none;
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

      .vt-hover-line {
        position: absolute;
        inset-block: 0;
        width: 1.5px;
        background: rgba(100, 116, 139, 0.85);
        transform: translateX(-0.75px);
        pointer-events: none;
        z-index: 5;
      }

      .vt-hover-line-tag {
        position: absolute;
        top: -19px;
        left: 50%;
        transform: translateX(-50%);
        padding: 1px 5px;
        border-radius: 4px;
        background: var(--text);
        color: var(--surface);
        font-size: 10px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .vt-playhead {
        position: absolute;
        inset-block: -3px;
        width: 2px;
        background: var(--text);
        transform: translateX(-1px);
        pointer-events: none;
        z-index: 6;
      }

      .vt-playhead-dot {
        position: absolute;
        top: -4px;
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
        z-index: 5;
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

      .vt-handle--in-seg.vt-handle--start {
        left: 0;
        inset-block: 0;
        width: 11px;
        transform: none;
        border-radius: 6px 0 0 6px;
      }

      .vt-handle--in-seg.vt-handle--end {
        right: 0;
        inset-block: 0;
        width: 11px;
        border-radius: 0 6px 6px 0;
      }

      .vt-handle-grip {
        width: 2px;
        height: 16px;
        border-radius: 1px;
        background: var(--accent-ink);
        opacity: 0.92;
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
        height: 26px;
        padding: 0 var(--ts-space-8, 8px);
        border-radius: 7px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text);
        font-size: 11.5px;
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
        min-width: 24px;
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

      .vt-layer-bars {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 3px;
        height: 8px;
        pointer-events: none;
        z-index: 2;
      }

      .vt-layer-bar {
        position: absolute;
        bottom: 0;
        height: 5px;
        min-width: 8px;
        padding: 0;
        border: 0;
        border-radius: 999px;
        background: #f59e0b;
        opacity: 0.88;
        cursor: pointer;
        pointer-events: auto;
        transition: height 120ms ease, opacity 120ms ease;
      }

      .vt-layer-bar.is-caption {
        background: #10b981;
      }

      .vt-layer-bar.is-selected {
        height: 7px;
        opacity: 1;
        box-shadow: 0 0 0 1.5px var(--surface);
      }

      @media (max-width: 1180px) {
        .vt-tl-range-meta {
          display: none;
        }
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
  readonly clips = input<readonly SequenceClipEntry[]>([]);
  readonly activeClipId = input<string | null>(null);
  readonly isPlaying = input<boolean>(false);
  readonly canSplit = input<boolean>(false);
  readonly zoom = input<TimelineZoom>(1);
  readonly markers = input<readonly ChapterMarker[]>([]);
  readonly showZoomAndMarkers = input<boolean>(false);
  readonly gifLayers = input<readonly GifLayerItem[]>([]);
  readonly selectedGifLayerId = input<string | null>(null);
  readonly showEdgeTransitions = input<boolean>(false);
  readonly boundaryTransitions = input<Readonly<Record<string, TransitionSpec>>>({});
  readonly startTransition = input<TransitionSpec>({ type: 'none', durationSec: 0.5 });
  readonly endTransition = input<TransitionSpec>({ type: 'none', durationSec: 0.5 });

  readonly startChange = output<number>();
  readonly endChange = output<number>();
  readonly seek = output<number>();
  readonly globalSeek = output<{ clipId: string; localTime: number }>();
  readonly togglePlay = output<void>();
  readonly rewindRequested = output<void>();
  readonly forwardRequested = output<void>();
  readonly splitRequested = output<void>();
  readonly zoomChange = output<TimelineZoom>();
  readonly markerAdd = output<void>();
  readonly markerRename = output<{ id: string; label: string }>();
  readonly markerDelete = output<string>();
  readonly markerExport = output<void>();
  readonly gifLayerSelect = output<string>();
  readonly hoverPreviewChange = output<TimelineHoverPreview | null>();
  readonly transitionBoundarySelect = output<{ leftClipId: string; rightClipId: string }>();
  readonly edgeTransitionSelect = output<'start' | 'end'>();

  @ViewChild('trackEl') trackEl?: ElementRef<HTMLDivElement>;
  @ViewChild('markerPopoverWrap') markerPopoverWrap?: ElementRef<HTMLElement>;

  readonly copy = VIDEO_TRIMMER_CONTENT.editor;
  readonly zoomOptions = ZOOM_OPTIONS;
  readonly editingMarkerId = signal<string | null>(null);
  readonly hoverLine = signal<{ pct: number; label: string } | null>(null);
  readonly markersDisclosure = createAnimatedDisclosure(170);

  readonly isMultiClip = computed(() => this.clips().length > 1);

  readonly segments = computed<readonly TimelineSegment[]>(() => {
    const list = this.clips();
    if (list.length <= 1) return [];
    const activeId = this.activeClipId();
    const rawDurs = list.map((clip) => {
      const isAct = clip.id === activeId;
      const lo = isAct ? this.start() : clip.trimStart;
      const hi = isAct ? this.end() : clip.trimEnd;
      return Math.max(0.2, hi - lo);
    });
    const total = Math.max(0.2, rawDurs.reduce((a, b) => a + b, 0));
    let cursor = 0;
    return list.map((clip, index) => {
      const isAct = clip.id === activeId;
      const trimStart = isAct ? this.start() : clip.trimStart;
      const trimEnd = isAct ? this.end() : clip.trimEnd;
      const segDur = rawDurs[index];
      const segStart = cursor;
      const segEnd = cursor + segDur;
      cursor = segEnd;
      const thumbs =
        clip.thumbnails && clip.thumbnails.length > 0
          ? clip.thumbnails
          : isAct && this.thumbnails().length > 0
            ? this.thumbnails()
            : clip.thumbnailUrl
              ? [clip.thumbnailUrl]
              : [];
      return {
        clip,
        index,
        isActive: isAct,
        trimStart,
        trimEnd,
        segDur,
        segStart,
        segEnd,
        leftPct: (segStart / total) * 100,
        widthPct: (segDur / total) * 100,
        thumbs,
      };
    });
  });

  readonly displayTotalDuration = computed(() => {
    if (!this.isMultiClip()) return Math.max(0, this.duration());
    const segs = this.segments();
    return segs.length > 0 ? segs[segs.length - 1].segEnd : Math.max(0, this.duration());
  });

  readonly displayCurrentTime = computed(() => {
    if (!this.isMultiClip()) return clamp(this.currentTime(), 0, Math.max(0, this.duration()));
    const act = this.segments().find((s) => s.isActive);
    if (!act) return 0;
    return clamp(act.segStart + clamp(this.currentTime() - act.trimStart, 0, act.segDur), 0, this.displayTotalDuration());
  });

  readonly minTrackWidthPx = computed(() => {
    const segCount = this.segments().length;
    if (segCount <= 3) return 0;
    return segCount * 150;
  });

  readonly rulerTicks = computed<readonly RulerTick[]>(() => {
    const total = this.displayTotalDuration();
    if (total <= 0) return [];
    const targetMajor = clamp(Math.round(5 + this.zoom() * 2), 4, 16);
    const candidates = [0.5, 1, 2, 5, 10, 15, 30, 60];
    const step = candidates.find((s) => total / s <= targetMajor) ?? 60;
    const ticks: RulerTick[] = [];
    const totalIntervals = Math.max(1, Math.floor(total / step));
    for (let i = 0; i <= totalIntervals; i += 1) {
      const t = i * step;
      if (t <= total + 0.001) {
        ticks.push({
          pct: clamp((t / total) * 100, 0, 100),
          label: Number.isInteger(t) ? `${t}s` : `${t.toFixed(1)}s`,
          major: true,
        });
      }
      const mid = t + step / 2;
      if (mid < total - step * 0.15) {
        ticks.push({
          pct: clamp((mid / total) * 100, 0, 100),
          label: null,
          major: false,
        });
      }
    }
    return ticks;
  });

  private cancelMarker = false;
  private dragKind: 'start' | 'end' | 'scrub' | null = null;
  private dragStartClientX = 0;
  private dragInitialTrimVal = 0;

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

  layerStartPct(layer: GifLayerItem): number {
    const dur = this.duration() > 0 ? this.duration() : 1;
    return clamp((Math.min(layer.startTime, layer.endTime) / dur) * 100, 0, 100);
  }

  layerWidthPct(layer: GifLayerItem): number {
    const dur = this.duration() > 0 ? this.duration() : 1;
    const lo = Math.min(layer.startTime, layer.endTime);
    const hi = Math.max(layer.startTime, layer.endTime);
    return clamp(((hi - lo) / dur) * 100, 1.5, 100 - this.layerStartPct(layer));
  }

  selectionPct(): number {
    return Math.max(0, this.endPct() - this.startPct());
  }

  playPct(): number {
    const total = this.displayTotalDuration();
    if (total <= 0) return 0;
    return clamp((this.displayCurrentTime() / total) * 100, 0, 100);
  }

  format(seconds: number): string {
    return formatTime(seconds);
  }

  formatShortDur(seconds: number): string {
    return `${seconds.toFixed(1)}s`;
  }

  transitionLabel(spec: TransitionSpec): string {
    return getTransitionOption(spec.type).label;
  }

  isBoundaryActive(leftClipId: string, rightClipId: string): boolean {
    const spec = this.boundaryTransitions()[buildBoundaryKey(leftClipId, rightClipId)];
    return Boolean(spec && spec.type !== 'none');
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

  private globalTimeFromClientX(clientX: number): number {
    const rect = this.trackEl?.nativeElement.getBoundingClientRect();
    const total = this.displayTotalDuration();
    if (!rect || rect.width <= 0 || total <= 0) return 0;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
    return ratio * total;
  }

  private resolveGlobalTimeTarget(globalT: number): {
    segment: TimelineSegment | null;
    localTime: number;
  } {
    if (!this.isMultiClip()) {
      return { segment: null, localTime: clamp(globalT, 0, Math.max(0, this.duration())) };
    }
    const segs = this.segments();
    if (segs.length === 0) return { segment: null, localTime: 0 };
    const hit =
      segs.find((s) => globalT >= s.segStart && globalT <= s.segEnd) ??
      segs[segs.length - 1];
    const localTime = clamp(hit.trimStart + (globalT - hit.segStart), hit.trimStart, hit.trimEnd);
    return { segment: hit, localTime };
  }

  onRulerPointerDown(event: PointerEvent): void {
    if (this.displayTotalDuration() <= 0) return;
    const globalT = this.globalTimeFromClientX(event.clientX);
    this.emitSeekForGlobalTime(globalT);
  }

  onTrackPointerDown(event: PointerEvent): void {
    const total = this.displayTotalDuration();
    if (total <= 0) return;
    if ((event.target as HTMLElement).closest('[data-handle]')) return;
    this.dragKind = 'scrub';
    this.hoverLine.set(null);
    this.hoverPreviewChange.emit(null);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const globalT = this.globalTimeFromClientX(event.clientX);
    this.emitSeekForGlobalTime(globalT);
  }

  private emitSeekForGlobalTime(globalT: number): void {
    const { segment, localTime } = this.resolveGlobalTimeTarget(globalT);
    if (!segment) {
      this.seek.emit(localTime);
      return;
    }
    if (segment.clip.id !== this.activeClipId()) {
      this.globalSeek.emit({ clipId: segment.clip.id, localTime });
    } else {
      this.seek.emit(localTime);
    }
  }

  onHandlePointerDown(event: PointerEvent, kind: 'start' | 'end'): void {
    if (this.duration() <= 0) return;
    event.stopPropagation();
    event.preventDefault();
    this.dragKind = kind;
    this.dragStartClientX = event.clientX;
    this.dragInitialTrimVal = kind === 'start' ? this.start() : this.end();
    this.hoverLine.set(null);
    this.hoverPreviewChange.emit(null);
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  onTrackPointerMove(event: PointerEvent): void {
    const total = this.displayTotalDuration();
    if (total <= 0) return;

    if (!this.dragKind) {
      const rect = this.trackEl?.nativeElement.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
      const globalT = ratio * total;
      this.hoverLine.set({
        pct: ratio * 100,
        label: this.format(globalT),
      });

      if (!this.isMultiClip()) {
        const curClip = this.clips()[0];
        if (curClip) {
          const thumbs = this.thumbnails().length > 0 ? this.thumbnails() : (curClip.thumbnails ?? []);
          const thumbIdx = thumbs.length > 0 ? clamp(Math.floor(ratio * thumbs.length), 0, thumbs.length - 1) : -1;
          this.hoverPreviewChange.emit({
            clipId: curClip.id,
            url: curClip.url,
            sourceKind: curClip.sourceKind,
            localTime: globalT,
            globalTime: globalT,
            clipName: curClip.name,
            fallbackThumb: thumbIdx >= 0 ? thumbs[thumbIdx] : curClip.thumbnailUrl,
          });
        }
      } else {
        const { segment, localTime } = this.resolveGlobalTimeTarget(globalT);
        if (segment) {
          const segRatio = clamp((localTime - segment.trimStart) / Math.max(0.01, segment.clip.meta.duration || segment.segDur), 0, 1);
          const thumbIdx = segment.thumbs.length > 0 ? clamp(Math.floor(segRatio * segment.thumbs.length), 0, segment.thumbs.length - 1) : -1;
          this.hoverPreviewChange.emit({
            clipId: segment.clip.id,
            url: segment.clip.url,
            sourceKind: segment.clip.sourceKind,
            localTime,
            globalTime: globalT,
            clipName: segment.clip.name,
            fallbackThumb: thumbIdx >= 0 ? segment.thumbs[thumbIdx] : segment.clip.thumbnailUrl,
          });
        }
      }
      return;
    }

    const dur = this.duration();
    const minGap = Math.min(MIN_CLIP_SECONDS, dur);
    if (this.dragKind === 'scrub') {
      const globalT = this.globalTimeFromClientX(event.clientX);
      this.emitSeekForGlobalTime(globalT);
      return;
    }

    if (this.isMultiClip()) {
      const rect = this.trackEl?.nativeElement.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const deltaT = ((event.clientX - this.dragStartClientX) / rect.width) * total;
      if (this.dragKind === 'start') {
        const next = clamp(this.dragInitialTrimVal + deltaT, 0, Math.max(0, this.end() - minGap));
        this.startChange.emit(next);
        this.seek.emit(next);
      } else {
        const next = clamp(this.dragInitialTrimVal + deltaT, Math.min(dur, this.start() + minGap), dur);
        this.endChange.emit(next);
        this.seek.emit(next);
      }
      return;
    }

    const t = this.globalTimeFromClientX(event.clientX);
    if (this.dragKind === 'start') {
      const next = clamp(t, 0, Math.max(0, this.end() - minGap));
      this.startChange.emit(next);
      this.seek.emit(next);
    } else if (this.dragKind === 'end') {
      const next = clamp(t, Math.min(dur, this.start() + minGap), dur);
      this.endChange.emit(next);
      this.seek.emit(next);
    }
  }

  clearHover(): void {
    this.hoverLine.set(null);
    this.hoverPreviewChange.emit(null);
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
