// apps/tool-watermark-remover/src/services/wm-remover-state.service.ts
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import JSZip from 'jszip';
import {
  WM_REMOVER_LIMITS,
  WmDetectedRegion,
  WmInputFile,
  WmJobItemResponse,
  WmJobResponse,
  WmJobStatus,
  WmOutputFormat,
  WmRemovalMode,
  WmSensitivity,
} from '../models/wm-remover.models';
import { WmRemoverApiService } from './wm-remover-api.service';

export interface WmLocalResultItem {
  fileId: string;
  originalFilename: string;
  width: number;
  height: number;
  outputFormat: string;
  status: WmJobStatus;
  progress: number;
  detectedRegions: WmDetectedRegion[];
  processingMs: number;
  methodUsed: string | null;
  needsReview: boolean;
  warning: string | null;
  error: string | null;
  originalBlob: Blob | null;
  maskBlob: Blob | null;
  resultBlob: Blob | null;
  originalUrl: string | null;
  maskUrl: string | null;
  resultUrl: string | null;
}

export interface WmLocalSession {
  jobId: string;
  mode: string;
  useOcr: boolean;
  outputFormat: string;
  totalFiles: number;
  completedFiles: number;
  failedFiles: number;
  qualityReviewCount: number;
  items: WmLocalResultItem[];
  zipBlob: Blob | null;
  zipUrl: string | null;
}

const IDB_NAME = 'acklet-wm-remover-local';
const IDB_STORE = 'sessions';
const IDB_KEY = 'latest';

@Injectable({ providedIn: 'root' })
export class WmRemoverStateService {
  private readonly api = inject(WmRemoverApiService);

  readonly files = signal<WmInputFile[]>([]);
  readonly activeFileId = signal<string | null>(null);
  readonly mode = signal<WmRemovalMode>('inpaint');
  readonly useOcr = signal<boolean>(true);
  readonly sensitivity = signal<WmSensitivity>('high');
  readonly outputFormat = signal<WmOutputFormat>('original');

  readonly detectedRegions = signal<WmDetectedRegion[]>([]);
  readonly isDetecting = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly errorMessage = signal<string | null>(null);
  readonly noticeMessage = signal<string | null>(null);
  readonly activeChipId = signal<string | null>(null);
  readonly localSession = signal<WmLocalSession | null>(null);
  readonly selectedResultIndex = signal<number>(0);

  readonly hasFiles = computed(() => this.files().length > 0);
  readonly primaryFile = computed(() => {
    const list = this.files();
    if (list.length === 0) return null;
    const activeId = this.activeFileId();
    return (activeId ? list.find((f) => f.id === activeId) : null) ?? list[0] ?? null;
  });

  setActiveFile(id: string): void {
    if (this.files().some((f) => f.id === id)) {
      this.activeFileId.set(id);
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
  readonly isBatch = computed(() => this.files().length > 1);
  readonly canUseBatchClean = computed(() => this.files().length >= 3);
  readonly selectedResultItem = computed(() => {
    const sess = this.localSession();
    if (!sess || sess.items.length === 0) return null;
    const idx = Math.min(this.selectedResultIndex(), sess.items.length - 1);
    return sess.items[idx] ?? null;
  });

  applyPreset(
    chipId: string,
    payload?: {
      mode?: WmRemovalMode;
      useOcr?: boolean;
      sensitivity?: WmSensitivity;
      outputFormat?: WmOutputFormat;
    }
  ): void {
    this.activeChipId.set(chipId);
    if (!payload) return;
    if (payload.mode) {
      this.mode.set(payload.mode === 'semi-transparent' && !this.canUseBatchClean() ? 'inpaint' : payload.mode);
    }
    if (payload.useOcr !== undefined) this.useOcr.set(payload.useOcr);
    // Sensitivity remains fixed at High internally
    this.sensitivity.set('high');
    if (payload.outputFormat) this.outputFormat.set(payload.outputFormat);
  }

  async addFiles(rawFiles: File[], replaceExisting = false): Promise<boolean> {
    this.errorMessage.set(null);
    if (!rawFiles || rawFiles.length === 0) return false;

    const cur = replaceExisting ? 0 : this.files().length;
    if (cur + rawFiles.length > WM_REMOVER_LIMITS.maxBatchFiles) {
      this.errorMessage.set(`Maximum batch size is ${WM_REMOVER_LIMITS.maxBatchFiles} images.`);
      return false;
    }

    const validated: WmInputFile[] = [];
    for (const file of rawFiles) {
      const item = await this.validateAndReadImage(file);
      if (!item) {
        validated.forEach((v) => URL.revokeObjectURL(v.previewUrl));
        return false;
      }
      validated.push(item);
    }

    if (replaceExisting) {
      this.revokePreviews();
      this.files.set(validated);
      this.activeFileId.set(validated[0]?.id ?? null);
      this.detectedRegions.set([]);
    } else {
      this.files.update((prev) => [...prev, ...validated]);
      if (!this.activeFileId() && validated[0]) {
        this.activeFileId.set(validated[0].id);
      }
    }
    if (this.files().length < 3 && this.mode() === 'semi-transparent') {
      this.mode.set('inpaint');
    }
    return true;
  }

  removeFile(id: string): void {
    const target = this.files().find((f) => f.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    this.files.update((list) => list.filter((f) => f.id !== id));
    if (this.activeFileId() === id) {
      this.activeFileId.set(this.files()[0]?.id ?? null);
    }
    if (this.files().length < 3 && this.mode() === 'semi-transparent') {
      this.mode.set('inpaint');
    }
  }

  async runAutoDetect(): Promise<WmDetectedRegion[]> {
    const primary = this.primaryFile();
    if (!primary || this.isDetecting()) return [];
    this.isDetecting.set(true);
    this.errorMessage.set(null);
    try {
      const res = await this.api.detect(primary.file, this.useOcr(), 'high');
      this.detectedRegions.set(res.regions);
      return res.regions;
    } catch (err: any) {
      const msg = err?.status === 403
        ? 'Server rejected the request (403 Forbidden). Make sure the Acklet 2 backend is running on port 8080.'
        : (err?.error?.message || err?.message || 'Auto-detection failed.');
      this.errorMessage.set(msg);
      return [];
    } finally {
      this.isDetecting.set(false);
    }
  }

  /**
   * Starts parallel removal with no queue screen: navigates immediately to the output view,
   * renders per-image progress bars, and reveals each image as soon as it finishes.
   */
  async submitAndWait(
    router: Router,
    maskBlob: Blob | null,
    regions: WmDetectedRegion[],
    perImageEdits?: { masks: (Blob | null)[]; regions: WmDetectedRegion[][] }
  ): Promise<void> {
    const list = this.files();
    if (list.length === 0 || this.isProcessing()) return;

    this.errorMessage.set(null);
    this.isProcessing.set(true);
    this.progress.set(5);

    let createdJobId: string | null = null;
    const materializedIds = new Set<string>();
    const pendingFetches: Promise<void>[] = [];

    try {
      const effectiveMode: WmRemovalMode = list.length >= 3 ? this.mode() : 'inpaint';
      const usePerImage = effectiveMode === 'inpaint' && !!perImageEdits;
      const created = await this.api.submitJob({
        files: list.map((f) => f.file),
        maskBlob,
        regions,
        perImageMasks: usePerImage ? perImageEdits.masks : undefined,
        perImageRegions: usePerImage ? perImageEdits.regions : undefined,
        mode: effectiveMode,
        sensitivity: 'high',
        useOcr: this.useOcr(),
        outputFormat: this.outputFormat(),
      });
      createdJobId = created.jobId;

      this.revokeResultSessionUrls();
      this.localSession.set(this.toSkeletonSession(created));
      this.selectedResultIndex.set(0);

      // Navigate immediately to Output so per-image progress bars and completed previews stream in live
      await this.navigate(router, 'result');

      const finalJob = await this.api.pollJobUntilDone(created.jobId, (job) => {
        this.progress.set(job.progress);
        this.mergeJobProgress(job, materializedIds, pendingFetches);
      });

      this.mergeJobProgress(finalJob, materializedIds, pendingFetches);
      await Promise.all(pendingFetches);

      if (finalJob.zipUrl) {
        try {
          const zipBlob = await this.fetchBlob(finalJob.zipUrl);
          const zipUrl = URL.createObjectURL(zipBlob);
          this.localSession.update((s) => (s ? { ...s, zipBlob, zipUrl } : s));
        } catch {
          // Individual downloads still work even if ZIP fetch fails
        }
      }

      const finalSess = this.localSession();
      if (finalSess) {
        await this.saveToIndexedDb(finalSess);
      }
      if (finalJob.status === 'FAILED' && finalJob.completedFiles === 0) {
        this.errorMessage.set(finalJob.error || 'Watermark removal failed.');
      }
      this.progress.set(100);
    } catch (err: any) {
      const msg = err?.status === 403
        ? 'Server rejected the request (403 Forbidden). Make sure the Acklet 2 backend is running on port 8080.'
        : (err?.error?.message || err?.message || 'Watermark removal failed on server.');
      this.errorMessage.set(msg);
    } finally {
      if (createdJobId) {
        try {
          await this.api.deleteJob(createdJobId);
        } catch {
          // Ignore if already purged/expired
        }
      }
      this.isProcessing.set(false);
    }
  }

  private toSkeletonSession(job: WmJobResponse): WmLocalSession {
    return {
      jobId: job.jobId,
      mode: job.mode,
      useOcr: job.useOcr,
      outputFormat: job.outputFormat,
      totalFiles: job.totalFiles,
      completedFiles: job.completedFiles,
      failedFiles: job.failedFiles,
      qualityReviewCount: job.qualityReviewCount ?? 0,
      zipBlob: null,
      zipUrl: null,
      items: job.items.map((it) => ({
        fileId: it.fileId,
        originalFilename: it.originalFilename,
        width: it.width,
        height: it.height,
        outputFormat: it.outputFormat,
        status: it.status,
        progress: it.progress ?? 0,
        detectedRegions: it.detectedRegions || [],
        processingMs: it.processingMs,
        methodUsed: it.methodUsed,
        needsReview: Boolean(it.needsReview),
        warning: it.warning,
        error: it.error,
        originalBlob: null,
        maskBlob: null,
        resultBlob: null,
        originalUrl: null,
        maskUrl: null,
        resultUrl: null,
      })),
    };
  }

  private mergeJobProgress(
    job: WmJobResponse,
    materializedIds: Set<string>,
    pendingFetches: Promise<void>[]
  ): void {
    this.localSession.update((sess) => {
      if (!sess || sess.jobId !== job.jobId) return sess;
      const items = sess.items.map((existing) => {
        const next = job.items.find((j) => j.fileId === existing.fileId);
        if (!next) return existing;
        return {
          ...existing,
          width: next.width || existing.width,
          height: next.height || existing.height,
          outputFormat: next.outputFormat || existing.outputFormat,
          status: next.status,
          progress: next.progress ?? existing.progress,
          detectedRegions: next.detectedRegions?.length ? next.detectedRegions : existing.detectedRegions,
          processingMs: next.processingMs || existing.processingMs,
          methodUsed: next.methodUsed ?? existing.methodUsed,
          needsReview: Boolean(next.needsReview),
          warning: next.warning ?? existing.warning,
          error: next.error ?? existing.error,
        };
      });
      return {
        ...sess,
        completedFiles: job.completedFiles,
        failedFiles: job.failedFiles,
        qualityReviewCount: job.qualityReviewCount ?? 0,
        items,
      };
    });

    for (const it of job.items) {
      if (it.status === 'COMPLETED' && !materializedIds.has(it.fileId)) {
        materializedIds.add(it.fileId);
        const task = this.materializeSingleItem(job.jobId, it);
        pendingFetches.push(task);
      }
    }
  }

  private async materializeSingleItem(jobId: string, it: WmJobItemResponse): Promise<void> {
    try {
      const [origBlob, maskBlob, resBlob] = await Promise.all([
        it.originalUrl ? this.fetchBlob(it.originalUrl) : Promise.resolve(null),
        it.maskUrl ? this.fetchBlob(it.maskUrl) : Promise.resolve(null),
        it.resultUrl ? this.fetchBlob(it.resultUrl) : Promise.resolve(null),
      ]);
      const originalUrl = origBlob ? URL.createObjectURL(origBlob) : null;
      const maskUrl = maskBlob ? URL.createObjectURL(maskBlob) : null;
      const resultUrl = resBlob ? URL.createObjectURL(resBlob) : null;

      this.localSession.update((sess) => {
        if (!sess || sess.jobId !== jobId) return sess;
        return {
          ...sess,
          items: sess.items.map((cur) =>
            cur.fileId === it.fileId
              ? {
                  ...cur,
                  status: 'COMPLETED',
                  progress: 100,
                  needsReview: Boolean(it.needsReview),
                  originalBlob: origBlob,
                  maskBlob,
                  resultBlob: resBlob,
                  originalUrl,
                  maskUrl,
                  resultUrl,
                }
              : cur
          ),
        };
      });
    } catch (err: any) {
      this.localSession.update((sess) => {
        if (!sess || sess.jobId !== jobId) return sess;
        return {
          ...sess,
          items: sess.items.map((cur) =>
            cur.fileId === it.fileId
              ? { ...cur, status: 'FAILED', progress: 100, error: err?.message || 'Failed to load result.' }
              : cur
          ),
        };
      });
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

      const items: WmLocalResultItem[] = stored.items.map((it: any) => ({
        ...it,
        progress: it.progress ?? 100,
        needsReview: Boolean(it.needsReview),
        originalUrl: it.originalBlob ? URL.createObjectURL(it.originalBlob) : null,
        maskUrl: it.maskBlob ? URL.createObjectURL(it.maskBlob) : null,
        resultUrl: it.resultBlob ? URL.createObjectURL(it.resultBlob) : null,
      }));
      const zipUrl = stored.zipBlob ? URL.createObjectURL(stored.zipBlob) : null;
      this.localSession.set({
        jobId: stored.jobId,
        mode: stored.mode,
        useOcr: stored.useOcr,
        outputFormat: stored.outputFormat,
        totalFiles: stored.totalFiles,
        completedFiles: stored.completedFiles,
        failedFiles: stored.failedFiles,
        qualityReviewCount: stored.qualityReviewCount ?? items.filter((i) => i.needsReview).length,
        items,
        zipBlob: stored.zipBlob ?? null,
        zipUrl,
      });
      return true;
    } catch {
      return false;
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
    let zipBlob = sess.zipBlob;
    let zipUrl = sess.zipUrl;
    if (updatedItems.filter((i) => i.resultBlob).length > 1) {
      if (zipUrl) URL.revokeObjectURL(zipUrl);
      const zip = new JSZip();
      const used = new Set<string>();
      for (const item of updatedItems) {
        if (!item.resultBlob) continue;
        const base = item.originalFilename.replace(/\.[^.]+$/, '') || item.fileId;
        const ext = (item.outputFormat || 'png').toLowerCase();
        let name = `${base}-cleaned.${ext}`;
        let n = 1;
        while (used.has(name)) name = `${base}-cleaned-${++n}.${ext}`;
        used.add(name);
        zip.file(name, item.resultBlob);
      }
      zipBlob = await zip.generateAsync({ type: 'blob' });
      zipUrl = URL.createObjectURL(zipBlob);
    }
    const nextSess: WmLocalSession = { ...sess, items: updatedItems, zipBlob, zipUrl };
    this.localSession.set(nextSess);
    await this.saveToIndexedDb(nextSess);
  }

  async continueCleaningFromResult(router: Router): Promise<void> {
    const sess = this.localSession();
    if (!sess || sess.items.length === 0) {
      await this.navigate(router, this.hasFiles() ? 'upload' : '');
      return;
    }

    const existingFiles = this.files();
    const nextFiles: File[] = [];
    for (let i = 0; i < sess.items.length; i++) {
      const item = sess.items[i];
      if (item.status === 'COMPLETED' && item.resultBlob) {
        const fmt = (item.outputFormat || 'png').toLowerCase();
        const ext = fmt === 'jpg' || fmt === 'jpeg' ? 'jpg' : fmt === 'webp' ? 'webp' : 'png';
        const mime = ext === 'jpg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
        const baseName = item.originalFilename.replace(/\.[^.]+$/, '') || `cleaned-${i + 1}`;
        nextFiles.push(new File([item.resultBlob], `${baseName}.${ext}`, { type: mime }));
      } else if (existingFiles[i]?.file) {
        nextFiles.push(existingFiles[i].file);
      }
    }

    if (nextFiles.length === 0) {
      await this.navigate(router, this.hasFiles() ? 'upload' : '');
      return;
    }

    const ok = await this.addFiles(nextFiles, true);
    if (ok) {
      this.progress.set(0);
      this.errorMessage.set(null);
      await this.navigate(router, 'upload');
    }
  }

  resetAll(): void {
    this.revokePreviews();
    this.revokeResultSessionUrls();
    this.files.set([]);
    this.activeFileId.set(null);
    this.detectedRegions.set([]);
    this.localSession.set(null);
    this.selectedResultIndex.set(0);
    this.progress.set(0);
    this.errorMessage.set(null);
    this.isProcessing.set(false);
    void this.clearIndexedDb();
  }

  async navigate(router: Router, screen: '' | 'upload' | 'result'): Promise<void> {
    const cur = router.url.toLowerCase();
    const prefix = cur.startsWith('/tools/watermark-remover') ? '/tools/watermark-remover' : '/watermark-remover';
    const target = screen ? `${prefix}/${screen}` : prefix;
    await router.navigateByUrl(target);
  }

  private async fetchBlob(url: string): Promise<Blob> {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`Failed to fetch output (${resp.status})`);
    }
    return resp.blob();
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

  private async saveToIndexedDb(sess: WmLocalSession): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await this.openDb();
      const payload = {
        jobId: sess.jobId,
        mode: sess.mode,
        useOcr: sess.useOcr,
        outputFormat: sess.outputFormat,
        totalFiles: sess.totalFiles,
        completedFiles: sess.completedFiles,
        failedFiles: sess.failedFiles,
        qualityReviewCount: sess.qualityReviewCount,
        zipBlob: sess.zipBlob,
        items: sess.items.map((it) => ({
          fileId: it.fileId,
          originalFilename: it.originalFilename,
          width: it.width,
          height: it.height,
          outputFormat: it.outputFormat,
          status: it.status,
          progress: it.progress,
          detectedRegions: it.detectedRegions,
          processingMs: it.processingMs,
          methodUsed: it.methodUsed,
          needsReview: it.needsReview,
          warning: it.warning,
          error: it.error,
          originalBlob: it.originalBlob,
          maskBlob: it.maskBlob,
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
      // Ignore storage quota issues; in-memory session still works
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

  private revokePreviews(): void {
    for (const f of this.files()) {
      URL.revokeObjectURL(f.previewUrl);
    }
  }

  private revokeResultSessionUrls(): void {
    const sess = this.localSession();
    if (!sess) return;
    for (const it of sess.items) {
      if (it.originalUrl) URL.revokeObjectURL(it.originalUrl);
      if (it.maskUrl) URL.revokeObjectURL(it.maskUrl);
      if (it.resultUrl) URL.revokeObjectURL(it.resultUrl);
    }
    if (sess.zipUrl) URL.revokeObjectURL(sess.zipUrl);
  }

  private async validateAndReadImage(file: File): Promise<WmInputFile | null> {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const validExt = (WM_REMOVER_LIMITS.acceptedExtensions as readonly string[]).includes(ext);
    const validMime = (WM_REMOVER_LIMITS.acceptedMimeTypes as readonly string[]).includes(file.type);
    if (!validExt && !validMime) {
      this.errorMessage.set(
        `Unsupported file "${file.name}". Upload JPG, PNG, WebP, HEIC, AVIF, GIF, BMP, TIFF, or SVG images.`
      );
      return null;
    }
    if (file.size === 0) {
      this.errorMessage.set(`File "${file.name}" is empty.`);
      return null;
    }
    if (file.size > WM_REMOVER_LIMITS.maxFileSizeBytes) {
      this.errorMessage.set(`"${file.name}" exceeds the 25 MB limit.`);
      return null;
    }

    let previewUrl = URL.createObjectURL(file);
    try {
      let dims: { width: number; height: number };
      try {
        dims = await this.probeDimensions(previewUrl);
      } catch {
        // Formats such as HEIC/TIFF may need server-side decode for browser <img> preview
        URL.revokeObjectURL(previewUrl);
        const pngBlob = await this.api.renderPreview(file);
        previewUrl = URL.createObjectURL(pngBlob);
        dims = await this.probeDimensions(previewUrl);
      }
      if (Math.max(dims.width, dims.height) > WM_REMOVER_LIMITS.maxDimensionPx) {
        URL.revokeObjectURL(previewUrl);
        this.errorMessage.set(
          `"${file.name}" is ${dims.width}×${dims.height} px, exceeding the ${WM_REMOVER_LIMITS.maxDimensionPx} px longest-side limit.`
        );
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
      this.errorMessage.set(`Could not decode "${file.name}" as a valid image.`);
      return null;
    }
  }

  private probeDimensions(objectUrl: string): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => reject(new Error('Image decode error'));
      img.src = objectUrl;
    });
  }
}
