import { describe, expect, it } from 'vitest';
import {
  computeFrameMeanDelta,
  detectIdleBoundariesFromDeltas,
  formatChaptersTxt,
} from './cleanup';

describe('Video cleanup utilities', () => {
  it('detects leading and trailing idle segments with padding', () => {
    const sampleTimes = [0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0];
    // Deltas between adjacent samples: static start, motion in middle, static end
    const deltas = [0.2, 0.3, 18.0, 22.0, 14.0, 0.1, 0.2, 0.1];
    const res = detectIdleBoundariesFromDeltas(sampleTimes, deltas, 4.0);

    expect(res.hasIdleTrim).toBe(true);
    expect(res.suggestedStart).toBe(0.75);
    expect(res.suggestedEnd).toBe(2.75);
    expect(res.savedSeconds).toBe(2);
  });

  it('returns no idle trim when whole clip is active or completely static', () => {
    const sampleTimes = [0, 0.5, 1.0, 1.5, 2.0];
    expect(
      detectIdleBoundariesFromDeltas(sampleTimes, [10, 12, 11, 9], 2.0).hasIdleTrim
    ).toBe(false);
    expect(
      detectIdleBoundariesFromDeltas(sampleTimes, [0.1, 0.2, 0.1, 0.1], 2.0).hasIdleTrim
    ).toBe(false);
  });

  it('computes mean RGB delta accurately', () => {
    const a = new Uint8ClampedArray([10, 20, 30, 255, 100, 100, 100, 255]);
    const b = new Uint8ClampedArray([10, 20, 30, 255, 130, 130, 130, 255]);
    expect(computeFrameMeanDelta(a, a)).toBe(0);
    expect(computeFrameMeanDelta(a, b)).toBe(15);
  });

  it('formats chapter markers sorted chronologically as plain text', () => {
    const txt = formatChaptersTxt([
      { id: '2', time: 65.4, label: 'Demo Walkthrough' },
      { id: '1', time: 0, label: 'Intro' },
      { id: '3', time: 12.2, label: '  ' },
    ]);
    expect(txt).toBe('0:00.00 Intro\n0:12.20 Chapter 2\n1:05.40 Demo Walkthrough');
  });
});
