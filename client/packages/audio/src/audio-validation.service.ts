// packages/audio/src/audio-validation.service.ts
import { Injectable } from '@angular/core';
import { validateFileSize } from '@acklet/shared';
import { AUDIO_LIMITS } from './audio-formats';

export interface ValidatedAudioFile {
  file: File;
  extension: string;
  durationSec: number;
  objectUrl: string;
  previewObjectUrl?: string;
}

export type AudioValidationOutcome =
  | { ok: true; data: ValidatedAudioFile }
  | { ok: false; error: string };

function readAiffExtended80(dv: DataView, off: number): number {
  const exp = ((dv.getUint8(off) & 0x7f) << 8) | dv.getUint8(off + 1);
  const hi = dv.getUint32(off + 2, false);
  const lo = dv.getUint32(off + 6, false);
  if (exp === 0 && hi === 0 && lo === 0) return 0;
  const e = exp - 16383;
  return hi * Math.pow(2, e - 31) + lo * Math.pow(2, e - 63);
}

/**
 * Pure TypeScript parser for AIFF/AIFC headers (`FORM` -> `COMM` & `SSND`).
 * Returns exact duration and builds an instant 16-bit PCM WAV preview Blob for uncompressed AIFFs
 * so browsers lacking native AIFF demuxers (Chrome/Edge) can upload and play AIFF files seamlessly.
 */
export function parseAiffContainer(bytes: Uint8Array): {
  durationSec: number;
  previewWavBlob?: Blob;
} | null {
  if (bytes.length < 12) return null;
  const ascii = (o: number, len: number) =>
    String.fromCharCode(...bytes.slice(o, o + len));
  if (ascii(0, 4) !== 'FORM') return null;
  const formType = ascii(8, 4);
  if (formType !== 'AIFF' && formType !== 'AIFC') return null;

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  let channels = 0;
  let frames = 0;
  let bits = 0;
  let sampleRate = 0;
  let compression = 'NONE';
  let ssndStart = -1;
  let ssndLen = 0;

  while (offset + 8 <= bytes.length) {
    const id = ascii(offset, 4);
    const sz = dv.getUint32(offset + 4, false);
    const body = offset + 8;

    if (id === 'COMM' && body + 18 <= bytes.length) {
      channels = dv.getInt16(body, false);
      frames = dv.getUint32(body + 2, false);
      bits = dv.getInt16(body + 6, false);
      sampleRate = readAiffExtended80(dv, body + 8);
      if (formType === 'AIFC' && body + 22 <= bytes.length) {
        compression = ascii(body + 18, 4);
      }
    } else if (id === 'SSND' && body + 8 <= bytes.length) {
      const dataOffset = dv.getUint32(body, false);
      ssndStart = body + 8 + dataOffset;
      ssndLen = Math.max(0, Math.min(bytes.length - ssndStart, sz - 8 - dataOffset));
    }

    const nextOffset = body + sz + (sz % 2);
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }

  if (channels <= 0 || frames <= 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return null;
  }

  const durationSec = frames / sampleRate;
  let previewWavBlob: Blob | undefined;

  const isLinearPcm = compression === 'NONE' || compression === 'sowt';
  if (isLinearPcm && ssndStart > 0 && ssndLen > 0 && (bits === 8 || bits === 16 || bits === 24)) {
    const bpsIn = Math.ceil(bits / 8);
    const sampleCount = Math.floor(ssndLen / bpsIn);
    if (sampleCount > 0) {
      const wav = new Uint8Array(44 + sampleCount * 2);
      const wdv = new DataView(wav.buffer);
      const wr = (o: number, s: string) => {
        for (let i = 0; i < s.length; i++) wav[o + i] = s.charCodeAt(i);
      };
      const srInt = Math.round(sampleRate);
      wr(0, 'RIFF');
      wdv.setUint32(4, 36 + sampleCount * 2, true);
      wr(8, 'WAVE');
      wr(12, 'fmt ');
      wdv.setUint32(16, 16, true);
      wdv.setUint16(20, 1, true);
      wdv.setUint16(22, channels, true);
      wdv.setUint32(24, srInt, true);
      wdv.setUint32(28, srInt * channels * 2, true);
      wdv.setUint16(32, channels * 2, true);
      wdv.setUint16(34, 16, true);
      wr(36, 'data');
      wdv.setUint32(40, sampleCount * 2, true);

      const isLittleEndianPcm = compression === 'sowt';
      for (let i = 0; i < sampleCount; i++) {
        const p = ssndStart + i * bpsIn;
        let sample16 = 0;
        if (bits === 16) {
          sample16 = isLittleEndianPcm
            ? bytes[p] | (bytes[p + 1] << 8)
            : (bytes[p] << 8) | bytes[p + 1];
        } else if (bits === 24) {
          sample16 = isLittleEndianPcm
            ? bytes[p + 1] | (bytes[p + 2] << 8)
            : (bytes[p] << 8) | bytes[p + 1];
        } else {
          sample16 = ((bytes[p] << 24) >> 24) << 8;
        }
        if (sample16 & 0x8000) sample16 -= 0x10000;
        wdv.setInt16(44 + i * 2, sample16, true);
      }

      previewWavBlob = new Blob([wav.buffer], { type: 'audio/wav' });
    }
  }

  return { durationSec, previewWavBlob };
}

/**
 * Pure TypeScript MP4/M4A `moov` -> `mvhd` duration parser for Apple Lossless (ALAC) uploads
 * when Chromium's native media pipeline cannot demux ALAC directly.
 */
export function parseMp4DurationSec(bytes: Uint8Array): number | null {
  if (bytes.length < 16) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const readType = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);

  const scanBoxes = (start: number, end: number): number | null => {
    let off = start;
    while (off + 8 <= end) {
      let sz = dv.getUint32(off, false);
      const kind = readType(off + 4);
      let headerLen = 8;
      if (sz === 1 && off + 16 <= end) {
        const hi = dv.getUint32(off + 8, false);
        const lo = dv.getUint32(off + 12, false);
        sz = hi * 0x100000000 + lo;
        headerLen = 16;
      } else if (sz === 0) {
        sz = end - off;
      }
      if (sz < headerLen || off + sz > end) break;

      if (kind === 'moov') {
        const found = scanBoxes(off + headerLen, off + sz);
        if (found) return found;
      } else if (kind === 'mvhd') {
        const body = off + headerLen;
        if (body + 20 <= off + sz) {
          const version = bytes[body];
          if (version === 1 && body + 32 <= off + sz) {
            const timescale = dv.getUint32(body + 20, false);
            const durHi = dv.getUint32(body + 24, false);
            const durLo = dv.getUint32(body + 28, false);
            const dur = durHi * 0x100000000 + durLo;
            if (timescale > 0 && dur > 0) return dur / timescale;
          } else if (version === 0) {
            const timescale = dv.getUint32(body + 12, false);
            const dur = dv.getUint32(body + 16, false);
            if (timescale > 0 && dur > 0) return dur / timescale;
          }
        }
      }

      off += sz;
    }
    return null;
  };

  return scanBoxes(0, bytes.length);
}

@Injectable({
  providedIn: 'root',
})
export class AudioValidationService {
  validateFileMeta(
    file: Pick<File, 'name' | 'size' | 'type'>
  ): { ok: true; extension: string } | { ok: false; error: string } {
    const ext = this.extractExtension(file.name);
    const mime = (file.type || '').toLowerCase();

    const extAllowed = (AUDIO_LIMITS.acceptedExtensions as readonly string[]).includes(ext);
    const mimeExt = mime.length > 0 ? this.extensionFromMime(mime) : '';
    const mimeAllowed =
      mime.length > 0 &&
      ((AUDIO_LIMITS.acceptedMimeTypes as readonly string[]).includes(mime) || Boolean(mimeExt));

    if (!extAllowed && !mimeAllowed) {
      return {
        ok: false,
        error: `Unsupported file type "${file.name}". Please upload MP3, WAV, OGG, M4A, M4R, AAC, FLAC, AIFF, or Opus.`,
      };
    }

    const sizeCheck = validateFileSize(file, AUDIO_LIMITS.maxFileSizeBytes);
    if (!sizeCheck.valid) {
      return {
        ok: false,
        error: sizeCheck.error || `File exceeds ${AUDIO_LIMITS.maxFileSizeLabel}.`,
      };
    }

    const resolvedExt = extAllowed ? ext : mimeExt;
    if (!resolvedExt) {
      return {
        ok: false,
        error: `Unsupported audio format "${file.name}".`,
      };
    }

    return { ok: true, extension: resolvedExt };
  }

  async inspectAudioFile(file: File): Promise<AudioValidationOutcome> {
    const metaCheck = this.validateFileMeta(file);
    if (!metaCheck.ok) {
      return metaCheck;
    }

    const ext = metaCheck.extension;
    const objectUrl = URL.createObjectURL(file);
    let previewObjectUrl: string | undefined;

    try {
      let durationSec = 0;

      if (ext === 'aiff' || ext === 'aif') {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const parsedAiff = parseAiffContainer(bytes);
        if (parsedAiff) {
          durationSec = parsedAiff.durationSec;
          if (parsedAiff.previewWavBlob) {
            previewObjectUrl = URL.createObjectURL(parsedAiff.previewWavBlob);
          }
        }
      }

      if (!Number.isFinite(durationSec) || durationSec <= 0) {
        durationSec = await this.probeAudioDuration(file, previewObjectUrl ?? objectUrl, ext);
      }

      if (!Number.isFinite(durationSec) || durationSec <= 0) {
        URL.revokeObjectURL(objectUrl);
        if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
        return {
          ok: false,
          error: `Could not read audio duration for "${file.name}". The file may be corrupted or unsupported.`,
        };
      }

      return {
        ok: true,
        data: {
          file,
          extension: ext,
          durationSec,
          objectUrl,
          previewObjectUrl,
        },
      };
    } catch {
      URL.revokeObjectURL(objectUrl);
      if (previewObjectUrl) URL.revokeObjectURL(previewObjectUrl);
      return {
        ok: false,
        error: `Failed to decode "${file.name}". Please verify it is a valid audio file.`,
      };
    }
  }

  private async probeAudioDuration(file: File, objectUrl: string, ext: string): Promise<number> {
    const viaElement = await this.probeDurationViaAudioElement(objectUrl);
    if (viaElement && Number.isFinite(viaElement) && viaElement > 0) {
      return viaElement;
    }

    try {
      const viaWebAudio = await this.probeDurationViaWebAudio(file);
      if (viaWebAudio && Number.isFinite(viaWebAudio) && viaWebAudio > 0) {
        return viaWebAudio;
      }
    } catch {
      // Fallback to container header parsing for ALAC M4A or AIFF if WebAudio lacks codec support
    }

    if (ext === 'm4a' || ext === 'aac' || ext === 'm4r') {
      const bytes = new Uint8Array(await file.slice(0, Math.min(file.size, 8 * 1024 * 1024)).arrayBuffer());
      const mp4Dur = parseMp4DurationSec(bytes);
      if (mp4Dur && Number.isFinite(mp4Dur) && mp4Dur > 0) {
        return mp4Dur;
      }
    }

    if (ext === 'aiff' || ext === 'aif') {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = parseAiffContainer(bytes);
      if (parsed?.durationSec) return parsed.durationSec;
    }

    return 0;
  }

  private probeDurationViaAudioElement(objectUrl: string): Promise<number | null> {
    if (typeof Audio === 'undefined') {
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      const audio = new Audio();
      let settled = false;
      const finish = (duration: number | null) => {
        if (settled) return;
        settled = true;
        audio.removeEventListener('loadedmetadata', onLoaded);
        audio.removeEventListener('error', onError);
        audio.src = '';
        resolve(duration);
      };

      const timer = setTimeout(() => finish(null), 5000);
      const onLoaded = () => {
        clearTimeout(timer);
        const dur = audio.duration;
        finish(Number.isFinite(dur) && dur > 0 ? dur : null);
      };
      const onError = () => {
        clearTimeout(timer);
        finish(null);
      };

      audio.preload = 'metadata';
      audio.addEventListener('loadedmetadata', onLoaded);
      audio.addEventListener('error', onError);
      audio.src = objectUrl;
    });
  }

  private async probeDurationViaWebAudio(file: File): Promise<number> {
    if (typeof window === 'undefined') return 0;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return 0;

    const ctx = new AudioCtx();
    try {
      const buffer = await file.slice(0, file.size).arrayBuffer();
      const decoded = await ctx.decodeAudioData(buffer);
      return decoded.duration;
    } finally {
      await ctx.close().catch(() => {});
    }
  }

  private extractExtension(filename: string): string {
    const clean = (filename || '').trim().toLowerCase();
    const dot = clean.lastIndexOf('.');
    return dot >= 0 ? clean.slice(dot + 1) : '';
  }

  private extensionFromMime(mime: string): string {
    if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
    if (mime.includes('wav') || mime.includes('wave')) return 'wav';
    if (mime.includes('opus')) return 'opus';
    if (mime.includes('ogg') || mime.includes('vorbis')) return 'ogg';
    if (mime.includes('m4r')) return 'm4r';
    if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
    if (mime.includes('aac')) return 'aac';
    if (mime.includes('flac')) return 'flac';
    if (mime.includes('aiff')) return 'aiff';
    if (mime.includes('webm')) return 'webm';
    return '';
  }
}
