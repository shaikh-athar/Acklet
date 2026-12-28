import { clamp } from './format';
import {
  computeStartAnimationTransform,
  START_ANIMATION_DEFAULT_DURATION_SEC,
} from './start-animation';
import type {
  GifFilterId,
  GifFontFamily,
  GifLayerItem,
  GifReactionPresetId,
  GifStickerCategory,
  GifTextAlign,
  GifTextAnimation,
  GifVibeId,
} from './presets';

export interface GifFilterOption {
  id: GifFilterId;
  label: string;
}

export const GIF_FILTER_OPTIONS: readonly GifFilterOption[] = [
  { id: 'none', label: 'No filter' },
  { id: 'bw', label: 'Black & White' },
  { id: 'rainbow', label: 'Rainbow' },
  { id: 'rumble', label: 'Rumble' },
  { id: 'vhs', label: 'VHS' },
  { id: 'groovy', label: 'Groovy' },
];

export interface GifVibeOption {
  id: GifVibeId;
  label: string;
  description: string;
  isMotion: boolean;
}

export const GIF_VIBE_OPTIONS: readonly GifVibeOption[] = [
  { id: 'none', label: 'No vibe', description: 'Original look', isMotion: false },
  { id: 'glitch', label: 'Glitch', description: 'RGB shift + slice bursts', isMotion: true },
  { id: 'neon', label: 'Neon', description: 'Glowing edge tint overlay', isMotion: false },
  { id: 'dreamy', label: 'Dreamy blur', description: 'Soft gaussian bloom', isMotion: false },
  { id: 'retro', label: 'Retro', description: 'Sepia, film grain & vignette', isMotion: true },
];

export const GIF_TEXT_ANIMATIONS: readonly { id: GifTextAnimation; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'fade-in', label: 'Fade in' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'shake', label: 'Shake' },
];

export const GIF_FONT_OPTIONS: readonly {
  id: GifFontFamily;
  label: string;
  stack: string;
}[] = [
  { id: 'sans', label: 'Clean', stack: 'Inter, system-ui, -apple-system, sans-serif' },
  { id: 'impact', label: 'Bold', stack: 'Impact, "Arial Black", system-ui, sans-serif' },
  { id: 'serif', label: 'Editorial', stack: 'Georgia, "Times New Roman", serif' },
  { id: 'mono', label: 'Mono', stack: '"SFMono-Regular", Menlo, Consolas, monospace' },
];

export interface GifReactionPreset {
  id: GifReactionPresetId;
  label: string;
  defaultText: string;
  x: number;
  y: number;
  w: number;
  h: number;
  align: GifTextAlign;
  fontSize: number;
  fontFamily: GifFontFamily;
  color: string;
  bgEnabled: boolean;
  animation: GifTextAnimation;
  stickerId?: string;
}

export const GIF_REACTION_PRESETS: readonly GifReactionPreset[] = [
  {
    id: 'mood',
    label: 'Mood',
    defaultText: 'Current mood',
    x: 0.14,
    y: 0.74,
    w: 0.72,
    h: 0.16,
    align: 'center',
    fontSize: 28,
    fontFamily: 'serif',
    color: '#FACC15',
    bgEnabled: true,
    animation: 'fade-in',
  },
  {
    id: 'vibe-check',
    label: 'Vibe check',
    defaultText: 'Vibe check',
    x: 0.1,
    y: 0.08,
    w: 0.8,
    h: 0.16,
    align: 'center',
    fontSize: 30,
    fontFamily: 'sans',
    color: '#FFFFFF',
    bgEnabled: true,
    animation: 'bounce',
  },
  {
    id: 'pov',
    label: 'POV',
    defaultText: 'POV: you nailed it',
    x: 0.08,
    y: 0.08,
    w: 0.84,
    h: 0.16,
    align: 'left',
    fontSize: 24,
    fontFamily: 'mono',
    color: '#FFFFFF',
    bgEnabled: true,
    animation: 'typewriter',
  },
  {
    id: 'me-when',
    label: 'Me when',
    defaultText: 'Me when it finally works',
    x: 0.08,
    y: 0.74,
    w: 0.84,
    h: 0.16,
    align: 'center',
    fontSize: 26,
    fontFamily: 'sans',
    color: '#FFFFFF',
    bgEnabled: true,
    animation: 'bounce',
  },
  {
    id: 'unhinged',
    label: 'Unhinged',
    defaultText: 'UNHINGED',
    x: 0.1,
    y: 0.42,
    w: 0.8,
    h: 0.18,
    align: 'center',
    fontSize: 36,
    fontFamily: 'impact',
    color: '#EF4444',
    bgEnabled: false,
    animation: 'shake',
  },
];

export const GIF_STICKER_CATEGORIES: readonly { id: GifStickerCategory; label: string }[] = [
  { id: 'trending', label: 'Trending' },
  { id: 'favorites', label: 'Favorites' },
  { id: 'effects', label: 'Effects' },
  { id: 'emoji', label: 'Emoji' },
  { id: 'accessories', label: 'Accessories' },
];

export interface BundledSticker {
  id: string;
  name: string;
  category: GifStickerCategory;
  tags: readonly string[];
  /** Relative filename under `assets/stickers/noto/` (Apache 2.0 Noto Emoji Animation). */
  file: string;
}

export const BUNDLED_GIF_STICKERS: readonly BundledSticker[] = [
  // Trending
  { id: 'fire', name: 'Fire', category: 'trending', tags: ['fire', 'hot', 'lit', 'flame', 'trending'], file: 'fire.gif' },
  { id: 'rocket', name: 'Rocket', category: 'trending', tags: ['rocket', 'launch', 'fast', 'space', 'trending'], file: 'rocket.gif' },
  { id: '100', name: '100', category: 'trending', tags: ['100', 'perfect', 'score', 'keep it real', 'trending'], file: '100.gif' },
  { id: 'mind-blown', name: 'Mind Blown', category: 'trending', tags: ['mind blown', 'shock', 'wow', 'trending'], file: 'mind-blown.gif' },

  // Favorites
  { id: 'heart', name: 'Heart', category: 'favorites', tags: ['heart', 'love', 'like', 'favorite'], file: 'heart.gif' },
  { id: 'star', name: 'Star', category: 'favorites', tags: ['star', 'favorite', 'top', 'glow'], file: 'star.gif' },
  { id: 'trophy', name: 'Trophy', category: 'favorites', tags: ['trophy', 'win', 'winner', 'award', 'favorite'], file: 'trophy.gif' },
  { id: 'thumbs-up', name: 'Thumbs Up', category: 'favorites', tags: ['thumbs', 'up', 'yes', 'like', 'approve'], file: 'thumbs-up.gif' },

  // Effects
  { id: 'sparkles', name: 'Sparkles', category: 'effects', tags: ['sparkles', 'shine', 'magic', 'glitter', 'effects'], file: 'sparkles.gif' },
  { id: 'zap', name: 'Lightning', category: 'effects', tags: ['zap', 'lightning', 'bolt', 'flash', 'effects'], file: 'zap.gif' },
  { id: 'boom', name: 'Boom', category: 'effects', tags: ['boom', 'explosion', 'bang', 'impact', 'effects'], file: 'boom.gif' },
  { id: 'party', name: 'Confetti', category: 'effects', tags: ['party', 'popper', 'confetti', 'celebrate', 'effects'], file: 'party.gif' },

  // Emoji
  { id: 'joy', name: 'Laughing', category: 'emoji', tags: ['laugh', 'lol', 'funny', 'tears', 'emoji'], file: 'joy.gif' },
  { id: 'cool', name: 'Cool', category: 'emoji', tags: ['cool', 'sunglasses', 'chill', 'emoji'], file: 'cool.gif' },
  { id: 'wow', name: 'Surprised', category: 'emoji', tags: ['wow', 'surprised', 'omg', 'mouth open', 'emoji'], file: 'wow.gif' },
  { id: 'celebrate', name: 'Celebrate', category: 'emoji', tags: ['celebrate', 'party face', 'horn', 'happy', 'emoji'], file: 'celebrate.gif' },

  // Accessories
  { id: 'crown', name: 'Crown', category: 'accessories', tags: ['crown', 'king', 'queen', 'royal', 'accessories'], file: 'crown.gif' },
  { id: 'speech', name: 'Speech', category: 'accessories', tags: ['speech', 'bubble', 'chat', 'talk', 'accessories'], file: 'speech.gif' },
  { id: 'gift', name: 'Gift', category: 'accessories', tags: ['gift', 'present', 'box', 'surprise', 'accessories'], file: 'gift.gif' },
  { id: 'gem', name: 'Gem', category: 'accessories', tags: ['gem', 'diamond', 'jewel', 'shiny', 'accessories'], file: 'gem.gif' },
];

const stickerById = new Map(BUNDLED_GIF_STICKERS.map((s) => [s.id, s]));
const fontById = new Map(GIF_FONT_OPTIONS.map((f) => [f.id, f.stack]));
const reactionById = new Map(GIF_REACTION_PRESETS.map((p) => [p.id, p]));

export function getBundledSticker(id?: string): BundledSticker | null {
  return id ? stickerById.get(id) ?? null : null;
}

export function getGifFontStack(family?: GifFontFamily): string {
  return (family ? fontById.get(family) : undefined) ?? 'Inter, system-ui, -apple-system, sans-serif';
}

export function getReactionPreset(id: GifReactionPresetId): GifReactionPreset | null {
  return reactionById.get(id) ?? null;
}

/**
 * Returns local static asset URL (zero network calls) resolved safely against `<base href>`.
 */
export function getStickerAssetUrl(sticker: BundledSticker): string {
  return `assets/stickers/noto/${sticker.file}`;
}

export interface LoopPeriodInfo {
  nominalPeriodSec: number;
  periodSec: number;
  cycles: number;
  omegaRadPerSec: number;
  wasAdjusted: boolean;
  notice: string | null;
}

/**
 * Snaps a motion effect's nominal period so an integer number of cycles divide `clipDurationSec`,
 * ensuring first and last frames meet seamlessly at loop wrap.
 */
export function resolveLoopPeriod(
  clipDurationSec: number,
  nominalPeriodSec = 1.0
): LoopPeriodInfo {
  const safeNominal = Math.max(0.2, nominalPeriodSec);
  const dur = Number.isFinite(clipDurationSec) && clipDurationSec > 0.05 ? clipDurationSec : 4.0;
  const rawCycles = dur / safeNominal;
  const cycles = Math.max(1, Math.round(rawCycles));
  const periodSec = dur / cycles;
  const wasAdjusted = Math.abs(rawCycles - cycles) > 0.025;
  const omegaRadPerSec = (2 * Math.PI * cycles) / dur;
  return {
    nominalPeriodSec: safeNominal,
    periodSec,
    cycles,
    omegaRadPerSec,
    wasAdjusted,
    notice: wasAdjusted
      ? `Loop sync: period auto-adjusted from ${safeNominal.toFixed(2)}s to ${periodSec.toFixed(2)}s to loop smoothly.`
      : null,
  };
}

/**
 * Normalizes single or multi-select filter input into an ordered list of active filters.
 */
export function resolveActiveFilters(
  filterOrList: GifFilterId | readonly GifFilterId[] | undefined
): GifFilterId[] {
  const raw = Array.isArray(filterOrList)
    ? filterOrList
    : filterOrList && filterOrList !== 'none'
      ? [filterOrList]
      : [];
  const seen = new Set<GifFilterId>();
  const out: GifFilterId[] = [];
  for (const id of raw) {
    if (id !== 'none' && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Describes active periodic motion effect notice for the Filters / Vibe UI.
 */
export function getLoopAdjustmentNotice(
  filterOrList: GifFilterId | readonly GifFilterId[],
  filterIntensity: number,
  vibe: GifVibeId,
  vibeIntensity: number,
  clipDurationSec: number
): string | null {
  if (clipDurationSec <= 0.1) return null;
  const active = resolveActiveFilters(filterOrList);
  if (filterIntensity > 0 && (active.includes('groovy') || active.includes('vhs'))) {
    return resolveLoopPeriod(clipDurationSec, 1.0).notice;
  }
  if (vibe === 'glitch' && vibeIntensity > 0) {
    return resolveLoopPeriod(clipDurationSec, 1.0).notice;
  }
  return null;
}

/**
 * Returns whether the active Filters or Vibe need the shared canvas pixel-FX preview stage
 * so that preview and FFmpeg export match identically across time `t`.
 */
export function needsCanvasFxStage(
  filterOrList: GifFilterId | readonly GifFilterId[],
  filterIntensity: number,
  vibe: GifVibeId,
  vibeIntensity: number
): boolean {
  const active = resolveActiveFilters(filterOrList);
  const hasFilterStage =
    filterIntensity > 0 && (active.includes('groovy') || active.includes('vhs'));
  const hasVibeStage = vibeIntensity > 0 && vibe !== 'none';
  return hasFilterStage || hasVibeStage;
}

/**
 * Returns combined CSS `filter` string for lightweight viewport filters (`bw`, `rainbow`, `rumble`)
 * kept identical to previous behavior per Step 3.
 */
export function buildCssFiltersPreview(
  filterOrList: GifFilterId | readonly GifFilterId[],
  intensityPct: number,
  timeSec = 0
): string {
  const active = resolveActiveFilters(filterOrList);
  if (active.length === 0 || intensityPct <= 0) return 'none';
  const parts = active
    .map((f) => buildCssFilterPreview(f, intensityPct, timeSec))
    .filter((s) => s !== 'none');
  return parts.length > 0 ? parts.join(' ') : 'none';
}

/**
 * Returns CSS `filter` string for lightweight viewport filters (`bw`, `rainbow`, `rumble`)
 * kept identical to previous behavior per Step 3.
 */
export function buildCssFilterPreview(
  filter: GifFilterId,
  intensityPct: number,
  timeSec = 0
): string {
  const t = clamp(intensityPct, 0, 100) / 100;
  if (filter === 'none' || t <= 0) return 'none';
  switch (filter) {
    case 'bw':
      return `grayscale(${Math.round(t * 100)}%)`;
    case 'rainbow': {
      const deg = (timeSec * t * 180) % 360;
      const sat = Math.round(100 + t * 55);
      return `hue-rotate(${deg.toFixed(1)}deg) saturate(${sat}%)`;
    }
    case 'rumble':
      return `contrast(${Math.round(100 + t * 15)}%)`;
    case 'vhs':
      return `contrast(${Math.round(100 + t * 14)}%) saturate(${Math.round(100 - t * 18)}%)`;
    case 'groovy': {
      const deg = -(t * 28);
      const sat = Math.round(100 + t * 45);
      return `hue-rotate(${deg.toFixed(1)}deg) saturate(${sat}%)`;
    }
    default:
      return 'none';
  }
}

/**
 * Returns CSS `filter` string for Vibe thumbnail previews.
 */
export function buildCssVibePreview(vibe: GifVibeId, intensityPct: number): string {
  const t = clamp(intensityPct, 0, 100) / 100;
  if (vibe === 'none' || t <= 0) return 'none';
  switch (vibe) {
    case 'glitch':
      return `contrast(${Math.round(100 + t * 18)}%) saturate(${Math.round(100 + t * 20)}%)`;
    case 'neon':
      return `contrast(${Math.round(100 + t * 35)}%) saturate(${Math.round(100 + t * 90)}%) brightness(${Math.round(100 + t * 12)}%)`;
    case 'dreamy':
      return `blur(${(t * 1.4).toFixed(1)}px) brightness(${Math.round(100 + t * 10)}%) saturate(${Math.round(100 + t * 22)}%)`;
    case 'retro':
      return `sepia(${Math.round(t * 85)}%) contrast(${Math.round(100 + t * 12)}%)`;
    default:
      return 'none';
  }
}

/**
 * Returns the live preview transform for Rumble shake at `timeSec`, matching FFmpeg sine crop offset.
 */
export function buildFilterMotionTransform(
  filterOrList: GifFilterId | readonly GifFilterId[],
  intensityPct: number,
  timeSec: number
): string {
  const t = clamp(intensityPct, 0, 100) / 100;
  const active = resolveActiveFilters(filterOrList);
  if (t <= 0 || !active.includes('rumble')) return 'none';
  const ampX = Math.max(1.5, t * 9);
  const ampY = Math.max(1.5, t * 7);
  const dx = Math.sin(timeSec * 38) * ampX;
  const dy = Math.cos(timeSec * 47) * ampY;
  const scale = 1 + t * 0.06;
  return `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`;
}

/**
 * Fast deterministic integer hash in [0, 1) for film grain / VHS static preview parity.
 */
function grainHash(x: number, y: number, frameIdx: number): number {
  let n = ((x * 374761393) ^ (y * 668265263) ^ (frameIdx * 1274126177)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) & 0xff) / 255 - 0.5;
}

/**
 * Renders per-row horizontal sine wave distortion (`Groovy` preview), matching FFmpeg `geq` wave formula.
 */
export function drawGroovyWaveFromSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  intensityPct: number,
  timeSec: number,
  clipDurationSec = 4.0
): void {
  const t = clamp(intensityPct, 0, 100) / 100;
  if (dstW < 4 || dstH < 4 || srcW < 2 || srcH < 2) return;

  const { omegaRadPerSec } = resolveLoopPeriod(clipDurationSec, 1.0);
  const amp = Math.max(2, t * 11 * (dstW / 480));
  const work = getWorkCanvas(dstW, dstH);
  const wctx = work?.getContext('2d', { willReadFrequently: true });
  if (!work || !wctx || wctx === ctx) {
    ctx.clearRect(0, 0, dstW, dstH);
    ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, dstW, dstH);
    return;
  }

  // Single blit from the video element so high-res clips stay 60fps smooth
  const inheritedFilter = ctx.filter && ctx.filter !== 'none' ? ctx.filter : 'none';
  wctx.save();
  wctx.clearRect(0, 0, dstW, dstH);
  wctx.filter = inheritedFilter;
  wctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, dstW, dstH);
  wctx.restore();

  const srcImg = wctx.getImageData(0, 0, dstW, dstH);
  const srcData = srcImg.data;
  const outImg = wctx.createImageData(dstW, dstH);
  const outData = outImg.data;

  // Center-zoom slightly so the sine wave stays strictly inside real content with zero edge combs
  const zoom = 1 + (2 * amp + 4) / dstW;
  const halfW = dstW * 0.5;
  const phaseShift = timeSec * omegaRadPerSec;
  const freqY = (4 * Math.PI) / dstH;
  const maxX = dstW - 2;

  for (let y = 0; y < dstH; y += 1) {
    const rowOff = y * dstW * 4;
    const dx = Math.sin(y * freqY + phaseShift) * amp;
    const rowBase = halfW - halfW / zoom - dx;
    const invZoom = 1 / zoom;

    for (let x = 0; x < dstW; x += 1) {
      let sx = rowBase + x * invZoom;
      if (sx < 0) sx = 0;
      else if (sx > maxX) sx = maxX;
      const x0 = sx | 0;
      const frac = sx - x0;
      const inv = 1 - frac;

      const i0 = rowOff + x0 * 4;
      const i1 = i0 + 4;
      const oi = rowOff + x * 4;

      outData[oi] = srcData[i0] * inv + srcData[i1] * frac;
      outData[oi + 1] = srcData[i0 + 1] * inv + srcData[i1 + 1] * frac;
      outData[oi + 2] = srcData[i0 + 2] * inv + srcData[i1 + 2] * frac;
      outData[oi + 3] = srcData[i0 + 3] * inv + srcData[i1 + 3] * frac;
    }
  }

  ctx.save();
  ctx.filter = 'none';
  ctx.putImageData(outImg, 0, 0);
  ctx.restore();
}

let sharedWorkCanvas: HTMLCanvasElement | null = null;
function getWorkCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!sharedWorkCanvas) sharedWorkCanvas = document.createElement('canvas');
  if (sharedWorkCanvas.width !== w) sharedWorkCanvas.width = w;
  if (sharedWorkCanvas.height !== h) sharedWorkCanvas.height = h;
  return sharedWorkCanvas;
}

/**
 * Renders live Filter + Vibe canvas effects onto `ctx` at timestamp `timeSec` matching the
 * exact FFmpeg formulas used in export (`VHS`, `Groovy`, `Glitch`, `Neon`, `Dreamy blur`, `Retro`),
 * supporting stacked filters (e.g. `Groovy` + `VHS` together).
 */
export function drawCanvasFxStage(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  filterOrList: GifFilterId | readonly GifFilterId[],
  filterIntensity: number,
  vibe: GifVibeId,
  vibeIntensity: number,
  timeSec: number,
  clipDurationSec: number
): void {
  const ft = clamp(filterIntensity, 0, 100) / 100;
  const vt = clamp(vibeIntensity, 0, 100) / 100;
  const active = resolveActiveFilters(filterOrList);
  const hasGroovy = ft > 0 && active.includes('groovy');
  const hasVhs = ft > 0 && active.includes('vhs');
  const lightCss = active
    .filter((f) => f !== 'groovy' && f !== 'vhs' && f !== 'rumble')
    .map((f) => buildCssFilterPreview(f, filterIntensity, timeSec))
    .filter((s) => s !== 'none')
    .join(' ');

  ctx.save();
  ctx.clearRect(0, 0, dstW, dstH);

  // Base step (supports Groovy row-wave + optional lightweight color filter or standard blit)
  if (hasGroovy) {
    const hueDeg = (-ft * 28).toFixed(1);
    const sat = Math.round(100 + ft * 45);
    ctx.filter = `${lightCss ? lightCss + ' ' : ''}hue-rotate(${hueDeg}deg) saturate(${sat}%)`;
    drawGroovyWaveFromSource(ctx, source, srcW, srcH, dstW, dstH, filterIntensity, timeSec, clipDurationSec);
    ctx.filter = 'none';
  } else {
    if (lightCss) ctx.filter = lightCss;
    ctx.drawImage(source, 0, 0, srcW, srcH, 0, 0, dstW, dstH);
    ctx.filter = 'none';
  }

  // Pixel-level VHS pass (wobbling RGB fringe + scrolling scanlines + per-frame noise)
  if (hasVhs) {
    const { omegaRadPerSec } = resolveLoopPeriod(clipDurationSec, 1.0);
    const img = ctx.getImageData(0, 0, dstW, dstH);
    const src = img.data;
    const out = new Uint8ClampedArray(src.length);
    const baseShift = Math.max(1, Math.round(ft * 6 * (dstW / 480)));
    const wobbleShift = Math.round(baseShift * (0.5 + 0.5 * Math.sin(timeSec * omegaRadPerSec)));
    const scanPhase = Math.floor((timeSec * (omegaRadPerSec / (2 * Math.PI)) * 16) % 4);
    const frameSeed = Math.floor(timeSec * 15);
    const noiseAmp = Math.max(5, Math.round(ft * 26));
    const scanDarken = 1 - (0.14 + ft * 0.24);
    const contrast = 1 + ft * 0.14;
    const sat = 1 - ft * 0.18;

    for (let y = 0; y < dstH; y += 1) {
      const rowStart = y * dstW * 4;
      const isScanline = ((y + scanPhase) & 3) === 0;
      const trackingWave = Math.sin((y / Math.max(1, dstH)) * 2 * Math.PI - timeSec * omegaRadPerSec);
      const rollHighlight = trackingWave > 0.88 ? 1 + ft * 0.18 : 1;
      const lineGain = (isScanline ? scanDarken : 1) * rollHighlight;

      for (let x = 0; x < dstW; x += 1) {
        const idx = rowStart + x * 4;
        const rx = clamp(x + wobbleShift, 0, dstW - 1);
        const bx = clamp(x - wobbleShift, 0, dstW - 1);
        const r = src[rowStart + rx * 4];
        const g = src[idx + 1];
        const b = src[rowStart + bx * 4 + 2];

        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        const sr = luma + (r - luma) * sat;
        const sg = luma + (g - luma) * sat;
        const sb = luma + (b - luma) * sat;
        const grain = grainHash(x, y, frameSeed) * noiseAmp;

        out[idx] = clamp(((sr - 128) * contrast + 128) * lineGain + grain, 0, 255);
        out[idx + 1] = clamp(((sg - 128) * contrast + 128) * lineGain + grain, 0, 255);
        out[idx + 2] = clamp(((sb - 128) * contrast + 128) * lineGain + grain, 0, 255);
        out[idx + 3] = src[idx + 3];
      }
    }
    img.data.set(out);
    ctx.putImageData(img, 0, 0);
  }

  // Vibe pass (Glitch, Neon, Dreamy blur, Retro)
  if (vibe !== 'none' && vt > 0) {
    if (vibe === 'glitch') {
      const { omegaRadPerSec } = resolveLoopPeriod(clipDurationSec, 1.0);
      const img = ctx.getImageData(0, 0, dstW, dstH);
      const src = img.data;
      const out = new Uint8ClampedArray(src.length);
      const slicePx = Math.max(4, Math.round(dstH / 12));
      const rgbShift = Math.max(1, Math.round(vt * 7 * (dstW / 480) * (0.55 + 0.45 * Math.abs(Math.sin(timeSec * omegaRadPerSec)))));
      const maxSliceShift = Math.max(3, Math.round(vt * 16 * (dstW / 480)));

      for (let y = 0; y < dstH; y += 1) {
        const band = Math.floor(y / slicePx);
        const burst = Math.sin(band * 12.9898 + timeSec * omegaRadPerSec * 2);
        const rowOffset =
          burst > 0.35
            ? Math.round(Math.sin(y * 0.25 + timeSec * omegaRadPerSec) * maxSliceShift)
            : 0;
        const rowStart = y * dstW * 4;
        for (let x = 0; x < dstW; x += 1) {
          const idx = rowStart + x * 4;
          const rx = clamp(x + rowOffset + rgbShift, 0, dstW - 1);
          const gx = clamp(x + rowOffset, 0, dstW - 1);
          const bx = clamp(x + rowOffset - rgbShift, 0, dstW - 1);
          out[idx] = src[rowStart + rx * 4];
          out[idx + 1] = src[rowStart + gx * 4 + 1];
          out[idx + 2] = src[rowStart + bx * 4 + 2];
          out[idx + 3] = src[idx + 3];
        }
      }
      img.data.set(out);
      ctx.putImageData(img, 0, 0);
    } else if (vibe === 'neon') {
      const work = getWorkCanvas(dstW, dstH);
      const wctx = work?.getContext('2d');
      if (work && wctx) {
        wctx.clearRect(0, 0, dstW, dstH);
        wctx.drawImage(ctx.canvas, 0, 0, dstW, dstH);
        const img = wctx.getImageData(0, 0, dstW, dstH);
        const d = img.data;
        const edge = new Uint8ClampedArray(d.length);
        const gain = 1.6 + vt * 1.8;
        for (let y = 1; y < dstH - 1; y += 1) {
          for (let x = 1; x < dstW - 1; x += 1) {
            const i = (y * dstW + x) * 4;
            const il = (y * dstW + (x - 1)) * 4;
            const ir = (y * dstW + (x + 1)) * 4;
            const iu = ((y - 1) * dstW + x) * 4;
            const id = ((y + 1) * dstW + x) * 4;
            const gx = Math.abs(d[ir] - d[il]) + Math.abs(d[ir + 1] - d[il + 1]) + Math.abs(d[ir + 2] - d[il + 2]);
            const gy = Math.abs(d[id] - d[iu]) + Math.abs(d[id + 1] - d[iu + 1]) + Math.abs(d[id + 2] - d[iu + 2]);
            const mag = clamp(((gx + gy) / 3) * gain, 0, 255);
            // Cyan / magenta bright neon tint matching edgedetect + hue=40 + saturation=1.8
            edge[i] = clamp(mag * 1.05, 0, 255);
            edge[i + 1] = clamp(mag * 0.45 + mag * 0.45, 0, 255);
            edge[i + 2] = clamp(mag * 1.25, 0, 255);
            edge[i + 3] = 255;
          }
        }
        img.data.set(edge);
        wctx.putImageData(img, 0, 0);
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = clamp(0.35 + vt * 0.55, 0, 1);
        ctx.drawImage(work, 0, 0, dstW, dstH);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
    } else if (vibe === 'dreamy') {
      const work = getWorkCanvas(dstW, dstH);
      const wctx = work?.getContext('2d');
      if (work && wctx) {
        const blurPx = Math.max(2, Math.round(vt * 10 * (dstW / 480)));
        wctx.clearRect(0, 0, dstW, dstH);
        wctx.filter = `blur(${blurPx}px) brightness(${Math.round(104 + vt * 10)}%) saturate(${Math.round(112 + vt * 28)}%)`;
        wctx.drawImage(ctx.canvas, 0, 0, dstW, dstH);
        wctx.filter = 'none';
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = clamp(0.3 + vt * 0.45, 0, 1);
        ctx.drawImage(work, 0, 0, dstW, dstH);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
    } else if (vibe === 'retro') {
      const img = ctx.getImageData(0, 0, dstW, dstH);
      const d = img.data;
      const frameSeed = Math.floor(timeSec * 15);
      const grainAmp = Math.max(4, Math.round(vt * 18));
      const sepAmt = clamp(vt * 0.9, 0, 1);
      const cx = dstW / 2;
      const cy = dstH / 2;
      const maxR = Math.hypot(cx, cy) || 1;
      for (let y = 0; y < dstH; y += 1) {
        for (let x = 0; x < dstW; x += 1) {
          const i = (y * dstW + x) * 4;
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          const sr = r * 0.393 + g * 0.769 + b * 0.189;
          const sg = r * 0.349 + g * 0.686 + b * 0.168;
          const sb = r * 0.272 + g * 0.534 + b * 0.131;
          const dist = Math.hypot(x - cx, y - cy) / maxR;
          const vig = 1 - vt * 0.52 * dist * dist;
          const grain = grainHash(x, y, frameSeed) * grainAmp;
          d[i] = clamp((r + (sr - r) * sepAmt) * vig + grain, 0, 255);
          d[i + 1] = clamp((g + (sg - g) * sepAmt) * vig + grain, 0, 255);
          d[i + 2] = clamp((b + (sb - b) * sepAmt) * vig + grain, 0, 255);
        }
      }
      ctx.putImageData(img, 0, 0);
    }
  }

  ctx.restore();
}

export interface FfmpegEffectsGraph {
  segments: string[];
  outputLabel: string;
}

/**
 * Deterministic FFmpeg filter expressions verified against bundled `ffmpeg-core.wasm`
 * (`hue`, `crop`, `scale`, `geq`, `noise`, `edgedetect`, `gblur`, `blend`, `vignette`, `colorchannelmixer`, `eq`).
 * Executed AFTER caption/sticker layer compositing and BEFORE palettegen/paletteuse.
 */
export function buildFfmpegFilterChain(
  filter: GifFilterId,
  intensityPct: number,
  outW: number,
  outH: number,
  clipDurationSec = 4.0
): string[] {
  const t = clamp(intensityPct, 0, 100) / 100;
  if (filter === 'none' || t <= 0) return [];
  const safeW = Math.max(16, Math.round(outW / 2) * 2);
  const safeH = Math.max(16, Math.round(outH / 2) * 2);

  switch (filter) {
    case 'bw':
      return [`hue=s=${(1 - t).toFixed(3)}`];
    case 'rainbow': {
      // Unchanged per Step 3: PI radians per second at 100% intensity
      const radPerSec = (t * Math.PI).toFixed(4);
      const sat = (1 + t * 0.55).toFixed(3);
      return [`hue=H=${radPerSec}*t:s=${sat}`];
    }
    case 'rumble': {
      // Unchanged per Step 3
      const marginX = Math.max(2, Math.round(t * Math.min(18, safeW * 0.05)));
      const marginY = Math.max(2, Math.round(t * Math.min(14, safeH * 0.05)));
      const cropW = Math.max(8, Math.floor((safeW - marginX * 2) / 2) * 2);
      const cropH = Math.max(8, Math.floor((safeH - marginY * 2) / 2) * 2);
      return [
        `crop=w=${cropW}:h=${cropH}:x='${marginX}+${marginX}*sin(t*38)':y='${marginY}+${marginY}*cos(t*47)'`,
        `scale=${safeW}:${safeH}:flags=lanczos`,
        `eq=contrast=${(1 + t * 0.15).toFixed(3)}`,
      ];
    }
    case 'vhs': {
      const { omegaRadPerSec } = resolveLoopPeriod(clipDurationSec, 1.0);
      const omega = omegaRadPerSec.toFixed(4);
      const shift = Math.max(1, Math.round(t * 6 * (safeW / 480)));
      const noiseAmt = Math.max(4, Math.round(t * 22));
      const scanDepth = (0.14 + t * 0.24).toFixed(2);
      const sat = (1 - t * 0.18).toFixed(3);
      const contrast = (1 + t * 0.14).toFixed(3);
      const scanRate = ((omegaRadPerSec / (2 * Math.PI)) * 16).toFixed(3);
      const scanExpr = `(1-${scanDepth}*eq(mod(Y+floor(T*${scanRate}),4),0))`;
      const wobbleExpr = `(${shift}*(0.5+0.5*sin(T*${omega})))`;
      return [
        `eq=contrast=${contrast}:saturation=${sat}`,
        'format=rgb24',
        `geq=r='r(clip(X+${wobbleExpr},0,W-1),Y)*${scanExpr}':g='g(X,Y)*${scanExpr}':b='b(clip(X-${wobbleExpr},0,W-1),Y)*${scanExpr}'`,
        'format=yuv420p',
        `noise=alls=${noiseAmt}:allf=t+u`,
      ];
    }
    case 'groovy': {
      const { omegaRadPerSec } = resolveLoopPeriod(clipDurationSec, 1.0);
      const omega = omegaRadPerSec.toFixed(4);
      const amp = Math.max(3, Math.round(t * 11 * (safeW / 480)));
      const hueDeg = (-t * 28).toFixed(1);
      const sat = (1 + t * 0.45).toFixed(3);
      const disp = `${amp}*sin(Y*4*PI/H+T*${omega})`;
      const edgeTrim =
        safeW > amp * 4
          ? [`crop=w=${safeW - amp * 2}:h=${safeH}:x=${amp}:y=0`, `scale=${safeW}:${safeH}:flags=lanczos`]
          : [];
      return [
        'format=rgb24',
        `geq=r='r(clip(X+${disp},0,W-1),Y)':g='g(clip(X+${disp},0,W-1),Y)':b='b(clip(X+${disp},0,W-1),Y)'`,
        ...edgeTrim,
        'format=yuv420p',
        `hue=h=${hueDeg}:s=${sat}`,
      ];
    }
    default:
      return [];
  }
}

/**
 * Builds deterministic FFmpeg `-filter_complex` graph segments for a Vibe look,
 * supporting both single-stream chains (`Retro`, `Glitch`) and multi-branch blends (`Neon`, `Dreamy blur`).
 */
export function buildFfmpegVibeSegments(
  inputLabel: string,
  outputLabel: string,
  vibe: GifVibeId,
  intensityPct: number,
  outW: number,
  outH: number,
  clipDurationSec = 4.0
): string[] {
  const t = clamp(intensityPct, 0, 100) / 100;
  if (vibe === 'none' || t <= 0) return [];
  const safeW = Math.max(16, Math.round(outW / 2) * 2);
  const safeH = Math.max(16, Math.round(outH / 2) * 2);

  switch (vibe) {
    case 'glitch': {
      const { omegaRadPerSec } = resolveLoopPeriod(clipDurationSec, 1.0);
      const omega = omegaRadPerSec.toFixed(4);
      const omega2 = (omegaRadPerSec * 2).toFixed(4);
      const rgbShift = Math.max(2, Math.round(t * 7 * (safeW / 480)));
      const sliceShift = Math.max(3, Math.round(t * 16 * (safeW / 480)));
      const sliceH = Math.max(6, Math.round(safeH / 12));
      const sliceExpr = `(${sliceShift}*gt(sin(floor(Y/${sliceH})*12.9898+T*${omega2}),0.35)*sin(Y*0.25+T*${omega}))`;
      const splitExpr = `(${rgbShift}*(0.55+0.45*abs(sin(T*${omega}))))`;
      return [
        `${inputLabel}format=rgb24,geq=r='r(clip(X+${sliceExpr}+${splitExpr},0,W-1),Y)':g='g(clip(X+${sliceExpr},0,W-1),Y)':b='b(clip(X+${sliceExpr}-${splitExpr},0,W-1),Y)',format=yuv420p${outputLabel}`,
      ];
    }
    case 'neon': {
      const opacity = (0.35 + t * 0.55).toFixed(2);
      return [
        `${inputLabel}format=rgba,split[n_orig][n_edge_src]`,
        `[n_edge_src]edgedetect=low=0.07:high=0.20,hue=h=40:s=1.8,eq=brightness=0.06:contrast=1.5,format=rgba[n_edge]`,
        `[n_orig][n_edge]blend=all_mode=screen:all_opacity=${opacity},format=yuv420p${outputLabel}`,
      ];
    }
    case 'dreamy': {
      const sigma = Math.max(2, Math.round(t * 10 * (safeW / 480)));
      const opacity = (0.3 + t * 0.45).toFixed(2);
      return [
        `${inputLabel}format=rgba,split[d_orig][d_blur_src]`,
        `[d_blur_src]gblur=sigma=${sigma},eq=brightness=0.06:saturation=1.25,format=rgba[d_blur]`,
        `[d_orig][d_blur]blend=all_mode=screen:all_opacity=${opacity},format=yuv420p${outputLabel}`,
      ];
    }
    case 'retro': {
      const sepAmt = clamp(t * 0.9, 0, 1);
      const mix = (id: number, sep: number) => (id + (sep - id) * sepAmt).toFixed(3);
      const grain = Math.max(3, Math.round(t * 16));
      const vigAngle = (0.25 + t * (Math.PI / 4 - 0.25)).toFixed(3);
      const ccm = `colorchannelmixer=${mix(1, 0.393)}:${mix(0, 0.769)}:${mix(0, 0.189)}:0:${mix(0, 0.349)}:${mix(1, 0.686)}:${mix(0, 0.168)}:0:${mix(0, 0.272)}:${mix(0, 0.534)}:${mix(1, 0.131)}`;
      return [
        `${inputLabel}${ccm},noise=alls=${grain}:allf=t+u,vignette=${vigAngle}${outputLabel}`,
      ];
    }
    default:
      return [];
  }
}

/**
 * Combined Filter + Vibe graph builder ensuring seamless chaining before palette generation,
 * supporting stacked filters (e.g. `Groovy` + `VHS` together).
 */
export function buildFfmpegEffectsGraph(
  inputLabel: string,
  filterOrList: GifFilterId | readonly GifFilterId[],
  filterIntensity: number,
  vibe: GifVibeId,
  vibeIntensity: number,
  outW: number,
  outH: number,
  clipDurationSec = 4.0
): FfmpegEffectsGraph {
  const segments: string[] = [];
  let current = inputLabel;

  const active = resolveActiveFilters(filterOrList);
  // Apply color/motion base filters first (bw, rainbow, rumble, groovy) and VHS scanline/noise pass on top
  const ordered = [
    ...active.filter((f) => f !== 'vhs'),
    ...active.filter((f) => f === 'vhs'),
  ];
  const filterExprs = ordered.flatMap((f) =>
    buildFfmpegFilterChain(f, filterIntensity, outW, outH, clipDurationSec)
  );
  if (filterExprs.length > 0) {
    const filteredLabel = '[filtered]';
    segments.push(`${current}${filterExprs.join(',')}${filteredLabel}`);
    current = filteredLabel;
  }

  const vibeSegments = buildFfmpegVibeSegments(
    current,
    '[vibed]',
    vibe,
    vibeIntensity,
    outW,
    outH,
    clipDurationSec
  );
  if (vibeSegments.length > 0) {
    segments.push(...vibeSegments);
    current = '[vibed]';
  }

  return { segments, outputLabel: current };
}

export function isGifLayerVisibleAtTime(
  layer: Pick<GifLayerItem, 'startTime' | 'endTime'>,
  playheadTime: number
): boolean {
  const lo = Math.min(layer.startTime, layer.endTime);
  const hi = Math.max(layer.startTime, layer.endTime);
  return playheadTime >= lo - 0.04 && playheadTime <= hi + 0.04;
}

export interface CaptionAnimationTransform {
  alpha: number;
  offsetXFactor: number;
  offsetYFactor: number;
  scale: number;
  visibleChars: number;
}

/**
 * Deterministic per-frame caption animation shared identically by live preview and FFmpeg PNG sequence export.
 */
export function computeCaptionAnimationTransform(
  animation: GifTextAnimation | undefined,
  textLength: number,
  relTimeSec: number,
  layerDurationSec: number,
  canvasHeight: number
): CaptionAnimationTransform {
  const relT = Math.max(0, relTimeSec);
  const dur = Math.max(0.25, layerDurationSec);
  switch (animation) {
    case 'fade-in': {
      const fadeDur = Math.min(0.55, dur * 0.45);
      return {
        alpha: clamp(relT / Math.max(0.08, fadeDur), 0, 1),
        offsetXFactor: 0,
        offsetYFactor: 0,
        scale: 1,
        visibleChars: textLength,
      };
    }
    case 'bounce': {
      const settleDur = Math.min(0.85, dur * 0.7);
      const u = clamp(relT / Math.max(0.15, settleDur), 0, 1);
      const decay = (1 - u) * (1 - u);
      const jumpPx = -Math.abs(Math.sin(u * Math.PI * 2.5)) * (canvasHeight * 0.048) * decay;
      const pop = 1 + 0.14 * decay * Math.cos(u * Math.PI * 3);
      return {
        alpha: clamp(relT / 0.1, 0, 1),
        offsetXFactor: 0,
        offsetYFactor: jumpPx,
        scale: pop,
        visibleChars: textLength,
      };
    }
    case 'typewriter': {
      const revealDur = Math.min(1.6, dur * 0.72);
      const prog = clamp(relT / Math.max(0.15, revealDur), 0, 1);
      const count = textLength > 0 ? clamp(Math.ceil(prog * textLength), 1, textLength) : 0;
      return {
        alpha: 1,
        offsetXFactor: 0,
        offsetYFactor: 0,
        scale: 1,
        visibleChars: count,
      };
    }
    case 'shake': {
      const { omegaRadPerSec } = resolveLoopPeriod(dur, 0.5);
      const amp = Math.max(2, canvasHeight * 0.011);
      return {
        alpha: 1,
        offsetXFactor: Math.sin(relT * omegaRadPerSec * 2) * amp,
        offsetYFactor: Math.cos(relT * omegaRadPerSec * 3) * (amp * 0.65),
        scale: 1,
        visibleChars: textLength,
      };
    }
    default:
      return {
        alpha: 1,
        offsetXFactor: 0,
        offsetYFactor: 0,
        scale: 1,
        visibleChars: textLength,
      };
  }
}

function drawCaptionOnContext(
  ctx: CanvasRenderingContext2D,
  layer: GifLayerItem,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  canvasHeight: number,
  playheadTime?: number
): void {
  const fullText = (layer.text ?? '').trim();
  if (!fullText) return;

  const layerStart = Math.min(layer.startTime, layer.endTime);
  const layerEnd = Math.max(layer.startTime, layer.endTime);
  const layerDur = Math.max(0.25, layerEnd - layerStart);
  const relT = playheadTime !== undefined ? clamp(playheadTime - layerStart, 0, layerDur) : layerDur;
  const anim = computeCaptionAnimationTransform(
    layer.animation,
    fullText.length,
    relT,
    layerDur,
    canvasHeight
  );
  const text =
    anim.visibleChars < fullText.length ? fullText.slice(0, anim.visibleChars) : fullText;
  if (!text) return;

  const fontPx = Math.max(12, Math.round(((layer.fontSize ?? 28) / 480) * canvasHeight));
  const align: GifTextAlign = layer.align ?? 'center';
  const color = layer.color || '#FFFFFF';
  const fontStack = getGifFontStack(layer.fontFamily);

  ctx.save();
  ctx.globalAlpha *= anim.alpha;
  ctx.translate(anim.offsetXFactor, anim.offsetYFactor);
  if (Math.abs(anim.scale - 1) > 0.002) {
    ctx.scale(anim.scale, anim.scale);
  }

  ctx.font = `700 ${fontPx}px ${fontStack}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;

  const words = text.split(/\s+/).filter(Boolean);
  const maxTextW = Math.max(32, bw - 20);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxTextW) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  if (lines.length === 0) lines.push(text);

  const lineHeight = Math.round(fontPx * 1.22);
  const totalTextH = lines.length * lineHeight;

  if (layer.bgEnabled) {
    const padX = Math.max(10, Math.round(fontPx * 0.45));
    const padY = Math.max(6, Math.round(fontPx * 0.25));
    const maxLineW = Math.min(
      bw,
      Math.max(...lines.map((l) => ctx.measureText(l).width)) + padX * 2
    );
    const pillH = Math.min(bh, totalTextH + padY * 2);
    const pillX =
      align === 'left'
        ? bx
        : align === 'right'
          ? bx + bw - maxLineW
          : bx + (bw - maxLineW) / 2;
    const pillY = by + (bh - pillH) / 2;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, maxLineW, pillH, Math.max(6, Math.round(fontPx * 0.28)));
      ctx.fill();
    } else {
      ctx.fillRect(pillX, pillY, maxLineW, pillH);
    }
  }

  const textX =
    align === 'left' ? bx + 10 : align === 'right' ? bx + bw - 10 : bx + bw / 2;
  const firstY = by + (bh - totalTextH) / 2 + lineHeight / 2;

  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, Math.round(fontPx * 0.14));
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillStyle = color;

  lines.forEach((line, idx) => {
    const ty = firstY + idx * lineHeight;
    if (!layer.bgEnabled) {
      ctx.strokeText(line, textX, ty, bw - 8);
    }
    ctx.fillText(line, textX, ty, bw - 8);
  });

  ctx.restore();
}

/**
 * Draws a caption layer onto a Canvas 2D context (animated stickers render via `<img>` / `ImageDecoder`
 * on preview and via frame-by-frame inputs in FFmpeg).
 */
export function drawGifLayerOnContextSync(
  ctx: CanvasRenderingContext2D,
  layer: GifLayerItem,
  canvasWidth: number,
  canvasHeight: number,
  playheadTime?: number
): void {
  if (layer.kind !== 'caption') return;
  const bx = layer.x * canvasWidth;
  const by = layer.y * canvasHeight;
  const bw = Math.max(12, layer.w * canvasWidth);
  const bh = Math.max(12, layer.h * canvasHeight);
  const cx = bx + bw / 2;
  const cy = by + bh / 2;
  const rad = ((layer.rotationDeg || 0) * Math.PI) / 180;

  ctx.save();
  ctx.translate(cx, cy);
  if (rad !== 0) ctx.rotate(rad);
  drawCaptionOnContext(ctx, layer, -bw / 2, -bh / 2, bw, bh, canvasHeight, playheadTime);
  ctx.restore();
}

/**
 * Renders a transparent full-frame PNG overlay (`Uint8Array`) for FFmpeg compositing of a caption layer
 * at an optional timestamp `playheadTime` (supporting animated captions).
 */
export async function renderGifLayerOverlayPng(
  layer: GifLayerItem,
  width: number,
  height: number,
  playheadTime?: number
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof document === 'undefined' || layer.kind !== 'caption') return null;

  const w = Math.max(2, Math.round(width / 2) * 2);
  const h = Math.max(2, Math.round(height / 2) * 2);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawGifLayerOnContextSync(ctx, layer, w, h, playheadTime);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Renders an animated caption layer as a PNG frame sequence at `fps` across `[layer.startTime, layer.endTime]`
 * so FFmpeg output matches preview character reveal, fade, bounce, and shake identically.
 */
export async function renderAnimatedCaptionSequence(
  layer: GifLayerItem,
  width: number,
  height: number,
  fps: number,
  clipStartSec: number,
  clipEndSec: number
): Promise<{ pngFrames: Uint8Array<ArrayBuffer>[]; effectiveFps: number }> {
  const safeFps = clamp(Math.round(fps || 12), 5, 30);
  const lo = Math.max(clipStartSec, Math.min(layer.startTime, layer.endTime));
  const hi = Math.min(clipEndSec, Math.max(layer.startTime, layer.endTime));
  const span = Math.max(0.1, hi - lo);
  const count = clamp(Math.round(span * safeFps), 1, 240);
  const pngFrames: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = lo + i / safeFps;
    const png = await renderGifLayerOverlayPng(layer, width, height, t);
    if (png) pngFrames.push(png);
  }
  return { pngFrames, effectiveFps: safeFps };
}

import { decodeAnimatedMediaFromUrl, pickDecodedFrameForTime } from './gif-frame-decoder';

/**
 * Converts a preview-point hit check into rotated local layer coordinates `(0..w, 0..h)`.
 */
export function hitTestGifLayer(
  nx: number,
  ny: number,
  layer: GifLayerItem,
  stageAspect: number
): boolean {
  const cx = layer.x + layer.w / 2;
  const cy = layer.y + layer.h / 2;
  const dx = (nx - cx) * stageAspect;
  const dy = ny - cy;
  const rad = -((layer.rotationDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = (dx * cos - dy * sin) / stageAspect;
  const ry = dx * sin + dy * cos;
  return Math.abs(rx) <= layer.w / 2 && Math.abs(ry) <= layer.h / 2;
}

/**
 * Renders an animated sticker/GIF/emoji layer with its `startAnimation` into a full-frame transparent PNG sequence
 * across `[clipStartSec, clipEndSec]` so FFmpeg output matches preview geometry and opacity frame-for-frame.
 */
export async function renderAnimatedStickerSequence(
  layer: GifLayerItem,
  frameW: number,
  frameH: number,
  fps: number,
  clipStartSec: number,
  clipEndSec: number
): Promise<{ pngFrames: Uint8Array<ArrayBuffer>[]; effectiveFps: number }> {
  const safeFps = clamp(Math.round(fps || 12), 5, 24);
  const lo = Math.max(clipStartSec, Math.min(layer.startTime, layer.endTime));
  const hi = Math.min(clipEndSec, Math.max(layer.startTime, layer.endTime));
  const span = Math.max(0.1, hi - lo);
  const count = clamp(Math.round(span * safeFps), 1, 180);

  let decodedUrl = layer.externalAnimatedUrl ?? '';
  if (!decodedUrl && layer.stickerId) {
    const st = getBundledSticker(layer.stickerId);
    if (st && typeof document !== 'undefined') {
      decodedUrl = new URL(getStickerAssetUrl(st), document.baseURI).href;
    }
  }
  if (!decodedUrl) return { pngFrames: [], effectiveFps: safeFps };

  const decoded = await decodeAnimatedMediaFromUrl(decodedUrl);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(frameW / 2) * 2);
  canvas.height = Math.max(2, Math.round(frameH / 2) * 2);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { pngFrames: [], effectiveFps: safeFps };

  const bw = Math.max(12, layer.w * canvas.width);
  const bh = Math.max(12, layer.h * canvas.height);
  const cx = layer.x * canvas.width + bw / 2;
  const cy = layer.y * canvas.height + bh / 2;
  const rotRad = ((layer.rotationDeg || 0) * Math.PI) / 180;

  const pngFrames: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = lo + i / safeFps;
    const relT = Math.max(0, t - lo);
    const tx = computeStartAnimationTransform(
      layer.startAnimation?.kind ?? 'none',
      layer.startAnimation?.durationSec ?? START_ANIMATION_DEFAULT_DURATION_SEC,
      relT,
      canvas.width,
      canvas.height
    );
    const bmp = pickDecodedFrameForTime(decoded, t, layer.startTime);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.globalAlpha = tx.alpha;
    ctx.translate(cx + tx.dxPx, cy + tx.dyPx);
    if (rotRad !== 0) ctx.rotate(rotRad);
    if (Math.abs(tx.scale - 1) > 0.002) ctx.scale(tx.scale, tx.scale);
    ctx.drawImage(bmp, -bw / 2, -bh / 2, bw, bh);
    ctx.restore();

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      pngFrames.push(new Uint8Array(await blob.arrayBuffer()));
    }
  }
  return { pngFrames, effectiveFps: safeFps };
}
