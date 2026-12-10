// packages/audio/src/audio-ffmpeg.service.ts
import { Injectable, signal } from '@angular/core';
import type { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg';
import {
  AUDIO_LIMITS,
  AudioChannelMode,
  AudioEffectsOptions,
  AudioLosslessBitDepth,
  AudioLosslessSampleRateHz,
  AudioOutputFormatId,
  DEFAULT_LOSSLESS_BIT_DEPTH,
  DEFAULT_LOSSLESS_SAMPLE_RATE_HZ,
  getAudioFormatMeta,
  inferOutputFormatFromExtension,
} from './audio-formats';
import { buildAudioOutputFilename } from './audio-time.util';

export class AudioJobCancelledError extends Error {
  constructor() {
    super('Audio processing was cancelled.');
    this.name = 'AudioJobCancelledError';
  }
}

export interface AudioProcessRequest {
  file: File;
  inputExtension: string;
  outputFormat: AudioOutputFormatId;
  bitrateKbps: number;
  bitDepth: AudioLosslessBitDepth;
  sampleRateHz: AudioLosslessSampleRateHz;
  filenameSuffix: '_trimmed' | '_full' | '_converted';
  trim?: {
    startSec: number;
    endSec: number;
  };
  effects?: AudioEffectsOptions;
  channelMode?: AudioChannelMode;
  keepMetadata?: boolean;
  keepOriginalBitrate?: boolean;
}

export interface AudioProcessResult {
  blob: Blob;
  previewBlob?: Blob;
  filename: string;
  format: AudioOutputFormatId;
  formatLabel: string;
  extension: string;
  sizeBytes: number;
  durationSec: number;
  appliedSettings?: readonly string[];
}

const FFMPEG_LOAD_TIMEOUT_MS = 25000;

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

export function hasActiveAudioEffects(effects?: AudioEffectsOptions): boolean {
  if (!effects) return false;
  return Boolean(
    effects.fadeInEnabled ||
      effects.fadeOutEnabled ||
      effects.normalizeVolume ||
      effects.trimSilence ||
      Math.round(effects.gainDb) !== 0
  );
}

/**
 * Checks whether "Full file" download can return exact original bytes without re-encoding.
 */
export function canPassthroughFullFile(params: {
  inputExtension: string;
  outputFormat: AudioOutputFormatId;
  effects?: AudioEffectsOptions;
  keepOriginalBitrate?: boolean;
  bitDepth?: AudioLosslessBitDepth;
  sampleRateHz?: AudioLosslessSampleRateHz;
  channelMode?: AudioChannelMode;
  keepMetadata?: boolean;
}): boolean {
  const sourceFormat = inferOutputFormatFromExtension(params.inputExtension);
  const sameFormat =
    sourceFormat === params.outputFormat &&
    params.inputExtension.trim().toLowerCase() !== 'aac';
  if (!sameFormat || hasActiveAudioEffects(params.effects)) {
    return false;
  }
  if (params.channelMode === 'mono' || params.keepMetadata === false) {
    return false;
  }

  const meta = getAudioFormatMeta(params.outputFormat);
  if (meta.kind === 'lossy') {
    if (params.keepOriginalBitrate === false) {
      return false;
    }
  } else {
    if (
      (params.bitDepth !== undefined && params.bitDepth !== DEFAULT_LOSSLESS_BIT_DEPTH) ||
      (params.sampleRateHz !== undefined && params.sampleRateHz !== DEFAULT_LOSSLESS_SAMPLE_RATE_HZ)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Builds the FFmpeg `-af` filter chain for silence trimming, normalization, gain, and fades.
 */
export function buildAudioFilterChain(
  durationSec: number,
  effects?: AudioEffectsOptions,
  targetSampleRateHz = 48000
): string | null {
  if (!effects) return null;

  const filters: string[] = [];
  const safeDuration = Math.max(0.05, durationSec);

  if (effects.trimSilence && safeDuration >= 0.15) {
    const silenceRule =
      'silenceremove=start_periods=1:start_duration=0.02:start_threshold=-40dB';
    filters.push(silenceRule, 'areverse', silenceRule, 'areverse');
  }

  if (effects.normalizeVolume) {
    // loudnorm upsamples internally to 192 kHz; clamp back down so lossy encoders (e.g. libvorbis, aac) never abort or upsample
    filters.push('loudnorm=I=-16:TP=-1.5:LRA=11', `aresample=${targetSampleRateHz}`);
  }

  const clampedGain = Math.max(
    AUDIO_LIMITS.minGainDb,
    Math.min(AUDIO_LIMITS.maxGainDb, Math.round(effects.gainDb))
  );
  if (clampedGain !== 0) {
    filters.push(`volume=${clampedGain}dB`);
  }

  const maxSingleFade =
    effects.fadeInEnabled && effects.fadeOutEnabled ? safeDuration / 2 : safeDuration;

  if (effects.fadeInEnabled && effects.fadeInSec > 0) {
    const fadeInDur = Math.max(
      0.01,
      Math.min(effects.fadeInSec, AUDIO_LIMITS.maxFadeSec, maxSingleFade)
    );
    filters.push(`afade=t=in:st=0:d=${fadeInDur.toFixed(3)}`);
  }

  if (effects.fadeOutEnabled && effects.fadeOutSec > 0) {
    const fadeOutDur = Math.max(
      0.01,
      Math.min(effects.fadeOutSec, AUDIO_LIMITS.maxFadeSec, maxSingleFade)
    );
    if (effects.trimSilence) {
      filters.push('areverse', `afade=t=in:st=0:d=${fadeOutDur.toFixed(3)}`, 'areverse');
    } else {
      const fadeOutStart = Math.max(0, safeDuration - fadeOutDur);
      filters.push(`afade=t=out:st=${fadeOutStart.toFixed(3)}:d=${fadeOutDur.toFixed(3)}`);
    }
  }

  return filters.length > 0 ? filters.join(',') : null;
}

/**
 * Pure helper building deterministic FFmpeg arguments for trimming, effects, and conversion
 * across all verified lossy and lossless encoders in @ffmpeg/core.
 */
export function buildFfmpegEncodeArgs(params: {
  inputName: string;
  outputName: string;
  outputFormat: AudioOutputFormatId;
  bitrateKbps: number;
  bitDepth: AudioLosslessBitDepth;
  sampleRateHz: AudioLosslessSampleRateHz;
  durationSec?: number;
  trim?: { startSec: number; endSec: number };
  effects?: AudioEffectsOptions;
  channelMode?: AudioChannelMode;
  keepMetadata?: boolean;
  keepOriginalBitrate?: boolean;
}): string[] {
  const args: string[] = ['-i', params.inputName];

  const activeDuration = params.trim
    ? Math.max(0.05, params.trim.endSec - params.trim.startSec)
    : Math.max(0.05, params.durationSec ?? 1);

  if (params.trim) {
    args.push('-ss', params.trim.startSec.toFixed(3), '-t', activeDuration.toFixed(3));
  }

  args.push('-map', '0:a:0', '-vn', '-sn', '-dn');

  if (params.keepMetadata === false) {
    args.push('-map_metadata', '-1');
  } else {
    args.push('-map_metadata', '0');
  }

  const targetFilterSampleRate =
    getAudioFormatMeta(params.outputFormat).kind === 'lossless' ? params.sampleRateHz : 48000;
  const afChain = buildAudioFilterChain(activeDuration, params.effects, targetFilterSampleRate);
  if (afChain) {
    args.push('-af', afChain);
  }

  if (params.channelMode === 'mono') {
    args.push('-ac', '1');
  } else if (params.channelMode === 'stereo') {
    args.push('-ac', '2');
  }

  switch (params.outputFormat) {
    case 'mp3':
      args.push('-c:a', 'libmp3lame', '-b:a', `${params.bitrateKbps}k`, '-f', 'mp3');
      break;
    case 'ogg': {
      // libvorbis 1-channel (mono) at 44.1/48 kHz caps nominal bitrate around 240 kbps; higher values abort setup
      const vorbisKbps = params.channelMode === 'mono' ? Math.min(params.bitrateKbps, 240) : params.bitrateKbps;
      args.push('-c:a', 'libvorbis', '-b:a', `${vorbisKbps}k`, '-f', 'ogg');
      break;
    }
    case 'opus':
      // Built-in FFmpeg Opus encoder avoids @ffmpeg/core libopus WASM OOB memory faults on real audio
      args.push('-c:a', 'opus', '-strict', '-2', '-b:a', `${params.bitrateKbps}k`, '-f', 'opus');
      break;
    case 'm4a':
    case 'm4r':
      args.push(
        '-c:a',
        'aac',
        '-b:a',
        `${params.bitrateKbps}k`,
        '-movflags',
        '+faststart',
        '-f',
        'ipod'
      );
      break;
    case 'wav':
      args.push(
        '-c:a',
        params.bitDepth === 24 ? 'pcm_s24le' : 'pcm_s16le',
        '-ar',
        String(params.sampleRateHz),
        '-f',
        'wav'
      );
      break;
    case 'flac':
      args.push(
        '-c:a',
        'flac',
        '-sample_fmt',
        params.bitDepth === 24 ? 's32' : 's16',
        '-ar',
        String(params.sampleRateHz),
        '-f',
        'flac'
      );
      break;
    case 'aiff':
      args.push(
        '-c:a',
        params.bitDepth === 24 ? 'pcm_s24be' : 'pcm_s16be',
        '-ar',
        String(params.sampleRateHz),
        '-write_id3v2',
        '1',
        '-f',
        'aiff'
      );
      break;
    case 'alac':
      args.push(
        '-c:a',
        'alac',
        '-sample_fmt',
        params.bitDepth === 24 ? 's32p' : 's16p',
        '-ar',
        String(params.sampleRateHz),
        '-movflags',
        '+faststart',
        '-f',
        'ipod'
      );
      break;
  }

  args.push(params.outputName);
  return args;
}

export function buildAppliedSettingsBadges(req: AudioProcessRequest): string[] {
  const meta = getAudioFormatMeta(req.outputFormat);
  const badges: string[] = [];

  if (meta.kind === 'lossy') {
    const kbps =
      req.outputFormat === 'ogg' && req.channelMode === 'mono'
        ? Math.min(req.bitrateKbps, 240)
        : req.bitrateKbps;
    badges.push(`${kbps} kbps`);
  } else {
    const srLabel = req.sampleRateHz === 48000 ? '48 kHz' : '44.1 kHz';
    badges.push(`${req.bitDepth}-bit`, srLabel);
  }

  if (req.channelMode === 'mono') {
    badges.push('Mono');
  } else if (req.channelMode === 'stereo') {
    badges.push('Stereo');
  }

  if (req.keepMetadata === false) {
    badges.push('Metadata removed');
  } else if (req.keepMetadata === true) {
    badges.push('Metadata kept');
  }

  if (req.effects) {
    if (req.effects.fadeInEnabled) badges.push(`Fade in ${req.effects.fadeInSec}s`);
    if (req.effects.fadeOutEnabled) badges.push(`Fade out ${req.effects.fadeOutSec}s`);
    if (req.effects.normalizeVolume) badges.push('Normalized');
    if (req.effects.trimSilence) badges.push('Silence trimmed');
    const gain = Math.round(req.effects.gainDb);
    if (gain !== 0) badges.push(`Gain ${gain > 0 ? `+${gain}` : gain} dB`);
  }

  return badges;
}

function parseWavDurationSec(wavBytes: Uint8Array): number | null {
  if (wavBytes.byteLength <= 44) return null;
  const dv = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  const byteRate = dv.getUint32(28, true);
  if (byteRate <= 0) return null;
  return (wavBytes.byteLength - 44) / byteRate;
}

function parseFfmpegDurationFromLogs(logs: readonly string[]): number | null {
  for (let i = logs.length - 1; i >= 0; i--) {
    const match = /time=(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(logs[i]);
    if (match) {
      const hours = Number(match[1]);
      const mins = Number(match[2]);
      const secs = Number(match[3]);
      const total = hours * 3600 + mins * 60 + secs;
      if (Number.isFinite(total) && total > 0) {
        return total;
      }
    }
  }
  return null;
}

function isWasmExecRuntimeError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err ?? '');
  return /memory access out of bounds|out of bounds|aborted|unreachable|runtimeerror|wasm/i.test(msg);
}

@Injectable({
  providedIn: 'root',
})
export class AudioFfmpegService {
  private static readonly WORKER_RECYCLE_THRESHOLD = 20;

  readonly isEngineReady = signal<boolean>(false);

  private ffmpeg: FFmpeg | null = null;
  private pendingLoadInstance: FFmpeg | null = null;
  private loadPromise: Promise<FFmpeg> | null = null;
  private progressHandler: ((pct: number) => void) | null = null;
  private lastLogs: string[] = [];
  private completedJobsCount = 0;
  private jobCancelled = false;

  private async ensureLoaded(onProgress?: (pct: number) => void): Promise<FFmpeg> {
    if (this.ffmpeg?.loaded) {
      return this.ffmpeg;
    }

    if (!this.loadPromise) {
      this.loadPromise = this.initFfmpeg(onProgress);
    }

    try {
      return await this.loadPromise;
    } catch (err) {
      this.loadPromise = null;
      throw err;
    }
  }

  private async verifyAssetAvailable(url: string, label: string): Promise<void> {
    if (typeof fetch !== 'function') return;
    const res = await fetch(url, { method: 'HEAD' });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || ct.includes('text/html')) {
      throw new Error(`Missing local ${label} asset (${res.status}). Check assets/ffmpeg build configuration.`);
    }
  }

  private async initFfmpeg(onProgress?: (pct: number) => void): Promise<FFmpeg> {
    onProgress?.(6);
    const { FFmpeg: FFmpegCtor } = await import('@ffmpeg/ffmpeg');
    const instance = new FFmpegCtor();
    this.pendingLoadInstance = instance;

    instance.on('progress', ({ progress }) => {
      const pct = Math.max(0, Math.min(1, progress));
      this.progressHandler?.(Math.round(25 + pct * 68));
    });

    instance.on('log', ({ message }) => {
      if (message) {
        this.lastLogs.push(message);
        if (this.lastLogs.length > 40) {
          this.lastLogs.shift();
        }
      }
    });

    const base = new URL('assets/ffmpeg/', document.baseURI).href;
    const classWorkerURL = `${base}worker.js`;
    const coreURL = `${base}ffmpeg-core.js`;
    const wasmURL = `${base}ffmpeg-core.wasm`;

    onProgress?.(10);
    await Promise.all([
      this.verifyAssetAvailable(classWorkerURL, 'FFmpeg worker'),
      this.verifyAssetAvailable(coreURL, 'FFmpeg core script'),
      this.verifyAssetAvailable(wasmURL, 'FFmpeg WASM binary'),
    ]);

    onProgress?.(14);

    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        instance.load({
          classWorkerURL,
          coreURL,
          wasmURL,
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error('FFmpeg engine timed out while initializing. Please try again.'));
          }, FFMPEG_LOAD_TIMEOUT_MS);
        }),
      ]);
    } catch (err) {
      try {
        instance.terminate();
      } catch {
        // Ignore terminate error
      }
      throw err;
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
      if (this.pendingLoadInstance === instance) {
        this.pendingLoadInstance = null;
      }
    }

    if (this.jobCancelled) {
      try {
        instance.terminate();
      } catch {
        // Ignore terminate error
      }
      throw new AudioJobCancelledError();
    }

    this.ffmpeg = instance;
    this.isEngineReady.set(true);
    onProgress?.(24);
    return instance;
  }

  cancelCurrentJob(): void {
    this.jobCancelled = true;
    this.releaseWorkerMemory();
  }

  async processAudio(
    req: AudioProcessRequest,
    durationSec: number,
    onProgress?: (pct: number, stageLabel: string) => void
  ): Promise<AudioProcessResult> {
    const formatMeta = getAudioFormatMeta(req.outputFormat);

    // Zero-reencode passthrough when requesting full file in unchanged format with no edits
    if (
      req.filenameSuffix === '_full' &&
      !req.trim &&
      canPassthroughFullFile({
        inputExtension: req.inputExtension,
        outputFormat: req.outputFormat,
        effects: req.effects,
        keepOriginalBitrate: req.keepOriginalBitrate,
        bitDepth: req.bitDepth,
        sampleRateHz: req.sampleRateHz,
        channelMode: req.channelMode,
        keepMetadata: req.keepMetadata,
      })
    ) {
      const passthroughBlob = new Blob([req.file], {
        type: req.file.type || formatMeta.mimeType,
      });
      onProgress?.(100, 'Complete');
      return {
        blob: passthroughBlob,
        filename: buildAudioOutputFilename(req.file.name, '_full', formatMeta.extension),
        format: req.outputFormat,
        formatLabel: formatMeta.label,
        extension: formatMeta.extension,
        sizeBytes: passthroughBlob.size,
        durationSec,
      };
    }

    this.jobCancelled = false;
    if (this.completedJobsCount >= AudioFfmpegService.WORKER_RECYCLE_THRESHOLD) {
      this.releaseWorkerMemory();
    }

    const stagePrefix = req.trim ? 'Trimming' : 'Converting';

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await this.runFfmpegAttempt(req, durationSec, stagePrefix, onProgress);
        this.completedJobsCount++;
        if (this.completedJobsCount >= AudioFfmpegService.WORKER_RECYCLE_THRESHOLD) {
          this.releaseWorkerMemory();
        }
        return result;
      } catch (err) {
        if (this.jobCancelled || err instanceof AudioJobCancelledError) {
          this.releaseWorkerMemory();
          throw new AudioJobCancelledError();
        }
        const retryable =
          attempt === 0 &&
          (err as { isRecoverableWasmError?: boolean })?.isRecoverableWasmError === true;
        if (retryable) {
          this.releaseWorkerMemory();
          onProgress?.(18, 'Restarting local audio engine...');
          continue;
        }
        throw err;
      }
    }

    throw new Error(`Audio processing failed (${formatMeta.label}).`);
  }

  private async runFfmpegAttempt(
    req: AudioProcessRequest,
    durationSec: number,
    stagePrefix: string,
    onProgress?: (pct: number, stageLabel: string) => void
  ): Promise<AudioProcessResult> {
    const formatMeta = getAudioFormatMeta(req.outputFormat);
    onProgress?.(5, 'Loading local audio engine...');
    await yieldToUi();

    if (this.jobCancelled) {
      throw new AudioJobCancelledError();
    }

    let ffmpeg: FFmpeg;
    try {
      ffmpeg = await this.ensureLoaded((pct) => {
        onProgress?.(pct, 'Loading local audio engine...');
      });
    } catch (err) {
      if (this.jobCancelled || err instanceof AudioJobCancelledError) {
        throw new AudioJobCancelledError();
      }
      const detail = err instanceof Error ? err.message : 'Unknown initialization error';
      throw new Error(`Could not initialize local FFmpeg engine (${detail}).`);
    }

    if (this.jobCancelled) {
      throw new AudioJobCancelledError();
    }

    const inputExt = (req.inputExtension || 'mp3').replace(/[^a-z0-9]/gi, '') || 'mp3';
    const stamp = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const mountDir = `/work_${stamp}`;
    const inputPath = `${mountDir}/${req.file.name.replace(/[/\\]/g, '_')}`;
    const fallbackInputName = `input_${stamp}.${inputExt}`;
    const outputName = `output_${stamp}.${formatMeta.extension}`;
    const previewName = `preview_${stamp}.wav`;
    const silenceCheckPcmName = `silence_check_${stamp}.pcm`;

    let usedWorkerFs = false;
    let activeInputPath = fallbackInputName;
    this.lastLogs = [];
    this.progressHandler = (pct) => {
      onProgress?.(pct, `${stagePrefix} & encoding ${formatMeta.label}...`);
    };

    try {
      onProgress?.(26, 'Reading audio stream locally...');
      await yieldToUi();

      if (this.jobCancelled) {
        throw new AudioJobCancelledError();
      }

      try {
        await ffmpeg.createDir(mountDir);
        await ffmpeg.mount('WORKERFS' as FFFSType, { files: [req.file] }, mountDir);
        usedWorkerFs = true;
        activeInputPath = inputPath;
      } catch {
        if (this.jobCancelled) {
          throw new AudioJobCancelledError();
        }
        const { fetchFile } = await import('@ffmpeg/util');
        await ffmpeg.writeFile(fallbackInputName, await fetchFile(req.file));
        activeInputPath = fallbackInputName;
      }

      const args = buildFfmpegEncodeArgs({
        inputName: activeInputPath,
        outputName,
        outputFormat: req.outputFormat,
        bitrateKbps: req.bitrateKbps,
        bitDepth: req.bitDepth,
        sampleRateHz: req.sampleRateHz,
        durationSec,
        trim: req.trim,
        effects: req.effects,
        channelMode: req.channelMode,
        keepMetadata: req.keepMetadata,
      });

      onProgress?.(32, `${stagePrefix} & encoding ${formatMeta.label}...`);
      let exitCode: number;
      try {
        exitCode = await ffmpeg.exec(args);
      } catch (execErr) {
        if (this.jobCancelled) {
          throw new AudioJobCancelledError();
        }
        this.releaseWorkerMemory();
        const detail =
          execErr instanceof Error && execErr.message
            ? execErr.message
            : typeof execErr === 'string' && execErr
              ? execErr
              : this.lastLogs.slice(-3).join(' | ') || 'WebAssembly audio worker reset after encoding error';
        const wrapped = new Error(`Encoding failed (${formatMeta.label}): ${detail}`) as Error & {
          isRecoverableWasmError?: boolean;
        };
        if (isWasmExecRuntimeError(execErr) || isWasmExecRuntimeError(detail)) {
          wrapped.isRecoverableWasmError = true;
        }
        throw wrapped;
      }

      if (this.jobCancelled) {
        throw new AudioJobCancelledError();
      }

      if (exitCode !== 0) {
        this.releaseWorkerMemory();
        const tail = this.lastLogs.slice(-3).join(' | ');
        throw new Error(
          tail
            ? `Encoding failed (${formatMeta.label}): ${tail}`
            : `Audio processing failed (exit code ${exitCode}). Try another format.`
        );
      }

      const encodeLogs = [...this.lastLogs];

      onProgress?.(95, 'Finalizing output file...');
      await yieldToUi();
      const rawData = await ffmpeg.readFile(outputName);
      const bytes = rawData instanceof Uint8Array ? rawData : new TextEncoder().encode(rawData);
      if (bytes.byteLength === 0) {
        throw new Error(
          'Trimmed output had no audio samples (check trim range or disable "Trim silence" for quiet clips).'
        );
      }

      // Verify decoded PCM samples > 0 when trimSilence is enabled and output is small enough to be header-only
      if (req.effects?.trimSilence && bytes.byteLength < 32768) {
        let pcmByteLength = 0;
        try {
          const pcmExit = await ffmpeg.exec([
            '-i',
            outputName,
            '-c:a',
            'pcm_s16le',
            '-f',
            's16le',
            silenceCheckPcmName,
          ]);
          if (pcmExit === 0) {
            const rawPcm = await ffmpeg.readFile(silenceCheckPcmName);
            const pcmBytes = rawPcm instanceof Uint8Array ? rawPcm : new TextEncoder().encode(rawPcm);
            pcmByteLength = pcmBytes.byteLength;
          }
        } catch {
          if (this.jobCancelled) {
            throw new AudioJobCancelledError();
          }
          pcmByteLength = 0;
        }
        if (pcmByteLength === 0) {
          throw new Error(
            'Trimmed output had no audio samples (check trim range or disable "Trim silence" for quiet clips).'
          );
        }
      }

      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);

      const blob = new Blob([copy.buffer], { type: formatMeta.mimeType });

      // Generate a universal 16-bit PCM WAV preview for containers/depths browsers cannot play natively (AIFF, ALAC, 24-bit)
      let previewBlob: Blob | undefined;
      let measuredPreviewDurationSec: number | null = null;
      const needsUniversalPreview =
        req.outputFormat === 'aiff' ||
        req.outputFormat === 'alac' ||
        (formatMeta.kind === 'lossless' && req.bitDepth === 24);
      if (needsUniversalPreview) {
        try {
          const prevExit = await ffmpeg.exec([
            '-i',
            outputName,
            '-c:a',
            'pcm_s16le',
            '-f',
            'wav',
            previewName,
          ]);
          if (prevExit === 0) {
            const rawPrev = await ffmpeg.readFile(previewName);
            const prevBytes = rawPrev instanceof Uint8Array ? rawPrev : new TextEncoder().encode(rawPrev);
            const prevCopy = new Uint8Array(prevBytes.byteLength);
            prevCopy.set(prevBytes);
            if (prevCopy.byteLength > 44) {
              previewBlob = new Blob([prevCopy.buffer], { type: 'audio/wav' });
              measuredPreviewDurationSec = parseWavDurationSec(prevCopy);
            }
          }
        } catch {
          // Leave previewBlob undefined if preview transcode fails; downloadable output remains intact
        }
      }

      const filename = buildAudioOutputFilename(
        req.file.name,
        req.filenameSuffix,
        formatMeta.extension
      );

      let outDurationSec = req.trim
        ? Math.max(0.05, req.trim.endSec - req.trim.startSec)
        : durationSec;

      if (req.effects?.trimSilence) {
        const logDur = parseFfmpegDurationFromLogs(encodeLogs);
        if (measuredPreviewDurationSec && measuredPreviewDurationSec > 0) {
          outDurationSec = measuredPreviewDurationSec;
        } else if (logDur && logDur > 0) {
          outDurationSec = logDur;
        } else {
          try {
            const durExit = await ffmpeg.exec([
              '-i',
              outputName,
              '-ar',
              '16000',
              '-ac',
              '1',
              '-c:a',
              'pcm_s16le',
              '-f',
              's16le',
              silenceCheckPcmName,
            ]);
            if (durExit === 0) {
              const rawDur = await ffmpeg.readFile(silenceCheckPcmName);
              const durBytes = rawDur instanceof Uint8Array ? rawDur : new TextEncoder().encode(rawDur);
              if (durBytes.byteLength > 0) {
                outDurationSec = durBytes.byteLength / 32000;
              }
            }
          } catch {
            // Fall back to requested range duration if measurement fails
          }
        }
      }

      onProgress?.(100, 'Complete');
      return {
        blob,
        previewBlob,
        filename,
        format: req.outputFormat,
        formatLabel: formatMeta.label,
        extension: formatMeta.extension,
        sizeBytes: blob.size,
        durationSec: outDurationSec,
        appliedSettings: buildAppliedSettingsBadges(req),
      };
    } finally {
      this.progressHandler = null;
      if (!this.jobCancelled && this.ffmpeg === ffmpeg) {
        if (usedWorkerFs) {
          await ffmpeg.unmount(mountDir).catch(() => {});
          await ffmpeg.deleteDir(mountDir).catch(() => {});
        } else {
          await ffmpeg.deleteFile(fallbackInputName).catch(() => {});
        }
        await ffmpeg.deleteFile(outputName).catch(() => {});
        await ffmpeg.deleteFile(previewName).catch(() => {});
        await ffmpeg.deleteFile(silenceCheckPcmName).catch(() => {});
      }
    }
  }

  releaseWorkerMemory(): void {
    const active = this.ffmpeg;
    const pending = this.pendingLoadInstance;
    this.ffmpeg = null;
    this.pendingLoadInstance = null;
    this.loadPromise = null;
    this.completedJobsCount = 0;
    this.isEngineReady.set(false);

    if (active) {
      try {
        active.terminate();
      } catch {
        // Ignore termination cleanup errors
      }
    }
    if (pending && pending !== active) {
      try {
        pending.terminate();
      } catch {
        // Ignore termination cleanup errors
      }
    }
  }
}
