import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { HlmButtonImports, TsIconComponent, TsTooltipDirective } from '@acklet/tool-shell';
import { clamp, formatTime } from '../lib/format';
import { getCropAspectRatio } from '../lib/estimate';
import {
  drawVectorAnnotationOnContext,
  fitVideoRectInStage,
  isAnnotationVisibleAtTime,
} from '../lib/annotations';
import {
  AnimatedFormatDecodeError,
  decodeAnimatedMediaFromUrl,
  getCachedDecodedMedia,
  pickDecodedFrameForTime,
} from '../lib/gif-frame-decoder';
import {
  buildCssFilterPreview,
  buildCssFiltersPreview,
  buildFilterMotionTransform,
  drawCanvasFxStage,
  drawGifLayerOnContextSync,
  getBundledSticker,
  getStickerAssetUrl,
  hitTestGifLayer,
  isGifLayerVisibleAtTime,
  needsCanvasFxStage,
} from '../lib/gif-studio';
import {
  computeStartAnimationTransform,
  DEFAULT_START_ANIMATION,
  START_ANIMATION_DEFAULT_DURATION_SEC,
  type StartAnimationConfig,
} from '../lib/start-animation';
import {
  computeTransitionPreviewStyle,
  type TransitionType,
} from '../lib/transitions';
import type {
  AnnotationPoint,
  AnnotationScope,
  AnnotationTool,
  AspectMode,
  CaptionPosition,
  CaptionSize,
  CropAspect,
  GifDirection,
  GifFilterId,
  GifLayerItem,
  GifVibeId,
  MediaSourceKind,
  NormalizedCropRect,
  RotationAngle,
  TimelineHoverPreview,
  VideoAnnotation,
} from '../lib/presets';
import type { CustomAudioConfig } from '../services/video-trimmer-state.service';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

type ResizeHandleKind = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const HANDLE_LIST: readonly { kind: ResizeHandleKind; fx: number; fy: number; cursor: string }[] = [
  { kind: 'nw', fx: 0, fy: 0, cursor: 'nwse-resize' },
  { kind: 'n', fx: 0.5, fy: 0, cursor: 'ns-resize' },
  { kind: 'ne', fx: 1, fy: 0, cursor: 'nesw-resize' },
  { kind: 'e', fx: 1, fy: 0.5, cursor: 'ew-resize' },
  { kind: 'se', fx: 1, fy: 1, cursor: 'nwse-resize' },
  { kind: 's', fx: 0.5, fy: 1, cursor: 'ns-resize' },
  { kind: 'sw', fx: 0, fy: 1, cursor: 'nesw-resize' },
  { kind: 'w', fx: 0, fy: 0.5, cursor: 'ew-resize' },
];

@Component({
  selector: 'app-vt-video-player',
  standalone: true,
  imports: [TsIconComponent, TsTooltipDirective, HlmButtonImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt-player-wrap" [class.is-playback-only]="playbackOnly()">
      <div #stageEl class="vt-stage" [class.is-playback-only]="playbackOnly()">
        <div
          #mediaFrameEl
          class="vt-media-frame"
          [class.is-crop-enabled]="!playbackOnly() && isInteractiveCanvas() && duration() > 0"
          [class.is-select-mode]="!playbackOnly() && activeAnnotationTool() === 'select'"
          [style.cursor]="playbackOnly() ? 'pointer' : selectHoverCursor()"
          [style.width.px]="fittedRect().width > 0 ? fittedRect().width : null"
          [style.height.px]="fittedRect().height > 0 ? fittedRect().height : null"
          (pointerdown)="onStagePointerDown($event)"
          (pointermove)="onStagePointerMove($event)"
          (pointerup)="onStagePointerUp($event)"
          (pointercancel)="onStagePointerUp($event)"
          (dblclick)="onStageDoubleClick($event)"
        >
          @if (!playbackOnly() && isPadBlurActive()) {
            @if (sourceKind() === 'image') {
              <img
                [src]="src()"
                alt=""
                aria-hidden="true"
                [style.transform]="padBgTransform()"
                class="vt-pad-bg-video"
              />
            } @else {
              <video
                #padBgVideoEl
                [src]="src()"
                playsinline
                preload="metadata"
                muted
                aria-hidden="true"
                [style.transform]="padBgTransform()"
                class="vt-pad-bg-video"
              ></video>
            }
          }

          <div
            class="vt-filtered-viewport"
            [style.filter]="playbackOnly() || !gifStudioMode() ? 'none' : gifCssFilter()"
            [style.transform]="transitionViewportTransform()"
            [style.opacity]="transitionViewportOpacity()"
            [style.clip-path]="transitionViewportClipPath()"
          >
            @if (!playbackOnly() && sourceKind() === 'image') {
              <img
                #imageEl
                [src]="src()"
                alt="Uploaded image preview"
                draggable="false"
                (click)="onVideoClick()"
                (load)="onImageLoaded()"
                (error)="mediaError.emit()"
                [style.width]="liveVideoStyle().width"
                [style.height]="liveVideoStyle().height"
                [style.left]="liveVideoStyle().left"
                [style.top]="liveVideoStyle().top"
                [style.object-fit]="liveVideoStyle().objectFit"
                [style.opacity]="imageStartAnimCss().alpha"
                [style.transform]="imageStartAnimCss().transform"
                class="vt-video"
                [class.is-cropped-live]="liveVideoStyle().isPositioned"
              />
            } @else {
              <video
                #videoEl
                [src]="src()"
                playsinline
                [attr.preload]="playbackOnly() ? 'auto' : 'metadata'"
                [muted]="effectiveMuted()"
                (click)="onVideoClick()"
                (loadedmetadata)="onVideoLoadedMetadata()"
                (timeupdate)="onVideoTimeEvent()"
                (seeked)="onVideoTimeEvent()"
                (play)="onNativePlay()"
                (pause)="onNativePause()"
                (ended)="onVideoEnded()"
                (error)="mediaError.emit()"
                [style.width]="playbackOnly() ? '100%' : liveVideoStyle().width"
                [style.height]="playbackOnly() ? '100%' : liveVideoStyle().height"
                [style.left]="playbackOnly() ? 'auto' : liveVideoStyle().left"
                [style.top]="playbackOnly() ? 'auto' : liveVideoStyle().top"
                [style.object-fit]="playbackOnly() ? 'contain' : liveVideoStyle().objectFit"
                [style.transform]="playbackOnly() ? 'none' : videoTransform()"
                class="vt-video"
                [class.is-cropped-live]="!playbackOnly() && liveVideoStyle().isPositioned"
              ></video>
            }

            @if (!playbackOnly() && gifStudioMode() && showCanvasFxStage()) {
              <canvas #groovyStageCanvas class="vt-groovy-stage-canvas" aria-hidden="true"></canvas>
            }

            @if (!playbackOnly() && showLayers()) {
              @for (st of visibleStickerLayers(); track st.id) {
                <img
                  [src]="st.src"
                  alt=""
                  draggable="false"
                  class="vt-animated-sticker-layer"
                  [style.left.%]="st.x * 100"
                  [style.top.%]="st.y * 100"
                  [style.width.%]="st.w * 100"
                  [style.height.%]="st.h * 100"
                  [style.opacity]="st.alpha"
                  [style.transform]="st.transform"
                  aria-hidden="true"
                />
              }
            }
          </div>

          @if (!playbackOnly()) {
            <canvas #annotationCanvas class="vt-annotation-canvas" aria-hidden="true"></canvas>
          }

          @if (!playbackOnly() && overlayBox(); as box) {
            <div
              class="vt-drag-crop-box"
              [class.is-pending]="!!(pendingCrop() || draftCropRect())"
              [style.left.%]="box.left"
              [style.top.%]="box.top"
              [style.width.%]="box.width"
              [style.height.%]="box.height"
              aria-hidden="true"
            ></div>
          }

          @if (!playbackOnly() && (cropAspect() !== 'original' || dragCrop() || pendingCrop() || appliedCrop())) {
            <div class="vt-crop-hud" (pointerdown)="$event.stopPropagation()" (click)="$event.stopPropagation()">
              @if (pendingCrop()) {
                <span class="vt-crop-badge">Crop preview</span>
                <button
                  type="button"
                  class="vt-reset-crop-btn"
                  (click)="applyPendingCrop.emit()"
                >
                  Apply
                </button>
                <button
                  type="button"
                  class="vt-hud-cancel-btn"
                  (click)="pendingCropChange.emit(null)"
                >
                  Cancel
                </button>
              } @else {
                <span class="vt-crop-badge">
                  {{ (dragCrop() || appliedCrop()) ? 'Custom crop' : (aspectMode() === 'pad' ? cropAspect() + ' · Pad blur' : cropAspect()) }}
                </span>
                @if (dragCrop() || appliedCrop()) {
                  <button
                    type="button"
                    class="vt-reset-crop-btn"
                    (click)="resetCropRequested.emit()"
                  >
                    {{ copy.resetCropBtn }}
                  </button>
                }
              }
            </div>
          }

          @if (!playbackOnly() && captionPreview().trim()) {
            <div
              class="vt-caption-preview"
              [class.pos-top]="captionPosition() === 'top'"
              [class.pos-center]="captionPosition() === 'center'"
              [class.pos-bottom]="captionPosition() === 'bottom'"
              [class.size-sm]="captionSize() === 'small'"
              [class.size-md]="captionSize() === 'medium'"
              [class.size-lg]="captionSize() === 'large'"
              aria-hidden="true"
            >
              {{ captionPreview() }}
            </div>
          }

          @if (!playbackOnly() && nextClipLabel(); as nextLabel) {
            <div class="vt-next-clip-pill" role="status" aria-live="polite">
              <ts-icon name="list-video" [size]="13" />
              <span>Next clip: {{ nextLabel }}</span>
            </div>
          }

          @if (!playbackOnly() && decodingExternalCount() > 0) {
            <div class="vt-stage-loading-pill" role="status" aria-live="polite">
              <ts-icon name="loader-circle" [size]="13" class="vt-spin-icon" />
              <span>Loading animation…</span>
            </div>
          }

          @if (!playbackOnly() && layerContextMenu(); as menu) {
            <div
              class="vt-layer-ctx-menu"
              role="menu"
              aria-label="Layer actions"
              [style.left.px]="menu.xPx"
              [style.top.px]="menu.yPx"
              (pointerdown)="$event.stopPropagation()"
              (click)="$event.stopPropagation()"
              (dblclick)="$event.stopPropagation()"
            >
              @if (menu.layer.kind === 'caption') {
                <button type="button" role="menuitem" class="vt-ctx-item" (click)="triggerLayerAction('edit', menu.layer.id)">
                  <ts-icon name="sliders-horizontal" [size]="13" />
                  <span>Edit text &amp; style</span>
                </button>
              }
              <button type="button" role="menuitem" class="vt-ctx-item" (click)="triggerLayerAction('duplicate', menu.layer.id)">
                <ts-icon name="copy" [size]="13" />
                <span>Duplicate</span>
              </button>
              <button type="button" role="menuitem" class="vt-ctx-item" (click)="triggerLayerAction('bring-to-front', menu.layer.id)">
                <ts-icon name="arrow-up-to-line" [size]="13" />
                <span>Bring to front</span>
              </button>
              <button type="button" role="menuitem" class="vt-ctx-item" (click)="triggerLayerAction('send-to-back', menu.layer.id)">
                <ts-icon name="arrow-down-to-line" [size]="13" />
                <span>Send to back</span>
              </button>
              @if (Math.abs(menu.layer.rotationDeg || 0) > 0.5) {
                <button type="button" role="menuitem" class="vt-ctx-item" (click)="triggerLayerAction('reset-rotation', menu.layer.id)">
                  <ts-icon name="rotate-ccw" [size]="13" />
                  <span>Reset angle</span>
                </button>
              }
              <div class="vt-ctx-sep" role="separator"></div>
              <button type="button" role="menuitem" class="vt-ctx-item is-danger" (click)="triggerLayerAction('delete', menu.layer.id)">
                <ts-icon name="trash-2" [size]="13" />
                <span>Delete</span>
              </button>
            </div>
          }
        </div>

        @if (!playbackOnly() && hoverPreview(); as hp) {
          <div class="vt-hover-stage-overlay" aria-hidden="true">
            <canvas #hoverCanvasEl class="vt-hover-canvas"></canvas>
            <span class="vt-hover-time-pill">
              {{ hp.clipName }} · {{ format(hp.localTime) }}
            </span>
          </div>
        }
      </div>

      <div class="vt-transport">
        @if (customAudio(); as ca) {
          <audio
            #customAudioEl
            [src]="ca.url"
            preload="auto"
            [loop]="ca.loop"
            [muted]="isMuted() || ca.volumePercent === 0"
          ></audio>
        }
        <div class="vt-transport-controls">
          @if (playbackOnly()) {
            <button
              type="button"
              hlmBtn
              variant="outline"
              size="sm"
              class="vt-ctrl-btn"
              [attr.aria-label]="effectivePlaying() ? copy.pauseAria : copy.playAria"
              (click)="onTransportPlayClick()"
            >
              @if (effectivePlaying()) {
                <ts-icon name="pause" [size]="14" />
                <span>{{ copy.pause }}</span>
              } @else {
                <ts-icon name="play" [size]="14" />
                <span>{{ copy.play }}</span>
              }
            </button>
          }

          <button
            type="button"
            hlmBtn
            variant="outline"
            size="icon-sm"
            class="vt-mute-btn"
            [attr.aria-label]="effectiveMuted() || volumePercent() === 0 ? copy.unmuteAria : copy.muteAria"
            [attr.aria-pressed]="effectiveMuted()"
            (click)="onTransportMuteClick()"
          >
            @switch (volumeIcon()) {
              @case ('volume-x') {
                <ts-icon name="volume-x" [size]="16" />
              }
              @case ('volume-1') {
                <ts-icon name="volume-1" [size]="16" />
              }
              @default {
                <ts-icon name="volume-2" [size]="16" />
              }
            }
          </button>

          @if (!playbackOnly() && showGrabFrame()) {
            <button
              type="button"
              hlmBtn
              variant="outline"
              size="sm"
              class="vt-frame-btn"
              [tsTooltip]="copy.grabFrameTitle"
              [attr.aria-label]="copy.grabFrameTitle"
              [disabled]="effectiveDuration() <= 0"
              (click)="grabFrame.emit()"
            >
              <ts-icon name="image" [size]="14" />
              <span>{{ copy.grabFrameBtn }}</span>
            </button>
          }

          @if (!playbackOnly()) {
            <button
              type="button"
              hlmBtn
              variant="outline"
              size="icon-sm"
              class="vt-transport-undo-btn"
              tsTooltip="Undo (Ctrl/Cmd+Z)"
              aria-label="Undo"
              [disabled]="!canUndo()"
              (click)="undoRequested.emit()"
            >
              <ts-icon name="undo" [size]="14" />
            </button>
            <button
              type="button"
              hlmBtn
              variant="outline"
              size="icon-sm"
              class="vt-transport-undo-btn"
              tsTooltip="Redo (Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y)"
              aria-label="Redo"
              [disabled]="!canRedo()"
              (click)="redoRequested.emit()"
            >
              <ts-icon name="redo" [size]="14" />
            </button>
          }
        </div>

        @if (playbackOnly()) {
          <input
            type="range"
            min="0"
            [max]="effectiveDuration() || 1"
            step="0.02"
            [value]="effectiveCurrentTime()"
            [style.--slider-progress.%]="effectiveDuration() > 0 ? (effectiveCurrentTime() / effectiveDuration()) * 100 : 0"
            (input)="onPlaybackScrub($event)"
            aria-label="Seek exported video"
            class="vt-playback-scrubber"
          />
        }

        <p class="vt-duration-readout">
          @if (!playbackOnly()) {
            <strong>{{ format(selectedDuration()) }}</strong><span class="vt-selected-word"> {{ copy.selectedLabel }}</span>
          } @else {
            {{ format(effectiveCurrentTime()) }} / {{ format(effectiveDuration()) }}
          }
        </p>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        min-height: 0;
        min-width: 0;
        max-width: 100%;
      }

      .vt-player-wrap {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        min-height: 0;
        min-width: 0;
        max-width: 100%;
        gap: var(--ts-space-8, 8px);
      }

      .vt-stage {
        position: relative;
        width: 100%;
        flex: 1 1 0%;
        min-height: 160px;
        background: transparent;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }

      .vt-stage.is-playback-only {
        flex: 0 0 auto;
        height: clamp(220px, 42dvh, 420px);
        min-height: 200px;
      }

      .vt-hover-stage-overlay {
        position: absolute;
        inset: 0;
        z-index: 20;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(10, 13, 20, 0.92);
        border-radius: 12px;
        pointer-events: none;
        overflow: hidden;
      }

      .vt-hover-canvas {
        max-width: 100%;
        max-height: 100%;
        width: auto;
        height: auto;
        object-fit: contain;
        border-radius: 8px;
      }

      .vt-hover-time-pill {
        position: absolute;
        left: 12px;
        bottom: 10px;
        max-width: calc(100% - 24px);
        padding: 4px 9px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.84);
        color: #ffffff;
        font-size: 11px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        border: 1px solid rgba(255, 255, 255, 0.16);
      }

      .vt-playback-scrubber {
        --slider-progress: 0%;
        -webkit-appearance: none;
        appearance: none;
        flex: 1 1 120px;
        min-width: 80px;
        height: 20px;
        margin: 0 4px;
        background: transparent;
        cursor: pointer;
      }

      .vt-playback-scrubber::-webkit-slider-runnable-track {
        height: 4px;
        border-radius: 999px;
        background: linear-gradient(
          to right,
          var(--tool-accent, var(--accent, #2563EB)) var(--slider-progress),
          var(--border-strong) var(--slider-progress)
        );
      }

      .vt-playback-scrubber::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 14px;
        height: 14px;
        margin-top: -5px;
        border-radius: 50%;
        border: 2px solid var(--surface);
        background: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-media-frame {
        position: relative;
        max-width: 100%;
        max-height: 100%;
        border-radius: 12px;
        border: 1px solid var(--border-subtle);
        background: #0a0d14;
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
      }

      .vt-media-frame.is-crop-enabled {
        cursor: crosshair;
        touch-action: none;
      }

      .vt-media-frame.is-select-mode {
        cursor: default;
      }

      .vt-pad-bg-video {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
        filter: blur(18px) brightness(0.82);
        pointer-events: none;
        z-index: 0;
      }

      .vt-filtered-viewport {
        position: relative;
        width: 100%;
        height: 100%;
        z-index: 1;
        overflow: hidden;
      }

      .vt-groovy-stage-canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 2;
      }

      .vt-vhs-overlay {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 3;
        background-image: repeating-linear-gradient(
          to bottom,
          transparent 0 3px,
          rgba(0, 0, 0, 0.28) 3px 4px
        );
        box-shadow: inset 3px 0 0 rgba(255, 0, 80, 0.22), inset -3px 0 0 rgba(0, 220, 255, 0.22);
      }

      .vt-animated-sticker-layer {
        position: absolute;
        object-fit: contain;
        pointer-events: none;
        user-select: none;
        z-index: 4;
        transform-origin: center center;
      }

      .vt-video {
        position: relative;
        width: 100%;
        height: 100%;
        object-fit: contain;
        cursor: inherit;
        display: block;
        z-index: 1;
        transition: transform 160ms ease;
      }

      .vt-video.is-cropped-live {
        position: absolute;
        max-width: none;
        max-height: none;
      }

      .vt-annotation-canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 5;
      }

      .vt-drag-crop-box {
        position: absolute;
        border: 2px dashed #3b82f6;
        box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.48);
        pointer-events: none;
        z-index: 6;
      }

      .vt-drag-crop-box.is-pending {
        border-color: #2563eb;
        box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.56);
      }

      .vt-crop-hud {
        position: absolute;
        top: 8px;
        left: 8px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        z-index: 7;
      }

      .vt-crop-badge {
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.78);
        color: #ffffff;
        font-size: 11px;
        font-weight: 700;
        border: 1px solid rgba(255, 255, 255, 0.22);
      }

      .vt-reset-crop-btn,
      .vt-hud-cancel-btn {
        padding: 3px 8px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: rgba(37, 99, 235, 0.92);
        color: #ffffff;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-hud-cancel-btn {
        background: rgba(15, 23, 42, 0.82);
      }

      .vt-caption-preview {
        position: absolute;
        left: 50%;
        transform: translateX(-50%);
        max-width: 88%;
        text-align: center;
        color: #ffffff;
        font-weight: 800;
        line-height: 1.2;
        text-shadow:
          -1px -1px 0 #000000,
          1px -1px 0 #000000,
          -1px 1px 0 #000000,
          1px 1px 0 #000000;
        pointer-events: none;
        z-index: 4;
      }

      .vt-caption-preview.pos-top {
        top: 12px;
      }

      .vt-caption-preview.pos-center {
        top: 50%;
        transform: translate(-50%, -50%);
      }

      .vt-caption-preview.pos-bottom {
        bottom: 12px;
      }

      .vt-caption-preview.size-sm {
        font-size: 12px;
      }

      .vt-caption-preview.size-md {
        font-size: 15px;
      }

      .vt-caption-preview.size-lg {
        font-size: 19px;
      }

      .vt-transport {
        display: flex;
        flex-wrap: nowrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
        flex-shrink: 0;
      }

      .vt-transport-controls {
        display: flex;
        align-items: center;
        gap: var(--ts-space-4, 4px);
        flex-shrink: 0;
      }

      .vt-ctrl-btn {
        min-width: 78px;
        justify-content: center;
      }

      .vt-mute-btn {
        width: 34px;
        height: 34px;
        min-width: 34px;
        flex-shrink: 0;
      }

      .vt-frame-btn {
        flex-shrink: 0;
      }

      .vt-transport-undo-btn {
        width: 34px;
        height: 34px;
        min-width: 34px;
        flex-shrink: 0;
      }

      .vt-duration-readout {
        margin: 0;
        font-size: var(--ts-type-caption-size, 12px);
        line-height: var(--ts-type-caption-lh, 16px);
        color: var(--text-2);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        text-align: right;
      }

      .vt-duration-readout strong {
        color: var(--text);
        font-weight: 600;
      }

      @media (max-width: 960px) {
        :host,
        .vt-player-wrap {
          flex: 0 0 auto;
          height: auto;
        }

        .vt-stage {
          flex: 0 0 auto;
          height: 220px;
          min-height: 160px;
        }
      }

      @media (max-width: 520px) {
        .vt-selected-word {
          display: none;
        }

        .vt-transport {
          gap: var(--ts-space-4, 4px);
        }

        .vt-player-wrap.is-playback-only .vt-transport {
          flex-wrap: wrap;
          gap: var(--ts-space-8, 8px);
        }

        .vt-player-wrap.is-playback-only .vt-transport-controls {
          order: 1;
        }

        .vt-player-wrap.is-playback-only .vt-duration-readout {
          order: 2;
          margin-left: auto;
        }

        .vt-player-wrap.is-playback-only .vt-playback-scrubber {
          order: 3;
          flex: 1 0 100%;
          width: 100%;
          min-width: 0;
          margin: 0;
        }

        .vt-transport-controls {
          gap: var(--ts-space-4, 4px);
        }

        .vt-ctrl-btn {
          min-width: 58px !important;
          height: 30px !important;
          min-height: 30px !important;
          padding: 0 7px !important;
          font-size: 11px !important;
          gap: 4px !important;
        }

        .vt-mute-btn {
          width: 30px !important;
          height: 30px !important;
          min-width: 30px !important;
          min-height: 30px !important;
          padding: 0 !important;
        }

        .vt-frame-btn {
          height: 30px !important;
          min-height: 30px !important;
          padding: 0 7px !important;
          font-size: 11px !important;
          gap: 4px !important;
        }

        .vt-duration-readout {
          font-size: 10.5px;
          letter-spacing: -0.02em;
        }
      }

      .vt-next-clip-pill {
        position: absolute;
        top: 10px;
        right: 10px;
        z-index: 14;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 11px;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--accent, #2563eb) 55%, transparent);
        background: color-mix(in srgb, var(--surface, #ffffff) 92%, transparent);
        color: var(--text);
        font-size: 11.5px;
        font-weight: 700;
        box-shadow: 0 4px 14px rgba(15, 23, 42, 0.22);
        pointer-events: none;
        backdrop-filter: blur(6px);
      }

      .vt-stage-loading-pill {
        position: absolute;
        left: 10px;
        bottom: 10px;
        z-index: 12;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid var(--border-subtle);
        background: color-mix(in srgb, var(--surface, #ffffff) 90%, transparent);
        color: var(--text);
        font-size: 11.5px;
        font-weight: 600;
        pointer-events: none;
        backdrop-filter: blur(6px);
      }

      .vt-spin-icon {
        display: inline-flex;
        color: var(--accent, #2563eb);
        animation: vtPlayerSpin 0.85s linear infinite;
      }

      @keyframes vtPlayerSpin {
        to {
          transform: rotate(360deg);
        }
      }

      .vt-layer-ctx-menu {
        position: absolute;
        z-index: 20;
        min-width: 162px;
        padding: 5px;
        border-radius: 10px;
        border: 1px solid var(--border-strong);
        background: var(--surface, #ffffff);
        color: var(--text, #0f172a);
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.22);
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .vt-ctx-item {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 6px 8px;
        border: 0;
        border-radius: 7px;
        background: transparent;
        color: var(--text);
        font-size: 12px;
        font-weight: 600;
        text-align: left;
        cursor: pointer;
      }

      .vt-ctx-item:hover {
        background: var(--bg-surface-subtle);
      }

      .vt-ctx-item.is-danger {
        color: var(--error, #ef4444);
      }

      .vt-ctx-item.is-danger:hover {
        background: color-mix(in srgb, var(--error, #ef4444) 12%, transparent);
      }

      .vt-ctx-sep {
        height: 1px;
        margin: 2px 4px;
        background: var(--border-subtle);
      }
    `,
  ],
})
export class VideoPlayerComponent implements AfterViewInit, OnDestroy {
  readonly src = input.required<string>();
  readonly isPlaying = input<boolean>(false);
  readonly isMuted = input<boolean>(false);
  readonly currentTime = input<number>(0);
  readonly duration = input<number>(0);
  readonly selectedDuration = input<number>(0);
  readonly playbackRate = input<number>(1);
  readonly volumePercent = input<number>(100);
  readonly rotate = input<RotationAngle>(0);
  readonly flipH = input<boolean>(false);
  readonly flipV = input<boolean>(false);
  readonly cropAspect = input<CropAspect>('original');
  readonly aspectMode = input<AspectMode>('crop');
  readonly dragCrop = input<NormalizedCropRect | null>(null);
  readonly pendingCrop = input<NormalizedCropRect | null>(null);
  readonly appliedCrop = input<NormalizedCropRect | null>(null);
  readonly enableDragCrop = input<boolean>(false);
  readonly customAudio = input<CustomAudioConfig | null>(null);
  readonly trimStart = input<number>(0);
  readonly trimEnd = input<number>(0);
  readonly captionPreview = input<string>('');
  readonly captionPosition = input<CaptionPosition>('bottom');
  readonly captionSize = input<CaptionSize>('medium');
  readonly showGrabFrame = input<boolean>(true);
  readonly playbackOnly = input<boolean>(false);
  readonly sourceKind = input<MediaSourceKind>('video');
  readonly clipStartAnimation = input<StartAnimationConfig>(DEFAULT_START_ANIMATION);
  readonly nextClipLabel = input<string | null>(null);
  readonly hasMultiClipSequence = input<boolean>(false);
  readonly showLayers = input<boolean>(true);
  readonly hoverPreview = input<TimelineHoverPreview | null>(null);
  readonly activeTransitionEffect = input<{
    type: TransitionType;
    progress: number;
    role: 'in' | 'out';
  } | null>(null);

  readonly gifStudioMode = input<boolean>(false);
  readonly gifLayers = input<readonly GifLayerItem[]>([]);
  readonly selectedGifLayerId = input<string | null>(null);
  readonly gifFilter = input<GifFilterId>('none');
  readonly gifFilters = input<readonly GifFilterId[]>([]);
  readonly gifFilterIntensity = input<number>(100);
  readonly gifVibe = input<GifVibeId>('none');
  readonly gifVibeIntensity = input<number>(80);
  readonly gifPlayOnce = input<boolean>(false);
  readonly gifDirection = input<GifDirection>('forward');
  readonly canUndo = input<boolean>(false);
  readonly canRedo = input<boolean>(false);
  readonly customCropRatio = input<number | null>(null);

  readonly annotations = input<readonly VideoAnnotation[]>([]);
  readonly selectedAnnotationId = input<string | null>(null);
  readonly activeAnnotationTool = input<AnnotationTool | null>(null);
  readonly annotationColor = input<string>('#ef4444');
  readonly annotationStrokeWidth = input<number>(4);
  readonly annotationOpacity = input<number>(1);
  readonly annotationScope = input<AnnotationScope>('single-frame');

  readonly togglePlay = output<void>();
  readonly toggleMute = output<void>();
  readonly grabFrame = output<void>();
  readonly undoRequested = output<void>();
  readonly redoRequested = output<void>();
  readonly ended = output<void>();
  readonly dragCropChange = output<NormalizedCropRect | null>();
  readonly pendingCropChange = output<NormalizedCropRect | null>();
  readonly applyPendingCrop = output<void>();
  readonly resetCropRequested = output<void>();
  readonly loadedMetadata = output<void>();
  readonly timeUpdate = output<void>();
  readonly playStateChange = output<boolean>();
  readonly mediaError = output<void>();

  readonly annotationAdd = output<{
    type: Exclude<AnnotationTool, 'select' | 'crop'>;
    x: number;
    y: number;
    w: number;
    h: number;
    points?: AnnotationPoint[];
    timestamp: number;
  }>();
  readonly annotationSelect = output<string | null>();
  readonly annotationMove = output<{
    id: string;
    x: number;
    y: number;
    w?: number;
    h?: number;
    points?: AnnotationPoint[];
  }>();
  readonly gifLayerSelect = output<string | null>();
  readonly gifLayerTransform = output<{
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    rotationDeg: number;
  }>();
  readonly gifLayerAction = output<{
    action: 'edit' | 'duplicate' | 'bring-to-front' | 'send-to-back' | 'reset-rotation' | 'delete';
    layerId: string;
  }>();
  readonly stickerDecodeError = output<{ id: string; message: string }>();

  readonly Math = Math;
  readonly decodingExternalCount = signal<number>(0);
  readonly layerContextMenu = signal<{
    layer: GifLayerItem;
    xPx: number;
    yPx: number;
  } | null>(null);

  @ViewChild('videoEl') videoEl?: ElementRef<HTMLVideoElement>;
  @ViewChild('imageEl') imageEl?: ElementRef<HTMLImageElement>;
  @ViewChild('padBgVideoEl') padBgVideoEl?: ElementRef<HTMLVideoElement>;
  @ViewChild('customAudioEl') customAudioEl?: ElementRef<HTMLAudioElement>;
  @ViewChild('stageEl') stageEl?: ElementRef<HTMLDivElement>;
  @ViewChild('mediaFrameEl') mediaFrameEl?: ElementRef<HTMLDivElement>;
  @ViewChild('annotationCanvas') annotationCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('groovyStageCanvas') groovyStageCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('hoverCanvasEl') hoverCanvasEl?: ElementRef<HTMLCanvasElement>;

  private readonly hoverProbeVideos = new Map<
    string,
    { video: HTMLVideoElement; seeking: boolean; pendingTime: number | null }
  >();
  private readonly hoverProbeImages = new Map<string, HTMLImageElement>();

  readonly copy = VIDEO_TRIMMER_CONTENT.editor;
  readonly draftCropRect = signal<NormalizedCropRect | null>(null);
  readonly draftAnnotation = signal<VideoAnnotation | null>(null);
  private readonly localPlaying = signal<boolean>(false);
  private readonly localMuted = signal<boolean>(false);
  private readonly localTime = signal<number>(0);
  private readonly localDuration = signal<number>(0);
  readonly effectivePlaying = computed(() =>
    this.playbackOnly() ? this.localPlaying() : this.isPlaying()
  );
  readonly effectiveMuted = computed(() =>
    this.playbackOnly() ? this.localMuted() : this.isMuted() || this.volumePercent() === 0
  );
  readonly effectiveCurrentTime = computed(() =>
    this.playbackOnly() ? this.localTime() : this.currentTime()
  );
  readonly effectiveDuration = computed(() =>
    this.playbackOnly() ? this.localDuration() : this.duration()
  );
  readonly transformOverride = signal<{
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    points?: AnnotationPoint[];
    rotationDeg?: number;
  } | null>(null);
  readonly selectHoverCursor = signal<string | null>(null);

  readonly effectiveGifFilters = computed<readonly GifFilterId[]>(() => {
    const list = this.gifFilters();
    if (list.length > 0) return list;
    const single = this.gifFilter();
    return single !== 'none' ? [single] : [];
  });

  readonly showCanvasFxStage = computed(() =>
    needsCanvasFxStage(
      this.effectiveGifFilters(),
      this.gifFilterIntensity(),
      this.gifVibe(),
      this.gifVibeIntensity()
    )
  );

  readonly gifCssFilter = computed(() => {
    if (this.showCanvasFxStage()) {
      return 'none';
    }
    const active = this.effectiveGifFilters();
    const intensity = this.gifFilterIntensity();
    if (active.length === 0) return 'none';
    return buildCssFiltersPreview(active, intensity, Math.max(0, this.currentTime() - this.trimStart()));
  });

  readonly gifFilterMotionTransform = computed(() =>
    buildFilterMotionTransform(
      this.effectiveGifFilters(),
      this.gifFilterIntensity(),
      Math.max(0, this.currentTime() - this.trimStart())
    )
  );

  readonly transitionViewportStyle = computed(() => {
    if (this.playbackOnly()) return null;
    const eff = this.activeTransitionEffect();
    if (!eff || eff.type === 'none') return null;
    return computeTransitionPreviewStyle(eff.type, eff.progress, eff.role);
  });

  readonly transitionViewportTransform = computed(() => {
    const base = this.playbackOnly() || !this.gifStudioMode() ? 'none' : this.gifFilterMotionTransform();
    const tx = this.transitionViewportStyle()?.transform ?? 'none';
    if (tx === 'none') return base;
    return base === 'none' ? tx : `${base} ${tx}`;
  });

  readonly transitionViewportOpacity = computed(() =>
    this.transitionViewportStyle()?.opacity ?? 1
  );

  readonly transitionViewportClipPath = computed(() =>
    this.transitionViewportStyle()?.clipPath ?? 'none'
  );

  readonly imageStartAnimCss = computed<{ alpha: number; transform: string }>(() => {
    const base = this.videoTransform();
    const anim = this.clipStartAnimation();
    if (this.sourceKind() !== 'image' || !anim || anim.kind === 'none') {
      return { alpha: 1, transform: base };
    }
    const fitted = this.fittedRect();
    const w = Math.max(16, fitted.width || 640);
    const h = Math.max(16, fitted.height || 360);
    const relT = Math.max(0, this.currentTime() - this.trimStart());
    const tx = computeStartAnimationTransform(anim.kind, anim.durationSec, relT, w, h);
    const extra = `translate(${tx.dxPx.toFixed(1)}px, ${tx.dyPx.toFixed(1)}px) scale(${tx.scale.toFixed(3)})`;
    return {
      alpha: tx.alpha,
      transform: base === 'none' ? extra : `${base} ${extra}`,
    };
  });

  readonly visibleStickerLayers = computed(() => {
    if (!this.showLayers()) return [];
    const now = this.currentTime();
    const tx = this.transformOverride();
    const fitted = this.fittedRect();
    const frameW = Math.max(16, fitted.width || 640);
    const frameH = Math.max(16, fitted.height || 360);
    return this.gifLayers()
      .filter((l) => l.kind === 'sticker' && !l.externalAnimatedUrl && isGifLayerVisibleAtTime(l, now))
      .map((l) => {
        const eff =
          tx && tx.id === l.id
            ? {
              ...l,
              x: tx.x,
              y: tx.y,
              w: tx.w,
              h: tx.h,
              rotationDeg: tx.rotationDeg ?? l.rotationDeg,
            }
            : l;
        const st = getBundledSticker(eff.stickerId);
        const relT = Math.max(0, now - Math.min(eff.startTime, eff.endTime));
        const animTx = eff.startAnimation
          ? computeStartAnimationTransform(
            eff.startAnimation.kind,
            eff.startAnimation.durationSec,
            relT,
            frameW,
            frameH
          )
          : { alpha: 1, dxPx: 0, dyPx: 0, scale: 1 };
        const rot = `rotate(${eff.rotationDeg || 0}deg)`;
        const transform =
          eff.startAnimation && eff.startAnimation.kind !== 'none'
            ? `translate(${animTx.dxPx.toFixed(1)}px, ${animTx.dyPx.toFixed(1)}px) ${rot} scale(${animTx.scale.toFixed(3)})`
            : rot;
        return {
          id: eff.id,
          x: eff.x,
          y: eff.y,
          w: eff.w,
          h: eff.h,
          rotationDeg: eff.rotationDeg || 0,
          alpha: animTx.alpha,
          transform,
          src: st ? getStickerAssetUrl(st) : '',
        };
      })
      .filter((item) => Boolean(item.src));
  });

  private groovyRafId: number | null = null;
  private giphyLoopTimer: ReturnType<typeof setInterval> | null = null;
  private giphyLoopTick = 0;

  private readonly stageSize = signal<{ width: number; height: number }>({ width: 0, height: 0 });
  private readonly naturalVideoSize = signal<{ width: number; height: number }>({ width: 16, height: 9 });

  readonly isPadBlurActive = computed(
    () =>
      !this.draftCropRect() &&
      !this.hasCommittedDragCrop() &&
      this.cropAspect() !== 'original' &&
      this.aspectMode() === 'pad'
  );

  readonly hasCommittedDragCrop = computed(() => {
    const rect = this.dragCrop() ?? this.appliedCrop();
    return Boolean(
      rect &&
      rect.w > 0.02 &&
      rect.h > 0.02 &&
      (rect.w < 0.99 || rect.h < 0.99 || rect.x > 0.01 || rect.y > 0.01)
    );
  });

  readonly fittedRect = computed(() => {
    const stage = this.stageSize();
    const vid = this.naturalVideoSize();
    if (this.playbackOnly()) {
      return fitVideoRectInStage(stage.width, stage.height, vid.width, vid.height, 0);
    }
    const rot = this.rotate();
    const isRot90 = rot === 90 || rot === 270;
    const orientedW = isRot90 ? vid.height : vid.width;
    const orientedH = isRot90 ? vid.width : vid.height;

    if (!this.draftCropRect() && !this.pendingCrop()) {
      const committed = this.dragCrop() ?? this.appliedCrop();
      if (this.hasCommittedDragCrop() && committed) {
        return fitVideoRectInStage(
          stage.width,
          stage.height,
          orientedW * committed.w,
          orientedH * committed.h,
          0
        );
      }
      const targetRatio = this.customCropRatio() ?? getCropAspectRatio(this.cropAspect());
      if (targetRatio != null) {
        return fitVideoRectInStage(stage.width, stage.height, targetRatio * 1000, 1000, 0);
      }
    }

    return fitVideoRectInStage(stage.width, stage.height, vid.width, vid.height, rot);
  });

  readonly liveVideoStyle = computed(() => {
    const draft = this.draftCropRect() ?? this.pendingCrop();
    const committed = this.dragCrop() ?? this.appliedCrop();
    if (!draft && this.hasCommittedDragCrop() && committed) {
      return {
        isPositioned: true,
        width: `${(100 / committed.w).toFixed(3)}%`,
        height: `${(100 / committed.h).toFixed(3)}%`,
        left: `${(-(committed.x / committed.w) * 100).toFixed(3)}%`,
        top: `${(-(committed.y / committed.h) * 100).toFixed(3)}%`,
        objectFit: 'fill' as const,
      };
    }

    const ratio = this.customCropRatio() ?? getCropAspectRatio(this.cropAspect());
    if (ratio != null) {
      return {
        isPositioned: false,
        width: '100%',
        height: '100%',
        left: 'auto',
        top: 'auto',
        objectFit: this.aspectMode() === 'pad' ? ('contain' as const) : ('cover' as const),
      };
    }

    return {
      isPositioned: false,
      width: '100%',
      height: '100%',
      left: 'auto',
      top: 'auto',
      objectFit: 'contain' as const,
    };
  });

  readonly padBgTransform = computed(() => {
    const base = this.videoTransform();
    return base === 'none' ? 'scale(1.12)' : `${base} scale(1.12)`;
  });

  readonly isInteractiveCanvas = computed(() => {
    const t = this.activeAnnotationTool();
    return (t !== null && t !== 'select') || (t === null && this.enableDragCrop());
  });

  readonly volumeIcon = computed<'volume-x' | 'volume-1' | 'volume-2'>(() => {
    if (this.effectiveMuted()) {
      return 'volume-x';
    }
    if (!this.playbackOnly() && this.volumePercent() < 50) {
      return 'volume-1';
    }
    return 'volume-2';
  });

  readonly activeCropRect = computed(() => {
    if (this.draftCropRect()) return this.draftCropRect();
    if (this.pendingCrop()) return this.pendingCrop();
    if (this.activeAnnotationTool() === null && this.enableDragCrop()) {
      return this.dragCrop();
    }
    return null;
  });

  readonly overlayBox = computed(() => {
    const rect = this.activeCropRect();
    if (!rect) return null;
    return {
      left: rect.x * 100,
      top: rect.y * 100,
      width: rect.w * 100,
      height: rect.h * 100,
    };
  });

  readonly videoTransform = computed(() => {
    const parts: string[] = [];
    if (this.flipH()) parts.push('scaleX(-1)');
    if (this.flipV()) parts.push('scaleY(-1)');
    if (this.rotate() !== 0) parts.push(`rotate(${this.rotate()}deg)`);
    return parts.length > 0 ? parts.join(' ') : 'none';
  });

  private dragOrigin: { x: number; y: number } | null = null;
  private dragFreehandPoints: AnnotationPoint[] = [];
  private dragTransformContext: {
    kind: 'annotation' | 'gif-layer';
    mode: 'move' | 'rotate' | ResizeHandleKind;
    id: string;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    origRotationDeg: number;
    origPoints?: AnnotationPoint[];
    startX: number;
    startY: number;
  } | null = null;
  private didDragMove = false;
  private stageResizeObserver: ResizeObserver | null = null;
  private audioCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private connectedEl: HTMLVideoElement | null = null;

  constructor() {
    effect(() => {
      this.src();
      this.localPlaying.set(false);
      this.localTime.set(0);
    });

    effect(() => {
      const rate = this.playbackRate();
      const el = this.videoEl?.nativeElement;
      const bg = this.padBgVideoEl?.nativeElement;
      const caEl = this.customAudioEl?.nativeElement;
      if (el && Number.isFinite(rate) && rate > 0) {
        el.playbackRate = rate;
      }
      if (bg && Number.isFinite(rate) && rate > 0) {
        bg.playbackRate = rate;
      }
      if (caEl && Number.isFinite(rate) && rate > 0) {
        caEl.playbackRate = rate;
      }
    });

    effect(() => {
      const hp = this.hoverPreview();
      if (!hp || this.playbackOnly()) return;
      queueMicrotask(() => this.renderHoverPreviewFrame(hp));
    });

    effect(() => {
      const vol = clamp(this.volumePercent(), 0, 200);
      const el = this.videoEl?.nativeElement;
      if (!el) return;
      if (vol <= 100) {
        el.volume = vol / 100;
        if (this.gainNode) this.gainNode.gain.value = 1;
      } else {
        el.volume = 1;
        this.ensureAudioGain(el, vol / 100);
      }
    });

    effect(() => {
      const ca = this.customAudio();
      const caEl = this.customAudioEl?.nativeElement;
      if (ca && caEl) {
        caEl.volume = clamp(ca.volumePercent / 100, 0, 1);
      }
      this.syncCustomAudio();
    });

    effect(() => {
      const layers = this.gifLayers();
      const hasExternal = this.showLayers() && layers.some((l) => Boolean(l.externalAnimatedUrl));
      if (hasExternal) {
        layers.forEach((l) => {
          const url = l.externalAnimatedUrl;
          if (url) {
            const alreadyCached = Boolean(getCachedDecodedMedia(url));
            if (!alreadyCached) {
              this.decodingExternalCount.update((c) => c + 1);
            }
            void decodeAnimatedMediaFromUrl(url)
              .then(() => this.drawAnnotationCanvas())
              .catch((err) => {
                const msg =
                  err instanceof AnimatedFormatDecodeError
                    ? err.message
                    : 'Could not decode animated sticker frames.';
                this.stickerDecodeError.emit({ id: l.id, message: msg });
              })
              .finally(() => {
                if (!alreadyCached) {
                  this.decodingExternalCount.update((c) => Math.max(0, c - 1));
                }
              });
          }
        });
        this.startGiphyLoopTimer();
      } else {
        this.stopGiphyLoopTimer();
      }
    });

    effect(() => {
      const filtersNow = this.effectiveGifFilters();
      const hasAnimatedLayers =
        this.showLayers() &&
        this.gifLayers().some(
          (l) =>
            (l.kind === 'caption' && l.animation && l.animation !== 'none') ||
            Boolean(l.startAnimation && l.startAnimation.kind !== 'none')
        );
      const activeFx =
        !this.playbackOnly() &&
        ((this.gifStudioMode() &&
          (this.showCanvasFxStage() ||
            (this.isPlaying() &&
              (!this.gifPlayOnce() ||
                filtersNow.includes('rainbow') ||
                filtersNow.includes('rumble'))))) ||
          (this.isPlaying() && hasAnimatedLayers));
      if (activeFx) {
        this.startGroovyStageLoop();
      } else {
        this.stopGroovyStageLoop();
      }
      this.gifFilter();
      this.gifFilters();
      this.gifFilterIntensity();
      this.gifVibe();
      this.gifVibeIntensity();
      this.currentTime();
      if (!this.playbackOnly() && this.gifStudioMode() && this.showCanvasFxStage()) {
        queueMicrotask(() => this.renderFxStageFrame());
      }
    });

    effect(() => {
      this.annotations();
      this.gifStudioMode();
      this.showLayers();
      this.sourceKind();
      this.clipStartAnimation();
      this.gifLayers();
      this.selectedGifLayerId();
      this.currentTime();
      this.selectedAnnotationId();
      this.isPlaying();
      this.activeAnnotationTool();
      this.draftAnnotation();
      this.transformOverride();
      this.fittedRect();
      this.drawAnnotationCanvas();
    });
  }

  ngAfterViewInit(): void {
    const stage = this.stageEl?.nativeElement;
    if (stage) {
      this.measureStage();
      if (typeof ResizeObserver !== 'undefined') {
        this.stageResizeObserver = new ResizeObserver(() => this.measureStage());
        this.stageResizeObserver.observe(stage);
      }
    }
    this.drawAnnotationCanvas();
  }

  ngOnDestroy(): void {
    this.stopGroovyStageLoop();
    this.stopGiphyLoopTimer();
    this.clearHoverProbes();
    this.stageResizeObserver?.disconnect();
    this.stageResizeObserver = null;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => { });
      this.audioCtx = null;
      this.gainNode = null;
    }
  }

  onImageLoaded(): void {
    const img = this.imageEl?.nativeElement;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      this.naturalVideoSize.set({ width: img.naturalWidth, height: img.naturalHeight });
    }
    this.localDuration.set(this.duration() || 3);
    this.measureStage();
    this.loadedMetadata.emit();
    this.drawAnnotationCanvas();
  }

  onVideoLoadedMetadata(): void {
    const vid = this.videoEl?.nativeElement;
    if (vid && vid.videoWidth > 0 && vid.videoHeight > 0) {
      this.naturalVideoSize.set({ width: vid.videoWidth, height: vid.videoHeight });
    }
    if (vid && Number.isFinite(vid.duration) && vid.duration > 0) {
      this.localDuration.set(vid.duration);
    }
    this.localPlaying.set(false);
    this.localTime.set(vid?.currentTime ?? 0);
    this.syncPadBgVideo();
    this.syncCustomAudio();
    this.measureStage();
    this.loadedMetadata.emit();
    this.drawAnnotationCanvas();
  }

  onVideoTimeEvent(): void {
    const vid = this.videoEl?.nativeElement;
    if (vid && Number.isFinite(vid.currentTime)) {
      this.localTime.set(vid.currentTime);
    }
    this.syncPadBgVideo();
    this.syncCustomAudio();
    this.timeUpdate.emit();
    this.drawAnnotationCanvas();
  }

  private clearHoverProbes(): void {
    for (const entry of this.hoverProbeVideos.values()) {
      entry.video.onseeked = null;
      entry.video.onloadeddata = null;
      entry.video.removeAttribute('src');
      entry.video.load();
    }
    this.hoverProbeVideos.clear();
    this.hoverProbeImages.clear();
  }

  private drawImageSourceToHoverCanvas(
    src: CanvasImageSource,
    srcW: number,
    srcH: number
  ): void {
    const canvas = this.hoverCanvasEl?.nativeElement;
    const stage = this.stageEl?.nativeElement;
    if (!canvas || !stage || srcW <= 0 || srcH <= 0) return;
    const maxW = Math.max(120, Math.floor(stage.clientWidth - 16));
    const maxH = Math.max(90, Math.floor(stage.clientHeight - 16));
    const scale = Math.min(maxW / srcW, maxH / srcH);
    const drawW = Math.max(1, Math.round(srcW * scale));
    const drawH = Math.max(1, Math.round(srcH * scale));
    if (canvas.width !== drawW || canvas.height !== drawH) {
      canvas.width = drawW;
      canvas.height = drawH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, drawW, drawH);
    ctx.drawImage(src, 0, 0, drawW, drawH);
  }

  private renderHoverPreviewFrame(hp: TimelineHoverPreview): void {
    if (!this.hoverCanvasEl?.nativeElement) return;
    if (hp.sourceKind === 'image') {
      let img = this.hoverProbeImages.get(hp.url);
      if (!img) {
        if (this.hoverProbeImages.size >= 5) {
          const firstKey = this.hoverProbeImages.keys().next().value;
          if (firstKey) this.hoverProbeImages.delete(firstKey);
        }
        img = new Image();
        img.onload = () => {
          const latest = this.hoverPreview();
          if (latest && latest.url === hp.url) {
            this.drawImageSourceToHoverCanvas(
              img!,
              img!.naturalWidth || 640,
              img!.naturalHeight || 360
            );
          }
        };
        img.src = hp.url;
        this.hoverProbeImages.set(hp.url, img);
      }
      if (img.complete && img.naturalWidth > 0) {
        this.drawImageSourceToHoverCanvas(img, img.naturalWidth, img.naturalHeight);
        return;
      }
    } else if (typeof document !== 'undefined') {
      let entry = this.hoverProbeVideos.get(hp.url);
      if (!entry) {
        if (this.hoverProbeVideos.size >= 5) {
          const firstKey = this.hoverProbeVideos.keys().next().value;
          if (firstKey) {
            const stale = this.hoverProbeVideos.get(firstKey);
            stale?.video.removeAttribute('src');
            stale?.video.load();
            this.hoverProbeVideos.delete(firstKey);
          }
        }
        const vid = document.createElement('video');
        vid.preload = 'auto';
        vid.muted = true;
        vid.playsInline = true;
        vid.src = hp.url;
        entry = { video: vid, seeking: false, pendingTime: null };
        vid.onloadeddata = () => {
          const cur = this.hoverPreview();
          if (cur && cur.url === hp.url && entry) {
            this.seekHoverEntry(entry, hp.url, cur.localTime);
          }
        };
        vid.onseeked = () => {
          if (!entry) return;
          entry.seeking = false;
          const cur = this.hoverPreview();
          if (cur && cur.url === hp.url && entry.video.videoWidth > 0) {
            this.drawImageSourceToHoverCanvas(
              entry.video,
              entry.video.videoWidth,
              entry.video.videoHeight
            );
          }
          if (entry.pendingTime !== null && cur && cur.url === hp.url) {
            const nextT = entry.pendingTime;
            entry.pendingTime = null;
            this.seekHoverEntry(entry, hp.url, nextT);
          }
        };
        this.hoverProbeVideos.set(hp.url, entry);
      }
      if (entry.video.readyState >= 2) {
        this.seekHoverEntry(entry, hp.url, hp.localTime);
        return;
      }
    }

    if (hp.fallbackThumb) {
      const thumbImg = new Image();
      thumbImg.onload = () => {
        if (this.hoverPreview()?.clipId === hp.clipId) {
          this.drawImageSourceToHoverCanvas(
            thumbImg,
            thumbImg.naturalWidth || 320,
            thumbImg.naturalHeight || 180
          );
        }
      };
      thumbImg.src = hp.fallbackThumb;
    }
  }

  private seekHoverEntry(
    entry: { video: HTMLVideoElement; seeking: boolean; pendingTime: number | null },
    url: string,
    targetSec: number
  ): void {
    const dur = Number.isFinite(entry.video.duration) ? entry.video.duration : 0;
    const clamped = dur > 0 ? clamp(targetSec, 0, Math.max(0, dur - 0.02)) : Math.max(0, targetSec);
    if (Math.abs(entry.video.currentTime - clamped) < 0.03 && entry.video.readyState >= 2) {
      if (entry.video.videoWidth > 0) {
        this.drawImageSourceToHoverCanvas(entry.video, entry.video.videoWidth, entry.video.videoHeight);
      }
      return;
    }
    if (entry.seeking) {
      entry.pendingTime = clamped;
      return;
    }
    entry.seeking = true;
    entry.pendingTime = null;
    try {
      entry.video.currentTime = clamped;
    } catch {
      entry.seeking = false;
    }
  }

  onNativePlay(): void {
    this.localPlaying.set(true);
    this.syncPadBgVideo(true);
    this.syncCustomAudio(true);
    this.timeUpdate.emit();
    this.playStateChange.emit(true);
  }

  onNativePause(): void {
    const vid = this.videoEl?.nativeElement;
    if (
      vid &&
      !this.playbackOnly() &&
      this.gifStudioMode() &&
      !this.gifPlayOnce() &&
      !this.hasMultiClipSequence() &&
      vid.ended
    ) {
      // Continuous loop mode: immediately wrap and keep playing instead of flashing paused
      const lo = this.trimStart();
      vid.currentTime = lo;
      void vid.play().catch(() => { });
      return;
    }
    this.localPlaying.set(false);
    if (vid && Number.isFinite(vid.currentTime)) {
      this.localTime.set(vid.currentTime);
    }
    this.padBgVideoEl?.nativeElement.pause();
    this.customAudioEl?.nativeElement.pause();
    this.timeUpdate.emit();
    this.playStateChange.emit(false);
  }

  onVideoEnded(): void {
    const vid = this.videoEl?.nativeElement;
    if (
      !this.playbackOnly() &&
      this.gifStudioMode() &&
      !this.gifPlayOnce() &&
      !this.hasMultiClipSequence() &&
      vid
    ) {
      vid.currentTime = this.trimStart();
      void vid.play().catch(() => { });
      this.ended.emit();
      return;
    }
    this.ended.emit();
  }

  onTransportPlayClick(): void {
    if (!this.playbackOnly()) {
      this.togglePlay.emit();
      return;
    }
    const vid = this.videoEl?.nativeElement;
    if (!vid) return;
    if (vid.paused) {
      if (vid.duration > 0 && vid.currentTime >= vid.duration - 0.04) {
        vid.currentTime = 0;
      }
      void vid.play().catch(() => { });
    } else {
      vid.pause();
    }
  }

  onTransportMuteClick(): void {
    if (!this.playbackOnly()) {
      this.toggleMute.emit();
      return;
    }
    const next = !this.localMuted();
    this.localMuted.set(next);
    const vid = this.videoEl?.nativeElement;
    if (vid) vid.muted = next;
  }

  onPlaybackScrub(event: Event): void {
    const target = Number((event.target as HTMLInputElement).value);
    const vid = this.videoEl?.nativeElement;
    if (!vid || !Number.isFinite(target)) return;
    const clamped = clamp(target, 0, Math.max(0, vid.duration || this.effectiveDuration()));
    vid.currentTime = clamped;
    this.localTime.set(clamped);
  }

  private syncCustomAudio(forcePlay = false): void {
    const main = this.videoEl?.nativeElement;
    const ca = this.customAudio();
    const audioEl = this.customAudioEl?.nativeElement;
    if (!main || !ca || !audioEl) return;

    const rate = this.playbackRate();
    const speedFactor = Number.isFinite(rate) && rate > 0 ? rate : 1;
    const rawElapsed = Math.max(0, main.currentTime - this.trimStart());
    const outputElapsed = rawElapsed / speedFactor;
    const offset = Math.max(0, ca.startOffsetSec);

    if (outputElapsed < offset) {
      if (!audioEl.paused) audioEl.pause();
      if (Math.abs(audioEl.currentTime) > 0.08) {
        try {
          audioEl.currentTime = 0;
        } catch {
          // ignore before metadata
        }
      }
      return;
    }

    const audioElapsed = outputElapsed - offset;
    const dur = ca.duration > 0 ? ca.duration : Number.isFinite(audioEl.duration) ? audioEl.duration : 0;

    if (dur > 0 && !ca.loop && audioElapsed >= dur) {
      if (!audioEl.paused) audioEl.pause();
      return;
    }

    const desiredTime = dur > 0 && ca.loop ? audioElapsed % dur : audioElapsed;
    if (Math.abs(audioEl.currentTime - desiredTime) > 0.14) {
      try {
        audioEl.currentTime = clamp(desiredTime, 0, Math.max(0, dur || desiredTime));
      } catch {
        // ignore seek before ready
      }
    }

    audioEl.volume = clamp(ca.volumePercent / 100, 0, 1);
    audioEl.playbackRate = speedFactor;
    const shouldPlay = (forcePlay || !main.paused) && !this.isMuted() && ca.volumePercent > 0;
    if (shouldPlay && audioEl.paused) {
      void audioEl.play().catch(() => { });
    } else if (!shouldPlay && !audioEl.paused) {
      audioEl.pause();
    }
  }

  private syncPadBgVideo(forcePlay = false): void {
    const main = this.videoEl?.nativeElement;
    const bg = this.padBgVideoEl?.nativeElement;
    if (!main || !bg) return;
    if (Math.abs(bg.currentTime - main.currentTime) > 0.08) {
      try {
        bg.currentTime = main.currentTime;
      } catch {
        // ignore seek before ready
      }
    }
    bg.playbackRate = main.playbackRate;
    if ((forcePlay || !main.paused) && bg.paused) {
      void bg.play().catch(() => { });
    } else if (main.paused && !bg.paused) {
      bg.pause();
    }
  }

  private measureStage(): void {
    const stage = this.stageEl?.nativeElement;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.stageSize.set({ width: rect.width, height: rect.height });
    }
  }

  private drawAnnotationCanvas(): void {
    const canvas = this.annotationCanvas?.nativeElement;
    const frame = this.mediaFrameEl?.nativeElement;
    if (!canvas || !frame) return;

    const fitted = this.fittedRect();
    const cssW = Math.max(1, fitted.width || frame.clientWidth || 1);
    const cssH = Math.max(1, fitted.height || frame.clientHeight || 1);
    const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, targetW, targetH);

    const vidElNow = this.videoEl?.nativeElement;
    const playing = this.isPlaying();
    const now =
      playing && vidElNow && Number.isFinite(vidElNow.currentTime)
        ? vidElNow.currentTime
        : this.currentTime();
    const tx = this.transformOverride();

    if (this.showLayers()) {
      const visibleLayers = this.gifLayers().filter((l) => isGifLayerVisibleAtTime(l, now));
      for (const layer of visibleLayers) {
        const eff: GifLayerItem =
          tx && tx.id === layer.id
            ? {
              ...layer,
              x: tx.x,
              y: tx.y,
              w: tx.w,
              h: tx.h,
              rotationDeg: tx.rotationDeg ?? layer.rotationDeg,
            }
            : layer;
        if (eff.kind === 'sticker' && eff.externalAnimatedUrl) {
          const decoded = getCachedDecodedMedia(eff.externalAnimatedUrl);
          if (decoded) {
            const sampleTime = playing ? now : eff.startTime + (this.giphyLoopTick * 0.065);
            const bmp = pickDecodedFrameForTime(decoded, sampleTime, eff.startTime);
            const relT = Math.max(0, now - Math.min(eff.startTime, eff.endTime));
            const animTx = eff.startAnimation
              ? computeStartAnimationTransform(
                eff.startAnimation.kind,
                eff.startAnimation.durationSec,
                relT,
                targetW,
                targetH
              )
              : { alpha: 1, dxPx: 0, dyPx: 0, scale: 1 };
            const bx = eff.x * targetW;
            const by = eff.y * targetH;
            const bw = Math.max(12, eff.w * targetW);
            const bh = Math.max(12, eff.h * targetH);
            const cx = bx + bw / 2;
            const cy = by + bh / 2;
            const rad = ((eff.rotationDeg || 0) * Math.PI) / 180;
            ctx.save();
            ctx.globalAlpha *= animTx.alpha;
            ctx.translate(cx + animTx.dxPx, cy + animTx.dyPx);
            if (rad !== 0) ctx.rotate(rad);
            if (Math.abs(animTx.scale - 1) > 0.002) ctx.scale(animTx.scale, animTx.scale);
            ctx.drawImage(bmp, -bw / 2, -bh / 2, bw, bh);
            ctx.restore();
          }
        } else {
          drawGifLayerOnContextSync(ctx, eff, targetW, targetH, now);
        }
      }

      const selLayerId = this.selectedGifLayerId();
      if (selLayerId && !this.enableDragCrop() && this.activeAnnotationTool() !== 'crop') {
        const selLayer = visibleLayers.find((l) => l.id === selLayerId);
        if (selLayer) {
          const eff: GifLayerItem =
            tx && tx.id === selLayer.id
              ? {
                ...selLayer,
                x: tx.x,
                y: tx.y,
                w: tx.w,
                h: tx.h,
                rotationDeg: tx.rotationDeg ?? selLayer.rotationDeg,
              }
              : selLayer;
          const bx = eff.x * targetW;
          const by = eff.y * targetH;
          const bw = Math.max(12, eff.w * targetW);
          const bh = Math.max(12, eff.h * targetH);
          const cx = bx + bw / 2;
          const cy = by + bh / 2;
          const rad = ((eff.rotationDeg || 0) * Math.PI) / 180;

          ctx.save();
          ctx.translate(cx, cy);
          if (rad !== 0) ctx.rotate(rad);

          const lx = -bw / 2;
          const ly = -bh / 2;
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 1.5 * dpr;
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.strokeRect(lx, ly, bw, bh);
          ctx.setLineDash([]);

          const rotStemY = ly - 18 * dpr;
          ctx.beginPath();
          ctx.moveTo(0, ly);
          ctx.lineTo(0, rotStemY);
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 1.6 * dpr;
          ctx.beginPath();
          ctx.arc(0, rotStemY, 5.5 * dpr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          const handleRadius = 4.5 * dpr;
          for (const h of HANDLE_LIST) {
            const hx = lx + h.fx * bw;
            const hy = ly + h.fy * bh;
            ctx.fillRect(hx - handleRadius, hy - handleRadius, handleRadius * 2, handleRadius * 2);
            ctx.strokeRect(hx - handleRadius, hy - handleRadius, handleRadius * 2, handleRadius * 2);
          }
          ctx.restore();
        }
      }
    }

    const visible = this.annotations().filter((ann) => isAnnotationVisibleAtTime(ann, now));
    const draft = this.draftAnnotation();
    const vid = this.videoEl?.nativeElement;

    const drawItemElement = (ann: VideoAnnotation, isDraft: boolean) => {
      const effective: VideoAnnotation =
        tx && tx.id === ann.id
          ? { ...ann, x: tx.x, y: tx.y, w: tx.w, h: tx.h, points: tx.points ?? ann.points }
          : ann;

      const px = effective.x * targetW;
      const py = effective.y * targetH;
      const pw = Math.max(2, effective.w * targetW);
      const ph = Math.max(2, effective.h * targetH);

      if (effective.type === 'blur') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, py, pw, ph);
        ctx.clip();
        if (vid && vid.readyState >= 2) {
          ctx.filter = 'blur(10px)';
          try {
            ctx.drawImage(vid, 0, 0, targetW, targetH);
          } catch {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
            ctx.fillRect(px, py, pw, ph);
          }
        } else {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
          ctx.fillRect(px, py, pw, ph);
        }
        ctx.restore();

        // Guide dashed border ONLY while dragging to create (never after placed / during playback)
        if (isDraft) {
          ctx.save();
          ctx.strokeStyle = 'rgba(59, 130, 246, 0.9)';
          ctx.lineWidth = 1.5 * dpr;
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.strokeRect(px, py, pw, ph);
          ctx.restore();
        }
      } else if (effective.type === 'pixelate') {
        ctx.save();
        if (vid && vid.readyState >= 2 && typeof document !== 'undefined') {
          const block = Math.max(4, Math.round(effective.strokeWidth * 3 * dpr));
          const tinyW = Math.max(2, Math.round(pw / block));
          const tinyH = Math.max(2, Math.round(ph / block));
          const off = document.createElement('canvas');
          off.width = tinyW;
          off.height = tinyH;
          const octx = off.getContext('2d');
          if (octx) {
            try {
              const sx = effective.x * vid.videoWidth;
              const sy = effective.y * vid.videoHeight;
              const sw = Math.max(2, effective.w * vid.videoWidth);
              const sh = Math.max(2, effective.h * vid.videoHeight);
              octx.drawImage(vid, sx, sy, sw, sh, 0, 0, tinyW, tinyH);
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(off, px, py, pw, ph);
            } catch {
              ctx.fillStyle = 'rgba(15, 23, 42, 0.4)';
              ctx.fillRect(px, py, pw, ph);
            }
          }
        } else {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.4)';
          ctx.fillRect(px, py, pw, ph);
        }
        ctx.restore();

        // Guide dashed border ONLY while dragging to create (never after placed / during playback)
        if (isDraft) {
          ctx.save();
          ctx.strokeStyle = 'rgba(59, 130, 246, 0.9)';
          ctx.lineWidth = 1.5 * dpr;
          ctx.setLineDash([4 * dpr, 3 * dpr]);
          ctx.strokeRect(px, py, pw, ph);
          ctx.restore();
        }
      } else {
        drawVectorAnnotationOnContext(ctx, effective, targetW, targetH);
      }
    };

    const drawSelectionOutline = (ann: VideoAnnotation) => {
      const effective: VideoAnnotation =
        tx && tx.id === ann.id
          ? { ...ann, x: tx.x, y: tx.y, w: tx.w, h: tx.h, points: tx.points ?? ann.points }
          : ann;
      const px = effective.x * targetW;
      const py = effective.y * targetH;
      const pw = Math.max(2, effective.w * targetW);
      const ph = Math.max(2, effective.h * targetH);

      ctx.save();
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 1.5 * dpr;
      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.strokeRect(px, py, pw, ph);
      ctx.setLineDash([]);

      const handleRadius = 4.5 * dpr;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 1.5 * dpr;
      for (const h of HANDLE_LIST) {
        const hx = px + h.fx * pw;
        const hy = py + h.fy * ph;
        ctx.fillRect(hx - handleRadius, hy - handleRadius, handleRadius * 2, handleRadius * 2);
        ctx.strokeRect(hx - handleRadius, hy - handleRadius, handleRadius * 2, handleRadius * 2);
      }
      ctx.restore();
    };

    // Pass 1: draw every visible annotation element (blur / pixelate / vector / draft)
    for (const ann of visible) {
      drawItemElement(ann, false);
    }
    if (draft) {
      drawItemElement(draft, true);
    }

    // Pass 2: draw selected border & handles COMPLETELY ON TOP so overlapping annotations never clip them
    const selId = this.selectedAnnotationId();
    if (selId && !playing) {
      const selectedAnn = visible.find((a) => a.id === selId);
      if (selectedAnn) {
        drawSelectionOutline(selectedAnn);
      }
    }
  }

  private ensureAudioGain(el: HTMLVideoElement, gainValue: number): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.audioCtx) {
        const Ctor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.audioCtx = new Ctor();
      }
      if (this.connectedEl !== el) {
        const srcNode = this.audioCtx.createMediaElementSource(el);
        this.gainNode = this.audioCtx.createGain();
        srcNode.connect(this.gainNode);
        this.gainNode.connect(this.audioCtx.destination);
        this.connectedEl = el;
      }
      if (this.gainNode) {
        this.gainNode.gain.value = gainValue;
      }
    } catch {
      // Fallback: native element volume max 1.0 when Web Audio graph is restricted
    }
  }

  private hitTestGifHandleOrRotate(
    layer: GifLayerItem,
    nx: number,
    ny: number,
    frameW: number,
    frameH: number
  ): 'rotate' | ResizeHandleKind | null {
    const cx = (layer.x + layer.w / 2) * frameW;
    const cy = (layer.y + layer.h / 2) * frameH;
    const px = nx * frameW - cx;
    const py = ny * frameH - cy;
    const rad = -((layer.rotationDeg || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const lx = px * cos - py * sin;
    const ly = px * sin + py * cos;

    const bw = Math.max(12, layer.w * frameW);
    const bh = Math.max(12, layer.h * frameH);
    const rotHandleX = 0;
    const rotHandleY = -bh / 2 - 18;
    if (Math.hypot(lx - rotHandleX, ly - rotHandleY) <= 11) {
      return 'rotate';
    }
    for (const h of HANDLE_LIST) {
      const hx = -bw / 2 + h.fx * bw;
      const hy = -bh / 2 + h.fy * bh;
      if (Math.abs(lx - hx) <= 9 && Math.abs(ly - hy) <= 9) {
        return h.kind;
      }
    }
    return null;
  }

  private startGiphyLoopTimer(): void {
    if (this.giphyLoopTimer || typeof setInterval === 'undefined') return;
    this.giphyLoopTimer = setInterval(() => {
      if (!this.isPlaying() && this.showLayers()) {
        this.giphyLoopTick += 1;
        this.drawAnnotationCanvas();
      }
    }, 65);
  }

  private stopGiphyLoopTimer(): void {
    if (this.giphyLoopTimer) {
      clearInterval(this.giphyLoopTimer);
      this.giphyLoopTimer = null;
    }
  }

  private renderFxStageFrame(): void {
    const canvas = this.groovyStageCanvas?.nativeElement;
    const vid = this.videoEl?.nativeElement;
    const fitted = this.fittedRect();
    if (!canvas || !vid || vid.readyState < 2 || fitted.width <= 0 || fitted.height <= 0) {
      return;
    }
    const maxStageW = 480;
    const scale = fitted.width > maxStageW ? maxStageW / fitted.width : 1;
    const cw = Math.max(16, Math.round(fitted.width * scale));
    const ch = Math.max(16, Math.round(fitted.height * scale));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const lo = this.trimStart();
    const hi = this.trimEnd() || this.duration() || 4.0;
    const clipDur = Math.max(0.2, hi - lo);
    const liveTime = Number.isFinite(vid.currentTime) ? vid.currentTime : this.currentTime();
    const relTime = Math.max(0, liveTime - lo);

    drawCanvasFxStage(
      ctx,
      vid,
      vid.videoWidth || cw,
      vid.videoHeight || ch,
      cw,
      ch,
      this.effectiveGifFilters(),
      this.gifFilterIntensity(),
      this.gifVibe(),
      this.gifVibeIntensity(),
      relTime,
      clipDur
    );
  }

  private startGroovyStageLoop(): void {
    if (this.groovyRafId !== null || typeof requestAnimationFrame === 'undefined') return;
    const render = () => {
      const vid = this.videoEl?.nativeElement;
      if (
        vid &&
        !this.playbackOnly() &&
        this.gifStudioMode() &&
        this.isPlaying() &&
        !this.gifPlayOnce() &&
        !this.hasMultiClipSequence() &&
        this.gifDirection() === 'forward'
      ) {
        const lo = this.trimStart();
        const hi = this.trimEnd() || this.duration();
        if (hi > lo && vid.currentTime >= hi - 0.03) {
          vid.currentTime = lo;
          if (vid.paused) {
            void vid.play().catch(() => { });
          }
        }
      }
      if (this.showCanvasFxStage()) {
        this.renderFxStageFrame();
      }
      if (this.isPlaying() && this.gifStudioMode()) {
        this.drawAnnotationCanvas();
      }
      this.groovyRafId = requestAnimationFrame(render);
    };
    this.groovyRafId = requestAnimationFrame(render);
  }

  private stopGroovyStageLoop(): void {
    if (this.groovyRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.groovyRafId);
      this.groovyRafId = null;
    }
  }

  private getEffectiveSelectedGifLayer(): GifLayerItem | null {
    const selId = this.selectedGifLayerId();
    if (!selId) return null;
    const found = this.gifLayers().find(
      (l) => l.id === selId && isGifLayerVisibleAtTime(l, this.currentTime())
    );
    return found ?? null;
  }

  private findHitGifLayer(nx: number, ny: number, boundsW: number, boundsH: number): GifLayerItem | null {
    const aspect = boundsW / Math.max(1, boundsH);
    const visible = this.gifLayers().filter((l) => isGifLayerVisibleAtTime(l, this.currentTime()));
    for (let i = visible.length - 1; i >= 0; i -= 1) {
      if (hitTestGifLayer(nx, ny, visible[i], aspect)) {
        return visible[i];
      }
    }
    return null;
  }

  private hitTestHandle(ann: VideoAnnotation, nx: number, ny: number, frameW: number, frameH: number): ResizeHandleKind | null {
    const tolX = 9 / Math.max(1, frameW);
    const tolY = 9 / Math.max(1, frameH);
    for (const h of HANDLE_LIST) {
      const hx = ann.x + h.fx * ann.w;
      const hy = ann.y + h.fy * ann.h;
      if (Math.abs(nx - hx) <= tolX && Math.abs(ny - hy) <= tolY) {
        return h.kind;
      }
    }
    return null;
  }

  private getEffectiveSelected(): VideoAnnotation | null {
    const selId = this.selectedAnnotationId();
    if (!selId || this.isPlaying()) return null;
    const found = this.annotations().find(
      (a) => a.id === selId && isAnnotationVisibleAtTime(a, this.currentTime())
    );
    return found ?? null;
  }

  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDownForMenu(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (this.layerContextMenu() && !target?.closest('.vt-layer-ctx-menu')) {
      this.layerContextMenu.set(null);
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKeyForMenu(): void {
    if (this.layerContextMenu()) {
      this.layerContextMenu.set(null);
    }
  }

  triggerLayerAction(
    action: 'edit' | 'duplicate' | 'bring-to-front' | 'send-to-back' | 'reset-rotation' | 'delete',
    layerId: string
  ): void {
    this.layerContextMenu.set(null);
    this.gifLayerAction.emit({ action, layerId });
  }

  onStageDoubleClick(event: MouseEvent): void {
    if (this.playbackOnly() || !this.showLayers() || this.duration() <= 0) return;
    const frame = this.mediaFrameEl?.nativeElement;
    if (!frame) return;
    const bounds = frame.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    const nx = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const ny = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
    const hitLayer = this.findHitGifLayer(nx, ny, bounds.width, bounds.height);
    if (!hitLayer) {
      this.layerContextMenu.set(null);
      return;
    }

    this.gifLayerSelect.emit(hitLayer.id);
    const menuW = 172;
    const menuH = hitLayer.kind === 'caption' ? 196 : 168;
    const rawX = event.clientX - bounds.left + 6;
    const rawY = event.clientY - bounds.top + 6;
    this.layerContextMenu.set({
      layer: hitLayer,
      xPx: Math.round(clamp(rawX, 6, Math.max(6, bounds.width - menuW))),
      yPx: Math.round(clamp(rawY, 6, Math.max(6, bounds.height - menuH))),
    });
  }

  onStagePointerDown(event: PointerEvent): void {
    this.layerContextMenu.set(null);
    if (this.playbackOnly() || this.duration() <= 0) return;
    if ((event.target as HTMLElement)?.closest('button')) return;
    const frame = this.mediaFrameEl?.nativeElement;
    if (!frame) return;

    const bounds = frame.getBoundingClientRect();
    if (this.playbackOnly() || bounds.width <= 0 || bounds.height <= 0) return;

    const nx = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const ny = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);

    const tool = this.activeAnnotationTool();
    const canDragLayer =
      this.showLayers() &&
      !this.enableDragCrop() &&
      (tool === null || tool === 'select');

    if (canDragLayer) {
      const selLayer = this.getEffectiveSelectedGifLayer();
      if (selLayer) {
        const handle = this.hitTestGifHandleOrRotate(selLayer, nx, ny, bounds.width, bounds.height);
        if (handle) {
          this.dragTransformContext = {
            kind: 'gif-layer',
            mode: handle,
            id: selLayer.id,
            origX: selLayer.x,
            origY: selLayer.y,
            origW: selLayer.w,
            origH: selLayer.h,
            origRotationDeg: selLayer.rotationDeg || 0,
            startX: nx,
            startY: ny,
          };
          this.didDragMove = false;
          frame.setPointerCapture(event.pointerId);
          return;
        }
      }

      const hitLayer = this.findHitGifLayer(nx, ny, bounds.width, bounds.height);
      if (hitLayer) {
        this.annotationSelect.emit(null);
        this.gifLayerSelect.emit(hitLayer.id);
        this.dragTransformContext = {
          kind: 'gif-layer',
          mode: 'move',
          id: hitLayer.id,
          origX: hitLayer.x,
          origY: hitLayer.y,
          origW: hitLayer.w,
          origH: hitLayer.h,
          origRotationDeg: hitLayer.rotationDeg || 0,
          startX: nx,
          startY: ny,
        };
        this.didDragMove = false;
        frame.setPointerCapture(event.pointerId);
        return;
      }
      this.gifLayerSelect.emit(null);
    }

    if (tool === 'select' || (tool === null && this.annotations().length > 0 && !this.enableDragCrop())) {
      // First check if user clicked a resize handle on the currently selected annotation
      const currentSelected = this.getEffectiveSelected();
      if (currentSelected) {
        const handle = this.hitTestHandle(currentSelected, nx, ny, bounds.width, bounds.height);
        if (handle) {
          this.dragTransformContext = {
            kind: 'annotation',
            mode: handle,
            id: currentSelected.id,
            origX: currentSelected.x,
            origY: currentSelected.y,
            origW: currentSelected.w,
            origH: currentSelected.h,
            origRotationDeg: 0,
            origPoints: currentSelected.points ? currentSelected.points.map((p) => ({ ...p })) : undefined,
            startX: nx,
            startY: ny,
          };
          this.didDragMove = false;
          frame.setPointerCapture(event.pointerId);
          return;
        }
      }

      const hit = this.findHitAnnotation(nx, ny);
      this.annotationSelect.emit(hit?.id ?? null);
      if (hit) {
        this.dragTransformContext = {
          kind: 'annotation',
          mode: 'move',
          id: hit.id,
          origX: hit.x,
          origY: hit.y,
          origW: hit.w,
          origH: hit.h,
          origRotationDeg: 0,
          origPoints: hit.points ? hit.points.map((p) => ({ ...p })) : undefined,
          startX: nx,
          startY: ny,
        };
        this.didDragMove = false;
        frame.setPointerCapture(event.pointerId);
      }
      return;
    }

    if (tool === 'crop') {
      this.annotationSelect.emit(null);
      this.dragOrigin = { x: nx, y: ny };
      this.didDragMove = false;
      frame.setPointerCapture(event.pointerId);
      return;
    }

    if (tool !== null) {
      this.annotationSelect.emit(null);
      this.dragOrigin = { x: nx, y: ny };
      this.didDragMove = false;
      this.dragFreehandPoints = tool === 'freehand' ? [{ x: nx, y: ny }] : [];
      frame.setPointerCapture(event.pointerId);
      return;
    }

    if (!this.enableDragCrop()) return;
    this.dragOrigin = { x: nx, y: ny };
    this.didDragMove = false;
    frame.setPointerCapture(event.pointerId);
  }

  onStagePointerMove(event: PointerEvent): void {
    const frame = this.mediaFrameEl?.nativeElement;
    if (!frame) return;
    const bounds = frame.getBoundingClientRect();
    if (this.playbackOnly() || bounds.width <= 0 || bounds.height <= 0) return;

    const curX = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const curY = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);

    const tool = this.activeAnnotationTool();
    const activeLayerDrag = this.dragTransformContext?.kind === 'gif-layer';
    const canHoverLayer =
      this.showLayers() &&
      !this.enableDragCrop() &&
      (tool === null || tool === 'select');

    if (canHoverLayer && !this.dragTransformContext) {
      const sel = this.getEffectiveSelectedGifLayer();
      if (sel) {
        const hk = this.hitTestGifHandleOrRotate(sel, curX, curY, bounds.width, bounds.height);
        if (hk === 'rotate') {
          this.selectHoverCursor.set('grab');
          return;
        }
        if (hk) {
          this.selectHoverCursor.set(HANDLE_LIST.find((h) => h.kind === hk)?.cursor ?? null);
          return;
        }
      }
      const hitLayer = this.findHitGifLayer(curX, curY, bounds.width, bounds.height);
      if (hitLayer) {
        this.selectHoverCursor.set('move');
        return;
      }
    }

    if (activeLayerDrag && this.dragTransformContext) {

      const ctx = this.dragTransformContext;
      const dx = curX - ctx.startX;
      const dy = curY - ctx.startY;
      if (Math.hypot(dx * bounds.width, dy * bounds.height) < 2 && !this.didDragMove) {
        return;
      }
      this.didDragMove = true;

      if (ctx.mode === 'rotate') {
        const cx = (ctx.origX + ctx.origW / 2) * bounds.width;
        const cy = (ctx.origY + ctx.origH / 2) * bounds.height;
        const px = curX * bounds.width;
        const py = curY * bounds.height;
        const angleRad = Math.atan2(px - cx, -(py - cy));
        const angleDeg = Math.round((angleRad * 180) / Math.PI);
        this.transformOverride.set({
          id: ctx.id,
          x: ctx.origX,
          y: ctx.origY,
          w: ctx.origW,
          h: ctx.origH,
          rotationDeg: angleDeg,
        });
      } else if (ctx.mode === 'move') {
        const nextX = clamp(ctx.origX + dx, -0.25, 1.25 - ctx.origW);
        const nextY = clamp(ctx.origY + dy, -0.25, 1.25 - ctx.origH);
        this.transformOverride.set({
          id: ctx.id,
          x: nextX,
          y: nextY,
          w: ctx.origW,
          h: ctx.origH,
          rotationDeg: ctx.origRotationDeg,
        });
      } else {
        const minSize = 0.04;
        let left = ctx.origX;
        let top = ctx.origY;
        let right = ctx.origX + ctx.origW;
        let bottom = ctx.origY + ctx.origH;
        if (ctx.mode.includes('w')) left = clamp(ctx.origX + dx, -0.2, right - minSize);
        if (ctx.mode.includes('e')) right = clamp(ctx.origX + ctx.origW + dx, left + minSize, 1.2);
        if (ctx.mode.includes('n')) top = clamp(ctx.origY + dy, -0.2, bottom - minSize);
        if (ctx.mode.includes('s')) bottom = clamp(ctx.origY + ctx.origH + dy, top + minSize, 1.2);
        this.transformOverride.set({
          id: ctx.id,
          x: left,
          y: top,
          w: Math.max(minSize, right - left),
          h: Math.max(minSize, bottom - top),
          rotationDeg: ctx.origRotationDeg,
        });
      }
      return;
    }

    if (tool === 'select' && !this.dragTransformContext) {
      const sel = this.getEffectiveSelected();
      if (sel) {
        const hk = this.hitTestHandle(sel, curX, curY, bounds.width, bounds.height);
        if (hk) {
          this.selectHoverCursor.set(HANDLE_LIST.find((h) => h.kind === hk)?.cursor ?? null);
          return;
        }
      }
      const hit = this.findHitAnnotation(curX, curY);
      this.selectHoverCursor.set(hit ? 'move' : 'default');
      return;
    } else if (tool !== 'select' && this.selectHoverCursor() !== null) {
      this.selectHoverCursor.set(null);
    }

    if (tool === 'select' && this.dragTransformContext) {
      const ctx = this.dragTransformContext;
      const dx = curX - ctx.startX;
      const dy = curY - ctx.startY;
      if (Math.hypot(dx * bounds.width, dy * bounds.height) < 2 && !this.didDragMove) {
        return;
      }
      this.didDragMove = true;

      if (ctx.mode === 'move') {
        const nextX = clamp(ctx.origX + dx, 0, 1 - ctx.origW);
        const nextY = clamp(ctx.origY + dy, 0, 1 - ctx.origH);
        const appliedDx = nextX - ctx.origX;
        const appliedDy = nextY - ctx.origY;
        const movedPoints = ctx.origPoints?.map((p) => ({
          x: clamp(p.x + appliedDx, 0, 1),
          y: clamp(p.y + appliedDy, 0, 1),
        }));
        this.transformOverride.set({
          id: ctx.id,
          x: nextX,
          y: nextY,
          w: ctx.origW,
          h: ctx.origH,
          points: movedPoints,
        });
      } else {
        const minSize = 0.025;
        let left = ctx.origX;
        let top = ctx.origY;
        let right = ctx.origX + ctx.origW;
        let bottom = ctx.origY + ctx.origH;

        if (ctx.mode.includes('w')) left = clamp(ctx.origX + dx, 0, right - minSize);
        if (ctx.mode.includes('e')) right = clamp(ctx.origX + ctx.origW + dx, left + minSize, 1);
        if (ctx.mode.includes('n')) top = clamp(ctx.origY + dy, 0, bottom - minSize);
        if (ctx.mode.includes('s')) bottom = clamp(ctx.origY + ctx.origH + dy, top + minSize, 1);

        const nextX = left;
        const nextY = top;
        const nextW = Math.max(minSize, right - left);
        const nextH = Math.max(minSize, bottom - top);

        const scaledPoints = ctx.origPoints?.map((p) => ({
          x: clamp(nextX + ((p.x - ctx.origX) / Math.max(0.001, ctx.origW)) * nextW, 0, 1),
          y: clamp(nextY + ((p.y - ctx.origY) / Math.max(0.001, ctx.origH)) * nextH, 0, 1),
        }));

        this.transformOverride.set({
          id: ctx.id,
          x: nextX,
          y: nextY,
          w: nextW,
          h: nextH,
          points: scaledPoints,
        });
      }
      return;
    }

    if (!this.dragOrigin) return;

    if (tool === 'crop') {
      const dx = curX - this.dragOrigin.x;
      const dy = curY - this.dragOrigin.y;
      if (Math.hypot(dx * bounds.width, dy * bounds.height) < 6 && !this.didDragMove) {
        return;
      }
      this.didDragMove = true;
      const nextRect = this.computeNormalizedRect(
        this.dragOrigin.x,
        this.dragOrigin.y,
        curX,
        curY,
        bounds.width,
        bounds.height
      );
      this.draftCropRect.set(nextRect);
      return;
    }

    if (tool !== null && tool !== 'select') {
      const dx = curX - this.dragOrigin.x;
      const dy = curY - this.dragOrigin.y;
      if (Math.hypot(dx * bounds.width, dy * bounds.height) < 4 && !this.didDragMove) {
        return;
      }
      this.didDragMove = true;

      if (tool === 'freehand') {
        const last = this.dragFreehandPoints[this.dragFreehandPoints.length - 1];
        if (!last || Math.hypot(curX - last.x, curY - last.y) >= 0.005) {
          this.dragFreehandPoints.push({ x: curX, y: curY });
        }
        const xs = this.dragFreehandPoints.map((p) => p.x);
        const ys = this.dragFreehandPoints.map((p) => p.y);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs);
        const maxY = Math.max(...ys);
        this.draftAnnotation.set(
          this.buildDraftAnnotation('freehand', minX, minY, Math.max(0.01, maxX - minX), Math.max(0.01, maxY - minY), [
            ...this.dragFreehandPoints,
          ])
        );
      } else if (tool === 'arrow') {
        const x0 = Math.min(this.dragOrigin.x, curX);
        const y0 = Math.min(this.dragOrigin.y, curY);
        const w = Math.max(0.01, Math.abs(curX - this.dragOrigin.x));
        const h = Math.max(0.01, Math.abs(curY - this.dragOrigin.y));
        this.draftAnnotation.set(
          this.buildDraftAnnotation('arrow', x0, y0, w, h, [
            { ...this.dragOrigin },
            { x: curX, y: curY },
          ])
        );
      } else {
        const x0 = Math.min(this.dragOrigin.x, curX);
        const y0 = Math.min(this.dragOrigin.y, curY);
        const w = Math.abs(curX - this.dragOrigin.x);
        const h = Math.abs(curY - this.dragOrigin.y);
        this.draftAnnotation.set(this.buildDraftAnnotation(tool, x0, y0, w, h));
      }
      return;
    }

    const dx = curX - this.dragOrigin.x;
    const dy = curY - this.dragOrigin.y;
    if (Math.hypot(dx * bounds.width, dy * bounds.height) < 8 && !this.didDragMove) {
      return;
    }
    this.didDragMove = true;
    const nextRect = this.computeNormalizedRect(
      this.dragOrigin.x,
      this.dragOrigin.y,
      curX,
      curY,
      bounds.width,
      bounds.height
    );
    this.draftCropRect.set(nextRect);
  }

  onStagePointerUp(event: PointerEvent): void {
    const frame = this.mediaFrameEl?.nativeElement;
    try {
      frame?.releasePointerCapture(event.pointerId);
    } catch {
      // ignore if already released
    }

    if (this.dragTransformContext) {
      const moved = this.transformOverride();
      const ctxKind = this.dragTransformContext.kind;
      this.dragTransformContext = null;
      this.transformOverride.set(null);
      if (moved && this.didDragMove) {
        if (ctxKind === 'gif-layer') {
          this.gifLayerTransform.emit({
            id: moved.id,
            x: moved.x,
            y: moved.y,
            w: moved.w,
            h: moved.h,
            rotationDeg: moved.rotationDeg ?? 0,
          });
        } else {
          this.annotationMove.emit(moved);
        }
      }
      return;
    }

    const draftAnn = this.draftAnnotation();
    if (draftAnn) {
      const origin = this.dragOrigin;
      this.dragOrigin = null;
      this.draftAnnotation.set(null);
      const freePts = this.dragFreehandPoints;
      this.dragFreehandPoints = [];

      const validSize =
        draftAnn.type === 'freehand'
          ? freePts.length >= 2
          : draftAnn.type === 'arrow'
            ? Math.hypot(draftAnn.w, draftAnn.h) >= 0.02
            : draftAnn.w >= 0.02 && draftAnn.h >= 0.02;

      if (this.didDragMove && validSize && draftAnn.type !== 'freehand') {
        this.annotationAdd.emit({
          type: draftAnn.type,
          x: draftAnn.x,
          y: draftAnn.y,
          w: draftAnn.w,
          h: draftAnn.h,
          points: draftAnn.points ? [...draftAnn.points] : undefined,
          timestamp: this.currentTime(),
        });
      } else if (this.didDragMove && validSize && draftAnn.type === 'freehand') {
        this.annotationAdd.emit({
          type: 'freehand',
          x: draftAnn.x,
          y: draftAnn.y,
          w: draftAnn.w,
          h: draftAnn.h,
          points: freePts,
          timestamp: this.currentTime(),
        });
      } else if (!this.didDragMove && origin) {
        const hit = this.findHitAnnotation(origin.x, origin.y);
        if (hit) {
          this.annotationSelect.emit(hit.id);
        }
      }
      return;
    }

    if (!this.dragOrigin) return;
    const finishedCrop = this.draftCropRect();
    const clickOrigin = this.dragOrigin;
    this.dragOrigin = null;
    this.draftCropRect.set(null);

    if (this.didDragMove && finishedCrop && finishedCrop.w >= 0.04 && finishedCrop.h >= 0.04) {
      if (this.activeAnnotationTool() === 'crop') {
        this.pendingCropChange.emit(finishedCrop);
      } else if (this.enableDragCrop()) {
        this.dragCropChange.emit(finishedCrop);
      }
    } else if (!this.didDragMove && clickOrigin) {
      const tool = this.activeAnnotationTool();
      if (tool !== null && tool !== 'select') {
        const hit = this.findHitAnnotation(clickOrigin.x, clickOrigin.y);
        if (hit) {
          this.annotationSelect.emit(hit.id);
        }
      }
    }
  }

  onVideoClick(): void {
    if (this.playbackOnly()) {
      this.onTransportPlayClick();
      return;
    }
    if (this.didDragMove) {
      this.didDragMove = false;
      return;
    }
    if (this.gifStudioMode() || this.activeAnnotationTool() !== null) {
      return;
    }
    this.togglePlay.emit();
  }

  private findHitAnnotation(nx: number, ny: number): VideoAnnotation | null {
    const frame = this.mediaFrameEl?.nativeElement;
    const bounds = frame?.getBoundingClientRect();
    const padX = bounds && bounds.width > 0 ? Math.max(0.025, 12 / bounds.width) : 0.03;
    const padY = bounds && bounds.height > 0 ? Math.max(0.025, 12 / bounds.height) : 0.03;
    const visible = this.annotations().filter((ann) =>
      isAnnotationVisibleAtTime(ann, this.currentTime())
    );
    for (let i = visible.length - 1; i >= 0; i -= 1) {
      const a = visible[i];
      if (nx >= a.x - padX && nx <= a.x + a.w + padX && ny >= a.y - padY && ny <= a.y + a.h + padY) {
        return a;
      }
    }
    return null;
  }

  private buildDraftAnnotation(
    type: Exclude<AnnotationTool, 'select' | 'crop'>,
    x: number,
    y: number,
    w: number,
    h: number,
    points?: AnnotationPoint[]
  ): VideoAnnotation {
    return {
      id: '__draft__',
      type,
      x,
      y,
      w,
      h,
      points,
      color: this.annotationColor(),
      strokeWidth: this.annotationStrokeWidth(),
      opacity: this.annotationOpacity(),
      scope: this.annotationScope(),
      startTime: this.currentTime(),
      endTime: this.currentTime() + 0.08,
    };
  }

  private computeNormalizedRect(
    ox: number,
    oy: number,
    cx: number,
    cy: number,
    stageW: number,
    stageH: number
  ): NormalizedCropRect {
    let x0 = Math.min(ox, cx);
    let y0 = Math.min(oy, cy);
    let w = Math.abs(cx - ox);
    let h = Math.abs(cy - oy);

    const targetRatio = this.customCropRatio() ?? getCropAspectRatio(this.cropAspect());
    if (targetRatio != null && stageW > 0 && stageH > 0) {
      const pxW = w * stageW;
      let pxH = pxW / targetRatio;
      const maxPxH = (cy >= oy ? 1 - oy : oy) * stageH;
      if (pxH > maxPxH) {
        pxH = maxPxH;
      }
      const adjustedPxW = pxH * targetRatio;
      w = clamp(adjustedPxW / stageW, 0.02, 1);
      h = clamp(pxH / stageH, 0.02, 1);
      x0 = cx >= ox ? ox : clamp(ox - w, 0, 1 - w);
      y0 = cy >= oy ? oy : clamp(oy - h, 0, 1 - h);
    }

    return { x: clamp(x0, 0, 1 - w), y: clamp(y0, 0, 1 - h), w, h };
  }

  format(seconds: number): string {
    return formatTime(seconds);
  }
}
