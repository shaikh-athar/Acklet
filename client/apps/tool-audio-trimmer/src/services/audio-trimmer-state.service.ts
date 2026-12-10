// apps/tool-audio-trimmer/src/services/audio-trimmer-state.service.ts
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { downloadBlob } from '@acklet/shared';
import {
  AUDIO_LIMITS,
  AudioFfmpegService,
  AudioFileStoreService,
  AudioHeroPresetChip,
  AudioJobCancelledError,
  AudioLosslessBitDepth,
  AudioLosslessSampleRateHz,
  AudioLossyBitrateKbps,
  AudioOutputFormatId,
  AudioProcessResult,
  DEFAULT_AUDIO_EFFECTS,
  DEFAULT_AUDIO_FORMAT,
  DEFAULT_LOSSLESS_BIT_DEPTH,
  DEFAULT_LOSSLESS_SAMPLE_RATE_HZ,
  DEFAULT_LOSSY_BITRATE_KBPS,
  RingtonePlatform,
  TrimHistoryState,
  ValidatedAudioFile,
  applyRingtoneTrimRange,
  clampTrimRange,
  createTrimHistory,
  estimateSourceBitrateKbps,
  findNearestZeroCrossing,
  formatTimeMmSsMs,
  getAudioFormatMeta,
  inferOutputFormatFromExtension,
  navigateToAudioScreen,
  navigateToSiblingAudioInput,
  pushTrimHistory,
  redoTrimHistory,
  undoTrimHistory,
} from '@acklet/audio';

export const ZOOM_STEPS = [0, 25, 50, 100, 150, 250] as const;

@Injectable({
  providedIn: 'root',
})
export class AudioTrimmerStateService {
  private readonly store = inject(AudioFileStoreService);
  private readonly ffmpeg = inject(AudioFfmpegService);

  readonly loadedAudio = signal<ValidatedAudioFile | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly trimError = signal<string | null>(null);
  readonly startFieldError = signal<string | null>(null);
  readonly endFieldError = signal<string | null>(null);

  readonly hasValidationError = computed(() =>
    Boolean(this.startFieldError() || this.endFieldError() || this.trimError())
  );

  readonly trimStartSec = signal<number>(0);
  readonly trimEndSec = signal<number>(0);
  readonly startInputText = signal<string>('00:00.00');
  readonly endInputText = signal<string>('00:00.00');
  readonly trimHistory = signal<TrimHistoryState>(createTrimHistory({ start: 0, end: 0 }));

  readonly snapZeroCrossing = signal<boolean>(true);
  readonly loopSelection = signal<boolean>(false);
  readonly zoomPxPerSec = signal<number>(0);

  readonly outputFormat = signal<AudioOutputFormatId>(DEFAULT_AUDIO_FORMAT);
  readonly bitrateKbps = signal<AudioLossyBitrateKbps>(DEFAULT_LOSSY_BITRATE_KBPS);
  readonly keepOriginalBitrate = signal<boolean>(true);
  readonly bitDepth = signal<AudioLosslessBitDepth>(DEFAULT_LOSSLESS_BIT_DEPTH);
  readonly sampleRateHz = signal<AudioLosslessSampleRateHz>(DEFAULT_LOSSLESS_SAMPLE_RATE_HZ);

  // Ringtone preset
  readonly pendingRingtoneMode = signal<boolean>(false);
  readonly selectedChipId = signal<string | null>(null);
  private pendingPresetFormat = false;
  readonly isRingtoneActive = signal<boolean>(false);
  readonly ringtonePlatform = signal<RingtonePlatform>('android');

  // Audio effects
  readonly fadeInEnabled = signal<boolean>(DEFAULT_AUDIO_EFFECTS.fadeInEnabled);
  readonly fadeInSec = signal<number>(DEFAULT_AUDIO_EFFECTS.fadeInSec);
  readonly fadeInInputText = signal<string>(String(DEFAULT_AUDIO_EFFECTS.fadeInSec));
  readonly fadeOutEnabled = signal<boolean>(DEFAULT_AUDIO_EFFECTS.fadeOutEnabled);
  readonly fadeOutSec = signal<number>(DEFAULT_AUDIO_EFFECTS.fadeOutSec);
  readonly fadeOutInputText = signal<string>(String(DEFAULT_AUDIO_EFFECTS.fadeOutSec));
  readonly normalizeVolume = signal<boolean>(DEFAULT_AUDIO_EFFECTS.normalizeVolume);
  readonly gainDb = signal<number>(DEFAULT_AUDIO_EFFECTS.gainDb);
  readonly trimSilence = signal<boolean>(DEFAULT_AUDIO_EFFECTS.trimSilence);

  readonly isProcessing = signal<boolean>(false);
  readonly isPreparingAlternate = signal<boolean>(false);
  readonly progressPercent = signal<number>(0);
  readonly progressLabel = signal<string>('');

  readonly exportResult = signal<AudioProcessResult | null>(null);
  readonly previewUrl = signal<string | null>(null);
  readonly downloaded = signal<boolean>(false);
  readonly memoryFreed = signal<boolean>(false);

  readonly selectedDurationSec = computed(() =>
    Math.round(Math.max(0, this.trimEndSec() - this.trimStartSec()) * 1000) / 1000
  );
  readonly canUndo = computed(() => this.trimHistory().past.length > 0);
  readonly canRedo = computed(() => this.trimHistory().future.length > 0);
  readonly hasSameLossySource = computed(() => {
    const audio = this.loadedAudio();
    const targetFmt = this.outputFormat();
    if (!audio || getAudioFormatMeta(targetFmt).kind !== 'lossy') return false;
    return inferOutputFormatFromExtension(audio.extension) === targetFmt;
  });
  readonly sourceBitrateHint = computed<string | null>(() => {
    const audio = this.loadedAudio();
    if (!audio || !this.hasSameLossySource()) return null;
    return `${estimateSourceBitrateKbps(audio.file.size, audio.durationSec)} kbps`;
  });

  private cleanupTimer: ReturnType<typeof setTimeout> | null = null;

  applyPreset(chip: AudioHeroPresetChip): void {
    this.selectedChipId.set(chip.id);
    const p = chip.payload;
    if (p.ringtoneMode) {
      this.pendingRingtoneMode.set(true);
      this.ringtonePlatform.set(p.ringtonePlatform ?? 'android');
    } else {
      this.pendingRingtoneMode.set(false);
    }
    if (p.format) {
      this.outputFormat.set(p.format);
      this.pendingPresetFormat = true;
    } else {
      this.pendingPresetFormat = false;
    }
    if (p.bitrateKbps) {
      this.bitrateKbps.set(p.bitrateKbps);
      this.keepOriginalBitrate.set(false);
    }
    if (p.bitDepth) this.bitDepth.set(p.bitDepth);
    if (p.sampleRateHz) this.sampleRateHz.set(p.sampleRateHz);
    if (p.fadeIn !== undefined) this.fadeInEnabled.set(p.fadeIn);
    if (p.fadeOut !== undefined) this.fadeOutEnabled.set(p.fadeOut);
    if (p.normalize !== undefined) this.normalizeVolume.set(p.normalize);
    if (p.trimSilence !== undefined) this.trimSilence.set(p.trimSilence);
  }

  async loadFile(file: File): Promise<boolean> {
    if (this.isProcessing()) return false;
    this.errorMessage.set(null);
    this.trimError.set(null);
    this.startFieldError.set(null);
    this.endFieldError.set(null);

    const outcome = await this.store.inspectAndStoreFile(file);
    if (!outcome.ok) {
      this.errorMessage.set(outcome.error);
      return false;
    }

    this.revokePreviewUrl();
    this.exportResult.set(null);
    this.downloaded.set(false);
    this.memoryFreed.set(false);

    const audio = outcome.data;
    this.loadedAudio.set(audio);
    this.zoomPxPerSec.set(0);

    // Apply Ringtone mode if user entered via the "Ringtone (30 sec)" option card
    const useRingtone = this.pendingRingtoneMode() || this.isRingtoneActive();
    this.pendingRingtoneMode.set(false);

    if (useRingtone) {
      this.pendingPresetFormat = false;
      this.activateRingtoneSettings();
      const range = applyRingtoneTrimRange(
        0,
        audio.durationSec,
        audio.durationSec,
        AUDIO_LIMITS.ringtoneMaxDurationSec,
        AUDIO_LIMITS.minClipDurationSec
      );
      this.setTrimRange(range.start, range.end, true, false);
      this.trimHistory.set(createTrimHistory(range));
    } else {
      // Preserve explicit preset chip format if user launched via a preset chip; otherwise default to source format
      if (this.pendingPresetFormat) {
        this.pendingPresetFormat = false;
      } else {
        this.outputFormat.set(inferOutputFormatFromExtension(audio.extension));
        this.bitrateKbps.set(this.store.sessionBitrateKbps());
        this.bitDepth.set(this.store.sessionBitDepth());
        this.sampleRateHz.set(this.store.sessionSampleRateHz());
      }

      const range = clampTrimRange(
        0,
        audio.durationSec,
        audio.durationSec,
        AUDIO_LIMITS.minClipDurationSec
      );
      this.setTrimRange(range.start, range.end, true, false);
      this.trimHistory.set(createTrimHistory(range));
    }
    return true;
  }

  snapPoint(timeSec: number): number {
    if (!this.snapZeroCrossing()) return timeSec;
    const buf = this.store.decodedBuffer();
    if (!buf || buf.numberOfChannels === 0) return timeSec;
    return findNearestZeroCrossing(buf.getChannelData(0), buf.sampleRate, timeSec, 20);
  }

  setTrimRange(
    startSec: number,
    endSec: number,
    syncInputs = true,
    recordHistory = true,
    applySnap = false
  ): void {
    const audio = this.loadedAudio();
    if (!audio) return;

    const rawStart = applySnap
      ? startSec <= 0.025
        ? 0
        : this.snapPoint(startSec)
      : startSec;
    const rawEnd = applySnap
      ? endSec >= audio.durationSec - 0.025
        ? audio.durationSec
        : this.snapPoint(endSec)
      : endSec;

    const clamped = clampTrimRange(
      rawStart,
      rawEnd,
      audio.durationSec,
      AUDIO_LIMITS.minClipDurationSec
    );
    this.trimStartSec.set(clamped.start);
    this.trimEndSec.set(clamped.end);
    if (syncInputs) {
      this.startInputText.set(formatTimeMmSsMs(clamped.start));
      this.endInputText.set(formatTimeMmSsMs(clamped.end));
      this.startFieldError.set(null);
      this.endFieldError.set(null);
    }
    if (recordHistory) {
      this.trimHistory.update((h) => pushTrimHistory(h, clamped));
    }
  }

  pushManualDragSnapshot(startBeforeDrag: { start: number; end: number }): void {
    this.trimHistory.update((h) => ({ ...h, present: startBeforeDrag }));
  }

  undo(): boolean {
    if (!this.canUndo() || this.isProcessing()) return false;
    const next = undoTrimHistory(this.trimHistory());
    this.trimHistory.set(next);
    this.trimError.set(null);
    this.isRingtoneActive.set(false);
    this.setTrimRange(next.present.start, next.present.end, true, false);
    return true;
  }

  redo(): boolean {
    if (!this.canRedo() || this.isProcessing()) return false;
    const next = redoTrimHistory(this.trimHistory());
    this.trimHistory.set(next);
    this.trimError.set(null);
    this.isRingtoneActive.set(false);
    this.setTrimRange(next.present.start, next.present.end, true, false);
    return true;
  }

  toggleRingtoneMode(): void {
    if (this.isProcessing()) return;
    if (this.isRingtoneActive()) {
      this.isRingtoneActive.set(false);
      const audio = this.loadedAudio();
      if (audio) {
        this.outputFormat.set(inferOutputFormatFromExtension(audio.extension));
      }
      return;
    }

    this.activateRingtoneSettings();
    const audio = this.loadedAudio();
    if (audio) {
      const range = applyRingtoneTrimRange(
        this.trimStartSec(),
        this.trimEndSec(),
        audio.durationSec,
        AUDIO_LIMITS.ringtoneMaxDurationSec,
        AUDIO_LIMITS.minClipDurationSec
      );
      this.trimError.set(null);
      this.setTrimRange(range.start, range.end, true, true);
    }
  }

  setRingtonePlatform(platform: RingtonePlatform): void {
    this.ringtonePlatform.set(platform);
    this.outputFormat.set(platform === 'iphone' ? 'm4r' : 'mp3');
    this.bitrateKbps.set(128);
  }

  private activateRingtoneSettings(): void {
    this.isRingtoneActive.set(true);
    this.outputFormat.set(this.ringtonePlatform() === 'iphone' ? 'm4r' : 'mp3');
    this.bitrateKbps.set(128);
  }

  getActiveFormatAndEffects() {
    const audio = this.loadedAudio();
    const effectiveBitrate =
      audio &&
      !this.isRingtoneActive() &&
      this.keepOriginalBitrate() &&
      getAudioFormatMeta(this.outputFormat()).kind === 'lossy' &&
      inferOutputFormatFromExtension(audio.extension) === this.outputFormat()
        ? estimateSourceBitrateKbps(audio.file.size, audio.durationSec)
        : this.bitrateKbps();

    return {
      outputFormat: this.outputFormat(),
      bitrateKbps: effectiveBitrate,
      sessionBitrateKbps: this.bitrateKbps(),
      bitDepth: this.bitDepth(),
      sampleRateHz: this.sampleRateHz(),
      effects: {
        fadeInEnabled: this.fadeInEnabled(),
        fadeInSec: this.fadeInSec(),
        fadeOutEnabled: this.fadeOutEnabled(),
        fadeOutSec: this.fadeOutSec(),
        normalizeVolume: this.normalizeVolume(),
        gainDb: this.gainDb(),
        trimSilence: this.trimSilence(),
      },
    };
  }

  async trimAndExport(router: Router | null): Promise<void> {
    const audio = this.loadedAudio();
    if (!audio || this.isProcessing()) return;

    const start = this.trimStartSec();
    const end = this.trimEndSec();
    const selectedDur = this.selectedDurationSec();
    if (
      this.hasValidationError() ||
      start >= end ||
      selectedDur < AUDIO_LIMITS.minClipDurationSec
    ) {
      if (!this.hasValidationError()) {
        this.trimError.set('Select a valid trim range where start is earlier than end.');
      }
      return;
    }

    const active = this.getActiveFormatAndEffects();
    this.store.rememberSessionSettings({
      format: active.outputFormat,
      bitrateKbps: active.sessionBitrateKbps,
      bitDepth: active.bitDepth,
      sampleRateHz: active.sampleRateHz,
    });

    this.errorMessage.set(null);
    this.trimError.set(null);
    this.startFieldError.set(null);
    this.endFieldError.set(null);
    this.isProcessing.set(true);
    this.progressPercent.set(4);
    this.progressLabel.set('Loading local audio engine...');

    try {
      const result = await this.ffmpeg.processAudio(
        {
          file: audio.file,
          inputExtension: audio.extension,
          outputFormat: active.outputFormat,
          bitrateKbps: active.bitrateKbps,
          bitDepth: active.bitDepth,
          sampleRateHz: active.sampleRateHz,
          filenameSuffix: '_trimmed',
          trim: { startSec: start, endSec: end },
          effects: active.effects,
        },
        audio.durationSec,
        (pct, label) => {
          this.progressPercent.set(pct);
          this.progressLabel.set(label);
        }
      );

      this.revokePreviewUrl();
      this.exportResult.set(result);
      this.previewUrl.set(URL.createObjectURL(result.previewBlob ?? result.blob));
      this.downloaded.set(false);
      this.memoryFreed.set(false);

      navigateToAudioScreen(router, 'audio-trimmer', 'output');
    } catch (err) {
      if (err instanceof AudioJobCancelledError) {
        this.errorMessage.set(null);
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Failed to trim audio. Please try again or pick another format.';
        this.errorMessage.set(msg);
      }
    } finally {
      this.isProcessing.set(false);
      this.progressPercent.set(0);
      this.progressLabel.set('');
    }
  }

  cancelProcessing(): void {
    if (!this.isProcessing()) return;
    this.progressLabel.set('Cancelling...');
    this.ffmpeg.cancelCurrentJob();
  }

  downloadTrimmed(): void {
    const res = this.exportResult();
    if (!res) return;
    downloadBlob(res.blob, res.filename);
  }

  renameOutputFilename(nextFilename: string): void {
    const res = this.exportResult();
    if (!res) return;
    this.exportResult.set({ ...res, filename: nextFilename });
  }

  async downloadFullFile(): Promise<void> {
    const audio = this.loadedAudio();
    if (!audio || this.isPreparingAlternate()) return;

    this.isPreparingAlternate.set(true);
    try {
      const active = this.getActiveFormatAndEffects();
      const fullResult = await this.ffmpeg.processAudio(
        {
          file: audio.file,
          inputExtension: audio.extension,
          outputFormat: active.outputFormat,
          bitrateKbps: active.bitrateKbps,
          bitDepth: active.bitDepth,
          sampleRateHz: active.sampleRateHz,
          filenameSuffix: '_full',
          effects: active.effects,
          keepOriginalBitrate: this.isRingtoneActive() ? false : this.keepOriginalBitrate(),
        },
        audio.durationSec
      );
      downloadBlob(fullResult.blob, fullResult.filename);
    } catch (err) {
      const msg =
        err instanceof Error && err.message ? err.message : 'Failed to prepare full file download.';
      this.errorMessage.set(msg);
    } finally {
      this.isPreparingAlternate.set(false);
    }
  }

  trimAgain(router: Router | null): void {
    this.clearCleanupTimer();
    this.cleanupOutputOnly();
    this.ffmpeg.releaseWorkerMemory();
    navigateToAudioScreen(router, 'audio-trimmer', 'input');
  }

  openOutputInConverter(router: Router | null): void {
    const res = this.exportResult();
    if (!res) return;
    this.clearCleanupTimer();
    const file = new File([res.blob], res.filename, { type: res.blob.type });
    this.store.setHandoffFile(file);
    this.cleanupOutputOnly();
    navigateToSiblingAudioInput(router, 'audio-converter');
  }

  startOver(router: Router | null): void {
    this.resetAllState();
    navigateToAudioScreen(router, 'audio-trimmer', '');
  }

  startOverToInput(router: Router | null): void {
    this.startOver(router);
  }

  resetAllState(): void {
    this.clearCleanupTimer();
    this.cleanupOutputOnly();
    this.store.clearCurrentFile();
    this.store.resetSessionSettings();
    this.ffmpeg.releaseWorkerMemory();

    this.loadedAudio.set(null);
    this.errorMessage.set(null);
    this.trimError.set(null);
    this.startFieldError.set(null);
    this.endFieldError.set(null);
    this.outputFormat.set(DEFAULT_AUDIO_FORMAT);
    this.bitrateKbps.set(DEFAULT_LOSSY_BITRATE_KBPS);
    this.bitDepth.set(DEFAULT_LOSSLESS_BIT_DEPTH);
    this.sampleRateHz.set(DEFAULT_LOSSLESS_SAMPLE_RATE_HZ);
    this.ringtonePlatform.set('android');
    this.trimStartSec.set(0);
    this.trimEndSec.set(0);
    this.startInputText.set('00:00.00');
    this.endInputText.set('00:00.00');
    this.trimHistory.set(createTrimHistory({ start: 0, end: 0 }));
    this.zoomPxPerSec.set(0);
    this.snapZeroCrossing.set(true);
    this.loopSelection.set(false);
    this.isRingtoneActive.set(false);
    this.fadeInEnabled.set(DEFAULT_AUDIO_EFFECTS.fadeInEnabled);
    this.fadeInSec.set(DEFAULT_AUDIO_EFFECTS.fadeInSec);
    this.fadeInInputText.set(String(DEFAULT_AUDIO_EFFECTS.fadeInSec));
    this.fadeOutEnabled.set(DEFAULT_AUDIO_EFFECTS.fadeOutEnabled);
    this.fadeOutSec.set(DEFAULT_AUDIO_EFFECTS.fadeOutSec);
    this.fadeOutInputText.set(String(DEFAULT_AUDIO_EFFECTS.fadeOutSec));
    this.normalizeVolume.set(DEFAULT_AUDIO_EFFECTS.normalizeVolume);
    this.gainDb.set(DEFAULT_AUDIO_EFFECTS.gainDb);
    this.trimSilence.set(DEFAULT_AUDIO_EFFECTS.trimSilence);
    this.selectedChipId.set(null);
    this.keepOriginalBitrate.set(true);
    this.pendingRingtoneMode.set(false);
    this.pendingPresetFormat = false;
    this.isProcessing.set(false);
    this.isPreparingAlternate.set(false);
    this.progressPercent.set(0);
    this.progressLabel.set('');
  }

  releaseMemoryOnLeave(): void {
    this.clearCleanupTimer();
    this.cleanupOutputOnly();
    this.ffmpeg.releaseWorkerMemory();
  }

  private scheduleMemoryRelease(): void {
    this.clearCleanupTimer();
    this.cleanupTimer = setTimeout(() => {
      this.revokePreviewUrl();
      this.ffmpeg.releaseWorkerMemory();
      const res = this.exportResult();
      if (res) {
        this.exportResult.set({
          ...res,
          blob: new Blob([], { type: res.blob.type }),
        });
      }
      this.memoryFreed.set(true);
    }, 1500);
  }

  private cleanupOutputOnly(): void {
    this.revokePreviewUrl();
    this.exportResult.set(null);
    this.downloaded.set(false);
    this.memoryFreed.set(false);
  }

  private clearCleanupTimer(): void {
    if (this.cleanupTimer !== null) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  private revokePreviewUrl(): void {
    const url = this.previewUrl();
    if (url) {
      URL.revokeObjectURL(url);
      this.previewUrl.set(null);
    }
  }
}
