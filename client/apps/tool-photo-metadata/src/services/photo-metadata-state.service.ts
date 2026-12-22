// apps/tool-photo-metadata/src/services/photo-metadata-state.service.ts
import { Injectable, computed, signal } from '@angular/core';
import type { ToolToastData } from '@acklet/tool-shell';
import {
  CleaningResult,
  ParsedMetadataResult,
  RemovalMode,
  RemovalOptions,
} from '../engine/metadata.models';
import {
  ACCEPTED_IMAGE_MIMES,
  MAX_FILE_SIZE_BYTES,
  detectImageFormat,
  formatByteSize,
  isSupportedExtension,
} from '../engine/binary-reader.util';
import {
  cleanAndVerifyPhoto,
  exportCleanJpegPreviewFromRaw,
  inspectPhotoBytes,
} from '../engine/metadata-engine';
import { buildSafePreviewUrl } from '../engine/preview-decoder.util';
import { PopularMetadataTaskChip } from '../config/hero-lines.config';
import { ReviewTab } from '../components/metadata-review/metadata-review.component';

import { tKey } from '@acklet/shared';
export type PhotoMetadataScreen = 'landing' | 'input' | 'output';

export interface PhotoMetadataItem {
  id: string;
  originalFile: File;
  originalBytes: Uint8Array;
  fileName: string;
  fileSize: number;
  previewUrl: string;
  parsed: ParsedMetadataResult;
  cleaningResult: CleaningResult | null;
  status: 'ready' | 'cleaning' | 'cleaned' | 'verification-failed' | 'error';
  errorMessage?: string;
}

@Injectable({
  providedIn: 'root',
})
export class PhotoMetadataStateService {
  readonly currentScreen = signal<PhotoMetadataScreen>('landing');
  readonly items = signal<PhotoMetadataItem[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly preferredTab = signal<ReviewTab>('overview');
  readonly isLoading = signal<boolean>(false);
  readonly isCleaning = signal<boolean>(false);
  readonly isPackagingZip = signal<boolean>(false);
  readonly uploadErrors = signal<string[]>([]);
  readonly toast = signal<ToolToastData | null>(null);

  readonly options = signal<RemovalOptions>({
    mode: 'all',
    keepColorProfileAndOrientation: true,
  });

  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private idCounter = 0;

  readonly hasItems = computed(() => this.items().length > 0);

  readonly selectedItem = computed<PhotoMetadataItem | null>(() => {
    const list = this.items();
    if (list.length === 0) return null;
    const id = this.selectedId();
    return list.find((item) => item.id === id) ?? list[0];
  });

  readonly cleanedVerifiedItems = computed(() =>
    this.items().filter(
      (item) => item.status === 'cleaned' && item.cleaningResult?.verification.passed
    )
  );

  readonly failedVerificationItems = computed(() =>
    this.items().filter(
      (item) => item.status === 'verification-failed' || item.status === 'error'
    )
  );

  readonly hasAnyCleaned = computed(() =>
    this.items().some(
      (item) =>
        item.status === 'cleaned' ||
        item.status === 'verification-failed' ||
        item.status === 'error'
    )
  );

  readonly allVerifiedCleaned = computed(
    () =>
      this.items().length > 0 &&
      this.cleanedVerifiedItems().length === this.items().length
  );

  readonly gpsCount = computed(
    () => this.items().filter((item) => Boolean(item.parsed.gps)).length
  );

  readonly totalHiddenFieldCount = computed(() =>
    this.items().reduce(
      (sum, item) => sum + item.parsed.tags.filter((t) => t.isHiddenMetadata).length,
      0
    )
  );

  applyPopularTask(chip: PopularMetadataTaskChip): void {
    this.options.set({
      mode: chip.mode,
      keepColorProfileAndOrientation: chip.keepColorProfileAndOrientation,
    });
    if (chip.preferredTab) {
      this.preferredTab.set(chip.preferredTab);
    }
    this.resetCleanedState();
  }

  setPreferredTab(tab: ReviewTab): void {
    this.preferredTab.set(tab);
  }

  goToInputScreen(): void {
    if (this.items().length === 0) {
      this.currentScreen.set('landing');
      return;
    }
    this.currentScreen.set('input');
  }

  async addFiles(files: File[]): Promise<void> {
    if (!files || files.length === 0) return;

    this.isLoading.set(true);
    const errors: string[] = [];
    const added: PhotoMetadataItem[] = [];

    try {
      for (const file of files) {
        if (file.size === 0) {
          errors.push(`"${file.name}" is empty (0 bytes).`);
          continue;
        }
        if (file.size > MAX_FILE_SIZE_BYTES) {
          errors.push(
            `"${file.name}" (${formatByteSize(file.size)}) exceeds the 100 MB limit.`
          );
          continue;
        }

        const extOk = isSupportedExtension(file.name);
        const mimeOk = ACCEPTED_IMAGE_MIMES.has(file.type.toLowerCase());

        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const detectedFormat = detectImageFormat(bytes, file.name);

        if (!detectedFormat || (!extOk && !mimeOk)) {
          errors.push(
            `"${file.name}" is not a supported image format (JPEG, PNG, APNG, WebP, GIF, BMP, SVG, TIFF, AVIF, HEIC, JXL, ICO, or Camera RAW).`
          );
          continue;
        }

        try {
          const parsed = await inspectPhotoBytes(bytes, detectedFormat, file.name);
          const previewUrl = buildSafePreviewUrl(file, bytes, detectedFormat);

          added.push({
            id: `pm-${++this.idCounter}-${Date.now()}`,
            originalFile: file,
            originalBytes: bytes,
            fileName: file.name,
            fileSize: file.size,
            previewUrl,
            parsed,
            cleaningResult: null,
            status: 'ready',
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to read image metadata.';
          errors.push(`"${file.name}": ${msg}`);
        }
      }

      if (added.length > 0) {
        this.items.update((prev) => [...prev, ...added]);
        if (!this.selectedId() || !this.items().some((i) => i.id === this.selectedId())) {
          this.selectedId.set(added[0].id);
        }
        this.currentScreen.set('input');
        this.showToast(
          added.length === 1
            ? `Loaded "${added[0].fileName}"`
            : `Loaded ${added.length} photos`,
          'info'
        );
      }

      this.uploadErrors.set(errors);
      if (errors.length > 0 && added.length === 0) {
        this.showToast(errors[0], 'error');
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  selectItem(id: string): void {
    this.selectedId.set(id);
  }

  removeItem(id: string): void {
    const target = this.items().find((i) => i.id === id);
    if (target?.previewUrl?.startsWith('blob:') && typeof URL !== 'undefined') {
      URL.revokeObjectURL(target.previewUrl);
    }
    this.items.update((prev) => prev.filter((i) => i.id !== id));
    const remaining = this.items();
    if (remaining.length === 0) {
      this.selectedId.set(null);
      this.currentScreen.set('landing');
      return;
    }
    if (this.selectedId() === id) {
      this.selectedId.set(remaining[0].id);
    }
  }

  clearAll(): void {
    for (const item of this.items()) {
      if (item.previewUrl?.startsWith('blob:') && typeof URL !== 'undefined') {
        URL.revokeObjectURL(item.previewUrl);
      }
    }
    this.items.set([]);
    this.selectedId.set(null);
    this.uploadErrors.set([]);
    this.preferredTab.set('overview');
    this.options.set({
      mode: 'all',
      keepColorProfileAndOrientation: true,
    });
    this.currentScreen.set('landing');
  }

  dismissErrors(): void {
    this.uploadErrors.set([]);
  }

  setRemovalMode(mode: RemovalMode): void {
    this.options.update((prev) => ({ ...prev, mode }));
    this.resetCleanedState();
  }

  setKeepColorProfileAndOrientation(keep: boolean): void {
    this.options.update((prev) => ({
      ...prev,
      keepColorProfileAndOrientation: keep,
    }));
    this.resetCleanedState();
  }

  private resetCleanedState(): void {
    this.items.update((prev) =>
      prev.map((item) => ({
        ...item,
        cleaningResult: null,
        status: 'ready',
        errorMessage: undefined,
      }))
    );
  }

  async cleanAll(): Promise<void> {
    const currentItems = this.items();
    if (currentItems.length === 0 || this.isCleaning()) return;

    this.isCleaning.set(true);
    const opts = this.options();

    try {
      const updated: PhotoMetadataItem[] = [];
      let verifiedCount = 0;
      let failedCount = 0;

      for (const item of currentItems) {
        try {
          const result = await cleanAndVerifyPhoto(
            item.originalBytes,
            item.fileName,
            opts
          );
          if (result.verification.passed) {
            verifiedCount++;
            updated.push({
              ...item,
              cleaningResult: result,
              status: 'cleaned',
              errorMessage: undefined,
            });
          } else {
            failedCount++;
            updated.push({
              ...item,
              cleaningResult: result,
              status: 'verification-failed',
              errorMessage:
                result.verification.errorMessage ||
                'Verification failed: metadata still detected.',
            });
          }
        } catch (err) {
          failedCount++;
          updated.push({
            ...item,
            cleaningResult: null,
            status: 'error',
            errorMessage:
              err instanceof Error ? err.message : 'Cleaning failed unexpectedly.',
          });
        }
      }

      this.items.set(updated);
      this.currentScreen.set('output');

      if (failedCount > 0) {
        this.showToast(
          `${failedCount} ${failedCount === 1 ? 'file' : 'files'} failed verification and cannot be downloaded.`,
          'error'
        );
      } else if (verifiedCount > 0) {
        this.showToast(
          verifiedCount === 1
            ? 'Cleaned and verified — ready to download'
            : `Cleaned and verified ${verifiedCount} photos`,
          'success'
        );
      }
    } finally {
      this.isCleaning.set(false);
    }
  }

  downloadSingle(item: PhotoMetadataItem): void {
    const result = item.cleaningResult;
    if (!result || !result.verification.passed) {
      this.showToast(tKey('photo-metadata.photoMetadataState.cannotDownloadUnverifiedOutput'), 'error');
      return;
    }
    this.triggerBlobDownload(result.cleanedBlob, result.outputFileName);
  }

  async downloadRawCleanPreview(item: PhotoMetadataItem): Promise<void> {
    if (item.parsed.format !== 'raw') return;
    try {
      const res = await exportCleanJpegPreviewFromRaw(
        item.originalBytes,
        item.fileName,
        this.options()
      );
      if (!res || !res.verification.passed) {
        this.showToast(tKey('photo-metadata.photoMetadataState.noCleanJpegPreviewStreamAvailable'), 'warning');
        return;
      }
      this.triggerBlobDownload(res.cleanedBlob, res.outputFileName);
      this.showToast(`Downloaded clean JPEG preview "${res.outputFileName}"`, 'success');
    } catch {
      this.showToast(tKey('photo-metadata.photoMetadataState.unableToExtractCleanJpegPreview'), 'error');
    }
  }

  async downloadAllAsZip(): Promise<void> {
    const verified = this.cleanedVerifiedItems();
    if (verified.length === 0 || this.isPackagingZip()) return;

    if (verified.length === 1) {
      this.downloadSingle(verified[0]);
      return;
    }

    this.isPackagingZip.set(true);
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      const seenNames = new Map<string, number>();

      for (const item of verified) {
        const res = item.cleaningResult!;
        let name = res.outputFileName;
        if (seenNames.has(name)) {
          const count = seenNames.get(name)! + 1;
          seenNames.set(name, count);
          const dot = name.lastIndexOf('.');
          name = dot > 0 ? `${name.slice(0, dot)} (${count})${name.slice(dot)}` : `${name} (${count})`;
        } else {
          seenNames.set(name, 0);
        }
        zip.file(name, res.cleanedBlob);
      }

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      this.triggerBlobDownload(zipBlob, 'acklet-clean-photos.zip');
      this.showToast(`Downloaded ${verified.length} clean photos in ZIP`, 'success');
    } catch {
      this.showToast(tKey('photo-metadata.photoMetadataState.failedToCreateZipArchive'), 'error');
    } finally {
      this.isPackagingZip.set(false);
    }
  }

  private triggerBlobDownload(blob: Blob, filename: string): void {
    if (typeof document === 'undefined') return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  showToast(message: string, type: ToolToastData['type'] = 'info'): void {
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toast.set({ message, type });
    this.toastTimer = setTimeout(() => {
      this.toast.set(null);
    }, 3600);
  }
}
