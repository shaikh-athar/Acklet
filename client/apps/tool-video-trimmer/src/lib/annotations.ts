import type { AnnotationPoint, VideoAnnotation } from './presets';
import { clamp } from './format';

/**
 * Computes the largest container-fitted video rectangle (letterboxed cleanly inside stage)
 * so the entire source frame is visible without cropping or clipping.
 */
export function fitVideoRectInStage(
  stageWidth: number,
  stageHeight: number,
  videoWidth: number,
  videoHeight: number,
  rotateDegrees = 0
): { width: number; height: number; offsetX: number; offsetY: number } {
  const sw = Math.max(0, stageWidth);
  const sh = Math.max(0, stageHeight);
  if (sw === 0 || sh === 0) {
    return { width: 0, height: 0, offsetX: 0, offsetY: 0 };
  }
  const rot = ((rotateDegrees % 360) + 360) % 360;
  const vw = rot === 90 || rot === 270 ? videoHeight || sh : videoWidth || sw;
  const vh = rot === 90 || rot === 270 ? videoWidth || sw : videoHeight || sh;

  const scale = Math.min(sw / Math.max(1, vw), sh / Math.max(1, vh));
  const width = Math.max(1, Math.round(vw * scale));
  const height = Math.max(1, Math.round(vh * scale));
  return {
    width,
    height,
    offsetX: Math.max(0, Math.round((sw - width) / 2)),
    offsetY: Math.max(0, Math.round((sh - height) / 2)),
  };
}

/**
 * Returns true when an annotation should be rendered at `playheadTime`.
 */
export function isAnnotationVisibleAtTime(
  ann: Pick<VideoAnnotation, 'scope' | 'startTime' | 'endTime'>,
  playheadTime: number
): boolean {
  if (ann.scope === 'whole-clip') return true;
  if (ann.scope === 'single-frame') {
    return Math.abs(playheadTime - ann.startTime) <= 0.12;
  }
  const lo = Math.min(ann.startTime, ann.endTime);
  const hi = Math.max(ann.startTime, ann.endTime);
  return playheadTime >= lo - 0.04 && playheadTime <= hi + 0.04;
}

/**
 * Converts annotation timing into trimmed FFmpeg `between(t, s, e)` bounds relative to `trimStart`.
 * Returns null if the annotation lies completely outside `[trimStart, trimEnd]`.
 */
export function resolveRelativeTimeWindow(
  ann: Pick<VideoAnnotation, 'scope' | 'startTime' | 'endTime'>,
  trimStart: number,
  trimEnd: number
): { relStart: number; relEnd: number; wholeTrim: boolean } | null {
  const dur = Math.max(0.08, trimEnd - trimStart);
  if (ann.scope === 'whole-clip') {
    return { relStart: 0, relEnd: dur, wholeTrim: true };
  }
  if (ann.scope === 'single-frame') {
    if (ann.startTime < trimStart - 0.04 || ann.startTime > trimEnd + 0.04) {
      return null;
    }
    const rel = clamp(ann.startTime - trimStart, 0, Math.max(0, dur - 0.08));
    return {
      relStart: Number(rel.toFixed(3)),
      relEnd: Number(Math.min(dur, rel + 0.08).toFixed(3)),
      wholeTrim: false,
    };
  }
  const lo = Math.max(trimStart, Math.min(ann.startTime, ann.endTime));
  const hi = Math.min(trimEnd, Math.max(ann.startTime, ann.endTime));
  if (hi - lo <= 0.02) return null;
  return {
    relStart: Number(clamp(lo - trimStart, 0, dur).toFixed(3)),
    relEnd: Number(clamp(hi - trimStart, 0, dur).toFixed(3)),
    wholeTrim: false,
  };
}

/**
 * Clamps and normalizes `#RRGGBB` to FFmpeg `0xRRGGBB` format.
 */
export function toFfmpegHexColor(hex: string): string {
  const cleaned = hex.trim().replace('#', '');
  return /^[0-9a-fA-F]{6}$/.test(cleaned) ? `0x${cleaned.toUpperCase()}` : '0xEF4444';
}

/**
 * Shared Canvas 2D vector drawing routine used by BOTH live preview overlay and FFmpeg PNG export.
 */
export function drawVectorAnnotationOnContext(
  ctx: CanvasRenderingContext2D,
  ann: Pick<
    VideoAnnotation,
    'type' | 'x' | 'y' | 'w' | 'h' | 'points' | 'color' | 'strokeWidth' | 'opacity'
  >,
  width: number,
  height: number
): void {
  const scaleFactor = Math.max(1, width / 640);
  const strokePx = clamp(ann.strokeWidth, 1, 12) * scaleFactor;
  const alpha = clamp(ann.opacity, 0.05, 1);

  ctx.save();
  ctx.globalAlpha = ann.type === 'solid' ? 1 : alpha;
  ctx.strokeStyle = ann.color;
  ctx.fillStyle = ann.color;
  ctx.lineWidth = strokePx;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const px = ann.x * width;
  const py = ann.y * height;
  const pw = ann.w * width;
  const ph = ann.h * height;

  if (ann.type === 'rectangle') {
    ctx.strokeRect(px, py, pw, ph);
  } else if (ann.type === 'circle') {
    ctx.beginPath();
    ctx.ellipse(
      px + pw / 2,
      py + ph / 2,
      Math.max(1, Math.abs(pw) / 2),
      Math.max(1, Math.abs(ph) / 2),
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  } else if (ann.type === 'arrow') {
    const p0: AnnotationPoint = ann.points?.[0] ?? { x: ann.x, y: ann.y };
    const p1: AnnotationPoint = ann.points?.[1] ?? { x: ann.x + ann.w, y: ann.y + ann.h };
    const x0 = p0.x * width;
    const y0 = p0.y * height;
    const x1 = p1.x * width;
    const y1 = p1.y * height;
    const angle = Math.atan2(y1 - y0, x1 - x0);
    const headLen = Math.max(10 * scaleFactor, strokePx * 3.2);

    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(
      x1 - headLen * Math.cos(angle - Math.PI / 6),
      y1 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      x1 - headLen * Math.cos(angle + Math.PI / 6),
      y1 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
  } else if (ann.type === 'freehand' && ann.points && ann.points.length >= 2) {
    ctx.beginPath();
    ctx.moveTo(ann.points[0].x * width, ann.points[0].y * height);
    for (let i = 1; i < ann.points.length; i += 1) {
      ctx.lineTo(ann.points[i].x * width, ann.points[i].y * height);
    }
    ctx.stroke();
  } else if (ann.type === 'solid') {
    ctx.fillRect(px, py, pw, ph);
  }

  ctx.restore();
}

/**
 * Renders a single vector annotation onto a transparent PNG buffer sized to match the exported video frame.
 */
export async function renderAnnotationOverlayPng(
  ann: VideoAnnotation,
  width: number,
  height: number
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(16, Math.round(width));
  canvas.height = Math.max(16, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawVectorAnnotationOnContext(ctx, ann, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}
