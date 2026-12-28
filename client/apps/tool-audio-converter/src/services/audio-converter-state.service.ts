// apps/tool-audio-converter/src/services/audio-converter-state.service.ts
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { createZipBlob, downloadBlob, getFileFingerprint } from '@acklet/shared';
import {
  AUDIO_LIMITS,
  AudioChannelMode,
  AudioFfmpegService,
  AudioFileStoreService,
  AudioHeroPresetChip,
  AudioJobCancelledError,
  AudioLosslessBitDepth,
  AudioLosslessSampleRateHz,
  AudioLossyBitrateKbps,
  AudioOutputFormatId,
  AudioProcessResult,
  AudioValidationService,
  DEFAULT_AUDIO_FORMAT,
  DEFAULT_LOSSLESS_BIT_DEPTH,
  DEFAULT_LOSSLESS_SAMPLE_RATE_HZ,
  DEFAULT_LOSSY_BITRATE_KBPS,
  ValidatedAudioFile,
  estimateOutputFileSizeBytes,
  estimateSourceBitrateKbps,
  getAudioFormatMeta,
  getMonoCodecBitrateCapKbps,
  inferOutputFormatFromExtension,
  navigateToAudioScreen,
  navigateToSiblingAudioInput,
} from '@acklet/audio';
import { AUDIO_CONVERTER_CONTENT } from '../config/audio-converter.content';

export interface AudioTrackConversionSettings {
  outputFormat: AudioOutputFormatId;
  bitrateKbps: AudioLossyBitrateKbps;
  keepOriginalBitrate: boolean;
  bitDepth: AudioLosslessBitDepth;
  sampleRateHz: AudioLosslessSampleRateHz;
  channelMode: AudioChannelMode;
  keepMetadata: boolean;
}

export interface AudioConverterQueueItem extends ValidatedAudioFile {
  id: string;
  settings: AudioTrackConversionSettings;
}

let nextTrackSeq = 1;

@Injectable({
  providedIn: 'root',
})
export class AudioConverterStateService {
  private readonly store = inject(AudioFileStoreService);
  private readonly validator = inject(AudioValidationService);
  private readonly ffmpeg = inject(AudioFfmpegService);

  readonly queue = signal<AudioConverterQueueItem[]>([]);
  readonly loadedAudio = computed<AudioConverterQueueItem | null>(() => this.queue()[0] ?? null);
  readonly errorMessage = signal<string | null>(null);
  readonly pendingBatchMode = signal<boolean>(false);

  // Master / "Apply to all" conversion settings (synced to single-file item or broadcast across batch)
  readonly outputFormat = signal<AudioOutputFormatId>(
    this.store.sessionFormat() ?? DEFAULT_AUDIO_FORMAT
  );
  readonly bitrateKbps = signal<AudioLossyBitrateKbps>(this.store.sessionBitrateKbps());
  readonly bitDepth = signal<AudioLosslessBitDepth>(this.store.sessionBitDepth());
  readonly sampleRateHz = signal<AudioLosslessSampleRateHz>(this.store.sessionSampleRateHz());
  readonly channelMode = signal<AudioChannelMode>('stereo');
  readonly keepMetadata = signal<boolean>(true);
  readonly keepOriginalBitrate = signal<boolean>(true);
  readonly selectedChipId = signal<string | null>(null);
  private pendingPresetFormat = false;

  readonly totalDurationSec = computed(() =>
    this.queue().reduce((sum, item) => sum + (item.durationSec || 0), 0)
  );

  readonly sharedSourceExtension = computed<string | null>(() => {
    const items = this.queue();
    if (items.length < 2) return null;
    const first = items[0].extension.trim().toLowerCase();
    return items.every((item) => item.extension.trim().toLowerCase() === first) ? first : null;
  });

  readonly hasSameLossySource = computed(() => {
    const targetFmt = this.outputFormat();
    if (getAudioFormatMeta(targetFmt).kind !== 'lossy') return false;
    return this.queue().some((item) => inferOutputFormatFromExtension(item.extension) === targetFmt);
  });

  readonly sourceBitrateHint = computed<string | null>(() => {
    const targetFmt = this.outputFormat();
    const matching = this.queue().filter((item) => inferOutputFormatFromExtension(item.extension) === targetFmt);
    if (matching.length === 0) return null;
    if (matching.length === 1) {
      return `${estimateSourceBitrateKbps(matching[0].file.size, matching[0].durationSec)} kbps`;
    }
    const rates = new Set(
      matching.map((item) => estimateSourceBitrateKbps(item.file.size, item.durationSec))
    );
    return rates.size === 1 ? `${Array.from(rates)[0]} kbps` : 'per track';
  });

  readonly estimatedSizeBytes = computed(() =>
    this.queue().reduce((sum, item) => sum + this.estimateItemOutputSizeBytes(item), 0)
  );

  readonly isProcessing = signal<boolean>(false);
  readonly progressPercent = signal<number>(0);
  readonly progressLabel = signal<string>('');

  readonly exportResult = signal<AudioProcessResult | null>(null);
  readonly batchOutputs = signal<AudioProcessResult[]>([]);
  readonly previewUrl = signal<string | null>(null);
  readonly downloaded = signal<boolean>(false);
  readonly memoryFreed = signal<boolean>(false);

  private cleanupTimer: ReturnType<typeof setTimeout> | null = null;
  private cancelRequested = false;

  applyPreset(chip: AudioHeroPresetChip): void {
    this.selectedChipId.set(chip.id);
    const p = chip.payload;
    if (p.format) {
      this.outputFormat.set(p.format);
      this.pendingPresetFormat = true;
    }
    if (p.bitrateKbps) {
      this.bitrateKbps.set(p.bitrateKbps);
      this.keepOriginalBitrate.set(false);
    }
    if (p.bitDepth) this.bitDepth.set(p.bitDepth);
    if (p.sampleRateHz) this.sampleRateHz.set(p.sampleRateHz);
    if (p.channelMode) this.channelMode.set(p.channelMode);
  }

  async loadFile(file: File): Promise<boolean> {
    return this.loadFiles([file], false);
  }

  async loadFiles(files: File[], append = false): Promise<boolean> {
    if (this.isProcessing() || files.length === 0) return false;
    this.errorMessage.set(null);

    // Apply session defaults BEFORE creating queue items on fresh load
    if (!append) {
      if (this.pendingPresetFormat) {
        this.pendingPresetFormat = false;
      } else {
        const remembered = this.store.sessionFormat();
        if (remembered) {
          this.outputFormat.set(remembered);
        }
        this.bitrateKbps.set(this.store.sessionBitrateKbps());
        this.bitDepth.set(this.store.sessionBitDepth());
        this.sampleRateHz.set(this.store.sessionSampleRateHz());
      }
    }

    const existing = append ? [...this.queue()] : [];
    const seenFingerprints = new Set(existing.map((item) => getFileFingerprint(item.file)));
    const remainingSlots = AUDIO_LIMITS.maxBatchFiles - existing.length;
    if (remainingSlots <= 0) {
      this.errorMessage.set(AUDIO_CONVERTER_CONTENT.input.batchLimitError);
      return false;
    }

    const uniqueIncoming: File[] = [];
    const duplicateNames: string[] = [];
    for (const f of files) {
      const fp = getFileFingerprint(f);
      if (seenFingerprints.has(fp)) {
        duplicateNames.push(f.name);
        continue;
      }
      seenFingerprints.add(fp);
      uniqueIncoming.push(f);
    }

    const incoming = uniqueIncoming.slice(0, remainingSlots);
    const hitLimit = uniqueIncoming.length > remainingSlots;
    const added: AudioConverterQueueItem[] = [];
    let lastValidationError: string | null = null;

    for (const f of incoming) {
      const outcome = await this.validator.inspectAudioFile(f);
      if (!outcome.ok) {
        lastValidationError = outcome.error;
        continue;
      }
      added.push({
        ...outcome.data,
        id: `track_${nextTrackSeq++}`,
        settings: this.createDefaultTrackSettings(),
      });
    }

    if (added.length === 0) {
      if (lastValidationError) {
        this.errorMessage.set(lastValidationError);
      } else if (duplicateNames.length > 0) {
        this.errorMessage.set(this.formatDuplicateMessage(duplicateNames));
      }
      return false;
    }

    if (!append) {
      this.revokeQueueUrls();
    }
    this.store.clearDeepLinkNotice();
    this.cleanupOutputOnly();

    const nextQueue = [...existing, ...added];
    this.queue.set(nextQueue);

    if (hitLimit) {
      this.errorMessage.set(AUDIO_CONVERTER_CONTENT.input.batchLimitError);
    } else if (duplicateNames.length > 0) {
      this.errorMessage.set(this.formatDuplicateMessage(duplicateNames));
    } else if (lastValidationError) {
      this.errorMessage.set(lastValidationError);
    }

    return true;
  }

  removeBatchItem(index: number): void {
    if (this.isProcessing()) return;
    const current = this.queue();
    const removed = current[index];
    if (!removed) return;

    if (removed.objectUrl) {
      URL.revokeObjectURL(removed.objectUrl);
    }
    if (removed.previewObjectUrl) {
      URL.revokeObjectURL(removed.previewObjectUrl);
    }
    this.queue.set(current.filter((_, idx) => idx !== index));
  }

  moveBatchItem(fromIndex: number, toIndex: number): void {
    if (this.isProcessing()) return;
    const current = this.queue();
    if (
      fromIndex < 0 ||
      fromIndex >= current.length ||
      toIndex < 0 ||
      toIndex >= current.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    const updated = [...current];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    this.cleanupOutputOnly();
    this.queue.set(updated);
  }

  async replaceBatchItem(index: number, file: File): Promise<boolean> {
    if (this.isProcessing()) return false;
    const current = this.queue();
    if (index < 0 || index >= current.length) return false;

    this.errorMessage.set(null);
    const incomingFp = getFileFingerprint(file);
    const isDuplicateOther = current.some(
      (item, idx) => idx !== index && getFileFingerprint(item.file) === incomingFp
    );
    if (isDuplicateOther) {
      this.errorMessage.set(
        `${AUDIO_CONVERTER_CONTENT.input.duplicateSingleErrorPrefix} "${file.name}" is already in the queue.`
      );
      return false;
    }

    const outcome = await this.validator.inspectAudioFile(file);
    if (!outcome.ok) {
      this.errorMessage.set(outcome.error);
      return false;
    }

    const old = current[index];
    if (old?.objectUrl) {
      URL.revokeObjectURL(old.objectUrl);
    }
    if (old?.previewObjectUrl) {
      URL.revokeObjectURL(old.previewObjectUrl);
    }

    const updated = [...current];
    updated[index] = {
      ...outcome.data,
      id: `track_${nextTrackSeq++}`,
      settings: { ...old.settings },
    };
    this.cleanupOutputOnly();
    this.queue.set(updated);
    return true;
  }

  applySettingsToAll(patch: Partial<AudioTrackConversionSettings>): void {
    if (patch.outputFormat !== undefined) this.outputFormat.set(patch.outputFormat);
    if (patch.bitrateKbps !== undefined) this.bitrateKbps.set(patch.bitrateKbps);
    if (patch.keepOriginalBitrate !== undefined) this.keepOriginalBitrate.set(patch.keepOriginalBitrate);
    if (patch.bitDepth !== undefined) this.bitDepth.set(patch.bitDepth);
    if (patch.sampleRateHz !== undefined) this.sampleRateHz.set(patch.sampleRateHz);
    if (patch.channelMode !== undefined) this.channelMode.set(patch.channelMode);
    if (patch.keepMetadata !== undefined) this.keepMetadata.set(patch.keepMetadata);

    this.queue.update((items) =>
      items.map((item) => ({
        ...item,
        settings: {
          ...item.settings,
          ...patch,
        },
      }))
    );
  }

  updateTrackSettings(trackId: string, patch: Partial<AudioTrackConversionSettings>): void {
    this.queue.update((items) =>
      items.map((item) =>
        item.id === trackId
          ? {
              ...item,
              settings: {
                ...item.settings,
                ...patch,
              },
            }
          : item
      )
    );
  }

  isTrackSameLossyFormat(item: AudioConverterQueueItem): boolean {
    const targetFmt = item.settings.outputFormat;
    if (getAudioFormatMeta(targetFmt).kind !== 'lossy') return false;
    return inferOutputFormatFromExtension(item.extension) === targetFmt;
  }

  getTrackSourceBitrateKbps(item: AudioConverterQueueItem): number {
    return estimateSourceBitrateKbps(item.file.size, item.durationSec);
  }

  resolveEffectiveBitrateForItem(
    audio: ValidatedAudioFile,
    settings?: AudioTrackConversionSettings
  ): number {
    const targetFormat = settings?.outputFormat ?? this.outputFormat();
    const keepOrig = settings?.keepOriginalBitrate ?? this.keepOriginalBitrate();
    const fallbackKbps = settings?.bitrateKbps ?? this.bitrateKbps();

    if (
      keepOrig &&
      getAudioFormatMeta(targetFormat).kind === 'lossy' &&
      inferOutputFormatFromExtension(audio.extension) === targetFormat
    ) {
      return estimateSourceBitrateKbps(audio.file.size, audio.durationSec);
    }
    return fallbackKbps;
  }

  getMonoBitrateCapNote(
    format: AudioOutputFormatId,
    bitrateKbps: number,
    channelMode: AudioChannelMode
  ): string | null {
    if (channelMode !== 'mono') return null;
    const cap = getMonoCodecBitrateCapKbps(format);
    if (cap === null || bitrateKbps <= cap) return null;
    const label = getAudioFormatMeta(format).label;
    return `Mono ${label} encodes up to ~${cap} kbps effective bitrate.`;
  }

  estimateItemOutputSizeBytes(item: AudioConverterQueueItem): number {
    const s = item.settings;
    return estimateOutputFileSizeBytes({
      durationSec: item.durationSec,
      format: s.outputFormat,
      bitrateKbps: this.resolveEffectiveBitrateForItem(item, s),
      bitDepth: s.bitDepth,
      sampleRateHz: s.sampleRateHz,
      channelMode: s.channelMode,
    });
  }

  async convertAndExport(router: Router | null): Promise<void> {
    const items = this.queue();
    if (items.length === 0 || this.isProcessing()) return;

    this.errorMessage.set(null);
    this.cancelRequested = false;
    this.isProcessing.set(true);
    this.progressPercent.set(4);
    this.progressLabel.set('Preparing local audio engine...');

    this.store.rememberSessionSettings({
      format: items[0].settings.outputFormat,
      bitrateKbps: items[0].settings.bitrateKbps,
      bitDepth: items[0].settings.bitDepth,
      sampleRateHz: items[0].settings.sampleRateHz,
    });

    try {
      const results: AudioProcessResult[] = [];
      const total = items.length;

      for (let i = 0; i < total; i++) {
        if (this.cancelRequested) {
          throw new AudioJobCancelledError();
        }
        const audio = items[i];
        const s = audio.settings;
        const baseShare = (i / total) * 90;
        const stepSpan = 90 / total;

        const singleResult = await this.ffmpeg.processAudio(
          {
            file: audio.file,
            inputExtension: audio.extension,
            outputFormat: s.outputFormat,
            bitrateKbps: this.resolveEffectiveBitrateForItem(audio, s),
            bitDepth: s.bitDepth,
            sampleRateHz: s.sampleRateHz,
            filenameSuffix: '_converted',
            channelMode: s.channelMode,
            keepMetadata: s.keepMetadata,
          },
          audio.durationSec,
          (pct, label) => {
            const combined = Math.min(94, Math.max(4, Math.round(baseShare + (pct / 100) * stepSpan)));
            const prefix = total > 1 ? `[${i + 1}/${total}] ${audio.file.name}: ` : '';
            this.progressPercent.set(combined);
            this.progressLabel.set(`${prefix}${label}`);
          }
        );

        results.push(singleResult);
      }

      if (this.cancelRequested) {
        throw new AudioJobCancelledError();
      }

      this.cleanupOutputOnly();

      if (results.length === 1) {
        const res = results[0];
        this.batchOutputs.set(results);
        this.exportResult.set(res);
        this.previewUrl.set(URL.createObjectURL(res.previewBlob ?? res.blob));
      } else {
        this.progressPercent.set(96);
        this.progressLabel.set('Packaging ZIP archive...');

        const zipBlob = await createZipBlob(
          results.map((r) => ({ blob: r.blob, filename: r.filename }))
        );
        if (this.cancelRequested) {
          throw new AudioJobCancelledError();
        }
        if (!zipBlob) {
          throw new Error('Could not create ZIP archive for converted tracks.');
        }

        const totalDuration = results.reduce((sum, r) => sum + r.durationSec, 0);
        const uniformSettings = this.collectCommonBatchBadges(results);

        this.batchOutputs.set(results);
        this.exportResult.set({
          blob: zipBlob,
          filename: `acklet_converted_${results.length}_tracks.zip`,
          format: results[0]?.format ?? this.outputFormat(),
          formatLabel: 'ZIP Archive',
          extension: 'zip',
          sizeBytes: zipBlob.size,
          durationSec: totalDuration,
          appliedSettings: uniformSettings,
        });
      }

      this.progressPercent.set(100);
      this.downloaded.set(false);
      this.memoryFreed.set(false);

      navigateToAudioScreen(router, 'audio-converter', 'output');
    } catch (err) {
      if (err instanceof AudioJobCancelledError || this.cancelRequested) {
        this.errorMessage.set(null);
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : AUDIO_CONVERTER_CONTENT.input.conversionFailedError;
        this.errorMessage.set(msg);
      }
    } finally {
      this.cancelRequested = false;
      this.isProcessing.set(false);
      this.progressPercent.set(0);
      this.progressLabel.set('');
    }
  }

  cancelProcessing(): void {
    if (!this.isProcessing()) return;
    this.cancelRequested = true;
    this.progressLabel.set('Cancelling...');
    this.ffmpeg.cancelCurrentJob();
  }

  downloadOutput(): void {
    const res = this.exportResult();
    if (!res) return;
    downloadBlob(res.blob, res.filename);
  }

  downloadBatchItem(item: AudioProcessResult): void {
    if (item.blob.size === 0) return;
    downloadBlob(item.blob, item.filename);
  }

  renameOutputFilename(nextFilename: string): void {
    const res = this.exportResult();
    if (!res) return;
    this.exportResult.set({ ...res, filename: nextFilename });
    if (this.batchOutputs().length === 1) {
      this.batchOutputs.set([{ ...this.batchOutputs()[0], filename: nextFilename }]);
    }
  }

  async renameBatchOutputItem(index: number, nextFilename: string): Promise<void> {
    const current = this.batchOutputs();
    if (index < 0 || index >= current.length) return;
    const updated = current.map((item, i) =>
      i === index ? { ...item, filename: nextFilename } : item
    );
    this.batchOutputs.set(updated);

    const res = this.exportResult();
    if (!res) return;
    if (updated.length === 1) {
      this.exportResult.set({ ...res, filename: nextFilename });
      return;
    }
    const zipBlob = await createZipBlob(
      updated.map((r) => ({ blob: r.blob, filename: r.filename }))
    );
    if (zipBlob) {
      this.exportResult.set({
        ...res,
        blob: zipBlob,
        sizeBytes: zipBlob.size,
      });
    }
  }

  convertAgain(router: Router | null): void {
    this.clearCleanupTimer();
    this.cleanupOutputOnly();
    this.ffmpeg.releaseWorkerMemory();
    navigateToAudioScreen(router, 'audio-converter', 'input');
  }

  openOutputInTrimmer(router: Router | null): void {
    const res = this.exportResult();
    if (!res || this.batchOutputs().length > 1) return;
    this.clearCleanupTimer();
    const file = new File([res.blob], res.filename, { type: res.blob.type });
    this.store.setHandoffFile(file);
    this.cleanupOutputOnly();
    navigateToSiblingAudioInput(router, 'audio-trimmer');
  }

  startOver(router: Router | null): void {
    this.resetAllState();
    navigateToAudioScreen(router, 'audio-converter', '');
  }

  startOverToInput(router: Router | null): void {
    this.startOver(router);
  }

  resetAllState(): void {
    this.clearCleanupTimer();
    this.cleanupOutputOnly();
    this.revokeQueueUrls();
    this.store.resetSessionSettings();
    this.ffmpeg.releaseWorkerMemory();

    this.queue.set([]);
    this.errorMessage.set(null);
    this.outputFormat.set(DEFAULT_AUDIO_FORMAT);
    this.bitrateKbps.set(DEFAULT_LOSSY_BITRATE_KBPS);
    this.bitDepth.set(DEFAULT_LOSSLESS_BIT_DEPTH);
    this.sampleRateHz.set(DEFAULT_LOSSLESS_SAMPLE_RATE_HZ);
    this.channelMode.set('stereo');
    this.keepMetadata.set(true);
    this.keepOriginalBitrate.set(true);
    this.selectedChipId.set(null);
    this.pendingPresetFormat = false;
    this.cancelRequested = false;
    this.isProcessing.set(false);
    this.progressPercent.set(0);
    this.progressLabel.set('');
  }

  releaseMemoryOnLeave(): void {
    this.clearCleanupTimer();
    this.cleanupOutputOnly();
    this.ffmpeg.releaseWorkerMemory();
  }

  private createDefaultTrackSettings(): AudioTrackConversionSettings {
    return {
      outputFormat: this.outputFormat(),
      bitrateKbps: this.bitrateKbps(),
      keepOriginalBitrate: this.keepOriginalBitrate(),
      bitDepth: this.bitDepth(),
      sampleRateHz: this.sampleRateHz(),
      channelMode: this.channelMode(),
      keepMetadata: this.keepMetadata(),
    };
  }

  private formatDuplicateMessage(duplicateNames: string[]): string {
    if (duplicateNames.length === 1) {
      return `${AUDIO_CONVERTER_CONTENT.input.duplicateSingleErrorPrefix} "${duplicateNames[0]}" is already in the queue.`;
    }
    return `${duplicateNames.length} ${AUDIO_CONVERTER_CONTENT.input.duplicateMultiErrorSuffix}`;
  }

  private collectCommonBatchBadges(results: AudioProcessResult[]): string[] {
    if (results.length === 0) return [];
    const formats = new Set(results.map((r) => r.formatLabel));
    const badgeLists = results.map((r) => (r.appliedSettings ?? []).join('|'));
    if (formats.size === 1 && new Set(badgeLists).size === 1) {
      return [Array.from(formats)[0], ...(results[0].appliedSettings ?? [])];
    }
    return ['Per-file custom settings'];
  }

  private cleanupOutputOnly(): void {
    this.revokePreviewUrl();
    this.exportResult.set(null);
    this.batchOutputs.set([]);
    this.downloaded.set(false);
    this.memoryFreed.set(false);
  }

  private clearCleanupTimer(): void {
    if (this.cleanupTimer !== null) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }

  private revokeQueueUrls(): void {
    for (const item of this.queue()) {
      if (item.objectUrl) {
        URL.revokeObjectURL(item.objectUrl);
      }
      if (item.previewObjectUrl) {
        URL.revokeObjectURL(item.previewObjectUrl);
      }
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
