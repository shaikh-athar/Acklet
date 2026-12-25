import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  input,
  output,
} from '@angular/core';
import {
  HlmButtonImports,
  TsIconComponent,
  TsTooltipDirective,
  createAnimatedDisclosure,
} from '@acklet/tool-shell';
import { formatTime } from '../lib/format';
import type {
  AnnotationScope,
  AnnotationTool,
  AspectMode,
  CropAspect,
  LoudnessTarget,
  NormalizedCropRect,
  ResizePreset,
  RotationAngle,
  ScopedCropConfig,
  SpeedMode,
  VideoAnnotation,
  VideoFormat,
} from '../lib/presets';
import type {
  AnnotationToolState,
  CustomAudioConfig,
  MergeClipEntry,
  VideoEditorConfig,
} from '../services/video-trimmer-state.service';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

const SPEED_MODE_OPTIONS: readonly { value: SpeedMode; label: string }[] = [
  { value: 0.5, label: '0.5×' },
  { value: 1, label: '1×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2×' },
  { value: 'ramp', label: 'Ramp' },
];
const RESIZE_OPTIONS: readonly { value: ResizePreset; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: '1080p', label: '1080p' },
  { value: '720p', label: '720p' },
  { value: '480p', label: '480p' },
];
const CROP_OPTIONS: readonly { value: CropAspect; label: string }[] = [
  { value: 'original', label: 'Auto' },
  { value: '16:9', label: '16:9' },
  { value: '9:16', label: '9:16' },
  { value: '1:1', label: '1:1' },
  { value: '4:5', label: '4:5' },
];
const ASPECT_MODE_OPTIONS: readonly { value: AspectMode; label: string }[] = [
  { value: 'crop', label: 'Crop' },
  { value: 'pad', label: 'Pad with blur' },
];
const LOUDNESS_OPTIONS: readonly { value: LoudnessTarget; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'youtube', label: 'YouTube (-14)' },
  { value: 'podcast', label: 'Podcast (-16)' },
];
const VIDEO_FORMAT_OPTIONS: readonly { value: VideoFormat; label: string }[] = [
  { value: 'mp4', label: 'MP4' },
  { value: 'webm', label: 'WebM' },
];
const AUDIO_FORMAT_OPTIONS: readonly { value: VideoFormat; label: string }[] = [
  { value: 'mp3', label: 'MP3' },
  { value: 'm4a', label: 'M4A' },
];
const ANNOTATION_SCOPE_OPTIONS: readonly { value: AnnotationScope; label: string }[] = [
  { value: 'single-frame', label: 'Single frame' },
  { value: 'time-range', label: 'Time range' },
  { value: 'whole-clip', label: 'Whole clip' },
];
const ANNOTATION_TOOL_OPTIONS: readonly { value: AnnotationTool; label: string; icon: string }[] = [
  { value: 'select', label: 'Select / move / resize', icon: 'mouse-pointer' },
  { value: 'crop', label: 'Crop', icon: 'crop' },
  { value: 'rectangle', label: 'Rectangle', icon: 'square' },
  { value: 'circle', label: 'Circle', icon: 'circle' },
  { value: 'arrow', label: 'Arrow', icon: 'arrow-up-right' },
  { value: 'freehand', label: 'Freehand', icon: 'signature' },
  { value: 'blur', label: 'Blur', icon: 'opacity' },
  { value: 'pixelate', label: 'Pixelate', icon: 'grid-3x3' },
  { value: 'solid', label: 'Solid fill', icon: 'paint-bucket' },
];

@Component({
  selector: 'app-vt-video-editor-settings',
  standalone: true,
  imports: [TsIconComponent, TsTooltipDirective, HlmButtonImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="vt-editor-settings">
      <!-- 1. Undo / Redo icon buttons -->
      <div class="vt-undo-bar">
        <span class="vt-section-title">{{ copy.undoBtn }} / {{ copy.redoBtn }}</span>
        <div class="vt-undo-group">
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="icon-sm"
            [disabled]="disabled() || !canUndo()"
            [attr.aria-label]="copy.undoBtn"
            [tsTooltip]="copy.undoBtn + ' (Ctrl/Cmd+Z)'"
            (click)="undoRequested.emit()"
          >
            <ts-icon name="undo" [size]="14" />
          </button>
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="icon-sm"
            [disabled]="disabled() || !canRedo()"
            [attr.aria-label]="copy.redoBtn"
            [tsTooltip]="copy.redoBtn + ' (Ctrl/Cmd+Shift+Z)'"
            (click)="redoRequested.emit()"
          >
            <ts-icon name="redo" [size]="14" />
          </button>
        </div>
      </div>

      <!-- 2. Annotate frame (collapsible, moved to top + subtle gray highlight) -->
      <section class="vt-section vt-annotate-section" [attr.aria-label]="copy.annotateLabel">
        <div class="vt-section-head vt-annotate-head">
          <button
            type="button"
            class="vt-annotate-toggle"
            [attr.aria-expanded]="annotateExpanded()"
            (click)="annotateToggleRequested.emit()"
          >
            <ts-icon
              [name]="annotateExpanded() ? 'chevron-up' : 'chevron-down'"
              [size]="14"
              class="vt-collapse-chevron"
            />
            <span class="vt-section-title">{{ copy.annotateLabel }}</span>
            @if (badgeCount() > 0) {
              <span class="vt-count-badge">{{ badgeCount() }}</span>
            }
          </button>

          <div #infoWrap class="vt-info-wrap">
            <button
              type="button"
              class="vt-info-btn"
              [attr.aria-label]="copy.annotateInfoAria"
              [attr.aria-expanded]="infoDisclosure.open()"
              (click)="toggleInfoPopover($event)"
            >
              <ts-icon name="info" [size]="13" />
            </button>
            @if (infoDisclosure.rendered()) {
              <div
                class="vt-info-popover"
                [class.is-closing]="infoDisclosure.closing()"
                role="dialog"
                [attr.aria-label]="copy.annotateInfoAria"
                (click)="$event.stopPropagation()"
              >
                <ul class="vt-info-list">
                  <li>{{ copy.annotateInfoScope }}</li>
                  <li>{{ copy.annotateInfoRender }}</li>
                  <li>{{ copy.annotateInfoSession }}</li>
                </ul>
              </div>
            }
          </div>
        </div>

        @if (annotateExpanded()) {
          <!-- Scope -->
          <div class="vt-segmented vt-segmented--3" role="group" [attr.aria-label]="copy.annotateScopeLabel">
            @for (sc of annotationScopeOptions; track sc.value) {
              <button
                type="button"
                class="vt-segmented-btn"
                [class.is-active]="annotationState().scope === sc.value"
                [disabled]="disabled()"
                [attr.aria-pressed]="annotationState().scope === sc.value"
                (click)="onScopeChange(sc.value)"
              >
                {{ sc.label }}
              </button>
            }
          </div>

          @if (annotationState().scope === 'single-frame') {
            <p class="vt-hint">{{ copy.annotateFrameTimeLabel }}: {{ formatDur(currentTime()) }}</p>
          } @else if (annotationState().scope === 'time-range') {
            <div class="vt-range-inputs">
              <label class="vt-range-field">
                <span>{{ copy.annotateRangeStartLabel }} (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  [max]="duration()"
                  [disabled]="disabled()"
                  [value]="annotationState().rangeStart.toFixed(1)"
                  (change)="onRangeStartChange($event)"
                  class="vt-num-input"
                />
              </label>
              <label class="vt-range-field">
                <span>{{ copy.annotateRangeEndLabel }} (s)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  [max]="duration()"
                  [disabled]="disabled()"
                  [value]="annotationState().rangeEnd.toFixed(1)"
                  (change)="onRangeEndChange($event)"
                  class="vt-num-input"
                />
              </label>
            </div>
          } @else {
            <p class="vt-hint">{{ copy.scopeWholeClip }} (0:00 – {{ formatDur(duration()) }})</p>
          }

          <!-- Tools (including Crop) -->
          <div class="vt-annotate-tools" role="group" [attr.aria-label]="copy.annotateToolsLabel">
            @for (t of annotationToolOptions; track t.value) {
              <button
                type="button"
                class="vt-tool-icon-btn"
                [class.is-active]="annotationState().tool === t.value"
                [disabled]="disabled()"
                [tsTooltip]="t.label"
                [attr.aria-label]="t.label"
                [attr.aria-pressed]="annotationState().tool === t.value"
                (click)="toggleAnnotationTool(t.value)"
              >
                <ts-icon [name]="t.icon" [size]="14" />
              </button>
            }
          </div>

          @if (annotationState().tool === 'crop' && !pendingCrop()) {
            <p class="vt-hint">Drag a crop rectangle on the preview, then click Apply.</p>
          } @else if (activeToolLabel(); as activeLabel) {
            <p class="vt-hint">
              {{ annotationState().tool === 'select' ? 'Click any annotation to move or resize; click empty area to deselect' : activeLabel + ' — drag on preview (click icon again to exit)' }}
            </p>
          }

          <!-- Manual Crop Preview Confirmation / Applied Crop Bar -->
          @if (pendingCrop()) {
            <div class="vt-crop-confirm-bar">
              <span class="vt-crop-confirm-text">{{ copy.cropPendingHint }}</span>
              <div class="vt-crop-confirm-btns">
                <button
                  type="button"
                  hlmBtn
                  variant="default"
                  size="xs"
                  [disabled]="disabled()"
                  (click)="cropApplyRequested.emit()"
                >
                  {{ copy.cropApplyBtn }}
                </button>
                <button
                  type="button"
                  hlmBtn
                  variant="outline"
                  size="xs"
                  [disabled]="disabled()"
                  (click)="cropCancelRequested.emit()"
                >
                  {{ copy.cropDiscardBtn }}
                </button>
              </div>
            </div>
          } @else if (appliedCrop(); as ac) {
            <div class="vt-crop-confirm-bar">
              <span class="vt-crop-confirm-text">
                {{ copy.cropAppliedLabel }} ({{ ac.scope === 'whole-clip' ? 'Whole clip' : ac.scope === 'single-frame' ? '@ ' + formatDur(ac.startTime) : formatDur(ac.startTime) + '–' + formatDur(ac.endTime) }})
              </span>
              <button
                type="button"
                hlmBtn
                variant="outline"
                size="xs"
                [disabled]="disabled()"
                (click)="cropResetRequested.emit()"
              >
                {{ copy.resetCropBtn }}
              </button>
            </div>
          }

          <!-- Style controls: colour, stroke width (1-12 px), opacity -->
          <div class="vt-style-grid">
            <label class="vt-style-color">
              <span class="vt-style-label">{{ copy.annotateColorLabel }}</span>
              <input
                type="color"
                [disabled]="disabled()"
                [value]="annotationState().color"
                (input)="onColorInput($event)"
                class="vt-color-input"
              />
            </label>
            <label class="vt-style-slider">
              <div class="vt-style-label-row">
                <span class="vt-style-label">{{ copy.annotateStrokeLabel }}</span>
                <span class="vt-val">{{ annotationState().strokeWidth }} px</span>
              </div>
              <input
                type="range"
                min="1"
                max="12"
                step="1"
                [disabled]="disabled()"
                [value]="annotationState().strokeWidth"
                [style.--slider-progress.%]="((annotationState().strokeWidth - 1) / 11) * 100"
                (input)="onStrokeInput($event)"
                class="vt-slider"
              />
            </label>
            <label class="vt-style-slider">
              <div class="vt-style-label-row">
                <span class="vt-style-label">{{ copy.annotateOpacityLabel }}</span>
                <span class="vt-val">{{ opacityPct() }}%</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                [disabled]="disabled()"
                [value]="annotationState().opacity"
                [style.--slider-progress.%]="opacityPct()"
                (input)="onOpacityInput($event)"
                class="vt-slider"
              />
            </label>
          </div>

          <!-- Annotation list -->
          @if (annotations().length > 0) {
            <div class="vt-ann-list">
              @for (ann of annotations(); track ann.id) {
                <div
                  class="vt-ann-item"
                  [class.is-selected]="selectedAnnotationId() === ann.id"
                  role="button"
                  tabindex="0"
                  (click)="annotationSelect.emit(ann.id)"
                  (keydown.enter)="annotationSelect.emit(ann.id)"
                >
                  <span
                    class="vt-ann-swatch"
                    [style.background]="ann.color"
                    aria-hidden="true"
                  ></span>
                  <span class="vt-ann-meta">
                    <strong>{{ toolTitle(ann.type) }}</strong>
                    <span>{{ scopeShort(ann) }}</span>
                  </span>
                  <button
                    type="button"
                    class="vt-mini-icon-btn"
                    [disabled]="disabled()"
                    [attr.aria-label]="copy.annotateDeleteAria"
                    (click)="$event.stopPropagation(); annotationRemove.emit(ann.id)"
                  >
                    <ts-icon name="trash-2" [size]="12" />
                  </button>
                </div>
              }
              <button
                type="button"
                hlmBtn
                variant="outline"
                size="xs"
                class="vt-full-btn"
                [disabled]="disabled()"
                (click)="annotationsClearAll.emit()"
              >
                {{ copy.annotateClearAllBtn }}
              </button>
            </div>
          }
        }
      </section>

      <!-- 3. Audio (original volume + mute + Attach custom audio with Mix/Replace, Loop/Once & Start offset) -->
      <section class="vt-section" [attr.aria-label]="copy.volumeLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.volumeLabel }}</h2>
          <div class="vt-audio-head-right">
            <span class="vt-val">
              {{ config().mute || (customAudio()?.mode === 'replace') ? 0 : config().volumePercent }}%
            </span>
            <input
              #customAudioInput
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.ogg,.flac,audio/*"
              hidden
              (change)="onCustomAudioPicked($event)"
            />
            @if (!customAudio()) {
              <button
                type="button"
                hlmBtn
                variant="outline"
                size="xs"
                [disabled]="disabled()"
                (click)="customAudioInput.click()"
              >
                <ts-icon name="music" [size]="12" />
                <span>{{ copy.customAudioAddBtn }}</span>
              </button>
            }
          </div>
        </div>

        @if (!customAudio() || customAudio()!.mode === 'mix') {
          <input
            id="vt-volume-slider"
            type="range"
            min="0"
            max="200"
            step="5"
            [disabled]="disabled() || config().mute"
            [value]="config().volumePercent"
            [style.--slider-progress.%]="volumePct()"
            [attr.aria-label]="copy.volumeSliderLabel"
            (input)="onVolumeInput($event)"
            class="vt-slider"
          />
          <div class="vt-effect-row">
            <label for="vt-audio-mute-switch" class="vt-effect-title">{{ copy.muteControlLabel }}</label>
            <button
              id="vt-audio-mute-switch"
              type="button"
              role="switch"
              class="ts-toggle-switch"
              [class.is-checked]="config().mute"
              [disabled]="disabled()"
              [attr.aria-checked]="config().mute"
              (click)="configChange.emit({ mute: !config().mute })"
            >
              <span class="ts-toggle-thumb"></span>
            </button>
          </div>
        } @else {
          <p class="vt-hint">{{ copy.customAudioReplace }} is active — original video audio is muted on preview &amp; export.</p>
        }

        @if (!customAudio()) {
          <p class="vt-hint">{{ copy.customAudioHint }}</p>
        } @else {
          @if (customAudio(); as ca) {
            <div class="vt-custom-audio-card">
              <div class="vt-ca-header">
                <div class="vt-ca-meta">
                  <ts-icon name="music" [size]="13" />
                  <span class="vt-ca-name">{{ ca.name }}</span>
                  <span class="vt-ca-dur">{{ formatDur(ca.duration) }}</span>
                </div>
                <button
                  type="button"
                  class="vt-mini-icon-btn"
                  [disabled]="disabled()"
                  [tsTooltip]="copy.customAudioRemoveAria"
                  [attr.aria-label]="copy.customAudioRemoveAria"
                  (click)="customAudioRemove.emit()"
                >
                  <ts-icon name="x" [size]="12" />
                </button>
              </div>

              <!-- Behavior: Replace original vs Mix with original -->
              <div class="vt-segmented vt-segmented--2" role="group" aria-label="Custom audio behavior">
                <button
                  type="button"
                  class="vt-segmented-btn"
                  [class.is-active]="ca.mode === 'replace'"
                  [disabled]="disabled()"
                  (click)="customAudioChange.emit({ mode: 'replace' })"
                >
                  {{ copy.customAudioReplace }}
                </button>
                <button
                  type="button"
                  class="vt-segmented-btn"
                  [class.is-active]="ca.mode === 'mix'"
                  [disabled]="disabled() || hasAudio() === false"
                  (click)="customAudioChange.emit({ mode: 'mix' })"
                >
                  {{ copy.customAudioMix }}
                </button>
              </div>

              <!-- Custom audio volume -->
              <div class="vt-style-slider">
                <div class="vt-style-label-row">
                  <span class="vt-style-label">{{ copy.customAudioVolumeLabel }}</span>
                  <span class="vt-val">{{ ca.volumePercent }}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="200"
                  step="5"
                  [disabled]="disabled()"
                  [value]="ca.volumePercent"
                  [style.--slider-progress.%]="(ca.volumePercent / 200) * 100"
                  (input)="onCustomAudioVolumeInput($event)"
                  class="vt-slider"
                />
              </div>

              <!-- Length mismatch behavior: Stop once vs Loop -->
              <div class="vt-ca-row">
                <span class="vt-style-label">{{ copy.customAudioShortLabel }}</span>
                <div class="vt-segmented vt-segmented--2" role="group" [attr.aria-label]="copy.customAudioShortLabel">
                  <button
                    type="button"
                    class="vt-segmented-btn"
                    [class.is-active]="!ca.loop"
                    [disabled]="disabled()"
                    (click)="customAudioChange.emit({ loop: false })"
                  >
                    {{ copy.customAudioStopOnce }}
                  </button>
                  <button
                    type="button"
                    class="vt-segmented-btn"
                    [class.is-active]="ca.loop"
                    [disabled]="disabled()"
                    (click)="customAudioChange.emit({ loop: true })"
                  >
                    {{ copy.customAudioLoop }}
                  </button>
                </div>
              </div>

              <!-- Start offset + At playhead -->
              <div class="vt-ca-offset-row">
                <label class="vt-range-field vt-ca-offset-field">
                  <span>{{ copy.customAudioOffsetLabel }}</span>
                  <input
                    type="number"
                    min="0"
                    [max]="selectedDuration()"
                    step="0.1"
                    [disabled]="disabled()"
                    [value]="ca.startOffsetSec.toFixed(1)"
                    (change)="onCustomAudioOffsetChange($event)"
                    class="vt-num-input"
                  />
                </label>
                <div class="vt-ca-offset-btns">
                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    size="xs"
                    [disabled]="disabled()"
                    (click)="customAudioOffsetToPlayhead.emit()"
                  >
                    {{ copy.customAudioAtPlayheadBtn }}
                  </button>
                  @if (ca.startOffsetSec > 0) {
                    <button
                      type="button"
                      hlmBtn
                      variant="ghost"
                      size="xs"
                      [disabled]="disabled()"
                      (click)="customAudioChange.emit({ startOffsetSec: 0 })"
                    >
                      {{ copy.customAudioResetOffsetBtn }}
                    </button>
                  }
                </div>
              </div>

              <!-- Fade custom audio -->
              <div class="vt-effect-row">
                <label for="vt-ca-fade-switch" class="vt-effect-title">{{ copy.customAudioFadeLabel }}</label>
                <button
                  id="vt-ca-fade-switch"
                  type="button"
                  role="switch"
                  class="ts-toggle-switch"
                  [class.is-checked]="ca.applyFade"
                  [disabled]="disabled()"
                  [attr.aria-checked]="ca.applyFade"
                  (click)="customAudioChange.emit({ applyFade: !ca.applyFade })"
                >
                  <span class="ts-toggle-thumb"></span>
                </button>
              </div>
              <p class="vt-hint">{{ copy.customAudioLengthNote }}</p>
            </div>
          }
        }
      </section>

      <!-- 4. Playback speed (including Ramp preset) -->
      <section class="vt-section" [attr.aria-label]="copy.speedLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.speedLabel }}</h2>
        </div>
        <div class="vt-segmented vt-segmented--5" role="group" [attr.aria-label]="copy.speedLabel">
          @for (spd of speedOptions; track spd.label) {
            <button
              type="button"
              class="vt-segmented-btn"
              [class.is-active]="config().speedPreset === spd.value"
              [disabled]="disabled()"
              [attr.aria-pressed]="config().speedPreset === spd.value"
              (click)="configChange.emit({ speedPreset: spd.value })"
            >
              {{ spd.label }}
            </button>
          }
        </div>
      </section>

      <!-- 5. Output + Batch export toggle -->
      <section class="vt-section" [attr.aria-label]="copy.formatLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.formatLabel }}</h2>
        </div>
        <div class="vt-segmented vt-segmented--2" role="group" [attr.aria-label]="copy.formatLabel">
          @for (fmt of videoFormatOptions; track fmt.value) {
            <button
              type="button"
              class="vt-segmented-btn"
              [class.is-active]="config().format === fmt.value && !config().batchExport"
              [disabled]="disabled()"
              [attr.aria-pressed]="config().format === fmt.value && !config().batchExport"
              (click)="configChange.emit({ format: fmt.value, batchExport: false })"
            >
              {{ fmt.label }}
            </button>
          }
        </div>
        <div class="vt-effect-row">
          <label for="vt-batch-export-switch" class="vt-effect-title">{{ copy.batchExportLabel }}</label>
          <button
            id="vt-batch-export-switch"
            type="button"
            role="switch"
            class="ts-toggle-switch"
            [class.is-checked]="config().batchExport"
            [disabled]="disabled()"
            [attr.aria-checked]="config().batchExport"
            (click)="configChange.emit({ batchExport: !config().batchExport })"
          >
            <span class="ts-toggle-thumb"></span>
          </button>
        </div>
      </section>

      <!-- 6. Extract audio -->
      <section class="vt-section" [attr.aria-label]="copy.extractAudioLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.extractAudioLabel }}</h2>
        </div>
        @if (hasAudio() === false) {
          <p class="vt-silent-note" role="status">{{ copy.silentAudioNote }}</p>
        } @else {
          <div class="vt-segmented vt-segmented--2" role="group" [attr.aria-label]="copy.extractAudioLabel">
            @for (fmt of audioFormatOptions; track fmt.value) {
              <button
                type="button"
                class="vt-segmented-btn"
                [class.is-active]="config().format === fmt.value && !config().batchExport"
                [disabled]="disabled()"
                [attr.aria-pressed]="config().format === fmt.value && !config().batchExport"
                (click)="configChange.emit({ format: fmt.value, batchExport: false })"
              >
                {{ fmt.label }}
              </button>
            }
          </div>
        }
      </section>

      <!-- 7. Merge clips -->
      <section class="vt-section" [attr.aria-label]="copy.mergeSectionLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.mergeSectionLabel }}</h2>
          <input
            #mergeInput
            type="file"
            multiple
            accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
            hidden
            (change)="onMergeFilesPicked($event)"
          />
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="xs"
            [disabled]="disabled() || mergeClips().length >= 5"
            (click)="mergeInput.click()"
          >
            <ts-icon name="plus" [size]="12" />
            <span>{{ copy.mergeAddBtn }}</span>
          </button>
        </div>

        @if (mergeClips().length === 0) {
          <p class="vt-hint">{{ copy.mergeEmptyHint }}</p>
        } @else {
          <div class="vt-merge-list">
            @for (clip of mergeClips(); track clip.id; let idx = $index) {
              <div
                class="vt-merge-item"
                draggable="true"
                (dragstart)="onDragStart(idx)"
                (dragover)="$event.preventDefault()"
                (drop)="onDropItem(idx)"
              >
                <span class="vt-merge-idx">{{ idx + 1 }}.</span>
                <span class="vt-merge-name">{{ clip.name }}</span>
                <span class="vt-merge-meta">
                  {{ clip.width > 0 ? clip.width + '×' + clip.height : '' }} · {{ formatDur(clip.duration) }}
                </span>
                <div class="vt-merge-btns">
                  <button
                    type="button"
                    class="vt-mini-icon-btn"
                    [disabled]="idx === 0 || disabled()"
                    aria-label="Move clip up"
                    (click)="mergeReorder.emit({ from: idx, to: idx - 1 })"
                  >
                    <ts-icon name="chevron-up" [size]="12" />
                  </button>
                  <button
                    type="button"
                    class="vt-mini-icon-btn"
                    [disabled]="idx === mergeClips().length - 1 || disabled()"
                    aria-label="Move clip down"
                    (click)="mergeReorder.emit({ from: idx, to: idx + 1 })"
                  >
                    <ts-icon name="chevron-down" [size]="12" />
                  </button>
                  <button
                    type="button"
                    class="vt-mini-icon-btn"
                    [disabled]="disabled()"
                    aria-label="Remove clip"
                    (click)="mergeRemove.emit(clip.id)"
                  >
                    <ts-icon name="x" [size]="12" />
                  </button>
                </div>
              </div>
            }
          </div>
        }

        <button
          type="button"
          hlmBtn
          variant="secondary"
          size="sm"
          class="vt-merge-run-btn"
          [disabled]="disabled() || mergeClips().length < 2"
          (click)="mergeRun.emit()"
        >
          <ts-icon name="layers" [size]="14" />
          <span>{{ copy.mergeBtn }} ({{ mergeClips().length }})</span>
        </button>
      </section>

      <!-- 8. Loudness normalization (loudnorm) -->
      <section class="vt-section" [attr.aria-label]="copy.loudnessLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.loudnessLabel }}</h2>
        </div>
        <div class="vt-segmented vt-segmented--3" role="group" [attr.aria-label]="copy.loudnessLabel">
          @for (ld of loudnessOptions; track ld.value) {
            <button
              type="button"
              class="vt-segmented-btn"
              [class.is-active]="config().loudness === ld.value"
              [disabled]="disabled() || config().mute || hasAudio() === false"
              [attr.aria-pressed]="config().loudness === ld.value"
              (click)="configChange.emit({ loudness: ld.value })"
            >
              {{ ld.label }}
            </button>
          }
        </div>
      </section>

      <!-- 9. Resize -->
      <section class="vt-section" [attr.aria-label]="copy.resizeLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.resizeLabel }}</h2>
        </div>
        <div class="vt-segmented vt-segmented--4" role="group" [attr.aria-label]="copy.resizeLabel">
          @for (r of resizeOptions; track r.value) {
            <button
              type="button"
              class="vt-segmented-btn"
              [class.is-active]="config().resize === r.value"
              [disabled]="disabled()"
              [attr.aria-pressed]="config().resize === r.value"
              (click)="configChange.emit({ resize: r.value })"
            >
              {{ r.label }}
            </button>
          }
        </div>
      </section>

      <!-- 10. Rotate & flip -->
      <section class="vt-section" [attr.aria-label]="copy.rotateFlipLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.rotateFlipLabel }}</h2>
          @if (config().rotate !== 0) {
            <span class="vt-val">{{ config().rotate }}°</span>
          }
        </div>
        <div class="vt-action-grid-3">
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="sm"
            class="vt-transform-btn"
            [class.is-active]="config().rotate !== 0"
            [disabled]="disabled()"
            (click)="cycleRotate()"
          >
            <ts-icon name="rotate-cw" [size]="14" />
            <span>90°</span>
          </button>
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="sm"
            class="vt-transform-btn"
            [class.is-active]="config().flipH"
            [disabled]="disabled()"
            [attr.aria-pressed]="config().flipH"
            (click)="configChange.emit({ flipH: !config().flipH })"
          >
            <ts-icon name="flip-horizontal" [size]="14" />
            <span>{{ copy.flipHLabel }}</span>
          </button>
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="sm"
            class="vt-transform-btn"
            [class.is-active]="config().flipV"
            [disabled]="disabled()"
            [attr.aria-pressed]="config().flipV"
            (click)="configChange.emit({ flipV: !config().flipV })"
          >
            <ts-icon name="flip-vertical" [size]="14" />
            <span>{{ copy.flipVLabel }}</span>
          </button>
        </div>
      </section>

      <!-- 11. Crop & aspect framing -->
      <section class="vt-section" [attr.aria-label]="copy.cropLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.cropLabel }}</h2>
          @if (config().crop !== 'original' || config().cropRect) {
            <button
              type="button"
              class="vt-inline-reset-btn"
              [disabled]="disabled()"
              (click)="configChange.emit({ crop: 'original', cropRect: null })"
            >
              {{ copy.resetCropBtn }}
            </button>
          }
        </div>
        <div class="vt-segmented vt-segmented--5" role="group" [attr.aria-label]="copy.cropLabel">
          @for (opt of cropOptions; track opt.value) {
            <button
              type="button"
              class="vt-segmented-btn"
              [class.is-active]="config().crop === opt.value && !config().cropRect"
              [disabled]="disabled()"
              [attr.aria-pressed]="config().crop === opt.value && !config().cropRect"
              (click)="configChange.emit({ crop: opt.value, cropRect: null })"
            >
              {{ opt.label }}
            </button>
          }
        </div>
        <div class="vt-segmented vt-segmented--2" role="group" aria-label="Aspect framing mode">
          @for (m of aspectModeOptions; track m.value) {
            <button
              type="button"
              class="vt-segmented-btn"
              [class.is-active]="config().aspectMode === m.value"
              [disabled]="disabled()"
              [attr.aria-pressed]="config().aspectMode === m.value"
              (click)="configChange.emit({ aspectMode: m.value })"
            >
              {{ m.label }}
            </button>
          }
        </div>
        <p class="vt-hint">Preset aspect ratio or use the Crop tool in Annotate frame.</p>
      </section>

      <!-- 12. Effects -->
      <section class="vt-section" [attr.aria-label]="copy.effectsLabel">
        <div class="vt-section-head">
          <h2 class="vt-section-title">{{ copy.effectsLabel }}</h2>
        </div>

        <div class="vt-effect-item">
          <div class="vt-effect-row">
            <label for="vt-effects-fade-switch" class="vt-effect-title">{{ copy.fadeLabel }}</label>
            <button
              id="vt-effects-fade-switch"
              type="button"
              role="switch"
              class="ts-toggle-switch"
              [class.is-checked]="config().fade"
              [disabled]="disabled()"
              [attr.aria-checked]="config().fade"
              (click)="configChange.emit({ fade: !config().fade })"
            >
              <span class="ts-toggle-thumb"></span>
            </button>
          </div>
          <p class="vt-hint">{{ copy.fadeDesc }}</p>
        </div>
      </section>
    </div>
  `,
  styles: [
    `
      .vt-editor-settings {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-12, 12px);
      }

      .vt-undo-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
      }

      .vt-undo-group {
        display: inline-flex;
        align-items: center;
        gap: var(--ts-space-4, 4px);
      }

      .vt-section {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
        padding-top: var(--ts-space-12, 12px);
        border-top: 1px solid var(--border-subtle);
      }

      .vt-annotate-section {
        padding: var(--ts-space-12, 12px);
        border-radius: 12px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle, rgba(15, 23, 42, 0.03));
      }

      :host-context([data-theme='dark']) .vt-annotate-section,
      [data-theme='dark'] .vt-annotate-section {
        background: rgba(255, 255, 255, 0.045);
      }

      .vt-annotate-section .vt-tool-icon-btn,
      .vt-annotate-section .vt-ann-item,
      .vt-annotate-section .vt-num-input {
        background: var(--surface);
      }

      .vt-section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
        min-height: 20px;
      }

      .vt-title-with-info {
        display: inline-flex;
        align-items: center;
        gap: var(--ts-space-4, 4px);
      }

      .vt-annotate-head {
        gap: var(--ts-space-8, 8px);
      }

      .vt-annotate-toggle {
        flex: 1 1 auto;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: var(--ts-space-8, 8px);
        padding: 2px 4px;
        margin: -2px -4px;
        border: 0;
        border-radius: 7px;
        background: transparent;
        color: inherit;
        cursor: pointer;
        text-align: left;
      }

      .vt-annotate-toggle:hover {
        color: var(--text);
      }

      .vt-annotate-toggle:focus-visible {
        outline: 2px solid var(--tool-accent, var(--accent, #2563EB));
        outline-offset: 2px;
      }

      .vt-collapse-chevron {
        color: var(--text-3);
        flex-shrink: 0;
      }

      .vt-count-badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 18px;
        height: 18px;
        padding: 0 5px;
        border-radius: 999px;
        background: var(--accent-soft);
        color: var(--tool-accent, var(--accent, #2563EB));
        font-size: 11px;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .vt-crop-confirm-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
        padding: 6px 8px;
        border-radius: 8px;
        border: 1px solid var(--accent-border);
        background: var(--accent-soft);
      }

      .vt-crop-confirm-text {
        font-size: 11.5px;
        color: var(--text);
        line-height: 1.3;
      }

      .vt-crop-confirm-btns {
        display: inline-flex;
        align-items: center;
        gap: var(--ts-space-4, 4px);
        flex-shrink: 0;
      }

      .vt-info-wrap {
        position: relative;
        display: inline-flex;
        flex-shrink: 0;
      }

      .vt-info-btn {
        display: grid;
        place-items: center;
        width: 20px;
        height: 20px;
        padding: 0;
        border: 0;
        border-radius: 999px;
        background: transparent;
        color: var(--text-3);
        cursor: pointer;
      }

      .vt-info-btn:hover {
        background: var(--accent-soft);
        color: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-info-popover {
        position: absolute;
        right: 0;
        left: auto;
        top: calc(100% + 6px);
        width: 264px;
        padding: var(--ts-space-12, 12px);
        border-radius: 10px;
        border: 1px solid var(--border-subtle);
        background: var(--ts-surface-raised, var(--surface));
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.16);
        z-index: 40;
        transform-origin: top right;
        animation: vtInfoOpen 175ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }

      .vt-info-popover.is-closing {
        pointer-events: none;
        animation: vtInfoClose 150ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
      }

      @keyframes vtInfoOpen {
        from {
          opacity: 0;
          translate: 0 -5px;
          scale: 0.95;
        }
        to {
          opacity: 1;
          translate: 0 0;
          scale: 1;
        }
      }

      @keyframes vtInfoClose {
        from {
          opacity: 1;
          translate: 0 0;
          scale: 1;
        }
        to {
          opacity: 0;
          translate: 0 -5px;
          scale: 0.95;
        }
      }

      .vt-inline-reset-btn {
        padding: 2px 8px;
        border-radius: 999px;
        border: 1px solid var(--border-subtle);
        background: transparent;
        color: var(--tool-accent, var(--accent, #2563EB));
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-inline-reset-btn:hover:not(:disabled) {
        background: var(--accent-soft);
      }

      :host-context([data-theme='dark']) .vt-info-popover,
      [data-theme='dark'] .vt-info-popover {
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.45);
      }

      .vt-info-list {
        margin: 0;
        padding-left: 16px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        font-size: 12px;
        line-height: 1.45;
        color: var(--text-2);
      }

      .vt-section-title {
        margin: 0;
        font-size: var(--ts-type-section-label-size, 12px);
        line-height: var(--ts-type-section-label-lh, 16px);
        font-weight: var(--ts-type-section-label-weight, 600);
        letter-spacing: var(--ts-type-section-label-tracking, 0.08em);
        text-transform: uppercase;
        color: var(--text-3);
      }

      .vt-val {
        font-size: var(--ts-type-caption-size, 12px);
        font-weight: 600;
        color: var(--tool-accent, var(--accent, #2563EB));
        font-variant-numeric: tabular-nums;
      }

      .vt-hint,
      .vt-silent-note {
        margin: 0;
        font-size: var(--ts-type-caption-size, 12px);
        line-height: var(--ts-type-caption-lh, 16px);
        color: var(--text-3);
      }

      .vt-range-inputs {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--ts-space-8, 8px);
      }

      .vt-range-field {
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 11px;
        color: var(--text-3);
      }

      .vt-num-input {
        height: 30px;
        padding: 0 var(--ts-space-8, 8px);
        border-radius: 7px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text);
        font-size: 12px;
        font-variant-numeric: tabular-nums;
      }

      .vt-annotate-tools {
        display: grid;
        grid-template-columns: repeat(9, minmax(0, 1fr));
        gap: var(--ts-space-4, 4px);
      }

      .vt-tool-icon-btn {
        display: grid;
        place-items: center;
        height: 32px;
        padding: 0;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        color: var(--text-2);
        cursor: pointer;
        transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
      }

      .vt-tool-icon-btn:hover:not(:disabled) {
        border-color: var(--accent-border);
        color: var(--text);
      }

      .vt-tool-icon-btn.is-active {
        border-color: var(--tool-accent, var(--accent, #2563EB));
        background: var(--accent-soft);
        color: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-tool-icon-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-style-grid {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr);
        align-items: center;
        gap: var(--ts-space-8, 8px);
      }

      .vt-style-color,
      .vt-style-slider {
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .vt-style-label-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4px;
      }

      .vt-style-label {
        font-size: 11px;
        color: var(--text-3);
      }

      .vt-color-input {
        width: 34px;
        height: 26px;
        padding: 1px;
        border-radius: 6px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        cursor: pointer;
      }

      .vt-ann-list {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-4, 4px);
      }

      .vt-ann-item {
        display: flex;
        align-items: center;
        gap: var(--ts-space-8, 8px);
        padding: 5px 8px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        font-size: 12px;
        cursor: pointer;
      }

      .vt-ann-item.is-selected {
        border-color: var(--tool-accent, var(--accent, #2563EB));
        background: var(--accent-soft);
      }

      .vt-ann-swatch {
        width: 10px;
        height: 10px;
        border-radius: 999px;
        flex-shrink: 0;
        border: 1px solid rgba(15, 23, 42, 0.2);
      }

      .vt-ann-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        color: var(--text-2);
        font-size: 11.5px;
      }

      .vt-ann-meta strong {
        color: var(--text);
        font-weight: 600;
      }

      .vt-slider {
        --slider-progress: 50%;
        -webkit-appearance: none;
        appearance: none;
        width: 100%;
        height: 20px;
        margin: 0;
        background: transparent;
        cursor: pointer;
      }

      .vt-slider::-webkit-slider-runnable-track {
        height: 4px;
        border-radius: 999px;
        background: linear-gradient(
          to right,
          var(--tool-accent, var(--accent, #2563EB)) var(--slider-progress),
          var(--border-strong) var(--slider-progress)
        );
      }

      .vt-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 16px;
        height: 16px;
        margin-top: -6px;
        border-radius: 50%;
        border: 2px solid var(--surface);
        background: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-segmented {
        display: grid;
        gap: var(--ts-space-4, 4px);
        padding: var(--ts-space-4, 4px);
        border-radius: var(--ts-radius-control, 12px);
        background: var(--surface-2, rgba(15, 23, 42, 0.05));
      }

      :host-context([data-theme='dark']) .vt-segmented,
      [data-theme='dark'] .vt-segmented {
        background: rgba(255, 255, 255, 0.06);
      }

      .vt-segmented--2 {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .vt-segmented--3 {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }

      .vt-segmented--4 {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }

      .vt-segmented--5 {
        grid-template-columns: repeat(5, minmax(0, 1fr));
      }

      .vt-segmented-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-height: 32px;
        padding: 0 var(--ts-space-8, 8px);
        border-radius: 8px;
        border: 0;
        background: transparent;
        color: var(--text-3);
        font-family: inherit;
        font-size: var(--ts-type-caption-size, 12px);
        font-weight: 500;
        cursor: pointer;
        white-space: nowrap;
        transition: background-color 130ms ease, color 130ms ease, box-shadow 130ms ease;
      }

      .vt-segmented-btn:hover:not(:disabled) {
        color: var(--text);
      }

      .vt-segmented-btn.is-active {
        background: var(--surface);
        color: var(--tool-accent, var(--accent, #2563EB));
        font-weight: 600;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
      }

      :host-context([data-theme='dark']) .vt-segmented-btn.is-active,
      [data-theme='dark'] .vt-segmented-btn.is-active {
        background: var(--surface-card, #262A32);
        color: #60A5FA;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
      }

      .vt-segmented-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .vt-action-grid-3 {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: var(--ts-space-4, 4px);
      }

      .vt-full-btn {
        width: 100%;
        justify-content: center;
      }

      .vt-transform-btn.is-active {
        border-color: var(--tool-accent, var(--accent, #2563EB)) !important;
        background: var(--accent-soft) !important;
        color: var(--tool-accent, var(--accent, #2563EB)) !important;
      }

      .vt-effect-item {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-4, 4px);
      }

      .vt-effect-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
      }

      .vt-effect-title {
        font-size: var(--ts-type-label-size, 13px);
        font-weight: 500;
        color: var(--text);
        cursor: pointer;
      }

      .ts-toggle-switch {
        position: relative;
        box-sizing: border-box;
        width: 38px;
        min-width: 38px;
        height: 20px;
        min-height: 20px;
        border-radius: 999px;
        border: none;
        background: var(--surface-3, rgba(0, 0, 0, 0.16));
        cursor: pointer;
        padding: 2px;
        line-height: 0;
        flex-shrink: 0;
        transition: background 150ms ease;
      }

      :host-context([data-theme='dark']) .ts-toggle-switch,
      [data-theme='dark'] .ts-toggle-switch {
        background: rgba(255, 255, 255, 0.2);
      }

      .ts-toggle-switch.is-checked {
        background: var(--tool-accent, var(--accent, #2563EB));
      }

      .ts-toggle-switch:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }

      .ts-toggle-thumb {
        display: block;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #FFFFFF;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
        transition: transform 150ms cubic-bezier(0.16, 1, 0.3, 1);
      }

      .ts-toggle-switch.is-checked .ts-toggle-thumb {
        transform: translateX(18px);
      }

      .vt-merge-list {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-4, 4px);
      }

      .vt-merge-item {
        display: flex;
        align-items: center;
        gap: var(--ts-space-8, 8px);
        padding: var(--ts-space-4, 4px) var(--ts-space-8, 8px);
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        font-size: var(--ts-type-caption-size, 12px);
        cursor: grab;
      }

      .vt-merge-idx {
        font-weight: 700;
        color: var(--text-3);
      }

      .vt-merge-name {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--text);
      }

      .vt-merge-meta {
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
      }

      .vt-merge-btns {
        display: inline-flex;
        gap: 2px;
      }

      .vt-mini-icon-btn {
        display: grid;
        place-items: center;
        width: 22px;
        height: 22px;
        border-radius: 6px;
        border: 0;
        background: transparent;
        color: var(--text-2);
        cursor: pointer;
      }

      .vt-mini-icon-btn:hover:not(:disabled) {
        background: var(--surface);
        color: var(--text);
      }

      .vt-mini-icon-btn:disabled {
        opacity: 0.35;
        cursor: not-allowed;
      }

      .vt-merge-run-btn {
        width: 100%;
        justify-content: center;
      }

      .vt-audio-head-right {
        display: inline-flex;
        align-items: center;
        gap: 8px;
      }

      .vt-custom-audio-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 10px;
        border-radius: 10px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle, rgba(15, 23, 42, 0.03));
      }

      .vt-ca-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }

      .vt-ca-meta {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        flex: 1;
        font-size: 12px;
        color: var(--text);
      }

      .vt-ca-name {
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .vt-ca-dur {
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
      }

      .vt-ca-row {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }

      .vt-ca-offset-row {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: 8px;
      }

      .vt-ca-offset-field {
        flex: 1;
      }

      .vt-ca-offset-btns {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }
    `,
  ],
})
export class VideoEditorSettingsComponent implements OnDestroy {
  readonly config = input.required<VideoEditorConfig>();
  readonly disabled = input<boolean>(false);
  readonly hasAudio = input<boolean | null>(null);
  readonly canUndo = input<boolean>(false);
  readonly canRedo = input<boolean>(false);
  readonly mergeClips = input<readonly MergeClipEntry[]>([]);
  readonly customAudio = input<CustomAudioConfig | null>(null);
  readonly selectedDuration = input<number>(0);
  readonly currentTime = input<number>(0);
  readonly duration = input<number>(0);
  readonly annotations = input<readonly VideoAnnotation[]>([]);
  readonly selectedAnnotationId = input<string | null>(null);
  readonly annotationState = input.required<AnnotationToolState>();
  readonly annotateExpanded = input<boolean>(true);
  readonly pendingCrop = input<NormalizedCropRect | null>(null);
  readonly appliedCrop = input<ScopedCropConfig | null>(null);

  readonly configChange = output<Partial<VideoEditorConfig>>();
  readonly undoRequested = output<void>();
  readonly redoRequested = output<void>();
  readonly mergeFilesAdded = output<File[]>();
  readonly mergeRemove = output<string>();
  readonly mergeReorder = output<{ from: number; to: number }>();
  readonly mergeRun = output<void>();

  readonly customAudioPicked = output<File>();
  readonly customAudioChange = output<Partial<CustomAudioConfig>>();
  readonly customAudioRemove = output<void>();
  readonly customAudioOffsetToPlayhead = output<void>();

  readonly annotationStateChange = output<Partial<AnnotationToolState>>();
  readonly annotationSelect = output<string | null>();
  readonly annotationUpdate = output<{ id: string; patch: Partial<VideoAnnotation> }>();
  readonly annotationRemove = output<string>();
  readonly annotationsClearAll = output<void>();
  readonly annotateToggleRequested = output<void>();
  readonly cropApplyRequested = output<void>();
  readonly cropCancelRequested = output<void>();
  readonly cropResetRequested = output<void>();

  @ViewChild('infoWrap') infoWrap?: ElementRef<HTMLElement>;

  readonly copy = VIDEO_TRIMMER_CONTENT.editor;
  readonly infoDisclosure = createAnimatedDisclosure(170);

  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: Event): void {
    if (!this.infoDisclosure.open()) return;
    const target = event.target as Node | null;
    if (target && !this.infoWrap?.nativeElement.contains(target)) {
      this.infoDisclosure.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.infoDisclosure.open()) {
      this.infoDisclosure.close();
    }
  }

  ngOnDestroy(): void {
    this.infoDisclosure.destroy();
  }

  toggleInfoPopover(event: Event): void {
    event.stopPropagation();
    this.infoDisclosure.toggle();
  }

  readonly speedOptions = SPEED_MODE_OPTIONS;
  readonly resizeOptions = RESIZE_OPTIONS;
  readonly cropOptions = CROP_OPTIONS;
  readonly aspectModeOptions = ASPECT_MODE_OPTIONS;
  readonly loudnessOptions = LOUDNESS_OPTIONS;
  readonly videoFormatOptions = VIDEO_FORMAT_OPTIONS;
  readonly audioFormatOptions = AUDIO_FORMAT_OPTIONS;
  readonly annotationScopeOptions = ANNOTATION_SCOPE_OPTIONS;
  readonly annotationToolOptions = ANNOTATION_TOOL_OPTIONS;

  private draggedIdx: number | null = null;

  volumePct(): number {
    return (this.config().volumePercent / 200) * 100;
  }

  opacityPct(): number {
    return Math.round(this.annotationState().opacity * 100);
  }

  badgeCount(): number {
    return this.annotations().length + (this.appliedCrop() ? 1 : 0);
  }

  activeToolLabel(): string | null {
    const active = this.annotationState().tool;
    if (!active) return null;
    return ANNOTATION_TOOL_OPTIONS.find((t) => t.value === active)?.label ?? null;
  }

  toolTitle(type: VideoAnnotation['type']): string {
    if (type === 'freehand') return 'Freehand';
    return ANNOTATION_TOOL_OPTIONS.find((t) => t.value === type)?.label ?? type;
  }

  scopeShort(ann: VideoAnnotation): string {
    if (ann.scope === 'whole-clip') return 'Whole clip';
    if (ann.scope === 'single-frame') return `@ ${formatTime(ann.startTime)}`;
    return `${formatTime(ann.startTime)}–${formatTime(ann.endTime)}`;
  }

  toggleAnnotationTool(tool: AnnotationTool): void {
    const cur = this.annotationState().tool;
    const next: AnnotationTool =
      tool === 'select' ? 'select' : cur === tool ? 'select' : tool;
    this.annotationStateChange.emit({ tool: next });
  }

  onScopeChange(scope: AnnotationScope): void {
    this.annotationStateChange.emit({ scope });
    const selId = this.selectedAnnotationId();
    if (selId) {
      let patch: Partial<VideoAnnotation>;
      if (scope === 'single-frame') {
        patch = { scope, startTime: this.currentTime(), endTime: this.currentTime() + 0.08 };
      } else if (scope === 'time-range') {
        const s = Math.min(this.annotationState().rangeStart, this.annotationState().rangeEnd);
        const e = Math.max(s + 0.1, Math.max(this.annotationState().rangeStart, this.annotationState().rangeEnd));
        patch = { scope, startTime: s, endTime: e };
      } else {
        patch = { scope, startTime: 0, endTime: this.duration() };
      }
      this.annotationUpdate.emit({ id: selId, patch });
    }
  }

  onColorInput(event: Event): void {
    const color = (event.target as HTMLInputElement).value;
    this.annotationStateChange.emit({ color });
    const selId = this.selectedAnnotationId();
    if (selId) this.annotationUpdate.emit({ id: selId, patch: { color } });
  }

  onStrokeInput(event: Event): void {
    const strokeWidth = Number((event.target as HTMLInputElement).value);
    this.annotationStateChange.emit({ strokeWidth });
    const selId = this.selectedAnnotationId();
    if (selId) this.annotationUpdate.emit({ id: selId, patch: { strokeWidth } });
  }

  onOpacityInput(event: Event): void {
    const opacity = Number((event.target as HTMLInputElement).value);
    this.annotationStateChange.emit({ opacity });
    const selId = this.selectedAnnotationId();
    if (selId) this.annotationUpdate.emit({ id: selId, patch: { opacity } });
  }

  onRangeStartChange(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(val)) {
      const rangeStart = Math.max(0, val);
      this.annotationStateChange.emit({ rangeStart });
      const selId = this.selectedAnnotationId();
      if (selId && this.annotationState().scope === 'time-range') {
        this.annotationUpdate.emit({
          id: selId,
          patch: { startTime: rangeStart, endTime: Math.max(rangeStart + 0.1, this.annotationState().rangeEnd) },
        });
      }
    }
  }

  onRangeEndChange(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(val)) {
      const rangeEnd = Math.max(0, val);
      this.annotationStateChange.emit({ rangeEnd });
      const selId = this.selectedAnnotationId();
      if (selId && this.annotationState().scope === 'time-range') {
        const rangeStart = Math.min(this.annotationState().rangeStart, rangeEnd);
        this.annotationUpdate.emit({
          id: selId,
          patch: { startTime: rangeStart, endTime: Math.max(rangeStart + 0.1, rangeEnd) },
        });
      }
    }
  }

  onVolumeInput(event: Event): void {
    this.configChange.emit({ volumePercent: Number((event.target as HTMLInputElement).value) });
  }

  onCustomAudioPicked(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const picked = inputEl.files?.[0];
    if (picked) {
      this.customAudioPicked.emit(picked);
    }
    inputEl.value = '';
  }

  onCustomAudioVolumeInput(event: Event): void {
    this.customAudioChange.emit({ volumePercent: Number((event.target as HTMLInputElement).value) });
  }

  onCustomAudioOffsetChange(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(val)) {
      this.customAudioChange.emit({ startOffsetSec: Math.max(0, val) });
    }
  }

  cycleRotate(): void {
    const next = ((this.config().rotate + 90) % 360) as RotationAngle;
    this.configChange.emit({ rotate: next });
  }

  onMergeFilesPicked(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const files = inputEl.files ? Array.from(inputEl.files) : [];
    if (files.length > 0) {
      this.mergeFilesAdded.emit(files);
    }
    inputEl.value = '';
  }

  onDragStart(idx: number): void {
    this.draggedIdx = idx;
  }

  onDropItem(targetIdx: number): void {
    if (this.draggedIdx !== null && this.draggedIdx !== targetIdx) {
      this.mergeReorder.emit({ from: this.draggedIdx, to: targetIdx });
    }
    this.draggedIdx = null;
  }

  formatDur(seconds: number): string {
    return formatTime(seconds);
  }
}
