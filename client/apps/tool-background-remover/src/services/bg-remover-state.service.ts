// apps/tool-background-remover/src/services/bg-remover-state.service.ts
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import JSZip from 'jszip';
import {
  BG_REMOVER_LIMITS,
  BgAspectRatio,
  BgExecutionSource,
  BgInputFile,
  BgJobResponse,
  BgJobStatus,
  BgLogoPlacement,
  BgPassportSize,
  BgPresetId,
  BgQualityMode,
  BgRenderSettings,
  BgType,
} from '../models/bg-remover.models';
import { BgRemoverApiService } from './bg-remover-api.service';
import { BgRemoverBrandService } from './bg-remover-brand.service';
import {
  estimateProcessingSeconds,
  recordProcessingDuration,
  renderConfiguredOutput,
  resolveClientSegmentationRunner,
} from './bg-remover-canvas.service';

export interface BgLocalResultItem {
  fileId: string;
  originalFilename: string;
  width: number;
  height: number;
  outputWidth: number;
  outputHeight: number;
  outputFormat: 'png' | 'jpg';
  hasShadow: boolean;
  status: BgJobStatus;
  processingMs: number;
  modelUsed: string | null;
  executionSource: BgExecutionSource;
  needsEdgeReview: boolean;
  faceDetected: boolean;
  faceCenterX: number;
  faceCenterY: number;
  warning: string | null;
  error: string | null;
  settings: BgRenderSettings;
  originalBlob: Blob | null;
  alignedOriginalBlob?: Blob | null;
  foregroundBlob: Blob | null;
  resultBlob: Blob | null;
  originalUrl: string | null;
  alignedOriginalUrl?: string | null;
  foregroundUrl: string | null;
  resultUrl: string | null;
}

export interface BgPerImageInputConfig {
  mode: BgQualityMode;
  autoEdge: boolean;
  edgeCleanup: number;
  defringe: boolean;
  settings: BgRenderSettings;
}

export interface BgLocalSession {
  jobId: string;
  mode: string;
  bgType: BgType;
  bgValue: string;
  executionSource: BgExecutionSource;
  items: BgLocalResultItem[];
  zipBlob: Blob | null;
  zipUrl: string | null;
}

const IDB_NAME = 'acklet-bg-remover-local';
const IDB_STORE = 'sessions';
const IDB_KEY = 'latest';

@Injectable({ providedIn: 'root' })
export class BgRemoverStateService {
  private readonly api = inject(BgRemoverApiService);
  private readonly brandService = inject(BgRemoverBrandService, { optional: true });

  readonly files = signal<BgInputFile[]>([]);
  readonly activeFileId = signal<string | null>(null);
  readonly mode = signal<BgQualityMode>('fast');
  readonly autoEdge = signal<boolean>(true);
  readonly edgeCleanup = signal<number>(15);
  readonly defringe = signal<boolean>(true);
  readonly bgType = signal<BgType>('transparent');
  readonly bgValue = signal<string>('#FFFFFF');
  readonly customBgFile = signal<File | null>(null);
  readonly customBgPreviewUrl = signal<string | null>(null);

  // Preset & layout settings
  readonly activePreset = signal<BgPresetId>(null);
  readonly aspectRatio = signal<BgAspectRatio>('original');
  readonly productSize = signal<1000 | 2000>(2000);
  readonly productShadow = signal<boolean>(true);
  readonly productShadowAmount = signal<number>(45);
  readonly passportSize = signal<BgPassportSize>('35x45');
  readonly passportWmm = signal<number>(35);
  readonly passportHmm = signal<number>(45);
  readonly passportDpi = signal<300 | 600>(300);
  readonly passportTargetKb = signal<number | null>(null);
  readonly selectedBrandId = signal<string | null>(null);
  readonly brandLogoPlacement = signal<BgLogoPlacement>('bottom-right');

  readonly isProcessing = signal<boolean>(false);
  readonly isRecomposing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly etaSeconds = signal<number | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly noticeMessage = signal<string | null>(null);
  readonly activeChipId = signal<string | null>(null);
  readonly localSession = signal<BgLocalSession | null>(null);
  readonly selectedResultIndex = signal<number>(0);

  readonly hasFiles = computed(() => this.files().length > 0);
  readonly primaryFile = computed(() => {
    const list = this.files();
    if (list.length === 0) return null;
    const aid = this.activeFileId();
    return (aid ? list.find((f) => f.id === aid) : null) ?? list[0] ?? null;
  });
  readonly isBatch = computed(() => this.files().length > 1);

  setActiveFile(id: string): void {
    if (this.files().some((f) => f.id === id)) {
      this.activeFileId.set(id);
    }
  }

  captureInputConfig(): BgPerImageInputConfig {
    return {
      mode: this.mode(),
      autoEdge: this.autoEdge(),
      edgeCleanup: this.edgeCleanup(),
      defringe: this.defringe(),
      settings: this.currentRenderSettings(),
    };
  }

  applyInputConfig(cfg: BgPerImageInputConfig): void {
    this.mode.set(cfg.mode);
    this.autoEdge.set(cfg.autoEdge);
    this.edgeCleanup.set(cfg.edgeCleanup);
    this.defringe.set(cfg.defringe);
    this.activePreset.set(cfg.settings.preset);
    this.bgType.set(cfg.settings.bgType);
    this.bgValue.set(cfg.settings.bgValue);
    this.aspectRatio.set(cfg.settings.aspectRatio);
    this.productSize.set(cfg.settings.productSize);
    this.productShadow.set(cfg.settings.productShadow);
    this.productShadowAmount.set(cfg.settings.productShadowAmount);
    this.passportSize.set(cfg.settings.passportSize);
    this.passportWmm.set(cfg.settings.passportWmm);
    this.passportHmm.set(cfg.settings.passportHmm);
    this.passportDpi.set(cfg.settings.passportDpi);
    this.passportTargetKb.set(cfg.settings.passportTargetKb);
    this.selectedBrandId.set(cfg.settings.brandProfileId);
    this.brandLogoPlacement.set(cfg.settings.brandLogoPlacement);
  }
  readonly selectedResultItem = computed(() => {
    const sess = this.localSession();
    if (!sess || sess.items.length === 0) return null;
    const idx = Math.min(this.selectedResultIndex(), sess.items.length - 1);
    return sess.items[idx] ?? null;
  });

  currentRenderSettings(): BgRenderSettings {
    return {
      preset: this.activePreset(),
      bgType: this.bgType(),
      bgValue: this.bgValue(),
      aspectRatio: this.aspectRatio(),
      productSize: this.productSize(),
      productShadow: this.productShadow(),
      productShadowAmount: this.productShadowAmount(),
      passportSize: this.passportSize(),
      passportWmm: this.passportWmm(),
      passportHmm: this.passportHmm(),
      passportDpi: this.passportDpi(),
      passportTargetKb: this.passportTargetKb(),
      brandProfileId: this.selectedBrandId(),
      brandLogoPlacement: this.brandLogoPlacement(),
    };
  }

  selectCorePreset(preset: BgPresetId): void {
    this.activePreset.set(preset);
    this.activeChipId.set(preset);
    if (preset === 'product') {
      this.mode.set('precise');
      this.bgType.set('color');
      this.bgValue.set('#FFFFFF');
      this.aspectRatio.set('1:1');
      this.productSize.set(2000);
      this.productShadow.set(true);
    } else if (preset === 'passport') {
      this.mode.set('precise');
      this.bgType.set('color');
      if (this.bgValue() !== '#DBEAFE') this.bgValue.set('#FFFFFF');
      this.aspectRatio.set('original');
      this.passportSize.set('35x45');
      this.passportWmm.set(35);
      this.passportHmm.set(45);
      this.passportDpi.set(300);
    } else if (preset === 'brand') {
      this.mode.set('precise');
      this.aspectRatio.set('original');
      const brand = this.brandService?.profiles()[0] ?? null;
      if (brand) {
        this.selectedBrandId.set(brand.id);
        this.bgType.set(brand.bgType);
        this.bgValue.set(brand.bgValue);
        this.brandLogoPlacement.set(brand.logoPlacement);
      }
    } else if (preset === 'plain') {
      this.bgType.set('transparent');
      this.bgValue.set('');
      this.aspectRatio.set('original');
    }
  }

  applyPreset(
    chipId: string,
    payload?: {
      mode?: BgQualityMode;
      bgType?: BgType;
      bgValue?: string;
      edgeCleanup?: number;
      defringe?: boolean;
      preset?: BgPresetId;
    }
  ): void {
    this.activeChipId.set(chipId);
    if (!payload) return;
    if (payload.preset !== undefined) {
      this.activePreset.set(payload.preset);
    } else if (chipId === 'product' || chipId === 'passport' || chipId === 'brand' || chipId === 'plain') {
      this.selectCorePreset(chipId);
      return;
    } else {
      this.activePreset.set('plain');
    }
    if (payload.mode) this.mode.set(payload.mode);
    if (payload.bgType) this.bgType.set(payload.bgType);
    if (payload.bgValue !== undefined) this.bgValue.set(payload.bgValue);
    if (payload.edgeCleanup !== undefined) {
      this.edgeCleanup.set(payload.edgeCleanup);
    }
    if (payload.defringe !== undefined) this.defringe.set(payload.defringe);
  }

  async addFiles(rawFiles: File[], replaceExisting = false): Promise<boolean> {
    this.errorMessage.set(null);
    if (!rawFiles || rawFiles.length === 0) return false;

    const currentCount = replaceExisting ? 0 : this.files().length;
    if (currentCount + rawFiles.length > BG_REMOVER_LIMITS.maxBatchFiles) {
      this.errorMessage.set(`Maximum batch size is ${BG_REMOVER_LIMITS.maxBatchFiles} images.`);
      return false;
    }

    const validated: BgInputFile[] = [];
    for (const file of rawFiles) {
      const entry = await this.validateAndReadImage(file);
      if (!entry) {
        validated.forEach((v) => URL.revokeObjectURL(v.previewUrl));
        return false;
      }
      validated.push(entry);
    }

    if (replaceExisting) {
      this.revokeInputPreviews();
      this.files.set(validated);
      this.activeFileId.set(validated[0]?.id ?? null);
    } else {
      this.files.update((prev) => [...prev, ...validated]);
      if (!this.activeFileId() && validated[0]) this.activeFileId.set(validated[0].id);
    }
    return true;
  }

  removeFile(id: string): void {
    const target = this.files().find((f) => f.id === id);
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
    }
    this.files.update((list) => list.filter((f) => f.id !== id));
    if (this.activeFileId() === id) {
      this.activeFileId.set(this.files()[0]?.id ?? null);
    }
  }

  renameInputFile(id: string, rawBaseName: string): void {
    const cleaned = rawBaseName.replace(/[\\/:*?"<>|]/g, '').replace(/\.[^.]+$/, '').trim();
    if (!cleaned) return;
    this.files.update((list) =>
      list.map((entry) => {
        if (entry.id !== id) return entry;
        const extMatch = entry.file.name.match(/\.[^.]+$/);
        const ext = extMatch ? extMatch[0] : `.${entry.extension || 'png'}`;
        const nextName = `${cleaned}${ext}`;
        if (nextName === entry.file.name) return entry;
        const renamed = new File([entry.file], nextName, {
          type: entry.file.type,
          lastModified: entry.file.lastModified,
        });
        return { ...entry, file: renamed };
      })
    );
  }

  setCustomBgImage(file: File | null): void {
    const prevUrl = this.customBgPreviewUrl();
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    if (!file) {
      this.customBgFile.set(null);
      this.customBgPreviewUrl.set(null);
      return;
    }
    this.customBgFile.set(file);
    this.customBgPreviewUrl.set(URL.createObjectURL(file));
    this.bgType.set('image');
  }

  async submitAndWait(
    router: Router,
    perImageEdits?: {
      masks: (Blob | null)[];
      configs: BgPerImageInputConfig[];
    }
  ): Promise<void> {
    const list = this.files();
    if (list.length === 0 || this.isProcessing()) return;

    this.errorMessage.set(null);
    this.isProcessing.set(true);
    this.progress.set(2);

    const estSec = estimateProcessingSeconds(list, this.mode());
    this.etaSeconds.set(estSec);

    const startedAt = Date.now();
    let serverFloor = 8;
    const progressTimer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const curveTarget = 8 + 80 * (1 - Math.exp(-elapsed / Math.max(4000, estSec * 700)));
      const target = Math.min(89, Math.max(serverFloor, curveTarget));
      const current = this.progress();
      if (current < target) {
        const step = Math.max(0.35, (target - current) * 0.14);
        this.progress.set(Math.min(target, +(current + step).toFixed(1)));
      }
      const rem = Math.max(1, Math.round(estSec - elapsed / 1000));
      this.etaSeconds.set(rem);
    }, 150);

    // Part 4: Check browser client-side segmentation runner for small images (<= 2 MP)
    const clientRunner = resolveClientSegmentationRunner(list);
    if (clientRunner) {
      try {
        const fgBlob = await clientRunner(list[0].file);
        clearInterval(progressTimer);
        const origBlob = list[0].file;
        const baseSettings = this.currentRenderSettings();
        const brand = this.brandService?.getById(baseSettings.brandProfileId) ?? null;
        const rendered = await renderConfiguredOutput({
          fgBlob,
          origBlob,
          settings: baseSettings,
          bgImgBitmap: null,
          brandProfile: brand,
          faceDetected: false,
          faceCenterX: 0,
          faceCenterY: 0,
        });
        const origUrl = URL.createObjectURL(origBlob);
        const alignedOrigUrl = rendered.alignedOriginalBlob ? URL.createObjectURL(rendered.alignedOriginalBlob) : null;
        const localItem: BgLocalResultItem = {
          fileId: 'local-1',
          originalFilename: list[0].file.name,
          width: list[0].width,
          height: list[0].height,
          outputWidth: rendered.width,
          outputHeight: rendered.height,
          outputFormat: rendered.format,
          hasShadow: rendered.hasShadow,
          status: 'COMPLETED',
          processingMs: Date.now() - startedAt,
          modelUsed: 'browser-onnx',
          executionSource: 'browser',
          needsEdgeReview: false,
          faceDetected: false,
          faceCenterX: 0,
          faceCenterY: 0,
          warning: null,
          error: null,
          settings: baseSettings,
          originalBlob: origBlob,
          alignedOriginalBlob: rendered.alignedOriginalBlob,
          foregroundBlob: fgBlob,
          resultBlob: rendered.blob,
          originalUrl: origUrl,
          alignedOriginalUrl: alignedOrigUrl,
          foregroundUrl: URL.createObjectURL(fgBlob),
          resultUrl: URL.createObjectURL(rendered.blob),
        };
        const localSess: BgLocalSession = {
          jobId: `local-${Date.now()}`,
          mode: this.mode(),
          bgType: baseSettings.bgType,
          bgValue: baseSettings.bgValue,
          executionSource: 'browser',
          items: [localItem],
          zipBlob: null,
          zipUrl: null,
        };
        this.revokeResultSessionUrls();
        this.localSession.set(localSess);
        this.selectedResultIndex.set(0);
        await this.saveToIndexedDb(localSess);
        this.progress.set(100);
        this.etaSeconds.set(null);
        this.isProcessing.set(false);
        await this.navigate(router, 'result');
        return;
      } catch {
        // Gracefully fall back to secure server if browser inference fails
      }
    }

    let createdJobId: string | null = null;
    try {
      const settings = this.currentRenderSettings();
      const perItemOpts = perImageEdits?.configs.map((c) => ({
        mode: c.mode,
        autoEdge: c.autoEdge,
        edgeCleanup: c.edgeCleanup,
        defringe: c.defringe,
        bgType: c.settings.bgType,
        bgValue: c.settings.bgValue,
      }));
      const created = await this.api.submitJob({
        files: list.map((f) => f.file),
        mode: this.mode(),
        autoEdge: this.autoEdge(),
        edgeCleanup: this.edgeCleanup(),
        defringe: this.defringe(),
        bgType: settings.bgType,
        bgValue: settings.bgValue,
        bgImage: this.customBgFile(),
        perImageMasks: perImageEdits?.masks,
        perImageOptions: perItemOpts,
      });
      createdJobId = created.jobId;
      serverFloor = Math.max(12, Math.min(88, created.progress * 0.88));

      const finalJob = await this.api.pollJobUntilDone(created.jobId, (job) => {
        if (job.status === 'QUEUED' || job.status === 'PROCESSING') {
          serverFloor = Math.max(serverFloor, Math.min(88, job.progress * 0.88));
        }
      });

      clearInterval(progressTimer);

      if (finalJob.status === 'FAILED') {
        this.errorMessage.set(finalJob.error || 'Background removal failed.');
        return;
      }

      // Record measured run times locally for future ETA estimates
      for (const it of finalJob.items) {
        if (it.status === 'COMPLETED' && it.processingMs > 0) {
          recordProcessingDuration(this.mode(), (it.width * it.height) / 1_000_000, it.processingMs);
        }
      }

      await this.easeProgressTo(93, 200);
      const local = await this.materializeLocally(
        finalJob,
        settings,
        perImageEdits?.configs.map((c) => c.settings)
      );
      this.revokeResultSessionUrls();
      this.localSession.set(local);
      this.selectedResultIndex.set(0);
      await this.saveToIndexedDb(local);
      await this.easeProgressTo(100, 260);
      await this.navigate(router, 'result');
    } catch (err: any) {
      clearInterval(progressTimer);
      const msg = err?.status === 403
        ? 'Server rejected the request (403 Forbidden). Make sure the Acklet 2 backend is running on port 8080.'
        : (err?.error?.message || err?.message || 'Failed to process image on server.');
      this.errorMessage.set(msg);
    } finally {
      clearInterval(progressTimer);
      if (createdJobId) {
        try {
          await this.api.deleteJob(createdJobId);
        } catch {
          // Ignore if already deleted/expired
        }
      }
      this.etaSeconds.set(null);
      this.isProcessing.set(false);
    }
  }

  /**
   * Part 1B: Re-run segmentation using user's edited brush/eraser mask on the stored original image (no re-upload).
   * Preserves all current output settings (preset, background, aspect ratio, format).
   */
  async rerunWithEditedMask(fileId: string, maskBlob: Blob): Promise<boolean> {
    const sess = this.localSession();
    const item = sess?.items.find((i) => i.fileId === fileId);
    if (!sess || !item?.originalBlob || this.isProcessing()) return false;

    this.isProcessing.set(true);
    this.errorMessage.set(null);
    let createdJobId: string | null = null;
    try {
      const origFile = new File([item.originalBlob], item.originalFilename, {
        type: item.originalBlob.type || 'image/png',
      });
      const created = await this.api.submitJob({
        files: [origFile],
        mode: this.mode(),
        autoEdge: false,
        edgeCleanup: 0,
        defringe: this.defringe(),
        bgType: item.settings.bgType,
        bgValue: item.settings.bgValue,
        bgImage: this.customBgFile(),
        maskBlob,
      });
      createdJobId = created.jobId;
      const finalJob = await this.api.pollJobUntilDone(created.jobId, () => {});
      const out = finalJob.items[0];
      if (!out || out.status !== 'COMPLETED' || !out.foregroundUrl) {
        this.errorMessage.set(out?.error || 'Mask re-run failed.');
        return false;
      }

      const newFgBlob = await this.fetchBlob(out.foregroundUrl);
      const newFgUrl = URL.createObjectURL(newFgBlob);
      const brand = this.brandService?.getById(item.settings.brandProfileId) ?? null;
      const bgImgBitmap = item.settings.bgType === 'image' && this.customBgFile()
        ? await createImageBitmap(this.customBgFile()!)
        : null;
      const rendered = await renderConfiguredOutput({
        fgBlob: newFgBlob,
        origBlob: item.originalBlob,
        settings: item.settings,
        bgImgBitmap,
        brandProfile: brand,
        faceDetected: Boolean(out.faceDetected),
        faceCenterX: out.faceCenterX ?? 0,
        faceCenterY: out.faceCenterY ?? 0,
      });
      bgImgBitmap?.close();

      const newResUrl = URL.createObjectURL(rendered.blob);
      const newAlignedOrigUrl = rendered.alignedOriginalBlob ? URL.createObjectURL(rendered.alignedOriginalBlob) : null;
      if (item.foregroundUrl) URL.revokeObjectURL(item.foregroundUrl);
      if (item.alignedOriginalUrl) URL.revokeObjectURL(item.alignedOriginalUrl);
      if (item.resultUrl && item.resultUrl !== item.foregroundUrl) URL.revokeObjectURL(item.resultUrl);

      const updatedItems = sess.items.map((cur) =>
        cur.fileId === fileId
          ? {
              ...cur,
              modelUsed: out.modelUsed,
              needsEdgeReview: Boolean(out.needsEdgeReview),
              faceDetected: Boolean(out.faceDetected),
              faceCenterX: out.faceCenterX ?? cur.faceCenterX,
              faceCenterY: out.faceCenterY ?? cur.faceCenterY,
              outputWidth: rendered.width,
              outputHeight: rendered.height,
              outputFormat: rendered.format,
              hasShadow: rendered.hasShadow,
              alignedOriginalBlob: rendered.alignedOriginalBlob,
              alignedOriginalUrl: newAlignedOrigUrl,
              foregroundBlob: newFgBlob,
              foregroundUrl: newFgUrl,
              resultBlob: rendered.blob,
              resultUrl: newResUrl,
            }
          : cur
      );

      let zipBlob = sess.zipBlob;
      let zipUrl = sess.zipUrl;
      if (updatedItems.filter((i) => i.resultBlob).length > 1) {
        if (zipUrl) URL.revokeObjectURL(zipUrl);
        zipBlob = await this.buildZipBlob(updatedItems);
        zipUrl = URL.createObjectURL(zipBlob);
      }

      const nextSess: BgLocalSession = { ...sess, items: updatedItems, zipBlob, zipUrl };
      this.localSession.set(nextSess);
      await this.saveToIndexedDb(nextSess);
      return true;
    } catch (err: any) {
      this.errorMessage.set(err?.error?.message || err?.message || 'Failed to re-run with edited mask.');
      return false;
    } finally {
      if (createdJobId) {
        try {
          await this.api.deleteJob(createdJobId);
        } catch {
          // Ignore cleanup errors
        }
      }
      this.isProcessing.set(false);
    }
  }

  /**
   * Instant client-side Canvas 2D recompositing across ALL items (zero server calls).
   */
  async recompositeLocally(bgType: BgType, bgValue: string, bgImage: File | null = null): Promise<void> {
    this.bgType.set(bgType);
    this.bgValue.set(bgValue);
    if (bgImage) this.setCustomBgImage(bgImage);
    await this.recompositeWithSettings({ bgType, bgValue }, null, bgImage);
  }

  /**
   * Instant client-side Canvas 2D recompositing for a single item (Part 3 per-image Customize)
   * or all items when targetFileId is null.
   */
  async recompositeWithSettings(
    partial: Partial<BgRenderSettings>,
    targetFileId: string | null = null,
    bgImage: File | null = null
  ): Promise<void> {
    const sess = this.localSession();
    if (!sess || this.isRecomposing()) return;

    if (targetFileId === null) {
      if (partial.aspectRatio !== undefined) this.aspectRatio.set(partial.aspectRatio);
      if (partial.preset !== undefined) this.activePreset.set(partial.preset);
      if (partial.bgType !== undefined) this.bgType.set(partial.bgType);
      if (partial.bgValue !== undefined) this.bgValue.set(partial.bgValue);
      if (partial.productSize !== undefined) this.productSize.set(partial.productSize);
      if (partial.productShadow !== undefined) this.productShadow.set(partial.productShadow);
      if (partial.productShadowAmount !== undefined) this.productShadowAmount.set(partial.productShadowAmount);
      if (partial.passportSize !== undefined) this.passportSize.set(partial.passportSize);
      if (partial.passportDpi !== undefined) this.passportDpi.set(partial.passportDpi);
      if (partial.passportTargetKb !== undefined) this.passportTargetKb.set(partial.passportTargetKb);
      if (partial.brandProfileId !== undefined) this.selectedBrandId.set(partial.brandProfileId);
      if (partial.brandLogoPlacement !== undefined) this.brandLogoPlacement.set(partial.brandLogoPlacement);
    }

    this.isRecomposing.set(true);
    this.errorMessage.set(null);
    try {
      const bgBitmap = (partial.bgType ?? this.bgType()) === 'image' && (bgImage ?? this.customBgFile())
        ? await createImageBitmap((bgImage ?? this.customBgFile())!)
        : null;

      const updatedItems: BgLocalResultItem[] = [];
      for (const item of sess.items) {
        if (item.status !== 'COMPLETED' || !item.foregroundBlob) {
          updatedItems.push(item);
          continue;
        }
        if (targetFileId !== null && item.fileId !== targetFileId) {
          updatedItems.push(item);
          continue;
        }

        const nextSettings: BgRenderSettings = { ...item.settings, ...partial };
        const brand = this.brandService?.getById(nextSettings.brandProfileId) ?? null;
        const rendered = await renderConfiguredOutput({
          fgBlob: item.foregroundBlob,
          origBlob: item.originalBlob,
          settings: nextSettings,
          bgImgBitmap: bgBitmap,
          brandProfile: brand,
          faceDetected: item.faceDetected,
          faceCenterX: item.faceCenterX,
          faceCenterY: item.faceCenterY,
        });

        if (item.resultUrl && item.resultUrl !== item.foregroundUrl) {
          URL.revokeObjectURL(item.resultUrl);
        }
        if (item.alignedOriginalUrl) {
          URL.revokeObjectURL(item.alignedOriginalUrl);
        }
        const newUrl = URL.createObjectURL(rendered.blob);
        const newAlignedOrigUrl = rendered.alignedOriginalBlob ? URL.createObjectURL(rendered.alignedOriginalBlob) : null;

        updatedItems.push({
          ...item,
          settings: nextSettings,
          outputWidth: rendered.width,
          outputHeight: rendered.height,
          outputFormat: rendered.format,
          hasShadow: rendered.hasShadow,
          alignedOriginalBlob: rendered.alignedOriginalBlob,
          alignedOriginalUrl: newAlignedOrigUrl,
          resultBlob: rendered.blob,
          resultUrl: newUrl,
        });
      }

      bgBitmap?.close();

      let nextZipBlob = sess.zipBlob;
      let nextZipUrl = sess.zipUrl;
      if (updatedItems.filter((i) => i.resultBlob).length > 1) {
        if (nextZipUrl) URL.revokeObjectURL(nextZipUrl);
        nextZipBlob = await this.buildZipBlob(updatedItems);
        nextZipUrl = URL.createObjectURL(nextZipBlob);
      }

      const nextSession: BgLocalSession = {
        ...sess,
        bgType: targetFileId === null && partial.bgType ? partial.bgType : sess.bgType,
        bgValue: targetFileId === null && partial.bgValue !== undefined ? partial.bgValue : sess.bgValue,
        items: updatedItems,
        zipBlob: nextZipBlob,
        zipUrl: nextZipUrl,
      };
      this.localSession.set(nextSession);
      await this.saveToIndexedDb(nextSession);
    } catch (err: any) {
      this.errorMessage.set(err?.message || 'Failed to update background.');
    } finally {
      this.isRecomposing.set(false);
    }
  }

  async restoreFromIndexedDbIfEmpty(): Promise<boolean> {
    if (this.localSession()) return true;
    if (typeof indexedDB === 'undefined') return false;
    try {
      const db = await this.openDb();
      const stored = await new Promise<any>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (!stored || !Array.isArray(stored.items) || stored.items.length === 0) return false;

      const fallbackSettings = this.currentRenderSettings();
      const items: BgLocalResultItem[] = stored.items.map((it: any) => {
        const origUrl = it.originalBlob ? URL.createObjectURL(it.originalBlob) : null;
        const alignedOrigUrl = it.alignedOriginalBlob ? URL.createObjectURL(it.alignedOriginalBlob) : null;
        const fgUrl = it.foregroundBlob ? URL.createObjectURL(it.foregroundBlob) : null;
        const resUrl = it.resultBlob ? URL.createObjectURL(it.resultBlob) : fgUrl;
        return {
          ...it,
          settings: it.settings ?? fallbackSettings,
          outputWidth: it.outputWidth ?? it.width,
          outputHeight: it.outputHeight ?? it.height,
          outputFormat: it.outputFormat ?? 'png',
          hasShadow: Boolean(it.hasShadow),
          executionSource: it.executionSource ?? 'server',
          needsEdgeReview: Boolean(it.needsEdgeReview),
          faceDetected: Boolean(it.faceDetected),
          faceCenterX: it.faceCenterX ?? 0,
          faceCenterY: it.faceCenterY ?? 0,
          originalUrl: origUrl,
          alignedOriginalUrl: alignedOrigUrl,
          foregroundUrl: fgUrl,
          resultUrl: resUrl,
        };
      });
      const zipUrl = stored.zipBlob ? URL.createObjectURL(stored.zipBlob) : null;
      this.localSession.set({
        jobId: stored.jobId,
        mode: stored.mode,
        bgType: stored.bgType,
        bgValue: stored.bgValue,
        executionSource: stored.executionSource ?? 'server',
        items,
        zipBlob: stored.zipBlob ?? null,
        zipUrl,
      });
      this.bgType.set(stored.bgType);
      this.bgValue.set(stored.bgValue);
      return true;
    } catch {
      return false;
    }
  }

  resetAll(): void {
    this.revokeInputPreviews();
    this.revokeResultSessionUrls();
    const bgPrev = this.customBgPreviewUrl();
    if (bgPrev) URL.revokeObjectURL(bgPrev);
    this.files.set([]);
    this.activeFileId.set(null);
    this.customBgFile.set(null);
    this.customBgPreviewUrl.set(null);
    this.localSession.set(null);
    this.selectedResultIndex.set(0);
    this.progress.set(0);
    this.etaSeconds.set(null);
    this.errorMessage.set(null);
    this.isProcessing.set(false);
    void this.clearIndexedDb();
  }

  async navigate(router: Router, screen: '' | 'upload' | 'result'): Promise<void> {
    const cur = router.url.toLowerCase();
    const prefix = cur.startsWith('/tools/background-remover') ? '/tools/background-remover' : '/background-remover';
    const target = screen ? `${prefix}/${screen}` : prefix;
    await router.navigateByUrl(target);
  }

  private easeProgressTo(target: number, durationMs: number): Promise<void> {
    const start = this.progress();
    if (start >= target) {
      this.progress.set(target);
      return Promise.resolve();
    }
    const steps = Math.max(4, Math.round(durationMs / 40));
    let stepIdx = 0;
    return new Promise((resolve) => {
      const id = setInterval(() => {
        stepIdx++;
        const t = Math.min(1, stepIdx / steps);
        const eased = 1 - Math.pow(1 - t, 2);
        this.progress.set(Math.round(start + (target - start) * eased));
        if (stepIdx >= steps) {
          clearInterval(id);
          this.progress.set(target);
          resolve();
        }
      }, 40);
    });
  }

  private async materializeLocally(
    job: BgJobResponse,
    baseSettings: BgRenderSettings,
    perItemSettings?: BgRenderSettings[]
  ): Promise<BgLocalSession> {
    const bgImgBitmap = this.customBgFile()
      ? await createImageBitmap(this.customBgFile()!)
      : null;

    const items: BgLocalResultItem[] = [];
    for (let idx = 0; idx < job.items.length; idx++) {
      const it = job.items[idx];
      const itemSettings = perItemSettings?.[idx] ?? baseSettings;
      const brand = this.brandService?.getById(itemSettings.brandProfileId) ?? null;
      const needsClientLayout =
        itemSettings.preset === 'product' ||
        itemSettings.preset === 'passport' ||
        (itemSettings.preset === 'brand' && !!brand) ||
        itemSettings.aspectRatio !== 'original';

      if (it.status !== 'COMPLETED') {
        items.push({
          fileId: it.fileId,
          originalFilename: it.originalFilename,
          width: it.width,
          height: it.height,
          outputWidth: it.width,
          outputHeight: it.height,
          outputFormat: 'png',
          hasShadow: false,
          status: it.status,
          processingMs: it.processingMs,
          modelUsed: it.modelUsed,
          executionSource: 'server',
          needsEdgeReview: Boolean(it.needsEdgeReview),
          faceDetected: Boolean(it.faceDetected),
          faceCenterX: it.faceCenterX ?? 0,
          faceCenterY: it.faceCenterY ?? 0,
          warning: it.warning,
          error: it.error,
          settings: itemSettings,
          originalBlob: null,
          foregroundBlob: null,
          resultBlob: null,
          originalUrl: null,
          foregroundUrl: null,
          resultUrl: null,
        });
        continue;
      }

      const [origBlob, fgBlob, resBlob] = await Promise.all([
        it.originalUrl ? this.fetchBlob(it.originalUrl) : Promise.resolve(null),
        it.foregroundUrl ? this.fetchBlob(it.foregroundUrl) : Promise.resolve(null),
        it.resultUrl ? this.fetchBlob(it.resultUrl) : Promise.resolve(null),
      ]);

      let finalResBlob = resBlob ?? fgBlob;
      let alignedOriginalBlob: Blob | null = null;
      let outputFormat: 'png' | 'jpg' = 'png';
      let outputWidth = it.width;
      let outputHeight = it.height;
      let hasShadow = false;

      if (needsClientLayout && fgBlob) {
        const rendered = await renderConfiguredOutput({
          fgBlob,
          origBlob,
          settings: itemSettings,
          bgImgBitmap,
          brandProfile: brand,
          faceDetected: Boolean(it.faceDetected),
          faceCenterX: it.faceCenterX ?? 0,
          faceCenterY: it.faceCenterY ?? 0,
        });
        finalResBlob = rendered.blob;
        alignedOriginalBlob = rendered.alignedOriginalBlob;
        outputFormat = rendered.format;
        outputWidth = rendered.width;
        outputHeight = rendered.height;
        hasShadow = rendered.hasShadow;
      }

      const fgUrl = fgBlob ? URL.createObjectURL(fgBlob) : null;
      const origUrl = origBlob ? URL.createObjectURL(origBlob) : null;
      const alignedOrigUrl = alignedOriginalBlob ? URL.createObjectURL(alignedOriginalBlob) : null;
      const resUrl = finalResBlob ? URL.createObjectURL(finalResBlob) : fgUrl;

      items.push({
        fileId: it.fileId,
        originalFilename: it.originalFilename,
        width: it.width,
        height: it.height,
        outputWidth,
        outputHeight,
        outputFormat,
        hasShadow,
        status: it.status,
        processingMs: it.processingMs,
        modelUsed: it.modelUsed,
        executionSource: 'server',
        needsEdgeReview: Boolean(it.needsEdgeReview),
        faceDetected: Boolean(it.faceDetected),
        faceCenterX: it.faceCenterX ?? 0,
        faceCenterY: it.faceCenterY ?? 0,
        warning: it.warning,
        error: it.error,
        settings: itemSettings,
        originalBlob: origBlob,
        alignedOriginalBlob,
        foregroundBlob: fgBlob,
        resultBlob: finalResBlob,
        originalUrl: origUrl,
        alignedOriginalUrl: alignedOrigUrl,
        foregroundUrl: fgUrl,
        resultUrl: resUrl,
      });
    }

    bgImgBitmap?.close();

    let zipBlob: Blob | null = null;
    let zipUrl: string | null = null;
    if (items.filter((i) => i.resultBlob).length > 1) {
      zipBlob = await this.buildZipBlob(items);
      zipUrl = URL.createObjectURL(zipBlob);
    }

    return {
      jobId: job.jobId,
      mode: job.mode,
      bgType: (job.bgType as BgType) || 'transparent',
      bgValue: job.bgValue || '',
      executionSource: 'server',
      items,
      zipBlob,
      zipUrl,
    };
  }

  private async fetchBlob(url: string): Promise<Blob> {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Failed to fetch output (${resp.status})`);
    return resp.blob();
  }

  private async buildZipBlob(items: BgLocalResultItem[]): Promise<Blob> {
    const zip = new JSZip();
    const used = new Set<string>();
    for (const item of items) {
      if (!item.resultBlob) continue;
      const base = item.originalFilename.replace(/\.[^.]+$/, '') || item.fileId;
      const shadowTag = item.hasShadow ? '-shadow' : '';
      let name = `${base}-nobg${shadowTag}.${item.outputFormat}`;
      let n = 1;
      while (used.has(name)) {
        name = `${base}-nobg${shadowTag}-${++n}.${item.outputFormat}`;
      }
      used.add(name);
      zip.file(name, item.resultBlob);
    }
    return zip.generateAsync({ type: 'blob' });
  }

  private async validateAndReadImage(file: File): Promise<BgInputFile | null> {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const validExt = (BG_REMOVER_LIMITS.acceptedExtensions as readonly string[]).includes(ext);
    const validMime = !file.type || (BG_REMOVER_LIMITS.acceptedMimeTypes as readonly string[]).includes(file.type.toLowerCase());
    if (!validExt && !validMime) {
      this.errorMessage.set(`Unsupported format '${file.name}'. Please use JPG, PNG, or WebP.`);
      return null;
    }
    if (file.size > BG_REMOVER_LIMITS.maxFileSizeBytes) {
      this.errorMessage.set(`File '${file.name}' exceeds the 25 MB limit.`);
      return null;
    }
    const previewUrl = URL.createObjectURL(file);
    try {
      const dims = await this.probeDimensions(previewUrl);
      if (Math.max(dims.width, dims.height) > BG_REMOVER_LIMITS.maxDimensionPx) {
        URL.revokeObjectURL(previewUrl);
        this.errorMessage.set(`Image '${file.name}' exceeds max dimension of ${BG_REMOVER_LIMITS.maxDimensionPx} px.`);
        return null;
      }
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl,
        width: dims.width,
        height: dims.height,
        sizeBytes: file.size,
        extension: ext || 'png',
      };
    } catch {
      URL.revokeObjectURL(previewUrl);
      this.errorMessage.set(`Could not decode '${file.name}'. Please upload a valid JPG, PNG, or WebP image.`);
      return null;
    }
  }

  private probeDimensions(url: string): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error('decode failed'));
      img.src = url;
    });
  }

  private revokeInputPreviews(): void {
    for (const f of this.files()) {
      URL.revokeObjectURL(f.previewUrl);
    }
  }

  private revokeResultSessionUrls(): void {
    const sess = this.localSession();
    if (!sess) return;
    if (sess.zipUrl) URL.revokeObjectURL(sess.zipUrl);
    for (const it of sess.items) {
      if (it.originalUrl) URL.revokeObjectURL(it.originalUrl);
      if (it.alignedOriginalUrl) URL.revokeObjectURL(it.alignedOriginalUrl);
      if (it.foregroundUrl) URL.revokeObjectURL(it.foregroundUrl);
      if (it.resultUrl && it.resultUrl !== it.foregroundUrl) URL.revokeObjectURL(it.resultUrl);
    }
  }

  async renameResultItem(fileId: string, rawBaseName: string): Promise<void> {
    const sess = this.localSession();
    if (!sess) return;
    const cleaned = rawBaseName.replace(/[\\/:*?"<>|]/g, '').replace(/\.[^.]+$/, '').trim();
    if (!cleaned) return;
    const updatedItems = sess.items.map((it) => {
      if (it.fileId !== fileId) return it;
      const extMatch = it.originalFilename.match(/\.[^.]+$/);
      const ext = extMatch ? extMatch[0] : `.${it.outputFormat || 'png'}`;
      return { ...it, originalFilename: `${cleaned}${ext}` };
    });
    let nextZipBlob = sess.zipBlob;
    let nextZipUrl = sess.zipUrl;
    if (updatedItems.filter((i) => i.resultBlob).length > 1) {
      if (nextZipUrl) URL.revokeObjectURL(nextZipUrl);
      nextZipBlob = await this.buildZipBlob(updatedItems);
      nextZipUrl = URL.createObjectURL(nextZipBlob);
    }
    const nextSess: BgLocalSession = { ...sess, items: updatedItems, zipBlob: nextZipBlob, zipUrl: nextZipUrl };
    this.localSession.set(nextSess);
    await this.saveToIndexedDb(nextSess);
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async saveToIndexedDb(sess: BgLocalSession): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await this.openDb();
      const payload = {
        jobId: sess.jobId,
        mode: sess.mode,
        bgType: sess.bgType,
        bgValue: sess.bgValue,
        executionSource: sess.executionSource,
        zipBlob: sess.zipBlob,
        items: sess.items.map((it) => ({
          fileId: it.fileId,
          originalFilename: it.originalFilename,
          width: it.width,
          height: it.height,
          outputWidth: it.outputWidth,
          outputHeight: it.outputHeight,
          outputFormat: it.outputFormat,
          hasShadow: it.hasShadow,
          status: it.status,
          processingMs: it.processingMs,
          modelUsed: it.modelUsed,
          executionSource: it.executionSource,
          needsEdgeReview: it.needsEdgeReview,
          faceDetected: it.faceDetected,
          faceCenterX: it.faceCenterX,
          faceCenterY: it.faceCenterY,
          warning: it.warning,
          error: it.error,
          settings: it.settings,
          originalBlob: it.originalBlob,
          alignedOriginalBlob: it.alignedOriginalBlob ?? null,
          foregroundBlob: it.foregroundBlob,
          resultBlob: it.resultBlob,
        })),
      };
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(payload, IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore quota/private-mode errors
    }
  }

  private async clearIndexedDb(): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch {
      // Ignore
    }
  }
}
