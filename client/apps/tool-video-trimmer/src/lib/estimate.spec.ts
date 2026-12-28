import { describe, expect, it } from 'vitest';
import {
  chooseAutoGifQuality,
  computeScaledHeight,
  estimateGifOutput,
  fitGifSettingsToTarget,
  getResizeTargetHeight,
} from './estimate';

describe('Video Trimmer estimate utilities', () => {
  it('rounds scaled height to nearest even integer matching ffmpeg scale=-2', () => {
    expect(computeScaledHeight(360, 320, 180)).toBe(202);
    expect(computeScaledHeight(480, 1920, 1080)).toBe(270);
    expect(computeScaledHeight(320)).toBe(180);
    expect(computeScaledHeight(360, 1920, 1080, '1:1')).toBe(360);
    expect(computeScaledHeight(360, 1920, 1080, '4:5')).toBe(450);
  });

  it('returns zero frames and zero bytes when duration is zero', () => {
    const est = estimateGifOutput({ durationSeconds: 0, fps: 12, width: 480 });
    expect(est.frames).toBe(0);
    expect(est.estimatedBytes).toBe(0);
    expect(est.withinTarget).toBeNull();
  });

  it('scales frame count and estimated bytes with FPS and width', () => {
    const low = estimateGifOutput({
      durationSeconds: 3,
      fps: 8,
      width: 320,
      sourceWidth: 1280,
      sourceHeight: 720,
    });
    const high = estimateGifOutput({
      durationSeconds: 3,
      fps: 20,
      width: 640,
      sourceWidth: 1280,
      sourceHeight: 720,
    });
    expect(high.frames).toBeGreaterThan(low.frames);
    expect(high.estimatedBytes).toBeGreaterThan(low.estimatedBytes);
  });

  it('doubles frames for boomerang and scales frames inversely with speed', () => {
    const normal = estimateGifOutput({
      durationSeconds: 4,
      fps: 10,
      width: 360,
      sourceWidth: 1280,
      sourceHeight: 720,
    });
    const boomerang = estimateGifOutput({
      durationSeconds: 4,
      fps: 10,
      width: 360,
      sourceWidth: 1280,
      sourceHeight: 720,
      direction: 'boomerang',
    });
    const fast = estimateGifOutput({
      durationSeconds: 4,
      fps: 10,
      width: 360,
      sourceWidth: 1280,
      sourceHeight: 720,
      speed: 2,
    });

    expect(boomerang.frames).toBe(normal.frames * 2);
    expect(fast.frames).toBe(normal.frames / 2);
  });

  it('evaluates target size compliance accurately and fits settings down', () => {
    const ok = estimateGifOutput({
      durationSeconds: 2,
      fps: 10,
      width: 360,
      sourceWidth: 1280,
      sourceHeight: 720,
      targetMB: 2,
    });
    expect(ok.withinTarget).toBe(true);

    const over = estimateGifOutput({
      durationSeconds: 20,
      fps: 30,
      width: 720,
      sourceWidth: 1280,
      sourceHeight: 720,
      targetMB: 0.5,
    });
    expect(over.withinTarget).toBe(false);

    const fitted = fitGifSettingsToTarget(10, 24, 600, 1.5, 1280, 720);
    expect(fitted.width).toBeLessThan(600);
  });

  it('recalculates frame drop, drag crop aspect height, resize height, and MP4 estimate', () => {
    expect(getResizeTargetHeight('1080p')).toBe(1080);
    expect(getResizeTargetHeight('720p')).toBe(720);
    expect(getResizeTargetHeight('480p')).toBe(480);
    expect(getResizeTargetHeight('original')).toBeNull();

    const base = estimateGifOutput({
      durationSeconds: 3,
      fps: 12,
      width: 480,
      sourceWidth: 1280,
      sourceHeight: 720,
      frameDrop: 1,
    });
    const drop2 = estimateGifOutput({
      durationSeconds: 3,
      fps: 12,
      width: 480,
      sourceWidth: 1280,
      sourceHeight: 720,
      frameDrop: 2,
    });
    const drop3 = estimateGifOutput({
      durationSeconds: 3,
      fps: 12,
      width: 480,
      sourceWidth: 1280,
      sourceHeight: 720,
      frameDrop: 3,
    });

    expect(drop2.frames).toBe(Math.round(base.frames / 2));
    expect(drop3.frames).toBe(Math.round(base.frames / 3));
    expect(drop2.estimatedBytes).toBeLessThan(base.estimatedBytes);
    expect(base.estimatedMp4Bytes).toBeGreaterThan(0);
    expect(base.estimatedMp4Bytes).toBeLessThan(base.estimatedBytes);

    const tallCropHeight = computeScaledHeight(360, 1280, 720, 'original', {
      x: 0.25,
      y: 0,
      w: 0.5,
      h: 1,
    });
    expect(tallCropHeight).toBe(406);
  });

  it('selects automatic GIF quality based on duration and resolution', () => {
    const shortClip = chooseAutoGifQuality({
      durationSeconds: 2,
      sourceWidth: 1280,
      sourceHeight: 720,
      sourceFps: 30,
    });
    expect(shortClip.width).toBe(720);
    expect(shortClip.quality).toBe('sharp');
    expect(shortClip.fps).toBeGreaterThanOrEqual(10);
    expect(shortClip.fps).toBeLessThanOrEqual(15);

    const longClip = chooseAutoGifQuality({
      durationSeconds: 12,
      sourceWidth: 1920,
      sourceHeight: 1080,
      sourceFps: 30,
    });
    expect(longClip.width).toBe(480);
    expect(longClip.quality).not.toBe('sharp');
    expect(longClip.fps).toBeGreaterThanOrEqual(10);
    expect(longClip.fps).toBeLessThanOrEqual(15);
    expect(longClip.frameDrop).toBeGreaterThanOrEqual(2);
  });
});
