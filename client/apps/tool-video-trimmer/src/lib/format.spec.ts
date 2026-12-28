import { describe, expect, it } from 'vitest';
import {
  clamp,
  formatBytes,
  formatTime,
  getFileExtension,
  toSafeBaseName,
} from './format';

describe('Video Trimmer format utilities', () => {
  it('formats durations safely', () => {
    expect(formatTime(0)).toBe('0:00.00');
    expect(formatTime(2.5)).toBe('0:02.50');
    expect(formatTime(65.12)).toBe('1:05.12');
    expect(formatTime(-5)).toBe('0:00.00');
    expect(formatTime(NaN)).toBe('0:00.00');
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 KB');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(120 * 1024)).toBe('120 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.50 MB');
  });

  it('extracts extensions, sanitizes filenames, and clamps numbers', () => {
    expect(getFileExtension('demo.MOV')).toBe('mov');
    expect(getFileExtension('plain')).toBe('');
    expect(toSafeBaseName('my clip!.mp4')).toBe('my-clip');
    expect(toSafeBaseName('...')).toBe('video');
    expect(clamp(15, 0, 10)).toBe(10);
  });
});
