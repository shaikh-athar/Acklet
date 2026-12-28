import { clamp } from './format';
import type {
  CropAspect,
  FrameDropStep,
  GifDirection,
  GifQuality,
  NormalizedCropRect,
  ResizePreset,
} from './presets';

export interface GifEstimateInput {
  durationSeconds: number;
  fps: number;
  width: number;
  sourceWidth?: number;
  sourceHeight?: number;
  targetMB?: number | null;
  speed?: number;
  direction?: GifDirection;
  crop?: CropAspect;
  quality?: GifQuality;
  frameDrop?: FrameDropStep;
  cropRect?: NormalizedCropRect | null;
}

export interface GifEstimateResult {
  frames: number;
  outputWidth: number;
  outputHeight: number;
  estimatedBytes: number;
  estimatedMp4Bytes: number;
  withinTarget: boolean | null;
}

export function getCropAspectRatio(crop: CropAspect = 'original'): number | null {
  switch (crop) {
    case '16:9':
      return 16 / 9;
    case '9:16':
      return 9 / 16;
    case '1:1':
      return 1;
    case '4:5':
      return 4 / 5;
    default:
      return null;
  }
}

export function getResizeTargetHeight(resize: ResizePreset): number | null {
  switch (resize) {
    case '1080p':
      return 1080;
    case '720p':
      return 720;
    case '480p':
      return 480;
    default:
      return null;
  }
}

/**
 * Matches ffmpeg's `scale=<width>:-2` rounding (nearest even integer >= 2),
 * accounting for aspect-ratio or freehand drag crops applied before scaling.
 */
export function computeScaledHeight(
  targetWidth: number,
  sourceWidth?: number,
  sourceHeight?: number,
  crop: CropAspect = 'original',
  cropRect?: NormalizedCropRect | null
): number {
  const safeWidth = Math.max(2, Math.round(targetWidth));
  if (
    cropRect &&
    cropRect.w > 0.02 &&
    cropRect.h > 0.02 &&
    sourceWidth &&
    sourceHeight &&
    sourceWidth > 0 &&
    sourceHeight > 0
  ) {
    const croppedW = sourceWidth * cropRect.w;
    const croppedH = sourceHeight * cropRect.h;
    return Math.max(2, Math.round(((croppedH / croppedW) * safeWidth) / 2) * 2);
  }
  const cropRatio = getCropAspectRatio(crop);
  if (cropRatio != null) {
    return Math.max(2, Math.round((safeWidth / cropRatio) / 2) * 2);
  }
  if (!sourceWidth || !sourceHeight || sourceWidth <= 0 || sourceHeight <= 0) {
    const fallback = (safeWidth * 9) / 16;
    return Math.max(2, Math.round(fallback / 2) * 2);
  }
  const scaled = (sourceHeight / sourceWidth) * safeWidth;
  return Math.max(2, Math.round(scaled / 2) * 2);
}

export const AUTO_GIF_BUDGET_BYTES = 4.5 * 1024 * 1024;
export const AUTO_GIF_HARD_LIMIT_BYTES = 18 * 1024 * 1024;

export interface AutoGifQualityInput {
  durationSeconds: number;
  sourceWidth?: number;
  sourceHeight?: number;
  sourceFps?: number;
  crop?: CropAspect;
  cropRect?: NormalizedCropRect | null;
  budgetBytes?: number;
}

export interface AutoGifQualityResult {
  fps: number;
  width: number;
  quality: GifQuality;
  frameDrop: FrameDropStep;
  estimatedBytes: number;
}

/**
 * Deterministically picks GIF encoding settings (width, fps 10..15, palette, frame drop)
 * from source clip metadata without exposing manual sliders to the user.
 */
export function chooseAutoGifQuality(input: AutoGifQualityInput): AutoGifQualityResult {
  const duration = Number.isFinite(input.durationSeconds)
    ? Math.max(0.1, input.durationSeconds)
    : 3;
  const budgetBytes =
    input.budgetBytes != null && Number.isFinite(input.budgetBytes) && input.budgetBytes > 0
      ? input.budgetBytes
      : AUTO_GIF_BUDGET_BYTES;
  const sourceWidth = input.sourceWidth && input.sourceWidth > 0 ? input.sourceWidth : 480;
  const width =
    duration > 6 ? 480 : clamp(Math.round(sourceWidth / 2) * 2, 240, 720);
  const baseQuality: GifQuality = duration < 3 ? 'sharp' : 'balanced';

  let chosenFps = 10;
  let chosenQuality: GifQuality = baseQuality;
  let chosenEstBytes = 0;

  const tryPalette = (q: GifQuality): boolean => {
    for (let fps = 15; fps >= 10; fps -= 1) {
      const est = estimateGifOutput({
        durationSeconds: duration,
        fps,
        width,
        sourceWidth: input.sourceWidth,
        sourceHeight: input.sourceHeight,
        crop: input.crop ?? 'original',
        cropRect: input.cropRect,
        quality: q,
        frameDrop: 1,
      });
      chosenFps = fps;
      chosenQuality = q;
      chosenEstBytes = est.estimatedBytes;
      if (est.estimatedBytes <= budgetBytes) {
        return true;
      }
    }
    return false;
  };

  if (!tryPalette(baseQuality)) {
    tryPalette('compact');
  }

  const srcFps = input.sourceFps && input.sourceFps > 0 ? clamp(input.sourceFps, 10, 120) : 30;
  const dropRatio = srcFps / chosenFps;
  const frameDrop: FrameDropStep = dropRatio >= 2.6 ? 3 : dropRatio >= 1.7 ? 2 : 1;

  return {
    fps: chosenFps,
    width,
    quality: chosenQuality,
    frameDrop,
    estimatedBytes: chosenEstBytes,
  };
}

/**
 * Pure deterministic estimate of GIF frame count, GIF LZW size, and equivalent H.264 MP4 size.
 */
export function estimateGifOutput(input: GifEstimateInput): GifEstimateResult {
  const rawDuration = Number.isFinite(input.durationSeconds)
    ? Math.max(0, input.durationSeconds)
    : 0;
  const speed = input.speed && input.speed > 0 ? clamp(input.speed, 0.25, 4) : 1;
  const effectiveDuration = rawDuration / speed;
  const fps = clamp(Math.round(input.fps || 10), 5, 30);
  const frameDrop = input.frameDrop && input.frameDrop > 1 ? input.frameDrop : 1;
  const outputWidth = clamp(Math.round(input.width || 480), 240, 720);
  const outputHeight = computeScaledHeight(
    outputWidth,
    input.sourceWidth,
    input.sourceHeight,
    input.crop ?? 'original',
    input.cropRect
  );

  if (effectiveDuration === 0) {
    return {
      frames: 0,
      outputWidth,
      outputHeight,
      estimatedBytes: 0,
      estimatedMp4Bytes: 0,
      withinTarget: null,
    };
  }

  const baseFrames = Math.max(1, Math.round((effectiveDuration * fps) / frameDrop));
  const frames = input.direction === 'boomerang' ? baseFrames * 2 : baseFrames;
  const pixels = outputWidth * outputHeight;
  const temporalFactor = clamp(1 - (fps - 8) * 0.012, 0.72, 1.04);
  const qualityFactor =
    input.quality === 'compact' ? 0.78 : input.quality === 'sharp' ? 1.08 : 1;
  const overheadBytes = 1400;
  const rawBytesPerFrame = pixels * 0.145;
  const estimatedBytes = Math.round(
    overheadBytes + frames * rawBytesPerFrame * temporalFactor * qualityFactor
  );

  // H.264 MP4 at ~0.12 bits/pixel/frame or ~450-1200 kbps scaled down by width & boomerang duration
  const mp4Dur = input.direction === 'boomerang' ? effectiveDuration * 2 : effectiveDuration;
  const effectiveFps = Math.max(3, fps / frameDrop);
  const mp4BitrateBps = clamp(pixels * effectiveFps * 0.14, 140_000, 1_800_000);
  const estimatedMp4Bytes = Math.max(16_000, Math.round((mp4BitrateBps / 8) * mp4Dur + 8_000));

  const hasTarget =
    input.targetMB != null &&
    Number.isFinite(input.targetMB) &&
    input.targetMB > 0;
  const withinTarget = hasTarget
    ? estimatedBytes <= (input.targetMB as number) * 1024 * 1024
    : null;

  return {
    frames,
    outputWidth,
    outputHeight,
    estimatedBytes,
    estimatedMp4Bytes,
    withinTarget,
  };
}

/**
 * Computes conservative GIF settings expected to stay under `targetMB`.
 */
export function fitGifSettingsToTarget(
  durationSeconds: number,
  currentFps: number,
  currentWidth: number,
  targetMB: number,
  sourceWidth?: number,
  sourceHeight?: number,
  extras?: Pick<GifEstimateInput, 'speed' | 'direction' | 'crop' | 'quality' | 'frameDrop' | 'cropRect'>
): { fps: number; width: number } {
  let fps = clamp(Math.round(currentFps), 5, 30);
  let width = clamp(Math.round(currentWidth), 240, 720);
  const budgetBytes = Math.max(0.1, targetMB) * 1024 * 1024 * 0.92;

  while (width > 240 || fps > 5) {
    const est = estimateGifOutput({
      durationSeconds,
      fps,
      width,
      sourceWidth,
      sourceHeight,
      ...extras,
    });
    if (est.estimatedBytes <= budgetBytes) break;

    if (width > 240) {
      width = Math.max(240, width - 20);
      const afterWidth = estimateGifOutput({
        durationSeconds,
        fps,
        width,
        sourceWidth,
        sourceHeight,
        ...extras,
      });
      if (afterWidth.estimatedBytes <= budgetBytes) break;
    }

    if (fps > 5) {
      fps = Math.max(5, fps - 1);
    }
  }

  return { fps, width };
}
