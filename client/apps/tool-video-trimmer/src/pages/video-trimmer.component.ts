import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  CLOUD_BRAND_ICONS,
  ChipGridComponent,
  CloudClipboardService,
  CloudDropboxService,
  CloudGoogleDriveService,
  DropZoneDirective,
  DropZoneRejectedFile,
  HlmButtonImports,
  HlmInputImports,
  PresetChipItem,
  RotatingHeadingComponent,
  ToastService,
  ToolEventService,
  TsCloudSourceItemComponent,
  TsIconComponent,
  TsNextStepSuggestionsComponent,
  TsTooltipDirective,
  createAnimatedDisclosure,
  type SuggestionResultContext,
  type UnifiedCloudAccount,
} from '@acklet/tool-shell';
import { ToolMappedIconComponent } from '@acklet/icons';
import { downloadBlob } from '@acklet/shared';
import {
  VARIANT_HERO_COPY,
  VIDEO_TRIMMER_CONTENT,
} from '../config/video-trimmer.content';
import { estimateGifOutput, fitGifSettingsToTarget } from '../lib/estimate';
import { isAnnotationVisibleAtTime } from '../lib/annotations';
import { formatChaptersTxt } from '../lib/cleanup';
import { clamp, formatBytes, formatTime, toSafeBaseName } from '../lib/format';
import {
  GIF_MAKER_CHIP_GROUPS,
  GIF_MAKER_PRESETS,
  VIDEO_EDITOR_CHIP_GROUPS,
  VIDEO_EDITOR_PRESETS,
} from '../lib/presets';
import {
  ACCEPTED_EXTENSIONS,
  ACCEPTED_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  detectVideoHasAudio,
  validateAudioFile,
  validateDuration,
  validateTrimRange,
  validateVideoFile,
} from '../lib/validation';
import {
  MergeDimensionMismatchError,
  VideoFfmpegService,
  type ProcessProgress,
  type VideoProcessResult,
} from '../services/video-ffmpeg.service';
import {
  VideoTrimmerStateService,
  resolveLoopCountValue,
  type GifConfig,
  type MergeClipEntry,
  type RecentFileEntry,
  type VideoEditorConfig,
} from '../services/video-trimmer-state.service';
import { GifSettingsComponent } from '../components/gif-settings.component';
import { ProgressBarComponent } from '../components/progress-bar.component';
import { ShortcutsModalComponent } from '../components/shortcuts-modal.component';
import { SizeEstimateComponent } from '../components/size-estimate.component';
import { TimelineTrimComponent } from '../components/timeline-trim.component';
import { VideoEditorSettingsComponent } from '../components/video-editor-settings.component';
import { VideoPlayerComponent } from '../components/video-player.component';

async function probeOutputDimensions(
  url: string,
  formatLabel: string,
  fallbackW: number,
  fallbackH: number
): Promise<{ width: number; height: number }> {
  if (formatLabel === 'MP3' || formatLabel === 'M4A') {
    return { width: 0, height: 0 };
  }
  if (formatLabel === 'GIF') {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve({ width: img.naturalWidth || fallbackW, height: img.naturalHeight || fallbackH });
      img.onerror = () => resolve({ width: fallbackW, height: fallbackH });
      img.src = url;
    });
  }
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () =>
      resolve({ width: video.videoWidth || fallbackW, height: video.videoHeight || fallbackH });
    video.onerror = () => resolve({ width: fallbackW, height: fallbackH });
    video.src = url;
  });
}

async function probeAudioDuration(file: File): Promise<number> {
  if (typeof document === 'undefined') return 0;
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
      audio.onerror = () => resolve(0);
      audio.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function probeClipMetadata(
  file: File
): Promise<{ width: number; height: number; duration: number }> {
  if (typeof document === 'undefined') return { width: 0, height: 0, duration: 0 };
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () =>
        resolve({
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
        });
      video.onerror = () => resolve({ width: 0, height: 0, duration: 0 });
      video.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

@Component({
  selector: 'app-video-trimmer',
  standalone: true,
  imports: [
    CommonModule,
    HlmButtonImports,
    HlmInputImports,
    TsIconComponent,
    TsTooltipDirective,
    TsNextStepSuggestionsComponent,
    ToolMappedIconComponent,
    RotatingHeadingComponent,
    ChipGridComponent,
    TsCloudSourceItemComponent,
    DropZoneDirective,
    VideoPlayerComponent,
    TimelineTrimComponent,
    VideoEditorSettingsComponent,
    GifSettingsComponent,
    SizeEstimateComponent,
    ProgressBarComponent,
    ShortcutsModalComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="vt-page-wrapper"
      [class.is-active-workspace]="state.screen() !== 'hero'"
      tsDropZone
      [enabled]="true"
      [acceptPaste]="true"
      [acceptedExtensions]="acceptedExtensionsList"
      [acceptedMimeTypes]="acceptedMimeList"
      [maxFileSizeBytes]="maxFileBytes"
      [maxFiles]="1"
      (filesAccepted)="onDropZoneAccepted($event)"
      (filesRejected)="onDropZoneRejected($event)"
    >
      <input
        #fileInput
        type="file"
        accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
        hidden
        [attr.aria-label]="heroCopy().fileInputAria"
        (change)="onFileInputChange($event)"
      />

      <!-- ================================================================= -->
      <!-- DEDICATED LANDING PAGE                                            -->
      <!-- ================================================================= -->
      @if (state.screen() === 'hero') {
        <section [attr.aria-label]="heroCopy().ariaLabel" class="hero-dropzone-area">
          <!-- 1. Auto-rotating Hero Headline -->
          <ts-rotating-heading
            [headingId]="state.toolVariant() + '-hero-heading'"
            [lines]="heroCopy().heroHeadlines"
            [interval]="4000"
            [paused]="state.screen() !== 'hero'"
            class="hero-rotating-heading"
          />

          <!-- Recent session files (in-memory chips above upload zone) -->
          @if (state.recentFiles().length > 0) {
            <div class="vt-recent-row" role="region" [attr.aria-label]="heroCopy().recentLabel">
              <span class="vt-recent-label">{{ heroCopy().recentLabel }}</span>
              @for (item of state.recentFiles(); track item.id) {
                <button
                  type="button"
                  class="vt-recent-chip"
                  (click)="openRecentFile(item)"
                >
                  <ts-icon name="film" [size]="12" />
                  <span class="vt-recent-name">{{ item.name }}</span>
                  <span class="vt-recent-size">{{ formatSize(item.size) }}</span>
                </button>
              }
            </div>
          }

          <!-- 2. Split "Select files" button + Cloud dropdown + Helper line -->
          <div class="hero-action-group">
            <div class="select-btn-anchor-wrapper">
              <div class="hero-select-control-group">
                <button
                  type="button"
                  class="hero-select-btn"
                  (click)="openFilePicker()"
                  [attr.aria-label]="heroCopy().selectFilesAria"
                >
                  <ts-icon name="plus" [size]="16" class="btn-icon" />
                  <span class="btn-label-text">{{ heroCopy().selectFiles }}</span>
                </button>
                <button
                  type="button"
                  class="hero-select-chevron-btn"
                  (click)="toggleSourceMenu($event)"
                  aria-haspopup="menu"
                  [attr.aria-expanded]="isSourceMenuOpen()"
                  [attr.aria-label]="heroCopy().moreUploadOptionsAria"
                  [tsTooltip]="heroCopy().moreSourcesTitle"
                >
                  <ts-icon
                    name="chevron-down"
                    [size]="14"
                    class="hero-select-chevron"
                    [class.is-rotated]="isSourceMenuOpen()"
                  />
                </button>
              </div>

              @if (sourceMenu.rendered()) {
                <div
                  class="source-vertical-menu"
                  [class.is-closing]="sourceMenu.closing()"
                  role="menu"
                  [attr.aria-label]="heroCopy().sourceMenuAria"
                  (click)="$event.stopPropagation()"
                >
                  <button
                    type="button"
                    role="menuitem"
                    class="menu-item-btn"
                    [style.--item-index]="0"
                    [tsTooltip]="heroCopy().sourceThisDeviceTitle"
                    (click)="onSelectSource('device')"
                  >
                    <span class="item-icon-circle">
                      <ts-icon name="hard-drive" [size]="16" />
                    </span>
                    <span class="item-label">{{ heroCopy().sourceThisDevice }}</span>
                  </button>

                  <ts-cloud-source-item
                    provider="google"
                    [label]="heroCopy().sourceGoogleDrive"
                    [logo]="brandIcons.googleDrive"
                    [isConfigured]="isGoogleDriveConfigured"
                    [tooltip]="isGoogleDriveConfigured ? heroCopy().importDriveTitle : heroCopy().comingSoon"
                    [unconfiguredBadge]="heroCopy().comingSoon"
                    [itemIndex]="1"
                    (pickDefault)="onSelectSource('drive')"
                    (pickAccount)="onCloudAccountPicked('drive', $event)"
                    (accountAdded)="onCloudAccountPicked('drive', $event)"
                  />

                  <ts-cloud-source-item
                    provider="dropbox"
                    [label]="heroCopy().sourceDropbox"
                    [logo]="brandIcons.dropbox"
                    [isConfigured]="isDropboxConfigured"
                    [tooltip]="isDropboxConfigured ? heroCopy().importDropboxTitle : heroCopy().comingSoon"
                    [unconfiguredBadge]="heroCopy().comingSoon"
                    [itemIndex]="2"
                    (pickDefault)="onSelectSource('dropbox')"
                    (pickAccount)="onCloudAccountPicked('dropbox', $event)"
                    (accountAdded)="onCloudAccountPicked('dropbox', $event)"
                  />

                  <button
                    type="button"
                    role="menuitem"
                    class="menu-item-btn"
                    [style.--item-index]="3"
                    [tsTooltip]="heroCopy().sourceClipboardTitle"
                    (pointerenter)="clipboardSourceHovered.set(true)"
                    (pointerleave)="clipboardSourceHovered.set(false)"
                    (focusin)="clipboardSourceHovered.set(true)"
                    (focusout)="clipboardSourceHovered.set(false)"
                    (click)="onSelectSource('clipboard')"
                  >
                    <span class="item-icon-circle">
                      <app-tool-mapped-icon
                        toolId="clipboard"
                        [size]="16"
                        [active]="clipboardSourceHovered()"
                      />
                    </span>
                    <span class="item-label">{{ heroCopy().sourceClipboard }}</span>
                  </button>
                </div>
              }
            </div>

            <p class="hero-subtitle">{{ heroCopy().helperLine }}</p>
          </div>

          <!-- 3. Cycling 3x2 Popular Options Pill Chip Grid -->
          <ts-chip-grid
            [label]="heroCopy().popularLabel"
            [ariaLabel]="heroCopy().popularAriaLabel"
            [groups]="popularChipGroups()"
            [cycleIntervalMs]="4000"
            [paused]="state.screen() !== 'hero'"
            (chipSelected)="onHeroChipSelected($event)"
          />
        </section>
      }

      <!-- ================================================================= -->
      <!-- EDITOR STATE                                                      -->
      <!-- ================================================================= -->
      @else if (state.screen() === 'editor' && state.file() && state.sourceUrl()) {
        <section
          [attr.aria-label]="isGifMaker() ? editorCopy.ariaLabelGif : editorCopy.ariaLabelVideo"
          class="vt-workspace-section"
        >
          <div class="vt-workspace-header">
            <h1 class="vt-stage-title">
              {{ isGifMaker() ? editorCopy.headingGif : editorCopy.headingVideo }}
            </h1>

            <div class="vt-header-actions">
              <button
                type="button"
                hlmBtn
                variant="outline"
                size="icon-sm"
                [attr.aria-label]="editorCopy.shortcutsBtnAria"
                [tsTooltip]="editorCopy.shortcutsBtnTitle"
                (click)="shortcutsOpen.set(true)"
              >
                <ts-icon name="help-circle" [size]="16" />
              </button>

              <button
                type="button"
                hlmBtn
                variant="outline"
                size="sm"
                [disabled]="processing()"
                (click)="openFilePicker()"
              >
                <ts-icon name="refresh-cw" [size]="14" />
                <span>{{ editorCopy.replaceVideo }}</span>
              </button>

              <button
                type="button"
                hlmBtn
                variant="outline"
                size="sm"
                [disabled]="processing()"
                (click)="startOver()"
              >
                <ts-icon name="rotate-ccw" [size]="14" />
                <span>{{ editorCopy.startOverBtn }}</span>
              </button>
            </div>
          </div>

          <div class="vt-editor-grid">
            <!-- Left Card: Editable Filename Bar, Live Preview, Timeline & Shortcuts -->
            <div class="vt-card vt-preview-card">
              <div class="vt-file-bar">
                @if (isEditingFilename()) {
                  <input
                    #filenameEditInput
                    hlmInput
                    type="text"
                    class="vt-rename-input"
                    maxlength="120"
                    [value]="state.displayFilename()"
                    [attr.aria-label]="editorCopy.renameFileAria"
                    (keydown.enter)="$any($event.target).blur()"
                    (keydown.escape)="cancelFilenameEdit($event)"
                    (blur)="commitFilenameEdit($any($event.target).value)"
                  />
                } @else {
                  <button
                    type="button"
                    class="vt-rename-trigger"
                    [disabled]="processing()"
                    [tsTooltip]="editorCopy.renameFileTitle"
                    tooltipPosition="bottom"
                    [attr.aria-label]="editorCopy.renameFileAria"
                    (click)="startFilenameEdit()"
                  >
                    <span class="vt-file-name">{{ state.displayFilename() }}</span>
                    <ts-icon name="pencil" [size]="12" class="vt-rename-icon" />
                  </button>
                }
                <span class="vt-file-meta">{{ fileMetaText() }}</span>
              </div>

              <app-vt-video-player
                #playerRef
                [src]="state.sourceUrl()!"
                [isPlaying]="isPlaying()"
                [isMuted]="isMuted() || (!isGifMaker() && (state.videoEditor().mute || state.customAudio()?.mode === 'replace'))"
                [currentTime]="currentTime()"
                [duration]="state.videoMeta().duration"
                [selectedDuration]="state.selectedDuration()"
                [playbackRate]="isGifMaker() ? state.gif().speed : state.videoEditor().speed"
                [volumePercent]="isGifMaker() ? 100 : state.videoEditor().volumePercent"
                [rotate]="isGifMaker() ? 0 : state.videoEditor().rotate"
                [flipH]="isGifMaker() ? false : state.videoEditor().flipH"
                [flipV]="isGifMaker() ? false : state.videoEditor().flipV"
                [cropAspect]="isGifMaker() ? state.gif().crop : state.videoEditor().crop"
                [aspectMode]="isGifMaker() ? 'crop' : state.videoEditor().aspectMode"
                [dragCrop]="isGifMaker() ? state.gif().cropRect : state.videoEditor().cropRect"
                [pendingCrop]="isGifMaker() ? null : state.pendingCropRect()"
                [appliedCrop]="isGifMaker() ? null : activeAppliedCropForPreview()"
                [enableDragCrop]="isGifMaker()"
                [customAudio]="isGifMaker() ? null : state.customAudio()"
                [trimStart]="state.trimStart()"
                [trimEnd]="state.trimEnd()"
                [captionPreview]="isGifMaker() ? state.gif().captionText : ''"
                [captionPosition]="state.gif().captionPosition"
                [captionSize]="state.gif().captionSize"
                [showGrabFrame]="true"
                [annotations]="isGifMaker() ? [] : state.annotations()"
                [selectedAnnotationId]="isGifMaker() ? null : state.selectedAnnotationId()"
                [activeAnnotationTool]="isGifMaker() ? null : state.annotationToolState().tool"
                [annotationColor]="state.annotationToolState().color"
                [annotationStrokeWidth]="state.annotationToolState().strokeWidth"
                [annotationOpacity]="state.annotationToolState().opacity"
                [annotationScope]="state.annotationToolState().scope"
                (togglePlay)="togglePlayPause()"
                (toggleMute)="isMuted.set(!isMuted())"
                (grabFrame)="grabCurrentFrame()"
                (dragCropChange)="onDragCropChange($event)"
                (pendingCropChange)="state.pendingCropRect.set($event)"
                (applyPendingCrop)="onApplyPendingCrop()"
                (resetCropRequested)="onResetCrop()"
                (annotationAdd)="onAnnotationAdd($event)"
                (annotationSelect)="onAnnotationSelect($event)"
                (annotationMove)="onAnnotationMove($event)"
                (loadedMetadata)="onLoadedMetadata()"
                (timeUpdate)="onTimeUpdate()"
                (playStateChange)="onPlayStateChange($event)"
                (mediaError)="onPreviewError()"
              />

              <app-vt-timeline-trim
                [duration]="state.videoMeta().duration"
                [start]="state.trimStart()"
                [end]="state.trimEnd()"
                [currentTime]="currentTime()"
                [thumbnails]="timelineFrames()"
                [zoom]="isGifMaker() ? 1 : state.timelineZoom()"
                [markers]="isGifMaker() ? [] : state.markers()"
                [showZoomAndMarkers]="!isGifMaker()"
                (startChange)="state.setTrimRange($event, state.trimEnd())"
                (endChange)="state.setTrimRange(state.trimStart(), $event)"
                (seek)="seekTo($event)"
                (zoomChange)="state.timelineZoom.set($event)"
                (markerAdd)="addChapterMarker()"
                (markerRename)="state.renameMarker($event.id, $event.label)"
                (markerDelete)="state.removeMarker($event)"
                (markerExport)="exportChaptersTxt()"
              />
            </div>

            <!-- Right Card: Dedicated Controls Per Tool (fixed panel width, internal scroll, pinned export) -->
            <div class="vt-card vt-controls-card">
              <div class="vt-controls-scroll">
                @if (!isGifMaker()) {
                  <app-vt-video-editor-settings
                    [config]="state.videoEditor()"
                    [disabled]="processing()"
                    [hasAudio]="state.hasAudioTrack()"
                    [canUndo]="state.canUndo()"
                    [canRedo]="state.canRedo()"
                    [mergeClips]="state.mergeClips()"
                    [customAudio]="state.customAudio()"
                    [selectedDuration]="state.selectedDuration()"
                    [currentTime]="currentTime()"
                    [duration]="state.videoMeta().duration"
                    [annotations]="state.annotations()"
                    [selectedAnnotationId]="state.selectedAnnotationId()"
                    [annotationState]="state.annotationToolState()"
                    [annotateExpanded]="state.annotateExpanded()"
                    [pendingCrop]="state.pendingCropRect()"
                    [appliedCrop]="state.appliedCrop()"
                    (configChange)="onVideoEditorConfigChange($event)"
                    (undoRequested)="performUndo()"
                    (redoRequested)="performRedo()"
                    (mergeFilesAdded)="onMergeFilesAdded($event)"
                    (mergeRemove)="state.removeMergeClip($event)"
                    (mergeReorder)="state.reorderMergeClips($event.from, $event.to)"
                    (mergeRun)="onMergeClips(false)"
                    (customAudioPicked)="onCustomAudioPicked($event)"
                    (customAudioChange)="state.updateCustomAudio($event)"
                    (customAudioRemove)="state.setCustomAudio(null)"
                    (customAudioOffsetToPlayhead)="onCustomAudioOffsetToPlayhead()"
                    (annotationStateChange)="onAnnotationToolStateChange($event)"
                    (annotationSelect)="onAnnotationSelect($event)"
                    (annotationUpdate)="onAnnotationUpdate($event)"
                    (annotationRemove)="state.removeAnnotation($event)"
                    (annotationsClearAll)="state.clearAnnotations()"
                    (annotateToggleRequested)="state.annotateExpanded.set(!state.annotateExpanded())"
                    (cropApplyRequested)="onApplyPendingCrop()"
                    (cropCancelRequested)="state.pendingCropRect.set(null)"
                    (cropResetRequested)="onResetCrop()"
                  />
                } @else {
                  <app-vt-gif-settings
                    [config]="state.gif()"
                    [sourceWidth]="state.videoMeta().width"
                    [sourceHeight]="state.videoMeta().height"
                    [disabled]="processing()"
                    [canUndo]="state.canUndo()"
                    [canRedo]="state.canRedo()"
                    (configChange)="onGifConfigChange($event)"
                    (undoRequested)="performUndo()"
                    (redoRequested)="performRedo()"
                  />

                  <app-vt-size-estimate
                    [estimate]="estimate()"
                    [targetMB]="state.parsedTargetMB()"
                    [exportFormat]="state.gif().exportFormat"
                    (fitToTarget)="onFitToTarget()"
                  />
                }
              </div>

              <div class="vt-controls-footer">

                @if (processing()) {
                  <app-vt-progress-bar
                    [stage]="progress().stage"
                    [ratio]="progress().ratio"
                    [showCancel]="true"
                    [cancelLabel]="editorCopy.cancelBtn"
                    (cancelRequested)="cancelProcessing()"
                  />
                }

                <div class="vt-process-actions">
                  <button
                    type="button"
                    hlmBtn
                    variant="default"
                    size="lg"
                    class="vt-process-btn"
                    [disabled]="processing() || state.videoMeta().duration <= 0"
                    (click)="onProcess()"
                  >
                    <ts-icon [name]="isGifMaker() ? 'sparkles' : 'scissors'" [size]="16" />
                    <span>{{ primaryActionLabel() }}</span>
                  </button>
                  @if (processing()) {
                    <button
                      type="button"
                      hlmBtn
                      variant="outline"
                      size="lg"
                      (click)="cancelProcessing()"
                    >
                      {{ editorCopy.cancelBtn }}
                    </button>
                  }
                </div>
              </div>
            </div>
          </div>
        </section>
      }

      <!-- ================================================================= -->
      <!-- RESULT STATE                                                      -->
      <!-- ================================================================= -->
      @else if (state.screen() === 'result' && state.output(); as out) {
        <section [attr.aria-label]="resultCopy.ariaLabel" class="vt-output-wrap">
          <div class="vt-workspace-header">
            <h1 class="vt-stage-title">
              {{
                out.formatLabel === 'GIF'
                  ? resultCopy.headingGif
                  : out.formatLabel === 'MP3' || out.formatLabel === 'M4A'
                    ? resultCopy.headingAudio
                    : resultCopy.headingVideo
              }}
            </h1>
          </div>

          <div class="vt-output-card">
            <div class="vt-file-bar">
              @if (isEditingResultFilename()) {
                <input
                  #resultFilenameEditInput
                  hlmInput
                  type="text"
                  class="vt-rename-input"
                  maxlength="120"
                  [value]="out.filename"
                  [attr.aria-label]="editorCopy.renameFileAria"
                  (keydown.enter)="$any($event.target).blur()"
                  (keydown.escape)="cancelResultFilenameEdit($event)"
                  (blur)="commitResultFilenameEdit($any($event.target).value)"
                />
              } @else {
                <button
                  type="button"
                  class="vt-rename-trigger"
                  [tsTooltip]="editorCopy.renameFileTitle"
                  tooltipPosition="bottom"
                  [attr.aria-label]="editorCopy.renameFileAria"
                  (click)="startResultFilenameEdit()"
                >
                  <span class="vt-file-name">{{ out.filename }}</span>
                  <ts-icon name="pencil" [size]="12" class="vt-rename-icon" />
                </button>
              }
              <span class="vt-file-meta">
                {{ dimsText(out.width, out.height) }} · {{ formatSize(out.sizeBytes) }} · {{ formatDur(out.duration) }}
              </span>
            </div>

            @if (out.formatLabel === 'MP4' || out.formatLabel === 'WebM') {
              <div class="vt-media-stage is-video-player">
                <app-vt-video-player
                  [src]="out.url"
                  [playbackOnly]="true"
                  [showGrabFrame]="false"
                  (mediaError)="onPreviewError()"
                />
              </div>
            } @else {
              <div
                class="vt-media-stage"
                [class.is-gif]="out.formatLabel === 'GIF'"
                [class.is-audio]="out.formatLabel === 'MP3' || out.formatLabel === 'M4A'"
              >
                @if (out.formatLabel === 'GIF') {
                  <img [src]="out.url" [attr.alt]="resultCopy.previewAlt" class="vt-media-el" />
                } @else {
                  <audio [src]="out.url" controls class="vt-audio-el"></audio>
                }
              </div>
            }

            <div class="vt-stats-grid">
              @if (out.beforeSizeBytes && out.afterSizeBytes) {
                <div class="vt-stat-box">
                  <span class="vt-stat-label">{{ resultCopy.beforeLabel }} / {{ resultCopy.afterLabel }}</span>
                  <span class="vt-stat-val">
                    {{ formatSize(out.beforeSizeBytes) }} → {{ formatSize(out.afterSizeBytes) }}
                    @if (out.savedPercent && out.savedPercent > 0) {
                      <em class="vt-saved-badge">-{{ out.savedPercent }}%</em>
                    }
                  </span>
                </div>
              } @else {
                <div class="vt-stat-box">
                  <span class="vt-stat-label">{{ resultCopy.sizeLabel }}</span>
                  <span class="vt-stat-val">{{ formatSize(out.sizeBytes) }}</span>
                </div>
              }
              <div class="vt-stat-box">
                <span class="vt-stat-label">{{ resultCopy.dimsLabel }}</span>
                <span class="vt-stat-val">{{ dimsText(out.width, out.height) }}</span>
              </div>
              <div class="vt-stat-box">
                <span class="vt-stat-label">{{ resultCopy.durationLabel }}</span>
                <span class="vt-stat-val">{{ formatDur(out.duration) }}</span>
              </div>
              <div class="vt-stat-box">
                <span class="vt-stat-label">{{ resultCopy.formatLabel }}</span>
                <span class="vt-stat-val">{{ out.formatLabel }}</span>
              </div>
            </div>

            <div class="vt-output-actions">
              <div class="vt-actions-left">
                @if (state.batchOutputs().length > 1) {
                  @for (bOut of state.batchOutputs(); track bOut.filename) {
                    <button type="button" class="vt-btn-primary" (click)="downloadArtifact(bOut)">
                      <ts-icon name="download" [size]="16" />
                      <span>Download {{ bOut.formatLabel }} ({{ formatSize(bOut.sizeBytes) }})</span>
                    </button>
                  }
                } @else {
                  <button type="button" class="vt-btn-primary" (click)="downloadOutput()">
                    <ts-icon name="download" [size]="16" />
                    <span>{{ resultCopy.downloadBtn }}</span>
                  </button>
                }

                <button
                  type="button"
                  class="vt-btn-secondary"
                  [tsTooltip]="resultCopy.copyTitle"
                  (click)="copyResultToClipboard()"
                >
                  <ts-icon [name]="copiedResult() ? 'check' : 'copy'" [size]="15" />
                  <span>{{ copiedResult() ? resultCopy.copiedBtn : resultCopy.copyBtn }}</span>
                </button>

                <button type="button" class="vt-btn-secondary" (click)="editAgain()">
                  <ts-icon name="sliders-horizontal" [size]="15" />
                  <span>{{ resultCopy.editAgainBtn }}</span>
                </button>
              </div>

              <button type="button" hlmBtn variant="outline" class="vt-btn-secondary vt-result-startover-btn" (click)="startOver()">
                <ts-icon name="rotate-ccw" [size]="15" />
                <span>{{ resultCopy.startOverBtn }}</span>
              </button>
            </div>

            <ts-next-step-suggestions
              [resultReady]="state.screen() === 'result' && !!state.output()"
              [context]="suggestionContext()"
              [completionKey]="out.filename + ':' + out.sizeBytes"
              [emitAdapterEvents]="false"
              [outputFile]="out.blob"
              [outputFilename]="out.filename"
            />
          </div>
        </section>
      }

      <app-vt-shortcuts-modal [open]="shortcutsOpen()" (close)="shortcutsOpen.set(false)" />
    </div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-height: 0;
        height: 100%;
        width: 100%;
      }

      .vt-page-wrapper {
        position: relative;
        flex: 1 1 auto;
        min-height: 100%;
        padding: var(--ts-space-16, 16px) var(--ts-space-24, 24px);
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
      }

      .vt-page-wrapper:not(.is-active-workspace) {
        justify-content: center;
        align-items: center;
      }

      .vt-page-wrapper.is-active-workspace {
        justify-content: flex-start;
        align-items: stretch;
        padding: var(--ts-space-16, 16px) var(--ts-space-24, 24px);
      }

      @media (min-width: 961px) {
        .vt-page-wrapper.is-active-workspace {
          height: 100%;
          max-height: 100%;
          overflow-y: auto;
          overflow-x: hidden;
          scrollbar-width: thin;
          scrollbar-color: var(--border-strong) transparent;
        }
      }

      @media (max-width: 960px) {
        .vt-page-wrapper.is-active-workspace {
          padding: var(--ts-space-12, 12px) var(--ts-space-12, 12px) var(--ts-space-24, 24px);
        }
      }

      /* ══ 1. HERO DROPZONE ══ */
      .hero-dropzone-area {
        max-width: 680px;
        width: 100%;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        box-sizing: border-box;
      }

      .hero-rotating-heading {
        margin-bottom: 20px;
        width: 100%;
      }

      .vt-recent-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 8px;
        margin-bottom: 16px;
      }

      .vt-recent-label {
        font-size: 12px;
        color: var(--text-3);
        font-weight: 600;
      }

      .vt-recent-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        max-width: 210px;
        padding: 5px 10px;
        border-radius: 999px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        color: var(--text);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }

      .vt-recent-chip:hover {
        border-color: var(--accent-border);
        background: var(--accent-soft);
      }

      .vt-recent-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .vt-recent-size {
        font-size: 11px;
        color: var(--text-3);
        flex-shrink: 0;
      }

      .hero-action-group {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        width: 100%;
        margin-bottom: 30px;
      }

      .select-btn-anchor-wrapper {
        position: relative;
        display: inline-flex;
        justify-content: center;
      }

      .hero-select-control-group {
        position: relative;
        display: inline-flex;
        align-items: stretch;
        height: var(--tool-cta-height, 48px);
        border-radius: var(--tool-radius-pill, 999px);
        background: var(--tool-accent, var(--accent, #2563EB));
        color: var(--tool-accent-contrast, #FFFFFF);
        box-shadow: 0 4px 14px rgba(37, 99, 235, 0.35);
        transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        overflow: hidden;
      }

      .hero-select-control-group:hover {
        background: color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 88%, #000000);
        transform: translateY(-1px);
        box-shadow: 0 6px 20px rgba(37, 99, 235, 0.45);
      }

      .hero-select-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        height: 100%;
        padding: 0 20px 0 24px;
        background: transparent;
        color: inherit;
        font-family: var(--tool-font-family, inherit);
        font-size: 15px;
        font-weight: 700;
        border: none;
        cursor: pointer;
        white-space: nowrap;
      }

      .hero-select-chevron-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 44px;
        min-width: 44px;
        height: 100%;
        border: none;
        border-left: 1px solid rgba(255, 255, 255, 0.22);
        background: transparent;
        color: inherit;
        cursor: pointer;
        transition: background-color 150ms ease;
      }

      .hero-select-chevron-btn:hover {
        background: rgba(255, 255, 255, 0.14);
      }

      .hero-select-chevron {
        transition: transform 200ms cubic-bezier(0.4, 0, 0.2, 1);
      }

      .hero-select-chevron.is-rotated {
        transform: rotate(180deg);
      }

      .source-vertical-menu {
        position: absolute;
        top: calc(100% + 8px);
        left: 50%;
        transform: translateX(-50%);
        min-width: 224px;
        background: var(--ts-surface-raised, #FFFFFF);
        border: 1px solid var(--border-subtle, #E2E8F0);
        border-radius: 12px;
        padding: 6px;
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.14);
        z-index: 60;
        display: flex;
        flex-direction: column;
        gap: 2px;
        transform-origin: top center;
        animation: vtMenuOpen 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
      }

      .source-vertical-menu.is-closing {
        pointer-events: none;
        animation: vtMenuClose 155ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
      }

      @keyframes vtMenuOpen {
        from {
          opacity: 0;
          translate: 0 -6px;
          scale: 0.95;
        }
        to {
          opacity: 1;
          translate: 0 0;
          scale: 1;
        }
      }

      @keyframes vtMenuClose {
        from {
          opacity: 1;
          translate: 0 0;
          scale: 1;
        }
        to {
          opacity: 0;
          translate: 0 -6px;
          scale: 0.95;
        }
      }

      :host-context([data-theme='dark']) .source-vertical-menu,
      [data-theme='dark'] .source-vertical-menu {
        background: #18181B;
        border-color: rgba(255, 255, 255, 0.12);
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.55);
      }

      .menu-item-btn {
        min-height: 40px;
        width: 100%;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 10px;
        border-radius: 8px;
        border: none;
        background: transparent;
        color: var(--text, #0F172A);
        cursor: pointer;
        text-align: left;
        transition: background 150ms ease;
      }

      :host-context([data-theme='dark']) .menu-item-btn,
      [data-theme='dark'] .menu-item-btn {
        color: #F8FAFC;
      }

      .menu-item-btn:hover {
        background: var(--surface-hover, #F1F5F9);
      }

      :host-context([data-theme='dark']) .menu-item-btn:hover,
      [data-theme='dark'] .menu-item-btn:hover {
        background: rgba(255, 255, 255, 0.08);
      }

      .item-icon-circle {
        width: 28px;
        height: 28px;
        border-radius: 9999px;
        background: var(--ts-surface-inset, #F8FAFC);
        color: var(--tool-accent, #2563EB);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      :host-context([data-theme='dark']) .item-icon-circle,
      [data-theme='dark'] .item-icon-circle {
        background: #0F172A;
        color: #60A5FA;
      }

      .item-label {
        font-size: 13px;
        font-weight: 500;
        flex: 1;
      }

      .hero-subtitle {
        font-size: 13.5px;
        color: var(--text-3, #64748B);
        margin: 0;
        letter-spacing: -0.01em;
      }

      :host-context([data-theme='dark']) .hero-subtitle,
      [data-theme='dark'] .hero-subtitle {
        color: #94A3B8;
      }

      /* ══ 2. EDITOR WORKSPACE (100dvh desktop lock) ══ */
      .vt-workspace-section {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-12, 12px);
        max-width: var(--tool-page-max-width, 1280px);
        margin: 0 auto;
        width: 100%;
        flex: 1 1 auto;
        min-height: 0;
      }

      .vt-workspace-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-12, 12px);
        flex-shrink: 0;
      }

      .vt-stage-title {
        margin: 0;
        font-size: var(--ts-type-section-title-size, 18px);
        line-height: var(--ts-type-section-title-lh, 26px);
        font-weight: var(--ts-type-section-title-weight, 650);
        letter-spacing: var(--ts-type-section-title-tracking, -0.01em);
        color: var(--text);
        white-space: nowrap;
      }

      .vt-header-actions {
        display: flex;
        align-items: center;
        gap: var(--ts-space-4, 4px);
        flex-shrink: 0;
      }

      .vt-editor-grid {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 380px;
        grid-template-rows: minmax(0, 1fr);
        gap: var(--ts-space-16, 16px);
        align-items: stretch;
        flex: 1 1 auto;
        min-height: 0;
      }

      @media (max-width: 960px) {
        .vt-editor-grid {
          grid-template-columns: minmax(0, 1fr);
          grid-template-rows: auto;
          align-items: start;
        }
      }

      .vt-card {
        display: flex;
        flex-direction: column;
        border-radius: var(--tool-radius-card, 16px);
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        min-height: 0;
      }

      .vt-preview-card {
        gap: var(--ts-space-12, 12px);
        padding: var(--ts-space-16, 16px);
        justify-content: flex-start;
      }

      .vt-controls-card {
        padding: 0;
        gap: 0;
        overflow: hidden;
      }

      .vt-controls-scroll {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        scrollbar-width: thin;
        scrollbar-color: var(--border-strong) transparent;
        scrollbar-gutter: stable;
        scroll-padding-top: 12px;
        padding: var(--ts-space-16, 16px);
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-16, 16px);
      }

      .vt-controls-scroll::-webkit-scrollbar {
        width: 6px;
      }

      .vt-controls-scroll::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: var(--border-strong);
      }

      .vt-controls-footer {
        flex-shrink: 0;
        padding: var(--ts-space-12, 12px) var(--ts-space-16, 16px) var(--ts-space-16, 16px);
        border-top: 1px solid var(--border-subtle);
        background: var(--surface);
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
      }

      @media (min-width: 961px) and (max-height: 760px) {
        .vt-workspace-section {
          flex: 0 0 auto;
        }

        .vt-editor-grid {
          flex: 0 0 auto;
          min-height: 560px;
          grid-template-rows: minmax(560px, auto);
        }

        .vt-controls-card {
          height: 560px;
        }
      }

      @media (max-width: 960px) {
        :host {
          height: auto;
          flex: 0 0 auto;
        }

        .vt-page-wrapper.is-active-workspace,
        .vt-workspace-section {
          height: auto;
          max-height: none;
          overflow: visible;
          flex: 0 0 auto;
        }

        .vt-editor-grid {
          flex: 0 0 auto;
          grid-template-columns: minmax(0, 1fr);
          align-items: start;
        }

        .vt-preview-card,
        .vt-controls-card {
          overflow: visible;
          height: auto;
          flex: 0 0 auto;
        }

        .vt-controls-scroll {
          overflow: visible;
          flex: 0 0 auto;
        }

        .vt-workspace-header {
          flex-wrap: wrap;
        }
      }

      .vt-mode-status {
        margin: 0;
        font-size: var(--ts-type-caption-size, 12px);
        line-height: var(--ts-type-caption-lh, 16px);
        color: var(--text-2);
      }

      .vt-file-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
        flex-shrink: 0;
      }

      .vt-rename-trigger {
        display: inline-flex;
        align-items: center;
        gap: var(--ts-space-4, 4px);
        max-width: 100%;
        min-width: 0;
        padding: var(--ts-space-4, 4px) var(--ts-space-8, 8px);
        border-radius: 8px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--text);
        cursor: pointer;
        transition: background-color 140ms ease, border-color 140ms ease;
      }

      .vt-rename-trigger:hover:not(:disabled),
      .vt-rename-trigger:focus-visible:not(:disabled) {
        background: var(--bg-surface-subtle);
        border-color: var(--border-subtle);
      }

      .vt-rename-trigger:disabled {
        cursor: default;
      }

      .vt-file-name {
        font-size: var(--ts-type-body-size, 14px);
        font-weight: 600;
        color: var(--text);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        max-width: 300px;
      }

      .vt-rename-icon {
        color: var(--text-3);
        flex-shrink: 0;
        transition: color 140ms ease;
      }

      .vt-rename-trigger:hover:not(:disabled) .vt-rename-icon,
      .vt-rename-trigger:focus-visible:not(:disabled) .vt-rename-icon {
        color: var(--tool-accent, var(--accent, #2563EB));
      }

      .vt-rename-input {
        flex: 1 1 200px;
        min-width: 160px;
        max-width: 320px;
        height: 30px;
        padding: 0 var(--ts-space-8, 8px);
        border-radius: 8px;
        border: 1px solid var(--tool-accent, var(--accent, #2563EB));
        background: var(--surface);
        color: var(--text);
        font-size: var(--ts-type-body-size, 14px);
        font-weight: 600;
      }

      .vt-file-meta {
        font-size: var(--ts-type-caption-size, 12px);
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .vt-process-actions {
        display: flex;
        align-items: center;
        gap: var(--ts-space-8, 8px);
      }

      .vt-process-btn {
        flex: 1;
        width: 100%;
      }

      /* ══ 3. RESULT WORKSPACE (centered when fitting, scrollable when tall) ══ */
      .vt-output-wrap {
        width: 100%;
        max-width: 820px;
        margin: auto;
        padding: var(--ts-space-8, 8px) 0 var(--ts-space-24, 24px);
        display: flex;
        flex-direction: column;
        justify-content: flex-start;
        gap: 14px;
        flex: 0 0 auto;
        min-height: 0;
      }

      .vt-output-card {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 16px;
        border-radius: 16px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
      }

      .vt-media-stage {
        width: 100%;
        min-height: 160px;
        max-height: clamp(200px, 44dvh, 420px);
        border-radius: 12px;
        overflow: hidden;
        border: 1px solid var(--border-subtle);
        display: grid;
        place-items: center;
      }

      .vt-media-stage.is-video-player {
        max-height: none;
        min-height: 0;
        overflow: visible;
        border: none;
        background: transparent;
        display: block;
      }

      .vt-media-stage.is-audio {
        padding: 28px;
        min-height: 100px;
        background: var(--bg-surface-subtle);
      }

      .vt-media-stage.is-gif {
        background-color: var(--bg-surface-subtle);
        background-image:
          linear-gradient(45deg, var(--border-subtle) 25%, transparent 25%),
          linear-gradient(-45deg, var(--border-subtle) 25%, transparent 25%),
          linear-gradient(45deg, transparent 75%, var(--border-subtle) 75%),
          linear-gradient(-45deg, transparent 75%, var(--border-subtle) 75%);
        background-size: 20px 20px;
        background-position: 0 0, 0 10px, 10px -10px, -10px 0;
      }

      .vt-media-el {
        max-width: 100%;
        max-height: clamp(190px, 42dvh, 400px);
        width: auto;
        height: auto;
        object-fit: contain;
        display: block;
      }

      .vt-audio-el {
        width: min(100%, 480px);
      }

      .vt-stats-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
      }

      @media (max-width: 640px) {
        .vt-stats-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }

      .vt-stat-box {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
      }

      .vt-stat-label {
        font-size: 12px;
        color: var(--text-3);
      }

      .vt-stat-val {
        font-size: 14px;
        font-weight: 700;
        color: var(--text);
        font-variant-numeric: tabular-nums;
      }

      .vt-saved-badge {
        font-style: normal;
        font-size: 12px;
        color: var(--success);
        margin-left: 4px;
      }

      .vt-output-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .vt-actions-left {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
      }

      .vt-btn-primary {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        min-height: 44px;
        padding: 0 22px;
        border-radius: 12px;
        border: 0;
        background: var(--accent);
        color: var(--accent-ink);
        font-size: 15px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-btn-primary:hover {
        background: var(--accent-hover);
      }

      .vt-btn-secondary {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 7px;
        min-height: 44px;
        padding: 0 18px;
        border-radius: 12px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text);
        font-size: 14px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-btn-secondary:hover {
        background: var(--bg-surface-subtle);
      }

      @media (max-width: 640px) {
        .hero-dropzone-area {
          padding: 12px 0;
        }
      }
    `,
  ],
})
export class VideoTrimmerComponent implements OnDestroy {
  readonly state = inject(VideoTrimmerStateService);
  readonly ffmpeg = inject(VideoFfmpegService);
  private readonly toolEvents = inject(ToolEventService);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly cloudClipboard = inject(CloudClipboardService, { optional: true });
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });

  readonly isGifMaker = computed(() => this.state.toolVariant() === 'gif-maker');
  readonly toolId = computed(() => (this.isGifMaker() ? 'gif-maker' : 'video-trimmer'));

  readonly suggestionContext = computed<SuggestionResultContext | null>(() => {
    const out = this.state.output();
    if (this.state.screen() !== 'result' || !out) return null;
    const fmt = out.formatLabel.toLowerCase();
    const producedType: SuggestionResultContext['producedType'] =
      fmt === 'gif'
        ? 'gif'
        : fmt === 'mp3' || fmt === 'm4a'
          ? 'audio'
          : 'video';
    return {
      sourceToolId: this.toolId(),
      producedType,
      outputSizeBytes: out.sizeBytes,
      outputFormat: fmt,
      completedIntent: fmt === 'gif' ? 'convert' : fmt === 'mp3' || fmt === 'm4a' ? 'extract' : 'edit',
    };
  });
  readonly heroCopy = computed(() => VARIANT_HERO_COPY[this.state.toolVariant()]);
  readonly editorCopy = VIDEO_TRIMMER_CONTENT.editor;
  readonly resultCopy = VIDEO_TRIMMER_CONTENT.result;
  readonly brandIcons = CLOUD_BRAND_ICONS;

  readonly acceptedExtensionsList = Array.from(ACCEPTED_EXTENSIONS);
  readonly acceptedMimeList = Array.from(ACCEPTED_MIME_TYPES);
  readonly maxFileBytes = MAX_FILE_SIZE_BYTES;

  readonly popularChipGroups = computed<PresetChipItem[][]>(() => {
    const groups = this.isGifMaker() ? GIF_MAKER_CHIP_GROUPS : VIDEO_EDITOR_CHIP_GROUPS;
    return groups.map((group) =>
      group.map((entry) => ({
        id: entry.id,
        label: entry.label,
        title: entry.title,
        ariaLabel: entry.label,
        presetValue: entry.presetId,
        payload: entry.presetId,
      }))
    );
  });

  readonly primaryActionLabel = computed(() => {
    if (this.processing()) return this.editorCopy.processingBtn;
    if (this.isGifMaker()) {
      return this.state.gif().exportFormat === 'mp4'
        ? this.editorCopy.exportGifAsMp4Btn
        : this.editorCopy.exportGifBtn;
    }
    const ed = this.state.videoEditor();
    if (ed.batchExport) return this.editorCopy.exportBatchBtn;
    const fmt = ed.format;
    return fmt === 'mp3' || fmt === 'm4a'
      ? this.editorCopy.exportAudioBtn
      : this.editorCopy.exportVideoBtn;
  });

  readonly sourceMenu = createAnimatedDisclosure(170);
  readonly isSourceMenuOpen = this.sourceMenu.open;
  readonly clipboardSourceHovered = signal(false);
  readonly timelineFrames = signal<string[]>([]);
  readonly shortcutsOpen = signal(false);
  readonly isEditingFilename = signal(false);
  readonly isEditingResultFilename = signal(false);

  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;
  @ViewChild('playerRef') playerRef?: VideoPlayerComponent;
  @ViewChild('filenameEditInput') filenameEditInput?: ElementRef<HTMLInputElement>;
  @ViewChild('resultFilenameEditInput') resultFilenameEditInput?: ElementRef<HTMLInputElement>;

  readonly isPlaying = signal(false);
  readonly isMuted = signal(false);
  readonly currentTime = signal(0);
  readonly processing = signal(false);
  readonly progress = signal<ProcessProgress>({ stage: '', ratio: null });
  readonly copiedResult = signal(false);

  private abortController: AbortController | null = null;
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;
  private thumbRunId = 0;
  private loadedFileEventEmittedFor: File | null = null;
  private pendingMergeMismatch = false;
  private renameCanceled = false;
  private resultRenameCanceled = false;

  readonly activeAppliedCropForPreview = computed(() => {
    const ac = this.state.appliedCrop();
    if (!ac) return null;
    return isAnnotationVisibleAtTime(ac, this.currentTime()) ? ac.rect : null;
  });

  readonly editorStatusLine = computed(() => {
    const c = this.state.videoEditor();
    const ca = this.state.customAudio();
    if (c.batchExport) return this.editorCopy.batchExportStatus;
    if (c.speedPreset === 'ramp') return this.editorCopy.speedRampStatus;
    if (ca) {
      return `Attached audio (${ca.mode === 'mix' ? 'mixed' : 'replaces original'}) will export with clip.`;
    }
    if (c.aspectMode === 'pad' && c.crop !== 'original') return this.editorCopy.padStatusNote;
    if (c.loudness === 'youtube') return this.editorCopy.loudnessYoutubeStatus;
    if (c.loudness === 'podcast') return this.editorCopy.loudnessPodcastStatus;

    return '';
  });

  readonly estimate = computed(() =>
    estimateGifOutput({
      durationSeconds: this.state.selectedDuration(),
      fps: this.state.gif().fps,
      width: this.state.gif().width,
      sourceWidth: this.state.videoMeta().width,
      sourceHeight: this.state.videoMeta().height,
      targetMB: this.state.parsedTargetMB(),
      speed: this.state.gif().speed,
      direction: this.state.gif().direction,
      crop: this.state.gif().crop,
      quality: this.state.gif().quality,
      frameDrop: this.state.gif().frameDrop,
      cropRect: this.state.gif().cropRect,
    })
  );

  get isGoogleDriveConfigured(): boolean {
    return Boolean(this.cloudGoogleDrive?.isPickerConfigured());
  }

  get isDropboxConfigured(): boolean {
    return Boolean(this.cloudDropbox?.isConfigured());
  }

  ngOnDestroy(): void {
    this.thumbRunId += 1;
    this.sourceMenu.destroy();
    if (this.copiedTimer) {
      clearTimeout(this.copiedTimer);
      this.copiedTimer = null;
    }
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
      this.ffmpeg.reset();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isSourceMenuOpen()) return;
    const target = event.target as HTMLElement | null;
    if (!target?.closest('.select-btn-anchor-wrapper')) {
      this.sourceMenu.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.shortcutsOpen()) {
      this.shortcutsOpen.set(false);
    }
    if (this.isSourceMenuOpen()) {
      this.sourceMenu.close();
    }
    if (this.state.pendingCropRect()) {
      this.state.pendingCropRect.set(null);
    }
    if (this.state.selectedAnnotationId()) {
      this.state.selectedAnnotationId.set(null);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName.toLowerCase();
    const isEditable =
      tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
    if (isEditable) return;

    // "?" toggles keyboard shortcuts overlay
    if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      this.shortcutsOpen.update((v) => !v);
      return;
    }

    // Undo / Redo for settings in Editor (never inside text inputs)
    if (
      this.state.screen() === 'editor' &&
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      event.key.toLowerCase() === 'z'
    ) {
      event.preventDefault();
      if (event.shiftKey) {
        this.performRedo();
      } else {
        this.performUndo();
      }
      return;
    }

    if (
      this.state.screen() === 'result' &&
      this.state.output() &&
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      event.key.toLowerCase() === 'c'
    ) {
      const selectedText = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
      if (selectedText) return;
      event.preventDefault();
      void this.copyResultToClipboard();
      return;
    }

    const dur = this.state.videoMeta().duration;
    if (this.state.screen() !== 'editor' || !this.state.file() || dur <= 0) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (target?.dataset['handle'] && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      return;
    }

    const key = event.key.toLowerCase();
    if ((event.key === 'Delete' || event.key === 'Backspace') && !this.isGifMaker()) {
      const selId = this.state.selectedAnnotationId();
      if (selId) {
        event.preventDefault();
        this.state.removeAnnotation(selId);
      }
      return;
    }
    if (key === ' ') {
      if (tag === 'button') return;
      event.preventDefault();
      this.togglePlayPause();
    } else if (key === 'i') {
      event.preventDefault();
      this.setInToPlayhead();
    } else if (key === 'o') {
      event.preventDefault();
      this.setOutToPlayhead();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.videoEl?.pause();
      const stepFps = this.isGifMaker() ? this.state.gif().fps : 30;
      const delta = (event.shiftKey ? 1 : 1 / stepFps) * (event.key === 'ArrowRight' ? 1 : -1);
      this.seekTo((this.videoEl?.currentTime ?? this.currentTime()) + delta);
    }
  }

  private get videoEl(): HTMLVideoElement | undefined {
    return this.playerRef?.videoEl?.nativeElement;
  }

  openFilePicker(): void {
    this.sourceMenu.close();
    const el = this.fileInput?.nativeElement;
    if (el) {
      el.value = '';
      el.click();
    }
  }

  openRecentFile(entry: RecentFileEntry): void {
    this.handleFileSelect(entry.file);
  }

  toggleSourceMenu(event: Event): void {
    event.stopPropagation();
    this.sourceMenu.toggle();
  }

  async onSelectSource(source: 'device' | 'drive' | 'dropbox' | 'clipboard'): Promise<void> {
    this.sourceMenu.close();
    const copy = this.heroCopy();
    if (source === 'device') {
      this.openFilePicker();
      return;
    }
    if (source === 'clipboard') {
      if (this.cloudClipboard) {
        const files = await this.cloudClipboard.openImportPicker({
          title: copy.importClipboardTitle,
          acceptExtensions: this.acceptedExtensionsList,
          multiple: false,
        });
        if (files.length > 0) {
          this.handleFileSelect(files[0]);
        }
        return;
      }
      await this.pasteFromClipboardButton();
      return;
    }
    if (source === 'dropbox' && this.isDropboxConfigured && this.cloudDropbox) {
      const files = await this.cloudDropbox.openImportPicker({
        title: copy.importDropboxTitle,
        acceptExtensions: this.acceptedExtensionsList,
        multiple: false,
      });
      if (files.length > 0) {
        this.handleFileSelect(files[0]);
      }
      return;
    }
    if (source === 'drive' && this.isGoogleDriveConfigured && this.cloudGoogleDrive) {
      const files = await this.cloudGoogleDrive.openImportPicker({
        title: copy.importDriveTitle,
        acceptExtensions: this.acceptedExtensionsList,
        multiple: false,
      });
      if (files.length > 0) {
        this.handleFileSelect(files[0]);
      }
    }
  }

  async onCloudAccountPicked(source: 'drive' | 'dropbox', account: UnifiedCloudAccount | null): Promise<void> {
    this.sourceMenu.close();
    if (!account) {
      await this.onSelectSource(source);
      return;
    }
    const copy = this.heroCopy();
    if (source === 'drive' && this.isGoogleDriveConfigured && this.cloudGoogleDrive) {
      const files = await this.cloudGoogleDrive.openImportPicker({
        title: copy.importDriveTitle,
        acceptExtensions: this.acceptedExtensionsList,
        multiple: false,
        accountId: account.id,
      });
      if (files.length > 0) {
        this.handleFileSelect(files[0]);
      }
    } else if (source === 'dropbox' && this.isDropboxConfigured && this.cloudDropbox) {
      const files = await this.cloudDropbox.openImportPicker({
        title: copy.importDropboxTitle,
        acceptExtensions: this.acceptedExtensionsList,
        multiple: false,
        accountId: account.id,
      });
      if (files.length > 0) {
        this.handleFileSelect(files[0]);
      }
    }
  }

  private async pasteFromClipboardButton(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
      this.openFilePicker();
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        for (const type of item.types) {
          const mediaType = type.startsWith('web ') ? type.slice(4) : type;
          if (mediaType.startsWith('video/')) {
            const blob = await item.getType(type);
            const ext = mediaType.split('/')[1] || 'mp4';
            const file = new File([blob], `clipboard-${Date.now()}.${ext}`, { type: mediaType });
            this.handleFileSelect(file);
            return;
          }
        }
      }
      this.openFilePicker();
    } catch {
      this.openFilePicker();
    }
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      this.handleFileSelect(file);
    }
    input.value = '';
  }

  onDropZoneAccepted(files: File[]): void {
    if (this.processing() || files.length === 0) return;
    this.handleFileSelect(files[0]);
  }

  onDropZoneRejected(rejected: DropZoneRejectedFile[]): void {
    if (!rejected.length) return;
    const first = rejected[0];
    const check = validateVideoFile(first.file);
    this.notifyError(
      check.title ?? 'Unsupported video',
      check.message ?? first.message,
      { file: first.file.name, reason: first.reason, detail: first.message }
    );
  }

  onHeroChipSelected(chip: PresetChipItem): void {
    const targetPresetId =
      typeof chip.presetValue === 'string' ? chip.presetValue : chip.id;
    if (this.isGifMaker()) {
      const preset = GIF_MAKER_PRESETS.find((p) => p.id === targetPresetId);
      if (preset) this.state.applyGifPreset(preset);
    } else {
      const preset = VIDEO_EDITOR_PRESETS.find((p) => p.id === targetPresetId);
      if (preset) this.state.applyVideoEditorPreset(preset);
    }
    this.openFilePicker();
  }

  handleFileSelect(file: File): void {
    const check = validateVideoFile(file);
    if (!check.valid) {
      this.notifyError(
        check.title ?? 'Invalid file',
        check.message ?? 'Please choose a supported MP4, MOV, or WebM video.',
        { file: file.name, type: file.type, size: file.size }
      );
      return;
    }
    this.thumbRunId += 1;
    this.timelineFrames.set([]);
    this.loadedFileEventEmittedFor = null;
    this.pendingMergeMismatch = false;
    const url = URL.createObjectURL(file);
    this.currentTime.set(0);
    this.isPlaying.set(false);
    this.state.setFile(file, url);
  }

  fileMetaText(): string {
    const file = this.state.file();
    if (!file) return '';
    const meta = this.state.videoMeta();
    const dims = meta.width > 0 && meta.height > 0 ? `${meta.width}×${meta.height} · ` : '';
    const dur = meta.duration > 0 ? ` · ${formatTime(meta.duration)}` : '';
    return `${dims}${formatBytes(file.size)}${dur}`;
  }

  startFilenameEdit(): void {
    if (this.processing()) return;
    this.renameCanceled = false;
    this.isEditingFilename.set(true);
    setTimeout(() => {
      const el = this.filenameEditInput?.nativeElement;
      if (el) {
        el.focus();
        el.select();
      }
    }, 0);
  }

  cancelFilenameEdit(event: Event): void {
    event.stopPropagation();
    this.renameCanceled = true;
    const el = this.filenameEditInput?.nativeElement;
    if (el) {
      el.value = this.state.displayFilename();
    }
    this.isEditingFilename.set(false);
  }

  commitFilenameEdit(rawName: string): void {
    const canceled = this.renameCanceled;
    this.renameCanceled = false;
    this.isEditingFilename.set(false);
    if (canceled) return;
    this.state.renameFile(rawName);
  }

  startResultFilenameEdit(): void {
    const out = this.state.output();
    if (!out) return;
    this.resultRenameCanceled = false;
    this.isEditingResultFilename.set(true);
    setTimeout(() => {
      const el = this.resultFilenameEditInput?.nativeElement;
      if (el) {
        el.focus();
        el.select();
      }
    }, 0);
  }

  cancelResultFilenameEdit(event: Event): void {
    event.stopPropagation();
    this.resultRenameCanceled = true;
    const out = this.state.output();
    const el = this.resultFilenameEditInput?.nativeElement;
    if (el && out) {
      el.value = out.filename;
    }
    this.isEditingResultFilename.set(false);
  }

  commitResultFilenameEdit(rawName: string): void {
    const canceled = this.resultRenameCanceled;
    this.resultRenameCanceled = false;
    this.isEditingResultFilename.set(false);
    if (canceled) return;
    this.state.renameOutput(rawName);
  }

  retryLoadEngine(): void {
    void this.ffmpeg.ensureLoaded().catch((err) => {
      this.notifyError(
        this.editorCopy.engineLoadErrorTitle,
        'Could not start the video engine right now. Please try again.',
        err,
        { label: this.editorCopy.retryLoadBtn, onAction: () => this.retryLoadEngine() }
      );
    });
  }

  private notifyError(
    title: string,
    userMessage: string,
    debugCause?: unknown,
    action?: { label: string; onAction: () => void }
  ): void {
    if (debugCause !== undefined) {
      console.error('[VideoEditor]', title, debugCause);
    } else {
      console.error('[VideoEditor]', title, userMessage);
    }
    this.state.setError(null);
    this.toast?.error(userMessage, title, {
      durationMs: 5000,
      ...(action ? { action } : {}),
    });
  }

  onLoadedMetadata(): void {
    const v = this.videoEl;
    const src = this.state.sourceUrl();
    const file = this.state.file();
    if (!v || !file) return;
    const check = validateDuration(v.duration);
    if (!check.valid) {
      this.notifyError(
        check.title ?? 'Unsupported video',
        check.message ?? 'This video cannot be loaded.',
        { duration: v.duration, file: file.name }
      );
      return;
    }
    const w = v.videoWidth || 0;
    const h = v.videoHeight || 0;
    this.state.setVideoMeta({
      duration: v.duration,
      width: w,
      height: h,
    });
    if (src && v.duration > 0) {
      void this.extractTimelineThumbnails(src, v.duration, w, h);
    }
    void this.detectAndEmitFileLoaded(file, v, v.duration);
  }

  private async detectAndEmitFileLoaded(
    file: File,
    videoEl: HTMLVideoElement,
    duration: number
  ): Promise<void> {
    const hasAudio = await detectVideoHasAudio(file, videoEl);
    if (this.state.file() !== file) return;
    this.state.setHasAudioTrack(hasAudio);

    if (this.loadedFileEventEmittedFor !== file) {
      this.loadedFileEventEmittedFor = file;
      this.toolEvents.emitFileLoaded(this.toolId(), {
        type: file.type || 'video/mp4',
        size: file.size,
        duration,
        'has-audio': hasAudio,
      });
    }
  }

  private async extractTimelineThumbnails(
    src: string,
    duration: number,
    videoWidth: number,
    videoHeight: number,
    frameCount = 10
  ): Promise<void> {
    if (typeof document === 'undefined' || duration <= 0) return;
    const runId = ++this.thumbRunId;
    const probe = document.createElement('video');
    probe.preload = 'auto';
    probe.muted = true;
    probe.playsInline = true;
    probe.src = src;

    const cleanup = () => {
      probe.removeAttribute('src');
      probe.load();
    };

    try {
      await new Promise<void>((resolve, reject) => {
        if (probe.readyState >= 1) {
          resolve();
          return;
        }
        probe.onloadeddata = () => resolve();
        probe.onerror = () => reject(new Error('Failed to load video for thumbnails'));
      });

      if (runId !== this.thumbRunId) return;

      const thumbHeight = 52;
      const ratio = videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : 16 / 9;
      const thumbWidth = Math.max(40, Math.round(thumbHeight * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = thumbWidth;
      canvas.height = thumbHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const frames: string[] = [];
      for (let i = 0; i < frameCount; i += 1) {
        if (runId !== this.thumbRunId) return;
        const targetTime = Math.min(
          Math.max(0, duration - 0.05),
          ((i + 0.5) / frameCount) * duration
        );
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          const timer = setTimeout(finish, 600);
          probe.onseeked = () => {
            clearTimeout(timer);
            finish();
          };
          probe.currentTime = targetTime;
        });

        if (runId !== this.thumbRunId) return;
        ctx.drawImage(probe, 0, 0, thumbWidth, thumbHeight);
        frames.push(canvas.toDataURL('image/jpeg', 0.6));
      }

      if (runId === this.thumbRunId && frames.length > 0) {
        this.timelineFrames.set(frames);
      }
    } catch {
      // Non-critical visual enhancement; keep empty track on decode failure.
    } finally {
      cleanup();
    }
  }

  onTimeUpdate(): void {
    const v = this.videoEl;
    if (!v) return;
    const end = this.state.trimEnd();
    if (!v.paused && end > 0 && v.currentTime >= end) {
      v.pause();
      v.currentTime = end;
    }
    this.currentTime.set(v.currentTime);
  }

  onPreviewError(): void {
    if (!this.state.sourceUrl()) return;
    this.notifyError(
      this.editorCopy.previewErrorTitle,
      this.editorCopy.previewErrorMessage,
      { file: this.state.file()?.name, mediaError: this.videoEl?.error }
    );
  }

  togglePlayPause(): void {
    const v = this.videoEl;
    const dur = this.state.videoMeta().duration;
    if (!v || dur <= 0) return;
    if (v.paused) {
      const start = this.state.trimStart();
      const end = this.state.trimEnd();
      if (v.currentTime < start || v.currentTime >= end - 0.04) {
        v.currentTime = start;
        this.currentTime.set(start);
      }
      v.playbackRate = this.isGifMaker() ? this.state.gif().speed : this.state.videoEditor().speed;
      void v.play().catch(() => {});
    } else {
      v.pause();
    }
  }

  seekTo(time: number): void {
    const v = this.videoEl;
    const dur = this.state.videoMeta().duration;
    if (!v || dur <= 0) return;
    const clamped = clamp(time, 0, dur);
    v.currentTime = clamped;
    this.currentTime.set(clamped);
  }

  setInToPlayhead(): void {
    const t = this.videoEl?.currentTime ?? this.currentTime();
    this.state.setTrimRange(t, this.state.trimEnd());
  }

  setOutToPlayhead(): void {
    const t = this.videoEl?.currentTime ?? this.currentTime();
    this.state.setTrimRange(this.state.trimStart(), t);
  }

  onDragCropChange(rect: import('../lib/presets').NormalizedCropRect | null): void {
    if (this.isGifMaker()) {
      this.state.updateGif({ cropRect: rect });
    } else if (!rect) {
      this.state.resetScopedCrop();
    }
  }

  onApplyPendingCrop(): void {
    const rect = this.state.pendingCropRect();
    if (!rect) return;
    const toolSt = this.state.annotationToolState();
    const dur = this.state.videoMeta().duration;
    let startTime = this.currentTime();
    let endTime = startTime + 0.08;
    if (toolSt.scope === 'time-range') {
      startTime = Math.min(toolSt.rangeStart, toolSt.rangeEnd);
      endTime = Math.max(startTime + 0.1, Math.max(toolSt.rangeStart, toolSt.rangeEnd));
    } else if (toolSt.scope === 'whole-clip') {
      startTime = 0;
      endTime = dur;
    }
    this.state.applyScopedCrop({
      rect,
      scope: toolSt.scope,
      startTime,
      endTime,
    });
  }

  onResetCrop(): void {
    if (this.isGifMaker()) {
      this.state.updateGif({ cropRect: null });
    } else {
      this.state.resetScopedCrop();
    }
  }

  onAnnotationToolStateChange(patch: Partial<import('../services/video-trimmer-state.service').AnnotationToolState>): void {
    if (patch.tool !== undefined && patch.tool !== 'crop') {
      this.state.pendingCropRect.set(null);
    }
    this.state.updateAnnotationToolState(patch);
  }

  async onCustomAudioPicked(file: File): Promise<void> {
    const check = validateAudioFile(file);
    if (!check.valid) {
      this.toast?.error(check.message ?? 'Invalid audio file.');
      return;
    }
    const dur = await probeAudioDuration(file);
    const url = URL.createObjectURL(file);
    this.state.setCustomAudio({
      file,
      name: file.name,
      url,
      duration: dur,
      size: file.size,
      mode: 'replace',
      volumePercent: 100,
      loop: false,
      startOffsetSec: 0,
      applyFade: false,
    });
    this.toast?.success(`Attached "${file.name}".`);
  }

  onCustomAudioOffsetToPlayhead(): void {
    const rate = Math.max(0.25, this.state.videoEditor().speed || 1);
    const rawElapsed = Math.max(0, this.currentTime() - this.state.trimStart());
    this.state.updateCustomAudio({ startOffsetSec: rawElapsed / rate });
  }

  onAnnotationAdd(ev: {
    type: Exclude<import('../lib/presets').AnnotationTool, 'select' | 'crop'>;
    x: number;
    y: number;
    w: number;
    h: number;
    points?: import('../lib/presets').AnnotationPoint[];
    timestamp: number;
  }): void {
    const toolSt = this.state.annotationToolState();
    const dur = this.state.videoMeta().duration;
    let startTime = ev.timestamp;
    let endTime = ev.timestamp + 0.08;
    if (toolSt.scope === 'time-range') {
      startTime = Math.min(toolSt.rangeStart, toolSt.rangeEnd);
      endTime = Math.max(startTime + 0.1, Math.max(toolSt.rangeStart, toolSt.rangeEnd));
    } else if (toolSt.scope === 'whole-clip') {
      startTime = 0;
      endTime = dur;
    }

    this.state.addAnnotation({
      id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: ev.type,
      x: ev.x,
      y: ev.y,
      w: ev.w,
      h: ev.h,
      points: ev.points,
      color: toolSt.color,
      strokeWidth: toolSt.strokeWidth,
      opacity: toolSt.opacity,
      scope: toolSt.scope,
      startTime,
      endTime,
    });
  }

  onPlayStateChange(playing: boolean): void {
    this.isPlaying.set(playing);
    if (playing) {
      this.state.selectedAnnotationId.set(null);
    }
  }

  onAnnotationSelect(id: string | null): void {
    this.state.selectedAnnotationId.set(id);
    if (!id) return;
    if (this.isPlaying()) {
      this.videoEl?.pause();
    }
    const found = this.state.annotations().find((a) => a.id === id);
    if (found) {
      if (found.scope !== 'whole-clip' && !isAnnotationVisibleAtTime(found, this.currentTime())) {
        this.seekTo(found.startTime);
      }
      this.state.updateAnnotationToolState({
        tool: 'select',
        scope: found.scope,
        color: found.color,
        strokeWidth: found.strokeWidth,
        opacity: found.opacity,
        ...(found.scope === 'time-range'
          ? { rangeStart: found.startTime, rangeEnd: found.endTime }
          : {}),
      });
    }
  }

  onAnnotationUpdate(ev: { id: string; patch: Partial<import('../lib/presets').VideoAnnotation> }): void {
    this.state.updateAnnotation(ev.id, ev.patch);
  }

  onAnnotationMove(ev: {
    id: string;
    x: number;
    y: number;
    w?: number;
    h?: number;
    points?: import('../lib/presets').AnnotationPoint[];
  }): void {
    this.state.updateAnnotation(ev.id, {
      x: ev.x,
      y: ev.y,
      ...(ev.w !== undefined ? { w: ev.w } : {}),
      ...(ev.h !== undefined ? { h: ev.h } : {}),
      ...(ev.points ? { points: ev.points } : {}),
    });
  }

  addChapterMarker(): void {
    const t = this.videoEl?.currentTime ?? this.currentTime();
    this.state.addMarker(t);
  }

  exportChaptersTxt(): void {
    const list = this.state.markers();
    if (list.length === 0) return;
    const content = formatChaptersTxt(list);
    const base = toSafeBaseName(this.state.displayFilename() || this.state.file()?.name || 'chapters');
    downloadBlob(new Blob([content], { type: 'text/plain;charset=utf-8' }), `${base}-chapters.txt`);
  }

  grabCurrentFrame(): void {
    const v = this.videoEl;
    const file = this.state.file();
    if (!v || !file || v.videoWidth <= 0 || v.videoHeight <= 0 || typeof document === 'undefined') {
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const secs = (v.currentTime || 0).toFixed(2).replace('.', '_');
      const base = toSafeBaseName(this.state.displayFilename() || file.name);
      const filename = `${base}-cover-${secs}s.png`;
      downloadBlob(blob, filename);
      const outFile = new File([blob], filename, { type: 'image/png' });
      this.emitCompletionEvents('cover-frame', file.type || 'video/mp4', 'image/png', outFile);
      this.toast?.success('Exported cover frame PNG.');
    }, 'image/png');
  }

  performUndo(): void {
    if (this.state.undo()) {
      this.toast?.info('Undid setting change.');
    }
  }

  performRedo(): void {
    if (this.state.redo()) {
      this.toast?.info('Redid setting change.');
    }
  }

  onVideoEditorConfigChange(patch: Partial<VideoEditorConfig>): void {
    this.state.updateVideoEditor(patch);
  }

  onGifConfigChange(patch: Partial<GifConfig>): void {
    this.state.updateGif(patch);
  }

  async onMergeFilesAdded(files: File[]): Promise<void> {
    const entries: MergeClipEntry[] = [];
    for (const f of files) {
      const check = validateVideoFile(f);
      if (!check.valid) {
        this.notifyError(
          check.title ?? 'Invalid clip',
          check.message ?? 'Please choose an MP4, MOV, or WebM clip.',
          { file: f.name, type: f.type, size: f.size }
        );
        continue;
      }
      const meta = await probeClipMetadata(f);
      entries.push({
        id: `${f.name}-${f.size}-${Math.random().toString(36).slice(2, 7)}`,
        file: f,
        name: f.name,
        width: meta.width,
        height: meta.height,
        duration: meta.duration,
        size: f.size,
      });
    }
    if (entries.length > 0) {
      this.pendingMergeMismatch = false;
      this.state.setError(null);
      this.state.addMergeClips(entries);
    }
  }

  onErrorBannerAction(): void {
    if (this.pendingMergeMismatch) {
      this.pendingMergeMismatch = false;
      this.state.setError(null);
      void this.onMergeClips(true);
    }
  }

  async onMergeClips(resizeToMatch: boolean): Promise<void> {
    const clips = this.state.mergeClips();
    if (clips.length < 2) return;
    this.state.setError(null);
    this.pendingMergeMismatch = false;

    const controller = new AbortController();
    this.abortController = controller;
    this.processing.set(true);
    this.progress.set({ stage: 'Preparing merge…', ratio: null });

    try {
      const result = await this.ffmpeg.mergeVideos({
        clips,
        resizeToMatch,
        onProgress: (p) => this.progress.set(p),
        signal: controller.signal,
      });
      await this.finalizeResult(clips[0].file, result, controller.signal);
    } catch (err) {
      this.abortController = null;
      this.processing.set(false);
      this.progress.set({ stage: '', ratio: null });
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof MergeDimensionMismatchError) {
        this.pendingMergeMismatch = true;
        this.notifyError(
          'Clip sizes differ',
          `Selected clips have different dimensions. Resize all clips to ${err.targetWidth}×${err.targetHeight} to combine them.`,
          err,
          {
            label: this.editorCopy.mergeMatchBtn,
            onAction: () => this.onErrorBannerAction(),
          }
        );
        return;
      }
      this.notifyError(
        'Could not combine clips',
        'Please try resizing to match or selecting different video clips.',
        err
      );
    }
  }

  onFitToTarget(): void {
    const targetMB = this.state.parsedTargetMB();
    const dur = this.state.selectedDuration();
    if (targetMB == null || dur <= 0) return;
    const g = this.state.gif();
    const fitted = fitGifSettingsToTarget(
      dur,
      g.fps,
      g.width,
      targetMB,
      this.state.videoMeta().width,
      this.state.videoMeta().height,
      {
        speed: g.speed,
        direction: g.direction,
        crop: g.crop,
        quality: g.quality,
        frameDrop: g.frameDrop,
        cropRect: g.cropRect,
      }
    );
    this.state.updateGif(fitted);
  }

  cancelProcessing(): void {
    if (!this.abortController) return;
    this.abortController.abort();
    this.abortController = null;
    this.ffmpeg.reset();
    this.processing.set(false);
    this.progress.set({ stage: '', ratio: null });
    this.toast?.info('Stopped cleanly. Your video and settings are still ready.', 'Processing canceled', {
      durationMs: 5000,
    });
  }

  async onProcess(): Promise<void> {
    this.state.setError(null);
    this.pendingMergeMismatch = false;
    const file = this.state.file();
    if (!file) return;

    const fileCheck = validateVideoFile(file);
    if (!fileCheck.valid) {
      this.notifyError(
        fileCheck.title ?? 'Invalid file',
        fileCheck.message ?? 'Please choose a supported MP4, MOV, or WebM video.',
        { file: file.name, type: file.type, size: file.size }
      );
      return;
    }

    const dur = this.state.videoMeta().duration;
    const durCheck = validateDuration(dur);
    if (!durCheck.valid) {
      this.notifyError(
        durCheck.title ?? 'Invalid duration',
        durCheck.message ?? 'Please choose a shorter video clip.',
        { duration: dur, file: file.name }
      );
      return;
    }

    const rangeCheck = validateTrimRange(this.state.trimStart(), this.state.trimEnd(), dur);
    if (!rangeCheck.valid) {
      this.notifyError(
        rangeCheck.title ?? 'Invalid range',
        rangeCheck.message ?? 'Please select a valid start and end time.',
        { start: this.state.trimStart(), end: this.state.trimEnd(), duration: dur }
      );
      return;
    }

    const controller = new AbortController();
    this.abortController = controller;
    this.processing.set(true);
    this.progress.set({ stage: 'Preparing engine…', ratio: null });

    try {
      const ed = this.state.videoEditor();
      const g = this.state.gif();

      const isSilentFile = this.state.hasAudioTrack() === false;
      if (!this.isGifMaker() && ed.batchExport) {
        const ca = this.state.customAudio();
        const customAudioReq = ca
          ? {
              file: ca.file,
              mode: ca.mode,
              volumePercent: ca.volumePercent,
              loop: ca.loop,
              startOffsetSec: ca.startOffsetSec,
              applyFade: ca.applyFade,
            }
          : null;
        const baseTrimReq = {
          file,
          start: this.state.trimStart(),
          end: this.state.trimEnd(),
          speed: ed.speed,
          speedRamp: ed.speedPreset === 'ramp',
          crop: ed.crop,
          aspectMode: ed.aspectMode,
          cropRect: ed.cropRect,
          scopedCrop: this.state.appliedCrop(),
          annotations: this.state.annotations(),
          resize: ed.resize,
          rotate: ed.rotate,
          flipH: ed.flipH,
          flipV: ed.flipV,
          volumePercent: ed.volumePercent,
          mute: ed.mute || isSilentFile,
          customAudio: customAudioReq,
          fade: ed.fade,
          loudness: ed.loudness,
          sourceWidth: this.state.videoMeta().width,
          sourceHeight: this.state.videoMeta().height,
          signal: controller.signal,
        };
        const mp4Res = await this.ffmpeg.trimVideo({
          ...baseTrimReq,
          format: 'mp4',
          onProgress: (p) => this.progress.set({ stage: `Batch 1/2 (MP4): ${p.stage}`, ratio: p.ratio != null ? p.ratio * 0.5 : null }),
        });
        const webmRes = await this.ffmpeg.trimVideo({
          ...baseTrimReq,
          format: 'webm',
          onProgress: (p) => this.progress.set({ stage: `Batch 2/2 (WebM): ${p.stage}`, ratio: p.ratio != null ? 0.5 + p.ratio * 0.5 : null }),
        });
        await this.finalizeBatchResults(file, [mp4Res, webmRes], controller.signal);
        return;
      }

      const ca = this.state.customAudio();
      const result = !this.isGifMaker()
        ? await this.ffmpeg.trimVideo({
            file,
            start: this.state.trimStart(),
            end: this.state.trimEnd(),
            speed: ed.speed,
            speedRamp: ed.speedPreset === 'ramp',
            crop: ed.crop,
            aspectMode: ed.aspectMode,
            cropRect: ed.cropRect,
            scopedCrop: this.state.appliedCrop(),
            annotations: this.state.annotations(),
            resize: ed.resize,
            rotate: ed.rotate,
            flipH: ed.flipH,
            flipV: ed.flipV,
            volumePercent: ed.volumePercent,
            mute: ed.mute || isSilentFile,
            customAudio: ca
              ? {
                  file: ca.file,
                  mode: ca.mode,
                  volumePercent: ca.volumePercent,
                  loop: ca.loop,
                  startOffsetSec: ca.startOffsetSec,
                  applyFade: ca.applyFade,
                }
              : null,
            fade: ed.fade,
            loudness: ed.loudness,
            format: ed.format,
            sourceWidth: this.state.videoMeta().width,
            sourceHeight: this.state.videoMeta().height,
            onProgress: (p) => this.progress.set(p),
            signal: controller.signal,
          })
        : await this.ffmpeg.convertToGif({
            file,
            start: this.state.trimStart(),
            end: this.state.trimEnd(),
            fps: g.fps,
            width: g.width,
            loopCount: resolveLoopCountValue(g),
            targetMB: this.state.parsedTargetMB(),
            direction: g.direction,
            speed: g.speed,
            crop: g.crop,
            cropRect: g.cropRect,
            quality: g.quality,
            frameDrop: g.frameDrop,
            exportFormat: g.exportFormat,
            captionText: g.captionText,
            captionPosition: g.captionPosition,
            captionSize: g.captionSize,
            sourceWidth: this.state.videoMeta().width,
            sourceHeight: this.state.videoMeta().height,
            onProgress: (p) => this.progress.set(p),
            signal: controller.signal,
          });

      await this.finalizeResult(file, result, controller.signal);
    } catch (err) {
      this.abortController = null;
      this.processing.set(false);
      this.progress.set({ stage: '', ratio: null });
      if (err instanceof DOMException && err.name === 'AbortError') return;
      this.notifyError(
        'Export could not finish',
        err instanceof Error
          ? err.message
          : 'We ran into an issue exporting this clip. Try adjusting your trim or trying another file.',
        err
      );
    }
  }

  private async toOutputArtifact(
    inputFile: File,
    result: VideoProcessResult
  ): Promise<import('../services/video-trimmer-state.service').OutputArtifact> {
    const url = URL.createObjectURL(result.blob);
    const dims = await probeOutputDimensions(
      url,
      result.formatLabel,
      result.formatLabel === 'GIF' ? this.estimate().outputWidth : this.state.videoMeta().width,
      result.formatLabel === 'GIF' ? this.estimate().outputHeight : this.state.videoMeta().height
    );
    const origBase = toSafeBaseName(inputFile.name);
    const editedBase = toSafeBaseName(this.state.displayFilename() || inputFile.name);
    const finalFilename =
      editedBase && origBase && result.filename.startsWith(origBase)
        ? `${editedBase}${result.filename.slice(origBase.length)}`
        : result.filename;
    return {
      blob: result.blob,
      url,
      filename: finalFilename,
      formatLabel: result.formatLabel,
      sizeBytes: result.blob.size,
      width: dims.width,
      height: dims.height,
      duration: result.duration,
      note: result.note,
      noteTone: result.noteTone,
      beforeSizeBytes: result.beforeSizeBytes,
      afterSizeBytes: result.afterSizeBytes,
      savedPercent: result.savedPercent,
    };
  }

  private async finalizeBatchResults(
    inputFile: File,
    results: readonly VideoProcessResult[],
    signal?: AbortSignal
  ): Promise<void> {
    if (signal?.aborted) return;
    const artifacts = [];
    for (const r of results) {
      artifacts.push(await this.toOutputArtifact(inputFile, r));
    }
    if (signal?.aborted || this.abortController?.signal.aborted) {
      artifacts.forEach((a) => URL.revokeObjectURL(a.url));
      return;
    }
    const primary = artifacts[0];
    this.abortController = null;
    this.processing.set(false);
    this.state.setOutput(
      {
        ...primary,
        note: `Batch exported MP4 (${formatBytes(artifacts[0].sizeBytes)}) and WebM (${formatBytes(artifacts[1].sizeBytes)}).`,
      },
      artifacts
    );
    const outFile = new File([primary.blob], primary.filename, { type: primary.blob.type });
    this.emitCompletionEvents('batch-export', inputFile.type || 'video/mp4', primary.blob.type, outFile);
    this.toast?.success(
      `Exported MP4 (${formatBytes(artifacts[0].sizeBytes)}) and WebM (${formatBytes(artifacts[1].sizeBytes)}).`,
      undefined,
      { durationMs: 5000 }
    );
  }

  private async finalizeResult(
    inputFile: File,
    result: VideoProcessResult,
    signal?: AbortSignal
  ): Promise<void> {
    if (signal?.aborted) return;
    const artifact = await this.toOutputArtifact(inputFile, result);

    if (signal?.aborted || this.abortController?.signal.aborted) {
      URL.revokeObjectURL(artifact.url);
      return;
    }

    this.abortController = null;
    this.processing.set(false);
    this.state.setOutput(artifact);

    if (artifact.note) {
      if (artifact.noteTone === 'warn') {
        this.toast?.warning(artifact.note, undefined, { durationMs: 5000 });
      } else {
        this.toast?.success(artifact.note, undefined, { durationMs: 5000 });
      }
    }

    const outFile = new File([result.blob], artifact.filename, { type: result.mimeType });
    this.emitCompletionEvents(
      result.operationName,
      inputFile.type || 'video/mp4',
      result.mimeType,
      outFile
    );
  }

  private emitCompletionEvents(
    operationName: string,
    inputType: string,
    outputType: string,
    outFile: File
  ): void {
    this.toolEvents.emitOperationCompleted(this.toolId(), {
      'operation-name': operationName,
      'input-type': inputType,
      'output-type': outputType,
      'output-size': outFile.size,
    });
    this.toolEvents.emitOutputReady(this.toolId(), {
      'output-type': outputType,
      'output-file-reference': outFile,
    });
  }

  downloadArtifact(artifact: import('../services/video-trimmer-state.service').OutputArtifact): void {
    downloadBlob(artifact.blob, artifact.filename);
  }

  downloadOutput(): void {
    const out = this.state.output();
    if (!out) return;
    downloadBlob(out.blob, out.filename);
  }

  async copyResultToClipboard(): Promise<void> {
    const out = this.state.output();
    if (!out || typeof navigator === 'undefined' || !navigator.clipboard) {
      this.toast?.info(this.resultCopy.copyFailedToast, undefined, { durationMs: 5000 });
      return;
    }

    const MAX_CLIPBOARD_FILE_BYTES = 30 * 1024 * 1024;
    if (out.blob.size > MAX_CLIPBOARD_FILE_BYTES) {
      this.toast?.warning(this.resultCopy.copiedTooLargeToast, undefined, { durationMs: 5000 });
      return;
    }

    try {
      const mime = out.blob.type || (out.formatLabel === 'GIF' ? 'image/gif' : 'video/mp4');
      const fileObj = new File([out.blob], out.filename, { type: mime });
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ [mime]: fileObj })]);
          this.markCopiedFeedback();
          this.toast?.success(this.resultCopy.copiedFileToast, undefined, { durationMs: 5000 });
          return;
        } catch {
          // Chromium rejects raw video/gif MIME writes; retry via Chromium Web Custom Format.
          try {
            await navigator.clipboard.write([
              new ClipboardItem({
                [`web ${mime}`]: fileObj,
                'text/plain': new Blob([out.filename], { type: 'text/plain' }),
              }),
            ]);
            this.markCopiedFeedback();
            this.toast?.success(this.resultCopy.copiedFileToast, undefined, { durationMs: 5000 });
            return;
          } catch (customErr) {
            console.warn('[VideoEditor] Browser rejected binary file clipboard write:', customErr);
          }
        }
      }
      await navigator.clipboard.writeText(out.filename);
      this.markCopiedFeedback();
      this.toast?.info(this.resultCopy.copiedFilenameToast, undefined, { durationMs: 5000 });
    } catch (err) {
      console.warn('[VideoEditor] Clipboard copy failed:', err);
      this.toast?.info(this.resultCopy.copyFailedToast, undefined, { durationMs: 5000 });
    }
  }

  private markCopiedFeedback(): void {
    this.copiedResult.set(true);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => {
      this.copiedResult.set(false);
      this.copiedTimer = null;
    }, 2000);
  }

  editAgain(): void {
    this.state.editAgain();
  }

  startOver(): void {
    this.thumbRunId += 1;
    this.timelineFrames.set([]);
    this.pendingMergeMismatch = false;
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
      this.ffmpeg.reset();
    }
    this.processing.set(false);
    this.progress.set({ stage: '', ratio: null });
    this.currentTime.set(0);
    this.isPlaying.set(false);
    this.state.startOver();
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  formatDur(seconds: number): string {
    return formatTime(seconds);
  }

  dimsText(w: number, h: number): string {
    return w > 0 && h > 0 ? `${w} × ${h}` : 'Audio';
  }
}
