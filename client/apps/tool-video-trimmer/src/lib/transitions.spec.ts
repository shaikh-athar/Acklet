import { describe, expect, it } from 'vitest';
import {
  TRANSITION_OPTIONS,
  buildBoundaryKey,
  buildXfadeFilterClause,
  clampTransitionDuration,
  computeTransitionPreviewStyle,
  pruneBoundaryTransitionsForClip,
  resolveBoundaryTransitionDuration,
  resolveEdgeTransitionDuration,
} from './transitions';

describe('transitions helpers', () => {
  it('defines all 10 transition types with expected shipped mappings', () => {
    expect(TRANSITION_OPTIONS.map((o) => o.id)).toEqual([
      'none',
      'fade',
      'dissolve',
      'slideleft',
      'slideright',
      'slideup',
      'slidedown',
      'wipe',
      'zoomin',
      'zoomout',
    ]);
    expect(TRANSITION_OPTIONS.find((o) => o.id === 'wipe')?.xfadeFilter).toBe('wipeleft');
    expect(TRANSITION_OPTIONS.find((o) => o.id === 'zoomout')?.xfadeFilter).toBe('custom');
  });

  it('clamps duration strictly to 0.2s–1.5s and shortens to fit short clips', () => {
    expect(clampTransitionDuration(0.05)).toBe(0.2);
    expect(clampTransitionDuration(3.2)).toBe(1.5);
    expect(clampTransitionDuration(0.75)).toBe(0.75);

    const shortened = resolveBoundaryTransitionDuration(1.2, 0.8, 3.0);
    expect(shortened.shortened).toBe(true);
    expect(shortened.effectiveSec).toBeLessThan(0.8);

    const normal = resolveBoundaryTransitionDuration(0.5, 4.0, 2.0);
    expect(normal).toEqual({ effectiveSec: 0.5, shortened: false });

    const edgeShort = resolveEdgeTransitionDuration(1.0, 0.6);
    expect(edgeShort.shortened).toBe(true);
    expect(edgeShort.effectiveSec).toBeCloseTo(0.56, 2);
  });

  it('prunes only boundary transitions touching a removed clip', () => {
    const k12 = buildBoundaryKey('c1', 'c2');
    const k23 = buildBoundaryKey('c2', 'c3');
    const k34 = buildBoundaryKey('c3', 'c4');
    const pruned = pruneBoundaryTransitionsForClip(
      {
        [k12]: { type: 'fade', durationSec: 0.5 },
        [k23]: { type: 'wipe', durationSec: 0.6 },
        [k34]: { type: 'zoomin', durationSec: 0.4 },
      },
      'c2'
    );
    expect(Object.keys(pruned)).toEqual([k34]);
  });

  it('builds valid xfade clauses and matching preview styles', () => {
    expect(buildXfadeFilterClause('[v0]', '[v1]', '[vo]', { type: 'none', durationSec: 0.5 }, 0.5, 2)).toBeNull();
    expect(buildXfadeFilterClause('[v0]', '[v1]', '[vo]', { type: 'fade', durationSec: 0.5 }, 0.5, 2)).toBe(
      '[v0][v1]xfade=transition=fade:duration=0.500:offset=2.000[vo]'
    );
    expect(buildXfadeFilterClause('[v0]', '[v1]', '[vo]', { type: 'zoomout', durationSec: 0.5 }, 0.5, 1.5)).toContain(
      'xfade=transition=custom:duration=0.500:offset=1.500:expr='
    );

    expect(computeTransitionPreviewStyle('fade', 0, 'in').opacity).toBe(0);
    expect(computeTransitionPreviewStyle('fade', 1, 'in').opacity).toBe(1);
    expect(computeTransitionPreviewStyle('slideleft', 0.5, 'in').transform).toBe('translateX(50.00%)');
    expect(computeTransitionPreviewStyle('wipe', 0.5, 'in').clipPath).toBe('inset(0 0 0 50.00%)');
    expect(computeTransitionPreviewStyle('zoomout', 1, 'out').transform).toBe('scale(0.500)');
  });
});
