// packages/audio/src/audio-file-store.service.ts
import { Injectable, OnDestroy, inject, signal } from '@angular/core';
import {
  AudioLosslessBitDepth,
  AudioLosslessSampleRateHz,
  AudioLossyBitrateKbps,
  AudioOutputFormatId,
  AudioQualitySettings,
  DEFAULT_LOSSLESS_BIT_DEPTH,
  DEFAULT_LOSSLESS_SAMPLE_RATE_HZ,
  DEFAULT_LOSSY_BITRATE_KBPS,
} from './audio-formats';
import { AudioValidationOutcome, AudioValidationService, ValidatedAudioFile } from './audio-validation.service';
import { decodeAudioBuffer } from './audio-zero-crossing.util';

/**
 * Shared in-memory store for both Audio Trimmer and Audio Converter running in the same app & origin.
 * Never persists file bytes to localStorage.
 */
@Injectable({
  providedIn: 'root',
})
export class AudioFileStoreService implements OnDestroy {
  private readonly validator = inject(AudioValidationService);

  readonly currentFile = signal<ValidatedAudioFile | null>(null);
  readonly decodedBuffer = signal<AudioBuffer | null>(null);
  readonly handoffFile = signal<File | null>(null);
  readonly deepLinkNotice = signal<string | null>(null);

  // Remembered last-used quality settings for the current session (in-memory only)
  readonly sessionFormat = signal<AudioOutputFormatId | null>(null);
  readonly sessionBitrateKbps = signal<AudioLossyBitrateKbps>(DEFAULT_LOSSY_BITRATE_KBPS);
  readonly sessionBitDepth = signal<AudioLosslessBitDepth>(DEFAULT_LOSSLESS_BIT_DEPTH);
  readonly sessionSampleRateHz = signal<AudioLosslessSampleRateHz>(DEFAULT_LOSSLESS_SAMPLE_RATE_HZ);

  async inspectAndStoreFile(file: File): Promise<AudioValidationOutcome> {
    const outcome = await this.validator.inspectAudioFile(file);
    if (outcome.ok) {
      this.deepLinkNotice.set(null);
      this.revokeCurrentFile();
      this.currentFile.set(outcome.data);
      this.decodedBuffer.set(null);
      void decodeAudioBuffer(file).then((buf) => {
        if (this.currentFile()?.file === file) {
          this.decodedBuffer.set(buf);
        }
      });
    }
    return outcome;
  }

  rememberSessionSettings(settings: AudioQualitySettings): void {
    this.sessionFormat.set(settings.format);
    this.sessionBitrateKbps.set(settings.bitrateKbps);
    this.sessionBitDepth.set(settings.bitDepth);
    this.sessionSampleRateHz.set(settings.sampleRateHz);
  }

  resetSessionSettings(): void {
    this.sessionFormat.set(null);
    this.sessionBitrateKbps.set(DEFAULT_LOSSY_BITRATE_KBPS);
    this.sessionBitDepth.set(DEFAULT_LOSSLESS_BIT_DEPTH);
    this.sessionSampleRateHz.set(DEFAULT_LOSSLESS_SAMPLE_RATE_HZ);
  }

  setDeepLinkNotice(message: string): void {
    this.deepLinkNotice.set(message);
  }

  clearDeepLinkNotice(): void {
    this.deepLinkNotice.set(null);
  }

  setHandoffFile(file: File): void {
    this.deepLinkNotice.set(null);
    this.handoffFile.set(file);
  }

  consumeHandoffFile(): File | null {
    const f = this.handoffFile();
    if (f) {
      this.handoffFile.set(null);
    }
    return f;
  }

  clearCurrentFile(): void {
    this.revokeCurrentFile();
    this.currentFile.set(null);
    this.decodedBuffer.set(null);
  }

  ngOnDestroy(): void {
    this.clearCurrentFile();
  }

  private revokeCurrentFile(): void {
    const prev = this.currentFile();
    if (prev?.objectUrl) {
      URL.revokeObjectURL(prev.objectUrl);
    }
    if (prev?.previewObjectUrl) {
      URL.revokeObjectURL(prev.previewObjectUrl);
    }
  }
}
