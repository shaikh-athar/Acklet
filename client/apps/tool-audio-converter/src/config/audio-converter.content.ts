// apps/tool-audio-converter/src/config/audio-converter.content.ts
import type { HeroLine } from '@acklet/tool-shell';
import type { AudioHeroPresetChip } from '@acklet/audio';

export interface AudioConverterContent {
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
    stageHeading: string;
    batchStageHeading: string;
    settingsHeading: string;
    convertEachFileLabel: string;
    applyToAllLabel: string;
    applyToAllFilesSuffix: string;
    convertToLabel: string;
    changeFileLabel: string;
    addFilesLabel: string;
    resetLabel: string;
    readyLabel: string;
    channelLabel: string;
    stereoLabel: string;
    monoLabel: string;
    keepMetadataLabel: string;
    estimatedSizeLabel: string;
    sameLossyWarning: string;
    convertButtonLabel: string;
    convertBatchLabelPrefix: string;
    batchLimitError: string;
    duplicateSingleErrorPrefix: string;
    duplicateMultiErrorSuffix: string;
    conversionFailedError: string;
  };
  output: {
    heading: string;
    batchHeading: string;
    subheading: string;
    batchSubheading: string;
    downloadLabel: string;
    downloadZipLabel: string;
    convertAgainLabel: string;
    startOverLabel: string;
    openInTrimmerLabel: string;
  };
}

export const AUDIO_CONVERTER_CONTENT: AudioConverterContent = {
  toolTitle: 'Audio Converter — Acklet',
  landing: {
    heroHeadlines: [
      {
        text: 'Hi there, what do you want to convert today?',
        highlight: 'convert today?',
      },
      {
        text: 'Your audio, converted in seconds.',
        highlight: 'converted in seconds.',
      },
      {
        text: 'Switch formats cleanly in one click.',
        highlight: 'in one click.',
      },
      {
        text: 'Any audio format. Zero uploads.',
        highlight: 'Zero uploads.',
      },
      {
        text: 'Batch convert tracks to MP3, WAV, FLAC & Opus.',
        highlight: 'MP3, WAV, FLAC & Opus.',
      },
    ],
    subtext: 'Works with MP3, WAV, OGG (Vorbis), M4A, AAC, FLAC, AIFF, Opus.',
    selectButtonLabel: 'Select Audio',
    selectButtonAriaLabel: 'Select audio files to convert',
    popularLabel: 'POPULAR CONVERSIONS',
    popularAriaLabel: 'Popular audio format presets',
    popularChipGroups: [
      [
        {
          id: 'mp3-192',
          label: 'To MP3 (192 kbps)',
          title: 'Convert audio to MP3 at 192 kbps',
          payload: { format: 'mp3', bitrateKbps: 192 },
        },
        {
          id: 'wav-16',
          label: 'To WAV (16-bit)',
          title: 'Convert audio to uncompressed WAV',
          payload: { format: 'wav', bitDepth: 16, sampleRateHz: 44100 },
        },
        {
          id: 'flac-16',
          label: 'To FLAC (Lossless)',
          title: 'Convert audio to lossless FLAC',
          payload: { format: 'flac', bitDepth: 16, sampleRateHz: 44100 },
        },
        {
          id: 'ogg-vorbis',
          label: 'To OGG (Vorbis)',
          title: 'Convert audio to OGG (Vorbis)',
          payload: { format: 'ogg', bitrateKbps: 192 },
        },
        {
          id: 'opus-192',
          label: 'To Opus',
          title: 'Convert audio to compact Opus',
          payload: { format: 'opus', bitrateKbps: 192 },
        },
        {
          id: 'm4a-aac',
          label: 'To M4A (AAC)',
          title: 'Convert audio to M4A AAC',
          payload: { format: 'm4a', bitrateKbps: 192 },
        },
      ],
      [
        {
          id: 'mp3-320',
          label: 'MP3 (320 kbps)',
          title: 'Maximum quality MP3 export',
          payload: { format: 'mp3', bitrateKbps: 320 },
        },
        {
          id: 'mono-voice',
          label: 'Mono Voice MP3',
          title: 'Downmix audio to mono MP3 (128 kbps)',
          payload: { format: 'mp3', bitrateKbps: 128, channelMode: 'mono' },
        },
        {
          id: 'wav-24-48',
          label: 'WAV (24-bit / 48 kHz)',
          title: 'Studio 24-bit / 48 kHz WAV',
          payload: { format: 'wav', bitDepth: 24, sampleRateHz: 48000 },
        },
        {
          id: 'aiff-24',
          label: 'AIFF (24-bit)',
          title: 'Lossless 24-bit AIFF export',
          payload: { format: 'aiff', bitDepth: 24, sampleRateHz: 48000 },
        },
        {
          id: 'm4a-alac',
          label: 'M4A (ALAC)',
          title: 'Apple Lossless M4A export',
          payload: { format: 'alac', bitDepth: 16, sampleRateHz: 44100 },
        },
        {
          id: 'flac-24',
          label: 'FLAC (24-bit / 48 kHz)',
          title: 'High-resolution lossless FLAC',
          payload: { format: 'flac', bitDepth: 24, sampleRateHz: 48000 },
        },
      ],
    ],
  },
  input: {
    backLabel: 'Back',
    stageHeading: 'Selected Audio',
    batchStageHeading: 'Batch Queue',
    settingsHeading: 'Conversion Settings',
    convertEachFileLabel: 'CONVERT EACH FILE',
    applyToAllLabel: 'Apply to all',
    applyToAllFilesSuffix: 'files',
    convertToLabel: 'Convert to',
    changeFileLabel: 'Replace file',
    addFilesLabel: 'Add files',
    resetLabel: 'Reset',
    readyLabel: 'Ready',
    channelLabel: 'Channels',
    stereoLabel: 'Stereo',
    monoLabel: 'Mono',
    keepMetadataLabel: 'Keep metadata',
    estimatedSizeLabel: 'Estimated size',
    sameLossyWarning: 'Same-format lossy conversion re-encodes the audio and may reduce sound quality.',
    convertButtonLabel: 'Convert',
    convertBatchLabelPrefix: 'Convert All',
    batchLimitError: 'Batch queue supports up to 20 files at once.',
    duplicateSingleErrorPrefix: 'Duplicate skipped:',
    duplicateMultiErrorSuffix: 'duplicate files already in queue were skipped.',
    conversionFailedError: 'Failed to convert audio. Please try another target format.',
  },
  output: {
    heading: 'Your converted audio is ready',
    batchHeading: 'Your batch conversion is ready',
    subheading: 'Converted locally in your browser with zero uploads.',
    batchSubheading: 'Download individual files below or save all converted tracks as a ZIP.',
    downloadLabel: 'Download',
    downloadZipLabel: 'Download ZIP',
    convertAgainLabel: 'Convert again',
    startOverLabel: 'Start over',
    openInTrimmerLabel: 'Open in Trimmer',
  },
};
