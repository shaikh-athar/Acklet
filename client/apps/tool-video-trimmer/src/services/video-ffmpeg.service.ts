import { Injectable, OnDestroy, signal } from '@angular/core';
import type { FFmpeg } from '@ffmpeg/ffmpeg';
import { clamp, formatBytes, getFileExtension, toSafeBaseName } from '../lib/format';
import {
  computeScaledHeight,
  getCropAspectRatio,
  getResizeTargetHeight,
} from '../lib/estimate';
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
  GifQuality,
  LoudnessTarget,
  NormalizedCropRect,
  ResizePreset,
  RotationAngle,
  ScopedCropConfig,
  VideoAnnotation,
  VideoFormat,
} from '../lib/presets';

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
  fps: number;
  width: number;
  /** Total loops: null = infinite, 1 = play once, 2..20 = repeat count. */
  loopCount: number | null;
  targetMB: number | null;
  direction?: GifDirection;
  speed?: number;
  crop?: CropAspect;
  cropRect?: NormalizedCropRect | null;
  quality?: GifQuality;
  frameDrop?: FrameDropStep;
  exportFormat?: GifExportFormat;
  captionText?: string;
  captionPosition?: CaptionPosition;
  captionSize?: CaptionSize;
  sourceWidth?: number;
  sourceHeight?: number;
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
  cropRect?: NormalizedCropRect | null
): string | null {
  if (cropRect && cropRect.w > 0.02 && cropRect.h > 0.02 && (cropRect.w < 0.99 || cropRect.h < 0.99 || cropRect.x > 0.01 || cropRect.y > 0.01)) {
    const w = clamp(cropRect.w, 0.05, 1).toFixed(4);
    const h = clamp(cropRect.h, 0.05, 1).toFixed(4);
    const x = clamp(cropRect.x, 0, 1 - Number(w)).toFixed(4);
    const y = clamp(cropRect.y, 0, 1 - Number(h)).toFixed(4);
    return `crop='max(2,trunc(iw*${w}/2)*2)':'max(2,trunc(ih*${h}/2)*2)':'trunc(iw*${x}/2)*2':'trunc(ih*${y}/2)*2'`;
  }
  const ratio = getCropAspectRatio(crop);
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
    const rawDuration = Math.max(0.1, end - start);
    const outDuration = speedRamp
      ? rawDuration * 0.25 / 0.5 + rawDuration * 0.5 + rawDuration * 0.25 / 1.75
      : rawDuration / (speed > 0 ? speed : 1);
    const inExt = getFileExtension(file.name) || 'mp4';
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
    const activeAnnotations = !isAudioOnly
      ? annotations
          .map((ann) => {
            const win = resolveRelativeTimeWindow(ann, start, end);
            return win ? { ann, ...win } : null;
          })
          .filter((item): item is { ann: VideoAnnotation; relStart: number; relEnd: number; wholeTrim: boolean } =>
            item !== null
          )
      : [];
    const hasAnnotations = activeAnnotations.length > 0;
    const usePadBlur = !isAudioOnly && aspectMode === 'pad' && crop !== 'original' && !hasDragCrop && !isScopedTimedCrop;
    const canStreamCopy =
      !isAudioOnly &&
      !speedRamp &&
      speed === 1 &&
      crop === 'original' &&
      !hasDragCrop &&
      !isScopedTimedCrop &&
      !hasAnnotations &&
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
    onProgress({ stage: 'Reading video into browser memory…', ratio: null });
    await ffmpeg.writeFile(inName, await fetchFile(file));
    this.throwIfAborted(signal);

    let customAudioName: string | null = null;
    if (activeCustomAudio) {
      const caExt = getFileExtension(activeCustomAudio.file.name) || 'mp3';
      customAudioName = `custom_audio.${caExt}`;
      await ffmpeg.writeFile(customAudioName, await fetchFile(activeCustomAudio.file));
      this.throwIfAborted(signal);
    }

    const writtenOverlayFiles: string[] = [];
    const annotationOverlayInputMap = new Map<string, number>();
    if (hasAnnotations) {
      const overlayW = Math.max(16, Math.round(sourceWidth));
      const overlayH = Math.max(16, Math.round(sourceHeight));
      for (const item of activeAnnotations) {
        if (
          item.ann.type === 'rectangle' ||
          item.ann.type === 'circle' ||
          item.ann.type === 'arrow' ||
          item.ann.type === 'freehand'
        ) {
          const pngBytes = await renderAnnotationOverlayPng(item.ann, overlayW, overlayH);
          if (pngBytes) {
            const fname = `ann_${writtenOverlayFiles.length}.png`;
            await ffmpeg.writeFile(fname, pngBytes);
            this.throwIfAborted(signal);
            const inputIndex = 1 + writtenOverlayFiles.length;
            writtenOverlayFiles.push(fname);
            annotationOverlayInputMap.set(item.ann.id, inputIndex);
          }
        }
      }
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
          (hasAnnotations || isScopedTimedCrop || usePadBlur || speedRamp || Boolean(activeCustomAudio));

        const audioTailFilters: string[] = [];
        const stripOrigAudio =
          !isAudioOnly &&
          (mute || volumePercent <= 0 || activeCustomAudio?.mode === 'replace');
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
          const encodeArgs = ['-ss', start.toFixed(3), '-t', rawDuration.toFixed(3), '-i', inName];
          for (const overlayFile of writtenOverlayFiles) {
            encodeArgs.push('-i', overlayFile);
          }
          let customAudioInputIdx = -1;
          if (activeCustomAudio && customAudioName) {
            customAudioInputIdx = 1 + writtenOverlayFiles.length;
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
      fps,
      width,
      loopCount,
      targetMB,
      direction = 'forward',
      speed = 1,
      crop = 'original',
      cropRect = null,
      quality = 'balanced',
      frameDrop = 1,
      exportFormat = 'gif',
      captionText = '',
      captionPosition = 'bottom',
      captionSize = 'medium',
      sourceWidth = 0,
      sourceHeight = 0,
      onProgress,
      signal,
    } = req;
    const rawDuration = Math.max(0.1, end - start);
    const baseOutDuration = rawDuration / (speed > 0 ? speed : 1);
    const finalOutDuration = direction === 'boomerang' ? baseOutDuration * 2 : baseOutDuration;
    const inExt = getFileExtension(file.name) || 'mp4';
    const inName = `input.${inExt}`;
    const captionName = 'caption.png';
    const isMp4Out = exportFormat === 'mp4';
    const outName = isMp4Out ? 'output.mp4' : 'output.gif';

    const ffmpeg = await this.ensureLoaded(onProgress);
    this.throwIfAborted(signal);

    const { fetchFile } = await import('@ffmpeg/util');
    this.lastLogs = [];
    onProgress({ stage: 'Reading video into browser memory…', ratio: null });
    await ffmpeg.writeFile(inName, await fetchFile(file));
    this.throwIfAborted(signal);

    const buildBaseChain = async (
      passWidth: number,
      passFps: number
    ): Promise<{ filterPrefix: string; hasCaption: boolean; outH: number }> => {
      const cleanCaption = captionText.trim();
      const outH = computeScaledHeight(passWidth, sourceWidth, sourceHeight, crop, cropRect);
      const captionPng = cleanCaption
        ? await renderCaptionOverlayPng(cleanCaption, passWidth, outH, captionPosition, captionSize)
        : null;
      if (captionPng) {
        await ffmpeg.writeFile(captionName, captionPng);
      }

      const chainParts: string[] = [];
      const cropExpr = buildSpatialCropFilter(crop, cropRect);
      if (cropExpr) chainParts.push(cropExpr);
      if (speed !== 1 && speed > 0) {
        chainParts.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);
      }
      chainParts.push(`fps=${passFps}`);
      if (frameDrop > 1) {
        const droppedFps = Math.max(2, Math.round(passFps / frameDrop));
        chainParts.push(`select='not(mod(n\\,${frameDrop}))'`, `setpts=N/(${droppedFps}*TB)`);
      }
      chainParts.push(`scale=${passWidth}:-2:flags=lanczos`);

      let filterComplex = `[0:v]${chainParts.join(',')}[scaled];`;
      let streamLabel = '[scaled]';

      if (captionPng) {
        filterComplex += `${streamLabel}[1:v]overlay=0:0[captioned];`;
        streamLabel = '[captioned]';
      }

      if (direction === 'reverse') {
        filterComplex += `${streamLabel}reverse[ordered];`;
        streamLabel = '[ordered]';
      } else if (direction === 'boomerang') {
        filterComplex += `${streamLabel}split[fwd][revsrc];[revsrc]reverse[rev];[fwd][rev]concat=n=2:v=1[ordered];`;
        streamLabel = '[ordered]';
      }

      return {
        filterPrefix: `${filterComplex}${streamLabel}`,
        hasCaption: Boolean(captionPng),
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

      const { filterPrefix, hasCaption } = await buildBaseChain(passWidth, passFps);
      const { maxColors, paletteUse } = buildDitherParams(passQuality);
      const filterComplex = `${filterPrefix}split[s0][s1];[s0]palettegen=max_colors=${maxColors}:stats_mode=diff[p];[s1][p]paletteuse=${paletteUse}`;

      const args = [
        '-ss',
        start.toFixed(3),
        '-t',
        rawDuration.toFixed(3),
        '-i',
        inName,
      ];
      if (hasCaption) {
        args.push('-i', captionName);
      }
      args.push(
        '-filter_complex',
        filterComplex,
        '-loop',
        resolveFfmpegLoopFlag(loopCount),
        '-y',
        outName
      );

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
        const { filterPrefix, hasCaption } = await buildBaseChain(width, fps);
        const filterComplex = `${filterPrefix}scale='trunc(iw/2)*2':'trunc(ih/2)*2'[vout]`;
        const args = ['-ss', start.toFixed(3), '-t', rawDuration.toFixed(3), '-i', inName];
        if (hasCaption) args.push('-i', captionName);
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
        };
      }

      let bytes = await encodeGifPass(width, fps, quality, 'Creating palette-optimized GIF…');
      const firstPassBytes = bytes.byteLength;
      let beforeBytes = file.size;
      const hasTarget = targetMB != null && Number.isFinite(targetMB) && targetMB > 0;
      const targetBytes = hasTarget ? (targetMB as number) * 1024 * 1024 : Infinity;

      let note = '';
      let noteTone: 'success' | 'warn' = 'success';

      if (hasTarget && bytes.byteLength > targetBytes) {
        beforeBytes = firstPassBytes;
        const ratio = targetBytes / bytes.byteLength;
        const optWidth = Math.max(
          240,
          Math.round((width * Math.max(0.6, Math.sqrt(ratio))) / 10) * 10
        );
        const optFps = Math.max(5, ratio < 0.65 ? Math.min(fps, 10) : fps);

        const optimized = await encodeGifPass(
          optWidth,
          optFps,
          'compact',
          'Optimizing GIF for target size…'
        );
        if (optimized.byteLength < bytes.byteLength) {
          bytes = optimized;
        }

        const pct = beforeBytes > bytes.byteLength
          ? Math.round(((beforeBytes - bytes.byteLength) / beforeBytes) * 100)
          : 0;
        if (bytes.byteLength <= targetBytes) {
          note = `Optimized from ${formatBytes(beforeBytes)} to ${formatBytes(bytes.byteLength)}${pct > 0 ? ` (${pct}% saved)` : ''}.`;
          noteTone = 'success';
        } else {
          note = `Final GIF is ${formatBytes(bytes.byteLength)} (from ${formatBytes(beforeBytes)}), still above your ${targetMB} MB target.`;
          noteTone = 'warn';
        }
      } else {
        const pct = file.size > bytes.byteLength
          ? Math.round(((file.size - bytes.byteLength) / file.size) * 100)
          : 0;
        note = hasTarget
          ? `Fits within your ${targetMB} MB target (${formatBytes(bytes.byteLength)}).`
          : pct > 0
            ? `Compressed to ${formatBytes(bytes.byteLength)} (${pct}% smaller than input video).`
            : '';
        noteTone = 'success';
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
      };
    } finally {
      this.activeProgressCb = null;
      if (!signal?.aborted) {
        await this.safeDelete(ffmpeg, inName);
        await this.safeDelete(ffmpeg, captionName);
        await this.safeDelete(ffmpeg, outName);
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
