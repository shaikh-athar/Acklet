import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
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
import type {
  AnnotationPoint,
  AnnotationScope,
  AnnotationTool,
  AspectMode,
  CaptionPosition,
  CaptionSize,
  CropAspect,
  NormalizedCropRect,
  RotationAngle,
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
        >
          @if (!playbackOnly() && isPadBlurActive()) {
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
        </div>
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
            <strong>{{ format(selectedDuration()) }}</strong><span class="vt-selected-word"> {{ copy.selectedLabel }}</span> ·
          }
          {{ format(effectiveCurrentTime()) }} / {{ format(effectiveDuration()) }}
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
        min-height: 180px;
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
        z-index: 2;
      }

      .vt-drag-crop-box {
        position: absolute;
        border: 2px dashed #3b82f6;
        box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.48);
        pointer-events: none;
        z-index: 3;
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
        z-index: 4;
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

  @ViewChild('videoEl') videoEl?: ElementRef<HTMLVideoElement>;
  @ViewChild('padBgVideoEl') padBgVideoEl?: ElementRef<HTMLVideoElement>;
  @ViewChild('customAudioEl') customAudioEl?: ElementRef<HTMLAudioElement>;
  @ViewChild('stageEl') stageEl?: ElementRef<HTMLDivElement>;
  @ViewChild('mediaFrameEl') mediaFrameEl?: ElementRef<HTMLDivElement>;
  @ViewChild('annotationCanvas') annotationCanvas?: ElementRef<HTMLCanvasElement>;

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
  } | null>(null);
  readonly selectHoverCursor = signal<string | null>(null);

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
      const targetRatio = getCropAspectRatio(this.cropAspect());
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

    const ratio = getCropAspectRatio(this.cropAspect());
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
    mode: 'move' | ResizeHandleKind;
    id: string;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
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
      this.annotations();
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
    this.stageResizeObserver?.disconnect();
    this.stageResizeObserver = null;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.gainNode = null;
    }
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

  onNativePlay(): void {
    this.localPlaying.set(true);
    this.syncPadBgVideo(true);
    this.syncCustomAudio(true);
    this.timeUpdate.emit();
    this.playStateChange.emit(true);
  }

  onNativePause(): void {
    this.localPlaying.set(false);
    const vid = this.videoEl?.nativeElement;
    if (vid && Number.isFinite(vid.currentTime)) {
      this.localTime.set(vid.currentTime);
    }
    this.padBgVideoEl?.nativeElement.pause();
    this.customAudioEl?.nativeElement.pause();
    this.timeUpdate.emit();
    this.playStateChange.emit(false);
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
      void vid.play().catch(() => {});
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
      void audioEl.play().catch(() => {});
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
      void bg.play().catch(() => {});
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

    const now = this.currentTime();
    const playing = this.isPlaying();
    const tx = this.transformOverride();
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

  onStagePointerDown(event: PointerEvent): void {
    if (this.playbackOnly() || this.duration() <= 0) return;
    if ((event.target as HTMLElement)?.closest('button')) return;
    const frame = this.mediaFrameEl?.nativeElement;
    if (!frame) return;

    const bounds = frame.getBoundingClientRect();
    if (this.playbackOnly() || bounds.width <= 0 || bounds.height <= 0) return;

    const nx = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
    const ny = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
    const tool = this.activeAnnotationTool();

    if (tool === 'select') {
      // First check if user clicked a resize handle on the currently selected annotation
      const currentSelected = this.getEffectiveSelected();
      if (currentSelected) {
        const handle = this.hitTestHandle(currentSelected, nx, ny, bounds.width, bounds.height);
        if (handle) {
          this.dragTransformContext = {
            mode: handle,
            id: currentSelected.id,
            origX: currentSelected.x,
            origY: currentSelected.y,
            origW: currentSelected.w,
            origH: currentSelected.h,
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
          mode: 'move',
          id: hit.id,
          origX: hit.x,
          origY: hit.y,
          origW: hit.w,
          origH: hit.h,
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
      this.dragTransformContext = null;
      this.transformOverride.set(null);
      if (moved && this.didDragMove) {
        this.annotationMove.emit(moved);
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
    if (this.activeAnnotationTool() !== null) {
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

    const targetRatio = getCropAspectRatio(this.cropAspect());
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
