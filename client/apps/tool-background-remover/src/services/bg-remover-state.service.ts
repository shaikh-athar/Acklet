// apps/tool-background-remover/src/services/bg-remover-state.service.ts
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import JSZip from 'jszip';
import {
  BG_REMOVER_LIMITS,
  BgInputFile,
  BgJobResponse,
  BgJobStatus,
  BgQualityMode,
  BgType,
} from '../models/bg-remover.models';
import { BgRemoverApiService } from './bg-remover-api.service';

export interface BgLocalResultItem {
  fileId: string;
  originalFilename: string;
  width: number;
  height: number;
  status: BgJobStatus;
  processingMs: number;
  modelUsed: string | null;
  warning: string | null;
  error: string | null;
  originalBlob: Blob | null;
  foregroundBlob: Blob | null;
  resultBlob: Blob | null;
  originalUrl: string | null;
  foregroundUrl: string | null;
  resultUrl: string | null;
}

export interface BgLocalSession {
  jobId: string;
  mode: string;
  bgType: BgType;
  bgValue: string;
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

  readonly files = signal<BgInputFile[]>([]);
  readonly mode = signal<BgQualityMode>('fast');
  readonly edgeCleanup = signal<number>(15);
  readonly defringe = signal<boolean>(true);
  readonly bgType = signal<BgType>('transparent');
  readonly bgValue = signal<string>('#FFFFFF');
  readonly customBgFile = signal<File | null>(null);
  readonly customBgPreviewUrl = signal<string | null>(null);

  readonly isProcessing = signal<boolean>(false);
  readonly isRecomposing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly errorMessage = signal<string | null>(null);
  readonly noticeMessage = signal<string | null>(null);
  readonly activeChipId = signal<string | null>(null);
  readonly localSession = signal<BgLocalSession | null>(null);
  readonly selectedResultIndex = signal<number>(0);

  readonly hasFiles = computed(() => this.files().length > 0);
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
      mode?: BgQualityMode;
      bgType?: BgType;
      bgValue?: string;
      edgeCleanup?: number;
      defringe?: boolean;
    }
  ): void {
    this.activeChipId.set(chipId);
    if (!payload) return;
    if (payload.mode) this.mode.set(payload.mode);
    if (payload.bgType) this.bgType.set(payload.bgType);
    if (payload.bgValue !== undefined) this.bgValue.set(payload.bgValue);
    if (payload.edgeCleanup !== undefined) this.edgeCleanup.set(payload.edgeCleanup);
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
    } else {
      this.files.update((prev) => [...prev, ...validated]);
    }
    return true;
  }

  removeFile(id: string): void {
    const target = this.files().find((f) => f.id === id);
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
    }
    this.files.update((list) => list.filter((f) => f.id !== id));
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

  async submitAndWait(router: Router): Promise<void> {
    const list = this.files();
    if (list.length === 0 || this.isProcessing()) return;

    this.errorMessage.set(null);
    this.isProcessing.set(true);
    this.progress.set(2);

    const startedAt = Date.now();
    let serverFloor = 8;
    const progressTimer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      // Smooth asymptotic curve from 6% -> 88% so single-image jobs glide smoothly instead of jumping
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
        mode: this.mode(),
        edgeCleanup: this.edgeCleanup(),
        defringe: this.defringe(),
        bgType: this.bgType(),
        bgValue: this.bgValue(),
        bgImage: this.customBgFile(),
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

      // Download all outputs into local browser memory while gliding smoothly toward 100%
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

  /**
   * Instant client-side canvas recompositing using the in-memory foreground PNG blob.
   * Zero server files retained and zero network round-trips.
   */
  async recompositeLocally(bgType: BgType, bgValue: string, bgImage: File | null = null): Promise<void> {
    const sess = this.localSession();
    if (!sess || this.isRecomposing()) return;

    this.bgType.set(bgType);
    this.bgValue.set(bgValue);
    if (bgImage) {
      this.setCustomBgImage(bgImage);
    }

    this.isRecomposing.set(true);
    this.errorMessage.set(null);
    try {
      const bgImgBitmap = bgType === 'image' && (bgImage ?? this.customBgFile())
        ? await createImageBitmap((bgImage ?? this.customBgFile())!)
        : null;

      const updatedItems: BgLocalResultItem[] = [];
      for (const item of sess.items) {
        if (item.status !== 'COMPLETED' || !item.foregroundBlob) {
          updatedItems.push(item);
          continue;
        }
        const newBlob = bgType === 'transparent'
          ? item.foregroundBlob
          : await this.compositeBlobOnCanvas(item.foregroundBlob, bgType, bgValue, bgImgBitmap);

        if (item.resultUrl && item.resultUrl !== item.foregroundUrl) {
          URL.revokeObjectURL(item.resultUrl);
        }
        const newUrl = bgType === 'transparent' && item.foregroundUrl
          ? item.foregroundUrl
          : URL.createObjectURL(newBlob);

        updatedItems.push({
          ...item,
          resultBlob: newBlob,
          resultUrl: newUrl,
        });
      }

      bgImgBitmap?.close();

      let nextZipBlob = sess.zipBlob;
      let nextZipUrl = sess.zipUrl;
      if (updatedItems.filter((i) => i.resultBlob).length > 1) {
        if (nextZipUrl) URL.revokeObjectURL(nextZipUrl);
        nextZipBlob = await this.buildZipBlob(updatedItems);
        nextZipUrl = URL.createObjectURL(nextZipBlob);
      }

      const nextSession: BgLocalSession = {
        ...sess,
        bgType,
        bgValue,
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

      const items: BgLocalResultItem[] = stored.items.map((it: any) => {
        const origUrl = it.originalBlob ? URL.createObjectURL(it.originalBlob) : null;
        const fgUrl = it.foregroundBlob ? URL.createObjectURL(it.foregroundBlob) : null;
        const resUrl = it.resultBlob ? URL.createObjectURL(it.resultBlob) : fgUrl;
        return {
          ...it,
          originalUrl: origUrl,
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
    this.customBgFile.set(null);
    this.customBgPreviewUrl.set(null);
    this.localSession.set(null);
    this.selectedResultIndex.set(0);
    this.progress.set(0);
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

  private async materializeLocally(job: BgJobResponse): Promise<BgLocalSession> {
    const items: BgLocalResultItem[] = [];
    for (const it of job.items) {
      if (it.status !== 'COMPLETED') {
        items.push({
          fileId: it.fileId,
          originalFilename: it.originalFilename,
          width: it.width,
          height: it.height,
          status: it.status,
          processingMs: it.processingMs,
          modelUsed: it.modelUsed,
          warning: it.warning,
          error: it.error,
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

      const fgUrl = fgBlob ? URL.createObjectURL(fgBlob) : null;
      const origUrl = origBlob ? URL.createObjectURL(origBlob) : null;
      const resUrl = (job.bgType === 'transparent' && fgUrl)
        ? fgUrl
        : (resBlob ? URL.createObjectURL(resBlob) : fgUrl);

      items.push({
        fileId: it.fileId,
        originalFilename: it.originalFilename,
        width: it.width,
        height: it.height,
        status: it.status,
        processingMs: it.processingMs,
        modelUsed: it.modelUsed,
        warning: it.warning,
        error: it.error,
        originalBlob: origBlob,
        foregroundBlob: fgBlob,
        resultBlob: resBlob ?? fgBlob,
        originalUrl: origUrl,
        foregroundUrl: fgUrl,
        resultUrl: resUrl,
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
      bgType: (job.bgType as BgType) || 'transparent',
      bgValue: job.bgValue || '',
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

  private async compositeBlobOnCanvas(
    fgBlob: Blob,
    bgType: BgType,
    bgValue: string,
    bgImgBitmap: ImageBitmap | null
  ): Promise<Blob> {
    const fgBitmap = await createImageBitmap(fgBlob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = fgBitmap.width;
      canvas.height = fgBitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D unavailable');

      if (bgType === 'color') {
        ctx.fillStyle = bgValue || '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else if (bgType === 'gradient') {
        const parts = bgValue.split(',').map((p) => p.trim()).filter(Boolean);
        const deg = parseFloat(parts[0]) || 135;
        const stops = parts.slice(1).length >= 2 ? parts.slice(1) : ['#F8FAFC', '#E0ECFF', '#F3EDE2'];
        const rad = (deg * Math.PI) / 180;
        const dx = Math.sin(rad) * canvas.width * 0.5;
        const dy = -Math.cos(rad) * canvas.height * 0.5;
        const cx = canvas.width * 0.5;
        const cy = canvas.height * 0.5;
        const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
        stops.forEach((hex, idx) => {
          grad.addColorStop(idx / Math.max(1, stops.length - 1), hex);
        });
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      } else if (bgType === 'image' && bgImgBitmap) {
        const scale = Math.max(canvas.width / bgImgBitmap.width, canvas.height / bgImgBitmap.height);
        const dw = bgImgBitmap.width * scale;
        const dh = bgImgBitmap.height * scale;
        ctx.drawImage(bgImgBitmap, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
      }

      ctx.drawImage(fgBitmap, 0, 0);
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
      );
    } finally {
      fgBitmap.close();
    }
  }

  private async buildZipBlob(items: BgLocalResultItem[]): Promise<Blob> {
    const zip = new JSZip();
    const used = new Set<string>();
    for (const it of items) {
      if (!it.resultBlob) continue;
      const base = it.originalFilename.replace(/\.[^.]+$/, '');
      let name = `${base}-no-bg.png`;
      while (used.has(name)) {
        name = `${base}-${it.fileId}-no-bg.png`;
      }
      used.add(name);
      zip.file(name, it.resultBlob);
    }
    return zip.generateAsync({ type: 'blob' });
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
        zipBlob: sess.zipBlob,
        items: sess.items.map((it) => ({
          fileId: it.fileId,
          originalFilename: it.originalFilename,
          width: it.width,
          height: it.height,
          status: it.status,
          processingMs: it.processingMs,
          modelUsed: it.modelUsed,
          warning: it.warning,
          error: it.error,
          originalBlob: it.originalBlob,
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
      // Ignore storage quota issues; RAM session still works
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

  private revokeInputPreviews(): void {
    for (const f of this.files()) {
      URL.revokeObjectURL(f.previewUrl);
    }
  }

  private revokeResultSessionUrls(): void {
    const sess = this.localSession();
    if (!sess) return;
    for (const it of sess.items) {
      if (it.originalUrl) URL.revokeObjectURL(it.originalUrl);
      if (it.foregroundUrl) URL.revokeObjectURL(it.foregroundUrl);
      if (it.resultUrl && it.resultUrl !== it.foregroundUrl) URL.revokeObjectURL(it.resultUrl);
    }
    if (sess.zipUrl) URL.revokeObjectURL(sess.zipUrl);
  }

  private async validateAndReadImage(file: File): Promise<BgInputFile | null> {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const validExt = (BG_REMOVER_LIMITS.acceptedExtensions as readonly string[]).includes(ext);
    const validMime = (BG_REMOVER_LIMITS.acceptedMimeTypes as readonly string[]).includes(file.type);
    if (!validExt && !validMime) {
      this.errorMessage.set(`Unsupported file "${file.name}". Please upload JPG, PNG, or WebP images.`);
      return null;
    }
    if (file.size === 0) {
      this.errorMessage.set(`File "${file.name}" is empty.`);
      return null;
    }
    if (file.size > BG_REMOVER_LIMITS.maxFileSizeBytes) {
      this.errorMessage.set(`"${file.name}" exceeds the 25 MB limit.`);
      return null;
    }

    const previewUrl = URL.createObjectURL(file);
    try {
      const dims = await this.probeDimensions(previewUrl);
      if (Math.max(dims.width, dims.height) > BG_REMOVER_LIMITS.maxDimensionPx) {
        URL.revokeObjectURL(previewUrl);
        this.errorMessage.set(
          `"${file.name}" is ${dims.width}×${dims.height} px, exceeding the ${BG_REMOVER_LIMITS.maxDimensionPx} px longest-side limit.`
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
