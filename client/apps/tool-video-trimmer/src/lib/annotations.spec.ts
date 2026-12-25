import { describe, expect, it } from 'vitest';
import {
  fitVideoRectInStage,
  isAnnotationVisibleAtTime,
  resolveRelativeTimeWindow,
  toFfmpegHexColor,
} from './annotations';

describe('Video annotation helpers', () => {
  it('fits wide 2880x1556 video cleanly inside 1280 and 1440 stages with letterboxing', () => {
    const fitted = fitVideoRectInStage(760, 500, 2880, 1556);
    expect(fitted.width).toBe(760);
    expect(fitted.height).toBe(411);
    expect(fitted.offsetX).toBe(0);
    expect(fitted.offsetY).toBe(45);

    const tallFit = fitVideoRectInStage(760, 320, 2880, 1556);
    expect(tallFit.height).toBe(320);
    expect(tallFit.width).toBeLessThanOrEqual(760);
  });

  it('evaluates annotation visibility strictly by scope and playhead time', () => {
    expect(
      isAnnotationVisibleAtTime({ scope: 'whole-clip', startTime: 0, endTime: 10 }, 7.5)
    ).toBe(true);

    expect(
      isAnnotationVisibleAtTime({ scope: 'single-frame', startTime: 2.0, endTime: 2.0 }, 2.05)
    ).toBe(true);
    expect(
      isAnnotationVisibleAtTime({ scope: 'single-frame', startTime: 2.0, endTime: 2.0 }, 2.5)
    ).toBe(false);

    expect(
      isAnnotationVisibleAtTime({ scope: 'time-range', startTime: 1.0, endTime: 3.0 }, 1.5)
    ).toBe(true);
    expect(
      isAnnotationVisibleAtTime({ scope: 'time-range', startTime: 1.0, endTime: 3.0 }, 3.5)
    ).toBe(false);
  });

  it('maps annotation windows relative to trim bounds and rejects out-of-range items', () => {
    expect(
      resolveRelativeTimeWindow({ scope: 'time-range', startTime: 2.0, endTime: 5.0 }, 1.0, 6.0)
    ).toEqual({ relStart: 1.0, relEnd: 4.0, wholeTrim: false });

    expect(
      resolveRelativeTimeWindow({ scope: 'single-frame', startTime: 0.2, endTime: 0.2 }, 1.0, 6.0)
    ).toBeNull();

    expect(toFfmpegHexColor('#2563eb')).toBe('0x2563EB');
    expect(toFfmpegHexColor('invalid')).toBe('0xEF4444');
  });
});
