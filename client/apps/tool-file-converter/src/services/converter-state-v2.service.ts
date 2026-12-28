// apps/tool-file-converter/src/services/converter-state-v2.service.ts
import { Injectable, inject, signal, computed, effect } from '@angular/core';
import { ConversionEngineService } from './conversion-engine.service';
import { ConversionJob, FormatDescriptor } from '../models/converter.models';
import { ImageItem } from '../../../tool-image-compressor/src/models/compressor.models';
import {
  ConverterV2Settings,
  encodeConverterSettingsToHash,
  decodeConverterSettingsFromHash
} from './converter-settings-hash.util';
import { copyBlobToClipboard } from '../../../tool-image-compressor/src/services/save-destination.util';
import { formatConverterBytes, getConverterI18n, tfc } from './converter-i18n.util';

export type ConverterScreen = 'home' | 'working' | 'output';

export interface PopularConversionChip {
  id: string;
  labelKey: string;
  label: string;
  sourceExt: string;
  targetFormat: string;
}

export const POPULAR_CONVERTER_CHIPS: PopularConversionChip[] = [
  { id: 'png-jpg', labelKey: 'image-converter.v2.popularChips.pngJpg', label: 'PNG to JPG', sourceExt: 'png', targetFormat: 'jpg' },
  { id: 'jpg-webp', labelKey: 'image-converter.v2.popularChips.jpgWebp', label: 'JPG to WebP', sourceExt: 'jpg', targetFormat: 'webp' },
  { id: 'png-webp', labelKey: 'image-converter.v2.popularChips.pngWebp', label: 'PNG to WebP', sourceExt: 'png', targetFormat: 'webp' },
  { id: 'heic-jpg', labelKey: 'image-converter.v2.popularChips.heicJpg', label: 'HEIC to JPG', sourceExt: 'heic', targetFormat: 'jpg' },
  { id: 'avif-png', labelKey: 'image-converter.v2.popularChips.avifPng', label: 'AVIF to PNG', sourceExt: 'avif', targetFormat: 'png' },
  { id: 'webp-png', labelKey: 'image-converter.v2.popularChips.webpPng', label: 'WebP to PNG', sourceExt: 'webp', targetFormat: 'png' }
];

export const AVAILABLE_OUTPUT_FORMATS: { value: string; label: string; isRecommended?: boolean }[] = [
  { value: 'webp', label: 'WEBP', isRecommended: true },
  { value: 'jpg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'avif', label: 'AVIF' },
  { value: 'pdf', label: 'PDF' },
  { value: 'gif', label: 'GIF' },
  { value: 'bmp', label: 'BMP' },
  { value: 'tiff', label: 'TIFF' },
  { value: 'ico', label: 'ICO' }
];

/** Formats that support lossy compression quality and target size controls */
const LOSSY_FORMATS = new Set(['jpg', 'jpeg', 'webp', 'avif', 'jxl', 'tiff']);

function safeInject<T>(token: any): T | null {
  try {
    return inject(token, { optional: true });
  } catch (_) {
    return null;
  }
}

@Injectable({
  providedIn: 'root'
})
export class ConverterStateV2Service {
  private readonly injectedEngine = safeInject<ConversionEngineService>(ConversionEngineService);
  readonly engine: ConversionEngineService;

  // Screen flow state
  readonly currentScreen = signal<ConverterScreen>('home');

  // Global settings
  readonly targetFormat = signal<string>('webp');
  readonly quality = signal<number>(85); // 1 - 100
  readonly targetSize = signal<{ enabled: boolean; bytes: number }>({ enabled: false, bytes: 0 });
  readonly resizeMode = signal<'percentage' | 'dimensions' | 'none'>('none');
  readonly resizePercentage = signal<number>(100);
  readonly resizeWidth = signal<number>(0);
  readonly resizeHeight = signal<number>(0);

  // Per-job custom overrides: Map<jobId, { targetFormat?: string; quality?: number }>
  readonly customJobSettings = signal<Map<string, { targetFormat?: string; quality?: number }>>(new Map());

  // UI state
  readonly activePreviewJobId = signal<string | null>(null);
  readonly customizingJobId = signal<string | null>(null);
  readonly isPackagingZip = signal<boolean>(false);
  readonly isConverting = computed(() => {
    const eng = this.engine as ConversionEngineService & { isConverting?: () => boolean };
    if (eng && typeof eng.isConvertingAny === 'function') return eng.isConvertingAny();
    if (eng && typeof eng.isConverting === 'function') return eng.isConverting();
    return false;
  });
  readonly jobs = computed(() => (this.engine && typeof this.engine.jobs === 'function' ? this.engine.jobs() : []));
  readonly hasJobs = computed(() => this.jobs().length > 0);

  readonly completedJobs = computed(() =>
    this.jobs().filter(j => j.status === 'completed')
  );
  readonly completedCount = computed(() => this.completedJobs().length);

  // Copied settings link state
  readonly isSettingsLinkCopied = signal<boolean>(false);
  private copiedTimer: any = null;

  constructor(customEngine?: ConversionEngineService) {
    this.engine = customEngine || this.injectedEngine || ({} as any);
    // Restore from URL hash on initialization if present
    if (typeof window !== 'undefined' && window.location.hash.includes('#s=')) {
      this.restoreSettingsFromHash(window.location.hash);
    }
  }

  setScreen(screen: ConverterScreen): void {
    this.currentScreen.set(screen);
  }

  isLossyFormat(format: string): boolean {
    return LOSSY_FORMATS.has(format.toLowerCase());
  }

  get supportsQuality(): boolean {
    return this.isLossyFormat(this.targetFormat());
  }

  setTargetFormat(format: string): void {
    const clean = format.toLowerCase();
    this.targetFormat.set(clean);
    this.engine.setBatchTargetFormat(clean);
  }

  setQuality(q: number): void {
    const clamped = Math.max(1, Math.min(100, Math.round(q)));
    this.quality.set(clamped);
    this.engine.setBatchQuality(clamped / 100);
  }

  applyPopularPreset(chip: PopularConversionChip): void {
    this.setTargetFormat(chip.targetFormat);
    this.setScreen('working');
  }

  async addFiles(files: FileList | File[]): Promise<void> {
    if (!files || files.length === 0) return;
    await this.engine.addFiles(files);
    // Sync current format to added jobs
    this.engine.setBatchTargetFormat(this.targetFormat());
    this.engine.setBatchQuality(this.quality() / 100);
    if (this.currentScreen() === 'home') {
      this.setScreen('working');
    }
  }

  async convertAll(): Promise<void> {
    const allJobs = this.jobs();
    if (allJobs.length === 0) return;

    // Apply batch format and quality
    this.engine.setBatchTargetFormat(this.targetFormat());
    if (this.supportsQuality) {
      this.engine.setBatchQuality(this.quality() / 100);
    }

    // Apply per-file overrides
    const overrides = this.customJobSettings();
    for (const job of allJobs) {
      const custom = overrides.get(job.id);
      if (custom) {
        if (custom.targetFormat) {
          const matched = job.availableOutputs.find(
            f => f.format.toLowerCase() === custom.targetFormat!.toLowerCase()
          );
          if (matched) {
            this.engine.setTargetFormat(job.id, matched);
          }
        }
        if (custom.quality !== undefined && this.isLossyFormat(custom.targetFormat || this.targetFormat())) {
          this.engine.setOptions(job.id, { quality: custom.quality / 100 });
        }
      }
    }

    await this.engine.convertAll();

    // Log canonical one line per file in console
    for (const job of this.jobs()) {
      if (job.status === 'completed') {
        const origExt = (job.detectedFormat?.format || 'img').toUpperCase();
        const outExt = (job.targetFormat?.format || 'img').toUpperCase();
        const origSizeStr = this.formatBytes(job.file.size);
        const outSizeStr = this.formatBytes(job.resultSize || 0);
        const duration = job.durationMs || 0;
        console.log(`[convert] ${job.file.name} | ${origExt} -> ${outExt} | ${origSizeStr} -> ${outSizeStr} | duration: ${duration}ms`);
      }
    }

    this.setScreen('output');
  }

  renameJob(jobId: string, newBaseName: string): void {
    this.engine.renameJob(jobId, newBaseName);
  }

  removeJob(jobId: string): void {
    this.engine.removeJob(jobId);
    if (this.jobs().length === 0) {
      this.setScreen('home');
    }
  }

  clearAll(): void {
    this.engine.clearAll();
    this.customJobSettings.set(new Map());
    this.activePreviewJobId.set(null);
    this.customizingJobId.set(null);
    this.setScreen('home');
  }

  startOver(): void {
    this.clearAll();
  }

  backToWorking(): void {
    this.setScreen('working');
  }

  downloadJob(jobId: string): void {
    this.engine.downloadJobResult(jobId);
  }

  async downloadAll(): Promise<void> {
    const completed = this.completedJobs();
    if (completed.length === 1) {
      this.downloadJob(completed[0].id);
      return;
    }
    this.isPackagingZip.set(true);
    try {
      await this.engine.downloadAllAsZip();
    } finally {
      this.isPackagingZip.set(false);
    }
  }

  async copyJobBlobToClipboard(jobId: string): Promise<{ success: boolean; message?: string }> {
    const job = this.jobs().find(j => j.id === jobId);
    if (!job || !job.resultBlob) {
      return { success: false, message: tfc(getConverterI18n(), 'image-converter.errors.noCopyResult') };
    }
    return copyBlobToClipboard(job.resultBlob);
  }

  // Copy Settings Link
  copySettingsLink(): void {
    const hash = encodeConverterSettingsToHash({
      outputFormat: this.targetFormat(),
      quality: this.supportsQuality ? this.quality() : undefined,
      resizeMode: this.resizeMode(),
      resizePercentage: this.resizePercentage()
    });

    if (typeof window !== 'undefined') {
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      navigator.clipboard?.writeText(url).catch(() => {});
    }

    this.isSettingsLinkCopied.set(true);
    if (this.copiedTimer) clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => {
      this.isSettingsLinkCopied.set(false);
    }, 2000);
  }

  restoreSettingsFromHash(hash: string): void {
    const decoded = decodeConverterSettingsFromHash(hash);
    if (!decoded) return;

    if (decoded.outputFormat) {
      this.setTargetFormat(decoded.outputFormat);
    }
    if (decoded.quality && this.supportsQuality) {
      this.setQuality(decoded.quality);
    }
    if (decoded.resizeMode) {
      this.resizeMode.set(decoded.resizeMode);
      if (decoded.resizePercentage) {
        this.resizePercentage.set(decoded.resizePercentage);
      }
    }
  }

  // Size estimation helper for Working cards
  getEstimatedSizeForJob(job: ConversionJob): number {
    const origSize = job.file.size;
    const targetFmt = (this.customJobSettings().get(job.id)?.targetFormat || this.targetFormat()).toLowerCase();
    const q = (this.customJobSettings().get(job.id)?.quality || this.quality()) / 100;

    if (targetFmt === 'webp') {
      return Math.round(origSize * (0.35 + (q * 0.35)));
    } else if (targetFmt === 'avif') {
      return Math.round(origSize * (0.25 + (q * 0.3)));
    } else if (targetFmt === 'jpg' || targetFmt === 'jpeg') {
      return Math.round(origSize * (0.45 + (q * 0.4)));
    } else if (targetFmt === 'png') {
      return Math.round(origSize * 0.85);
    }
    return Math.round(origSize * 0.75);
  }

  formatBytes(bytes: number): string {
    return formatConverterBytes(bytes, getConverterI18n());
  }

  // Adapter mapping ConversionJob to ImageItem for compressor's PreviewModalComponent
  adaptJobToImageItem(job: ConversionJob): ImageItem {
    const origName = job.file.name;
    const lastDot = origName.lastIndexOf('.');
    const nameWithoutExt = lastDot > 0 ? origName.substring(0, lastDot) : origName;
    const ext = lastDot > 0 ? origName.substring(lastDot + 1).toLowerCase() : '';
    const origSize = job.file.size;
    const origW = job.originalDimensions?.width || 0;
    const origH = job.originalDimensions?.height || 0;

    let savedPct = 0;
    if (job.resultSize && origSize > 0) {
      savedPct = Math.round(((origSize - job.resultSize) / origSize) * 100);
    }

    const targetExt = job.targetFormat?.format || 'webp';
    const resultSize = job.resultSize || job.resultBlob?.size || 0;

    return {
      id: job.id,
      file: job.file,
      originalName: origName,
      nameWithoutExt,
      originalExtension: ext,
      detectedFormat: job.detectedFormat?.format || ext,
      mimeType: job.file.type || `image/${ext}`,
      originalSize: origSize,
      width: origW,
      height: origH,
      aspectRatio: origW && origH ? origW / origH : 1,
      previewUrl: job.previewUrl || '',
      selected: true,
      status: job.status === 'completed' ? 'completed' : (job.status === 'error' ? 'corrupted' : 'ready'),
      capabilities: {
        fileAccepted: true,
        previewSupported: true,
        compressionSupported: true,
        description: job.detectedFormat?.signatureName || job.detectedFormat?.format?.toUpperCase() || ext.toUpperCase()
      },
      individualSettings: {
        hasCustomSettings: false
      },
      effectiveSettings: {
        mode: 'smart',
        preset: 'balanced',
        outputFormat: (targetExt as any) || 'webp',
        quality: this.quality(),
        resize: {
          enabled: false,
          mode: 'percentage',
          maintainAspectRatio: true,
          percentage: 100
        },
        metadataPolicy: 'remove'
      },
      result: job.resultBlob ? {
        imageId: job.id,
        originalSize: origSize,
        compressedSize: resultSize,
        savedBytes: Math.max(0, origSize - resultSize),
        savedPercentage: savedPct,
        originalWidth: origW,
        originalHeight: origH,
        outputWidth: job.resultDimensions?.width || origW,
        outputHeight: job.resultDimensions?.height || origH,
        originalFormat: job.detectedFormat?.format || ext,
        outputFormat: targetExt,
        outputMimeType: job.targetFormat?.mimeType || job.resultBlob.type || `image/${targetExt}`,
        outputBlob: job.resultBlob,
        outputUrl: job.resultUrl || '',
        outputFilename: `${nameWithoutExt}.${targetExt}`,
        processingTimeMs: job.durationMs || 0,
        status: 'completed'
      } : undefined,
      error: job.errorMessage,
      addedAt: job.startTime || Date.now()
    };
  }
}
