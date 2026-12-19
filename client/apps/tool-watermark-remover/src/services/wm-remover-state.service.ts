// apps/tool-watermark-remover/src/services/wm-remover-state.service.ts
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  WM_REMOVER_LIMITS,
  WmDetectedRegion,
  WmInputFile,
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
  detectedRegions: WmDetectedRegion[];
  processingMs: number;
  methodUsed: string | null;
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
  readonly mode = signal<WmRemovalMode>('inpaint');
  readonly useOcr = signal<boolean>(true);
  readonly sensitivity = signal<WmSensitivity>('medium');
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
  readonly primaryFile = computed(() => this.files()[0] ?? null);
  readonly isBatch = computed(() => this.files().length > 1);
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
    if (payload.mode) this.mode.set(payload.mode);
    if (payload.useOcr !== undefined) this.useOcr.set(payload.useOcr);
    if (payload.sensitivity) this.sensitivity.set(payload.sensitivity);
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
      this.detectedRegions.set([]);
    } else {
      this.files.update((prev) => [...prev, ...validated]);
    }
    return true;
  }

  removeFile(id: string): void {
    const target = this.files().find((f) => f.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    this.files.update((list) => list.filter((f) => f.id !== id));
  }

  async runAutoDetect(): Promise<WmDetectedRegion[]> {
    const primary = this.primaryFile();
    if (!primary || this.isDetecting()) return [];
    this.isDetecting.set(true);
    this.errorMessage.set(null);
    try {
      const res = await this.api.detect(primary.file, this.useOcr(), this.sensitivity());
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

  async submitAndWait(router: Router, maskBlob: Blob | null, regions: WmDetectedRegion[]): Promise<void> {
    const list = this.files();
    if (list.length === 0 || this.isProcessing()) return;

    this.errorMessage.set(null);
    this.isProcessing.set(true);
    this.progress.set(2);

    const startedAt = Date.now();
    let serverFloor = 8;
    const progressTimer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const curveTarget = 8 + 80 * (1 - Math.exp(-elapsed / 11000));
      const target = Math.min(89, Math.max(serverFloor, curveTarget));
      const current = this.progress();
      if (current < target) {
        const step = Math.max(0.35, (target - current) * 0.14);
        this.progress.set(Math.min(target, +(current + step).toFixed(1)));
      }
    }, 80);

    let createdJobId: string | null = null;
    try {
      const created = await this.api.submitJob({
        files: list.map((f) => f.file),
        maskBlob,
        regions,
        mode: this.mode(),
        sensitivity: this.sensitivity(),
        useOcr: this.useOcr(),
        outputFormat: this.outputFormat(),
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
        this.errorMessage.set(finalJob.error || 'Watermark removal failed.');
        return;
      }

      // Download cleaned results into browser memory + IndexedDB, then purge server job immediately
      await this.easeProgressTo(93, 220);
      const local = await this.materializeLocally(finalJob);
      this.revokeResultSessionUrls();
      this.localSession.set(local);
      this.selectedResultIndex.set(0);
      await this.saveToIndexedDb(local);
      await this.easeProgressTo(100, 320);

      await this.navigate(router, 'result');
    } catch (err: any) {
      clearInterval(progressTimer);
      const msg = err?.status === 403
        ? 'Server rejected the request (403 Forbidden). Make sure the Acklet 2 backend is running on port 8080.'
        : (err?.error?.message || err?.message || 'Watermark removal failed on server.');
      this.errorMessage.set(msg);
    } finally {
      clearInterval(progressTimer);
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
        items,
        zipBlob: stored.zipBlob ?? null,
        zipUrl,
      });
      return true;
    } catch {
      return false;
    }
  }

  resetAll(): void {
    this.revokePreviews();
    this.revokeResultSessionUrls();
    this.files.set([]);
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

  private async materializeLocally(job: WmJobResponse): Promise<WmLocalSession> {
    const items: WmLocalResultItem[] = [];
    for (const it of job.items) {
      if (it.status !== 'COMPLETED') {
        items.push({
          fileId: it.fileId,
          originalFilename: it.originalFilename,
          width: it.width,
          height: it.height,
          outputFormat: it.outputFormat,
          status: it.status,
          detectedRegions: it.detectedRegions || [],
          processingMs: it.processingMs,
          methodUsed: it.methodUsed,
          warning: it.warning,
          error: it.error,
          originalBlob: null,
          maskBlob: null,
          resultBlob: null,
          originalUrl: null,
          maskUrl: null,
          resultUrl: null,
        });
        continue;
      }

      const [origBlob, maskBlob, resBlob] = await Promise.all([
        it.originalUrl ? this.fetchBlob(it.originalUrl) : Promise.resolve(null),
        it.maskUrl ? this.fetchBlob(it.maskUrl) : Promise.resolve(null),
        it.resultUrl ? this.fetchBlob(it.resultUrl) : Promise.resolve(null),
      ]);

      items.push({
        fileId: it.fileId,
        originalFilename: it.originalFilename,
        width: it.width,
        height: it.height,
        outputFormat: it.outputFormat,
        status: it.status,
        detectedRegions: it.detectedRegions || [],
        processingMs: it.processingMs,
        methodUsed: it.methodUsed,
        warning: it.warning,
        error: it.error,
        originalBlob: origBlob,
        maskBlob,
        resultBlob: resBlob,
        originalUrl: origBlob ? URL.createObjectURL(origBlob) : null,
        maskUrl: maskBlob ? URL.createObjectURL(maskBlob) : null,
        resultUrl: resBlob ? URL.createObjectURL(resBlob) : null,
      });
    }

    let zipBlob: Blob | null = null;
    let zipUrl: string | null = null;
    if (job.zipUrl) {
      zipBlob = await this.fetchBlob(job.zipUrl);
      zipUrl = URL.createObjectURL(zipBlob);
    }

    return {
      jobId: job.jobId,
      mode: job.mode,
      useOcr: job.useOcr,
      outputFormat: job.outputFormat,
      totalFiles: job.totalFiles,
      completedFiles: job.completedFiles,
      failedFiles: job.failedFiles,
      items,
      zipBlob,
      zipUrl,
    };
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
        zipBlob: sess.zipBlob,
        items: sess.items.map((it) => ({
          fileId: it.fileId,
          originalFilename: it.originalFilename,
          width: it.width,
          height: it.height,
          outputFormat: it.outputFormat,
          status: it.status,
          detectedRegions: it.detectedRegions,
          processingMs: it.processingMs,
          methodUsed: it.methodUsed,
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
      this.errorMessage.set(`Unsupported file "${file.name}". Upload JPG, PNG, or WebP images.`);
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

    const previewUrl = URL.createObjectURL(file);
    try {
      const dims = await this.probeDimensions(previewUrl);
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
