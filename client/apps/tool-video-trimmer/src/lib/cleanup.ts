import { formatTime } from './format';
import type { ChapterMarker } from './presets';

export interface IdleTrimSuggestion {
  suggestedStart: number;
  suggestedEnd: number;
  hasIdleTrim: boolean;
  savedSeconds: number;
}

export interface IdleDetectionOptions {
  /** Mean per-pixel RGB delta threshold (0..255) below which a frame pair is considered idle. */
  motionDeltaThreshold?: number;
  /** Minimum idle run length in seconds before suggesting an auto-trim. */
  minIdleSeconds?: number;
  /** Safety padding (seconds) kept before first motion / after last motion. */
  paddingSeconds?: number;
}

/**
 * Pure detector that computes leading/trailing idle boundaries from sampled frame-to-frame
 * mean pixel luminance/channel deltas.
 */
export function detectIdleBoundariesFromDeltas(
  sampleTimes: readonly number[],
  deltas: readonly number[],
  totalDuration: number,
  options: IdleDetectionOptions = {}
): IdleTrimSuggestion {
  const threshold = options.motionDeltaThreshold ?? 2.5;
  const minIdle = options.minIdleSeconds ?? 0.5;
  const padding = options.paddingSeconds ?? 0.25;

  if (
    totalDuration <= 1 ||
    sampleTimes.length < 3 ||
    deltas.length !== sampleTimes.length - 1
  ) {
    return {
      suggestedStart: 0,
      suggestedEnd: Math.max(0, totalDuration),
      hasIdleTrim: false,
      savedSeconds: 0,
    };
  }

  let firstActiveIdx = -1;
  let lastActiveIdx = -1;

  for (let i = 0; i < deltas.length; i += 1) {
    if (deltas[i] >= threshold) {
      if (firstActiveIdx === -1) firstActiveIdx = i;
      lastActiveIdx = i + 1;
    }
  }

  // Everything static or zero motion detected: leave clip intact rather than trimming to 0.
  if (firstActiveIdx === -1 || lastActiveIdx === -1) {
    return {
      suggestedStart: 0,
      suggestedEnd: totalDuration,
      hasIdleTrim: false,
      savedSeconds: 0,
    };
  }

  const rawStart = Math.max(0, sampleTimes[firstActiveIdx] - padding);
  const rawEnd = Math.min(totalDuration, sampleTimes[lastActiveIdx] + padding);

  const suggestedStart = rawStart >= minIdle ? Number(rawStart.toFixed(2)) : 0;
  const trailingIdle = totalDuration - rawEnd;
  const suggestedEnd =
    trailingIdle >= minIdle ? Number(rawEnd.toFixed(2)) : totalDuration;

  if (suggestedEnd - suggestedStart < 0.5) {
    return {
      suggestedStart: 0,
      suggestedEnd: totalDuration,
      hasIdleTrim: false,
      savedSeconds: 0,
    };
  }

  const savedSeconds = Number(
    (suggestedStart + Math.max(0, totalDuration - suggestedEnd)).toFixed(2)
  );
  return {
    suggestedStart,
    suggestedEnd,
    hasIdleTrim: savedSeconds >= minIdle,
    savedSeconds,
  };
}

/**
 * Computes mean absolute channel delta between two RGBA frames of identical dimensions.
 */
export function computeFrameMeanDelta(
  prevRgba: Uint8ClampedArray,
  nextRgba: Uint8ClampedArray
): number {
  const len = Math.min(prevRgba.length, nextRgba.length);
  if (len === 0) return 0;
  let totalDiff = 0;
  let pixels = 0;
  for (let i = 0; i < len; i += 4) {
    totalDiff +=
      (Math.abs(prevRgba[i] - nextRgba[i]) +
        Math.abs(prevRgba[i + 1] - nextRgba[i + 1]) +
        Math.abs(prevRgba[i + 2] - nextRgba[i + 2])) /
      3;
    pixels += 1;
  }
  return pixels > 0 ? totalDiff / pixels : 0;
}

/**
 * Formats in-memory chapter markers as a chronological plain-text YouTube/podcast tracklist.
 */
export function formatChaptersTxt(markers: readonly ChapterMarker[]): string {
  const sorted = [...markers].sort((a, b) => a.time - b.time);
  return sorted
    .map((m, idx) => {
      const title = m.label.trim() || `Chapter ${idx + 1}`;
      return `${formatTime(m.time)} ${title}`;
    })
    .join('\n');
}
