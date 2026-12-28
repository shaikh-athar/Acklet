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
  IMAGE_DEFAULT_CLIP_SECONDS,
  VIDEO_EDITOR_CHIP_GROUPS,
  VIDEO_EDITOR_PRESETS,
  type GifLayerItem,
  type GifPanelId,
  type GifReactionPresetId,
  type MediaSourceKind,
  type StudioRailItem,
  type TimelineHoverPreview,
  type VideoEditorPanelId,
} from '../lib/presets';
import {
  ACCEPTED_EDITOR_MEDIA_EXTENSIONS,
  ACCEPTED_EDITOR_MEDIA_MIME_TYPES,
  MAX_FILE_SIZE_BYTES,
  detectVideoHasAudio,
  validateAudioFile,
  validateDuration,
  validateEditorMediaFile,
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
import { GifStudioPanelComponent } from '../components/gif-studio-panel.component';
import { getBundledSticker, getStickerAssetUrl } from '../lib/gif-studio';
import { ProgressBarComponent } from '../components/progress-bar.component';
import { SequenceLayersPanelComponent } from '../components/sequence-layers-panel.component';
import { SequencePanelComponent } from '../components/sequence-panel.component';
import { ShortcutsModalComponent } from '../components/shortcuts-modal.component';
import { TimelineTrimComponent } from '../components/timeline-trim.component';
import { TransitionPanelComponent } from '../components/transition-panel.component';
import { VideoEditorSettingsComponent } from '../components/video-editor-settings.component';
import { VideoPlayerComponent } from '../components/video-player.component';
import {
  buildBoundaryKey,
  resolveBoundaryTransitionDuration,
  resolveEdgeTransitionDuration,
  type TransitionSpec,
  type TransitionType,
} from '../lib/transitions';

async function probeImageDimensionsFromUrl(
  url: string
): Promise<{ width: number; height: number }> {
  if (typeof Image === 'undefined') return { width: 1280, height: 720 };
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () =>
      resolve({
        width: img.naturalWidth || 1280,
        height: img.naturalHeight || 720,
      });
    img.onerror = () => resolve({ width: 1280, height: 720 });
    img.src = url;
  });
}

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
      let settled = false;
      const done = (res: { width: number; height: number; duration: number }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      };
      const timer = setTimeout(() => {
        done({
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
        });
      }, 3000);
      video.onloadedmetadata = () =>
        done({
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
          duration: Number.isFinite(video.duration) ? video.duration : 0,
        });
      video.onerror = () => done({ width: 0, height: 0, duration: 0 });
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
    GifStudioPanelComponent,
    SequencePanelComponent,
    SequenceLayersPanelComponent,
    TransitionPanelComponent,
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
      [maxFiles]="20"
      (filesAccepted)="onDropZoneAccepted($event)"
      (filesRejected)="onDropZoneRejected($event)"
    >
      <input
        #fileInput
        type="file"
        multiple
        accept=".mp4,.mov,.webm,.png,.jpg,.jpeg,.webp,video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp"
        hidden
        [attr.aria-label]="heroCopy().fileInputAria"
        (change)="onFileInputChange($event)"
      />
      <input
        #sequenceFileInput
        type="file"
        multiple
        accept=".mp4,.mov,.webm,.png,.jpg,.jpeg,.webp,video/mp4,video/quicktime,video/webm,image/png,image/jpeg,image/webp"
        hidden
        aria-label="Add clip to sequence"
        (change)="onSequenceFileInputChange($event)"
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
                (click)="requestReplaceVideo()"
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
                (click)="requestStartOver()"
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
                  <div class="vt-rename-edit-wrap">
                    <input
                      #filenameEditInput
                      hlmInput
                      type="text"
                      class="vt-rename-input"
                      maxlength="120"
                      [value]="filenameBase(state.displayFilename())"
                      [attr.aria-label]="editorCopy.renameFileAria"
                      (keydown.enter)="$any($event.target).blur()"
                      (keydown.escape)="cancelFilenameEdit($event)"
                      (blur)="commitFilenameEdit($any($event.target).value)"
                    />
                    @if (filenameExt(state.displayFilename()); as ext) {
                      <span class="vt-rename-ext" aria-hidden="true">{{ ext }}</span>
                    }
                  </div>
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

              <div class="vt-preview-rail-row" [class.has-rail]="isGifMaker()">
                <div class="vt-preview-stage-col">
                  <app-vt-video-player
                    #playerRef
                    [src]="state.sourceUrl()!"
                    [sourceKind]="state.sourceKind()"
                    [clipStartAnimation]="isGifMaker() ? state.gif().defaultStartAnimation : state.videoEditor().startAnimation"
                    [nextClipLabel]="nextClipBannerText()"
                    [hasMultiClipSequence]="state.sequenceClips().length > 1"
                    [showLayers]="true"
                    [hoverPreview]="null"
                    [activeTransitionEffect]="activeTransitionPreviewEffect()"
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
                    [enableDragCrop]="isGifMaker() && state.activeGifPanel() === 'crop'"
                    [customCropRatio]="isGifMaker() ? customGifCropRatio() : null"
                    [customAudio]="isGifMaker() ? null : state.customAudio()"
                    [trimStart]="state.trimStart()"
                    [trimEnd]="state.trimEnd()"
                    [captionPreview]="''"
                    [captionPosition]="state.gif().captionPosition"
                    [captionSize]="state.gif().captionSize"
                    [showGrabFrame]="true"
                    [gifStudioMode]="isGifMaker()"
                    [gifLayers]="state.gif().layers"
                    [selectedGifLayerId]="state.selectedGifLayerId()"
                    [gifFilter]="isGifMaker() ? state.gif().filter : 'none'"
                    [gifFilters]="isGifMaker() ? state.gif().filters : []"
                    [gifFilterIntensity]="isGifMaker() ? state.gif().filterIntensity : 100"
                    [gifVibe]="isGifMaker() ? state.gif().vibe : 'none'"
                    [gifVibeIntensity]="isGifMaker() ? state.gif().vibeIntensity : 80"
                    [gifPlayOnce]="isGifMaker() ? state.gif().playOnce : false"
                    [gifDirection]="isGifMaker() ? state.gif().direction : 'forward'"
                    [canUndo]="state.canUndo()"
                    [canRedo]="state.canRedo()"
                    [annotations]="state.annotations()"
                    [selectedAnnotationId]="state.selectedAnnotationId()"
                    [activeAnnotationTool]="activeAnnotationToolForPlayer()"
                    [annotationColor]="state.annotationToolState().color"
                    [annotationStrokeWidth]="state.annotationToolState().strokeWidth"
                    [annotationOpacity]="state.annotationToolState().opacity"
                    [annotationScope]="state.annotationToolState().scope"
                    (togglePlay)="togglePlayPause()"
                    (toggleMute)="isMuted.set(!isMuted())"
                    (grabFrame)="grabCurrentFrame()"
                    (undoRequested)="performUndo()"
                    (redoRequested)="performRedo()"
                    (dragCropChange)="onDragCropChange($event)"
                    (pendingCropChange)="onPreviewPendingCropChange($event)"
                    (applyPendingCrop)="onApplyPendingCrop()"
                    (resetCropRequested)="onResetCrop()"
                    (annotationAdd)="onAnnotationAdd($event)"
                    (annotationSelect)="onAnnotationSelect($event)"
                    (annotationMove)="onAnnotationMove($event)"
                    (gifLayerSelect)="onGifLayerSelect($event)"
                    (gifLayerTransform)="onGifLayerTransform($event)"
                    (gifLayerAction)="onGifLayerAction($event)"
                    (stickerDecodeError)="onStickerDecodeError($event)"
                    (loadedMetadata)="onLoadedMetadata()"
                    (timeUpdate)="onTimeUpdate()"
                    (ended)="onVideoEnded()"
                    (playStateChange)="onPlayStateChange($event)"
                    (mediaError)="onPreviewError()"
                  />
                </div>

                <nav
                  class="vt-icon-rail"
                  [class.is-dense]="!isGifMaker()"
                  [attr.aria-label]="isGifMaker() ? 'GIF studio tools' : 'Video editor tools'"
                >
                  @for (item of studioRailItems(); track item.id) {
                    <button
                      type="button"
                      class="vt-rail-btn"
                      [class.is-active]="activeStudioPanelId() === item.id"
                      [tsTooltip]="item.label"
                      [attr.aria-label]="item.label"
                      [attr.aria-pressed]="activeStudioPanelId() === item.id"
                      (click)="onToggleStudioPanel(item.id)"
                    >
                      <ts-icon [name]="item.icon" [size]="!isGifMaker() ? 15 : 17" />
                    </button>
                  }
                </nav>
              </div>

              <app-vt-timeline-trim
                [duration]="state.videoMeta().duration"
                [start]="state.trimStart()"
                [end]="state.trimEnd()"
                [currentTime]="currentTime()"
                [thumbnails]="timelineFrames()"
                [clips]="state.sequenceClips()"
                [activeClipId]="state.activeSequenceClipId()"
                [isPlaying]="isPlaying()"
                [canSplit]="canSplitActiveClip()"
                [zoom]="isGifMaker() ? 1 : state.timelineZoom()"
                [markers]="isGifMaker() ? [] : state.markers()"
                [showZoomAndMarkers]="!isGifMaker()"
                [showEdgeTransitions]="!isGifMaker()"
                [boundaryTransitions]="state.boundaryTransitions()"
                [startTransition]="state.startTransition()"
                [endTransition]="state.endTransition()"
                [gifLayers]="isGifMaker() ? state.gif().layers : []"
                [selectedGifLayerId]="isGifMaker() ? state.selectedGifLayerId() : null"
                (startChange)="state.setTrimRange($event, state.trimEnd())"
                (endChange)="state.setTrimRange(state.trimStart(), $event)"
                (seek)="seekTo($event)"
                (globalSeek)="onGlobalSeek($event)"
                (togglePlay)="togglePlayPause()"
                (rewindRequested)="stepTimelineByDelta(-1)"
                (forwardRequested)="stepTimelineByDelta(1)"
                (splitRequested)="onSplitActiveClip()"
                (zoomChange)="state.timelineZoom.set($event)"
                (markerAdd)="addChapterMarker()"
                (markerRename)="state.renameMarker($event.id, $event.label)"
                (markerDelete)="state.removeMarker($event)"
                (markerExport)="exportChaptersTxt()"
                (gifLayerSelect)="onGifLayerSelect($event)"
                (hoverPreviewChange)="onTimelineHoverPreview($event)"
                (transitionBoundarySelect)="onOpenBoundaryTransition($event)"
                (edgeTransitionSelect)="onOpenEdgeTransition($event)"
              />
            </div>

            <!-- Right Card: Dedicated Controls Per Tool (fixed panel width & height, internal scroll, pinned export) -->
            <div class="vt-card vt-controls-card">
              <div class="vt-controls-scroll">
                @if (!isGifMaker()) {
                  @if (state.activeVideoEditorPanel() === 'text' || state.activeVideoEditorPanel() === 'gif-emoji') {
                    <app-vt-gif-studio-panel
                      [activePanel]="state.activeVideoEditorPanel() === 'text' ? 'text' : 'stickers'"
                      [config]="state.gif()"
                      [selectedLayerId]="state.selectedGifLayerId()"
                      [duration]="state.videoMeta().duration"
                      [trimStart]="state.trimStart()"
                      [trimEnd]="state.trimEnd()"
                      [currentTime]="currentTime()"
                      [sourceWidth]="state.videoMeta().width"
                      [sourceHeight]="state.videoMeta().height"
                      [previewFrameUrl]="timelineFrames()[0] ?? null"
                      [disabled]="processing()"
                      [consentGranted]="state.giphyConsentGranted()"
                      [favorites]="state.giphyFavorites()"
                      (closePanel)="state.setActiveVideoEditorPanel(null)"
                      (layerAdd)="onRequestAddLayer($event)"
                      (layerUpdate)="state.updateGifLayer($event.id, $event.patch)"
                      (layerRemove)="state.removeGifLayer($event)"
                      (layerSelect)="onGifLayerSelect($event)"
                      (layerReorder)="state.reorderGifLayers($event.fromIndex, $event.toIndex)"
                      (configChange)="onGifConfigChange($event)"
                      (resetCropRequested)="onResetCrop()"
                      (grantConsent)="state.grantGiphyConsent()"
                      (toggleFavorite)="state.toggleGiphyFavorite($event)"
                      (reactionPresetClick)="onRequestReactionPreset($event)"
                    />
                  } @else if (state.activeVideoEditorPanel() === 'sequence') {
                    <app-vt-sequence-panel
                      [clips]="state.sequenceClips()"
                      [activeClipId]="state.activeSequenceClipId()"
                      [transitionsEnabled]="state.sequenceTransitionsEnabled()"
                      [disabled]="processing()"
                      (closePanel)="state.setActiveVideoEditorPanel(null)"
                      (addClipRequested)="openSequenceFilePicker()"
                      (selectClip)="onSelectSequenceClip($event)"
                      (removeClip)="state.removeSequenceClip($event)"
                      (reorderClips)="state.reorderSequenceClips($event.fromIndex, $event.toIndex)"
                      (transitionsChange)="state.sequenceTransitionsEnabled.set($event)"
                    />
                  } @else if (state.activeVideoEditorPanel() === 'layers') {
                    <app-vt-sequence-layers-panel
                      [clips]="state.sequenceClips()"
                      [activeClipId]="state.activeSequenceClipId()"
                      [activeLayers]="state.gif().layers"
                      [activeAnnotations]="state.annotations()"
                      [selectedLayerId]="state.selectedGifLayerId()"
                      [selectedAnnotationId]="state.selectedAnnotationId()"
                      [disabled]="processing()"
                      (selectItem)="onSelectSequenceLayerItem($event)"
                      (deleteItem)="state.removeSequenceLayerItem($event.clipId, $event.source, $event.itemId)"
                      (reorderItem)="state.reorderSequenceLayerItems($event.clipId, $event.source, $event.fromIndex, $event.toIndex)"
                    />
                  } @else if (state.activeVideoEditorPanel() === 'transitions') {
                    <app-vt-transition-panel
                      [heading]="transitionPanelHeading()"
                      [spec]="activeTransitionSpec()"
                      [effectiveDurationSec]="activeTransitionResolved().effectiveSec"
                      [shortened]="activeTransitionResolved().shortened"
                      [disabled]="processing()"
                      (specChange)="onActiveTransitionChange($event)"
                    />
                  } @else {
                    <app-vt-video-editor-settings
                      [activePanel]="state.activeVideoEditorPanel()"
                      [config]="state.videoEditor()"
                      [disabled]="processing()"
                      [hasAudio]="state.hasAudioTrack()"
                      [trimStart]="state.trimStart()"
                      [trimEnd]="state.trimEnd()"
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
                      [pendingCropAspect]="state.pendingCropAspect()"
                      [appliedCrop]="state.appliedCrop()"
                      [showLongClipWarning]="false"
                      (closePanel)="state.setActiveVideoEditorPanel(null)"
                      (configChange)="onVideoEditorConfigChange($event)"
                      (trimStartChange)="state.setTrimRange($event, state.trimEnd())"
                      (trimEndChange)="state.setTrimRange(state.trimStart(), $event)"
                      (fullClipRequested)="state.setTrimRange(0, state.videoMeta().duration)"
                      (setInToPlayheadRequested)="setInToPlayhead()"
                      (setOutToPlayheadRequested)="setOutToPlayhead()"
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
                      (cropAspectPreviewRequested)="state.previewAspectCrop($event)"
                      (cropApplyRequested)="onApplyPendingCrop()"
                      (cropCancelRequested)="state.clearPendingCropPreview()"
                      (cropResetRequested)="onResetCrop()"
                    />
                  }
                } @else if (state.activeGifPanel() === 'annotate') {
                  <app-vt-video-editor-settings
                    [activePanel]="'annotate'"
                    [config]="state.videoEditor()"
                    [disabled]="processing()"
                    [hasAudio]="state.hasAudioTrack()"
                    [trimStart]="state.trimStart()"
                    [trimEnd]="state.trimEnd()"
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
                    [pendingCropAspect]="state.pendingCropAspect()"
                    [appliedCrop]="state.appliedCrop()"
                    [showLongClipWarning]="state.selectedDuration() > 10"
                    (closePanel)="state.setActiveGifPanel(null)"
                    (configChange)="onVideoEditorConfigChange($event)"
                    (trimStartChange)="state.setTrimRange($event, state.trimEnd())"
                    (trimEndChange)="state.setTrimRange(state.trimStart(), $event)"
                    (fullClipRequested)="state.setTrimRange(0, state.videoMeta().duration)"
                    (setInToPlayheadRequested)="setInToPlayhead()"
                    (setOutToPlayheadRequested)="setOutToPlayhead()"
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
                    (cropAspectPreviewRequested)="state.previewAspectCrop($event)"
                    (cropApplyRequested)="onApplyPendingCrop()"
                    (cropCancelRequested)="state.clearPendingCropPreview()"
                    (cropResetRequested)="onResetCrop()"
                  />
                } @else if (state.activeGifPanel() === 'sequence') {
                  <app-vt-sequence-panel
                    [clips]="state.sequenceClips()"
                    [activeClipId]="state.activeSequenceClipId()"
                    [transitionsEnabled]="state.sequenceTransitionsEnabled()"
                    [disabled]="processing()"
                    (closePanel)="state.setActiveGifPanel(null)"
                    (addClipRequested)="openSequenceFilePicker()"
                    (selectClip)="onSelectSequenceClip($event)"
                    (removeClip)="state.removeSequenceClip($event)"
                    (reorderClips)="state.reorderSequenceClips($event.fromIndex, $event.toIndex)"
                    (transitionsChange)="state.sequenceTransitionsEnabled.set($event)"
                  />
                } @else if (state.activeGifPanel(); as gifPanel) {
                  <app-vt-gif-studio-panel
                    [activePanel]="gifPanel"
                    [config]="state.gif()"
                    [selectedLayerId]="state.selectedGifLayerId()"
                    [duration]="state.videoMeta().duration"
                    [trimStart]="state.trimStart()"
                    [trimEnd]="state.trimEnd()"
                    [currentTime]="currentTime()"
                    [sourceWidth]="state.videoMeta().width"
                    [sourceHeight]="state.videoMeta().height"
                    [previewFrameUrl]="timelineFrames()[0] ?? null"
                    [disabled]="processing()"
                    [consentGranted]="state.giphyConsentGranted()"
                    [favorites]="state.giphyFavorites()"
                    (closePanel)="state.setActiveGifPanel(null)"
                    (layerAdd)="onRequestAddLayer($event)"
                    (layerUpdate)="state.updateGifLayer($event.id, $event.patch)"
                    (layerRemove)="state.removeGifLayer($event)"
                    (layerSelect)="onGifLayerSelect($event)"
                    (layerReorder)="state.reorderGifLayers($event.fromIndex, $event.toIndex)"
                    (configChange)="onGifConfigChange($event)"
                    (resetCropRequested)="onResetCrop()"
                    (grantConsent)="state.grantGiphyConsent()"
                    (toggleFavorite)="state.toggleGiphyFavorite($event)"
                    (reactionPresetClick)="onRequestReactionPreset($event)"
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
                <div class="vt-rename-edit-wrap">
                  <input
                    #resultFilenameEditInput
                    hlmInput
                    type="text"
                    class="vt-rename-input"
                    maxlength="120"
                    [value]="filenameBase(out.filename)"
                    [attr.aria-label]="editorCopy.renameFileAria"
                    (keydown.enter)="$any($event.target).blur()"
                    (keydown.escape)="cancelResultFilenameEdit($event)"
                    (blur)="commitResultFilenameEdit($any($event.target).value)"
                  />
                  @if (filenameExt(out.filename); as ext) {
                    <span class="vt-rename-ext" aria-hidden="true">{{ ext }}</span>
                  }
                </div>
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
                <span class="vt-stat-label">{{ out.autoSummary ? 'Loop type' : resultCopy.formatLabel }}</span>
                <span class="vt-stat-val">
                  @if (out.autoSummary; as sum) {
                    {{ sum.loopType }} · {{ sum.playOnce ? 'Play once' : 'Infinite' }}
                  } @else {
                    {{ out.formatLabel }}
                  }
                </span>
              </div>
            </div>

            @if (processing()) {
              <app-vt-progress-bar
                [stage]="progress().stage"
                [ratio]="progress().ratio"
                [showCancel]="true"
                [cancelLabel]="editorCopy.cancelBtn"
                (cancelRequested)="cancelProcessing()"
              />
            }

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
                    <span>{{ out.formatLabel === 'GIF' ? 'Download GIF' : resultCopy.downloadBtn }}</span>
                  </button>
                }

                @if (isGifMaker() && out.formatLabel === 'GIF') {
                  <button
                    type="button"
                    class="vt-btn-secondary"
                    [disabled]="processing()"
                    (click)="onExportGifAsMp4()"
                  >
                    <ts-icon name="film" [size]="15" />
                    <span>Export as MP4</span>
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

                <button type="button" class="vt-btn-secondary" [disabled]="processing()" (click)="editAgain()">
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

      @if (clipReplaceConfirm(); as confirmMode) {
        <div class="vt-confirm-backdrop" role="presentation" (click)="clipReplaceConfirm.set(null)">
          <div
            class="vt-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Clip replacement confirmation"
            (click)="$event.stopPropagation()"
          >
            <div class="vt-confirm-head">
              <ts-icon name="list-video" [size]="18" />
              <h2 class="vt-confirm-title">Replace this clip, or add it to the sequence?</h2>
            </div>
            <p class="vt-confirm-desc">
              Keep your current edits as part of a multi-clip sequence, or replace it cleanly.
            </p>
            <div class="vt-confirm-actions">
              <button type="button" hlmBtn variant="outline" size="sm" (click)="clipReplaceConfirm.set(null)">
                Cancel
              </button>
              <button type="button" hlmBtn variant="outline" size="sm" (click)="onConfirmAddToSequence()">
                <span class="vt-film-plus-btn-icon" aria-hidden="true">
                  <ts-icon name="film" [size]="14" />
                  <ts-icon name="plus" [size]="8" />
                </span>
                <span>Add to sequence</span>
              </button>
              <button type="button" hlmBtn variant="default" size="sm" (click)="onConfirmReplace(confirmMode)">
                Replace
              </button>
            </div>
          </div>
        </div>
      }

      @if (pendingLayerPlacement(); as pending) {
        <div class="vt-confirm-backdrop" role="presentation" (click)="onCancelLayerPlacement()">
          <div
            class="vt-confirm-dialog vt-timing-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Choose overlay duration"
            (click)="$event.stopPropagation()"
          >
            <div class="vt-confirm-head vt-timing-head">
              @if (layerPlacementThumb(pending.layer); as thumbUrl) {
                <img
                  class="vt-timing-thumb"
                  [src]="thumbUrl"
                  [alt]="pending.layer.name"
                />
              } @else {
                <ts-icon [name]="pending.layer.kind === 'caption' ? 'type' : 'smile'" [size]="18" />
              }
              <div class="vt-timing-head-copy">
                <h2 class="vt-confirm-title">
                  {{ layerPlacementHeading(pending.layer) }}
                </h2>
                <span class="vt-timing-item-name">{{ pending.layer.name }}</span>
              </div>
            </div>

            <div class="vt-timing-options" role="radiogroup" aria-label="Display duration">
              <button
                type="button"
                class="vt-timing-option"
                [class.is-active]="layerPlacementScope() === 'entire'"
                [attr.aria-checked]="layerPlacementScope() === 'entire'"
                role="radio"
                (click)="layerPlacementScope.set('entire')"
              >
                <ts-icon name="film" [size]="16" />
                <span class="vt-timing-option-copy">
                  <strong>
                    {{
                      state.sequenceClips().length > 1
                        ? 'Entire video (all ' + state.sequenceClips().length + ' clips)'
                        : 'Entire video'
                    }}
                  </strong>
                  <small>
                    {{
                      state.sequenceClips().length > 1
                        ? 'Applies across every clip in your sequence'
                        : 'Visible from ' + formatClock(state.trimStart()) + ' to ' + formatClock(state.trimEnd() || state.videoMeta().duration)
                    }}
                  </small>
                </span>
              </button>

              @if (state.sequenceClips().length > 1) {
                <button
                  type="button"
                  class="vt-timing-option"
                  [class.is-active]="layerPlacementScope() === 'clip'"
                  [attr.aria-checked]="layerPlacementScope() === 'clip'"
                  role="radio"
                  (click)="layerPlacementScope.set('clip')"
                >
                  <ts-icon name="scissors" [size]="16" />
                  <span class="vt-timing-option-copy">
                    <strong>This clip only</strong>
                    <small>
                      Visible from {{ formatClock(state.trimStart()) }} to {{ formatClock(state.trimEnd() || state.videoMeta().duration) }}
                    </small>
                  </span>
                </button>
              }

              <button
                type="button"
                class="vt-timing-option"
                [class.is-active]="layerPlacementScope() === 'range'"
                [attr.aria-checked]="layerPlacementScope() === 'range'"
                role="radio"
                (click)="onSelectCustomLayerRange()"
              >
                <ts-icon name="clock" [size]="16" />
                <span class="vt-timing-option-copy">
                  <strong>Specific time range</strong>
                  <small>Show only between a custom start and end time</small>
                </span>
              </button>
            </div>

            @if (layerPlacementScope() === 'range') {
              <div class="vt-timing-range-panel">
                <div class="vt-timing-range-fields">
                  <label class="vt-timing-field">
                    <span>Start (s)</span>
                    <input
                      type="number"
                      class="vt-timing-num-input"
                      step="0.1"
                      [min]="state.trimStart()"
                      [max]="maxLayerRangeEnd()"
                      [value]="layerPlacementStart()"
                      (input)="onLayerStartInput($event)"
                    />
                  </label>
                  <label class="vt-timing-field">
                    <span>End (s)</span>
                    <input
                      type="number"
                      class="vt-timing-num-input"
                      step="0.1"
                      [min]="state.trimStart()"
                      [max]="maxLayerRangeEnd()"
                      [value]="layerPlacementEnd()"
                      (input)="onLayerEndInput($event)"
                    />
                  </label>
                </div>
                <div class="vt-timing-range-meta">
                  <span>
                    {{ formatClock(layerPlacementStart()) }} – {{ formatClock(layerPlacementEnd()) }}
                    · {{ formatRangeDuration(layerPlacementEnd() - layerPlacementStart()) }}
                  </span>
                  <button
                    type="button"
                    class="vt-timing-playhead-btn"
                    (click)="onSetLayerStartFromPlayhead()"
                  >
                    Use playhead ({{ formatClock(currentTime()) }})
                  </button>
                </div>
                @if (layerPlacementError(); as rangeErr) {
                  <p class="vt-timing-error" role="alert">{{ rangeErr }}</p>
                }
              </div>
            }

            <div class="vt-confirm-actions">
              <button type="button" hlmBtn variant="outline" size="sm" (click)="onCancelLayerPlacement()">
                Cancel
              </button>
              <button
                type="button"
                hlmBtn
                variant="default"
                size="sm"
                [disabled]="layerPlacementScope() === 'range' && !!layerPlacementError()"
                (click)="onConfirmLayerPlacement()"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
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
        overflow-y: auto;
        scrollbar-width: thin;
        scrollbar-color: var(--border-strong) transparent;
      }

      .vt-preview-rail-row {
        display: flex;
        flex: 1 1 0%;
        min-height: 228px;
        gap: var(--ts-space-8, 8px);
        align-items: stretch;
      }

      .vt-preview-stage-col {
        display: flex;
        flex-direction: column;
        flex: 1 1 0%;
        min-width: 0;
        min-height: 0;
      }

      .vt-icon-rail {
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 4px;
        border-radius: 12px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
        align-items: center;
        align-self: flex-start;
        height: fit-content;
        max-height: 100%;
        overflow-y: auto;
        scrollbar-width: none;
        flex-shrink: 0;
      }

      .vt-icon-rail::-webkit-scrollbar {
        display: none;
      }

      .vt-icon-rail.is-dense {
        gap: 2px;
        padding: 4px;
      }

      .vt-rail-btn {
        width: 32px;
        height: 32px;
        border-radius: 8px;
        border: 1px solid transparent;
        background: transparent;
        color: var(--text-2);
        display: grid;
        place-items: center;
        cursor: pointer;
        flex-shrink: 0;
        transition: all 140ms ease;
      }

      .vt-icon-rail.is-dense .vt-rail-btn {
        width: 28px;
        height: 28px;
      }

      .vt-rail-btn:hover {
        background: var(--surface);
        color: var(--text);
        border-color: var(--border-subtle);
      }

      .vt-rail-btn.is-active {
        background: var(--accent-soft);
        color: var(--accent);
        border-color: var(--accent);
      }

      @media (max-width: 960px) {
        .vt-preview-rail-row.has-rail {
          flex-direction: column;
        }

        .vt-icon-rail {
          flex-direction: row;
          flex-wrap: wrap;
          justify-content: center;
          align-self: stretch;
          width: 100%;
          padding: 4px 8px;
        }
      }

      .vt-controls-card {
        padding: 0;
        gap: 0;
        height: 100%;
        overflow: hidden;
      }

      .vt-controls-scroll {
        flex: 1 1 0%;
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
          height: max(560px, calc(100dvh - 104px));
        }

        .vt-editor-grid {
          flex: 1 1 0%;
          min-height: 560px;
          grid-template-rows: minmax(0, 1fr);
          align-items: stretch;
        }

        .vt-preview-card,
        .vt-controls-card {
          height: 100%;
          min-height: 0;
          align-self: stretch;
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

      .vt-rename-edit-wrap {
        display: inline-flex;
        align-items: center;
        flex: 1 1 200px;
        min-width: 160px;
        max-width: 340px;
        height: 30px;
        border-radius: 8px;
        border: 1px solid var(--tool-accent, var(--accent, #2563EB));
        background: var(--surface);
        overflow: hidden;
      }

      .vt-rename-input {
        flex: 1 1 auto;
        min-width: 0;
        height: 100%;
        padding: 0 var(--ts-space-8, 8px);
        border: 0;
        background: transparent;
        color: var(--text);
        font-size: var(--ts-type-body-size, 14px);
        font-weight: 600;
        outline: none;
      }

      .vt-rename-ext {
        padding: 0 9px 0 6px;
        height: 100%;
        display: inline-flex;
        align-items: center;
        font-size: var(--ts-type-caption-size, 12px);
        font-weight: 600;
        color: var(--text-3);
        background: var(--bg-surface-subtle);
        border-left: 1px solid var(--border-subtle);
        user-select: none;
        flex-shrink: 0;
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

      .vt-confirm-backdrop {
        position: fixed;
        inset: 0;
        z-index: 60;
        display: grid;
        place-items: center;
        padding: 16px;
        background: rgba(10, 14, 23, 0.56);
        backdrop-filter: blur(4px);
      }

      .vt-confirm-dialog {
        width: min(440px, 100%);
        border-radius: 14px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text);
        padding: 18px 20px;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.28);
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .vt-confirm-head {
        display: flex;
        align-items: center;
        gap: 10px;
        color: var(--accent, #2563eb);
      }

      .vt-confirm-title {
        margin: 0;
        font-size: 15px;
        font-weight: 700;
        color: var(--text);
      }

      .vt-confirm-desc {
        margin: 0;
        font-size: 13px;
        line-height: 1.45;
        color: var(--text-2);
      }

      .vt-confirm-actions {
        display: flex;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 8px;
        padding-top: 4px;
      }

      .vt-film-plus-btn-icon {
        display: inline-flex;
        align-items: center;
        gap: 1px;
      }

      .vt-timing-dialog {
        width: min(460px, 100%);
        gap: 14px;
      }

      .vt-timing-head {
        align-items: center;
        gap: 12px;
      }

      .vt-timing-head-copy {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .vt-timing-item-name {
        font-size: 12px;
        color: var(--text-2);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .vt-timing-thumb {
        width: 40px;
        height: 40px;
        border-radius: 8px;
        object-fit: cover;
        flex-shrink: 0;
        border: 1px solid var(--border);
        background: var(--surface-2);
      }

      .vt-timing-options {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .vt-timing-option {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        text-align: left;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: var(--surface-2, var(--bg));
        color: var(--text);
        cursor: pointer;
        transition: border-color 140ms ease, background 140ms ease, box-shadow 140ms ease;
      }

      .vt-timing-option:hover {
        border-color: var(--border-strong);
      }

      .vt-timing-option.is-active {
        border-color: var(--accent, #2563eb);
        background: color-mix(in srgb, var(--accent, #2563eb) 10%, var(--surface));
        box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent, #2563eb) 28%, transparent);
      }

      .vt-timing-option ts-icon {
        color: var(--text-2);
        flex-shrink: 0;
      }

      .vt-timing-option.is-active ts-icon {
        color: var(--accent, #2563eb);
      }

      .vt-timing-option-copy {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }

      .vt-timing-option-copy strong {
        font-size: 13px;
        font-weight: 600;
        color: var(--text);
      }

      .vt-timing-option-copy small {
        font-size: 12px;
        color: var(--text-2);
      }

      .vt-timing-range-panel {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 12px;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: var(--surface-2, var(--bg));
      }

      .vt-timing-range-fields {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }

      .vt-timing-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-size: 12px;
        font-weight: 600;
        color: var(--text-2);
      }

      .vt-timing-num-input {
        height: 36px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text);
        font-size: 13px;
        font-variant-numeric: tabular-nums;
      }

      .vt-timing-num-input:focus {
        outline: none;
        border-color: var(--accent, #2563eb);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent, #2563eb) 22%, transparent);
      }

      .vt-timing-range-meta {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        font-size: 12px;
        color: var(--text-2);
        font-variant-numeric: tabular-nums;
      }

      .vt-timing-playhead-btn {
        border: none;
        background: transparent;
        padding: 0;
        color: var(--accent, #2563eb);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-timing-playhead-btn:hover {
        text-decoration: underline;
      }

      .vt-timing-error {
        margin: 0;
        font-size: 12px;
        color: var(--danger, #dc2626);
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

  readonly acceptedExtensionsList = Array.from(ACCEPTED_EDITOR_MEDIA_EXTENSIONS);
  readonly acceptedMimeList = Array.from(ACCEPTED_EDITOR_MEDIA_MIME_TYPES);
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
      return this.editorCopy.exportGifBtn;
    }
    const ed = this.state.videoEditor();
    if (ed.batchExport) return this.editorCopy.exportBatchBtn;
    const fmt = ed.format;
    return fmt === 'mp3' || fmt === 'm4a'
      ? this.editorCopy.exportAudioBtn
      : this.editorCopy.exportVideoBtn;
  });

  readonly gifRailItems: readonly StudioRailItem<GifPanelId>[] = [
    { id: 'text', icon: 'type', label: 'Text' },
    { id: 'stickers', icon: 'smile', label: 'GIF & Emoji' },
    { id: 'annotate', icon: 'pen-tool', label: 'Annotate frame' },
    { id: 'sequence', icon: 'list-video', label: 'Sequence' },
    { id: 'filters', icon: 'blend', label: 'Filters' },
    { id: 'vibe', icon: 'wand-2', label: 'Vibe' },
    { id: 'loop', icon: 'repeat', label: 'Loop' },
    { id: 'crop', icon: 'crop', label: 'Crop' },
    { id: 'layers', icon: 'layers', label: 'Layers' },
  ];

  readonly videoEditorRailItems = computed<readonly StudioRailItem<VideoEditorPanelId>[]>(() => {
    const muted = this.state.videoEditor().mute || this.isMuted();
    return [
      { id: 'trim', icon: 'scissors', label: 'Trim' },
      { id: 'text', icon: 'type', label: 'Text' },
      { id: 'gif-emoji', icon: 'smile', label: 'GIF & Emoji' },
      { id: 'annotate', icon: 'pen-tool', label: 'Annotate frame' },
      { id: 'sequence', icon: 'list-video', label: 'Sequence' },
      { id: 'layers', icon: 'layers', label: 'Layers' },
      { id: 'speed', icon: 'gauge', label: 'Speed' },
      { id: 'crop', icon: 'crop', label: 'Crop and aspect' },
      { id: 'resize', icon: 'maximize-2', label: 'Resize' },
      { id: 'rotate', icon: 'rotate-cw', label: 'Rotate and flip' },
      { id: 'audio', icon: muted ? 'volume-x' : 'volume-2', label: 'Audio' },
      { id: 'format', icon: 'file-video', label: 'Output format' },
      { id: 'loudness', icon: 'audio-waveform', label: 'Loudness' },
    ];
  });

  readonly activeAnnotationToolForPlayer = computed(() => {
    if (this.isGifMaker()) {
      const p = this.state.activeGifPanel();
      if (p === 'crop') return null;
      if (p === 'annotate') return this.state.annotationToolState().tool;
      return this.state.annotations().length > 0 ? 'select' : null;
    }
    const p = this.state.activeVideoEditorPanel();
    if (p === 'crop') return 'crop';
    if (p === 'annotate') return this.state.annotationToolState().tool;
    return this.state.annotations().length > 0 ? 'select' : null;
  });

  readonly studioRailItems = computed<readonly StudioRailItem[]>(() =>
    this.isGifMaker() ? this.gifRailItems : this.videoEditorRailItems()
  );

  readonly activeStudioPanelId = computed<string | null>(() =>
    this.isGifMaker() ? this.state.activeGifPanel() : this.state.activeVideoEditorPanel()
  );

  onToggleStudioPanel(id: string): void {
    if (this.isGifMaker()) {
      this.state.setActiveGifPanel(id as GifPanelId);
    } else {
      this.state.setActiveVideoEditorPanel(id as VideoEditorPanelId);
    }
  }

  readonly customGifCropRatio = computed<number | null>(() => {
    const g = this.state.gif();
    if (g.crop !== 'custom') return null;
    if (g.customCropWidth > 0 && g.customCropHeight > 0) {
      return g.customCropWidth / g.customCropHeight;
    }
    return null;
  });

  readonly sourceMenu = createAnimatedDisclosure(170);
  readonly isSourceMenuOpen = this.sourceMenu.open;
  readonly clipboardSourceHovered = signal(false);
  readonly timelineFrames = signal<string[]>([]);
  readonly timelineHoverPreview = signal<TimelineHoverPreview | null>(null);
  readonly shortcutsOpen = signal(false);
  readonly clipReplaceConfirm = signal<'replace' | 'start-over' | null>(null);
  readonly pendingLayerPlacement = signal<{
    layer: GifLayerItem;
    replacePreset: boolean;
  } | null>(null);
  readonly layerPlacementScope = signal<'entire' | 'clip' | 'range'>('entire');
  readonly layerPlacementStart = signal<number>(0);
  readonly layerPlacementEnd = signal<number>(0);
  readonly maxLayerRangeEnd = computed(() =>
    Number((this.state.trimEnd() || this.state.videoMeta().duration || 0).toFixed(2))
  );
  readonly layerPlacementError = computed<string | null>(() => {
    const minT = this.state.trimStart();
    const maxT = this.maxLayerRangeEnd();
    const s = this.layerPlacementStart();
    const e = this.layerPlacementEnd();
    if (!Number.isFinite(s) || !Number.isFinite(e)) return 'Enter valid start and end times.';
    if (s < minT - 0.01 || e > maxT + 0.01) {
      return `Keep times between ${this.formatClock(minT)} and ${this.formatClock(maxT)}.`;
    }
    if (e - s < 0.2) {
      return 'End time must be at least 0.20 s after start time.';
    }
    return null;
  });
  readonly nextClipBannerText = signal<string | null>(null);
  readonly isEditingFilename = signal(false);
  readonly isEditingResultFilename = signal(false);

  readonly canSplitActiveClip = computed(() => {
    if (this.processing()) return false;
    const dur = this.state.videoMeta().duration;
    const t = this.currentTime();
    const lo = this.state.trimStart();
    const hi = this.state.trimEnd();
    return dur > 0 && t - lo >= 0.2 && hi - t >= 0.2;
  });

  readonly transitionPanelHeading = computed(() => {
    const target = this.state.activeTransitionTarget();
    if (!target || target.kind === 'start') return 'Fade in at start';
    if (target.kind === 'end') return 'Fade out at end';
    const clips = this.state.sequenceClips();
    const li = clips.findIndex((c) => c.id === target.leftClipId);
    const ri = clips.findIndex((c) => c.id === target.rightClipId);
    if (li >= 0 && ri >= 0) return `Clip ${li + 1} to Clip ${ri + 1}`;
    return 'Transition';
  });

  readonly activeTransitionSpec = computed<TransitionSpec>(() => {
    const target = this.state.activeTransitionTarget();
    if (!target || target.kind === 'start') return this.state.startTransition();
    if (target.kind === 'end') return this.state.endTransition();
    return this.state.boundaryTransitions()[buildBoundaryKey(target.leftClipId, target.rightClipId)] ?? {
      type: 'none',
      durationSec: 0.5,
    };
  });

  readonly activeTransitionResolved = computed(() => {
    const target = this.state.activeTransitionTarget();
    const spec = this.activeTransitionSpec();
    const clips = this.state.sequenceClips();
    const activeId = this.state.activeSequenceClipId();
    const clipDur = (c: typeof clips[number] | undefined): number => {
      if (!c) return Math.max(0, this.state.selectedDuration());
      if (c.id === activeId) return Math.max(0, this.state.trimEnd() - this.state.trimStart());
      return Math.max(0, c.trimEnd - c.trimStart);
    };
    if (!target || target.kind === 'start') {
      return resolveEdgeTransitionDuration(spec.durationSec, clipDur(clips[0]));
    }
    if (target.kind === 'end') {
      return resolveEdgeTransitionDuration(spec.durationSec, clipDur(clips[clips.length - 1]));
    }
    const left = clips.find((c) => c.id === target.leftClipId);
    const right = clips.find((c) => c.id === target.rightClipId);
    return resolveBoundaryTransitionDuration(spec.durationSec, clipDur(left), clipDur(right));
  });

  readonly activeTransitionPreviewEffect = computed<{
    type: TransitionType;
    progress: number;
    role: 'in' | 'out';
  } | null>(() => {
    if (this.isGifMaker() || !this.isPlaying()) return null;
    const clips = this.state.sequenceClips();
    const activeId = this.state.activeSequenceClipId();
    const activeIdx = clips.findIndex((c) => c.id === activeId);
    const lo = this.state.trimStart();
    const hi = this.state.trimEnd();
    const dur = Math.max(0, hi - lo);
    const t = this.currentTime();
    if (dur <= 0.05) return null;

    // Start edge transition on Clip 1
    if (activeIdx <= 0) {
      const startSpec = this.state.startTransition();
      if (startSpec.type !== 'none') {
        const res = resolveEdgeTransitionDuration(startSpec.durationSec, dur);
        if (res.effectiveSec > 0.01 && t >= lo && t <= lo + res.effectiveSec) {
          return {
            type: startSpec.type,
            progress: (t - lo) / res.effectiveSec,
            role: 'in',
          };
        }
      }
    }

    // End edge transition on last clip
    if (activeIdx === -1 || activeIdx === clips.length - 1) {
      const endSpec = this.state.endTransition();
      if (endSpec.type !== 'none') {
        const res = resolveEdgeTransitionDuration(endSpec.durationSec, dur);
        if (res.effectiveSec > 0.01 && t >= hi - res.effectiveSec && t <= hi) {
          return {
            type: endSpec.type,
            progress: (t - (hi - res.effectiveSec)) / res.effectiveSec,
            role: 'out',
          };
        }
      }
    }

    // Incoming boundary transition from previous clip
    if (activeIdx > 0) {
      const prev = clips[activeIdx - 1];
      const cur = clips[activeIdx];
      const spec = this.state.boundaryTransitions()[buildBoundaryKey(prev.id, cur.id)];
      if (spec && spec.type !== 'none') {
        const prevDur = Math.max(0, prev.trimEnd - prev.trimStart);
        const res = resolveBoundaryTransitionDuration(spec.durationSec, prevDur, dur);
        if (res.effectiveSec > 0.01 && t >= lo && t <= lo + res.effectiveSec) {
          return {
            type: spec.type,
            progress: (t - lo) / res.effectiveSec,
            role: 'in',
          };
        }
      }
    }

    // Outgoing boundary transition into next clip
    if (activeIdx >= 0 && activeIdx < clips.length - 1) {
      const cur = clips[activeIdx];
      const next = clips[activeIdx + 1];
      const spec = this.state.boundaryTransitions()[buildBoundaryKey(cur.id, next.id)];
      if (spec && spec.type !== 'none') {
        const nextDur = Math.max(0, next.trimEnd - next.trimStart);
        const res = resolveBoundaryTransitionDuration(spec.durationSec, dur, nextDur);
        if (res.effectiveSec > 0.01 && t >= hi - res.effectiveSec && t <= hi) {
          return {
            type: spec.type,
            progress: (t - (hi - res.effectiveSec)) / res.effectiveSec,
            role: 'out',
          };
        }
      }
    }

    return null;
  });

  @ViewChild('fileInput') fileInput?: ElementRef<HTMLInputElement>;
  @ViewChild('sequenceFileInput') sequenceFileInput?: ElementRef<HTMLInputElement>;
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
  private reverseRafId: number | null = null;
  private reverseLastStepMs = 0;
  private imagePlayRafId: number | null = null;
  private imagePlayLastMs = 0;
  private nextClipTimer: ReturnType<typeof setTimeout> | null = null;
  private loadedFileEventEmittedFor: File | null = null;
  private pendingMergeMismatch = false;
  private renameCanceled = false;
  private resultRenameCanceled = false;
  private gifUserPaused = false;
  private pendingSeekAfterClipSwitch: number | null = null;

  readonly activeAppliedCropForPreview = computed(() => {
    const ac = this.state.appliedCrop();
    if (!ac) return null;
    return isAnnotationVisibleAtTime(ac, this.currentTime()) ? ac.rect : null;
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
    this.stopReversePlayback();
    this.stopImagePlayback();
    if (this.nextClipTimer) {
      clearTimeout(this.nextClipTimer);
      this.nextClipTimer = null;
    }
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
    if (this.clipReplaceConfirm()) {
      this.clipReplaceConfirm.set(null);
      return;
    }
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
    if (this.state.selectedGifLayerId()) {
      this.state.selectedGifLayerId.set(null);
    }
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    if (this.pendingLayerPlacement()) {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.onCancelLayerPlacement();
        return;
      }
      if (
        event.key === 'Enter' &&
        (event.target as HTMLElement | null)?.tagName.toLowerCase() !== 'button' &&
        !this.layerPlacementError()
      ) {
        event.preventDefault();
        this.onConfirmLayerPlacement();
        return;
      }
      return;
    }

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
      !event.altKey
    ) {
      const k = event.key.toLowerCase();
      if (k === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          this.performRedo();
        } else {
          this.performUndo();
        }
        return;
      }
      if (k === 'y' && !event.shiftKey) {
        event.preventDefault();
        this.performRedo();
        return;
      }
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
    if (event.key === 'Delete' || event.key === 'Backspace') {
      const layerId = this.state.selectedGifLayerId();
      if (layerId) {
        event.preventDefault();
        this.state.removeGifLayer(layerId);
        return;
      }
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
    } else if (key === 'j') {
      event.preventDefault();
      this.stepTimelineByDelta(-1);
    } else if (key === 'l') {
      event.preventDefault();
      this.stepTimelineByDelta(1);
    } else if (key === 's') {
      event.preventDefault();
      this.onSplitActiveClip();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.videoEl?.pause();
      const stepFps = this.isGifMaker() ? this.state.gif().fps : 30;
      const delta = (event.shiftKey ? 1 : 1 / stepFps) * (event.key === 'ArrowRight' ? 1 : -1);
      this.stepTimelineByDelta(delta);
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

  openSequenceFilePicker(): void {
    const el = this.sequenceFileInput?.nativeElement;
    if (el) {
      el.value = '';
      el.click();
    }
  }

  requestReplaceVideo(): void {
    if (this.processing()) return;
    if (this.state.screen() === 'editor' && this.state.file()) {
      this.clipReplaceConfirm.set('replace');
      return;
    }
    this.openFilePicker();
  }

  requestStartOver(): void {
    if (this.processing()) return;
    if (this.state.screen() === 'editor' && this.state.file()) {
      this.clipReplaceConfirm.set('start-over');
      return;
    }
    this.startOver();
  }

  onConfirmReplace(mode: 'replace' | 'start-over'): void {
    this.clipReplaceConfirm.set(null);
    if (mode === 'replace') {
      this.openFilePicker();
    } else {
      this.startOver();
    }
  }

  onConfirmAddToSequence(): void {
    this.clipReplaceConfirm.set(null);
    if (this.isGifMaker()) {
      this.state.setActiveGifPanel('sequence');
    } else {
      this.state.setActiveVideoEditorPanel('sequence');
    }
    this.openSequenceFilePicker();
  }

  async onSequenceFileInputChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    for (const file of files) {
      await this.addSingleClipToSequence(file);
    }
  }

  async addSingleClipToSequence(file: File): Promise<void> {
    const check = validateEditorMediaFile(file);
    if (!check.valid) {
      this.notifyError(
        check.title ?? 'Invalid file',
        check.message ?? 'Choose a supported MP4, MOV, WebM video or PNG, JPG, WebP image.',
        { file: file.name, type: file.type, size: file.size }
      );
      return;
    }
    const kind: MediaSourceKind = check.mediaKind ?? 'video';
    const url = URL.createObjectURL(file);
    this.stopReversePlayback();
    this.stopImagePlayback();
    this.isPlaying.set(false);
    this.gifUserPaused = false;
    this.thumbRunId += 1;
    this.timelineFrames.set([]);
    this.currentTime.set(0);

    if (kind === 'image') {
      const dims = await probeImageDimensionsFromUrl(url);
      const id = this.state.addClipToSequence(file, url, {
        mediaKind: 'image',
        initialMeta: {
          duration: IMAGE_DEFAULT_CLIP_SECONDS,
          width: dims.width,
          height: dims.height,
        },
      });
      const imgFrames = Array.from({ length: 6 }, () => url);
      this.state.updateSequenceClipThumbnails(id, imgFrames);
      this.timelineFrames.set(imgFrames);
      return;
    }

    const meta = await probeClipMetadata(file);
    const id = this.state.addClipToSequence(file, url, {
      mediaKind: 'video',
      initialMeta: {
        duration: meta.duration,
        width: meta.width,
        height: meta.height,
      },
    });
    if (meta.duration > 0) {
      void this.extractTimelineThumbnails(url, meta.duration, meta.width, meta.height, 10, id);
    }
  }

  onTimelineHoverPreview(hp: TimelineHoverPreview | null): void {
    if (this.isPlaying() || this.processing()) {
      if (this.timelineHoverPreview() !== null) {
        this.timelineHoverPreview.set(null);
      }
      return;
    }
    this.timelineHoverPreview.set(hp);
  }

  onOpenBoundaryTransition(ev: { leftClipId: string; rightClipId: string }): void {
    this.state.activeTransitionTarget.set({
      kind: 'boundary',
      leftClipId: ev.leftClipId,
      rightClipId: ev.rightClipId,
    });
    this.state.setActiveVideoEditorPanel('transitions');
  }

  onOpenEdgeTransition(kind: 'start' | 'end'): void {
    this.state.activeTransitionTarget.set({ kind });
    this.state.setActiveVideoEditorPanel('transitions');
  }

  onActiveTransitionChange(patch: Partial<TransitionSpec>): void {
    const target = this.state.activeTransitionTarget();
    if (!target || target.kind === 'start') {
      this.state.setStartTransition(patch);
      return;
    }
    if (target.kind === 'end') {
      this.state.setEndTransition(patch);
      return;
    }
    this.state.setBoundaryTransition(target.leftClipId, target.rightClipId, patch);
  }

  onSelectSequenceLayerItem(ev: {
    clipId: string;
    source: 'layer' | 'annotation';
    itemId: string;
    startTime: number;
  }): void {
    const applySel = () => {
      if (ev.source === 'layer') {
        this.state.selectedAnnotationId.set(null);
        this.state.selectedGifLayerId.set(ev.itemId);
      } else {
        this.state.selectedGifLayerId.set(null);
        this.state.selectedAnnotationId.set(ev.itemId);
      }
      this.seekTo(ev.startTime);
    };
    if (this.state.activeSequenceClipId() !== ev.clipId) {
      this.pendingSeekAfterClipSwitch = ev.startTime;
      this.onSelectSequenceClip(ev.clipId);
      setTimeout(applySel, 30);
    } else {
      applySel();
    }
  }

  onGlobalSeek(ev: { clipId: string; localTime: number }): void {
    this.timelineHoverPreview.set(null);
    if (this.state.activeSequenceClipId() !== ev.clipId) {
      this.pendingSeekAfterClipSwitch = ev.localTime;
      this.onSelectSequenceClip(ev.clipId);
      if (this.state.sourceKind() === 'image') {
        this.currentTime.set(ev.localTime);
        this.pendingSeekAfterClipSwitch = null;
      }
    } else {
      this.seekTo(ev.localTime);
    }
  }

  onSplitActiveClip(): void {
    if (!this.canSplitActiveClip()) return;
    this.stopReversePlayback();
    this.stopImagePlayback();
    if (this.videoEl && !this.videoEl.paused) {
      this.videoEl.pause();
    }
    this.isPlaying.set(false);
    this.timelineHoverPreview.set(null);
    const nextEntry = this.state.splitActiveSequenceClip(this.currentTime());
    if (!nextEntry) return;
    this.pendingSeekAfterClipSwitch = nextEntry.trimStart;
    this.currentTime.set(nextEntry.trimStart);
    if (nextEntry.thumbnails && nextEntry.thumbnails.length > 0) {
      this.timelineFrames.set([...nextEntry.thumbnails]);
    }
    if (this.videoEl && nextEntry.sourceKind === 'video' && this.videoEl.readyState >= 1) {
      this.videoEl.currentTime = nextEntry.trimStart;
    }
  }

  stepTimelineByDelta(deltaSeconds: number): void {
    const seqClips = this.state.sequenceClips();
    if (seqClips.length <= 1) {
      this.seekTo((this.videoEl?.currentTime ?? this.currentTime()) + deltaSeconds);
      return;
    }
    this.state.flushActiveClipToSequence();
    const updatedClips = this.state.sequenceClips();
    const activeId = this.state.activeSequenceClipId();
    const segs: { clipId: string; tStart: number; tEnd: number; segStart: number; segEnd: number }[] = [];
    let cursor = 0;
    for (const c of updatedClips) {
      const segDur = Math.max(0.2, c.trimEnd - c.trimStart);
      segs.push({
        clipId: c.id,
        tStart: c.trimStart,
        tEnd: c.trimEnd,
        segStart: cursor,
        segEnd: cursor + segDur,
      });
      cursor += segDur;
    }
    const activeSeg = segs.find((s) => s.clipId === activeId) ?? segs[0];
    if (!activeSeg) return;
    const localCur = this.videoEl?.currentTime ?? this.currentTime();
    const globalCur = activeSeg.segStart + clamp(localCur - activeSeg.tStart, 0, activeSeg.tEnd - activeSeg.tStart);
    const nextGlobal = clamp(globalCur + deltaSeconds, 0, cursor);
    const targetSeg = segs.find((s) => nextGlobal >= s.segStart && nextGlobal <= s.segEnd) ?? segs[segs.length - 1];
    const targetLocal = clamp(targetSeg.tStart + (nextGlobal - targetSeg.segStart), targetSeg.tStart, targetSeg.tEnd);
    this.onGlobalSeek({ clipId: targetSeg.clipId, localTime: targetLocal });
  }

  onSelectSequenceClip(id: string): void {
    this.stopReversePlayback();
    this.stopImagePlayback();
    if (this.videoEl && !this.videoEl.paused) {
      this.videoEl.pause();
    }
    this.isPlaying.set(false);
    this.nextClipBannerText.set(null);
    this.timelineHoverPreview.set(null);
    const entry = this.state.selectSequenceClip(id);
    if (!entry) return;
    const targetTime = this.pendingSeekAfterClipSwitch ?? entry.trimStart;
    this.currentTime.set(targetTime);
    this.thumbRunId += 1;
    if (entry.thumbnails && entry.thumbnails.length > 0) {
      this.timelineFrames.set([...entry.thumbnails]);
      return;
    }
    this.timelineFrames.set([]);
    if (entry.sourceKind === 'image') {
      const imgFrames = Array.from({ length: 6 }, () => entry.url);
      this.state.updateSequenceClipThumbnails(entry.id, imgFrames);
      this.timelineFrames.set(imgFrames);
    } else if (entry.meta.duration > 0) {
      void this.extractTimelineThumbnails(
        entry.url,
        entry.meta.duration,
        entry.meta.width,
        entry.meta.height,
        10,
        entry.id
      );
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
          multiple: true,
        });
        if (files.length > 0) {
          void this.onDropZoneAccepted(files);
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
        multiple: true,
      });
      if (files.length > 0) {
        void this.onDropZoneAccepted(files);
      }
      return;
    }
    if (source === 'drive' && this.isGoogleDriveConfigured && this.cloudGoogleDrive) {
      const files = await this.cloudGoogleDrive.openImportPicker({
        title: copy.importDriveTitle,
        acceptExtensions: this.acceptedExtensionsList,
        multiple: true,
      });
      if (files.length > 0) {
        void this.onDropZoneAccepted(files);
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
        multiple: true,
        accountId: account.id,
      });
      if (files.length > 0) {
        void this.onDropZoneAccepted(files);
      }
    } else if (source === 'dropbox' && this.isDropboxConfigured && this.cloudDropbox) {
      const files = await this.cloudDropbox.openImportPicker({
        title: copy.importDropboxTitle,
        acceptExtensions: this.acceptedExtensionsList,
        multiple: true,
        accountId: account.id,
      });
      if (files.length > 0) {
        void this.onDropZoneAccepted(files);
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
      const collected: File[] = [];
      for (const item of items) {
        for (const type of item.types) {
          const mediaType = type.startsWith('web ') ? type.slice(4) : type;
          if (mediaType.startsWith('video/') || mediaType.startsWith('image/')) {
            const blob = await item.getType(type);
            const ext = mediaType.split('/')[1]?.replace('jpeg', 'jpg') || 'mp4';
            collected.push(
              new File([blob], `clipboard-${Date.now()}-${collected.length}.${ext}`, {
                type: mediaType,
              })
            );
          }
        }
      }
      if (collected.length > 0) {
        await this.onDropZoneAccepted(collected);
        return;
      }
      this.openFilePicker();
    } catch {
      this.openFilePicker();
    }
  }

  onFileInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 1) {
      this.handleFileSelect(files[0]);
    } else if (files.length > 1) {
      void this.onDropZoneAccepted(files);
    }
  }

  async onDropZoneAccepted(files: File[]): Promise<void> {
    if (this.processing() || files.length === 0) return;
    if (this.state.screen() !== 'editor' && files.length > 1) {
      const first = files[0];
      const check0 = validateEditorMediaFile(first);
      if (!check0.valid) {
        this.notifyError(
          check0.title ?? 'Invalid file',
          check0.message ?? 'Please choose an MP4, MOV, WebM video or PNG, JPG, WebP image.',
          { file: first.name, type: first.type, size: first.size }
        );
        return;
      }
      const url0 = URL.createObjectURL(first);
      if (check0.mediaKind === 'image') {
        const dims = await probeImageDimensionsFromUrl(url0);
        this.state.setFile(first, url0, {
          mediaKind: 'image',
          initialMeta: { duration: IMAGE_DEFAULT_CLIP_SECONDS, width: dims.width, height: dims.height },
        });
        const imgFrames = Array.from({ length: 6 }, () => url0);
        this.timelineFrames.set(imgFrames);
        const seqId0 = this.state.activeSequenceClipId();
        if (seqId0) {
          this.state.updateSequenceClipThumbnails(seqId0, imgFrames);
        }
      } else {
        const meta0 = await probeClipMetadata(first);
        const durCheck0 = validateDuration(meta0.duration);
        if (!durCheck0.valid) {
          URL.revokeObjectURL(url0);
          this.notifyError(
            durCheck0.title ?? 'Video is too long',
            durCheck0.message ?? 'Maximum 3 minutes per file.',
            { file: first.name, duration: meta0.duration }
          );
          return;
        }
        this.state.setFile(first, url0, {
          mediaKind: 'video',
          initialMeta: meta0,
        });
        const seqId0 = this.state.activeSequenceClipId();
        if (seqId0 && meta0.duration > 0) {
          void this.extractTimelineThumbnails(url0, meta0.duration, meta0.width, meta0.height, 10, seqId0);
        }
      }
      for (let i = 1; i < files.length; i += 1) {
        await this.addSingleClipToSequence(files[i]);
      }
      if (this.isGifMaker()) {
        this.state.setActiveGifPanel('sequence');
      } else {
        this.state.setActiveVideoEditorPanel('sequence');
      }
      return;
    }
    if (
      this.state.screen() === 'editor' &&
      (this.activeStudioPanelId() === 'sequence' || files.length > 1)
    ) {
      if (this.isGifMaker()) {
        this.state.setActiveGifPanel('sequence');
      } else {
        this.state.setActiveVideoEditorPanel('sequence');
      }
      for (const file of files) {
        await this.addSingleClipToSequence(file);
      }
      return;
    }
    this.handleFileSelect(files[0]);
  }

  onDropZoneRejected(rejected: DropZoneRejectedFile[]): void {
    if (!rejected.length) return;
    const first = rejected[0];
    const check = validateEditorMediaFile(first.file);
    this.notifyError(
      check.title ?? 'Unsupported file',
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
    const check = validateEditorMediaFile(file);
    if (!check.valid) {
      this.notifyError(
        check.title ?? 'Invalid file',
        check.message ?? 'Please choose an MP4, MOV, WebM video or PNG, JPG, WebP image.',
        { file: file.name, type: file.type, size: file.size }
      );
      return;
    }
    this.thumbRunId += 1;
    this.stopReversePlayback();
    this.stopImagePlayback();
    this.nextClipBannerText.set(null);
    this.timelineFrames.set([]);
    this.loadedFileEventEmittedFor = null;
    this.pendingMergeMismatch = false;
    const url = URL.createObjectURL(file);
    this.currentTime.set(0);
    this.isPlaying.set(false);
    this.gifUserPaused = false;
    const kind: MediaSourceKind = check.mediaKind ?? 'video';

    if (kind === 'image') {
      this.state.setFile(file, url, {
        mediaKind: 'image',
        initialMeta: { duration: IMAGE_DEFAULT_CLIP_SECONDS, width: 1280, height: 720 },
      });
      const imgFrames = Array.from({ length: 6 }, () => url);
      this.timelineFrames.set(imgFrames);
      const seqId = this.state.activeSequenceClipId();
      if (seqId) {
        this.state.updateSequenceClipThumbnails(seqId, imgFrames);
      }
      void probeImageDimensionsFromUrl(url).then((dims) => {
        if (this.state.file() !== file) return;
        this.state.setVideoMeta({
          duration: IMAGE_DEFAULT_CLIP_SECONDS,
          width: dims.width,
          height: dims.height,
        });
      });
      return;
    }

    this.state.setFile(file, url, { mediaKind: 'video' });
  }

  fileMetaText(): string {
    const file = this.state.file();
    if (!file) return '';
    const meta = this.state.videoMeta();
    const dims = meta.width > 0 && meta.height > 0 ? `${meta.width}×${meta.height} · ` : '';
    const dur = meta.duration > 0 ? ` · ${formatTime(meta.duration)}` : '';
    return `${dims}${formatBytes(file.size)}${dur}`;
  }

  filenameBase(name: string): string {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(0, dot) : name;
  }

  filenameExt(name: string): string {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot) : '';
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
      el.value = this.filenameBase(this.state.displayFilename());
    }
    this.isEditingFilename.set(false);
  }

  commitFilenameEdit(rawBase: string): void {
    const canceled = this.renameCanceled;
    this.renameCanceled = false;
    this.isEditingFilename.set(false);
    if (canceled) return;
    const cleanBase = rawBase.replace(/[\\/:*?"<>|]/g, '').trim();
    if (!cleanBase) return;
    const ext = this.filenameExt(this.state.displayFilename());
    this.state.renameFile(`${cleanBase}${ext}`);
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
      el.value = this.filenameBase(out.filename);
    }
    this.isEditingResultFilename.set(false);
  }

  commitResultFilenameEdit(rawBase: string): void {
    const canceled = this.resultRenameCanceled;
    this.resultRenameCanceled = false;
    this.isEditingResultFilename.set(false);
    if (canceled) return;
    const out = this.state.output();
    if (!out) return;
    const cleanBase = rawBase.replace(/[\\/:*?"<>|]/g, '').trim();
    if (!cleanBase) return;
    const ext = this.filenameExt(out.filename);
    this.state.renameOutput(`${cleanBase}${ext}`);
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
    const file = this.state.file();
    if (!file) return;
    if (this.state.sourceKind() === 'image') {
      this.state.setHasAudioTrack(false);
      if (this.loadedFileEventEmittedFor !== file) {
        this.loadedFileEventEmittedFor = file;
        this.toolEvents.emitFileLoaded(this.toolId(), {
          type: file.type || 'image/png',
          size: file.size,
          duration: this.state.videoMeta().duration || IMAGE_DEFAULT_CLIP_SECONDS,
          'has-audio': false,
        });
      }
      if (this.isGifMaker()) {
        this.startImagePlayback();
      }
      return;
    }

    const v = this.videoEl;
    const src = this.state.sourceUrl();
    if (!v) return;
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
    this.state.setVideoMeta(
      {
        duration: v.duration,
        width: w,
        height: h,
      },
      true
    );
    const savedStart = this.state.trimStart();
    const targetInitialTime = this.pendingSeekAfterClipSwitch ?? (savedStart > 0.02 ? savedStart : 0);
    this.pendingSeekAfterClipSwitch = null;
    if (targetInitialTime > 0.02 && targetInitialTime <= v.duration) {
      v.currentTime = targetInitialTime;
      this.currentTime.set(targetInitialTime);
    }
    if (src && v.duration > 0) {
      void this.extractTimelineThumbnails(
        src,
        v.duration,
        w,
        h,
        10,
        this.state.activeSequenceClipId() ?? undefined
      );
    }
    if (this.isGifMaker()) {
      this.startGifLoopPlayback(true);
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
    frameCount = 10,
    sequenceClipId?: string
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
        if (sequenceClipId) {
          this.state.updateSequenceClipThumbnails(sequenceClipId, frames);
        }
      }
    } catch {
      // Non-critical visual enhancement; keep empty track on decode failure.
    } finally {
      cleanup();
    }
  }

  onTimeUpdate(): void {
    if (this.state.sourceKind() === 'image') return;
    const v = this.videoEl;
    if (!v) return;
    const start = this.state.trimStart();
    const end = this.state.trimEnd();
    const seqClips = this.state.sequenceClips();
    const activeIdx = seqClips.findIndex((c) => c.id === this.state.activeSequenceClipId());
    const hasNextInSeq = seqClips.length > 1 && activeIdx >= 0 && activeIdx < seqClips.length - 1;

    if (hasNextInSeq && !v.paused && end > 0 && v.currentTime >= end - 0.04) {
      v.pause();
      v.currentTime = end;
      this.currentTime.set(end);
      this.advanceToNextSequenceClip(seqClips[activeIdx + 1]);
      return;
    }

    if (this.isGifMaker()) {
      if (this.state.gif().direction !== 'reverse' && !v.paused && end > 0 && v.currentTime >= end - 0.04) {
        if (this.state.gif().playOnce) {
          v.pause();
          v.currentTime = end;
          this.gifUserPaused = true;
          this.isPlaying.set(false);
        } else if (seqClips.length > 1) {
          v.pause();
          this.advanceToNextSequenceClip(seqClips[0]);
        } else {
          v.currentTime = start;
        }
      }
      this.currentTime.set(v.currentTime);
      return;
    }
    if (!v.paused && end > 0 && v.currentTime >= end) {
      v.pause();
      v.currentTime = end;
      this.isPlaying.set(false);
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

  onVideoEnded(): void {
    const seqClips = this.state.sequenceClips();
    const activeIdx = seqClips.findIndex((c) => c.id === this.state.activeSequenceClipId());
    if (seqClips.length > 1 && activeIdx >= 0 && activeIdx < seqClips.length - 1) {
      this.advanceToNextSequenceClip(seqClips[activeIdx + 1]);
      return;
    }
    if (!this.isGifMaker()) {
      this.isPlaying.set(false);
      return;
    }
    if (this.state.gif().playOnce) {
      this.gifUserPaused = true;
      this.isPlaying.set(false);
      return;
    }
    if (seqClips.length > 1) {
      this.advanceToNextSequenceClip(seqClips[0]);
      return;
    }
    if (!this.gifUserPaused) {
      this.startGifLoopPlayback(true);
    }
  }

  private advanceToNextSequenceClip(nextClip: import('../services/video-trimmer-state.service').SequenceClipEntry): void {
    if (this.nextClipTimer) {
      clearTimeout(this.nextClipTimer);
    }
    this.stopReversePlayback();
    this.stopImagePlayback();
    this.isPlaying.set(false);
    this.nextClipBannerText.set(nextClip.name);

    this.nextClipTimer = setTimeout(() => {
      this.nextClipTimer = null;
      this.nextClipBannerText.set(null);
      this.onSelectSequenceClip(nextClip.id);
      setTimeout(() => {
        if (this.state.sourceKind() === 'image') {
          this.startImagePlayback();
        } else if (this.isGifMaker()) {
          this.startGifLoopPlayback(true);
        } else if (this.videoEl) {
          const v = this.videoEl;
          v.currentTime = this.state.trimStart();
          v.playbackRate = this.state.videoEditor().speed;
          this.isPlaying.set(true);
          void v.play().catch(() => { });
        }
      }, 60);
    }, 550);
  }

  togglePlayPause(): void {
    const dur = this.state.videoMeta().duration;
    if (dur <= 0) return;

    if (this.state.sourceKind() === 'image') {
      if (this.isPlaying()) {
        this.gifUserPaused = true;
        this.stopImagePlayback();
        this.isPlaying.set(false);
      } else {
        this.gifUserPaused = false;
        this.startImagePlayback();
      }
      return;
    }

    const v = this.videoEl;
    if (!v) return;

    if (this.isGifMaker()) {
      if (this.isPlaying() || !v.paused || this.reverseRafId !== null) {
        this.gifUserPaused = true;
        this.stopReversePlayback();
        v.pause();
        this.isPlaying.set(false);
      } else {
        this.timelineHoverPreview.set(null);
        this.gifUserPaused = false;
        this.startGifLoopPlayback(false);
      }
      return;
    }

    if (v.paused) {
      this.timelineHoverPreview.set(null);
      const start = this.state.trimStart();
      const end = this.state.trimEnd();
      if (v.currentTime < start || v.currentTime >= end - 0.04) {
        v.currentTime = start;
        this.currentTime.set(start);
      }
      v.playbackRate = this.state.videoEditor().speed;
      void v.play().catch(() => { });
    } else {
      v.pause();
    }
  }

  private startImagePlayback(): void {
    this.stopImagePlayback();
    if (typeof requestAnimationFrame === 'undefined') return;
    const lo = this.state.trimStart();
    const hi = this.state.trimEnd() || this.state.videoMeta().duration || IMAGE_DEFAULT_CLIP_SECONDS;
    if (this.currentTime() < lo || this.currentTime() >= hi - 0.02) {
      this.currentTime.set(lo);
    }
    this.isPlaying.set(true);
    this.imagePlayLastMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const step = (nowMs: number) => {
      if (this.state.sourceKind() !== 'image' || !this.isPlaying()) {
        this.imagePlayRafId = null;
        return;
      }
      const elapsedSec = Math.min(0.1, Math.max(0, (nowMs - this.imagePlayLastMs) / 1000));
      this.imagePlayLastMs = nowMs;
      const rate = this.isGifMaker() ? (this.state.gif().speed || 1) : this.state.videoEditor().speed;
      const loCur = this.state.trimStart();
      const hiCur = this.state.trimEnd() || this.state.videoMeta().duration || IMAGE_DEFAULT_CLIP_SECONDS;
      const nextT = this.currentTime() + elapsedSec * Math.max(0.25, rate);
      if (nextT >= hiCur) {
        const seqClips = this.state.sequenceClips();
        const activeIdx = seqClips.findIndex((c) => c.id === this.state.activeSequenceClipId());
        if (seqClips.length > 1 && activeIdx >= 0 && activeIdx < seqClips.length - 1) {
          this.currentTime.set(hiCur);
          this.stopImagePlayback();
          this.advanceToNextSequenceClip(seqClips[activeIdx + 1]);
          return;
        }
        if (this.isGifMaker() && !this.state.gif().playOnce) {
          if (seqClips.length > 1) {
            this.stopImagePlayback();
            this.advanceToNextSequenceClip(seqClips[0]);
            return;
          }
          this.currentTime.set(loCur);
        } else {
          this.currentTime.set(loCur);
          this.stopImagePlayback();
          this.isPlaying.set(false);
          return;
        }
      } else {
        this.currentTime.set(nextT);
      }
      this.imagePlayRafId = requestAnimationFrame(step);
    };

    this.imagePlayRafId = requestAnimationFrame(step);
  }

  private stopImagePlayback(): void {
    if (this.imagePlayRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.imagePlayRafId);
      this.imagePlayRafId = null;
    }
  }

  private startGifLoopPlayback(allowMutedAutoplayFallback: boolean): void {
    const v = this.videoEl;
    const dur = this.state.videoMeta().duration;
    if (!v || dur <= 0) return;
    const start = this.state.trimStart();
    const end = this.state.trimEnd() || dur;
    const g = this.state.gif();

    if (g.direction === 'reverse') {
      v.pause();
      if (v.currentTime <= start + 0.04 || v.currentTime > end) {
        v.currentTime = end;
        this.currentTime.set(end);
      }
      this.startReversePlayback();
      return;
    }

    this.stopReversePlayback();
    if (v.currentTime < start || v.currentTime >= end - 0.04) {
      v.currentTime = start;
      this.currentTime.set(start);
    }
    v.playbackRate = g.speed || 1;
    void v.play().catch(() => {
      if (allowMutedAutoplayFallback) {
        this.isMuted.set(true);
        v.muted = true;
        void v.play().catch(() => { });
      }
    });
  }

  private startReversePlayback(): void {
    this.stopReversePlayback();
    const v = this.videoEl;
    if (!v || typeof requestAnimationFrame === 'undefined') return;
    this.isPlaying.set(true);
    this.reverseLastStepMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let virtualTime = clamp(v.currentTime || this.state.trimEnd(), this.state.trimStart(), this.state.trimEnd());

    const tick = (nowMs: number) => {
      if (!this.isGifMaker() || this.state.gif().direction !== 'reverse' || !this.isPlaying()) {
        this.reverseRafId = null;
        return;
      }
      const elapsed = nowMs - this.reverseLastStepMs;
      if (elapsed >= 50) {
        this.reverseLastStepMs = nowMs;
        const lo = this.state.trimStart();
        const hi = this.state.trimEnd() || this.state.videoMeta().duration;
        const rate = Math.max(0.25, this.state.gif().speed || 1);
        virtualTime -= (elapsed / 1000) * rate;
        if (virtualTime <= lo + 0.02) {
          if (this.state.gif().playOnce) {
            v.currentTime = lo;
            this.currentTime.set(lo);
            this.stopReversePlayback();
            this.isPlaying.set(false);
            return;
          }
          virtualTime = hi;
        }
        try {
          v.currentTime = virtualTime;
        } catch {
          // ignore before seekable
        }
        this.currentTime.set(virtualTime);
      }
      this.reverseRafId = requestAnimationFrame(tick);
    };

    this.reverseRafId = requestAnimationFrame(tick);
  }

  private stopReversePlayback(): void {
    if (this.reverseRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.reverseRafId);
      this.reverseRafId = null;
    }
  }

  seekTo(time: number): void {
    const dur = this.state.videoMeta().duration;
    if (dur <= 0) return;
    const clamped = clamp(time, 0, dur);
    if (this.state.sourceKind() === 'video' && this.videoEl) {
      this.videoEl.currentTime = clamped;
    }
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

  formatClock(sec: number): string {
    return formatTime(Math.max(0, sec));
  }

  formatRangeDuration(sec: number): string {
    return `${Math.max(0, sec).toFixed(2)} s`;
  }

  layerPlacementThumb(layer: GifLayerItem): string | null {
    if (layer.externalPreviewUrl) return layer.externalPreviewUrl;
    if (layer.stickerId) {
      const s = getBundledSticker(layer.stickerId);
      return s ? getStickerAssetUrl(s) : null;
    }
    return null;
  }

  layerPlacementHeading(layer: GifLayerItem): string {
    if (layer.kind === 'caption') return 'Where should this caption appear?';
    if (layer.provider === 'giphy') return 'Where should this GIF or sticker appear?';
    return 'Where should this sticker appear?';
  }

  onRequestAddLayer(layer: GifLayerItem, replacePreset = false): void {
    const dur = Math.max(0.2, this.state.videoMeta().duration || 3);
    const lo = clamp(this.state.trimStart(), 0, dur);
    const hi = clamp(this.state.trimEnd() || dur, Math.min(dur, lo + 0.2), dur);
    const defStart = Number(clamp(this.currentTime(), lo, Math.max(lo, hi - 0.2)).toFixed(2));
    const defEnd = Number(clamp(defStart + Math.min(2, hi - lo), defStart + 0.2, hi).toFixed(2));
    this.layerPlacementScope.set('entire');
    this.layerPlacementStart.set(defStart);
    this.layerPlacementEnd.set(Math.max(defStart, defEnd));
    this.pendingLayerPlacement.set({ layer, replacePreset });
  }

  onRequestReactionPreset(presetId: GifReactionPresetId): void {
    const layer = this.state.buildReactionPresetLayer(presetId);
    if (!layer) return;
    this.onRequestAddLayer(layer, true);
  }

  onSelectCustomLayerRange(): void {
    this.layerPlacementScope.set('range');
    const lo = this.state.trimStart();
    const hi = this.maxLayerRangeEnd();
    if (this.layerPlacementEnd() - this.layerPlacementStart() < 0.2) {
      const defStart = Number(clamp(this.currentTime(), lo, Math.max(lo, hi - 0.2)).toFixed(2));
      const defEnd = Number(clamp(defStart + Math.min(2, hi - lo), defStart + 0.2, hi).toFixed(2));
      this.layerPlacementStart.set(defStart);
      this.layerPlacementEnd.set(defEnd);
    }
  }

  onLayerStartInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    this.layerPlacementStart.set(Number.isFinite(val) ? Number(val.toFixed(2)) : 0);
  }

  onLayerEndInput(event: Event): void {
    const val = Number((event.target as HTMLInputElement).value);
    this.layerPlacementEnd.set(Number.isFinite(val) ? Number(val.toFixed(2)) : 0);
  }

  onSetLayerStartFromPlayhead(): void {
    const lo = this.state.trimStart();
    const hi = this.maxLayerRangeEnd();
    const nextStart = Number(clamp(this.currentTime(), lo, Math.max(lo, hi - 0.2)).toFixed(2));
    this.layerPlacementStart.set(nextStart);
    if (this.layerPlacementEnd() - nextStart < 0.2) {
      this.layerPlacementEnd.set(Number(Math.min(hi, nextStart + 2).toFixed(2)));
    }
  }

  onCancelLayerPlacement(): void {
    this.pendingLayerPlacement.set(null);
  }

  onConfirmLayerPlacement(): void {
    const pending = this.pendingLayerPlacement();
    if (!pending) return;
    const scope = this.layerPlacementScope();
    if (scope === 'range' && this.layerPlacementError()) return;

    const dur = Math.max(0.2, this.state.videoMeta().duration || 3);
    const lo = clamp(this.state.trimStart(), 0, dur);
    const hi = clamp(this.state.trimEnd() || dur, Math.min(dur, lo + 0.2), dur);

    if (scope === 'entire') {
      this.state.addGifLayerToAllClips(pending.layer, { replacePreset: pending.replacePreset });
    } else if (scope === 'clip') {
      this.state.addGifLayer(
        {
          ...pending.layer,
          startTime: Number(lo.toFixed(2)),
          endTime: Number(hi.toFixed(2)),
        },
        { replacePreset: pending.replacePreset }
      );
    } else {
      const s = Number(clamp(this.layerPlacementStart(), lo, Math.max(lo, hi - 0.2)).toFixed(2));
      const e = Number(clamp(this.layerPlacementEnd(), Math.min(hi, s + 0.2), hi).toFixed(2));
      this.state.addGifLayer(
        {
          ...pending.layer,
          startTime: s,
          endTime: e,
        },
        { replacePreset: pending.replacePreset }
      );
      if (this.currentTime() < s || this.currentTime() > e) {
        this.seekTo(s);
      }
    }

    this.pendingLayerPlacement.set(null);
  }

  onGifLayerSelect(id: string | null): void {
    this.state.selectedGifLayerId.set(id);
  }

  onGifLayerAction(ev: {
    action: 'edit' | 'duplicate' | 'bring-to-front' | 'send-to-back' | 'reset-rotation' | 'delete';
    layerId: string;
  }): void {
    const layer = this.state.gif().layers.find((item) => item.id === ev.layerId);
    if (!layer) return;
    switch (ev.action) {
      case 'edit':
        this.state.selectedGifLayerId.set(layer.id);
        this.state.setActiveGifPanel(layer.kind === 'caption' ? 'text' : 'stickers');
        break;
      case 'duplicate':
        this.state.duplicateGifLayer(layer.id);
        break;
      case 'bring-to-front':
        this.state.moveGifLayerEdge(layer.id, 'front');
        break;
      case 'send-to-back':
        this.state.moveGifLayerEdge(layer.id, 'back');
        break;
      case 'reset-rotation':
        this.state.updateGifLayer(layer.id, { rotationDeg: 0 });
        break;
      case 'delete':
        this.state.removeGifLayer(layer.id);
        break;
    }
  }

  onGifLayerTransform(ev: {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    rotationDeg: number;
  }): void {
    this.state.updateGifLayer(
      ev.id,
      {
        x: ev.x,
        y: ev.y,
        w: ev.w,
        h: ev.h,
        rotationDeg: ev.rotationDeg,
      },
      true
    );
  }

  onStickerDecodeError(ev: { id: string; message: string }): void {
    this.state.removeGifLayer(ev.id);
    this.toast?.warning(ev.message, 'Format unavailable', { durationMs: 5000 });
  }

  onPreviewPendingCropChange(rect: import('../lib/presets').NormalizedCropRect | null): void {
    if (!rect) {
      this.state.clearPendingCropPreview();
      return;
    }
    this.state.pendingCropAspect.set(null);
    this.state.pendingCropRect.set(rect);
  }

  onApplyPendingCrop(): void {
    const pendingAspect = this.state.pendingCropAspect();
    if (pendingAspect) {
      this.state.updateVideoEditor({ crop: pendingAspect, cropRect: null });
      this.state.clearPendingCropPreview();
      return;
    }
    const rect = this.state.pendingCropRect();
    if (!rect) return;
    const toolSt = this.state.annotationToolState();
    const scope =
      this.state.activeVideoEditorPanel() === 'crop' && toolSt.tool !== 'crop'
        ? 'whole-clip'
        : toolSt.scope;
    const dur = this.state.videoMeta().duration;
    let startTime = this.currentTime();
    let endTime = startTime + 0.08;
    if (scope === 'time-range') {
      startTime = Math.min(toolSt.rangeStart, toolSt.rangeEnd);
      endTime = Math.max(startTime + 0.1, Math.max(toolSt.rangeStart, toolSt.rangeEnd));
    } else if (scope === 'whole-clip') {
      startTime = 0;
      endTime = dur;
    }
    this.state.applyScopedCrop({
      rect,
      scope,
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
    if (this.isGifMaker() && this.reverseRafId !== null && !playing) {
      return;
    }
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
    if (patch.startAnimation !== undefined) {
      this.state.updateGif({ defaultStartAnimation: patch.startAnimation }, false);
    }
  }

  onGifConfigChange(patch: Partial<GifConfig>): void {
    this.state.updateGif(patch);
    if (!this.isGifMaker() && patch.defaultStartAnimation !== undefined) {
      this.state.updateVideoEditor({ startAnimation: patch.defaultStartAnimation }, false);
    }
    if (this.isGifMaker() && this.state.screen() === 'editor') {
      if (patch.playOnce === false) {
        this.gifUserPaused = false;
      }
      const g = this.state.gif();
      const shouldKeepLooping = !g.playOnce && !this.gifUserPaused;
      if (shouldKeepLooping || patch.direction !== undefined || patch.playOnce === false) {
        this.startGifLoopPlayback(true);
      }
    }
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

    this.stopReversePlayback();
    if (this.videoEl && !this.videoEl.paused) {
      this.videoEl.pause();
    }
    this.isPlaying.set(false);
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

    const fileCheck = validateEditorMediaFile(file);
    if (!fileCheck.valid) {
      this.notifyError(
        fileCheck.title ?? 'Invalid file',
        fileCheck.message ?? 'Please choose an MP4, MOV, WebM video or PNG, JPG, WebP image.',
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

    this.stopReversePlayback();
    this.stopImagePlayback();
    if (this.videoEl && !this.videoEl.paused) {
      this.videoEl.pause();
    }
    this.isPlaying.set(false);
    const controller = new AbortController();
    this.abortController = controller;
    this.processing.set(true);
    this.progress.set({ stage: 'Preparing engine…', ratio: null });

    try {
      this.state.flushActiveClipToSequence();
      const ed = this.state.videoEditor();
      const g = this.state.gif();
      const seqClips = this.state.sequenceClips();

      const hasStartOrEndTrans =
        !this.isGifMaker() &&
        (this.state.startTransition().type !== 'none' || this.state.endTransition().type !== 'none');
      if (seqClips.length > 1 || hasStartOrEndTrans) {
        const result = await this.ffmpeg.exportSequence({
          variant: this.state.toolVariant(),
          clips: seqClips,
          transitionsEnabled: this.state.sequenceTransitionsEnabled(),
          boundaryTransitions: this.state.boundaryTransitions(),
          startTransition: this.isGifMaker() ? null : this.state.startTransition(),
          endTransition: this.isGifMaker() ? null : this.state.endTransition(),
          videoFormat: ed.format === 'webm' ? 'webm' : 'mp4',
          loopCount: resolveLoopCountValue(g),
          onProgress: (p) => this.progress.set(p),
          signal: controller.signal,
        });
        await this.finalizeResult(file, result, controller.signal);
        return;
      }

      const isSilentFile =
        this.state.sourceKind() === 'image' || this.state.hasAudioTrack() === false;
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
          layers: g.layers,
          startAnimation: ed.startAnimation,
          sourceKind: this.state.sourceKind(),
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
          layers: g.layers,
          startAnimation: ed.startAnimation,
          sourceKind: this.state.sourceKind(),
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
          loopCount: resolveLoopCountValue(g),
          targetMB: null,
          direction: g.direction === 'reverse' ? 'reverse' : 'forward',
          speed: 1,
          crop: g.crop,
          cropRect: g.cropRect,
          customCropWidth: g.customCropWidth,
          customCropHeight: g.customCropHeight,
          exportFormat: 'gif',
          filter: g.filter,
          filters: g.filters,
          filterIntensity: g.filterIntensity,
          vibe: g.vibe,
          vibeIntensity: g.vibeIntensity,
          layers: g.layers,
          annotations: this.state.annotations(),
          startAnimation: g.defaultStartAnimation,
          sourceKind: this.state.sourceKind(),
          sourceWidth: this.state.videoMeta().width,
          sourceHeight: this.state.videoMeta().height,
          autoQuality: true,
          onProgress: (p) => this.progress.set(p),
          signal: controller.signal,
        });

      await this.finalizeResult(file, result, controller.signal);
    } catch (err) {
      this.abortController = null;
      this.processing.set(false);
      this.progress.set({ stage: '', ratio: null });
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const rawMsg = err instanceof Error ? err.message : '';
      const isTechnical =
        /memory access out of bounds|runtimeerror|wasm|unreachable|table index|err_/i.test(rawMsg);
      if (isTechnical) {
        this.ffmpeg.reset();
      }
      this.notifyError(
        'Export could not finish',
        !isTechnical && rawMsg
          ? rawMsg
          : isTechnical
            ? 'The video engine ran out of memory on this export. Please try again with shorter trims or fewer clips.'
            : 'We ran into an issue exporting this clip. Try adjusting your trim or trying another file.',
        err
      );
    }
  }

  async onExportGifAsMp4(): Promise<void> {
    const file = this.state.file();
    if (!file || this.processing()) return;
    const g = this.state.gif();
    this.stopReversePlayback();
    if (this.videoEl && !this.videoEl.paused) {
      this.videoEl.pause();
    }
    this.isPlaying.set(false);
    const controller = new AbortController();
    this.abortController = controller;
    this.processing.set(true);
    this.progress.set({ stage: 'Preparing MP4 export…', ratio: null });

    try {
      const result = await this.ffmpeg.convertToGif({
        file,
        start: this.state.trimStart(),
        end: this.state.trimEnd(),
        loopCount: g.playOnce ? 1 : null,
        targetMB: null,
        direction: g.direction === 'reverse' ? 'reverse' : 'forward',
        speed: 1,
        crop: g.crop,
        cropRect: g.cropRect,
        customCropWidth: g.customCropWidth,
        customCropHeight: g.customCropHeight,
        exportFormat: 'mp4',
        filter: g.filter,
        filters: g.filters,
        filterIntensity: g.filterIntensity,
        vibe: g.vibe,
        vibeIntensity: g.vibeIntensity,
        layers: g.layers,
        annotations: this.state.annotations(),
        startAnimation: g.defaultStartAnimation,
        sourceKind: this.state.sourceKind(),
        sourceWidth: this.state.videoMeta().width,
        sourceHeight: this.state.videoMeta().height,
        autoQuality: true,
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
        'MP4 export could not finish',
        err instanceof Error
          ? err.message
          : 'Could not export this GIF clip as MP4.',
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
      autoSummary: result.autoSummary,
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
          // Chromium rejects raw video/gif MIME writes; write Chromium custom web format (and image/png for GIF) without filename text.
          try {
            const items: Record<string, Blob> = { [`web ${mime}`]: fileObj };
            if (out.formatLabel === 'GIF') {
              const pngBlob = await this.renderImageBlobAsPng(out.url);
              if (pngBlob) {
                items['image/png'] = pngBlob;
              }
            }
            await navigator.clipboard.write([new ClipboardItem(items)]);
            this.markCopiedFeedback();
            this.toast?.success(this.resultCopy.copiedFileToast, undefined, { durationMs: 5000 });
            return;
          } catch (customErr) {
            console.warn('[VideoEditor] Browser rejected binary file clipboard write:', customErr);
          }
        }
      }
      this.toast?.info(this.resultCopy.copyFailedToast, undefined, { durationMs: 5000 });
    } catch (err) {
      console.warn('[VideoEditor] Clipboard copy failed:', err);
      this.toast?.info(this.resultCopy.copyFailedToast, undefined, { durationMs: 5000 });
    }
  }

  private async renderImageBlobAsPng(objectUrl: string): Promise<Blob | null> {
    if (typeof document === 'undefined') return null;
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('PNG frame render failed'));
        el.src = objectUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 1;
      canvas.height = img.naturalHeight || 1;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      return await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((blob) => resolve(blob), 'image/png')
      );
    } catch {
      return null;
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
    if (this.isGifMaker()) {
      this.gifUserPaused = false;
      setTimeout(() => this.startGifLoopPlayback(true), 40);
    }
  }

  startOver(): void {
    this.thumbRunId += 1;
    this.stopReversePlayback();
    this.stopImagePlayback();
    if (this.nextClipTimer) {
      clearTimeout(this.nextClipTimer);
      this.nextClipTimer = null;
    }
    this.nextClipBannerText.set(null);
    this.clipReplaceConfirm.set(null);
    this.gifUserPaused = false;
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
