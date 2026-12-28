import { describe, expect, it } from 'vitest';
import {
  START_ANIMATION_DEFAULT_DURATION_SEC,
  START_ANIMATION_OPTIONS,
  clampStartAnimationDuration,
  computeStartAnimationTransform,
} from './start-animation';

describe('start-animation engine', () => {
  it('exposes all 8 required start animation options', () => {
    expect(START_ANIMATION_OPTIONS.map((o) => o.label)).toEqual([
      'None',
      'Fade in',
      'Slide from top',
      'Slide from bottom',
      'Slide from left',
      'Slide from right',
      'Pop up',
      'Pop in',
    ]);
  });

  it('clamps animation durations strictly to [0.3, 1.5] defaulting to 0.6', () => {
    expect(clampStartAnimationDuration(Number.NaN)).toBe(START_ANIMATION_DEFAULT_DURATION_SEC);
    expect(clampStartAnimationDuration(0.1)).toBe(0.3);
    expect(clampStartAnimationDuration(3.0)).toBe(1.5);
    expect(clampStartAnimationDuration(0.75)).toBe(0.75);
  });

  it('returns identity immediately for None and after duration finishes', () => {
    expect(computeStartAnimationTransform('none', 0.6, 0.1, 640, 360)).toEqual({
      alpha: 1,
      dxPx: 0,
      dyPx: 0,
      scale: 1,
    });
    for (const opt of START_ANIMATION_OPTIONS) {
      expect(computeStartAnimationTransform(opt.id, 0.6, 0.6, 640, 360)).toEqual({
        alpha: 1,
        dxPx: 0,
        dyPx: 0,
        scale: 1,
      });
      expect(computeStartAnimationTransform(opt.id, 0.6, 1.8, 640, 360)).toEqual({
        alpha: 1,
        dxPx: 0,
        dyPx: 0,
        scale: 1,
      });
    }
  });

  it('computes distinct intermediate transforms at midpoint for every animation type', () => {
    expect(computeStartAnimationTransform('fade-in', 0.6, 0.15, 640, 360).alpha).toBeLessThan(1);
    expect(computeStartAnimationTransform('slide-top', 0.6, 0.1, 640, 360).dyPx).toBeLessThan(0);
    expect(computeStartAnimationTransform('slide-bottom', 0.6, 0.1, 640, 360).dyPx).toBeGreaterThan(0);
    expect(computeStartAnimationTransform('slide-left', 0.6, 0.1, 640, 360).dxPx).toBeLessThan(0);
    expect(computeStartAnimationTransform('slide-right', 0.6, 0.1, 640, 360).dxPx).toBeGreaterThan(0);

    const popUp = computeStartAnimationTransform('pop-up', 0.6, 0.1, 640, 360);
    expect(popUp.dyPx).toBeGreaterThan(0);
    expect(popUp.scale).toBeLessThan(1);

    const popIn = computeStartAnimationTransform('pop-in', 0.6, 0.1, 640, 360);
    expect(popIn.scale).toBeLessThan(0.95);
    expect(popIn.dxPx).toBe(0);
    expect(popIn.dyPx).toBe(0);
  });
});
