// apps/tool-watermark-remover/src/services/wm-remover-library.service.ts
import { Injectable, inject, signal } from '@angular/core';
import { ToolAuthService } from '@acklet/tool-shell';
import {
  WmDetectedRegion,
  WmInputFile,
  WmSavedMark,
  WmSavedMarkMatch,
} from '../models/wm-remover.models';
import { WmGuestMatchCandidate, WmRemoverApiService } from './wm-remover-api.service';

const LIB_DB_NAME = 'acklet-wm-library-v1';
const LIB_STORE = 'marks_by_owner';
const MAX_LOCAL_MARKS = 50;

@Injectable({ providedIn: 'root' })
export class WmRemoverLibraryService {
  private readonly api = inject(WmRemoverApiService);
  private readonly auth = inject(ToolAuthService, { optional: true });

  readonly marks = signal<WmSavedMark[]>([]);
  readonly isLoading = signal<boolean>(false);

  // Per-owner in-memory cache so uploads never reprocess fingerprints or reload storage unnecessarily
  private readonly cache = new Map<string, WmSavedMark[]>();

  private currentOwnerKey(): string {
    const user = this.auth?.user?.();
    if (user?.id) return `user:${user.id}`;
    return 'guest';
  }

  private isSignedIn(): boolean {
    return Boolean(this.auth?.user?.()?.id);
  }

  async loadMarks(forceRefresh = false): Promise<WmSavedMark[]> {
    const owner = this.currentOwnerKey();
    if (!forceRefresh && this.cache.has(owner)) {
      const cached = this.cache.get(owner)!;
      this.marks.set(cached);
      return cached;
    }

    this.isLoading.set(true);
    try {
      if (this.isSignedIn()) {
        try {
          const remote = await this.api.listSavedMarks();
          this.cache.set(owner, remote);
          this.marks.set(remote);
          void this.persistLocal(owner, remote);
          return remote;
        } catch {
          // Fall back to user-partitioned local cache if server unreachable
        }
      }
      const local = await this.readLocal(owner);
      this.cache.set(owner, local);
      this.marks.set(local);
      return local;
    } finally {
      this.isLoading.set(false);
    }
  }

  async saveConfirmedMark(params: {
    input: WmInputFile;
    maskCanvas: HTMLCanvasElement | null;
    maskBlob: Blob | null;
    regions: WmDetectedRegion[];
    name?: string;
  }): Promise<WmSavedMark | null> {
    const owner = this.currentOwnerKey();
    const bbox = this.computeTightBounds(params.input, params.maskCanvas, params.regions);
    if (!bbox) return null;

    const existing = await this.loadMarks(false);
    const defaultName = params.name?.trim() || `Mark ${existing.length + 1}`;

    if (this.isSignedIn()) {
      try {
        const saved = await this.api.saveLibraryMark({
          image: params.input.file,
          maskBlob: params.maskBlob,
          name: defaultName,
          bbox,
        });
        const merged = [saved, ...existing.filter((m) => m.id !== saved.id && m.fingerprintHash !== saved.fingerprintHash)];
        this.cache.set(owner, merged);
        this.marks.set(merged);
        void this.persistLocal(owner, merged);
        return saved;
      } catch {
        // Fall through to local per-user storage on transient error
      }
    }

    // Build cropped template + normalized mask + fingerprint locally for guest/offline library
    const localMark = await this.buildLocalMark(params.input, params.maskCanvas, bbox, defaultName);
    if (!localMark) return null;

    const dup = existing.find((m) => m.fingerprintHash === localMark.fingerprintHash);
    if (dup) {
      const updated: WmSavedMark = {
        ...dup,
        name: params.name?.trim() || dup.name,
        updatedAt: new Date().toISOString(),
      };
      const next = [updated, ...existing.filter((m) => m.id !== dup.id)];
      this.cache.set(owner, next);
      this.marks.set(next);
      await this.persistLocal(owner, next);
      return updated;
    }

    const next = [localMark, ...existing].slice(0, MAX_LOCAL_MARKS);
    this.cache.set(owner, next);
    this.marks.set(next);
    await this.persistLocal(owner, next);
    return localMark;
  }

  async renameMark(id: string, name: string): Promise<void> {
    const clean = name.trim();
    if (!clean) return;
    const owner = this.currentOwnerKey();
    const list = await this.loadMarks(false);

    if (this.isSignedIn()) {
      try {
        const updated = await this.api.renameLibraryMark(id, clean);
        const next = list.map((m) => (m.id === id ? updated : m));
        this.cache.set(owner, next);
        this.marks.set(next);
        void this.persistLocal(owner, next);
        return;
      } catch {
        // Fall back locally
      }
    }

    const next = list.map((m) =>
      m.id === id ? { ...m, name: clean.slice(0, 80), updatedAt: new Date().toISOString() } : m
    );
    this.cache.set(owner, next);
    this.marks.set(next);
    await this.persistLocal(owner, next);
  }

  async deleteMark(id: string): Promise<void> {
    const owner = this.currentOwnerKey();
    const list = await this.loadMarks(false);

    if (this.isSignedIn()) {
      try {
        await this.api.deleteLibraryMark(id);
      } catch {
        // Continue deleting from local cache
      }
    }

    const next = list.filter((m) => m.id !== id);
    this.cache.set(owner, next);
    this.marks.set(next);
    await this.persistLocal(owner, next);
  }

  async matchUpload(imageFile: File): Promise<WmSavedMarkMatch | null> {
    const list = await this.loadMarks(false);
    if (list.length === 0) return null;

    try {
      if (this.isSignedIn()) {
        const res = await this.api.matchSavedMarks(imageFile);
        return res.matched ? res : null;
      }

      const candidates: WmGuestMatchCandidate[] = list.map((m) => ({
        id: m.id,
        name: m.name,
        sourceW: m.sourceW,
        sourceH: m.sourceH,
        templateBase64: m.templateDataUrl,
        maskBase64: m.maskDataUrl,
      }));
      const res = await this.api.matchSavedMarks(imageFile, candidates);
      return res.matched ? res : null;
    } catch {
      return null;
    }
  }

  private computeTightBounds(
    input: WmInputFile,
    maskCanvas: HTMLCanvasElement | null,
    regions: WmDetectedRegion[]
  ): { x: number; y: number; width: number; height: number } | null {
    if (regions.length > 0) {
      const r = regions[0];
      if (r.width >= 6 && r.height >= 6) {
        return {
          x: Math.max(0, Math.round(r.x)),
          y: Math.max(0, Math.round(r.y)),
          width: Math.min(input.width, Math.round(r.width)),
          height: Math.min(input.height, Math.round(r.height)),
        };
      }
    }
    if (!maskCanvas) return null;
    const ctx = maskCanvas.getContext('2d');
    if (!ctx) return null;
    const w = maskCanvas.width;
    const h = maskCanvas.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    if (bw < 6 || bh < 6) return null;
    return { x: minX, y: minY, width: bw, height: bh };
  }

  private async buildLocalMark(
    input: WmInputFile,
    maskCanvas: HTMLCanvasElement | null,
    bbox: { x: number; y: number; width: number; height: number },
    name: string
  ): Promise<WmSavedMark | null> {
    if (typeof document === 'undefined') return null;
    const img = await this.loadImg(input.previewUrl);
    if (!img) return null;

    const tplCanvas = document.createElement('canvas');
    tplCanvas.width = bbox.width;
    tplCanvas.height = bbox.height;
    const tCtx = tplCanvas.getContext('2d');
    if (!tCtx) return null;
    tCtx.drawImage(img, bbox.x, bbox.y, bbox.width, bbox.height, 0, 0, bbox.width, bbox.height);

    const mCanvas = document.createElement('canvas');
    mCanvas.width = bbox.width;
    mCanvas.height = bbox.height;
    const mCtx = mCanvas.getContext('2d');
    if (!mCtx) return null;
    if (maskCanvas) {
      mCtx.drawImage(maskCanvas, bbox.x, bbox.y, bbox.width, bbox.height, 0, 0, bbox.width, bbox.height);
    } else {
      mCtx.fillStyle = '#FFFFFF';
      mCtx.fillRect(0, 0, bbox.width, bbox.height);
    }

    const fpHash = await this.computeBrowserFingerprint(mCanvas, tplCanvas);
    const dHash = this.computeBrowserDHash(tplCanvas);
    const now = new Date().toISOString();
    return {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: name.slice(0, 80),
      bboxX: bbox.x,
      bboxY: bbox.y,
      bboxW: bbox.width,
      bboxH: bbox.height,
      sourceW: input.width,
      sourceH: input.height,
      fingerprintHash: fpHash,
      fingerprintDhash: dHash,
      templateDataUrl: tplCanvas.toDataURL('image/png'),
      maskDataUrl: mCanvas.toDataURL('image/png'),
      createdAt: now,
      updatedAt: now,
    };
  }

  private async computeBrowserFingerprint(maskCanvas: HTMLCanvasElement, tplCanvas: HTMLCanvasElement): Promise<string> {
    const mc = document.createElement('canvas');
    mc.width = 32;
    mc.height = 32;
    const mctx = mc.getContext('2d')!;
    mctx.drawImage(maskCanvas, 0, 0, 32, 32);
    const mData = mctx.getImageData(0, 0, 32, 32).data;

    const tc = document.createElement('canvas');
    tc.width = 16;
    tc.height = 16;
    const tctx = tc.getContext('2d')!;
    tctx.drawImage(tplCanvas, 0, 0, 16, 16);
    const tData = tctx.getImageData(0, 0, 16, 16).data;

    const buf = new Uint8Array(32 * 32 + 16 * 16);
    for (let i = 0; i < 32 * 32; i++) {
      buf[i] = mData[i * 4 + 3] > 20 || mData[i * 4] > 127 ? 1 : 0;
    }
    for (let i = 0; i < 16 * 16; i++) {
      buf[32 * 32 + i] = Math.round((tData[i * 4] + tData[i * 4 + 1] + tData[i * 4 + 2]) / 3);
    }

    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    let h = 2166136261;
    for (const v of buf) {
      h ^= v;
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  private computeBrowserDHash(tplCanvas: HTMLCanvasElement): string {
    const c = document.createElement('canvas');
    c.width = 9;
    c.height = 8;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(tplCanvas, 0, 0, 9, 8);
    const data = ctx.getImageData(0, 0, 9, 8).data;
    const lum = (i: number) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    let hi = 0;
    let lo = 0;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const bit = lum(y * 9 + x) > lum(y * 9 + x + 1) ? 1 : 0;
        const idx = y * 8 + x;
        if (idx < 32) lo |= bit << idx;
        else hi |= bit << (idx - 32);
      }
    }
    return (hi >>> 0).toString(16).padStart(8, '0') + (lo >>> 0).toString(16).padStart(8, '0');
  }

  private loadImg(url: string): Promise<HTMLImageElement | null> {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(LIB_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(LIB_STORE)) {
          req.result.createObjectStore(LIB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private async readLocal(owner: string): Promise<WmSavedMark[]> {
    if (typeof indexedDB === 'undefined') return [];
    try {
      const db = await this.openDb();
      const res = await new Promise<any>((resolve, reject) => {
        const tx = db.transaction(LIB_STORE, 'readonly');
        const req = tx.objectStore(LIB_STORE).get(owner);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      return Array.isArray(res) ? res : [];
    } catch {
      return [];
    }
  }

  private async persistLocal(owner: string, marks: WmSavedMark[]): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(LIB_STORE, 'readwrite');
        tx.objectStore(LIB_STORE).put(marks, owner);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // Ignore quota errors
    }
  }
}
