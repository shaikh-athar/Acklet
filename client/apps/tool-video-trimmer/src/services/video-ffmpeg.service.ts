import { Injectable, OnDestroy, signal } from '@angular/core';
import type { FFmpeg } from '@ffmpeg/ffmpeg';
import { clamp, formatBytes, getFileExtension, toSafeBaseName } from '../lib/format';
import {
  AUTO_GIF_BUDGET_BYTES,
  AUTO_GIF_HARD_LIMIT_BYTES,
  chooseAutoGifQuality,
  computeScaledHeight,
  getCropAspectRatio,
  getResizeTargetHeight,
} from '../lib/estimate';
import {
  decodeAnimatedMediaFromUrl,
  exportDecodedMediaFramesAsPngSequence,
} from '../lib/gif-frame-decoder';
import {
  buildFfmpegEffectsGraph,
  getBundledSticker,
  getStickerAssetUrl,
  renderAnimatedCaptionSequence,
  renderAnimatedStickerSequence,
  renderGifLayerOverlayPng,
} from '../lib/gif-studio';
import {
  DEFAULT_START_ANIMATION,
  clampStartAnimationDuration,
  renderImageClipWithStartAnimation,
  type StartAnimationConfig,
} from '../lib/start-animation';
import { isImageFile } from '../lib/validation';
import {
  renderAnnotationOverlayPng,
  resolveRelativeTimeWindow,
  toFfmpegHexColor,
} from '../lib/annotations';
import type {
  AspectMode,
  CaptionPosition,
  CaptionSize,
  CropAspect,
  CustomAudioMode,
  FrameDropStep,
  GifDirection,
  GifExportFormat,
  GifFilterId,
  GifLayerItem,
  GifQuality,
  GifVibeId,
  LoudnessTarget,
  MediaSourceKind,
  NormalizedCropRect,
  ResizePreset,
  RotationAngle,
  ScopedCropConfig,
  ToolVariant,
  VideoAnnotation,
  VideoFormat,
} from '../lib/presets';
import {
  buildBoundaryKey,
  buildXfadeFilterClause,
  resolveBoundaryTransitionDuration,
  resolveEdgeTransitionDuration,
  type TransitionSpec,
} from '../lib/transitions';
import type { SequenceClipEntry } from './video-trimmer-state.service';

export interface CustomAudioRequest {
  file: File;
  mode: CustomAudioMode;
  volumePercent: number;
  loop: boolean;
  startOffsetSec: number;
  applyFade: boolean;
}

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ProcessProgress {
  stage: string;
  /** 0..1 when determinate, null when indeterminate. */
  ratio: number | null;
}

export interface VideoProcessResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  formatLabel: 'MP4' | 'WebM' | 'GIF' | 'MP3' | 'M4A';
  duration: number;
  note: string;
  noteTone: 'success' | 'warn';
  beforeSizeBytes?: number;
  afterSizeBytes?: number;
  savedPercent?: number;
  operationName: string;
  autoSummary?: {
    fps: number;
    width: number;
    quality: GifQuality;
    frameDrop: FrameDropStep;
    loopType: 'Normal' | 'Reverse';
    playOnce: boolean;
  };
}

export interface TrimRequest {
  file: File;
  start: number;
  end: number;
  speed?: number;
  speedRamp?: boolean;
  crop?: CropAspect;
  aspectMode?: AspectMode;
  cropRect?: NormalizedCropRect | null;
  scopedCrop?: ScopedCropConfig | null;
  annotations?: readonly VideoAnnotation[];
  layers?: readonly GifLayerItem[];
  startAnimation?: StartAnimationConfig;
  sourceKind?: MediaSourceKind;
  resize?: ResizePreset;
  rotate?: RotationAngle;
  flipH?: boolean;
  flipV?: boolean;
  volumePercent?: number;
  mute?: boolean;
  customAudio?: CustomAudioRequest | null;
  fade?: boolean;
  loudness?: LoudnessTarget;
  format?: VideoFormat;
  sourceWidth?: number;
  sourceHeight?: number;
  onProgress: (p: ProcessProgress) => void;
  signal?: AbortSignal;
}

export interface GifRequest {
  file: File;
  start: number;
  end: number;
  fps?: number;
  width?: number;
  /** Total loops: null = infinite, 1 = play once, 2..20 = repeat count. */
  loopCount: number | null;
  targetMB: number | null;
  direction?: GifDirection;
  speed?: number;
  crop?: CropAspect;
  cropRect?: NormalizedCropRect | null;
  customCropWidth?: number;
  customCropHeight?: number;
  quality?: GifQuality;
  frameDrop?: FrameDropStep;
  exportFormat?: GifExportFormat;
  filter?: GifFilterId;
  filters?: readonly GifFilterId[];
  filterIntensity?: number;
  vibe?: GifVibeId;
  vibeIntensity?: number;
  layers?: readonly GifLayerItem[];
  annotations?: readonly VideoAnnotation[];
  startAnimation?: StartAnimationConfig;
  sourceKind?: MediaSourceKind;
  captionText?: string;
  captionPosition?: CaptionPosition;
  captionSize?: CaptionSize;
  sourceWidth?: number;
  sourceHeight?: number;
  autoQuality?: boolean;
  onProgress: (p: ProcessProgress) => void;
  signal?: AbortSignal;
}

export interface MergeClipInput {
  file: File;
  width: number;
  height: number;
  duration: number;
}

export interface MergeRequest {
  clips: readonly MergeClipInput[];
  resizeToMatch: boolean;
  onProgress: (p: ProcessProgress) => void;
  signal?: AbortSignal;
}

export interface SequenceExportRequest {
  variant: ToolVariant;
  clips: readonly SequenceClipEntry[];
  transitionsEnabled?: boolean;
  boundaryTransitions?: Readonly<Record<string, TransitionSpec>>;
  startTransition?: TransitionSpec | null;
  endTransition?: TransitionSpec | null;
  videoFormat?: 'mp4' | 'webm';
  loopCount?: number | null;
  onProgress: (p: ProcessProgress) => void;
  signal?: AbortSignal;
}

export class MergeDimensionMismatchError extends Error {
  constructor(
    public readonly clipDimensions: readonly string[],
    public readonly targetWidth: number,
    public readonly targetHeight: number
  ) {
    super(
      `Clip dimensions do not match (${clipDimensions.join(', ')}). Resize clips to ${targetWidth}×${targetHeight} to merge.`
    );
    this.name = 'MergeDimensionMismatchError';
  }
}

const FFMPEG_LOAD_TIMEOUT_MS = 35_000;

function buildSpatialCropFilter(
  crop: CropAspect,
  cropRect?: NormalizedCropRect | null,
  customRatio?: number | null
): string | null {
  if (cropRect && cropRect.w > 0.02 && cropRect.h > 0.02 && (cropRect.w < 0.99 || cropRect.h < 0.99 || cropRect.x > 0.01 || cropRect.y > 0.01)) {
    const w = clamp(cropRect.w, 0.05, 1).toFixed(4);
    const h = clamp(cropRect.h, 0.05, 1).toFixed(4);
    const x = clamp(cropRect.x, 0, 1 - Number(w)).toFixed(4);
    const y = clamp(cropRect.y, 0, 1 - Number(h)).toFixed(4);
    return `crop='max(2,trunc(iw*${w}/2)*2)':'max(2,trunc(ih*${h}/2)*2)':'trunc(iw*${x}/2)*2':'trunc(ih*${y}/2)*2'`;
  }
  const ratio = customRatio && customRatio > 0 ? customRatio : getCropAspectRatio(crop);
  if (ratio == null) return null;
  const r = ratio.toFixed(5);
  return `crop='if(gt(a,${r}),trunc(ih*${r}/2)*2,trunc(iw/2)*2)':'if(gt(a,${r}),trunc(ih/2)*2,trunc(iw/${r}/2)*2)'`;
}

function computeAspectPadTarget(
  srcW: number,
  srcH: number,
  rotate: RotationAngle,
  crop: CropAspect,
  resize: ResizePreset
): { width: number; height: number } {
  const ratio = getCropAspectRatio(crop) ?? 1;
  const orientedW = rotate === 90 || rotate === 270 ? srcH : srcW;
  const orientedH = rotate === 90 || rotate === 270 ? srcW : srcH;
  const baseW = orientedW > 0 ? orientedW : 1280;
  const baseH = orientedH > 0 ? orientedH : 720;
  const maxDim = getResizeTargetHeight(resize) ?? Math.max(baseW, baseH);

  let tw: number;
  let th: number;
  if (ratio >= 1) {
    tw = maxDim;
    th = maxDim / ratio;
  } else {
    th = maxDim;
    tw = maxDim * ratio;
  }
  const even = (n: number) => Math.max(16, Math.round(n / 2) * 2);
  return { width: even(tw), height: even(th) };
}

function resolveLoudnormFilter(target: LoudnessTarget): string | null {
  if (target === 'youtube') return 'loudnorm=I=-14:TP=-1.5:LRA=11';
  if (target === 'podcast') return 'loudnorm=I=-16:TP=-1.5:LRA=11';
  return null;
}

function buildRotateFlipFilters(
  rotate: RotationAngle,
  flipH: boolean,
  flipV: boolean
): string[] {
  const filters: string[] = [];
  if (rotate === 90) filters.push('transpose=1');
  else if (rotate === 180) filters.push('hflip', 'vflip');
  else if (rotate === 270) filters.push('transpose=2');
  if (flipH) filters.push('hflip');
  if (flipV) filters.push('vflip');
  return filters;
}

function buildDitherParams(quality: GifQuality): {
  maxColors: number;
  paletteUse: string;
} {
  switch (quality) {
    case 'sharp':
      return { maxColors: 256, paletteUse: 'dither=sierra2_4a' };
    case 'compact':
      return { maxColors: 128, paletteUse: 'dither=bayer:bayer_scale=4' };
    default:
      return { maxColors: 256, paletteUse: 'dither=bayer:bayer_scale=3' };
  }
}

export function resolveFfmpegLoopFlag(loopCount: number | null): string {
  if (loopCount == null) return '0'; // infinite loop
  if (loopCount <= 1) return '-1'; // play once
  return String(clamp(Math.round(loopCount) - 1, 1, 19));
}

async function renderCaptionOverlayPng(
  caption: string,
  width: number,
  height: number,
  position: CaptionPosition = 'bottom',
  size: CaptionSize = 'medium'
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  const trimmed = caption.trim();
  if (!trimmed) return null;

  const w = Math.max(240, Math.round(width));
  const h = Math.max(120, Math.round(height));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const sizeScale = size === 'small' ? 0.05 : size === 'large' ? 0.09 : 0.068;
  const fontSize = Math.max(14, Math.round(w * sizeScale));
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';

  const maxLineW = w * 0.88;
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxLineW) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  const lineHeight = Math.round(fontSize * 1.15);
  const edgePad = Math.max(10, Math.round(h * 0.06));
  const visibleLines = lines.slice(0, 3);
  const blockH = visibleLines.length * lineHeight;

  let startY: number;
  if (position === 'top') {
    ctx.textBaseline = 'top';
    startY = edgePad;
  } else if (position === 'center') {
    ctx.textBaseline = 'top';
    startY = Math.max(edgePad, Math.round((h - blockH) / 2));
  } else {
    ctx.textBaseline = 'bottom';
    startY = h - edgePad - (visibleLines.length - 1) * lineHeight;
  }

  visibleLines.forEach((line, idx) => {
    const y = startY + idx * lineHeight;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, Math.round(fontSize * 0.16));
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.9)';
    ctx.strokeText(line, w / 2, y);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(line, w / 2, y);
  });

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Lazy-loaded single-init ffmpeg.wasm service using Acklet's bundled single-threaded
 * core at `assets/ffmpeg/` (zero COOP/COEP headers required).
 */
interface ActiveAnnotationSpec {
  ann: VideoAnnotation;
  relStart: number;
  relEnd: number;
  wholeTrim: boolean;
}

type PreparedLayerSpec =
  | {
    kind: 'caption';
    isSequence: boolean;
    inputIdx: number;
    relStart: number;
    relEnd: number;
  }
  | {
    kind: 'sticker';
    isFullFrameSequence: boolean;
    isPreRasterizedSequence: boolean;
    inputIdx: number;
    relStart: number;
    relEnd: number;
    pxW: number;
    pxH: number;
    cx: number;
    cy: number;
    rotationDeg: number;
  };

function resolveVideoOutputDimensions(
  srcW: number,
  srcH: number,
  rotate: RotationAngle,
  flipH: boolean,
  flipV: boolean,
  crop: CropAspect,
  cropRect: NormalizedCropRect | null,
  resize: ResizePreset,
  aspectMode: AspectMode
): { width: number; height: number } {
  void flipH;
  void flipV;
  if (aspectMode === 'pad' && crop !== 'original' && !cropRect) {
    return computeAspectPadTarget(srcW, srcH, rotate, crop, resize);
  }
  const even = (n: number) => Math.max(16, Math.round(n / 2) * 2);
  let w = rotate === 90 || rotate === 270 ? srcH || 720 : srcW || 1280;
  let h = rotate === 90 || rotate === 270 ? srcW || 1280 : srcH || 720;
  if (cropRect && cropRect.w > 0.02 && cropRect.h > 0.02) {
    w = Math.round(w * cropRect.w);
    h = Math.round(h * cropRect.h);
  } else {
    const ratio = getCropAspectRatio(crop);
    if (ratio != null) {
      if (w / Math.max(1, h) > ratio) {
        w = Math.round(h * ratio);
      } else {
        h = Math.round(w / ratio);
      }
    }
  }
  const targetH = getResizeTargetHeight(resize);
  if (targetH != null && h > 0) {
    w = Math.round((w * targetH) / h);
    h = targetH;
  }
  return { width: even(w), height: even(h) };
}

function appendVideoFrameStartAnimation(
  vCur: string,
  anim: StartAnimationConfig | undefined,
  w: number,
  h: number,
  graphParts: string[]
): string {
  if (!anim || anim.kind === 'none') return vCur;
  const d = clampStartAnimationDuration(anim.durationSec);
  const ds = d.toFixed(3);
  if (anim.kind === 'fade-in') {
    graphParts.push(`${vCur}fade=t=in:st=0:d=${ds}[v_sanim]`);
    return '[v_sanim]';
  }
  const ew = Math.max(16, Math.round(w / 2) * 2);
  const eh = Math.max(16, Math.round(h / 2) * 2);
  const travelX = Math.max(16, Math.round(ew * 0.32));
  const travelY = Math.max(16, Math.round(eh * 0.32));
  const p = `min(1\\,max(0\\,t/${ds}))`;
  const invCube = `pow(1-${p}\\,3)`;

  let xExpr = '0';
  let yExpr = '0';
  if (anim.kind === 'slide-top') {
    yExpr = `-round(${travelY}*${invCube})`;
  } else if (anim.kind === 'slide-bottom') {
    yExpr = `round(${travelY}*${invCube})`;
  } else if (anim.kind === 'slide-left') {
    xExpr = `-round(${travelX}*${invCube})`;
  } else if (anim.kind === 'slide-right') {
    xExpr = `round(${travelX}*${invCube})`;
  } else if (anim.kind === 'pop-up') {
    const hopY = Math.max(14, Math.round(eh * 0.18));
    yExpr = `round(${hopY}*${invCube})`;
  } else if (anim.kind === 'pop-in') {
    // Center pop-in scale zoom over black frame canvas
    graphParts.push(
      `${vCur}split=2[vs_b][vs_f]`,
      `[vs_b]drawbox=c=0x0B0F19@1:t=fill[vs_bg]`,
      `[vs_f]scale=w='max(16,trunc(${ew}*(0.72+0.28*(1-${invCube}))/2)*2)':h='max(16,trunc(${eh}*(0.72+0.28*(1-${invCube}))/2)*2)':eval=frame[vs_fg]`,
      `[vs_bg][vs_fg]overlay=x='(W-w)/2':y='(H-h)/2':shortest=1[v_sanim]`
    );
    return '[v_sanim]';
  }

  graphParts.push(
    `${vCur}split=2[vs_b][vs_f]`,
    `[vs_b]drawbox=c=0x0B0F19@1:t=fill[vs_bg]`,
    `[vs_bg][vs_f]overlay=x='${xExpr}':y='${yExpr}':shortest=1[v_sanim]`
  );
  return '[v_sanim]';
}

@Injectable({ providedIn: 'root' })
export class VideoFfmpegService implements OnDestroy {
  readonly status = signal<EngineStatus>('idle');
  readonly loadError = signal<string | null>(null);

  private ffmpeg: FFmpeg | null = null;
  private loadPromise: Promise<FFmpeg> | null = null;
  private activeProgressCb: ((progress: number, timeUs: number) => void) | null = null;
  private lastLogs: string[] = [];

  ngOnDestroy(): void {
    this.reset();
  }

  reset(): void {
    if (this.ffmpeg) {
      try {
        this.ffmpeg.terminate();
      } catch {
        // ignore termination error
      }
      this.ffmpeg = null;
    }
    this.loadPromise = null;
    this.activeProgressCb = null;
    this.lastLogs = [];
    this.status.set('idle');
  }

  async ensureLoaded(onProgress?: (p: ProcessProgress) => void): Promise<FFmpeg> {
    if (this.ffmpeg?.loaded) {
      this.status.set('ready');
      return this.ffmpeg;
    }
    if (this.loadPromise) {
      return this.loadPromise;
    }

    if (typeof WebAssembly === 'undefined' || typeof Worker === 'undefined') {
      const techMsg =
        'WebAssembly or Web Workers are unavailable in this browser environment.';
      console.error('[VideoFfmpegService] Unsupported environment:', techMsg);
      const userMsg =
        'Your browser does not support in-browser video editing. Please try an updated browser.';
      this.status.set('error');
      this.loadError.set(userMsg);
      throw new Error(userMsg);
    }

    this.status.set('loading');
    this.loadError.set(null);
    onProgress?.({ stage: 'Preparing video engine…', ratio: null });

    this.loadPromise = this.initFfmpeg();
    try {
      const instance = await this.loadPromise;
      this.status.set('ready');
      return instance;
    } catch (err) {
      console.error('[VideoFfmpegService] Failed to initialize video engine:', err, this.lastLogs);
      const msg = 'Could not start the video engine right now. Please try again.';
      this.status.set('error');
      this.loadError.set(msg);
      this.loadPromise = null;
      throw new Error(msg);
    }
  }

  async trimVideo(req: TrimRequest): Promise<VideoProcessResult> {
    const {
      file,
      start,
      end,
      speed = 1,
      speedRamp = false,
      crop = 'original',
      aspectMode = 'crop',
      cropRect = null,
      scopedCrop = null,
      annotations = [],
      layers = [],
      startAnimation = DEFAULT_START_ANIMATION,
      sourceKind = 'video',
      resize = 'original',
      rotate = 0,
      flipH = false,
      flipV = false,
      volumePercent = 100,
      mute = false,
      customAudio = null,
      fade = false,
      loudness = 'off',
      format,
      sourceWidth = 1280,
      sourceHeight = 720,
      onProgress,
      signal,
    } = req;
    const isImage = sourceKind === 'image' || isImageFile(file);
    const rawDuration = Math.max(0.1, end - start);
    const outDuration = speedRamp
      ? rawDuration * 0.25 / 0.5 + rawDuration * 0.5 + rawDuration * 0.25 / 1.75
      : rawDuration / (speed > 0 ? speed : 1);
    const inExt = getFileExtension(file.name) || (isImage ? 'png' : 'mp4');
    const targetFormat: VideoFormat = format ?? (inExt === 'webm' ? 'webm' : 'mp4');

    const isAudioOnly = targetFormat === 'mp3' || targetFormat === 'm4a';
    const isWebmOut = targetFormat === 'webm';
    const inName = `input.${inExt}`;
    const outName = isAudioOnly
      ? targetFormat === 'mp3'
        ? 'output.mp3'
        : 'output.m4a'
      : isWebmOut
        ? 'output.webm'
        : 'output.mp4';
    const mimeType = isAudioOnly
      ? targetFormat === 'mp3'
        ? 'audio/mpeg'
        : 'audio/mp4'
      : isWebmOut
        ? 'video/webm'
        : 'video/mp4';
    const formatLabel = isAudioOnly
      ? targetFormat === 'mp3'
        ? 'MP3'
        : 'M4A'
      : isWebmOut
        ? 'WebM'
        : 'MP4';

    const scopedCropWin =
      !isAudioOnly && scopedCrop
        ? resolveRelativeTimeWindow(scopedCrop, start, end)
        : null;
    const isScopedTimedCrop = Boolean(
      scopedCrop &&
      scopedCropWin &&
      scopedCrop.scope !== 'whole-clip' &&
      scopedCrop.rect.w > 0.02 &&
      scopedCrop.rect.h > 0.02
    );
    const effectiveWholeCropRect =
      scopedCrop && scopedCrop.scope === 'whole-clip'
        ? scopedCrop.rect
        : cropRect;
    const hasDragCrop = Boolean(
      effectiveWholeCropRect &&
      effectiveWholeCropRect.w > 0.02 &&
      effectiveWholeCropRect.h > 0.02 &&
      (effectiveWholeCropRect.w < 0.99 ||
        effectiveWholeCropRect.h < 0.99 ||
        effectiveWholeCropRect.x > 0.01 ||
        effectiveWholeCropRect.y > 0.01)
    );
    const activeCustomAudio = !isAudioOnly ? customAudio : null;
    const activeAnnotations: ActiveAnnotationSpec[] = !isAudioOnly
      ? annotations
        .map((ann) => {
          const win = resolveRelativeTimeWindow(ann, start, end);
          return win ? { ann, ...win } : null;
        })
        .filter((item): item is ActiveAnnotationSpec => item !== null)
      : [];
    const hasAnnotations = activeAnnotations.length > 0;
    const activeLayers = !isAudioOnly ? layers : [];
    const hasLayers = activeLayers.length > 0;
    const hasVideoStartAnim = !isImage && !isAudioOnly && startAnimation.kind !== 'none';
    const usePadBlur = !isAudioOnly && aspectMode === 'pad' && crop !== 'original' && !hasDragCrop && !isScopedTimedCrop;
    const canStreamCopy =
      !isImage &&
      !isAudioOnly &&
      !speedRamp &&
      speed === 1 &&
      crop === 'original' &&
      !hasDragCrop &&
      !isScopedTimedCrop &&
      !hasAnnotations &&
      !hasLayers &&
      !hasVideoStartAnim &&
      !activeCustomAudio &&
      resize === 'original' &&
      rotate === 0 &&
      !flipH &&
      !flipV &&
      !mute &&
      volumePercent === 100 &&
      !fade &&
      loudness === 'off' &&
      ((isWebmOut && inExt === 'webm') || (!isWebmOut && inExt !== 'webm'));

    const ffmpeg = await this.ensureLoaded(onProgress);
    this.throwIfAborted(signal);

    const { fetchFile } = await import('@ffmpeg/util');
    this.lastLogs = [];
    onProgress({
      stage: isImage ? 'Preparing image frame…' : 'Reading video into browser memory…',
      ratio: null,
    });

    const writtenOverlayFiles: string[] = [];
    let primaryInputArgs: string[];
    const evenSrcW = Math.max(16, Math.round((sourceWidth || 1280) / 2) * 2);
    const evenSrcH = Math.max(16, Math.round((sourceHeight || 720) / 2) * 2);

    if (isImage) {
      primaryInputArgs = await this.writeImageSequenceInput(
        ffmpeg,
        file,
        evenSrcW,
        evenSrcH,
        rawDuration,
        15,
        startAnimation,
        writtenOverlayFiles,
        signal
      );
    } else {
      await ffmpeg.writeFile(inName, await fetchFile(file));
      this.throwIfAborted(signal);
      primaryInputArgs = ['-ss', start.toFixed(3), '-t', rawDuration.toFixed(3), '-i', inName];
    }

    let customAudioName: string | null = null;
    if (activeCustomAudio) {
      const caExt = getFileExtension(activeCustomAudio.file.name) || 'mp3';
      customAudioName = `custom_audio.${caExt}`;
      await ffmpeg.writeFile(customAudioName, await fetchFile(activeCustomAudio.file));
      this.throwIfAborted(signal);
    }

    let nextInputIdx = 1;
    const annotationOverlayInputMap = new Map<string, number>();
    const annInputArgs: string[] = [];
    if (hasAnnotations) {
      nextInputIdx = await this.prepareAnnotationOverlayInputs(
        ffmpeg,
        activeAnnotations,
        evenSrcW,
        evenSrcH,
        nextInputIdx,
        annInputArgs,
        writtenOverlayFiles,
        annotationOverlayInputMap,
        signal
      );
    }

    const layerOutDims = resolveVideoOutputDimensions(
      evenSrcW,
      evenSrcH,
      rotate,
      flipH,
      flipV,
      crop,
      effectiveWholeCropRect,
      resize,
      aspectMode
    );
    const layerInputArgs: string[] = [];
    let layerSpecs: PreparedLayerSpec[] = [];
    if (hasLayers) {
      const res = await this.prepareLayerOverlayInputs(
        ffmpeg,
        fetchFile,
        activeLayers,
        layerOutDims.width,
        layerOutDims.height,
        15,
        start,
        end,
        nextInputIdx,
        writtenOverlayFiles,
        signal
      );
      nextInputIdx = res.nextInputIdx;
      layerInputArgs.push(...res.extraInputArgs);
      layerSpecs = res.layerSpecs;
    }

    const bindProgress = (stage: string) => {
      this.activeProgressCb = (progress, timeUs) => {
        let ratio = Number.isFinite(progress) && progress >= 0 ? progress : NaN;
        if (Number.isFinite(timeUs) && timeUs > 0 && outDuration > 0) {
          ratio = timeUs / 1_000_000 / outDuration;
        }
        onProgress({
          stage,
          ratio: Number.isFinite(ratio) ? clamp(ratio, 0, 0.99) : null,
        });
      };
    };

    try {
      let bytes: Uint8Array | null = null;

      if (canStreamCopy) {
        bindProgress('Trimming video…');
        onProgress({ stage: 'Trimming video…', ratio: null });
        const copyArgs = [
          '-ss',
          start.toFixed(3),
          '-i',
          inName,
          '-t',
          rawDuration.toFixed(3),
          '-c',
          'copy',
          '-avoid_negative_ts',
          'make_zero',
        ];
        if (!isWebmOut) copyArgs.push('-movflags', '+faststart');
        copyArgs.push('-y', outName);

        const ret = await ffmpeg.exec(copyArgs, undefined, { signal });
        this.throwIfAborted(signal);
        if (ret === 0) {
          try {
            const data = await ffmpeg.readFile(outName);
            if (data instanceof Uint8Array && data.byteLength > 256) {
              bytes = data;
            }
          } catch {
            bytes = null;
          }
        }
      }

      if (!bytes) {
        const useFilterComplex =
          !isAudioOnly &&
          (isImage ||
            hasAnnotations ||
            hasLayers ||
            hasVideoStartAnim ||
            isScopedTimedCrop ||
            usePadBlur ||
            speedRamp ||
            Boolean(activeCustomAudio));

        const audioTailFilters: string[] = [];
        const stripOrigAudio =
          isImage ||
          (!isAudioOnly &&
            (mute || volumePercent <= 0 || activeCustomAudio?.mode === 'replace'));
        if (!stripOrigAudio) {
          if (!speedRamp && speed !== 1 && speed >= 0.5 && speed <= 2) {
            audioTailFilters.push(`atempo=${speed}`);
          }
          if (volumePercent !== 100 && volumePercent > 0) {
            audioTailFilters.push(`volume=${(volumePercent / 100).toFixed(2)}`);
          }
          const loudnormExpr = resolveLoudnormFilter(loudness);
          if (loudnormExpr) {
            audioTailFilters.push(loudnormExpr);
          }
          if (fade && outDuration > 0.7) {
            const fadeDur = Math.min(0.35, outDuration / 4).toFixed(2);
            const fadeOutStart = Math.max(0, outDuration - Number(fadeDur)).toFixed(2);
            audioTailFilters.push(
              `afade=t=in:st=0:d=${fadeDur}`,
              `afade=t=out:st=${fadeOutStart}:d=${fadeDur}`
            );
          }
        }

        const runEncode = async (includeOrigAudio: boolean): Promise<number> => {
          const encodeHasAudioOut = includeOrigAudio || Boolean(activeCustomAudio);
          this.lastLogs = [];
          const stageMsg = isAudioOnly
            ? `Extracting ${formatLabel} audio…`
            : canStreamCopy
              ? 'Re-encoding trimmed clip…'
              : 'Rendering edited video…';
          bindProgress(stageMsg);
          onProgress({ stage: stageMsg, ratio: 0 });
          const encodeArgs = [...primaryInputArgs, ...annInputArgs, ...layerInputArgs];
          let customAudioInputIdx = -1;
          if (activeCustomAudio && customAudioName) {
            customAudioInputIdx = nextInputIdx;
            if (activeCustomAudio.loop) {
              encodeArgs.push('-stream_loop', '-1');
            }
            encodeArgs.push('-i', customAudioName);
          }

          if (isAudioOnly) {
            encodeArgs.push('-vn');
            if (audioTailFilters.length > 0) {
              encodeArgs.push('-af', audioTailFilters.join(','));
            }
            if (targetFormat === 'mp3') {
              encodeArgs.push('-c:a', 'libmp3lame', '-q:a', '2');
            } else {
              encodeArgs.push('-c:a', 'aac', '-b:a', '192k');
            }
          } else if (!useFilterComplex) {
            const videoFilters: string[] = [];
            videoFilters.push(...buildRotateFlipFilters(rotate, flipH, flipV));
            const cropExpr = buildSpatialCropFilter(crop, effectiveWholeCropRect);
            if (cropExpr) videoFilters.push(cropExpr);

            const resizeHeight = getResizeTargetHeight(resize);
            if (resizeHeight != null) {
              videoFilters.push(`scale=-2:${resizeHeight}`);
            }
            if (speed !== 1 && speed > 0) {
              videoFilters.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);
            }
            if (fade && outDuration > 0.7) {
              const fadeDur = Math.min(0.35, outDuration / 4).toFixed(2);
              const fadeOutStart = Math.max(0, outDuration - Number(fadeDur)).toFixed(2);
              videoFilters.push(
                `fade=t=in:st=0:d=${fadeDur}`,
                `fade=t=out:st=${fadeOutStart}:d=${fadeDur}`
              );
            }
            videoFilters.push(`scale='trunc(iw/2)*2':'trunc(ih/2)*2'`);

            if (videoFilters.length > 0) {
              encodeArgs.push('-vf', videoFilters.join(','));
            }
            if (!encodeHasAudioOut) {
              encodeArgs.push('-an');
            } else if (audioTailFilters.length > 0) {
              encodeArgs.push('-af', audioTailFilters.join(','));
            }
          } else {
            const graphParts: string[] = ['[0:v]format=yuv420p[v_in]'];
            let vCur = '[v_in]';
            let aCur = includeOrigAudio && !stripOrigAudio ? '[0:a]' : null;
            const refW = sourceWidth > 0 ? sourceWidth : 1280;
            const refH = sourceHeight > 0 ? sourceHeight : 720;

            // 1. Apply source-space frame annotations while coordinates align 1:1 with preview
            if (hasAnnotations) {
              vCur = this.appendAnnotationsToFilterGraph(
                vCur,
                activeAnnotations,
                annotationOverlayInputMap,
                refW,
                refH,
                graphParts
              );
            }

            // 2. Spatial transforms (time-scoped crop, rotate/flip, crop OR pad-with-blur, resize)
            if (isScopedTimedCrop && scopedCrop && scopedCropWin) {
              const cw = clamp(scopedCrop.rect.w, 0.05, 1).toFixed(4);
              const ch = clamp(scopedCrop.rect.h, 0.05, 1).toFixed(4);
              const cx = clamp(scopedCrop.rect.x, 0, 1 - Number(cw)).toFixed(4);
              const cy = clamp(scopedCrop.rect.y, 0, 1 - Number(ch)).toFixed(4);
              const evenSrcW = Math.max(16, Math.round((sourceWidth || 1280) / 2) * 2);
              const evenSrcH = Math.max(16, Math.round((sourceHeight || 720) / 2) * 2);
              const cropEnable = `between(t,${scopedCropWin.relStart.toFixed(3)},${scopedCropWin.relEnd.toFixed(3)})`;
              graphParts.push(
                `${vCur}split=2[vc_orig][vc_sub]`,
                `[vc_sub]crop='max(4,trunc(iw*${cw}/2)*2)':'max(4,trunc(ih*${ch}/2)*2)':'trunc(iw*${cx}/2)*2':'trunc(ih*${cy}/2)*2',scale=${evenSrcW}:${evenSrcH}:force_original_aspect_ratio=decrease,pad=${evenSrcW}:${evenSrcH}:(ow-iw)/2:(oh-ih)/2:black[vc_win]`,
                `[vc_orig][vc_win]overlay=0:0:enable='${cropEnable}'[v_sc_crop]`
              );
              vCur = '[v_sc_crop]';
            }

            const prePadFilters = [...buildRotateFlipFilters(rotate, flipH, flipV)];
            if (usePadBlur) {
              if (prePadFilters.length > 0) {
                graphParts.push(`${vCur}${prePadFilters.join(',')}[v_orient]`);
                vCur = '[v_orient]';
              }
              const padTarget = computeAspectPadTarget(sourceWidth, sourceHeight, rotate, crop, resize);
              graphParts.push(
                `${vCur}split=2[vp_bg][vp_fg]`,
                `[vp_bg]scale=${padTarget.width}:${padTarget.height}:force_original_aspect_ratio=increase,crop=${padTarget.width}:${padTarget.height},gblur=sigma=16[vp_bg_b]`,
                `[vp_fg]scale=${padTarget.width}:${padTarget.height}:force_original_aspect_ratio=decrease[vp_fg_s]`,
                `[vp_bg_b][vp_fg_s]overlay=(W-w)/2:(H-h)/2[v_pad_out]`
              );
              vCur = '[v_pad_out]';
            } else {
              const cropExpr = buildSpatialCropFilter(crop, effectiveWholeCropRect);
              if (cropExpr) prePadFilters.push(cropExpr);
              const resizeHeight = getResizeTargetHeight(resize);
              if (resizeHeight != null) prePadFilters.push(`scale=-2:${resizeHeight}`);
              if (prePadFilters.length > 0) {
                graphParts.push(`${vCur}${prePadFilters.join(',')}[v_spatial]`);
                vCur = '[v_spatial]';
              }
            }

            // 3. Temporal Speed Ramp (0.5x start -> 1x middle -> 1.75x end) or flat speed
            if (speedRamp && rawDuration >= 1.2) {
              const t1 = (rawDuration * 0.25).toFixed(3);
              const t2 = (rawDuration * 0.75).toFixed(3);
              const tEnd = rawDuration.toFixed(3);
              graphParts.push(
                `${vCur}setpts=PTS-STARTPTS,split=3[vr0][vr1][vr2]`,
                `[vr0]trim=0:${t1},setpts=2.0*(PTS-STARTPTS)[vr0s]`,
                `[vr1]trim=${t1}:${t2},setpts=1.0*(PTS-STARTPTS)[vr1s]`,
                `[vr2]trim=${t2}:${tEnd},setpts=0.5714*(PTS-STARTPTS)[vr2s]`,
                `[vr0s][vr1s][vr2s]concat=n=3:v=1:a=0[v_ramped]`
              );
              vCur = '[v_ramped]';
              if (aCur) {
                graphParts.push(
                  `${aCur}asetpts=PTS-STARTPTS,asplit=3[ar0][ar1][ar2]`,
                  `[ar0]atrim=0:${t1},asetpts=PTS-STARTPTS,atempo=0.5[ar0s]`,
                  `[ar1]atrim=${t1}:${t2},asetpts=PTS-STARTPTS,atempo=1.0[ar1s]`,
                  `[ar2]atrim=${t2}:${tEnd},asetpts=PTS-STARTPTS,atempo=1.75[ar2s]`,
                  `[ar0s][ar1s][ar2s]concat=n=3:v=0:a=1[a_ramped]`
                );
                aCur = '[a_ramped]';
              }
            } else if (speed !== 1 && speed > 0) {
              graphParts.push(`${vCur}setpts=${(1 / speed).toFixed(4)}*PTS[v_spd]`);
              vCur = '[v_spd]';
            }

            // 3.5 Start-of-clip animation on video frames + captions/GIF/emoji overlays
            if (hasVideoStartAnim) {
              vCur = appendVideoFrameStartAnimation(
                vCur,
                startAnimation,
                layerOutDims.width,
                layerOutDims.height,
                graphParts
              );
            }

            if (layerSpecs.length > 0) {
              graphParts.push(
                `${vCur}scale=${layerOutDims.width}:${layerOutDims.height}:flags=lanczos[v_lyr_base]`
              );
              vCur = '[v_lyr_base]';
              vCur = this.appendLayersToFilterGraph(vCur, layerSpecs, 15, graphParts);
            }

            // 4. Final fade + even pixel bounds
            const tailV: string[] = [];
            if (fade && outDuration > 0.7) {
              const fadeDur = Math.min(0.35, outDuration / 4).toFixed(2);
              const fadeOutStart = Math.max(0, outDuration - Number(fadeDur)).toFixed(2);
              tailV.push(
                `fade=t=in:st=0:d=${fadeDur}`,
                `fade=t=out:st=${fadeOutStart}:d=${fadeDur}`
              );
            }
            tailV.push(`scale='trunc(iw/2)*2':'trunc(ih/2)*2'`);
            graphParts.push(`${vCur}${tailV.join(',')}[v_final]`);

            if (aCur && audioTailFilters.length > 0) {
              graphParts.push(`${aCur}${audioTailFilters.join(',')}[a_orig_ready]`);
              aCur = '[a_orig_ready]';
            }

            if (activeCustomAudio && customAudioInputIdx >= 0) {
              const caOffset = clamp(activeCustomAudio.startOffsetSec, 0, Math.max(0, outDuration - 0.05));
              const caWindow = Math.max(0.05, outDuration - caOffset);
              const caFilters: string[] = [
                `atrim=0:${caWindow.toFixed(3)}`,
                'asetpts=PTS-STARTPTS',
              ];
              if (activeCustomAudio.volumePercent !== 100) {
                caFilters.push(`volume=${(activeCustomAudio.volumePercent / 100).toFixed(2)}`);
              }
              if ((activeCustomAudio.applyFade || fade) && caWindow > 0.7) {
                const caFadeDur = Math.min(0.35, caWindow / 4).toFixed(2);
                const caFadeOut = Math.max(0, caWindow - Number(caFadeDur)).toFixed(2);
                caFilters.push(
                  `afade=t=in:st=0:d=${caFadeDur}`,
                  `afade=t=out:st=${caFadeOut}:d=${caFadeDur}`
                );
              }
              if (caOffset > 0.01) {
                const delayMs = Math.round(caOffset * 1000);
                caFilters.push(`adelay=${delayMs}|${delayMs}`);
              }
              caFilters.push(`apad=whole_dur=${outDuration.toFixed(3)}`, `atrim=0:${outDuration.toFixed(3)}`);

              graphParts.push(`[${customAudioInputIdx}:a]${caFilters.join(',')}[a_custom_ready]`);

              if (aCur && activeCustomAudio.mode === 'mix') {
                graphParts.push(`${aCur}[a_custom_ready]amix=inputs=2:duration=first:normalize=0[a_final]`);
                aCur = '[a_final]';
              } else {
                aCur = '[a_custom_ready]';
              }
            }

            encodeArgs.push('-filter_complex', graphParts.join(';'), '-map', '[v_final]');
            if (aCur === '[0:a]') {
              // Unfiltered input audio must map via stream specifier `0:a?` (not a filtergraph pad label)
              encodeArgs.push('-map', '0:a?');
            } else if (aCur) {
              encodeArgs.push('-map', aCur);
            } else {
              encodeArgs.push('-an');
            }
          }

          if (!isAudioOnly) {
            if (isWebmOut) {
              encodeArgs.push('-c:v', 'libvpx', '-crf', '30', '-b:v', '0', '-pix_fmt', 'yuv420p');
              if (encodeHasAudioOut) encodeArgs.push('-c:a', 'libvorbis');
            } else {
              encodeArgs.push(
                '-c:v',
                'libx264',
                '-preset',
                'veryfast',
                '-crf',
                '23',
                '-pix_fmt',
                'yuv420p',
                '-movflags',
                '+faststart'
              );
              if (encodeHasAudioOut) encodeArgs.push('-c:a', 'aac');
            }
          }

          encodeArgs.push('-y', outName);
          return ffmpeg.exec(encodeArgs, undefined, { signal });
        };

        let ret = await runEncode(!stripOrigAudio);
        this.throwIfAborted(signal);
        if (ret !== 0 && !isAudioOnly && !stripOrigAudio) {
          console.warn('[VideoFfmpegService] Retrying export without original audio track after initial pass failure:', this.lastLogs);
          ret = await runEncode(false);
          this.throwIfAborted(signal);
        }
        if (ret !== 0) {
          console.error('[VideoFfmpegService] Export failed:', {
            ret,
            format: targetFormat,
            logs: this.lastLogs,
          });
          throw new Error(
            isAudioOnly
              ? 'Could not extract audio from this clip. Make sure the video has sound.'
              : 'Could not process this video. Try adjusting your trim or trying another file.'
          );
        }
        const data = await ffmpeg.readFile(outName);
        if (!(data instanceof Uint8Array) || data.byteLength === 0) {
          throw new Error('The exported file came back empty. Try adjusting your trim range.');
        }
        bytes = data;
      }

      const owned = new Uint8Array(bytes.byteLength);
      owned.set(bytes);
      const blob = new Blob([owned], { type: mimeType });
      const savedBytes = file.size - blob.size;
      const suffix = isAudioOnly ? '-audio' : canStreamCopy ? '-trimmed' : '-edited';
      return {
        blob,
        filename: `${toSafeBaseName(file.name)}${suffix}.${targetFormat}`,
        mimeType,
        formatLabel,
        duration: outDuration,
        note:
          savedBytes > 0
            ? `Saved ${formatBytes(savedBytes)} compared to the original file.`
            : `${formatLabel} exported cleanly.`,
        noteTone: 'success',
        operationName: isAudioOnly ? 'extract-audio' : 'edit-video',
      };
    } finally {
      this.activeProgressCb = null;
      if (!signal?.aborted) {
        await this.safeDelete(ffmpeg, inName);
        await this.safeDelete(ffmpeg, outName);
        if (customAudioName) {
          await this.safeDelete(ffmpeg, customAudioName);
        }
        for (const fname of writtenOverlayFiles) {
          await this.safeDelete(ffmpeg, fname);
        }
      }
    }
  }

  async mergeVideos(req: MergeRequest): Promise<VideoProcessResult> {
    const { clips, resizeToMatch, onProgress, signal } = req;
    if (clips.length < 2 || clips.length > 5) {
      throw new Error('Select between 2 and 5 clips to merge.');
    }

    const validDims = clips.filter((c) => c.width > 0 && c.height > 0);
    const refW = validDims[0]?.width || 1280;
    const refH = validDims[0]?.height || 720;
    const dimStrings = clips.map((c) => (c.width > 0 && c.height > 0 ? `${c.width}×${c.height}` : 'Unknown'));
    const hasMismatch = new Set(validDims.map((c) => `${c.width}x${c.height}`)).size > 1;

    if (hasMismatch && !resizeToMatch) {
      throw new MergeDimensionMismatchError(dimStrings, refW, refH);
    }

    const ffmpeg = await this.ensureLoaded(onProgress);
    this.throwIfAborted(signal);
    const { fetchFile } = await import('@ffmpeg/util');

    const totalDuration = clips.reduce((sum, c) => sum + Math.max(0.1, c.duration), 0);
    const inNames: string[] = [];
    const outName = 'merged.mp4';
    const targetW = Math.max(2, Math.round(refW / 2) * 2);
    const targetH = Math.max(2, Math.round(refH / 2) * 2);

    this.lastLogs = [];
    onProgress({ stage: 'Loading clips into browser memory…', ratio: null });
    for (let i = 0; i < clips.length; i += 1) {
      const ext = getFileExtension(clips[i].file.name) || 'mp4';
      const inName = `merge_${i}.${ext}`;
      inNames.push(inName);
      await ffmpeg.writeFile(inName, await fetchFile(clips[i].file));
      this.throwIfAborted(signal);
    }

    this.activeProgressCb = (progress, timeUs) => {
      let ratio = Number.isFinite(progress) && progress >= 0 ? progress : NaN;
      if (Number.isFinite(timeUs) && timeUs > 0 && totalDuration > 0) {
        ratio = timeUs / 1_000_000 / totalDuration;
      }
      onProgress({
        stage: resizeToMatch ? `Resizing to ${targetW}×${targetH} & merging…` : 'Merging clips…',
        ratio: Number.isFinite(ratio) ? clamp(ratio, 0, 0.99) : null,
      });
    };

    try {
      const inputArgs: string[] = [];
      const chainParts: string[] = [];
      const concatInputs: string[] = [];

      inNames.forEach((name, idx) => {
        inputArgs.push('-i', name);
        chainParts.push(
          `[${idx}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p[v${idx}]`
        );
        concatInputs.push(`[v${idx}]`);
      });

      const filterComplex = `${chainParts.join(';')};${concatInputs.join('')}concat=n=${inNames.length}:v=1:a=0[vout]`;
      const args = [
        ...inputArgs,
        '-filter_complex',
        filterComplex,
        '-map',
        '[vout]',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-movflags',
        '+faststart',
        '-y',
        outName,
      ];

      onProgress({
        stage: resizeToMatch ? `Resizing to ${targetW}×${targetH} & merging…` : 'Merging clips…',
        ratio: 0,
      });
      const ret = await ffmpeg.exec(args, undefined, { signal });
      this.throwIfAborted(signal);
      if (ret !== 0) {
        console.error('[VideoFfmpegService] Merge clips failed:', { ret, logs: this.lastLogs });
        throw new Error('Could not combine these clips. Try resizing to match or selecting different videos.');
      }

      const data = await ffmpeg.readFile(outName);
      if (!(data instanceof Uint8Array) || data.byteLength === 0) {
        throw new Error('The merged clip came back empty.');
      }

      const owned = new Uint8Array(data.byteLength);
      owned.set(data);
      const blob = new Blob([owned], { type: 'video/mp4' });
      return {
        blob,
        filename: `${toSafeBaseName(clips[0].file.name)}-merged.mp4`,
        mimeType: 'video/mp4',
        formatLabel: 'MP4',
        duration: totalDuration,
        note: `Merged ${clips.length} clips (${targetW}×${targetH}).`,
        noteTone: 'success',
        operationName: 'merge-clips',
      };
    } finally {
      this.activeProgressCb = null;
      if (!signal?.aborted) {
        for (const name of inNames) {
          await this.safeDelete(ffmpeg, name);
        }
        await this.safeDelete(ffmpeg, outName);
      }
    }
  }

  async convertToGif(req: GifRequest): Promise<VideoProcessResult> {
    const {
      file,
      start,
      end,
      loopCount,
      targetMB,
      direction = 'forward',
      speed = 1,
      crop = 'original',
      cropRect = null,
      customCropWidth = 0,
      customCropHeight = 0,
      exportFormat = 'gif',
      filter = 'none',
      filters = [],
      filterIntensity = 100,
      vibe = 'none',
      vibeIntensity = 80,
      layers = [],
      annotations = [],
      startAnimation = DEFAULT_START_ANIMATION,
      sourceKind = 'video',
      captionText = '',
      captionPosition = 'bottom',
      captionSize = 'medium',
      sourceWidth = 0,
      sourceHeight = 0,
      autoQuality = true,
      onProgress,
      signal,
    } = req;
    const isImage = sourceKind === 'image' || isImageFile(file);
    const rawDuration = Math.max(0.1, end - start);
    const baseOutDuration = rawDuration / (speed > 0 ? speed : 1);
    const finalOutDuration = direction === 'boomerang' ? baseOutDuration * 2 : baseOutDuration;

    const autoCfg = chooseAutoGifQuality({
      durationSeconds: finalOutDuration,
      sourceWidth,
      sourceHeight,
      crop,
      cropRect,
      budgetBytes:
        targetMB != null && Number.isFinite(targetMB) && targetMB > 0
          ? Math.min(AUTO_GIF_BUDGET_BYTES, targetMB * 1024 * 1024)
          : AUTO_GIF_BUDGET_BYTES,
    });

    const width = autoQuality ? autoCfg.width : (req.width ?? autoCfg.width);
    const fps = autoQuality ? autoCfg.fps : (req.fps ?? autoCfg.fps);
    const quality = autoQuality ? autoCfg.quality : (req.quality ?? autoCfg.quality);
    const frameDrop = autoQuality ? autoCfg.frameDrop : (req.frameDrop ?? autoCfg.frameDrop);
    const customRatio =
      crop === 'custom' && customCropWidth > 0 && customCropHeight > 0
        ? customCropWidth / customCropHeight
        : null;

    const inExt = getFileExtension(file.name) || (isImage ? 'png' : 'mp4');
    const inName = `input.${inExt}`;
    const captionName = 'caption.png';
    const writtenOverlayNames: string[] = [];
    const isMp4Out = exportFormat === 'mp4';
    const outName = isMp4Out ? 'output.mp4' : 'output.gif';

    const ffmpeg = await this.ensureLoaded(onProgress);
    this.throwIfAborted(signal);

    const { fetchFile } = await import('@ffmpeg/util');
    this.lastLogs = [];
    onProgress({
      stage: isImage ? 'Preparing image frame…' : 'Reading video into browser memory…',
      ratio: null,
    });
    if (!isImage) {
      await ffmpeg.writeFile(inName, await fetchFile(file));
      this.throwIfAborted(signal);
    }

    const activeAnnotations: ActiveAnnotationSpec[] = annotations
      .map((ann) => {
        const win = resolveRelativeTimeWindow(ann, start, end);
        return win ? { ann, ...win } : null;
      })
      .filter((item): item is ActiveAnnotationSpec => item !== null);

    const buildBaseChain = async (
      passWidth: number,
      passFps: number
    ): Promise<{ filterPrefix: string; primaryInputArgs: string[]; extraInputArgs: string[]; outH: number }> => {
      let outH = computeScaledHeight(passWidth, sourceWidth, sourceHeight, crop, cropRect);
      if (!cropRect && customRatio && customRatio > 0) {
        outH = Math.max(2, Math.round((passWidth / customRatio) / 2) * 2);
      }

      const cleanCaption = captionText.trim();
      const extraInputArgs: string[] = [];
      let nextInputIdx = 1;

      const primaryInputArgs = isImage
        ? await this.writeImageSequenceInput(
          ffmpeg,
          file,
          Math.max(16, Math.round((sourceWidth || passWidth) / 2) * 2),
          Math.max(16, Math.round((sourceHeight || outH) / 2) * 2),
          rawDuration,
          passFps,
          startAnimation,
          writtenOverlayNames,
          signal
        )
        : ['-ss', start.toFixed(3), '-t', rawDuration.toFixed(3), '-i', inName];

      const captionPng = cleanCaption
        ? await renderCaptionOverlayPng(cleanCaption, passWidth, outH, captionPosition, captionSize)
        : null;
      let captionInputIdx = -1;
      if (captionPng) {
        await ffmpeg.writeFile(captionName, captionPng);
        extraInputArgs.push('-i', captionName);
        captionInputIdx = nextInputIdx++;
      }

      const annotationOverlayInputMap = new Map<string, number>();
      if (activeAnnotations.length > 0) {
        nextInputIdx = await this.prepareAnnotationOverlayInputs(
          ffmpeg,
          activeAnnotations,
          passWidth,
          outH,
          nextInputIdx,
          extraInputArgs,
          writtenOverlayNames,
          annotationOverlayInputMap,
          signal
        );
      }

      const preparedLayers = await this.prepareLayerOverlayInputs(
        ffmpeg,
        fetchFile,
        layers,
        passWidth,
        outH,
        passFps,
        start,
        end,
        nextInputIdx,
        writtenOverlayNames,
        signal
      );
      nextInputIdx = preparedLayers.nextInputIdx;
      extraInputArgs.push(...preparedLayers.extraInputArgs);
      const layerSpecs = preparedLayers.layerSpecs;

      const chainParts: string[] = [];
      const cropExpr = buildSpatialCropFilter(crop, cropRect, customRatio);
      if (cropExpr) chainParts.push(cropExpr);
      if (speed !== 1 && speed > 0) {
        chainParts.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);
      }
      chainParts.push(`fps=${passFps}`);
      chainParts.push(`scale=${passWidth}:${outH}:flags=lanczos`);

      const filterSegments: string[] = [`[0:v]${chainParts.join(',')}[scaled]`];
      let streamLabel = '[scaled]';

      if (activeAnnotations.length > 0) {
        streamLabel = this.appendAnnotationsToFilterGraph(
          streamLabel,
          activeAnnotations,
          annotationOverlayInputMap,
          passWidth,
          outH,
          filterSegments
        );
      }

      if (captionInputIdx > 0) {
        filterSegments.push(`${streamLabel}[${captionInputIdx}:v]overlay=0:0[captioned]`);
        streamLabel = '[captioned]';
      }

      if (layerSpecs.length > 0) {
        streamLabel = this.appendLayersToFilterGraph(streamLabel, layerSpecs, passFps, filterSegments);
      }

      // Filters & Vibes apply to the whole GIF (video + captions + stickers + annotations) BEFORE palette generation
      const activeFilterInput = filters.length > 0 ? filters : filter;
      const fxGraph = buildFfmpegEffectsGraph(
        streamLabel,
        activeFilterInput,
        filterIntensity,
        vibe,
        vibeIntensity,
        passWidth,
        outH,
        finalOutDuration
      );
      if (fxGraph.segments.length > 0) {
        filterSegments.push(...fxGraph.segments);
        streamLabel = fxGraph.outputLabel;
      }

      if (direction === 'reverse') {
        filterSegments.push(`${streamLabel}reverse[ordered]`);
        streamLabel = '[ordered]';
      } else if (direction === 'boomerang') {
        filterSegments.push(
          `${streamLabel}split[fwd][revsrc]`,
          `[revsrc]reverse[rev]`,
          `[fwd][rev]concat=n=2:v=1[ordered]`
        );
        streamLabel = '[ordered]';
      }

      const filterPrefix = `${filterSegments.join(';')};${streamLabel}`;
      return {
        filterPrefix,
        primaryInputArgs,
        extraInputArgs,
        outH,
      };
    };

    const encodeGifPass = async (
      passWidth: number,
      passFps: number,
      passQuality: GifQuality,
      label: string
    ): Promise<Uint8Array<ArrayBuffer>> => {
      this.lastLogs = [];
      this.activeProgressCb = (progress, timeUs) => {
        let ratio = Number.isFinite(progress) && progress >= 0 ? progress : NaN;
        if (Number.isFinite(timeUs) && timeUs > 0 && finalOutDuration > 0) {
          ratio = timeUs / 1_000_000 / finalOutDuration;
        }
        onProgress({
          stage: label,
          ratio: Number.isFinite(ratio) ? clamp(ratio, 0, 0.99) : null,
        });
      };
      onProgress({ stage: label, ratio: 0 });

      const { filterPrefix, primaryInputArgs, extraInputArgs } = await buildBaseChain(passWidth, passFps);
      const { maxColors, paletteUse } = buildDitherParams(passQuality);
      const filterComplex = `${filterPrefix}split[s0][s1];[s0]palettegen=max_colors=${maxColors}:stats_mode=diff[p];[s1][p]paletteuse=${paletteUse}`;

      const args = [
        ...primaryInputArgs,
        ...extraInputArgs,
        '-filter_complex',
        filterComplex,
        '-loop',
        resolveFfmpegLoopFlag(loopCount),
        '-y',
        outName,
      ];

      const ret = await ffmpeg.exec(args, undefined, { signal });
      this.throwIfAborted(signal);
      if (ret !== 0) {
        console.error('[VideoFfmpegService] GIF encode pass failed:', { ret, logs: this.lastLogs });
        throw new Error('Could not convert this clip to GIF. Try a shorter range or smaller size.');
      }
      const data = await ffmpeg.readFile(outName);
      if (!(data instanceof Uint8Array) || data.byteLength === 0) {
        throw new Error('The generated GIF came back empty. Try a different clip length or width.');
      }
      const owned = new Uint8Array(data.byteLength);
      owned.set(data);
      return owned;
    };

    try {
      const loopTypeLabel: 'Normal' | 'Reverse' = direction === 'reverse' ? 'Reverse' : 'Normal';
      const playOnceFlag = loopCount === 1;

      if (isMp4Out) {
        this.activeProgressCb = (progress, timeUs) => {
          let ratio = Number.isFinite(progress) && progress >= 0 ? progress : NaN;
          if (Number.isFinite(timeUs) && timeUs > 0 && finalOutDuration > 0) {
            ratio = timeUs / 1_000_000 / finalOutDuration;
          }
          onProgress({
            stage: 'Exporting GIF clip as MP4…',
            ratio: Number.isFinite(ratio) ? clamp(ratio, 0, 0.99) : null,
          });
        };
        onProgress({ stage: 'Exporting GIF clip as MP4…', ratio: 0 });
        const { filterPrefix, primaryInputArgs, extraInputArgs } = await buildBaseChain(width, fps);
        const filterComplex = `${filterPrefix}scale='trunc(iw/2)*2':'trunc(ih/2)*2'[vout]`;
        const args = [...primaryInputArgs, ...extraInputArgs];
        args.push(
          '-filter_complex',
          filterComplex,
          '-map',
          '[vout]',
          '-an',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          '-y',
          outName
        );
        const ret = await ffmpeg.exec(args, undefined, { signal });
        this.throwIfAborted(signal);
        if (ret !== 0) {
          console.error('[VideoFfmpegService] GIF-to-MP4 encode failed:', { ret, logs: this.lastLogs });
          throw new Error('Could not export this clip as MP4. Try a shorter range or smaller size.');
        }
        const data = await ffmpeg.readFile(outName);
        if (!(data instanceof Uint8Array) || data.byteLength === 0) {
          throw new Error('The generated MP4 came back empty.');
        }
        const owned = new Uint8Array(data.byteLength);
        owned.set(data);
        const blob = new Blob([owned], { type: 'video/mp4' });
        const savedPct = file.size > 0 && blob.size < file.size
          ? Math.round(((file.size - blob.size) / file.size) * 100)
          : 0;
        return {
          blob,
          filename: `${toSafeBaseName(file.name)}-loop.mp4`,
          mimeType: 'video/mp4',
          formatLabel: 'MP4',
          duration: finalOutDuration,
          note: savedPct > 0
            ? `Before: ${formatBytes(file.size)} → After: ${formatBytes(blob.size)} (${savedPct}% smaller)`
            : `Exported MP4 (${formatBytes(blob.size)}).`,
          noteTone: 'success',
          beforeSizeBytes: file.size,
          afterSizeBytes: blob.size,
          savedPercent: savedPct,
          operationName: 'gif-to-mp4',
          autoSummary: {
            fps,
            width,
            quality,
            frameDrop,
            loopType: loopTypeLabel,
            playOnce: playOnceFlag,
          },
        };
      }

      let usedWidth = width;
      let usedFps = fps;
      let usedQuality: GifQuality = quality;
      let bytes = await encodeGifPass(usedWidth, usedFps, usedQuality, 'Creating palette-optimized GIF…');
      const internalBudget = AUTO_GIF_BUDGET_BYTES;
      const beforeBytes = file.size;

      // Silent auto-reencode once if output exceeds internal size budget
      if (bytes.byteLength > internalBudget) {
        usedFps = 10;
        usedQuality = 'compact';
        if (bytes.byteLength > internalBudget * 1.4 && usedWidth > 400) {
          usedWidth = Math.max(360, Math.round((usedWidth * 0.8) / 2) * 2);
        }
        const reencoded = await encodeGifPass(
          usedWidth,
          usedFps,
          usedQuality,
          'Optimizing GIF size…'
        );
        if (reencoded.byteLength < bytes.byteLength) {
          bytes = reencoded;
        }
      }

      let note = '';
      let noteTone: 'success' | 'warn' = 'success';
      if (bytes.byteLength > AUTO_GIF_HARD_LIMIT_BYTES) {
        note = `Generated GIF is ${formatBytes(bytes.byteLength)}, which exceeds the ${formatBytes(AUTO_GIF_HARD_LIMIT_BYTES)} limit. Try trimming to a shorter clip.`;
        noteTone = 'warn';
      }

      const finalSavedPct =
        beforeBytes > bytes.byteLength
          ? Math.round(((beforeBytes - bytes.byteLength) / beforeBytes) * 100)
          : 0;

      const blob = new Blob([bytes], { type: 'image/gif' });
      const dirSuffix =
        direction === 'boomerang' ? '-boomerang' : direction === 'reverse' ? '-reverse' : '';
      return {
        blob,
        filename: `${toSafeBaseName(file.name)}${dirSuffix}.gif`,
        mimeType: 'image/gif',
        formatLabel: 'GIF',
        duration: finalOutDuration,
        note,
        noteTone,
        beforeSizeBytes: beforeBytes,
        afterSizeBytes: blob.size,
        savedPercent: finalSavedPct,
        operationName: 'convert-to-gif',
        autoSummary: {
          fps: usedFps,
          width: usedWidth,
          quality: usedQuality,
          frameDrop,
          loopType: loopTypeLabel,
          playOnce: playOnceFlag,
        },
      };
    } finally {
      this.activeProgressCb = null;
      if (!signal?.aborted) {
        await this.safeDelete(ffmpeg, inName);
        await this.safeDelete(ffmpeg, captionName);
        await this.safeDelete(ffmpeg, outName);
        for (const fname of writtenOverlayNames) {
          await this.safeDelete(ffmpeg, fname);
        }
      }
    }
  }

  private async verifyLocalAsset(url: string, label: string): Promise<void> {
    if (typeof fetch !== 'function') return;
    const res = await fetch(url, { method: 'HEAD' });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || ct.includes('text/html')) {
      console.error(`[VideoFfmpegService] Missing local ${label} asset (${res.status}) at ${url}`);
      throw new Error('Video engine assets could not be loaded.');
    }
  }

  private async initFfmpeg(): Promise<FFmpeg> {
    const { FFmpeg: FFmpegCtor } = await import('@ffmpeg/ffmpeg');
    const instance = new FFmpegCtor();

    instance.on('log', ({ message }) => {
      if (message) {
        this.lastLogs.push(message);
        if (this.lastLogs.length > 40) this.lastLogs.shift();
      }
    });

    instance.on('progress', ({ progress, time }) => {
      this.activeProgressCb?.(progress, time);
    });

    const base = new URL('assets/ffmpeg/', document.baseURI).href;
    const classWorkerURL = `${base}worker.js`;
    const coreURL = `${base}ffmpeg-core.js`;
    const wasmURL = `${base}ffmpeg-core.wasm`;

    await Promise.all([
      this.verifyLocalAsset(classWorkerURL, 'FFmpeg worker'),
      this.verifyLocalAsset(coreURL, 'FFmpeg core script'),
      this.verifyLocalAsset(wasmURL, 'FFmpeg WASM binary'),
    ]);

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        instance.load({ classWorkerURL, coreURL, wasmURL }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            console.error('[VideoFfmpegService] Engine initialization timed out after', FFMPEG_LOAD_TIMEOUT_MS, 'ms');
            reject(new Error('The video engine took too long to load. Please try again.'));
          }, FFMPEG_LOAD_TIMEOUT_MS);
        }),
      ]);
      this.ffmpeg = instance;
      return instance;
    } catch (err) {
      try {
        instance.terminate();
      } catch {
        // ignore
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Renders every clip in a multi-clip sequence using its own trim, crop, filters, vibes,
   * start animations, annotations, and overlays, then normalizes heterogeneous dimensions & framerates
   * into one seamless output file (MP4/WebM for Video Editor, palette-optimized GIF for GIF Maker).
   */
  async exportSequence(req: SequenceExportRequest): Promise<VideoProcessResult> {
    const {
      variant,
      clips,
      transitionsEnabled = false,
      boundaryTransitions = {},
      startTransition = null,
      endTransition = null,
      videoFormat = 'mp4',
      loopCount = null,
      onProgress,
      signal,
    } = req;
    if (clips.length === 0) {
      throw new Error('Add at least one clip to export the sequence.');
    }

    const totalClips = clips.length;
    const intermediates: Array<{ blob: Blob; duration: number; hasAudio: boolean }> = [];
    const targetFps = variant === 'gif-maker' ? 12 : 24;

    // Render each clip independently so each preserves its own trim, crop, filters, animations, and layers
    for (let i = 0; i < totalClips; i += 1) {
      const clip = clips[i];
      this.throwIfAborted(signal);
      const basePct = i / (totalClips + 1);
      const slicePct = 1 / (totalClips + 1);
      const clipProgress = (p: ProcessProgress) => {
        onProgress({
          stage: `Clip ${i + 1}/${totalClips}: ${p.stage}`,
          ratio: p.ratio != null ? clamp(basePct + p.ratio * slicePct, 0, 0.96) : null,
        });
      };

      const start = Math.max(0, clip.trimStart);
      const end = Math.max(start + 0.1, clip.trimEnd || clip.meta.duration || 3);

      if (variant === 'gif-maker') {
        const g = clip.gif;
        const part = await this.convertToGif({
          file: clip.file,
          start,
          end,
          loopCount: null,
          targetMB: null,
          direction: g.direction === 'reverse' ? 'reverse' : 'forward',
          speed: g.speed || 1,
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
          annotations: clip.annotations,
          startAnimation: g.defaultStartAnimation,
          sourceKind: clip.sourceKind,
          sourceWidth: clip.meta.width,
          sourceHeight: clip.meta.height,
          autoQuality: true,
          onProgress: clipProgress,
          signal,
        });
        intermediates.push({ blob: part.blob, duration: part.duration, hasAudio: false });
      } else {
        const ed = clip.videoEditor;
        const isSilent = clip.sourceKind === 'image' || clip.hasAudioTrack === false;
        const part = await this.trimVideo({
          file: clip.file,
          start,
          end,
          speed: ed.speed,
          speedRamp: ed.speedPreset === 'ramp',
          crop: ed.crop,
          aspectMode: ed.aspectMode,
          cropRect: ed.cropRect,
          scopedCrop: clip.appliedCrop,
          annotations: clip.annotations,
          layers: clip.gif.layers,
          startAnimation: ed.startAnimation,
          sourceKind: clip.sourceKind,
          resize: ed.resize,
          rotate: ed.rotate,
          flipH: ed.flipH,
          flipV: ed.flipV,
          volumePercent: ed.volumePercent,
          mute: ed.mute || isSilent,
          customAudio: null,
          fade: ed.fade,
          loudness: ed.loudness,
          format: 'mp4',
          sourceWidth: clip.meta.width,
          sourceHeight: clip.meta.height,
          onProgress: clipProgress,
          signal,
        });
        intermediates.push({
          blob: part.blob,
          duration: part.duration,
          hasAudio: !isSilent && !ed.mute && ed.volumePercent > 0,
        });
      }
    }

    const firstClip = clips[0];
    const refDims = resolveVideoOutputDimensions(
      firstClip.meta.width || (variant === 'gif-maker' ? 480 : 1280),
      firstClip.meta.height || (variant === 'gif-maker' ? 360 : 720),
      firstClip.videoEditor.rotate,
      firstClip.videoEditor.flipH,
      firstClip.videoEditor.flipV,
      variant === 'gif-maker' ? firstClip.gif.crop : firstClip.videoEditor.crop,
      variant === 'gif-maker' ? firstClip.gif.cropRect : firstClip.videoEditor.cropRect,
      variant === 'gif-maker' ? 'original' : firstClip.videoEditor.resize,
      variant === 'gif-maker' ? 'crop' : firstClip.videoEditor.aspectMode
    );
    const maxW =
      variant === 'gif-maker'
        ? 640
        : intermediates.length > 1 && firstClip.videoEditor.resize !== '1080p'
          ? 1280
          : 1920;
    const scaleDown = refDims.width > maxW ? maxW / refDims.width : 1;
    const targetW = Math.max(16, Math.round((refDims.width * scaleDown) / 2) * 2);
    const targetH = Math.max(16, Math.round((refDims.height * scaleDown) / 2) * 2);

    const ffmpeg = await this.ensureLoaded(onProgress);
    this.throwIfAborted(signal);
    const { fetchFile } = await import('@ffmpeg/util');

    const writtenNames = new Set<string>();
    const outName =
      variant === 'gif-maker'
        ? 'seq_output.gif'
        : videoFormat === 'webm'
          ? 'seq_output.webm'
          : 'seq_output.mp4';
    const totalDuration = intermediates.reduce((s, x) => s + x.duration, 0);

    try {
      // Write and normalize each intermediate into MEMFS, probing its real audio stream so
      // silent screen recordings or null hasAudioTrack metadata never crash [i:a] filter pads.
      const partInfos: Array<{ name: string; duration: number; hasAudio: boolean }> = [];
      for (let i = 0; i < intermediates.length; i += 1) {
        const name = `seq_part_${i}.mp4`;
        await ffmpeg.writeFile(name, await fetchFile(intermediates[i].blob));
        writtenNames.add(name);
        this.throwIfAborted(signal);
        const actualHasAudio =
          variant === 'video-editor' && intermediates[i].hasAudio
            ? await this.probeFileHasAudioStream(ffmpeg, name, signal)
            : false;
        partInfos.push({ name, duration: intermediates[i].duration, hasAudio: actualHasAudio });
      }

      const allHaveAudio = variant === 'video-editor' && partInfos.every((p) => p.hasAudio);
      const videoNorm = (idx: number, outPad: string) =>
        `[${idx}:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2:color=0x0B0F19,setsar=1,fps=${targetFps},settb=AVTB,setpts=PTS-STARTPTS,format=yuv420p${outPad}`;
      const audioNorm = (idx: number, outPad: string) =>
        `[${idx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS${outPad}`;

      const hasAnyBoundarySpec =
        partInfos.length > 1 &&
        clips.slice(0, -1).some((c, i) => {
          const spec = boundaryTransitions[buildBoundaryKey(c.id, clips[i + 1].id)];
          return Boolean(spec && spec.type !== 'none');
        });
      const useXfade = (transitionsEnabled || hasAnyBoundarySpec) && partInfos.length > 1;
      const hasStartEdge = Boolean(startTransition && startTransition.type !== 'none');
      const hasEndEdge = Boolean(endTransition && endTransition.type !== 'none');
      const needsFinalContainerPass =
        variant === 'gif-maker' || videoFormat === 'webm' || hasStartEdge || hasEndEdge;

      // Pairwise combine keeps at most 2 streams decoded in single-threaded ffmpeg.wasm at once,
      // preventing "RuntimeError: memory access out of bounds" on 3+ HD/screen-recording clips.
      let accName = partInfos[0].name;
      let accDur = partInfos[0].duration;
      const stageLabel =
        variant === 'gif-maker' ? 'Building sequence GIF…' : 'Combining sequence clips…';

      if (partInfos.length > 1) {
        const steps = partInfos.length - 1;
        for (let i = 1; i < partInfos.length; i += 1) {
          this.throwIfAborted(signal);
          const isFinalMerge = i === partInfos.length - 1 && !needsFinalContainerPass;
          const stepOutName = isFinalMerge ? outName : `seq_acc_${i}.mp4`;
          const leftClip = clips[i - 1];
          const rightClip = clips[i];
          const key = buildBoundaryKey(leftClip.id, rightClip.id);
          const rawSpec =
            boundaryTransitions[key] ??
            (transitionsEnabled
              ? { type: 'fade' as const, durationSec: 0.35 }
              : { type: 'none' as const, durationSec: 0 });
          const resolved =
            useXfade && rawSpec.type !== 'none'
              ? resolveBoundaryTransitionDuration(
                  rawSpec.durationSec,
                  partInfos[i - 1].duration,
                  partInfos[i].duration
                )
              : { effectiveSec: 0, shortened: false };

          const parts: string[] = [videoNorm(0, '[sv0]'), videoNorm(1, '[sv1]')];
          if (allHaveAudio) {
            parts.push(audioNorm(0, '[sa0]'), audioNorm(1, '[sa1]'));
          }

          const offset = Math.max(0.05, accDur - resolved.effectiveSec);
          const xfadeClause =
            useXfade && resolved.effectiveSec > 0.01
              ? buildXfadeFilterClause('[sv0]', '[sv1]', '[vout]', rawSpec, resolved.effectiveSec, offset)
              : null;

          if (xfadeClause) {
            parts.push(xfadeClause);
            if (allHaveAudio) {
              parts.push(`[sa0][sa1]acrossfade=d=${resolved.effectiveSec.toFixed(3)}[aout]`);
            }
            accDur = Math.max(0.1, accDur + partInfos[i].duration - resolved.effectiveSec);
          } else {
            parts.push(`[sv0][sv1]concat=n=2:v=1:a=0[vout]`);
            if (allHaveAudio) {
              parts.push(`[sa0][sa1]concat=n=2:v=0:a=1[aout]`);
            }
            accDur += partInfos[i].duration;
          }

          const stepBase = 0.72 + ((i - 1) / Math.max(1, steps)) * 0.22;
          const stepSlice = 0.22 / Math.max(1, steps);
          this.lastLogs = [];
          this.activeProgressCb = (progress, timeUs) => {
            let ratio = Number.isFinite(progress) && progress >= 0 ? progress : NaN;
            if (Number.isFinite(timeUs) && timeUs > 0 && accDur > 0) {
              ratio = timeUs / 1_000_000 / accDur;
            }
            onProgress({
              stage: `${stageLabel} (${i}/${steps})`,
              ratio: Number.isFinite(ratio) ? clamp(stepBase + ratio * stepSlice, stepBase, 0.98) : stepBase,
            });
          };
          onProgress({ stage: `${stageLabel} (${i}/${steps})`, ratio: stepBase });

          const pairArgs = [
            '-i',
            accName,
            '-i',
            partInfos[i].name,
            '-filter_complex',
            parts.join(';'),
            '-map',
            '[vout]',
          ];
          if (allHaveAudio) {
            pairArgs.push('-map', '[aout]', '-c:a', 'aac');
          } else {
            pairArgs.push('-an');
          }
          pairArgs.push(
            '-c:v',
            'libx264',
            '-preset',
            isFinalMerge ? 'veryfast' : 'ultrafast',
            '-crf',
            isFinalMerge ? '23' : '20',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            '-y',
            stepOutName
          );

          const stepRet = await ffmpeg.exec(pairArgs, undefined, { signal });
          this.throwIfAborted(signal);
          if (stepRet !== 0) {
            console.error('[VideoFfmpegService] Sequence merge step failed:', {
              step: i,
              ret: stepRet,
              logs: this.lastLogs,
            });
            throw new Error('Could not export the clip sequence. Try checking individual clip durations.');
          }
          writtenNames.add(stepOutName);

          // Free consumed inputs from WASM MEMFS immediately to stay well under memory limits
          if (accName !== stepOutName) {
            await this.safeDelete(ffmpeg, accName);
            writtenNames.delete(accName);
          }
          if (partInfos[i].name !== stepOutName) {
            await this.safeDelete(ffmpeg, partInfos[i].name);
            writtenNames.delete(partInfos[i].name);
          }
          accName = stepOutName;
        }
      }

      // Final pass only when needed (single clip, start/end edge transition, WebM, or GIF palette)
      if (accName !== outName) {
        const finalParts: string[] = [videoNorm(0, '[sv0]')];
        let vCombinedLabel = '[sv0]';
        let aCombinedLabel = '[sa0]';
        if (allHaveAudio) {
          finalParts.push(audioNorm(0, '[sa0]'));
        }

        if (hasStartEdge && startTransition) {
          const res = resolveEdgeTransitionDuration(startTransition.durationSec, accDur);
          if (res.effectiveSec > 0.05) {
            finalParts.push(
              `color=c=black:s=${targetW}x${targetH}:d=${res.effectiveSec.toFixed(3)}:r=${targetFps},setsar=1,settb=AVTB,format=yuv420p[tblk_start]`
            );
            const xClause = buildXfadeFilterClause(
              '[tblk_start]',
              vCombinedLabel,
              '[vstart]',
              startTransition,
              res.effectiveSec,
              0
            );
            if (xClause) {
              finalParts.push(xClause);
              vCombinedLabel = '[vstart]';
            }
            if (allHaveAudio && startTransition.type === 'fade') {
              finalParts.push(`${aCombinedLabel}afade=t=in:st=0:d=${res.effectiveSec.toFixed(3)}[astart]`);
              aCombinedLabel = '[astart]';
            }
          }
        }

        if (hasEndEdge && endTransition) {
          const res = resolveEdgeTransitionDuration(endTransition.durationSec, accDur);
          if (res.effectiveSec > 0.05) {
            const endOffset = Math.max(0, accDur - res.effectiveSec);
            finalParts.push(
              `color=c=black:s=${targetW}x${targetH}:d=${res.effectiveSec.toFixed(3)}:r=${targetFps},setsar=1,settb=AVTB,format=yuv420p[tblk_end]`
            );
            const xClause = buildXfadeFilterClause(
              vCombinedLabel,
              '[tblk_end]',
              '[vfinal]',
              endTransition,
              res.effectiveSec,
              endOffset
            );
            if (xClause) {
              finalParts.push(xClause);
              vCombinedLabel = '[vfinal]';
            }
            if (allHaveAudio && endTransition.type === 'fade') {
              finalParts.push(`${aCombinedLabel}afade=t=out:st=${endOffset.toFixed(3)}:d=${res.effectiveSec.toFixed(3)}[afinal]`);
              aCombinedLabel = '[afinal]';
            }
          }
        }

        if (variant === 'gif-maker') {
          finalParts.push(
            `${vCombinedLabel}split[s0][s1];[s0]palettegen=max_colors=256:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`
          );
        }

        this.lastLogs = [];
        this.activeProgressCb = (progress, timeUs) => {
          let ratio = Number.isFinite(progress) && progress >= 0 ? progress : NaN;
          if (Number.isFinite(timeUs) && timeUs > 0 && accDur > 0) {
            ratio = timeUs / 1_000_000 / accDur;
          }
          onProgress({
            stage: stageLabel,
            ratio: Number.isFinite(ratio) ? clamp(0.92 + ratio * 0.07, 0.92, 0.99) : 0.94,
          });
        };
        onProgress({ stage: stageLabel, ratio: 0.93 });

        const args = ['-i', accName, '-filter_complex', finalParts.join(';')];
        if (variant === 'gif-maker') {
          args.push('-loop', resolveFfmpegLoopFlag(loopCount), '-y', outName);
        } else {
          args.push('-map', vCombinedLabel);
          if (allHaveAudio) {
            args.push('-map', aCombinedLabel);
          } else {
            args.push('-an');
          }
          if (videoFormat === 'webm') {
            args.push('-c:v', 'libvpx', '-crf', '30', '-b:v', '0', '-pix_fmt', 'yuv420p');
            if (allHaveAudio) args.push('-c:a', 'libvorbis');
          } else {
            args.push(
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-crf',
              '23',
              '-pix_fmt',
              'yuv420p',
              '-movflags',
              '+faststart'
            );
            if (allHaveAudio) args.push('-c:a', 'aac');
          }
          args.push('-y', outName);
        }

        const ret = await ffmpeg.exec(args, undefined, { signal });
        this.throwIfAborted(signal);
        if (ret !== 0) {
          console.error('[VideoFfmpegService] Sequence export failed:', { ret, logs: this.lastLogs });
          throw new Error('Could not export the clip sequence. Try checking individual clip durations.');
        }
        writtenNames.add(outName);
      }

      const data = await ffmpeg.readFile(outName);
      if (!(data instanceof Uint8Array) || data.byteLength === 0) {
        throw new Error('Sequence export produced an empty file.');
      }
      const owned = new Uint8Array(data.byteLength);
      owned.set(data);
      const isGif = variant === 'gif-maker';
      const mimeType = isGif
        ? 'image/gif'
        : videoFormat === 'webm'
          ? 'video/webm'
          : 'video/mp4';
      const formatLabel: 'GIF' | 'MP4' | 'WebM' = isGif
        ? 'GIF'
        : videoFormat === 'webm'
          ? 'WebM'
          : 'MP4';
      const ext = isGif ? 'gif' : videoFormat;
      const blob = new Blob([owned], { type: mimeType });
      return {
        blob,
        filename: `${toSafeBaseName(firstClip.name)}-sequence.${ext}`,
        mimeType,
        formatLabel,
        duration: Math.max(0.2, Number(accDur.toFixed(2)) || totalDuration),
        note: `Combined ${partInfos.length} clips (${targetW}×${targetH}).`,
        noteTone: 'success',
        operationName: 'export-sequence',
      };
    } catch (err) {
      if (this.isWasmTrapError(err)) {
        console.error('[VideoFfmpegService] WASM trap during sequence export; resetting engine:', err);
        this.reset();
        throw new Error(
          'The video engine ran out of memory combining these clips. Try shorter trims or fewer clips.'
        );
      }
      throw err;
    } finally {
      this.activeProgressCb = null;
      if (!signal?.aborted && this.ffmpeg === ffmpeg) {
        for (const n of writtenNames) {
          await this.safeDelete(ffmpeg, n);
        }
      }
    }
  }

  private async probeFileHasAudioStream(
    ffmpeg: FFmpeg,
    fileName: string,
    signal?: AbortSignal
  ): Promise<boolean> {
    this.lastLogs = [];
    try {
      await ffmpeg.exec(['-i', fileName], undefined, { signal });
    } catch (err) {
      if (this.isWasmTrapError(err)) throw err;
      this.throwIfAborted(signal);
    }
    return this.lastLogs.some((line) => /Stream\s+#\d+:\d+.*:\s*Audio:/i.test(line));
  }

  private isWasmTrapError(err: unknown): boolean {
    const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err ?? '');
    return /memory access out of bounds|unreachable|table index|runtimeerror.*wasm|aborted\(/i.test(
      msg
    );
  }

  private async writeImageSequenceInput(
    ffmpeg: FFmpeg,
    file: File,
    outW: number,
    outH: number,
    durationSec: number,
    fps: number,
    startAnimation: StartAnimationConfig | undefined,
    cleanupNames: string[],
    signal?: AbortSignal
  ): Promise<string[]> {
    const seq = await renderImageClipWithStartAnimation(
      file,
      outW,
      outH,
      durationSec,
      fps,
      startAnimation
    );
    this.throwIfAborted(signal);
    const prefix = `img_src_${Date.now()}`;
    if (seq.pngFrames.length === 1) {
      const fname = `${prefix}_0001.png`;
      await ffmpeg.writeFile(fname, new Uint8Array(seq.pngFrames[0]));
      cleanupNames.push(fname);
      return ['-loop', '1', '-t', durationSec.toFixed(3), '-framerate', String(seq.effectiveFps), '-i', fname];
    }
    for (let i = 0; i < seq.pngFrames.length; i += 1) {
      const fname = `${prefix}_${String(i + 1).padStart(4, '0')}.png`;
      await ffmpeg.writeFile(fname, new Uint8Array(seq.pngFrames[i]));
      cleanupNames.push(fname);
    }
    return ['-framerate', seq.effectiveFps.toFixed(2), '-i', `${prefix}_%04d.png`];
  }

  private async prepareAnnotationOverlayInputs(
    ffmpeg: FFmpeg,
    activeAnnotations: readonly ActiveAnnotationSpec[],
    overlayW: number,
    overlayH: number,
    startIdx: number,
    extraInputArgs: string[],
    writtenFiles: string[],
    inputMap: Map<string, number>,
    signal?: AbortSignal
  ): Promise<number> {
    let nextIdx = startIdx;
    for (const item of activeAnnotations) {
      if (
        item.ann.type === 'rectangle' ||
        item.ann.type === 'circle' ||
        item.ann.type === 'arrow' ||
        item.ann.type === 'freehand'
      ) {
        const pngBytes = await renderAnnotationOverlayPng(item.ann, overlayW, overlayH);
        if (pngBytes) {
          const fname = `ann_${writtenFiles.length}_${Date.now()}.png`;
          await ffmpeg.writeFile(fname, pngBytes);
          this.throwIfAborted(signal);
          writtenFiles.push(fname);
          extraInputArgs.push('-i', fname);
          inputMap.set(item.ann.id, nextIdx++);
        }
      }
    }
    return nextIdx;
  }

  private appendAnnotationsToFilterGraph(
    vCurInitial: string,
    activeAnnotations: readonly ActiveAnnotationSpec[],
    annotationOverlayInputMap: Map<string, number>,
    refW: number,
    refH: number,
    graphParts: string[]
  ): string {
    let vCur = vCurInitial;
    activeAnnotations.forEach((item, idx) => {
      const { ann, relStart, relEnd, wholeTrim } = item;
      const enablePart = wholeTrim
        ? ''
        : `:enable='between(t,${relStart.toFixed(3)},${relEnd.toFixed(3)})'`;
      const nextV = `[v_ann_${idx}]`;

      if (ann.type === 'blur') {
        const bw = clamp(ann.w, 0.03, 1).toFixed(4);
        const bh = clamp(ann.h, 0.03, 1).toFixed(4);
        const bx = clamp(ann.x, 0, 1 - Number(bw)).toFixed(4);
        const by = clamp(ann.y, 0, 1 - Number(bh)).toFixed(4);
        const estW = Math.max(8, Math.round(refW * Number(bw)));
        const estH = Math.max(8, Math.round(refH * Number(bh)));
        const lumaR = clamp(Math.floor(Math.min(estW, estH) / 4) - 1, 1, 16);
        const chromaR = clamp(Math.floor(Math.min(estW, estH) / 8) - 1, 1, 8);
        graphParts.push(
          `${vCur}split=2[vb_o_${idx}][vb_s_${idx}]`,
          `[vb_s_${idx}]crop=w='max(4,trunc(iw*${bw}/2)*2)':h='max(4,trunc(ih*${bh}/2)*2)':x='trunc(iw*${bx}/2)*2':y='trunc(ih*${by}/2)*2',boxblur=luma_radius=${lumaR}:luma_power=2:chroma_radius=${chromaR}:chroma_power=1[vb_b_${idx}]`,
          `[vb_o_${idx}][vb_b_${idx}]overlay=x='trunc(W*${bx}/2)*2':y='trunc(H*${by}/2)*2'${enablePart}${nextV}`
        );
        vCur = nextV;
      } else if (ann.type === 'pixelate') {
        const pw = clamp(ann.w, 0.03, 1).toFixed(4);
        const ph = clamp(ann.h, 0.03, 1).toFixed(4);
        const px = clamp(ann.x, 0, 1 - Number(pw)).toFixed(4);
        const py = clamp(ann.y, 0, 1 - Number(ph)).toFixed(4);
        const blockSize = Math.max(6, Math.round(ann.strokeWidth * 3));
        const estW = Math.max(8, Math.round(refW * Number(pw)));
        const estH = Math.max(8, Math.round(refH * Number(ph)));
        const smallW = Math.max(2, Math.round(estW / blockSize));
        const smallH = Math.max(2, Math.round(estH / blockSize));
        const targetW = Math.max(4, Math.floor(estW / 2) * 2);
        const targetH = Math.max(4, Math.floor(estH / 2) * 2);
        graphParts.push(
          `${vCur}split=2[vp_o_${idx}][vp_s_${idx}]`,
          `[vp_s_${idx}]crop=w='max(4,trunc(iw*${pw}/2)*2)':h='max(4,trunc(ih*${ph}/2)*2)':x='trunc(iw*${px}/2)*2':y='trunc(ih*${py}/2)*2',scale=${smallW}:${smallH}:flags=neighbor,scale=${targetW}:${targetH}:flags=neighbor[vp_b_${idx}]`,
          `[vp_o_${idx}][vp_b_${idx}]overlay=x='trunc(W*${px}/2)*2':y='trunc(H*${py}/2)*2'${enablePart}${nextV}`
        );
        vCur = nextV;
      } else if (ann.type === 'solid') {
        const sw = clamp(ann.w, 0.02, 1).toFixed(4);
        const sh = clamp(ann.h, 0.02, 1).toFixed(4);
        const sx = clamp(ann.x, 0, 1 - Number(sw)).toFixed(4);
        const sy = clamp(ann.y, 0, 1 - Number(sh)).toFixed(4);
        const hex = toFfmpegHexColor(ann.color);
        graphParts.push(
          `${vCur}drawbox=x='trunc(iw*${sx})':y='trunc(ih*${sy})':w='max(2,trunc(iw*${sw}))':h='max(2,trunc(ih*${sh}))':color=${hex}@1.0:t=fill${enablePart}${nextV}`
        );
        vCur = nextV;
      } else {
        const inputIdx = annotationOverlayInputMap.get(ann.id);
        if (inputIdx !== undefined) {
          graphParts.push(
            `${vCur}[${inputIdx}:v]overlay=0:0:eof_action=repeat${enablePart}${nextV}`
          );
          vCur = nextV;
        }
      }
    });
    return vCur;
  }

  private async prepareLayerOverlayInputs(
    ffmpeg: FFmpeg,
    fetchFile: (data: string | Blob | File) => Promise<Uint8Array>,
    layers: readonly GifLayerItem[],
    frameW: number,
    frameH: number,
    fps: number,
    clipStart: number,
    clipEnd: number,
    startInputIdx: number,
    writtenOverlayNames: string[],
    signal?: AbortSignal
  ): Promise<{ nextInputIdx: number; extraInputArgs: string[]; layerSpecs: PreparedLayerSpec[] }> {
    let nextInputIdx = startInputIdx;
    const extraInputArgs: string[] = [];
    const layerSpecs: PreparedLayerSpec[] = [];

    for (let i = 0; i < layers.length; i += 1) {
      this.throwIfAborted(signal);
      const layer = layers[i];
      const win = resolveRelativeTimeWindow(
        { scope: 'time-range', startTime: layer.startTime, endTime: layer.endTime },
        clipStart,
        clipEnd
      );
      if (!win) continue;

      const hasStartAnim = Boolean(layer.startAnimation && layer.startAnimation.kind !== 'none');

      if (layer.kind === 'sticker' && hasStartAnim) {
        const seq = await renderAnimatedStickerSequence(
          layer,
          frameW,
          frameH,
          fps,
          clipStart,
          clipEnd
        );
        if (seq.pngFrames.length === 0) continue;
        const prefix = `stk_sa_${i}_${Date.now()}`;
        for (let fIdx = 0; fIdx < seq.pngFrames.length; fIdx += 1) {
          const fname = `${prefix}_${String(fIdx + 1).padStart(4, '0')}.png`;
          await ffmpeg.writeFile(fname, seq.pngFrames[fIdx]);
          writtenOverlayNames.push(fname);
        }
        extraInputArgs.push(
          '-framerate',
          seq.effectiveFps.toFixed(2),
          '-itsoffset',
          win.relStart.toFixed(3),
          '-i',
          `${prefix}_%04d.png`
        );
        layerSpecs.push({
          kind: 'sticker',
          isFullFrameSequence: true,
          isPreRasterizedSequence: true,
          inputIdx: nextInputIdx++,
          relStart: win.relStart,
          relEnd: win.relEnd,
          pxW: frameW,
          pxH: frameH,
          cx: Math.round(frameW / 2),
          cy: Math.round(frameH / 2),
          rotationDeg: 0,
        });
      } else if (layer.kind === 'sticker' && layer.externalAnimatedUrl) {
        const decoded = await decodeAnimatedMediaFromUrl(layer.externalAnimatedUrl);
        const pxW = Math.max(8, Math.round((layer.w * frameW) / 2) * 2);
        const pxH = Math.max(8, Math.round((layer.h * frameH) / 2) * 2);
        const seq = await exportDecodedMediaFramesAsPngSequence(
          decoded,
          fps,
          pxW,
          pxH,
          layer.rotationDeg || 0
        );
        if (seq.pngFrames.length === 0) continue;
        const prefix = `stk_seq_${i}_${Date.now()}`;
        for (let fIdx = 0; fIdx < seq.pngFrames.length; fIdx += 1) {
          const fname = `${prefix}_${String(fIdx + 1).padStart(4, '0')}.png`;
          await ffmpeg.writeFile(fname, seq.pngFrames[fIdx]);
          writtenOverlayNames.push(fname);
        }
        extraInputArgs.push(
          '-stream_loop',
          '-1',
          '-framerate',
          seq.effectiveFps.toFixed(2),
          '-itsoffset',
          win.relStart.toFixed(3),
          '-i',
          `${prefix}_%04d.png`
        );
        layerSpecs.push({
          kind: 'sticker',
          isFullFrameSequence: false,
          isPreRasterizedSequence: true,
          inputIdx: nextInputIdx++,
          relStart: win.relStart,
          relEnd: win.relEnd,
          pxW: seq.outW,
          pxH: seq.outH,
          cx: Math.round((layer.x + layer.w / 2) * frameW),
          cy: Math.round((layer.y + layer.h / 2) * frameH),
          rotationDeg: 0,
        });
      } else if (layer.kind === 'sticker') {
        const sticker = getBundledSticker(layer.stickerId);
        if (!sticker || typeof document === 'undefined') continue;
        const assetUrl = new URL(getStickerAssetUrl(sticker), document.baseURI).href;
        const stickerBytes = await fetchFile(assetUrl);
        const fname = `gif_stk_${i}_${Date.now()}.gif`;
        await ffmpeg.writeFile(fname, stickerBytes);
        writtenOverlayNames.push(fname);
        extraInputArgs.push('-ignore_loop', '0', '-itsoffset', win.relStart.toFixed(3), '-i', fname);
        layerSpecs.push({
          kind: 'sticker',
          isFullFrameSequence: false,
          isPreRasterizedSequence: false,
          inputIdx: nextInputIdx++,
          relStart: win.relStart,
          relEnd: win.relEnd,
          pxW: Math.max(8, Math.round((layer.w * frameW) / 2) * 2),
          pxH: Math.max(8, Math.round((layer.h * frameH) / 2) * 2),
          cx: Math.round((layer.x + layer.w / 2) * frameW),
          cy: Math.round((layer.y + layer.h / 2) * frameH),
          rotationDeg: layer.rotationDeg || 0,
        });
      } else {
        const needsCapSeq = Boolean((layer.animation && layer.animation !== 'none') || hasStartAnim);
        if (needsCapSeq) {
          const seq = await renderAnimatedCaptionSequence(
            layer,
            frameW,
            frameH,
            fps,
            clipStart,
            clipEnd
          );
          if (seq.pngFrames.length === 0) continue;
          const prefix = `cap_seq_${i}_${Date.now()}`;
          for (let fIdx = 0; fIdx < seq.pngFrames.length; fIdx += 1) {
            const fname = `${prefix}_${String(fIdx + 1).padStart(4, '0')}.png`;
            await ffmpeg.writeFile(fname, seq.pngFrames[fIdx]);
            writtenOverlayNames.push(fname);
          }
          extraInputArgs.push(
            '-framerate',
            seq.effectiveFps.toFixed(2),
            '-itsoffset',
            win.relStart.toFixed(3),
            '-i',
            `${prefix}_%04d.png`
          );
          layerSpecs.push({
            kind: 'caption',
            isSequence: true,
            inputIdx: nextInputIdx++,
            relStart: win.relStart,
            relEnd: win.relEnd,
          });
        } else {
          const layerPng = await renderGifLayerOverlayPng(layer, frameW, frameH);
          if (!layerPng) continue;
          const fname = `gif_layer_${i}_${Date.now()}.png`;
          await ffmpeg.writeFile(fname, layerPng);
          writtenOverlayNames.push(fname);
          extraInputArgs.push('-i', fname);
          layerSpecs.push({
            kind: 'caption',
            isSequence: false,
            inputIdx: nextInputIdx++,
            relStart: win.relStart,
            relEnd: win.relEnd,
          });
        }
      }
    }

    return { nextInputIdx, extraInputArgs, layerSpecs };
  }

  private appendLayersToFilterGraph(
    vCurInitial: string,
    layerSpecs: readonly PreparedLayerSpec[],
    fps: number,
    graphParts: string[]
  ): string {
    let streamLabel = vCurInitial;
    layerSpecs.forEach((spec, idx) => {
      const nextLbl = `[lyr_${idx}]`;
      const enable = `:enable='between(t,${spec.relStart.toFixed(3)},${spec.relEnd.toFixed(3)})'`;
      if (spec.kind === 'sticker') {
        if (spec.isFullFrameSequence) {
          graphParts.push(
            `${streamLabel}[${spec.inputIdx}:v]overlay=0:0${enable}:shortest=0${nextLbl}`
          );
        } else {
          const stkPad = `[stk_p_${idx}]`;
          if (spec.isPreRasterizedSequence) {
            graphParts.push(`[${spec.inputIdx}:v]format=rgba${stkPad}`);
          } else {
            const rotRad = ((spec.rotationDeg * Math.PI) / 180).toFixed(4);
            const rotStep =
              spec.rotationDeg !== 0
                ? `,rotate=${rotRad}:c=none:ow='rotw(${rotRad})':oh='roth(${rotRad})'`
                : '';
            graphParts.push(
              `[${spec.inputIdx}:v]fps=${fps},scale=${spec.pxW}:${spec.pxH}:flags=lanczos,format=rgba${rotStep}${stkPad}`
            );
          }
          graphParts.push(
            `${streamLabel}${stkPad}overlay=x='${spec.cx}-overlay_w/2':y='${spec.cy}-overlay_h/2'${enable}:shortest=1${nextLbl}`
          );
        }
      } else if (spec.isSequence) {
        graphParts.push(`${streamLabel}[${spec.inputIdx}:v]overlay=0:0${enable}:shortest=0${nextLbl}`);
      } else {
        graphParts.push(
          `${streamLabel}[${spec.inputIdx}:v]overlay=0:0:eof_action=repeat${enable}${nextLbl}`
        );
      }
      streamLabel = nextLbl;
    });
    return streamLabel;
  }

  private throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new DOMException('Processing canceled.', 'AbortError');
    }
  }

  private getLastErrorLine(): string {
    const match = this.lastLogs
      .filter((line) => /error|invalid|failed|unable|no such/i.test(line))
      .pop();
    return match ? match.trim().slice(0, 180) : '';
  }

  private async safeDelete(ffmpeg: FFmpeg, path: string): Promise<void> {
    try {
      await ffmpeg.deleteFile(path);
    } catch {
      // ignore missing virtual files
    }
  }
}
