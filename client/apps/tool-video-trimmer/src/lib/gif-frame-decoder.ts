export interface DecodedAnimatedMedia {
  url: string;
  mimeType: string;
  width: number;
  height: number;
  frames: ImageBitmap[];
  delaysMs: number[];
  cumulativeEndMs: number[];
  totalDurationMs: number;
}

const MAX_DECODED_CACHE = 24;
const decodedCache = new Map<string, DecodedAnimatedMedia>();
const inFlightDecodes = new Map<string, Promise<DecodedAnimatedMedia>>();
const unsupportedUrls = new Set<string>();

export class AnimatedFormatDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AnimatedFormatDecodeError';
  }
}

export function clearDecodedAnimatedCache(): void {
  for (const entry of decodedCache.values()) {
    entry.frames.forEach((bmp) => {
      try {
        bmp.close();
      } catch {
        // ignore already closed bitmaps
      }
    });
  }
  decodedCache.clear();
}

export function isDecodedUrlUnsupported(url: string): boolean {
  return unsupportedUrls.has(url);
}

export function getCachedDecodedMedia(url: string): DecodedAnimatedMedia | null {
  return decodedCache.get(url) ?? null;
}

/**
 * Fetches an animated GIF/WebP through the backend URL and decodes every frame in-memory
 * via WebCodecs `ImageDecoder`, verifying browser decoding support before use.
 */
export async function decodeAnimatedMediaFromUrl(url: string): Promise<DecodedAnimatedMedia> {
  const cached = decodedCache.get(url);
  if (cached) return cached;
  if (unsupportedUrls.has(url)) {
    throw new AnimatedFormatDecodeError('This sticker format cannot be decoded in your browser.');
  }

  const pending = inFlightDecodes.get(url);
  if (pending) return pending;

  const task = (async () => {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error('Could not load animated sticker.');
    }
    const contentType = (resp.headers.get('Content-Type') || 'image/gif').split(';')[0].trim().toLowerCase();
    const mime = contentType.startsWith('image/') ? contentType : 'image/gif';
    const bytes = new Uint8Array(await resp.arrayBuffer());

    if (typeof ImageDecoder === 'undefined') {
      unsupportedUrls.add(url);
      throw new AnimatedFormatDecodeError('Browser ImageDecoder is unavailable for this format.');
    }

    const supported = await ImageDecoder.isTypeSupported(mime).catch(() => false);
    if (!supported) {
      unsupportedUrls.add(url);
      throw new AnimatedFormatDecodeError(`Format ${mime} is not supported for decoding in this browser.`);
    }

    const decoder = new ImageDecoder({ data: bytes, type: mime });
    try {
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const rawCount = Math.max(1, track?.frameCount || 1);
      // Cap extremely long animations smoothly while preserving full short loops
      const count = Math.min(rawCount, 120);

      const frames: ImageBitmap[] = [];
      const delaysMs: number[] = [];
      const cumulativeEndMs: number[] = [];
      let totalMs = 0;
      let width = 0;
      let height = 0;

      for (let i = 0; i < count; i += 1) {
        const res = await decoder.decode({ frameIndex: i });
        try {
          const vf = res.image;
          width = width || vf.displayWidth || vf.codedWidth || 200;
          height = height || vf.displayHeight || vf.codedHeight || 200;
          const bmp = await createImageBitmap(vf);
          frames.push(bmp);
          const durUs = vf.duration && vf.duration > 0 ? vf.duration : 100_000;
          const ms = Math.max(20, Math.round(durUs / 1000));
          delaysMs.push(ms);
          totalMs += ms;
          cumulativeEndMs.push(totalMs);
        } finally {
          res.image.close();
        }
      }

      if (frames.length === 0) {
        unsupportedUrls.add(url);
        throw new AnimatedFormatDecodeError('Decoded asset produced zero frames.');
      }

      const entry: DecodedAnimatedMedia = {
        url,
        mimeType: mime,
        width,
        height,
        frames,
        delaysMs,
        cumulativeEndMs,
        totalDurationMs: Math.max(20, totalMs),
      };

      if (decodedCache.size >= MAX_DECODED_CACHE) {
        const oldestKey = decodedCache.keys().next().value;
        if (oldestKey) {
          const old = decodedCache.get(oldestKey);
          old?.frames.forEach((b) => {
            try {
              b.close();
            } catch {}
          });
          decodedCache.delete(oldestKey);
        }
      }
      decodedCache.set(url, entry);
      return entry;
    } catch (err) {
      if (err instanceof AnimatedFormatDecodeError) throw err;
      unsupportedUrls.add(url);
      throw new AnimatedFormatDecodeError('Could not decode animated frames.');
    } finally {
      try {
        decoder.close();
      } catch {}
    }
  })();

  inFlightDecodes.set(url, task);
  try {
    return await task;
  } finally {
    inFlightDecodes.delete(url);
  }
}

/**
 * Selects the exact frame matching `clipPlayheadSec` relative to `layerStartSec`, looping cleanly.
 */
export function pickDecodedFrameForTime(
  media: DecodedAnimatedMedia,
  clipPlayheadSec: number,
  layerStartSec: number
): ImageBitmap {
  if (media.frames.length <= 1) return media.frames[0];
  const elapsedMs = Math.max(0, (clipPlayheadSec - layerStartSec) * 1000);
  const posMs = elapsedMs % media.totalDurationMs;
  const ends = media.cumulativeEndMs;
  for (let i = 0; i < ends.length; i += 1) {
    if (posMs < ends[i]) return media.frames[i];
  }
  return media.frames[media.frames.length - 1];
}

/**
 * Renders uniformly sampled animated frames resized to `(outW, outH)` as PNG buffers for FFmpeg `-framerate`.
 */
export async function exportDecodedMediaFramesAsPngSequence(
  media: DecodedAnimatedMedia,
  targetFps: number,
  outW: number,
  outH: number,
  rotationDeg = 0
): Promise<{ pngFrames: Uint8Array<ArrayBuffer>[]; effectiveFps: number; outW: number; outH: number }> {
  const safeW = Math.max(8, Math.round(outW / 2) * 2);
  const safeH = Math.max(8, Math.round(outH / 2) * 2);
  const rad = (rotationDeg * Math.PI) / 180;
  const absCos = Math.abs(Math.cos(rad));
  const absSin = Math.abs(Math.sin(rad));
  const rotBoxW = Math.max(8, Math.round((safeW * absCos + safeH * absSin) / 2) * 2);
  const rotBoxH = Math.max(8, Math.round((safeW * absSin + safeH * absCos) / 2) * 2);

  const canvas = document.createElement('canvas');
  canvas.width = rotBoxW;
  canvas.height = rotBoxH;
  const ctx = canvas.getContext('2d')!;

  const durationSec = Math.max(0.1, media.totalDurationMs / 1000);
  const idealCount = Math.max(1, Math.min(45, Math.round(durationSec * Math.max(6, Math.min(18, targetFps)))));
  const effectiveFps = Math.max(2, Number((idealCount / durationSec).toFixed(2)));
  const stepSec = durationSec / idealCount;

  const pngFrames: Uint8Array<ArrayBuffer>[] = [];
  for (let idx = 0; idx < idealCount; idx += 1) {
    const bmp = pickDecodedFrameForTime(media, idx * stepSec, 0);
    ctx.clearRect(0, 0, rotBoxW, rotBoxH);
    ctx.save();
    ctx.translate(rotBoxW / 2, rotBoxH / 2);
    if (rad !== 0) ctx.rotate(rad);
    ctx.drawImage(bmp, -safeW / 2, -safeH / 2, safeW, safeH);
    ctx.restore();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob) {
      pngFrames.push(new Uint8Array(await blob.arrayBuffer()));
    }
  }
  return { pngFrames, effectiveFps, outW: rotBoxW, outH: rotBoxH };
}
