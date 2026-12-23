// packages/audio/src/audio-formats.ts

export type AudioOutputFormatId =
  | 'mp3'
  | 'ogg'
  | 'opus'
  | 'm4a'
  | 'm4r'
  | 'wav'
  | 'flac'
  | 'aiff'
  | 'alac';

export type AudioFormatKind = 'lossy' | 'lossless';
export type AudioLossyBitrateKbps = 128 | 192 | 320;
export type AudioLosslessBitDepth = 16 | 24;
export type AudioLosslessSampleRateHz = 44100 | 48000;
export type AudioChannelMode = 'stereo' | 'mono';
export type RingtonePlatform = 'android' | 'iphone';

export interface AudioEffectsOptions {
  fadeInEnabled: boolean;
  fadeInSec: number;
  fadeOutEnabled: boolean;
  fadeOutSec: number;
  normalizeVolume: boolean;
  gainDb: number;
  trimSilence: boolean;
}

export interface AudioFormatDefinition {
  id: AudioOutputFormatId;
  label: string;
  extension: string;
  mimeType: string;
  kind: AudioFormatKind;
  muxer: string;
  encoderLabel: string;
  ringtoneOnly?: boolean;
}

export interface AudioQualitySettings {
  format: AudioOutputFormatId;
  bitrateKbps: AudioLossyBitrateKbps;
  bitDepth: AudioLosslessBitDepth;
  sampleRateHz: AudioLosslessSampleRateHz;
}

export interface AudioHeroPresetPayload {
  format?: AudioOutputFormatId;
  bitrateKbps?: AudioLossyBitrateKbps;
  bitDepth?: AudioLosslessBitDepth;
  sampleRateHz?: AudioLosslessSampleRateHz;
  ringtoneMode?: boolean;
  ringtonePlatform?: RingtonePlatform;
  fadeIn?: boolean;
  fadeOut?: boolean;
  normalize?: boolean;
  trimSilence?: boolean;
  channelMode?: AudioChannelMode;
}

export interface AudioHeroPresetChip {
  id: string;
  label: string;
  title?: string;
  payload: AudioHeroPresetPayload;
}

export const AUDIO_LIMITS = {
  maxFileSizeBytes: 100 * 1024 * 1024, // 100 MB
  maxFileSizeLabel: '100 MB',
  maxBatchFiles: 20,
  minClipDurationSec: 0.05,
  ringtoneMaxDurationSec: 30,
  minFadeSec: 0.1,
  maxFadeSec: 10,
  defaultFadeSec: 1,
  minGainDb: -12,
  maxGainDb: 12,
  acceptedExtensions: ['mp3', 'wav', 'ogg', 'm4a', 'm4r', 'aac', 'flac', 'aiff', 'aif', 'opus'] as const,
  acceptedMimeTypes: [
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/wave',
    'audio/vnd.wave',
    'audio/ogg',
    'application/ogg',
    'audio/vorbis',
    'audio/opus',
    'audio/webm',
    'audio/mp4',
    'audio/x-m4a',
    'audio/m4a',
    'audio/aac',
    'audio/x-aac',
    'audio/aacp',
    'audio/flac',
    'audio/x-flac',
    'audio/aiff',
    'audio/x-aiff',
  ] as const,
  acceptedFormatsAttr:
    '.mp3,.wav,.ogg,.m4a,.m4r,.aac,.flac,.aiff,.aif,.opus,audio/mpeg,audio/wav,audio/ogg,audio/opus,audio/mp4,audio/x-m4a,audio/aac,audio/flac,audio/aiff',
} as const;

export const DEFAULT_AUDIO_EFFECTS: AudioEffectsOptions = {
  fadeInEnabled: false,
  fadeInSec: 1,
  fadeOutEnabled: false,
  fadeOutSec: 1,
  normalizeVolume: false,
  gainDb: 0,
  trimSilence: false,
};

export const AUDIO_OUTPUT_FORMATS: readonly AudioFormatDefinition[] = [
  {
    id: 'mp3',
    label: 'audioShared.audioFormats.mp3',
    extension: 'mp3',
    mimeType: 'audio/mpeg',
    kind: 'lossy',
    muxer: 'mp3',
    encoderLabel: 'libmp3lame',
  },
  {
    id: 'ogg',
    label: 'audioShared.audioFormats.oggVorbis',
    extension: 'ogg',
    mimeType: 'audio/ogg',
    kind: 'lossy',
    muxer: 'ogg',
    encoderLabel: 'libvorbis',
  },
  {
    id: 'opus',
    label: 'audioShared.audioFormats.opus',
    extension: 'opus',
    mimeType: 'audio/opus',
    kind: 'lossy',
    muxer: 'opus',
    encoderLabel: 'opus',
  },
  {
    id: 'm4a',
    label: 'audioShared.audioFormats.m4aAac',
    extension: 'm4a',
    mimeType: 'audio/mp4',
    kind: 'lossy',
    muxer: 'ipod',
    encoderLabel: 'aac',
  },
  {
    id: 'm4r',
    label: 'audioShared.audioFormats.m4rIphone',
    extension: 'm4r',
    mimeType: 'audio/mp4',
    kind: 'lossy',
    muxer: 'ipod',
    encoderLabel: 'aac',
    ringtoneOnly: true,
  },
  {
    id: 'wav',
    label: 'audioShared.audioFormats.wav',
    extension: 'wav',
    mimeType: 'audio/wav',
    kind: 'lossless',
    muxer: 'wav',
    encoderLabel: 'pcm_s16le / pcm_s24le',
  },
  {
    id: 'flac',
    label: 'audioShared.audioFormats.flac',
    extension: 'flac',
    mimeType: 'audio/flac',
    kind: 'lossless',
    muxer: 'flac',
    encoderLabel: 'flac',
  },
  {
    id: 'aiff',
    label: 'audioShared.audioFormats.aiff',
    extension: 'aiff',
    mimeType: 'audio/aiff',
    kind: 'lossless',
    muxer: 'aiff',
    encoderLabel: 'pcm_s16be / pcm_s24be',
  },
  {
    id: 'alac',
    label: 'audioShared.audioFormats.m4aAlac',
    extension: 'm4a',
    mimeType: 'audio/mp4',
    kind: 'lossless',
    muxer: 'ipod',
    encoderLabel: 'alac',
  },
] as const;

export const AUDIO_LOSSY_FORMATS: readonly AudioFormatDefinition[] = AUDIO_OUTPUT_FORMATS.filter(
  (fmt) => fmt.kind === 'lossy' && !fmt.ringtoneOnly
);

export const AUDIO_LOSSLESS_FORMATS: readonly AudioFormatDefinition[] = AUDIO_OUTPUT_FORMATS.filter(
  (fmt) => fmt.kind === 'lossless'
);

export const AUDIO_LOSSY_BITRATES: readonly AudioLossyBitrateKbps[] = [128, 192, 320] as const;
export const AUDIO_LOSSLESS_BIT_DEPTHS: readonly AudioLosslessBitDepth[] = [16, 24] as const;
export const AUDIO_LOSSLESS_SAMPLE_RATES: readonly { value: AudioLosslessSampleRateHz; label: string }[] = [
  { value: 44100, label: 'audioShared.audioFormats.k441Khz' },
  { value: 48000, label: 'audioShared.audioFormats.k48Khz' },
] as const;

export const DEFAULT_AUDIO_FORMAT: AudioOutputFormatId = 'mp3';
export const DEFAULT_LOSSY_BITRATE_KBPS: AudioLossyBitrateKbps = 192;
export const DEFAULT_LOSSLESS_BIT_DEPTH: AudioLosslessBitDepth = 16;
export const DEFAULT_LOSSLESS_SAMPLE_RATE_HZ: AudioLosslessSampleRateHz = 44100;

export function getAudioFormatMeta(formatId: AudioOutputFormatId): AudioFormatDefinition {
  return AUDIO_OUTPUT_FORMATS.find((f) => f.id === formatId) || AUDIO_OUTPUT_FORMATS[0];
}

/**
 * Infers the matching output format from an uploaded source file extension.
 * Used by Audio Trimmer where the default output format equals the source format.
 */
export function inferOutputFormatFromExtension(extension: string): AudioOutputFormatId {
  const ext = (extension || '').trim().toLowerCase().replace(/^\./, '');
  switch (ext) {
    case 'mp3':
      return 'mp3';
    case 'ogg':
      return 'ogg';
    case 'opus':
      return 'opus';
    case 'm4a':
    case 'aac':
      return 'm4a';
    case 'm4r':
      return 'm4r';
    case 'wav':
      return 'wav';
    case 'flac':
      return 'flac';
    case 'aiff':
    case 'aif':
      return 'aiff';
    default:
      return DEFAULT_AUDIO_FORMAT;
  }
}

export function formatQualitySummary(settings: AudioQualitySettings): string {
  const meta = getAudioFormatMeta(settings.format);
  if (meta.kind === 'lossy') {
    return `${meta.label} · ${settings.bitrateKbps} kbps`;
  }
  const srLabel = settings.sampleRateHz === 48000 ? '48 kHz' : '44.1 kHz';
  return `${meta.label} · ${settings.bitDepth}-bit / ${srLabel}`;
}

/**
 * Estimates source audio bitrate in kbps from file size and duration (for same-format bitrate preservation).
 */
export function estimateSourceBitrateKbps(fileSizeBytes: number, durationSec: number): number {
  if (!Number.isFinite(fileSizeBytes) || !Number.isFinite(durationSec) || fileSizeBytes <= 0 || durationSec <= 0) {
    return DEFAULT_LOSSY_BITRATE_KBPS;
  }
  const rawKbps = (fileSizeBytes * 8) / (durationSec * 1000);
  const clamped = Math.max(64, Math.min(320, Math.round(rawKbps)));
  const standardTiers = [64, 96, 112, 128, 160, 192, 224, 256, 320];
  for (const tier of standardTiers) {
    if (Math.abs(clamped - tier) <= tier * 0.1) {
      return tier;
    }
  }
  return clamped;
}

/**
 * Returns the encoder's effective mono bitrate ceiling in kbps when lower than 320 kbps, or null if uncapped.
 */
export function getMonoCodecBitrateCapKbps(format: AudioOutputFormatId): number | null {
  switch (format) {
    case 'ogg':
      return 240;
    case 'opus':
      return 256;
    case 'm4a':
    case 'm4r':
      return 150;
    default:
      return null;
  }
}

/**
 * Estimates the converted output file size before FFmpeg runs.
 */
export function estimateOutputFileSizeBytes(params: {
  durationSec: number;
  format: AudioOutputFormatId;
  bitrateKbps: number;
  bitDepth: AudioLosslessBitDepth;
  sampleRateHz: AudioLosslessSampleRateHz;
  channelMode?: AudioChannelMode;
}): number {
  const rawDuration = Number.isFinite(params.durationSec) && params.durationSec > 0 ? params.durationSec : 0;
  if (rawDuration <= 0) return 0;

  const duration = Math.max(AUDIO_LIMITS.minClipDurationSec, rawDuration);
  const channelMode: AudioChannelMode = params.channelMode ?? 'stereo';
  const meta = getAudioFormatMeta(params.format);

  if (meta.kind === 'lossy') {
    let effectiveKbps = params.bitrateKbps;
    if (channelMode === 'mono') {
      const monoCap = getMonoCodecBitrateCapKbps(params.format);
      if (monoCap !== null) {
        effectiveKbps = Math.min(effectiveKbps, monoCap);
      }
    } else if (params.format === 'm4a' || params.format === 'm4r') {
      // Native FFmpeg AAC encoder tops out around ~277 kbps for stereo 320k requests
      effectiveKbps = Math.min(effectiveKbps, 277);
    }

    const vbrFactor = params.format === 'ogg' ? 0.76 : 1;
    return Math.round(((effectiveKbps * 1000) / 8) * duration * vbrFactor);
  }

  const channels = channelMode === 'mono' ? 1 : 2;
  const bytesPerSample = params.bitDepth / 8;
  const pcmBytes = params.sampleRateHz * bytesPerSample * channels * duration;
  let ratio = 1;
  if (params.format === 'flac') {
    ratio = params.bitDepth === 24 ? 0.55 : 0.42;
  } else if (params.format === 'alac') {
    ratio = params.bitDepth === 24 ? 0.62 : 0.47;
  }
  return Math.round(pcmBytes * ratio);
}
