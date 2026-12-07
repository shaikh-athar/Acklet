// apps/tool-passport-photo/src/utils/crop-math.util.ts
import { CropRect } from '../models/passport-photo.models';

export type CropHandle = 'nw' | 'ne' | 'sw' | 'se';

export const MIN_CROP_EDGE_PX = 40;
export const MAX_ZOOM_FACTOR = 4;

/**
 * Returns the bounding box dimensions after rotating by a multiple of 90 degrees.
 */
export function getRotatedDimensions(
  width: number,
  height: number,
  rotationDeg: number
): { width: number; height: number } {
  const normalized = ((rotationDeg % 360) + 360) % 360;
  if (normalized === 90 || normalized === 270) {
    return { width: height, height: width };
  }
  return { width, height };
}

/**
 * Maximum inscribed rectangle inside (imgW, imgH) for the given aspect ratio (w / h).
 */
export function getMaxInscribedCropSize(
  imgWidth: number,
  imgHeight: number,
  aspectRatio: number
): { width: number; height: number } {
  if (imgWidth <= 0 || imgHeight <= 0 || aspectRatio <= 0) {
    return { width: 100, height: 100 };
  }

  let width = imgWidth;
  let height = width / aspectRatio;
  if (height > imgHeight) {
    height = imgHeight;
    width = height * aspectRatio;
  }
  return { width, height };
}

/**
 * Creates a centered default crop rectangle at ~88% of maximum inscribed size.
 */
export function createDefaultCropRect(
  imgWidth: number,
  imgHeight: number,
  aspectRatio: number
): CropRect {
  const maxSize = getMaxInscribedCropSize(imgWidth, imgHeight, aspectRatio);
  const scale = 0.88;
  const width = Math.max(Math.min(MIN_CROP_EDGE_PX, maxSize.width), maxSize.width * scale);
  const height = width / aspectRatio;
  return {
    x: (imgWidth - width) / 2,
    y: (imgHeight - height) / 2,
    width,
    height
  };
}

/**
 * Clamps a crop rectangle inside [0, imgWidth] x [0, imgHeight] while preserving aspectRatio.
 */
export function clampCropRect(
  rect: CropRect,
  imgWidth: number,
  imgHeight: number,
  aspectRatio: number,
  minEdge = MIN_CROP_EDGE_PX
): CropRect {
  const maxSize = getMaxInscribedCropSize(imgWidth, imgHeight, aspectRatio);
  const effectiveMinW = Math.min(minEdge, maxSize.width);
  const effectiveMinH = effectiveMinW / aspectRatio;

  let width = Math.max(effectiveMinW, Math.min(maxSize.width, rect.width));
  let height = width / aspectRatio;

  if (height < effectiveMinH) {
    height = effectiveMinH;
    width = height * aspectRatio;
  }
  if (height > maxSize.height) {
    height = maxSize.height;
    width = height * aspectRatio;
  }

  const x = Math.max(0, Math.min(imgWidth - width, rect.x));
  const y = Math.max(0, Math.min(imgHeight - height, rect.y));

  return { x, y, width, height };
}

/**
 * Computes zoom level (1.0 = full inscribed fit, up to MAX_ZOOM_FACTOR).
 */
export function computeZoomFromCrop(
  rect: CropRect,
  imgWidth: number,
  imgHeight: number,
  aspectRatio: number
): number {
  const maxSize = getMaxInscribedCropSize(imgWidth, imgHeight, aspectRatio);
  if (rect.width <= 0 || maxSize.width <= 0) return 1;
  const zoom = maxSize.width / rect.width;
  return Math.max(1, Math.min(MAX_ZOOM_FACTOR, Number(zoom.toFixed(2))));
}

/**
 * Scales a crop rectangle around its center to match a requested zoom level.
 */
export function applyZoomToCropRect(
  current: CropRect,
  zoom: number,
  imgWidth: number,
  imgHeight: number,
  aspectRatio: number
): CropRect {
  const clampedZoom = Math.max(1, Math.min(MAX_ZOOM_FACTOR, zoom));
  const maxSize = getMaxInscribedCropSize(imgWidth, imgHeight, aspectRatio);

  const newWidth = Math.max(
    Math.min(MIN_CROP_EDGE_PX, maxSize.width),
    maxSize.width / clampedZoom
  );
  const newHeight = newWidth / aspectRatio;

  const cx = current.x + current.width / 2;
  const cy = current.y + current.height / 2;

  return clampCropRect(
    {
      x: cx - newWidth / 2,
      y: cy - newHeight / 2,
      width: newWidth,
      height: newHeight
    },
    imgWidth,
    imgHeight,
    aspectRatio
  );
}

/**
 * Resizes a crop rectangle from a corner handle while keeping the opposite corner fixed
 * and maintaining the exact aspect ratio.
 */
export function resizeCropFromHandle(
  startRect: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  imgWidth: number,
  imgHeight: number,
  aspectRatio: number,
  minEdge = MIN_CROP_EDGE_PX
): CropRect {
  const anchorX = handle === 'nw' || handle === 'sw' ? startRect.x + startRect.width : startRect.x;
  const anchorY = handle === 'nw' || handle === 'ne' ? startRect.y + startRect.height : startRect.y;

  const movedX =
    handle === 'nw' || handle === 'sw'
      ? startRect.x + dx
      : startRect.x + startRect.width + dx;
  const movedY =
    handle === 'nw' || handle === 'ne'
      ? startRect.y + dy
      : startRect.y + startRect.height + dy;

  const rawW = Math.abs(movedX - anchorX);
  const rawH = Math.abs(movedY - anchorY);

  // Use the dominant axis delta to derive the aspect-locked box
  let width = Math.max(rawW, rawH * aspectRatio);
  let height = width / aspectRatio;

  // Max available room from anchor toward the dragged direction
  const maxWFromAnchor = handle === 'nw' || handle === 'sw' ? anchorX : imgWidth - anchorX;
  const maxHFromAnchor = handle === 'nw' || handle === 'ne' ? anchorY : imgHeight - anchorY;
  const maxAllowedW = Math.min(maxWFromAnchor, maxHFromAnchor * aspectRatio);

  const effectiveMinW = Math.min(minEdge, maxAllowedW);
  width = Math.max(effectiveMinW, Math.min(maxAllowedW, width));
  height = width / aspectRatio;

  const x = handle === 'nw' || handle === 'sw' ? anchorX - width : anchorX;
  const y = handle === 'nw' || handle === 'ne' ? anchorY - height : anchorY;

  return clampCropRect({ x, y, width, height }, imgWidth, imgHeight, aspectRatio, effectiveMinW);
}

/**
 * Creates a transformed offscreen/HTML canvas with optional 90-degree rotation and horizontal flip.
 */
export function renderRotatedCanvas(
  source: HTMLCanvasElement,
  rotationDeg: number,
  flipHorizontal = false
): HTMLCanvasElement {
  const normalized = ((rotationDeg % 360) + 360) % 360;
  if (normalized === 0 && !flipHorizontal) {
    return source;
  }

  const { width, height } = getRotatedDimensions(source.width, source.height, normalized);
  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) return source;

  ctx.save();
  ctx.translate(width / 2, height / 2);
  if (flipHorizontal) {
    ctx.scale(-1, 1);
  }
  ctx.rotate((normalized * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  ctx.restore();
  return out;
}
