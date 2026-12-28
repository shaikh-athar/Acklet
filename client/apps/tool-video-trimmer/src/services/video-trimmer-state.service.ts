import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import { getCropAspectRatio } from '../lib/estimate';
import { clamp } from '../lib/format';
import { resolveActiveFilters, getReactionPreset } from '../lib/gif-studio';
import { clearDecodedAnimatedCache } from '../lib/gif-frame-decoder';
import type { GiphyMediaItem } from './giphy.service';
import {
  type AnnotationScope,
  type AnnotationTool,
  type AspectMode,
  type CaptionPosition,
  type CaptionSize,
  type ChapterMarker,
  type CropAspect,
  type CustomAudioMode,
  type FrameDropStep,
  type GifDirection,
  type GifExportFormat,
  type GifFilterId,
  type GifLayerItem,
  type GifMakerPreset,
  type GifPanelId,
  type GifQuality,
  type GifReactionPresetId,
  type GifVibeId,
  type LoopCountMode,
  type LoudnessTarget,
  type MediaSourceKind,
  type NormalizedCropRect,
  type OutputMode,
  type ResizePreset,
  type RotationAngle,
  type ScopedCropConfig,
  type SpeedMode,
  type TimelineZoom,
  type ToolVariant,
  type VideoAnnotation,
  type VideoEditorPanelId,
  type VideoEditorPreset,
  type VideoFormat,
} from '../lib/presets';
import {
  DEFAULT_START_ANIMATION,
  type StartAnimationConfig,
} from '../lib/start-animation';
import {
  DEFAULT_TRANSITION_SPEC,
  buildBoundaryKey,
  clampTransitionDuration,
  pruneBoundaryTransitionsForClip,
  type TransitionSpec,
  type TransitionTarget,
} from '../lib/transitions';
import { MIN_CLIP_SECONDS } from '../lib/validation';

export type VideoScreen = 'hero' | 'editor' | 'result';

export const MAX_SETTINGS_HISTORY = 20;
export const MAX_RECENT_FILES = 3;
export const MAX_MERGE_CLIPS = 5;

function sanitizeFilenamePreserveExt(rawName: string, referenceFilename: string): string | null {
  const cleaned = rawName.replace(/[\\/:*?"<>|]/g, '').trim();
  if (!cleaned) return null;
  const origExtMatch = referenceFilename.match(/(\.[^.]+)$/);
  const hasExt = /\.[^.\s]{1,8}$/.test(cleaned);
  return hasExt || !origExtMatch ? cleaned : `${cleaned}${origExtMatch[1]}`;
}

export interface VideoMeta {
  duration: number;
  width: number;
  height: number;
}

export interface VideoEditorConfig {
  speed: number;
  speedPreset: SpeedMode;
  crop: CropAspect;
  aspectMode: AspectMode;
  cropRect: NormalizedCropRect | null;
  resize: ResizePreset;
  rotate: RotationAngle;
  flipH: boolean;
  flipV: boolean;
  volumePercent: number;
  mute: boolean;
  fade: boolean;
  loudness: LoudnessTarget;
  format: VideoFormat;
  batchExport: boolean;
  startAnimation: StartAnimationConfig;
}

export interface AnnotationToolState {
  tool: AnnotationTool | null;
  scope: AnnotationScope;
  color: string;
  strokeWidth: number;
  opacity: number;
  rangeStart: number;
  rangeEnd: number;
}

export interface GifConfig {
  fps: number;
  width: number;
  loopMode: LoopCountMode;
  customLoopCount: number;
  playOnce: boolean;
  targetMB: string;
  direction: GifDirection;
  speed: number;
  crop: CropAspect;
  cropRect: NormalizedCropRect | null;
  customCropWidth: number;
  customCropHeight: number;
  customCropAspectLocked: boolean;
  quality: GifQuality;
  frameDrop: FrameDropStep;
  exportFormat: GifExportFormat;
  filter: GifFilterId;
  filters: GifFilterId[];
  filterIntensity: number;
  vibe: GifVibeId;
  vibeIntensity: number;
  layers: GifLayerItem[];
  captionText: string;
  captionPosition: CaptionPosition;
  captionSize: CaptionSize;
  defaultStartAnimation: StartAnimationConfig;
}

export interface SequenceClipEntry {
  id: string;
  file: File;
  name: string;
  url: string;
  thumbnailUrl: string | null;
  thumbnails?: string[];
  sourceKind: MediaSourceKind;
  meta: VideoMeta;
  hasAudioTrack: boolean | null;
  trimStart: number;
  trimEnd: number;
  videoEditor: VideoEditorConfig;
  gif: GifConfig;
  annotations: VideoAnnotation[];
  appliedCrop: ScopedCropConfig | null;
}

export interface SettingsSnapshot {
  videoEditor: VideoEditorConfig;
  gif: GifConfig;
  trimStart: number;
  trimEnd: number;
  annotations: VideoAnnotation[];
  appliedCrop: ScopedCropConfig | null;
  mergeClips: MergeClipEntry[];
  sequenceClips?: SequenceClipEntry[];
  activeSequenceClipId?: string | null;
  boundaryTransitions?: Record<string, TransitionSpec>;
  startTransition?: TransitionSpec;
  endTransition?: TransitionSpec;
}

export interface RecentFileEntry {
  id: string;
  file: File;
  name: string;
  size: number;
}

export interface MergeClipEntry {
  id: string;
  file: File;
  name: string;
  width: number;
  height: number;
  duration: number;
  size: number;
}

export interface CustomAudioConfig {
  file: File;
  name: string;
  url: string;
  duration: number;
  size: number;
  mode: CustomAudioMode;
  volumePercent: number;
  loop: boolean;
  startOffsetSec: number;
  applyFade: boolean;
}

export interface GifAutoQualitySummary {
  fps: number;
  width: number;
  quality: GifQuality;
  frameDrop: FrameDropStep;
  loopType: 'Normal' | 'Reverse';
  playOnce: boolean;
}

export interface OutputArtifact {
  blob: Blob;
  url: string;
  filename: string;
  formatLabel: 'MP4' | 'WebM' | 'GIF' | 'MP3' | 'M4A';
  sizeBytes: number;
  width: number;
  height: number;
  duration: number;
  note: string;
  noteTone: 'success' | 'warn';
  beforeSizeBytes?: number;
  afterSizeBytes?: number;
  savedPercent?: number;
  autoSummary?: GifAutoQualitySummary;
}

export interface IdleTrimState {
  start: number;
  end: number;
  savedSeconds: number;
}

export interface UiErrorBanner {
  title: string;
  message: string;
  actionLabel?: string;
}

export function resolveLoopCountValue(config: Pick<GifConfig, 'loopMode' | 'customLoopCount'>): number | null {
  switch (config.loopMode) {
    case 'infinite':
      return null;
    case '1':
      return 1;
    case '2':
      return 2;
    case '3':
      return 3;
    case 'custom':
      return clamp(Math.round(config.customLoopCount || 1), 1, 20);
  }
}

function cloneVideoEditorConfig(cfg: VideoEditorConfig): VideoEditorConfig {
  return {
    ...cfg,
    cropRect: cfg.cropRect ? { ...cfg.cropRect } : null,
    startAnimation: { ...(cfg.startAnimation ?? DEFAULT_START_ANIMATION) },
  };
}

function cloneGifConfig(cfg: GifConfig): GifConfig {
  return {
    ...cfg,
    filters: [...(cfg.filters ?? [])],
    cropRect: cfg.cropRect ? { ...cfg.cropRect } : null,
    defaultStartAnimation: { ...(cfg.defaultStartAnimation ?? DEFAULT_START_ANIMATION) },
    layers: (cfg.layers ?? []).map((layer) => ({
      ...layer,
      startAnimation: layer.startAnimation ? { ...layer.startAnimation } : undefined,
    })),
  };
}

function cloneSequenceClip(c: SequenceClipEntry): SequenceClipEntry {
  return {
    ...c,
    meta: { ...c.meta },
    thumbnails: c.thumbnails ? [...c.thumbnails] : undefined,
    videoEditor: cloneVideoEditorConfig(c.videoEditor),
    gif: cloneGifConfig(c.gif),
    annotations: c.annotations.map((a) => ({
      ...a,
      points: a.points ? a.points.map((pt) => ({ ...pt })) : undefined,
    })),
    appliedCrop: c.appliedCrop
      ? { ...c.appliedCrop, rect: { ...c.appliedCrop.rect } }
      : null,
  };
}

function cloneBoundaryTransitions(
  map?: Readonly<Record<string, TransitionSpec>>
): Record<string, TransitionSpec> {
  if (!map) return {};
  const next: Record<string, TransitionSpec> = {};
  for (const [k, v] of Object.entries(map)) {
    next[k] = { ...v };
  }
  return next;
}

function cloneSnapshot(s: SettingsSnapshot): SettingsSnapshot {
  return {
    videoEditor: cloneVideoEditorConfig(s.videoEditor),
    gif: cloneGifConfig(s.gif),
    trimStart: s.trimStart,
    trimEnd: s.trimEnd,
    annotations: s.annotations.map((a) => ({
      ...a,
      points: a.points ? a.points.map((pt) => ({ ...pt })) : undefined,
    })),
    appliedCrop: s.appliedCrop
      ? { ...s.appliedCrop, rect: { ...s.appliedCrop.rect } }
      : null,
    mergeClips: (s.mergeClips ?? []).map((clip) => ({ ...clip })),
    sequenceClips: s.sequenceClips ? s.sequenceClips.map(cloneSequenceClip) : undefined,
    activeSequenceClipId: s.activeSequenceClipId,
    boundaryTransitions: cloneBoundaryTransitions(s.boundaryTransitions),
    startTransition: s.startTransition ? { ...s.startTransition } : { ...DEFAULT_TRANSITION_SPEC },
    endTransition: s.endTransition ? { ...s.endTransition } : { ...DEFAULT_TRANSITION_SPEC },
  };
}

/**
 * Pure in-memory state store shared across Video Editor and GIF Maker.
 * Zero localStorage or sessionStorage usage; revokes object URLs on replacement/reset/destroy.
 */
@Injectable({ providedIn: 'root' })
export class VideoTrimmerStateService implements OnDestroy {
  readonly toolVariant = signal<ToolVariant>('video-editor');
  readonly screen = signal<VideoScreen>('hero');

  readonly activePresetId = signal<string | null>(null);
  readonly maxDurationSeconds = signal<number | null>(null);
  readonly mode = computed<OutputMode>(() =>
    this.toolVariant() === 'gif-maker' ? 'gif' : 'trim'
  );

  readonly videoEditor = signal<VideoEditorConfig>({
    speed: 1,
    speedPreset: 1,
    crop: 'original',
    aspectMode: 'crop',
    cropRect: null,
    resize: 'original',
    rotate: 0,
    flipH: false,
    flipV: false,
    volumePercent: 100,
    mute: false,
    fade: false,
    loudness: 'off',
    format: 'mp4',
    batchExport: false,
    startAnimation: { ...DEFAULT_START_ANIMATION },
  });

  readonly gif = signal<GifConfig>({
    fps: 12,
    width: 480,
    loopMode: 'infinite',
    customLoopCount: 2,
    playOnce: false,
    targetMB: '',
    direction: 'forward',
    speed: 1,
    crop: 'original',
    cropRect: null,
    customCropWidth: 480,
    customCropHeight: 480,
    customCropAspectLocked: true,
    quality: 'balanced',
    frameDrop: 1,
    exportFormat: 'gif',
    filter: 'none',
    filters: [],
    filterIntensity: 100,
    vibe: 'none',
    vibeIntensity: 80,
    layers: [],
    captionText: '',
    captionPosition: 'bottom',
    captionSize: 'medium',
    defaultStartAnimation: { ...DEFAULT_START_ANIMATION },
  });

  readonly sourceKind = signal<MediaSourceKind>('video');
  readonly activeGifPanel = signal<GifPanelId | null>('filters');
  readonly activeVideoEditorPanel = signal<VideoEditorPanelId | null>('trim');
  readonly sequenceClips = signal<SequenceClipEntry[]>([]);
  readonly activeSequenceClipId = signal<string | null>(null);
  readonly sequenceTransitionsEnabled = signal<boolean>(false);
  readonly boundaryTransitions = signal<Record<string, TransitionSpec>>({});
  readonly startTransition = signal<TransitionSpec>({ ...DEFAULT_TRANSITION_SPEC });
  readonly endTransition = signal<TransitionSpec>({ ...DEFAULT_TRANSITION_SPEC });
  readonly activeTransitionTarget = signal<TransitionTarget | null>(null);
  readonly pendingCropAspect = signal<CropAspect | null>(null);
  readonly selectedGifLayerId = signal<string | null>(null);
  readonly giphyConsentGranted = signal<boolean>(false);
  readonly giphyFavorites = signal<GiphyMediaItem[]>([]);

  readonly file = signal<File | null>(null);
  readonly editedFilename = signal<string>('');
  readonly displayFilename = computed(
    () => this.editedFilename() || this.file()?.name || ''
  );
  readonly sourceUrl = signal<string | null>(null);
  readonly videoMeta = signal<VideoMeta>({ duration: 0, width: 0, height: 0 });
  readonly hasAudioTrack = signal<boolean | null>(null);
  readonly trimStart = signal<number>(0);
  readonly trimEnd = signal<number>(0);
  readonly output = signal<OutputArtifact | null>(null);
  readonly batchOutputs = signal<OutputArtifact[]>([]);
  readonly error = signal<UiErrorBanner | null>(null);

  readonly recentFiles = signal<RecentFileEntry[]>([]);
  readonly mergeClips = signal<MergeClipEntry[]>([]);
  readonly markers = signal<ChapterMarker[]>([]);
  readonly customAudio = signal<CustomAudioConfig | null>(null);
  readonly timelineZoom = signal<TimelineZoom>(1);
  readonly annotations = signal<VideoAnnotation[]>([]);
  readonly selectedAnnotationId = signal<string | null>(null);
  readonly annotateExpanded = signal<boolean>(true);
  readonly pendingCropRect = signal<NormalizedCropRect | null>(null);
  readonly appliedCrop = signal<ScopedCropConfig | null>(null);
  readonly annotationToolState = signal<AnnotationToolState>({
    tool: 'select',
    scope: 'time-range',
    color: '#EF4444',
    strokeWidth: 4,
    opacity: 1,
    rangeStart: 0,
    rangeEnd: 0,
  });

  readonly undoStack = signal<SettingsSnapshot[]>([]);
  readonly redoStack = signal<SettingsSnapshot[]>([]);
  private readonly revokedUrlSet = new Set<string>();
  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);

  readonly selectedDuration = computed(() =>
    Math.max(0, this.trimEnd() - this.trimStart())
  );

  readonly parsedTargetMB = computed<number | null>(() => {
    const val = parseFloat(this.gif().targetMB);
    return Number.isFinite(val) && val > 0 ? val : null;
  });

  ngOnDestroy(): void {
    this.revokeUrls();
    clearDecodedAnimatedCache();
  }

  setToolVariant(variant: ToolVariant): void {
    if (this.toolVariant() === variant) return;
    this.toolVariant.set(variant);
    this.activePresetId.set(null);
    this.maxDurationSeconds.set(null);
  }

  setScreen(screen: VideoScreen): void {
    if (screen === 'result' && !this.output()) return;
    if (screen === 'editor' && !this.file()) return;
    this.screen.set(screen);
  }

  setHasAudioTrack(hasAudio: boolean): void {
    this.hasAudioTrack.set(hasAudio);
    if (!hasAudio) {
      const fmt = this.videoEditor().format;
      if (fmt === 'mp3' || fmt === 'm4a') {
        this.videoEditor.update((prev) => ({ ...prev, format: 'mp4' }));
      }
    }
  }

  applyVideoEditorPreset(preset: VideoEditorPreset): void {
    this.recordHistory();
    this.toolVariant.set('video-editor');
    this.activePresetId.set(preset.id);
    this.maxDurationSeconds.set(preset.maxDurationSeconds);
    this.videoEditor.update((prev) => ({
      ...prev,
      speed: preset.speed,
      speedPreset: preset.speed as SpeedMode,
      crop: preset.crop,
      aspectMode: 'crop',
      cropRect: null,
      mute: preset.mute,
      fade: preset.fade,
      loudness: 'off',
      format: preset.format,
      batchExport: false,
      resize: preset.resize ?? 'original',
    }));
    this.capTrimToDuration(preset.maxDurationSeconds);
  }

  applyGifPreset(preset: GifMakerPreset): void {
    this.recordHistory();
    this.toolVariant.set('gif-maker');
    this.activePresetId.set(preset.id);
    this.maxDurationSeconds.set(preset.maxDurationSeconds);
    this.gif.update((prev) => ({
      ...prev,
      fps: preset.fps,
      width: preset.width,
      loopMode: preset.loop ? 'infinite' : '1',
      playOnce: !preset.loop,
      direction: preset.direction === 'reverse' ? 'reverse' : 'forward',
      speed: preset.speed,
      crop: preset.crop,
      cropRect: null,
      quality: preset.quality,
      targetMB: preset.targetMB != null ? String(preset.targetMB) : '',
    }));
    this.capTrimToDuration(preset.maxDurationSeconds);
  }

  updateVideoEditor(patch: Partial<VideoEditorConfig>, record = true): void {
    if (record) this.recordHistory();
    this.activePresetId.set(null);
    this.videoEditor.update((prev) => {
      const next = { ...prev, ...patch };
      if (patch.speedPreset !== undefined) {
        next.speed = patch.speedPreset === 'ramp' ? 1 : patch.speedPreset;
      } else if (patch.speed !== undefined) {
        next.speedPreset = patch.speed as SpeedMode;
      }
      return next;
    });
  }

  updateGif(patch: Partial<GifConfig>, record = true): void {
    if (record) this.recordHistory();
    const nonPresetKeys = new Set(['targetMB', 'captionText', 'captionPosition', 'captionSize', 'exportFormat']);
    const touchesOnlyMeta = Object.keys(patch).every((k) => nonPresetKeys.has(k));
    if (!touchesOnlyMeta) {
      this.activePresetId.set(null);
    }
    this.gif.update((prev) => {
      const next = { ...prev, ...patch };
      if (patch.filters !== undefined) {
        next.filters = resolveActiveFilters(patch.filters);
        next.filter = next.filters[0] ?? 'none';
      } else if (patch.filter !== undefined) {
        next.filters = resolveActiveFilters(patch.filter);
      }
      if (patch.playOnce !== undefined) {
        next.loopMode = patch.playOnce ? '1' : 'infinite';
      } else if (patch.loopMode !== undefined) {
        next.playOnce = patch.loopMode === '1';
      }
      return next;
    });
  }

  toggleGifPanel(panel: GifPanelId): void {
    this.activeGifPanel.update((prev) => (prev === panel ? null : panel));
  }

  setActiveGifPanel(panel: GifPanelId | null): void {
    this.activeGifPanel.set(panel);
  }

  toggleVideoEditorPanel(panel: VideoEditorPanelId): void {
    this.activeVideoEditorPanel.update((prev) => (prev === panel ? null : panel));
  }

  setActiveVideoEditorPanel(panel: VideoEditorPanelId | null): void {
    this.activeVideoEditorPanel.set(panel);
  }

  previewAspectCrop(aspect: CropAspect): void {
    if (aspect === 'original' || aspect === 'custom') {
      this.pendingCropAspect.set(null);
      this.pendingCropRect.set(null);
      return;
    }
    const targetRatio = getCropAspectRatio(aspect);
    if (!targetRatio || targetRatio <= 0) return;
    const meta = this.videoMeta();
    const vidRatio = (meta.width > 0 ? meta.width : 16) / (meta.height > 0 ? meta.height : 9);
    const w = vidRatio > targetRatio ? targetRatio / vidRatio : 1;
    const h = vidRatio > targetRatio ? 1 : vidRatio / targetRatio;
    this.pendingCropAspect.set(aspect);
    this.pendingCropRect.set({
      x: Number(((1 - w) / 2).toFixed(4)),
      y: Number(((1 - h) / 2).toFixed(4)),
      w: Number(w.toFixed(4)),
      h: Number(h.toFixed(4)),
    });
  }

  clearPendingCropPreview(): void {
    this.pendingCropAspect.set(null);
    this.pendingCropRect.set(null);
  }

  beginHistoryBatch(): void {
    this.recordHistory();
  }

  addGifLayer(layer: GifLayerItem, opts?: { replacePreset?: boolean }): void {
    this.recordHistory();
    this.gif.update((prev) => ({
      ...prev,
      layers: opts?.replacePreset
        ? [...prev.layers.filter((l) => !l.presetId), layer]
        : [...prev.layers, layer],
    }));
    this.selectedGifLayerId.set(layer.id);
    this.flushActiveClipToSequence();
  }

  /**
   * Places a copy of `layer` across every clip in the current sequence, spanning each clip's
   * trimmed range (`[trimStart, trimEnd]`), in one Undo/Redo step.
   */
  addGifLayerToAllClips(layer: GifLayerItem, opts?: { replacePreset?: boolean }): void {
    this.flushActiveClipToSequence();
    const list = this.sequenceClips();
    if (list.length <= 1) {
      const dur = Math.max(0.2, this.videoMeta().duration || layer.endTime || 3);
      const lo = clamp(this.trimStart(), 0, dur);
      const hi = clamp(this.trimEnd() || dur, Math.min(dur, lo + 0.2), dur);
      this.addGifLayer(
        {
          ...layer,
          startTime: Number(lo.toFixed(2)),
          endTime: Number(hi.toFixed(2)),
        },
        opts
      );
      return;
    }

    this.recordHistory();
    const activeId = this.activeSequenceClipId();
    let selectedActiveLayerId: string | null = null;
    const nextList = list.map((clip, idx) => {
      const cDur = Math.max(0.2, clip.meta.duration || clip.trimEnd || 3);
      const cLo = clamp(clip.trimStart, 0, cDur);
      const cHi = clamp(clip.trimEnd || cDur, Math.min(cDur, cLo + 0.2), cDur);
      const copy: GifLayerItem = {
        ...layer,
        id: idx === 0 ? layer.id : `${layer.id}-c${idx + 1}`,
        startTime: Number(cLo.toFixed(2)),
        endTime: Number(cHi.toFixed(2)),
      };
      const baseLayers = opts?.replacePreset
        ? clip.gif.layers.filter((l) => !l.presetId)
        : clip.gif.layers;
      if (clip.id === activeId) {
        selectedActiveLayerId = copy.id;
      }
      return {
        ...clip,
        gif: {
          ...clip.gif,
          layers: [...baseLayers, copy],
        },
      };
    });

    this.sequenceClips.set(nextList);
    const activeEntry = nextList.find((c) => c.id === activeId);
    if (activeEntry) {
      this.gif.set({
        ...activeEntry.gif,
        layers: activeEntry.gif.layers.map((l) => ({ ...l })),
      });
      this.selectedGifLayerId.set(selectedActiveLayerId);
    }
  }

  updateGifLayer(id: string, patch: Partial<GifLayerItem>, record = true): void {
    if (record) this.recordHistory();
    this.gif.update((prev) => ({
      ...prev,
      layers: prev.layers.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
    this.flushActiveClipToSequence();
  }

  removeGifLayer(id: string): void {
    this.recordHistory();
    this.gif.update((prev) => ({
      ...prev,
      layers: prev.layers.filter((item) => item.id !== id),
    }));
    if (this.selectedGifLayerId() === id) {
      this.selectedGifLayerId.set(null);
    }
    this.flushActiveClipToSequence();
  }

  reorderGifLayers(fromIndex: number, toIndex: number): void {
    const layers = this.gif().layers;
    if (
      fromIndex < 0 ||
      fromIndex >= layers.length ||
      toIndex < 0 ||
      toIndex >= layers.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    this.recordHistory();
    const next = [...layers];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    this.gif.update((prev) => ({ ...prev, layers: next }));
    this.flushActiveClipToSequence();
  }

  duplicateGifLayer(id: string): GifLayerItem | null {
    const src = this.gif().layers.find((item) => item.id === id);
    if (!src) return null;
    this.recordHistory();
    const copy: GifLayerItem = {
      ...src,
      id: `${src.kind}-copy-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      x: clamp(src.x + 0.04, 0, Math.max(0.05, 1 - src.w)),
      y: clamp(src.y + 0.04, 0, Math.max(0.05, 1 - src.h)),
      name: `${src.name} copy`,
    };
    this.gif.update((prev) => ({
      ...prev,
      layers: [...prev.layers, copy],
    }));
    this.selectedGifLayerId.set(copy.id);
    return copy;
  }

  moveGifLayerEdge(id: string, edge: 'front' | 'back'): void {
    const layers = this.gif().layers;
    const idx = layers.findIndex((item) => item.id === id);
    if (idx === -1) return;
    const targetIdx = edge === 'front' ? layers.length - 1 : 0;
    if (idx === targetIdx) return;
    this.reorderGifLayers(idx, targetIdx);
  }

  buildReactionPresetLayer(presetId: GifReactionPresetId): GifLayerItem | null {
    const preset = getReactionPreset(presetId);
    if (!preset) return null;

    const dur = Math.max(0.2, this.videoMeta().duration || 3);
    const lo = clamp(this.trimStart(), 0, dur);
    const hi = clamp(this.trimEnd() || dur, Math.min(dur, lo + 0.2), dur);
    const ts = Date.now();
    const captionId = `cap-rx-${preset.id}-${ts}`;

    return {
      id: captionId,
      kind: 'caption',
      name: preset.defaultText,
      text: preset.defaultText,
      x: preset.x,
      y: preset.y,
      w: preset.w,
      h: preset.h,
      rotationDeg: 0,
      startTime: Number(lo.toFixed(2)),
      endTime: Number(hi.toFixed(2)),
      fontSize: preset.fontSize,
      fontFamily: preset.fontFamily,
      color: preset.color,
      align: preset.align,
      bgEnabled: preset.bgEnabled,
      animation: preset.animation,
      presetId: preset.id,
    };
  }

  applyReactionPreset(presetId: GifReactionPresetId): GifLayerItem | null {
    const captionLayer = this.buildReactionPresetLayer(presetId);
    if (!captionLayer) return null;
    this.addGifLayer(captionLayer, { replacePreset: true });
    return captionLayer;
  }

  grantGiphyConsent(): void {
    this.giphyConsentGranted.set(true);
  }

  isGiphyFavorite(id: string): boolean {
    return this.giphyFavorites().some((item) => item.id === id);
  }

  toggleGiphyFavorite(item: GiphyMediaItem): void {
    this.giphyFavorites.update((prev) => {
      const exists = prev.some((x) => x.id === item.id);
      if (exists) {
        return prev.filter((x) => x.id !== item.id);
      }
      return [item, ...prev];
    });
  }

  undo(): boolean {
    const stack = this.undoStack();
    if (stack.length === 0) return false;
    const previous = stack[stack.length - 1];
    const current = this.captureSnapshot();
    this.undoStack.set(stack.slice(0, -1));
    this.redoStack.update((r) => [...r.slice(-(MAX_SETTINGS_HISTORY - 1)), current]);
    this.restoreSnapshot(previous);
    return true;
  }

  redo(): boolean {
    const stack = this.redoStack();
    if (stack.length === 0) return false;
    const next = stack[stack.length - 1];
    const current = this.captureSnapshot();
    this.redoStack.set(stack.slice(0, -1));
    this.undoStack.update((u) => [...u.slice(-(MAX_SETTINGS_HISTORY - 1)), current]);
    this.restoreSnapshot(next);
    return true;
  }

  setFile(
    file: File,
    nextSourceUrl: string,
    options?: { mediaKind?: MediaSourceKind; initialMeta?: VideoMeta }
  ): void {
    this.revokeUrls();
    const kind: MediaSourceKind = options?.mediaKind ?? 'video';
    const meta = options?.initialMeta ?? { duration: 0, width: 0, height: 0 };
    const dur = Math.max(0, meta.duration);
    const cap = this.maxDurationSeconds();
    const initEnd = cap != null && dur > 0 ? Math.min(dur, cap) : dur;

    this.sourceKind.set(kind);
    this.file.set(file);
    this.editedFilename.set(file.name);
    this.sourceUrl.set(nextSourceUrl);
    this.videoMeta.set(meta);
    this.hasAudioTrack.set(kind === 'image' ? false : null);
    this.trimStart.set(0);
    this.trimEnd.set(initEnd);
    this.output.set(null);
    this.batchOutputs.set([]);
    this.error.set(null);
    this.undoStack.set([]);
    this.redoStack.set([]);
    this.markers.set([]);
    this.timelineZoom.set(1);
    this.annotations.set([]);
    this.selectedAnnotationId.set(null);
    if (kind === 'image') {
      this.activeGifPanel.set('text');
      this.activeVideoEditorPanel.set('text');
    }
    this.pendingCropAspect.set(null);
    this.selectedGifLayerId.set(null);
    this.gif.update((prev) => ({
      ...prev,
      filter: 'none',
      filters: [],
      filterIntensity: 100,
      vibe: 'none',
      vibeIntensity: 80,
      layers: [],
      defaultStartAnimation: { ...DEFAULT_START_ANIMATION },
    }));
    this.videoEditor.update((prev) => ({
      ...prev,
      startAnimation: { ...DEFAULT_START_ANIMATION },
    }));
    this.pendingCropRect.set(null);
    this.appliedCrop.set(null);
    this.annotationToolState.set({
      tool: 'select',
      scope: 'time-range',
      color: '#EF4444',
      strokeWidth: 4,
      opacity: 1,
      rangeStart: 0,
      rangeEnd: initEnd,
    });
    const seqId = `seq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: SequenceClipEntry = {
      id: seqId,
      file,
      name: file.name,
      url: nextSourceUrl,
      thumbnailUrl: null,
      sourceKind: kind,
      meta: { ...meta },
      hasAudioTrack: kind === 'image' ? false : null,
      trimStart: 0,
      trimEnd: initEnd,
      videoEditor: cloneVideoEditorConfig(this.videoEditor()),
      gif: cloneGifConfig(this.gif()),
      annotations: [],
      appliedCrop: null,
    };
    this.sequenceClips.set([entry]);
    this.activeSequenceClipId.set(seqId);
    this.boundaryTransitions.set({});
    this.startTransition.set({ ...DEFAULT_TRANSITION_SPEC });
    this.endTransition.set({ ...DEFAULT_TRANSITION_SPEC });
    this.activeTransitionTarget.set(null);
    this.addRecentFile(file);
    this.screen.set('editor');
  }

  addClipToSequence(
    file: File,
    nextSourceUrl: string,
    options?: { mediaKind?: MediaSourceKind; initialMeta?: VideoMeta }
  ): string {
    this.flushActiveClipToSequence();
    this.recordHistory();

    const kind: MediaSourceKind = options?.mediaKind ?? 'video';
    const meta = options?.initialMeta ?? { duration: 0, width: 0, height: 0 };
    const dur = Math.max(0, meta.duration);
    const seqId = `seq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cleanEditor: VideoEditorConfig = {
      ...cloneVideoEditorConfig(this.videoEditor()),
      crop: 'original',
      cropRect: null,
      startAnimation: { ...DEFAULT_START_ANIMATION },
    };
    const cleanGif: GifConfig = {
      ...cloneGifConfig(this.gif()),
      crop: 'original',
      cropRect: null,
      filter: 'none',
      filters: [],
      vibe: 'none',
      layers: [],
      captionText: '',
      defaultStartAnimation: { ...DEFAULT_START_ANIMATION },
    };

    const newEntry: SequenceClipEntry = {
      id: seqId,
      file,
      name: file.name,
      url: nextSourceUrl,
      thumbnailUrl: null,
      sourceKind: kind,
      meta: { ...meta },
      hasAudioTrack: kind === 'image' ? false : null,
      trimStart: 0,
      trimEnd: dur,
      videoEditor: cleanEditor,
      gif: cleanGif,
      annotations: [],
      appliedCrop: null,
    };

    this.sequenceClips.update((prev) => [...prev, newEntry]);
    this.loadSequenceEntryIntoWorkspace(newEntry);
    this.addRecentFile(file);
    this.screen.set('editor');
    return seqId;
  }

  selectSequenceClip(id: string): SequenceClipEntry | null {
    if (this.activeSequenceClipId() === id) {
      return this.sequenceClips().find((c) => c.id === id) ?? null;
    }
    this.flushActiveClipToSequence();
    const target = this.sequenceClips().find((c) => c.id === id);
    if (!target) return null;
    this.loadSequenceEntryIntoWorkspace(target);
    return target;
  }

  removeSequenceClip(id: string): void {
    const list = this.sequenceClips();
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) return;
    if (list.length <= 1) {
      this.startOver();
      return;
    }
    this.recordHistory();
    const removed = list[idx];
    const remaining = list.filter((c) => c.id !== id);
    this.sequenceClips.set(remaining);
    this.boundaryTransitions.update((prev) => pruneBoundaryTransitionsForClip(prev, id));
    const tTarget = this.activeTransitionTarget();
    if (
      tTarget?.kind === 'boundary' &&
      (tTarget.leftClipId === id || tTarget.rightClipId === id)
    ) {
      this.activeTransitionTarget.set(null);
      if (this.activeVideoEditorPanel() === 'transitions') {
        this.activeVideoEditorPanel.set('sequence');
      }
    }

    if (removed.url && !remaining.some((c) => c.url === removed.url)) {
      URL.revokeObjectURL(removed.url);
      this.revokedUrlSet.add(removed.url);
    }

    if (this.activeSequenceClipId() === id) {
      const next = remaining[Math.min(idx, remaining.length - 1)];
      if (next) {
        this.loadSequenceEntryIntoWorkspace(next);
      }
    }
  }

  splitActiveSequenceClip(splitLocalTime: number): SequenceClipEntry | null {
    this.flushActiveClipToSequence();
    const list = this.sequenceClips();
    const activeId = this.activeSequenceClipId();
    const idx = list.findIndex((c) => c.id === activeId);
    if (idx === -1) return null;
    const cur = list[idx];
    const minSeg = Math.max(MIN_CLIP_SECONDS, 0.2);
    if (
      splitLocalTime - cur.trimStart < minSeg ||
      cur.trimEnd - splitLocalTime < minSeg
    ) {
      return null;
    }

    const splitAt = Number(clamp(splitLocalTime, cur.trimStart + minSeg, cur.trimEnd - minSeg).toFixed(3));
    this.recordHistory();

    const fullDur = Math.max(0.01, cur.meta.duration || cur.trimEnd);
    const sliceThumbs = (lo: number, hi: number): string[] | undefined => {
      const thumbs = cur.thumbnails;
      if (!thumbs || thumbs.length === 0) return cur.thumbnailUrl ? [cur.thumbnailUrl] : undefined;
      const startIdx = clamp(Math.floor((lo / fullDur) * thumbs.length), 0, thumbs.length - 1);
      const endIdx = clamp(Math.ceil((hi / fullDur) * thumbs.length), startIdx + 1, thumbs.length);
      const slice = thumbs.slice(startIdx, endIdx);
      return slice.length > 0 ? slice : [thumbs[startIdx]];
    };

    const filterAnns = (lo: number, hi: number): VideoAnnotation[] =>
      cur.annotations
        .filter((a) => {
          if (a.scope === 'whole-clip') return true;
          if (a.scope === 'single-frame') return a.startTime >= lo - 0.05 && a.startTime <= hi + 0.05;
          return Math.max(a.startTime, lo) < Math.min(a.endTime, hi);
        })
        .map((a) => ({
          ...a,
          points: a.points ? a.points.map((pt) => ({ ...pt })) : undefined,
        }));

    const leftThumbs = sliceThumbs(cur.trimStart, splitAt);
    const rightThumbs = sliceThumbs(splitAt, cur.trimEnd);

    const leftEntry: SequenceClipEntry = {
      ...cloneSequenceClip(cur),
      trimEnd: splitAt,
      thumbnails: leftThumbs,
      thumbnailUrl: leftThumbs?.[0] ?? cur.thumbnailUrl,
      annotations: filterAnns(cur.trimStart, splitAt),
    };

    const rightEntry: SequenceClipEntry = {
      ...cloneSequenceClip(cur),
      id: `seq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      trimStart: splitAt,
      thumbnails: rightThumbs,
      thumbnailUrl: rightThumbs?.[0] ?? cur.thumbnailUrl,
      annotations: filterAnns(splitAt, cur.trimEnd),
    };

    const nextList = [...list];
    nextList.splice(idx, 1, leftEntry, rightEntry);
    this.sequenceClips.set(nextList);
    this.loadSequenceEntryIntoWorkspace(rightEntry);
    return rightEntry;
  }

  reorderSequenceClips(fromIndex: number, toIndex: number): void {
    const list = this.sequenceClips();
    if (
      fromIndex < 0 ||
      fromIndex >= list.length ||
      toIndex < 0 ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    this.flushActiveClipToSequence();
    this.recordHistory();
    const next = [...list];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    this.sequenceClips.set(next);
  }

  updateSequenceClipThumbnail(id: string, thumbnailUrl: string): void {
    if (!thumbnailUrl) return;
    this.sequenceClips.update((prev) =>
      prev.map((c) => (c.id === id ? { ...c, thumbnailUrl } : c))
    );
  }

  updateSequenceClipThumbnails(id: string, frames: readonly string[]): void {
    if (frames.length === 0) return;
    this.sequenceClips.update((prev) =>
      prev.map((c) =>
        c.id === id
          ? {
            ...c,
            thumbnailUrl: c.thumbnailUrl ?? frames[0],
            thumbnails: [...frames],
          }
          : c
      )
    );
  }

  flushActiveClipToSequence(): void {
    const activeId = this.activeSequenceClipId();
    const file = this.file();
    const url = this.sourceUrl();
    if (!activeId || !file || !url) return;
    this.sequenceClips.update((prev) =>
      prev.map((c) =>
        c.id === activeId
          ? {
            ...c,
            file,
            name: this.displayFilename() || file.name,
            url,
            sourceKind: this.sourceKind(),
            meta: { ...this.videoMeta() },
            hasAudioTrack: this.hasAudioTrack(),
            trimStart: this.trimStart(),
            trimEnd: this.trimEnd(),
            videoEditor: cloneVideoEditorConfig(this.videoEditor()),
            gif: cloneGifConfig(this.gif()),
            annotations: this.annotations().map((a) => ({
              ...a,
              points: a.points ? a.points.map((pt) => ({ ...pt })) : undefined,
            })),
            appliedCrop: this.appliedCrop()
              ? { ...this.appliedCrop()!, rect: { ...this.appliedCrop()!.rect } }
              : null,
          }
          : c
      )
    );
  }

  private loadSequenceEntryIntoWorkspace(entry: SequenceClipEntry): void {
    this.activeSequenceClipId.set(entry.id);
    this.sourceKind.set(entry.sourceKind);
    this.file.set(entry.file);
    this.editedFilename.set(entry.name);
    this.sourceUrl.set(entry.url);
    this.videoMeta.set({ ...entry.meta });
    this.hasAudioTrack.set(entry.hasAudioTrack);
    this.trimStart.set(entry.trimStart);
    this.trimEnd.set(entry.trimEnd);
    this.videoEditor.set(cloneVideoEditorConfig(entry.videoEditor));
    this.gif.set(cloneGifConfig(entry.gif));
    this.annotations.set(
      entry.annotations.map((a) => ({
        ...a,
        points: a.points ? a.points.map((pt) => ({ ...pt })) : undefined,
      }))
    );
    this.appliedCrop.set(
      entry.appliedCrop
        ? { ...entry.appliedCrop, rect: { ...entry.appliedCrop.rect } }
        : null
    );
    this.selectedAnnotationId.set(null);
    this.selectedGifLayerId.set(null);
    this.pendingCropAspect.set(null);
    this.pendingCropRect.set(null);
    this.annotationToolState.update((prev) => ({
      ...prev,
      rangeStart: entry.trimStart,
      rangeEnd: entry.trimEnd || entry.meta.duration,
    }));
    this.error.set(null);
  }

  private isUrlReferencedInHistory(url: string): boolean {
    for (const snap of this.undoStack()) {
      if (snap.sequenceClips?.some((c) => c.url === url)) return true;
    }
    for (const snap of this.redoStack()) {
      if (snap.sequenceClips?.some((c) => c.url === url)) return true;
    }
    return false;
  }

  updateAnnotationToolState(patch: Partial<AnnotationToolState>): void {
    this.annotationToolState.update((prev) => ({ ...prev, ...patch }));
  }

  setBoundaryTransition(
    leftClipId: string,
    rightClipId: string,
    patch: Partial<TransitionSpec>
  ): void {
    const key = buildBoundaryKey(leftClipId, rightClipId);
    const cur = this.boundaryTransitions()[key] ?? DEFAULT_TRANSITION_SPEC;
    const next: TransitionSpec = {
      type: patch.type ?? cur.type,
      durationSec: clampTransitionDuration(patch.durationSec ?? cur.durationSec),
    };
    this.recordHistory();
    this.boundaryTransitions.update((prev) => ({
      ...prev,
      [key]: next,
    }));
  }

  getBoundaryTransition(leftClipId: string, rightClipId: string): TransitionSpec {
    return this.boundaryTransitions()[buildBoundaryKey(leftClipId, rightClipId)] ?? DEFAULT_TRANSITION_SPEC;
  }

  setStartTransition(patch: Partial<TransitionSpec>): void {
    const cur = this.startTransition();
    this.recordHistory();
    this.startTransition.set({
      type: patch.type ?? cur.type,
      durationSec: clampTransitionDuration(patch.durationSec ?? cur.durationSec),
    });
  }

  setEndTransition(patch: Partial<TransitionSpec>): void {
    const cur = this.endTransition();
    this.recordHistory();
    this.endTransition.set({
      type: patch.type ?? cur.type,
      durationSec: clampTransitionDuration(patch.durationSec ?? cur.durationSec),
    });
  }

  removeSequenceLayerItem(clipId: string, source: 'layer' | 'annotation', itemId: string): void {
    this.flushActiveClipToSequence();
    this.recordHistory();
    if (clipId === this.activeSequenceClipId()) {
      if (source === 'layer') {
        this.gif.update((prev) => ({ ...prev, layers: prev.layers.filter((l) => l.id !== itemId) }));
        if (this.selectedGifLayerId() === itemId) this.selectedGifLayerId.set(null);
      } else {
        this.annotations.update((prev) => prev.filter((a) => a.id !== itemId));
        if (this.selectedAnnotationId() === itemId) this.selectedAnnotationId.set(null);
      }
      this.flushActiveClipToSequence();
      return;
    }
    this.sequenceClips.update((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        if (source === 'layer') {
          return { ...c, gif: { ...c.gif, layers: c.gif.layers.filter((l) => l.id !== itemId) } };
        }
        return { ...c, annotations: c.annotations.filter((a) => a.id !== itemId) };
      })
    );
  }

  reorderSequenceLayerItems(
    clipId: string,
    source: 'layer' | 'annotation',
    fromIndex: number,
    toIndex: number
  ): void {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    this.flushActiveClipToSequence();
    const targetClip = this.sequenceClips().find((c) => c.id === clipId);
    if (!targetClip) return;
    const len = source === 'layer' ? targetClip.gif.layers.length : targetClip.annotations.length;
    if (fromIndex >= len || toIndex >= len) return;
    this.recordHistory();

    const move = <T,>(arr: readonly T[]): T[] => {
      const next = [...arr];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    };

    if (clipId === this.activeSequenceClipId()) {
      if (source === 'layer') {
        this.gif.update((prev) => ({ ...prev, layers: move(prev.layers) }));
      } else {
        this.annotations.update((prev) => move(prev));
      }
      this.flushActiveClipToSequence();
      return;
    }
    this.sequenceClips.update((prev) =>
      prev.map((c) => {
        if (c.id !== clipId) return c;
        if (source === 'layer') {
          return { ...c, gif: { ...c.gif, layers: move(c.gif.layers) } };
        }
        return { ...c, annotations: move(c.annotations) };
      })
    );
  }

  addAnnotation(ann: VideoAnnotation): void {
    this.recordHistory();
    this.annotations.update((prev) => [...prev, ann]);
    this.selectedAnnotationId.set(null);
    this.flushActiveClipToSequence();
  }

  updateAnnotation(id: string, patch: Partial<VideoAnnotation>, record = true): void {
    if (record) this.recordHistory();
    this.annotations.update((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
    );
    this.flushActiveClipToSequence();
  }

  removeAnnotation(id: string): void {
    this.recordHistory();
    this.annotations.update((prev) => prev.filter((a) => a.id !== id));
    if (this.selectedAnnotationId() === id) {
      this.selectedAnnotationId.set(null);
    }
    this.flushActiveClipToSequence();
  }

  clearAnnotations(): void {
    if (this.annotations().length === 0) return;
    this.recordHistory();
    this.annotations.set([]);
    this.selectedAnnotationId.set(null);
    this.flushActiveClipToSequence();
  }

  applyScopedCrop(config: ScopedCropConfig): void {
    this.recordHistory();
    this.appliedCrop.set(config);
    this.pendingCropAspect.set(null);
    this.pendingCropRect.set(null);
    this.videoEditor.update((prev) => ({
      ...prev,
      cropRect: config.scope === 'whole-clip' ? config.rect : null,
    }));
    this.annotationToolState.update((prev) => ({ ...prev, tool: 'select' }));
  }

  resetScopedCrop(): void {
    const hadCrop = Boolean(
      this.appliedCrop() || this.videoEditor().cropRect || this.videoEditor().crop !== 'original'
    );
    if (hadCrop) {
      this.recordHistory();
    }
    this.appliedCrop.set(null);
    this.pendingCropAspect.set(null);
    this.pendingCropRect.set(null);
    if (this.videoEditor().cropRect || this.videoEditor().crop !== 'original') {
      this.videoEditor.update((prev) => ({ ...prev, crop: 'original', cropRect: null }));
    }
  }

  addMarker(time: number, label?: string): ChapterMarker {
    const dur = this.videoMeta().duration;
    const safeTime = clamp(time, 0, dur > 0 ? dur : time);
    const list = this.markers();
    const entry: ChapterMarker = {
      id: `mk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: Number(safeTime.toFixed(2)),
      label: label?.trim() || `Marker ${list.length + 1}`,
    };
    this.markers.update((prev) =>
      [...prev, entry].sort((a, b) => a.time - b.time)
    );
    return entry;
  }

  renameMarker(id: string, nextLabel: string): void {
    const cleaned = nextLabel.trim();
    if (!cleaned) return;
    this.markers.update((prev) =>
      prev.map((m) => (m.id === id ? { ...m, label: cleaned } : m))
    );
  }

  removeMarker(id: string): void {
    this.markers.update((prev) => prev.filter((m) => m.id !== id));
  }

  setCustomAudio(next: CustomAudioConfig | null): void {
    const prev = this.customAudio();
    if (prev?.url && prev.url !== next?.url) {
      URL.revokeObjectURL(prev.url);
    }
    this.customAudio.set(next);
  }

  updateCustomAudio(patch: Partial<CustomAudioConfig>): void {
    const maxOffset = Math.max(0, this.selectedDuration() - 0.1);
    this.customAudio.update((prev) => {
      if (!prev) return null;
      const nextVol =
        patch.volumePercent !== undefined
          ? clamp(Math.round(patch.volumePercent), 0, 200)
          : prev.volumePercent;
      const nextOffset =
        patch.startOffsetSec !== undefined
          ? clamp(Number(patch.startOffsetSec) || 0, 0, maxOffset)
          : clamp(prev.startOffsetSec, 0, maxOffset);
      return {
        ...prev,
        ...patch,
        volumePercent: nextVol,
        startOffsetSec: Number(nextOffset.toFixed(1)),
      };
    });
  }

  addMergeClips(entries: readonly MergeClipEntry[]): void {
    if (entries.length === 0) return;
    this.recordHistory();
    this.mergeClips.update((prev) => [...prev, ...entries].slice(0, MAX_MERGE_CLIPS));
  }

  removeMergeClip(id: string): void {
    this.recordHistory();
    this.mergeClips.update((prev) => prev.filter((c) => c.id !== id));
  }

  reorderMergeClips(fromIndex: number, toIndex: number): void {
    const prevList = this.mergeClips();
    if (
      fromIndex < 0 ||
      fromIndex >= prevList.length ||
      toIndex < 0 ||
      toIndex >= prevList.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    this.recordHistory();
    this.mergeClips.update((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }

  clearMergeClips(): void {
    if (this.mergeClips().length === 0) return;
    this.recordHistory();
    this.mergeClips.set([]);
  }

  setVideoMeta(meta: VideoMeta, preserveTrimIfInitialized = false): void {
    const dur = Math.max(0, meta.duration);
    const cap = this.maxDurationSeconds();
    this.videoMeta.set({ ...meta, duration: dur });

    const curStart = this.trimStart();
    const curEnd = this.trimEnd();
    const hasExistingTrim = preserveTrimIfInitialized && curEnd > curStart && curEnd <= dur + 0.05;
    if (!hasExistingTrim) {
      const nextEnd = cap != null ? Math.min(dur, cap) : dur;
      this.trimStart.set(0);
      this.trimEnd.set(nextEnd);
      this.annotationToolState.update((prev) => ({
        ...prev,
        rangeStart: 0,
        rangeEnd: nextEnd,
      }));
    }
    this.flushActiveClipToSequence();
  }

  setTrimRange(start: number, end: number, record = true): void {
    const dur = this.videoMeta().duration;
    if (dur <= 0) return;
    if (record) this.recordHistory();
    const minGap = Math.min(MIN_CLIP_SECONDS, dur);
    const safeStart = clamp(start, 0, Math.max(0, dur - minGap));
    const safeEnd = clamp(end, Math.min(dur, safeStart + minGap), dur);
    this.trimStart.set(safeStart);
    this.trimEnd.set(safeEnd);
    this.flushActiveClipToSequence();
  }

  setOutput(artifact: OutputArtifact, extraArtifacts: readonly OutputArtifact[] = []): void {
    const prevOut = this.output();
    if (prevOut?.url && prevOut.url !== artifact.url) {
      URL.revokeObjectURL(prevOut.url);
    }
    const keepUrls = new Set([artifact.url, ...extraArtifacts.map((a) => a.url)]);
    for (const prevExtra of this.batchOutputs()) {
      if (prevExtra.url && !keepUrls.has(prevExtra.url)) {
        URL.revokeObjectURL(prevExtra.url);
      }
    }
    this.output.set(artifact);
    this.batchOutputs.set([...extraArtifacts]);
    this.screen.set('result');
  }

  editAgain(): void {
    if (!this.file()) {
      this.screen.set('hero');
      return;
    }
    this.screen.set('editor');
  }

  setError(error: UiErrorBanner | null): void {
    this.error.set(error);
  }

  renameFile(rawName: string): void {
    const file = this.file();
    if (!file) return;
    const nextName = sanitizeFilenamePreserveExt(rawName, file.name);
    if (!nextName) return;
    this.editedFilename.set(nextName);
    this.flushActiveClipToSequence();
  }

  renameOutput(rawName: string): void {
    const out = this.output();
    if (!out) return;
    const nextName = sanitizeFilenamePreserveExt(rawName, out.filename);
    if (!nextName) return;
    this.output.set({ ...out, filename: nextName });
    const batch = this.batchOutputs();
    if (batch.length > 0) {
      const nextBase = nextName.replace(/\.[^.]+$/, '');
      this.batchOutputs.set(
        batch.map((item) => {
          const extMatch = item.filename.match(/(\.[^.]+)$/);
          return {
            ...item,
            filename: extMatch ? `${nextBase}${extMatch[1]}` : nextName,
          };
        })
      );
    }
  }

  startOver(): void {
    this.revokeUrls();
    this.file.set(null);
    this.editedFilename.set('');
    this.sourceUrl.set(null);
    this.videoMeta.set({ duration: 0, width: 0, height: 0 });
    this.hasAudioTrack.set(null);
    this.trimStart.set(0);
    this.trimEnd.set(0);
    this.output.set(null);
    this.batchOutputs.set([]);
    this.error.set(null);
    this.undoStack.set([]);
    this.redoStack.set([]);
    this.mergeClips.set([]);
    this.markers.set([]);
    this.setCustomAudio(null);
    this.timelineZoom.set(1);
    this.annotations.set([]);
    this.selectedAnnotationId.set(null);
    this.activeGifPanel.set('filters');
    this.activeVideoEditorPanel.set('trim');
    this.pendingCropAspect.set(null);
    this.selectedGifLayerId.set(null);
    this.gif.update((prev) => ({
      ...prev,
      filter: 'none',
      filters: [],
      filterIntensity: 100,
      vibe: 'none',
      vibeIntensity: 80,
      layers: [],
      cropRect: null,
      crop: 'original',
      playOnce: false,
      loopMode: 'infinite',
      direction: 'forward',
    }));
    this.pendingCropRect.set(null);
    this.appliedCrop.set(null);
    this.sequenceClips.set([]);
    this.activeSequenceClipId.set(null);
    this.sequenceTransitionsEnabled.set(false);
    this.boundaryTransitions.set({});
    this.startTransition.set({ ...DEFAULT_TRANSITION_SPEC });
    this.endTransition.set({ ...DEFAULT_TRANSITION_SPEC });
    this.activeTransitionTarget.set(null);
    this.sourceKind.set('video');
    this.videoEditor.update((prev) => ({
      ...prev,
      startAnimation: { ...DEFAULT_START_ANIMATION },
    }));
    this.screen.set('hero');
  }

  private addRecentFile(file: File): void {
    const entry: RecentFileEntry = {
      id: `${file.name}-${file.size}`,
      file,
      name: file.name,
      size: file.size,
    };
    this.recentFiles.update((prev) => [
      entry,
      ...prev.filter((item) => item.id !== entry.id),
    ].slice(0, MAX_RECENT_FILES));
  }

  private captureSnapshot(): SettingsSnapshot {
    return cloneSnapshot({
      videoEditor: this.videoEditor(),
      gif: this.gif(),
      trimStart: this.trimStart(),
      trimEnd: this.trimEnd(),
      annotations: this.annotations(),
      appliedCrop: this.appliedCrop(),
      mergeClips: this.mergeClips(),
      sequenceClips: this.sequenceClips(),
      activeSequenceClipId: this.activeSequenceClipId(),
      boundaryTransitions: this.boundaryTransitions(),
      startTransition: this.startTransition(),
      endTransition: this.endTransition(),
    });
  }

  private restoreSnapshot(snap: SettingsSnapshot): void {
    const cloned = cloneSnapshot(snap);
    this.videoEditor.set(cloned.videoEditor);
    this.gif.set(cloned.gif);
    this.annotations.set(cloned.annotations);
    this.appliedCrop.set(cloned.appliedCrop);
    this.mergeClips.set(cloned.mergeClips);
    this.boundaryTransitions.set(cloneBoundaryTransitions(cloned.boundaryTransitions));
    this.startTransition.set(cloned.startTransition ? { ...cloned.startTransition } : { ...DEFAULT_TRANSITION_SPEC });
    this.endTransition.set(cloned.endTransition ? { ...cloned.endTransition } : { ...DEFAULT_TRANSITION_SPEC });
    if (cloned.sequenceClips) {
      const revivedUrlMap = new Map<string, string>();
      const revivedClips = cloned.sequenceClips.map((c) => {
        if (c.url && this.revokedUrlSet.has(c.url)) {
          let freshUrl = revivedUrlMap.get(c.url);
          if (!freshUrl) {
            freshUrl = URL.createObjectURL(c.file);
            revivedUrlMap.set(c.url, freshUrl);
          }
          const nextThumb =
            c.thumbnailUrl && this.revokedUrlSet.has(c.thumbnailUrl)
              ? c.thumbnailUrl === c.url
                ? freshUrl
                : null
              : c.thumbnailUrl;
          const nextThumbs = c.thumbnails?.map((t) =>
            this.revokedUrlSet.has(t) ? (t === c.url ? freshUrl! : t) : t
          );
          return { ...c, url: freshUrl, thumbnailUrl: nextThumb, thumbnails: nextThumbs };
        }
        return c;
      });
      this.sequenceClips.set(revivedClips);
      if (cloned.activeSequenceClipId) {
        const target = revivedClips.find((c) => c.id === cloned.activeSequenceClipId);
        if (target) {
          this.activeSequenceClipId.set(target.id);
          this.sourceKind.set(target.sourceKind);
          this.file.set(target.file);
          this.editedFilename.set(target.name);
          this.sourceUrl.set(target.url);
          this.videoMeta.set({ ...target.meta });
          this.hasAudioTrack.set(target.hasAudioTrack);
        }
      }
    }
    this.pendingCropAspect.set(null);
    this.pendingCropRect.set(null);
    if (this.videoMeta().duration > 0) {
      this.trimStart.set(cloned.trimStart);
      this.trimEnd.set(cloned.trimEnd);
    }
  }

  private recordHistory(): void {
    const current = this.captureSnapshot();
    this.undoStack.update((u) => [...u.slice(-(MAX_SETTINGS_HISTORY - 1)), current]);
    this.redoStack.set([]);
  }

  private capTrimToDuration(capSeconds: number | null): void {
    const dur = this.videoMeta().duration;
    if (dur <= 0) return;
    const start = this.trimStart();
    if (capSeconds != null) {
      const cap = Math.min(dur, start + capSeconds);
      const minGap = Math.min(MIN_CLIP_SECONDS, dur);
      this.trimEnd.set(Math.max(start + minGap, cap));
    } else if (start === 0) {
      this.trimEnd.set(dur);
    }
  }

  private revokeUrls(): void {
    const seen = new Set<string>();
    const safeRevoke = (u: string | null | undefined) => {
      if (u && !seen.has(u) && !this.revokedUrlSet.has(u)) {
        seen.add(u);
        this.revokedUrlSet.add(u);
        URL.revokeObjectURL(u);
      }
    };
    safeRevoke(this.sourceUrl());
    for (const seq of this.sequenceClips()) {
      safeRevoke(seq.url);
    }
    for (const snap of [...this.undoStack(), ...this.redoStack()]) {
      for (const seq of snap.sequenceClips ?? []) {
        safeRevoke(seq.url);
      }
    }
    safeRevoke(this.customAudio()?.url);
    safeRevoke(this.output()?.url);
    for (const b of this.batchOutputs()) {
      safeRevoke(b.url);
    }
  }
}
