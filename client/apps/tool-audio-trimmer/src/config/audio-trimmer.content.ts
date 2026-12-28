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
  toolTitle: 'audio-trimmer.audioTrimmer.audioTrimmerAcklet',
  landing: {
    heroHeadlines: [
      {
        text: 'audio-trimmer.audioTrimmer.yourAudioTrimmedCleanlyInSeconds',
        highlight: 'audio-trimmer.audioTrimmer.trimmedCleanlyInSeconds',
      },
      {
        text: 'audio-trimmer.audioTrimmer.cutClipsWithPrecisionZeroUploads',
        highlight: 'audio-trimmer.audioTrimmer.zeroUploads',
      },
      {
        text: 'audio-trimmer.audioTrimmer.waveformHandlesFades30sRingtones',
        highlight: 'audio-trimmer.audioTrimmer.k30sRingtones',
      },
      {
        text: 'audio-trimmer.audioTrimmer.editExportMp3WavFlacM4a',
        highlight: 'audio-trimmer.audioTrimmer.mp3WavFlacM4a',
      },
    ],
    subtext: 'audio-trimmer.audioTrimmer.worksWithMp3WavOggVorbis',
    selectButtonLabel: 'audio-trimmer.audioTrimmer.selectAudio',
    selectButtonAriaLabel: 'audio-trimmer.audioTrimmer.selectAnAudioFileToTrim',
    popularLabel: 'audio-trimmer.audioTrimmer.popularTrims',
    popularAriaLabel: 'audio-trimmer.audioTrimmer.popularAudioTrimPresets',
    popularChipGroups: [
      [
        {
          id: 'trim-clip',
          label: 'audio-trimmer.audioTrimmer.trimAClip',
          title: 'audio-trimmer.audioTrimmer.trimAudioCleanlyUsingWaveformHandles',
          payload: {},
        },
        {
          id: 'ringtone-android',
          label: 'audio-trimmer.audioTrimmer.ringtone30sMp3',
          title: 'audio-trimmer.audioTrimmer.capClipTo30SecondsAs',
          payload: { ringtoneMode: true, ringtonePlatform: 'android', format: 'mp3', bitrateKbps: 128 },
        },
        {
          id: 'ringtone-iphone',
          label: 'audio-trimmer.audioTrimmer.ringtone30sM4r',
          title: 'audio-trimmer.audioTrimmer.capClipTo30SecondsFor',
          payload: { ringtoneMode: true, ringtonePlatform: 'iphone', format: 'm4r', bitrateKbps: 128 },
        },
        {
          id: 'fade-clip',
          label: 'audio-trimmer.audioTrimmer.fadeInOut',
          title: 'audio-trimmer.audioTrimmer.applySmoothFadeInAndFade',
          payload: { fadeIn: true, fadeOut: true },
        },
        {
          id: 'wav-cut',
          label: 'audio-trimmer.audioTrimmer.wavCutLossless',
          title: 'audio-trimmer.audioTrimmer.trimAndExportUncompressedWav',
          payload: { format: 'wav', bitDepth: 16, sampleRateHz: 44100 },
        },
        {
          id: 'flac-cut',
          label: 'audio-trimmer.audioTrimmer.flacCutLossless',
          title: 'audio-trimmer.audioTrimmer.trimAndExportLosslessFlac',
          payload: { format: 'flac', bitDepth: 16, sampleRateHz: 44100 },
        },
      ],
      [
        {
          id: 'normalize-trim',
          label: 'audio-trimmer.audioTrimmer.normalizeTrim',
          title: 'audio-trimmer.audioTrimmer.balanceLoudnessAutomaticallyWhileTrimmin',
          payload: { normalize: true },
        },
        {
          id: 'trim-silence',
          label: 'audio-trimmer.audioTrimmer.trimSilence',
          title: 'audio-trimmer.audioTrimmer.automaticallyStripSilenceAtStartEnd',
          payload: { trimSilence: true },
        },
        {
          id: 'podcast-intro',
          label: 'audio-trimmer.audioTrimmer.podcastIntroMp3192k',
          title: 'audio-trimmer.audioTrimmer.exportPodcastClipAs192Kbps',
          payload: { format: 'mp3', bitrateKbps: 192, fadeIn: true, fadeOut: true },
        },
        {
          id: 'voice-note',
          label: 'audio-trimmer.audioTrimmer.voiceNoteCleanup',
          title: 'audio-trimmer.audioTrimmer.trimSilenceNormalizeVoiceRecording',
          payload: { trimSilence: true, normalize: true, format: 'mp3', bitrateKbps: 128 },
        },
        {
          id: 'opus-clip',
          label: 'audio-trimmer.audioTrimmer.compactOpusClip',
          title: 'audio-trimmer.audioTrimmer.exportTrimmedAudioToOpus',
          payload: { format: 'opus', bitrateKbps: 128 },
        },
        {
          id: 'm4a-clip',
          label: 'audio-trimmer.audioTrimmer.m4aAacClip',
          title: 'audio-trimmer.audioTrimmer.exportTrimmedAudioAsM4aAac',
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
        label: 'audio-trimmer.audioTrimmer.trimmedClip',
        description: 'audio-trimmer.audioTrimmer.selectedClipTrimmed',
        icon: 'scissors',
      },
      {
        id: 'full',
        label: 'audio-trimmer.audioTrimmer.fullFile',
        description: 'audio-trimmer.audioTrimmer.entireSourceAudioFull',
        icon: 'music',
      },
    ],
  },
};
