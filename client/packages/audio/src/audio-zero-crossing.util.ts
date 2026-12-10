// packages/audio/src/audio-zero-crossing.util.ts

/**
 * Finds the sample index nearest to `targetSec` where the mono mix waveform crosses zero,
 * within +/- `windowMs` (default 20ms). Helps avoid audible clicks at trim boundaries.
 */
export function findNearestZeroCrossing(
  samples: Float32Array,
  sampleRate: number,
  targetSec: number,
  windowMs = 20
): number {
  if (!samples || samples.length < 2 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return targetSec;
  }

  const centerIdx = Math.max(
    1,
    Math.min(samples.length - 1, Math.round(targetSec * sampleRate))
  );
  const maxOffset = Math.max(1, Math.round((windowMs / 1000) * sampleRate));

  for (let offset = 0; offset <= maxOffset; offset++) {
    const right = centerIdx + offset;
    if (right > 0 && right < samples.length) {
      const prev = samples[right - 1];
      const curr = samples[right];
      if ((prev <= 0 && curr >= 0) || (prev >= 0 && curr <= 0)) {
        return Math.round((right / sampleRate) * 1000) / 1000;
      }
    }

    if (offset > 0) {
      const left = centerIdx - offset;
      if (left > 0 && left < samples.length) {
        const prev = samples[left - 1];
        const curr = samples[left];
        if ((prev <= 0 && curr >= 0) || (prev >= 0 && curr <= 0)) {
          return Math.round((left / sampleRate) * 1000) / 1000;
        }
      }
    }
  }

  return targetSec;
}

/**
 * Decodes an audio File into a Web Audio AudioBuffer for client-side zero-crossing inspection.
 */
export async function decodeAudioBuffer(file: File): Promise<AudioBuffer | null> {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  const ctx = new AudioCtx();
  try {
    const buffer = await file.arrayBuffer();
    return await ctx.decodeAudioData(buffer);
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => {});
  }
}
