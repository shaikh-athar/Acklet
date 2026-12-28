import { describe, expect, it } from 'vitest';
import {
  BUNDLED_GIF_STICKERS,
  GIF_FILTER_OPTIONS,
  GIF_REACTION_PRESETS,
  GIF_STICKER_CATEGORIES,
  GIF_TEXT_ANIMATIONS,
  GIF_VIBE_OPTIONS,
  buildCssFilterPreview,
  buildCssVibePreview,
  buildFfmpegEffectsGraph,
  buildFfmpegFilterChain,
  buildFilterMotionTransform,
  computeCaptionAnimationTransform,
  getBundledSticker,
  getLoopAdjustmentNotice,
  getStickerAssetUrl,
  needsCanvasFxStage,
  resolveActiveFilters,
  resolveLoopPeriod,
} from './gif-studio';

describe('GIF Studio filters, vibes, motion loop lock, animations, and stickers', () => {
  it('exposes all 6 filter options and produces loop-locked deterministic FFmpeg chains', () => {
    expect(GIF_FILTER_OPTIONS.map((f) => f.id)).toEqual([
      'none',
      'bw',
      'rainbow',
      'rumble',
      'vhs',
      'groovy',
    ]);

    expect(buildFfmpegFilterChain('none', 100, 480, 270)).toEqual([]);
    expect(buildFfmpegFilterChain('bw', 100, 480, 270)).toEqual(['hue=s=0.000']);

    const rainbow = buildFfmpegFilterChain('rainbow', 100, 480, 270).join(',');
    expect(rainbow).toContain('hue=H=');

    const rumble = buildFfmpegFilterChain('rumble', 100, 480, 270).join(',');
    expect(rumble).toContain('crop=');
    expect(rumble).toContain('sin(t*38)');

    const vhs = buildFfmpegFilterChain('vhs', 100, 480, 270, 4.0).join(',');
    expect(vhs).toContain('geq=');
    expect(vhs).toContain('noise=');
    expect(vhs).toContain('6.2832');

    const groovy = buildFfmpegFilterChain('groovy', 100, 480, 270, 4.0).join(',');
    expect(groovy).toContain('geq=');
    expect(groovy).toContain('sin(Y*4*PI/H+T*6.2832)');

    // Intensity 0% disables every filter effect cleanly
    expect(buildFfmpegFilterChain('groovy', 0, 480, 270)).toEqual([]);
    expect(buildFilterMotionTransform('rumble', 100, 0.5)).toContain('translate(');
    expect(buildCssFilterPreview('bw', 100, 0)).toBe('grayscale(100%)');

    // Combined filters (e.g. Groovy + VHS stacked together) chain both effects
    expect(resolveActiveFilters(['none', 'groovy', 'vhs', 'groovy'])).toEqual(['groovy', 'vhs']);
    expect(needsCanvasFxStage(['groovy', 'vhs'], 80, 'none', 0)).toBe(true);
    const stacked = buildFfmpegEffectsGraph('[in]', ['groovy', 'vhs'], 90, 'none', 0, 480, 270, 4.0);
    expect(stacked.segments.join(';')).toContain('sin(Y*4*PI/H+T*6.2832)');
    expect(stacked.segments.join(';')).toContain('noise=');
    expect(stacked.outputLabel).toBe('[filtered]');
  });

  it('snaps motion period to divide clip duration cleanly and builds Vibe FFmpeg graphs', () => {
    const exact = resolveLoopPeriod(4.0, 1.0);
    expect(exact.cycles).toBe(4);
    expect(exact.wasAdjusted).toBe(false);
    expect(exact.notice).toBeNull();

    const snapped = resolveLoopPeriod(3.3, 1.0);
    expect(snapped.cycles).toBe(3);
    expect(snapped.periodSec).toBeCloseTo(1.1, 3);
    expect(snapped.wasAdjusted).toBe(true);
    expect(getLoopAdjustmentNotice('groovy', 80, 'none', 0, 3.3)).toContain('auto-adjusted');
    expect(getLoopAdjustmentNotice('groovy', 80, 'none', 0, 4.0)).toBeNull();

    expect(GIF_VIBE_OPTIONS.map((v) => v.id)).toEqual(['none', 'glitch', 'neon', 'dreamy', 'retro']);

    const glitch = buildFfmpegEffectsGraph('[in]', 'none', 0, 'glitch', 80, 480, 270, 4.0);
    expect(glitch.segments.join(';')).toContain('geq=');
    expect(glitch.outputLabel).toBe('[vibed]');

    const neon = buildFfmpegEffectsGraph('[in]', 'none', 0, 'neon', 80, 480, 270, 4.0);
    expect(neon.segments.join(';')).toContain('edgedetect=');
    expect(neon.segments.join(';')).toContain('blend=all_mode=screen');

    const dreamy = buildFfmpegEffectsGraph('[in]', 'none', 0, 'dreamy', 80, 480, 270, 4.0);
    expect(dreamy.segments.join(';')).toContain('gblur=sigma=');

    const retro = buildFfmpegEffectsGraph('[in]', 'none', 0, 'retro', 80, 480, 270, 4.0);
    expect(retro.segments.join(';')).toContain('colorchannelmixer=');
    expect(retro.segments.join(';')).toContain('vignette=');
    expect(buildCssVibePreview('retro', 100)).toContain('sepia(');
  });

  it('computes deterministic text animations and exposes reaction presets', () => {
    expect(GIF_TEXT_ANIMATIONS.map((a) => a.id)).toEqual([
      'none',
      'fade-in',
      'bounce',
      'typewriter',
      'shake',
    ]);
    expect(GIF_REACTION_PRESETS.map((p) => p.id)).toEqual([
      'mood',
      'vibe-check',
      'pov',
      'me-when',
      'unhinged',
    ]);

    const fadeStart = computeCaptionAnimationTransform('fade-in', 10, 0, 2.0, 480);
    const fadeMid = computeCaptionAnimationTransform('fade-in', 10, 0.25, 2.0, 480);
    const fadeEnd = computeCaptionAnimationTransform('fade-in', 10, 1.5, 2.0, 480);
    expect(fadeStart.alpha).toBe(0);
    expect(fadeMid.alpha).toBeGreaterThan(0);
    expect(fadeEnd.alpha).toBe(1);

    const twEarly = computeCaptionAnimationTransform('typewriter', 12, 0.1, 2.0, 480);
    const twEnd = computeCaptionAnimationTransform('typewriter', 12, 1.8, 2.0, 480);
    expect(twEarly.visibleChars).toBeLessThan(12);
    expect(twEnd.visibleChars).toBe(12);
  });

  it('bundles static Noto Emoji Animation GIF assets across all 5 categories with zero external URLs', () => {
    expect(GIF_STICKER_CATEGORIES.map((c) => c.id)).toEqual([
      'trending',
      'favorites',
      'effects',
      'emoji',
      'accessories',
    ]);

    expect(BUNDLED_GIF_STICKERS.length).toBe(20);
    for (const cat of GIF_STICKER_CATEGORIES) {
      expect(BUNDLED_GIF_STICKERS.some((s) => s.category === cat.id)).toBe(true);
    }
    for (const s of BUNDLED_GIF_STICKERS) {
      const url = getStickerAssetUrl(s);
      expect(url.startsWith('assets/stickers/noto/')).toBe(true);
      expect(url.endsWith('.gif')).toBe(true);
      expect(getBundledSticker(s.id)?.file).toBe(s.file);
    }
  });
});
