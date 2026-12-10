// apps/tool-audio-trimmer/src/config/audio-trimmer.content.ts
import type { HeroLine } from '@acklet/tool-shell';
import type { AudioDownloadOption, AudioHeroPresetChip } from '@acklet/audio';

export interface AudioTrimmerContent {
  toolTitle: string;
  landing: {
    heroHeadlines: HeroLine[];
    subtext: string;
    selectButtonLabel: string;
    selectButtonAriaLabel: string;
    popularLabel: string;
    popularAriaLabel: string;
    popularChipGroups: AudioHeroPresetChip[][];
  };
  input: {
    backLabel: string;
    changeFileLabel: string;
    resetLabel: string;
    setInLabel: string;
    setOutLabel: string;
    undoLabel: string;
    redoLabel: string;
    snapLabel: string;
    playLabel: string;
    pauseLabel: string;
    playSelectionLabel: string;
    pauseSelectionLabel: string;
    loopLabel: string;
    ringtoneLabel: string;
    ringtoneAndroidLabel: string;
    ringtoneIphoneLabel: string;
    startLabel: string;
    endLabel: string;
    selectedDurationLabel: string;
    fadeInLabel: string;
    fadeOutLabel: string;
    normalizeLabel: string;
    trimSilenceLabel: string;
    gainLabel: string;
    exportButtonLabel: string;
    waveformLoadingText: string;
    startBeforeEndError: string;
    invalidTrimRangeError: string;
    fadeRangeHintIn: string;
    fadeRangeHintOut: string;
  };
  output: {
    heading: string;
    subheading: string;
    downloadLabel: string;
    trimAgainLabel: string;
    startOverLabel: string;
    openInConverterLabel: string;
    downloadOptions: readonly AudioDownloadOption[];
  };
}

export const AUDIO_TRIMMER_CONTENT: AudioTrimmerContent = {
  toolTitle: 'Audio Trimmer — Acklet',
  landing: {
    heroHeadlines: [
      {
        text: 'Your audio, trimmed cleanly in seconds.',
        highlight: 'trimmed cleanly in seconds.',
      },
      {
        text: 'Cut clips with precision. Zero uploads.',
        highlight: 'Zero uploads.',
      },
      {
        text: 'Waveform handles, fades & 30s ringtones.',
        highlight: '30s ringtones.',
      },
      {
        text: 'Edit & export MP3, WAV, FLAC, M4A locally.',
        highlight: 'MP3, WAV, FLAC, M4A',
      },
    ],
    subtext: 'Works with MP3, WAV, OGG (Vorbis), M4A, AAC, FLAC, AIFF, Opus.',
    selectButtonLabel: 'Select Audio',
    selectButtonAriaLabel: 'Select an audio file to trim',
    popularLabel: 'POPULAR TRIMS',
    popularAriaLabel: 'Popular audio trim presets',
    popularChipGroups: [
      [
        {
          id: 'trim-clip',
          label: 'Trim a clip',
          title: 'Trim audio cleanly using waveform handles',
          payload: {},
        },
        {
          id: 'ringtone-android',
          label: 'Ringtone (30s · MP3)',
          title: 'Cap clip to 30 seconds as MP3 128 kbps',
          payload: { ringtoneMode: true, ringtonePlatform: 'android', format: 'mp3', bitrateKbps: 128 },
        },
        {
          id: 'ringtone-iphone',
          label: 'Ringtone (30s · M4R)',
          title: 'Cap clip to 30 seconds for iPhone (.m4r)',
          payload: { ringtoneMode: true, ringtonePlatform: 'iphone', format: 'm4r', bitrateKbps: 128 },
        },
        {
          id: 'fade-clip',
          label: 'Fade in & out',
          title: 'Apply smooth fade-in and fade-out edges',
          payload: { fadeIn: true, fadeOut: true },
        },
        {
          id: 'wav-cut',
          label: 'WAV cut (Lossless)',
          title: 'Trim and export uncompressed WAV',
          payload: { format: 'wav', bitDepth: 16, sampleRateHz: 44100 },
        },
        {
          id: 'flac-cut',
          label: 'FLAC cut (Lossless)',
          title: 'Trim and export lossless FLAC',
          payload: { format: 'flac', bitDepth: 16, sampleRateHz: 44100 },
        },
      ],
      [
        {
          id: 'normalize-trim',
          label: 'Normalize & trim',
          title: 'Balance loudness automatically while trimming',
          payload: { normalize: true },
        },
        {
          id: 'trim-silence',
          label: 'Trim silence',
          title: 'Automatically strip silence at start & end',
          payload: { trimSilence: true },
        },
        {
          id: 'podcast-intro',
          label: 'Podcast intro (MP3 192k)',
          title: 'Export podcast clip as 192 kbps MP3',
          payload: { format: 'mp3', bitrateKbps: 192, fadeIn: true, fadeOut: true },
        },
        {
          id: 'voice-note',
          label: 'Voice note cleanup',
          title: 'Trim silence & normalize voice recording',
          payload: { trimSilence: true, normalize: true, format: 'mp3', bitrateKbps: 128 },
        },
        {
          id: 'opus-clip',
          label: 'Compact Opus clip',
          title: 'Export trimmed audio to Opus',
          payload: { format: 'opus', bitrateKbps: 128 },
        },
        {
          id: 'm4a-clip',
          label: 'M4A (AAC) clip',
          title: 'Export trimmed audio as M4A AAC',
          payload: { format: 'm4a', bitrateKbps: 192 },
        },
      ],
    ],
  },
  input: {
    backLabel: 'Back',
    changeFileLabel: 'Replace file',
    resetLabel: 'Reset',
    setInLabel: 'Set In (I)',
    setOutLabel: 'Set Out (O)',
    undoLabel: 'Undo',
    redoLabel: 'Redo',
    snapLabel: 'Snap zero-crossing',
    playLabel: 'Play',
    pauseLabel: 'Pause',
    playSelectionLabel: 'Play selection',
    pauseSelectionLabel: 'Pause selection',
    loopLabel: 'Loop',
    ringtoneLabel: 'Ringtone (30s)',
    ringtoneAndroidLabel: 'Android (MP3 128 kbps)',
    ringtoneIphoneLabel: 'iPhone (M4R)',
    startLabel: 'Start (mm:ss.ms)',
    endLabel: 'End (mm:ss.ms)',
    selectedDurationLabel: 'Selected duration',
    fadeInLabel: 'Fade in',
    fadeOutLabel: 'Fade out',
    normalizeLabel: 'Normalize',
    trimSilenceLabel: 'Trim silence',
    gainLabel: 'Gain',
    exportButtonLabel: 'Trim & Export',
    waveformLoadingText: 'Rendering waveform...',
    startBeforeEndError: 'Start time must be earlier than end time.',
    invalidTrimRangeError: 'Select a valid trim range where start is earlier than end.',
    fadeRangeHintIn: 'Fade in duration (0.1–10s)',
    fadeRangeHintOut: 'Fade out duration (0.1–10s)',
  },
  output: {
    heading: 'Your trimmed audio is ready',
    subheading: 'Processed privately in your browser with zero server uploads.',
    downloadLabel: 'Download',
    trimAgainLabel: 'Trim again',
    startOverLabel: 'Start over',
    openInConverterLabel: 'Open in Converter',
    downloadOptions: [
      {
        id: 'trimmed',
        label: 'Trimmed clip',
        description: 'Selected clip (_trimmed)',
        icon: 'scissors',
      },
      {
        id: 'full',
        label: 'Full file',
        description: 'Entire source audio (_full)',
        icon: 'music',
      },
    ],
  },
};
