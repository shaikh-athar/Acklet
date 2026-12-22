// apps/tool-background-remover/src/services/bg-remover-canvas.service.ts
import {
  BgAspectRatio,
  BgBrandProfile,
  BgExecutionSource,
  BgLogoPlacement,
  BgQualityMode,
  BgRenderSettings,
} from '../models/bg-remover.models';

const ETA_STORAGE_KEY = 'acklet-bg-eta-v1';

interface EtaSampleMap {
  fastMsPerMp: number;
  preciseMsPerMp: number;
  fastBaseMs: number;
  preciseBaseMs: number;
}

const DEFAULT_ETA: EtaSampleMap = {
  fastMsPerMp: 2200,
  preciseMsPerMp: 6800,
  fastBaseMs: 3200,
  preciseBaseMs: 7500,
};

export interface SubjectBBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RenderOutputResult {
  blob: Blob;
  alignedOriginalBlob: Blob | null;
  format: 'png' | 'jpg';
  hasShadow: boolean;
  width: number;
  height: number;
}

export function estimateProcessingSeconds(
  files: { width: number; height: number }[],
  mode: BgQualityMode
): number {
  const samples = loadEtaSamples();
  const base = mode === 'precise' ? samples.preciseBaseMs : samples.fastBaseMs;
  const perMp = mode === 'precise' ? samples.preciseMsPerMp : samples.fastMsPerMp;
  let totalMs = 0;
  for (const f of files) {
    const mp = Math.max(0.25, (f.width * f.height) / 1_000_000);
    totalMs += base + mp * perMp;
  }
  return Math.max(3, Math.round(totalMs / 1000));
}

export function recordProcessingDuration(
  mode: BgQualityMode,
  megapixels: number,
  elapsedMs: number
): void {
  if (typeof localStorage === 'undefined' || elapsedMs <= 0) return;
  try {
    const cur = loadEtaSamples();
    const mp = Math.max(0.25, megapixels);
    const measuredPerMp = Math.max(400, Math.min(25_000, elapsedMs / mp));
    if (mode === 'precise') {
      cur.preciseMsPerMp = Math.round(cur.preciseMsPerMp * 0.65 + measuredPerMp * 0.35);
    } else {
      cur.fastMsPerMp = Math.round(cur.fastMsPerMp * 0.65 + measuredPerMp * 0.35);
    }
    localStorage.setItem(ETA_STORAGE_KEY, JSON.stringify(cur));
  } catch {
    // Ignore storage quota errors
  }
}

function loadEtaSamples(): EtaSampleMap {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_ETA };
  try {
    const raw = localStorage.getItem(ETA_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ETA };
    const parsed = JSON.parse(raw);
    return {
      fastMsPerMp: Number(parsed.fastMsPerMp) || DEFAULT_ETA.fastMsPerMp,
      preciseMsPerMp: Number(parsed.preciseMsPerMp) || DEFAULT_ETA.preciseMsPerMp,
      fastBaseMs: Number(parsed.fastBaseMs) || DEFAULT_ETA.fastBaseMs,
      preciseBaseMs: Number(parsed.preciseBaseMs) || DEFAULT_ETA.preciseBaseMs,
    };
  } catch {
    return { ...DEFAULT_ETA };
  }
}

/**
 * Checks whether a small image (<= 2 MP) can run locally via a provided browser segmentation hook
 * (e.g., ONNX Runtime Web / @imgly/background-removal). Falls back cleanly to 'server' otherwise.
 */
export function resolveClientSegmentationRunner(
  files: { width: number; height: number }[]
): ((file: File) => Promise<Blob>) | null {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') return null;
  if (files.length !== 1) return null;
  const mp = (files[0].width * files[0].height) / 1_000_000;
  if (mp > 2.0) return null;
  const hook = (window as any).__ACKLET_BG_CLIENT_SEGMENT__;
  return typeof hook === 'function' ? hook : null;
}

export function isClientExecutionLabel(source: BgExecutionSource): string {
  return source === 'browser' ? 'Processed in your browser' : 'Processed on secure server';
}

export function mmToPx(mm: number, dpi: 300 | 600): number {
  return Math.max(100, Math.round((mm / 25.4) * dpi));
}

export function resolvePassportDimensionsPx(settings: BgRenderSettings): { width: number; height: number } {
  const mmW = settings.passportSize === '50x70' ? 50 : settings.passportSize === 'custom' ? Math.max(10, settings.passportWmm) : 35;
  const mmH = settings.passportSize === '50x70' ? 70 : settings.passportSize === 'custom' ? Math.max(10, settings.passportHmm) : 45;
  return {
    width: mmToPx(mmW, settings.passportDpi),
    height: mmToPx(mmH, settings.passportDpi),
  };
}

export function resolveAspectDimensions(
  srcW: number,
  srcH: number,
  ratio: BgAspectRatio
): { width: number; height: number } {
  if (ratio === 'original') return { width: srcW, height: srcH };
  const target = ratio === '1:1' ? 1 : ratio === '4:5' ? 4 / 5 : 16 / 9;
  const cur = srcW / Math.max(1, srcH);
  if (cur >= target) {
    return { width: srcW, height: Math.max(1, Math.round(srcW / target)) };
  }
  return { width: Math.max(1, Math.round(srcH * target)), height: srcH };
}

export async function findSubjectBBox(fgBitmap: ImageBitmap): Promise<SubjectBBox> {
  const maxSample = 256;
  const scale = Math.min(1, maxSample / Math.max(fgBitmap.width, fgBitmap.height));
  const sw = Math.max(1, Math.round(fgBitmap.width * scale));
  const sh = Math.max(1, Math.round(fgBitmap.height * scale));
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const ctx = c.getContext('2d');
  if (!ctx) return { x: 0, y: 0, w: fgBitmap.width, h: fgBitmap.height };
  ctx.drawImage(fgBitmap, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;
  let minX = sw, minY = sh, maxX = -1, maxY = -1;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      if (data[(y * sw + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) {
    return { x: 0, y: 0, w: fgBitmap.width, h: fgBitmap.height };
  }
  const inv = 1 / scale;
  return {
    x: Math.round(minX * inv),
    y: Math.round(minY * inv),
    w: Math.max(1, Math.round((maxX - minX + 1) * inv)),
    h: Math.max(1, Math.round((maxY - minY + 1) * inv)),
  };
}

export async function renderConfiguredOutput(params: {
  fgBlob: Blob;
  origBlob?: Blob | null;
  settings: BgRenderSettings;
  bgImgBitmap: ImageBitmap | null;
  brandProfile: BgBrandProfile | null;
  faceDetected: boolean;
  faceCenterX: number;
  faceCenterY: number;
}): Promise<RenderOutputResult> {
  const { fgBlob, origBlob, settings, bgImgBitmap, brandProfile, faceDetected, faceCenterX, faceCenterY } = params;
  const fgBitmap = await createImageBitmap(fgBlob);
  const origBitmap = origBlob ? await createImageBitmap(origBlob).catch(() => null) : null;
  try {
    const isProduct = settings.preset === 'product';
    const isPassport = settings.preset === 'passport';
    const isBrand = settings.preset === 'brand' && !!brandProfile;
    const bbox = await findSubjectBBox(fgBitmap);

    let outW = fgBitmap.width;
    let outH = fgBitmap.height;
    if (isProduct) {
      if (settings.aspectRatio === 'original' || settings.aspectRatio === '1:1') {
        outW = settings.productSize;
        outH = settings.productSize;
      } else {
        const dims = resolveAspectDimensions(settings.productSize, settings.productSize, settings.aspectRatio);
        outW = dims.width;
        outH = dims.height;
      }
    } else if (isPassport) {
      const dims = resolvePassportDimensionsPx(settings);
      if (settings.aspectRatio === 'original') {
        outW = dims.width;
        outH = dims.height;
      } else {
        const adj = resolveAspectDimensions(dims.width, dims.height, settings.aspectRatio);
        outW = adj.width;
        outH = adj.height;
      }
    } else if (settings.aspectRatio !== 'original') {
      const dims = resolveAspectDimensions(fgBitmap.width, fgBitmap.height, settings.aspectRatio);
      outW = dims.width;
      outH = dims.height;
    }

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    const effectiveBgType = isProduct
      ? 'color'
      : isPassport
        ? 'color'
        : isBrand
          ? brandProfile!.bgType
          : settings.bgType;

    const effectiveBgVal = isProduct
      ? '#FFFFFF'
      : isPassport
        ? (settings.bgValue === '#DBEAFE' ? '#DBEAFE' : '#FFFFFF')
        : isBrand
          ? brandProfile!.bgValue
          : settings.bgValue;

    // 1. Background
    if (effectiveBgType === 'color') {
      ctx.fillStyle = effectiveBgVal || '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    } else if (effectiveBgType === 'gradient') {
      drawGradient(ctx, outW, outH, effectiveBgVal);
    } else if (effectiveBgType === 'image' && bgImgBitmap) {
      const scale = Math.max(outW / bgImgBitmap.width, outH / bgImgBitmap.height);
      const dw = bgImgBitmap.width * scale;
      const dh = bgImgBitmap.height * scale;
      ctx.drawImage(bgImgBitmap, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
    }

    // 2. Subject placement & optional soft product shadow
    let drawX = 0;
    let drawY = 0;
    let drawW = fgBitmap.width;
    let drawH = fgBitmap.height;
    let cropSrc = false;
    let hasShadow = false;

    if (isProduct) {
      // Fill 85% of canvas limiting side, centered cleanly
      const fitScale = Math.min((outW * 0.85) / Math.max(1, bbox.w), (outH * 0.85) / Math.max(1, bbox.h));
      drawW = bbox.w * fitScale;
      drawH = bbox.h * fitScale;
      drawX = (outW - drawW) / 2;
      drawY = (outH - drawH) / 2;
      cropSrc = true;

      if (settings.productShadow && settings.productShadowAmount > 0) {
        hasShadow = true;
        const amt = Math.max(0, Math.min(100, settings.productShadowAmount)) / 100;
        const shRx = Math.max(24, drawW * 0.36);
        const shRy = Math.max(10, drawH * 0.055);
        const shCx = outW / 2;
        const shCy = Math.min(outH - shRy * 1.4, drawY + drawH - shRy * 0.15);
        ctx.save();
        ctx.filter = `blur(${Math.round(Math.max(8, outW * 0.014 * (0.6 + amt)))}px)`;
        ctx.fillStyle = `rgba(15, 23, 42, ${(0.08 + amt * 0.24).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(shCx, shCy, shRx, shRy, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.drawImage(fgBitmap, bbox.x, bbox.y, bbox.w, bbox.h, drawX, drawY, drawW, drawH);
    } else if (isPassport) {
      // Accurate Passport/ID framing: ~8% breathing margin above head, face horizontally centered,
      // and bottom anchored when subject touches source bottom so no empty strip appears below shoulders.
      const headTopMargin = outH * 0.08;
      const touchesBottom = bbox.y + bbox.h >= fgBitmap.height * 0.94;
      let fillScale = touchesBottom
        ? (outH - headTopMargin) / Math.max(1, bbox.h)
        : Math.min((outW * 0.92) / Math.max(1, bbox.w), (outH * 0.90) / Math.max(1, bbox.h));
      if (!touchesBottom && bbox.w * fillScale > outW * 0.96) {
        fillScale = (outW * 0.96) / Math.max(1, bbox.w);
      }
      drawW = fgBitmap.width * fillScale;
      drawH = fgBitmap.height * fillScale;
      const anchorX = faceDetected && faceCenterX > 0 ? faceCenterX : bbox.x + bbox.w * 0.5;
      drawX = outW * 0.5 - anchorX * fillScale;
      drawY = touchesBottom
        ? outH - (bbox.y + bbox.h) * fillScale
        : headTopMargin - bbox.y * fillScale;
      if (drawY + bbox.y * fillScale < outH * 0.03) {
        drawY = outH * 0.06 - bbox.y * fillScale;
      }
      ctx.drawImage(fgBitmap, drawX, drawY, drawW, drawH);
    } else if (settings.aspectRatio !== 'original') {
      const fitScale = Math.min((outW * 0.92) / Math.max(1, bbox.w), (outH * 0.92) / Math.max(1, bbox.h));
      drawW = bbox.w * fitScale;
      drawH = bbox.h * fitScale;
      drawX = (outW - drawW) / 2;
      drawY = (outH - drawH) / 2;
      cropSrc = true;
      ctx.drawImage(fgBitmap, bbox.x, bbox.y, bbox.w, bbox.h, drawX, drawY, drawW, drawH);
    } else {
      ctx.drawImage(fgBitmap, 0, 0, outW, outH);
    }

    // Build pixel-aligned BEFORE comparison canvas whenever output is reframed/resized
    let alignedOriginalBlob: Blob | null = null;
    const isReframed =
      isProduct ||
      isPassport ||
      settings.aspectRatio !== 'original' ||
      outW !== fgBitmap.width ||
      outH !== fgBitmap.height;
    if (origBitmap && isReframed) {
      const cmpCanvas = document.createElement('canvas');
      cmpCanvas.width = outW;
      cmpCanvas.height = outH;
      const cCtx = cmpCanvas.getContext('2d');
      if (cCtx) {
        cCtx.fillStyle = effectiveBgType === 'color' ? (effectiveBgVal || '#FFFFFF') : '#0F172A';
        cCtx.fillRect(0, 0, outW, outH);
        if (cropSrc) {
          cCtx.drawImage(
            origBitmap,
            bbox.x,
            bbox.y,
            bbox.w,
            bbox.h,
            drawX,
            drawY,
            drawW,
            drawH
          );
        } else {
          cCtx.drawImage(origBitmap, drawX, drawY, drawW, drawH);
        }
        alignedOriginalBlob = await canvasToBlob(cmpCanvas, 'image/jpeg', 0.9);
      }
    }

    // 3. Brand logo overlay
    if (isBrand && brandProfile!.logoDataUrl) {
      await drawBrandLogo(ctx, outW, outH, brandProfile!.logoDataUrl, settings.brandLogoPlacement || brandProfile!.logoPlacement);
    }

    // 4. Encode output (Passport -> JPG with optional target KB compression; others -> PNG)
    if (isPassport) {
      const jpgBlob = await encodeJpegWithTargetKb(canvas, settings.passportTargetKb);
      return { blob: jpgBlob, alignedOriginalBlob, format: 'jpg', hasShadow: false, width: outW, height: outH };
    }

    const pngBlob = await canvasToBlob(canvas, 'image/png', 1.0);
    return { blob: pngBlob, alignedOriginalBlob, format: 'png', hasShadow, width: outW, height: outH };
  } finally {
    fgBitmap.close();
    origBitmap?.close();
  }
}

async function encodeJpegWithTargetKb(canvas: HTMLCanvasElement, targetKb: number | null): Promise<Blob> {
  if (!targetKb || targetKb <= 5) {
    return canvasToBlob(canvas, 'image/jpeg', 0.95);
  }
  const maxBytes = targetKb * 1024;
  let high = 0.95;
  let low = 0.25;
  let best = await canvasToBlob(canvas, 'image/jpeg', high);
  if (best.size <= maxBytes) return best;

  for (let i = 0; i < 6; i++) {
    const mid = (low + high) / 2;
    const candidate = await canvasToBlob(canvas, 'image/jpeg', mid);
    if (candidate.size <= maxBytes) {
      best = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }
  if (best.size > maxBytes) {
    return canvasToBlob(canvas, 'image/jpeg', low);
  }
  return best;
}

function drawGradient(ctx: CanvasRenderingContext2D, w: number, h: number, val: string): void {
  const tokens = val.split(',').map((t) => t.trim());
  const angleToken = tokens.find((t) => t.endsWith('deg'));
  const angleDeg = angleToken ? parseInt(angleToken.replace('deg', ''), 10) || 135 : 135;
  const colors = tokens.filter((t) => t.startsWith('#'));
  if (colors.length < 2) colors.push('#2563EB', '#7C3AED');

  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(rad) * w * 0.5;
  const dy = -Math.cos(rad) * h * 0.5;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  colors.forEach((c, idx) => grad.addColorStop(idx / Math.max(1, colors.length - 1), c));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

async function drawBrandLogo(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number,
  dataUrl: string,
  placement: BgLogoPlacement
): Promise<void> {
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('logo load failed'));
      img.src = dataUrl;
    });
    const maxW = Math.round(outW * 0.16);
    const maxH = Math.round(outH * 0.12);
    const scale = Math.min(maxW / Math.max(1, img.naturalWidth || 100), maxH / Math.max(1, img.naturalHeight || 100));
    const lw = Math.max(24, Math.round((img.naturalWidth || 100) * scale));
    const lh = Math.max(24, Math.round((img.naturalHeight || 100) * scale));
    const pad = Math.round(Math.min(outW, outH) * 0.04);

    let x = outW - lw - pad;
    let y = outH - lh - pad;
    if (placement === 'bottom-left') {
      x = pad;
      y = outH - lh - pad;
    } else if (placement === 'top-right') {
      x = outW - lw - pad;
      y = pad;
    } else if (placement === 'top-left') {
      x = pad;
      y = pad;
    }
    ctx.drawImage(img, x, y, lw, lh);
  } catch {
    // Skip unreadable logo safely
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode canvas'))),
      mime,
      quality
    );
  });
}
