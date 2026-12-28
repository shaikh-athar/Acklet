import { clamp } from './format';

export type StartAnimationKind =
  | 'none'
  | 'fade-in'
  | 'slide-top'
  | 'slide-bottom'
  | 'slide-left'
  | 'slide-right'
  | 'pop-up'
  | 'pop-in';

export interface StartAnimationConfig {
  kind: StartAnimationKind;
  durationSec: number;
}

export const START_ANIMATION_MIN_DURATION_SEC = 0.3;
export const START_ANIMATION_MAX_DURATION_SEC = 1.5;
export const START_ANIMATION_DEFAULT_DURATION_SEC = 0.6;

export const DEFAULT_START_ANIMATION: StartAnimationConfig = {
  kind: 'none',
  durationSec: START_ANIMATION_DEFAULT_DURATION_SEC,
};

export const START_ANIMATION_OPTIONS: readonly { id: StartAnimationKind; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'fade-in', label: 'Fade in' },
  { id: 'slide-top', label: 'Slide from top' },
  { id: 'slide-bottom', label: 'Slide from bottom' },
  { id: 'slide-left', label: 'Slide from left' },
  { id: 'slide-right', label: 'Slide from right' },
  { id: 'pop-up', label: 'Pop up' },
  { id: 'pop-in', label: 'Pop in' },
];

export interface StartAnimationTransform {
  alpha: number;
  dxPx: number;
  dyPx: number;
  scale: number;
}

export function clampStartAnimationDuration(seconds: number): number {
  if (!Number.isFinite(seconds)) return START_ANIMATION_DEFAULT_DURATION_SEC;
  return Number(
    clamp(seconds, START_ANIMATION_MIN_DURATION_SEC, START_ANIMATION_MAX_DURATION_SEC).toFixed(2)
  );
}

function easeOutCubic(u: number): number {
  const t = clamp(u, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(u: number, overshoot = 1.45): number {
  const t = clamp(u, 0, 1) - 1;
  return 1 + (overshoot + 1) * Math.pow(t, 3) + overshoot * Math.pow(t, 2);
}

/**
 * Computes deterministic start-of-clip entrance geometry & opacity shared between live preview and FFmpeg export.
 * Plays once across `[0, durationSec]`, then settles at `{ alpha: 1, dxPx: 0, dyPx: 0, scale: 1 }`.
 */
export function computeStartAnimationTransform(
  kind: StartAnimationKind | undefined,
  durationSec: number,
  elapsedSec: number,
  frameW: number,
  frameH: number
): StartAnimationTransform {
  if (!kind || kind === 'none') {
    return { alpha: 1, dxPx: 0, dyPx: 0, scale: 1 };
  }
  const dur = clampStartAnimationDuration(durationSec);
  const t = clamp(elapsedSec, 0, dur);
  if (t >= dur) {
    return { alpha: 1, dxPx: 0, dyPx: 0, scale: 1 };
  }

  const rawProgress = t / dur;
  const eased = easeOutCubic(rawProgress);
  const travelX = Math.max(16, frameW * 0.32);
  const travelY = Math.max(16, frameH * 0.32);

  switch (kind) {
    case 'fade-in':
      return {
        alpha: eased,
        dxPx: 0,
        dyPx: 0,
        scale: 1,
      };
    case 'slide-top':
      return {
        alpha: clamp(rawProgress * 1.6, 0, 1),
        dxPx: 0,
        dyPx: -(1 - eased) * travelY,
        scale: 1,
      };
    case 'slide-bottom':
      return {
        alpha: clamp(rawProgress * 1.6, 0, 1),
        dxPx: 0,
        dyPx: (1 - eased) * travelY,
        scale: 1,
      };
    case 'slide-left':
      return {
        alpha: clamp(rawProgress * 1.6, 0, 1),
        dxPx: -(1 - eased) * travelX,
        dyPx: 0,
        scale: 1,
      };
    case 'slide-right':
      return {
        alpha: clamp(rawProgress * 1.6, 0, 1),
        dxPx: (1 - eased) * travelX,
        dyPx: 0,
        scale: 1,
      };
    case 'pop-up': {
      const spring = easeOutBack(rawProgress, 1.3);
      return {
        alpha: clamp(rawProgress * 2.1, 0, 1),
        dxPx: 0,
        dyPx: (1 - spring) * Math.max(14, frameH * 0.18),
        scale: clamp(0.76 + 0.24 * spring, 0.5, 1.15),
      };
    }
    case 'pop-in': {
      const spring = easeOutBack(rawProgress, 1.6);
      return {
        alpha: clamp(rawProgress * 2.2, 0, 1),
        dxPx: 0,
        dyPx: 0,
        scale: clamp(0.28 + 0.72 * spring, 0.2, 1.18),
      };
    }
  }
}

/**
 * Renders a transformed frame bitmap onto a solid dark/transparent background canvas for static image sources.
 */
export function drawStartAnimatedFrameOnCanvas(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
  config: StartAnimationConfig | undefined,
  elapsedSec: number
): void {
  ctx.clearRect(0, 0, outW, outH);
  ctx.fillStyle = '#0B0F19';
  ctx.fillRect(0, 0, outW, outH);

  const tx = computeStartAnimationTransform(
    config?.kind ?? 'none',
    config?.durationSec ?? START_ANIMATION_DEFAULT_DURATION_SEC,
    elapsedSec,
    outW,
    outH
  );

  // Contain inside outW × outH cleanly
  const scaleContain = Math.min(outW / Math.max(1, srcW), outH / Math.max(1, srcH));
  const drawW = srcW * scaleContain;
  const drawH = srcH * scaleContain;

  ctx.save();
  ctx.globalAlpha = tx.alpha;
  ctx.translate(outW / 2 + tx.dxPx, outH / 2 + tx.dyPx);
  ctx.scale(tx.scale, tx.scale);
  ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

/**
 * Renders a full animated frame sequence from a static image across `clipDurationSec`
 * using `computeStartAnimationTransform` so preview and FFmpeg export match pixel-for-pixel.
 */
export async function renderImageClipWithStartAnimation(
  file: File,
  outW: number,
  outH: number,
  clipDurationSec: number,
  fps: number,
  config: StartAnimationConfig | undefined
): Promise<{ pngFrames: Uint8Array<ArrayBuffer>[]; effectiveFps: number; outW: number; outH: number }> {
  const safeW = Math.max(16, Math.round(outW / 2) * 2);
  const safeH = Math.max(16, Math.round(outH / 2) * 2);
  const safeFps = clamp(Math.round(fps || 15), 5, 24);
  const dur = Math.max(0.2, clipDurationSec);
  const hasAnim = Boolean(config && config.kind !== 'none');
  const frameCount = hasAnim ? clamp(Math.round(dur * safeFps), 2, 120) : 1;

  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode uploaded image.'));
      el.src = imgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = safeW;
    canvas.height = safeH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    const srcW = img.naturalWidth || safeW;
    const srcH = img.naturalHeight || safeH;
    const pngFrames: Uint8Array<ArrayBuffer>[] = [];
    const animDur = config ? clampStartAnimationDuration(config.durationSec) : 0;
    let settledBytes: Uint8Array<ArrayBuffer> | null = null;

    for (let i = 0; i < frameCount; i += 1) {
      const elapsedSec = hasAnim ? i / safeFps : dur;
      if (settledBytes && hasAnim && elapsedSec >= animDur) {
        pngFrames.push(new Uint8Array(settledBytes));
        continue;
      }
      drawStartAnimatedFrameOnCanvas(ctx, img, srcW, srcH, safeW, safeH, config, elapsedSec);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (hasAnim && elapsedSec >= animDur) {
          settledBytes = bytes;
        }
        pngFrames.push(bytes);
      }
    }
    return { pngFrames, effectiveFps: safeFps, outW: safeW, outH: safeH };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}
