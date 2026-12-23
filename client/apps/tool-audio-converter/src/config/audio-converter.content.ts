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
  toolTitle: 'audio-converter.audioConverter.audioConverterAcklet',
  landing: {
    heroHeadlines: [
      {
        text: 'audio-converter.audioConverter.hiThereWhatDoYouWant',
        highlight: 'audio-converter.audioConverter.convertToday',
      },
      {
        text: 'audio-converter.audioConverter.yourAudioConvertedInSeconds',
        highlight: 'audio-converter.audioConverter.convertedInSeconds',
      },
      {
        text: 'audio-converter.audioConverter.switchFormatsCleanlyInOneClick',
        highlight: 'audio-converter.audioConverter.inOneClick',
      },
      {
        text: 'audio-converter.audioConverter.anyAudioFormatZeroUploads',
        highlight: 'audio-converter.audioConverter.zeroUploads',
      },
      {
        text: 'audio-converter.audioConverter.batchConvertTracksToMp3Wav',
        highlight: 'audio-converter.audioConverter.mp3WavFlacOpus',
      },
    ],
    subtext: 'audio-converter.audioConverter.worksWithMp3WavOggVorbis',
    selectButtonLabel: 'audio-converter.audioConverter.selectAudio',
    selectButtonAriaLabel: 'audio-converter.audioConverter.selectAudioFilesToConvert',
    popularLabel: 'audio-converter.audioConverter.popularConversions',
    popularAriaLabel: 'audio-converter.audioConverter.popularAudioFormatPresets',
    popularChipGroups: [
      [
        {
          id: 'mp3-192',
          label: 'audio-converter.audioConverter.toMp3192Kbps',
          title: 'audio-converter.audioConverter.convertAudioToMp3At192',
          payload: { format: 'mp3', bitrateKbps: 192 },
        },
        {
          id: 'wav-16',
          label: 'audio-converter.audioConverter.toWav16Bit',
          title: 'audio-converter.audioConverter.convertAudioToUncompressedWav',
          payload: { format: 'wav', bitDepth: 16, sampleRateHz: 44100 },
        },
        {
          id: 'flac-16',
          label: 'audio-converter.audioConverter.toFlacLossless',
          title: 'audio-converter.audioConverter.convertAudioToLosslessFlac',
          payload: { format: 'flac', bitDepth: 16, sampleRateHz: 44100 },
        },
        {
          id: 'ogg-vorbis',
          label: 'audio-converter.audioConverter.toOggVorbis',
          title: 'audio-converter.audioConverter.convertAudioToOggVorbis',
          payload: { format: 'ogg', bitrateKbps: 192 },
        },
        {
          id: 'opus-192',
          label: 'audio-converter.audioConverter.toOpus',
          title: 'audio-converter.audioConverter.convertAudioToCompactOpus',
          payload: { format: 'opus', bitrateKbps: 192 },
        },
        {
          id: 'm4a-aac',
          label: 'audio-converter.audioConverter.toM4aAac',
          title: 'audio-converter.audioConverter.convertAudioToM4aAac',
          payload: { format: 'm4a', bitrateKbps: 192 },
        },
      ],
      [
        {
          id: 'mp3-320',
          label: 'audio-converter.audioConverter.mp3320Kbps',
          title: 'audio-converter.audioConverter.maximumQualityMp3Export',
          payload: { format: 'mp3', bitrateKbps: 320 },
        },
        {
          id: 'mono-voice',
          label: 'audio-converter.audioConverter.monoVoiceMp3',
          title: 'audio-converter.audioConverter.downmixAudioToMonoMp3128',
          payload: { format: 'mp3', bitrateKbps: 128, channelMode: 'mono' },
        },
        {
          id: 'wav-24-48',
          label: 'audio-converter.audioConverter.wav24Bit48Khz',
          title: 'audio-converter.audioConverter.studio24Bit48KhzWav',
          payload: { format: 'wav', bitDepth: 24, sampleRateHz: 48000 },
        },
        {
          id: 'aiff-24',
          label: 'audio-converter.audioConverter.aiff24Bit',
          title: 'audio-converter.audioConverter.lossless24BitAiffExport',
          payload: { format: 'aiff', bitDepth: 24, sampleRateHz: 48000 },
        },
        {
          id: 'm4a-alac',
          label: 'audio-converter.audioConverter.m4aAlac',
          title: 'audio-converter.audioConverter.appleLosslessM4aExport',
          payload: { format: 'alac', bitDepth: 16, sampleRateHz: 44100 },
        },
        {
          id: 'flac-24',
          label: 'audio-converter.audioConverter.flac24Bit48Khz',
          title: 'audio-converter.audioConverter.highResolutionLosslessFlac',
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
