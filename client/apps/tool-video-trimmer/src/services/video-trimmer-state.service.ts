import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import { clamp } from '../lib/format';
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
  type GifMakerPreset,
  type GifQuality,
  type LoopCountMode,
  type LoudnessTarget,
  type NormalizedCropRect,
  type OutputMode,
  type ResizePreset,
  type RotationAngle,
  type ScopedCropConfig,
  type SpeedMode,
  type TimelineZoom,
  type ToolVariant,
  type VideoAnnotation,
  type VideoEditorPreset,
  type VideoFormat,
} from '../lib/presets';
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
  targetMB: string;
  direction: GifDirection;
  speed: number;
  crop: CropAspect;
  cropRect: NormalizedCropRect | null;
  quality: GifQuality;
  frameDrop: FrameDropStep;
  exportFormat: GifExportFormat;
  captionText: string;
  captionPosition: CaptionPosition;
  captionSize: CaptionSize;
}

export interface SettingsSnapshot {
  videoEditor: VideoEditorConfig;
  gif: GifConfig;
  trimStart: number;
  trimEnd: number;
  annotations: VideoAnnotation[];
  appliedCrop: ScopedCropConfig | null;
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

function cloneSnapshot(s: SettingsSnapshot): SettingsSnapshot {
  return {
    videoEditor: {
      ...s.videoEditor,
      cropRect: s.videoEditor.cropRect ? { ...s.videoEditor.cropRect } : null,
    },
    gif: {
      ...s.gif,
      cropRect: s.gif.cropRect ? { ...s.gif.cropRect } : null,
    },
    trimStart: s.trimStart,
    trimEnd: s.trimEnd,
    annotations: s.annotations.map((a) => ({
      ...a,
      points: a.points ? a.points.map((pt) => ({ ...pt })) : undefined,
    })),
    appliedCrop: s.appliedCrop
      ? { ...s.appliedCrop, rect: { ...s.appliedCrop.rect } }
      : null,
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
  });

  readonly gif = signal<GifConfig>({
    fps: 12,
    width: 480,
    loopMode: 'infinite',
    customLoopCount: 2,
    targetMB: '',
    direction: 'forward',
    speed: 1,
    crop: 'original',
    cropRect: null,
    quality: 'balanced',
    frameDrop: 1,
    exportFormat: 'gif',
    captionText: '',
    captionPosition: 'bottom',
    captionSize: 'medium',
  });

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
      direction: preset.direction,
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
    this.gif.update((prev) => ({ ...prev, ...patch }));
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

  setFile(file: File, nextSourceUrl: string): void {
    this.revokeUrls();
    this.file.set(file);
    this.editedFilename.set(file.name);
    this.sourceUrl.set(nextSourceUrl);
    this.videoMeta.set({ duration: 0, width: 0, height: 0 });
    this.hasAudioTrack.set(null);
    this.trimStart.set(0);
    this.trimEnd.set(0);
    this.output.set(null);
    this.batchOutputs.set([]);
    this.error.set(null);
    this.undoStack.set([]);
    this.redoStack.set([]);
    this.markers.set([]);
    this.timelineZoom.set(1);
    this.annotations.set([]);
    this.selectedAnnotationId.set(null);
    this.pendingCropRect.set(null);
    this.appliedCrop.set(null);
    this.annotationToolState.set({
      tool: 'select',
      scope: 'time-range',
      color: '#EF4444',
      strokeWidth: 4,
      opacity: 1,
      rangeStart: 0,
      rangeEnd: 0,
    });
    this.addRecentFile(file);
    this.screen.set('editor');
  }

  updateAnnotationToolState(patch: Partial<AnnotationToolState>): void {
    this.annotationToolState.update((prev) => ({ ...prev, ...patch }));
  }

  addAnnotation(ann: VideoAnnotation): void {
    this.recordHistory();
    this.annotations.update((prev) => [...prev, ann]);
    this.selectedAnnotationId.set(null);
  }

  updateAnnotation(id: string, patch: Partial<VideoAnnotation>, record = true): void {
    if (record) this.recordHistory();
    this.annotations.update((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...patch } : a))
    );
  }

  removeAnnotation(id: string): void {
    this.recordHistory();
    this.annotations.update((prev) => prev.filter((a) => a.id !== id));
    if (this.selectedAnnotationId() === id) {
      this.selectedAnnotationId.set(null);
    }
  }

  clearAnnotations(): void {
    if (this.annotations().length === 0) return;
    this.recordHistory();
    this.annotations.set([]);
    this.selectedAnnotationId.set(null);
  }

  applyScopedCrop(config: ScopedCropConfig): void {
    this.recordHistory();
    this.appliedCrop.set(config);
    this.pendingCropRect.set(null);
    this.videoEditor.update((prev) => ({
      ...prev,
      cropRect: config.scope === 'whole-clip' ? config.rect : null,
    }));
    this.annotationToolState.update((prev) => ({ ...prev, tool: 'select' }));
  }

  resetScopedCrop(): void {
    const hadCrop = Boolean(this.appliedCrop() || this.videoEditor().cropRect);
    if (hadCrop) {
      this.recordHistory();
    }
    this.appliedCrop.set(null);
    this.pendingCropRect.set(null);
    if (this.videoEditor().cropRect) {
      this.videoEditor.update((prev) => ({ ...prev, cropRect: null }));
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
    this.mergeClips.update((prev) => [...prev, ...entries].slice(0, MAX_MERGE_CLIPS));
  }

  removeMergeClip(id: string): void {
    this.mergeClips.update((prev) => prev.filter((c) => c.id !== id));
  }

  reorderMergeClips(fromIndex: number, toIndex: number): void {
    this.mergeClips.update((prev) => {
      if (
        fromIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex < 0 ||
        toIndex >= prev.length ||
        fromIndex === toIndex
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }

  clearMergeClips(): void {
    this.mergeClips.set([]);
  }

  setVideoMeta(meta: VideoMeta): void {
    const dur = Math.max(0, meta.duration);
    const cap = this.maxDurationSeconds();
    this.videoMeta.set({ ...meta, duration: dur });
    this.trimStart.set(0);
    this.trimEnd.set(cap != null ? Math.min(dur, cap) : dur);
    this.annotationToolState.update((prev) => ({
      ...prev,
      rangeStart: 0,
      rangeEnd: cap != null ? Math.min(dur, cap) : dur,
    }));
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
    this.pendingCropRect.set(null);
    this.appliedCrop.set(null);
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
    });
  }

  private restoreSnapshot(snap: SettingsSnapshot): void {
    const cloned = cloneSnapshot(snap);
    this.videoEditor.set(cloned.videoEditor);
    this.gif.set(cloned.gif);
    this.annotations.set(cloned.annotations);
    this.appliedCrop.set(cloned.appliedCrop);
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
    const src = this.sourceUrl();
    if (src) URL.revokeObjectURL(src);
    const ca = this.customAudio();
    if (ca?.url) URL.revokeObjectURL(ca.url);
    const out = this.output();
    if (out?.url) URL.revokeObjectURL(out.url);
    const seen = new Set<string>(out?.url ? [out.url] : []);
    for (const b of this.batchOutputs()) {
      if (b.url && !seen.has(b.url)) {
        seen.add(b.url);
        URL.revokeObjectURL(b.url);
      }
    }
  }
}
