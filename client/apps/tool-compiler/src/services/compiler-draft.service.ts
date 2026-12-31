// apps/tool-compiler/src/services/compiler-draft.service.ts
import { Injectable, signal } from '@angular/core';
import {
  COMPILER_LIMITS,
  LanguageId,
  fastStringFingerprint,
  formatByteLimit,
  utf8ByteLength
} from '../models/compiler.models';

export const COMPILER_DRAFTS_STORAGE_KEY = 'acklet_compiler_drafts_v1';
export const COMPILER_MAX_DRAFT_VERSIONS = 20;
const AUTO_SAVE_DEBOUNCE_MS = 2000;

export interface CompilerDraftSnapshot {
  readonly id: string;
  readonly filename: string;
  readonly languageId: LanguageId;
  readonly code: string;
  readonly stdin: string;
  readonly savedAt: number;
  readonly label?: string;
  readonly fileCount: number;
  readonly files: ReadonlyArray<{
    readonly id: string;
    readonly filename: string;
    readonly languageId: LanguageId;
    readonly code: string;
  }>;
}

export interface DraftSaveInput {
  readonly activeFilename: string;
  readonly activeLanguageId: LanguageId;
  readonly activeCode: string;
  readonly stdin: string;
  readonly files: ReadonlyArray<{
    readonly id: string;
    readonly filename: string;
    readonly languageId: LanguageId;
    readonly code: string;
  }>;
  readonly label?: string;
}

interface PersistedDraftFileRef {
  readonly id: string;
  readonly filename: string;
  readonly languageId: LanguageId;
  readonly blobKey: string;
  readonly byteSize: number;
}

interface PersistedDraftMeta {
  readonly id: string;
  readonly filename: string;
  readonly languageId: LanguageId;
  readonly activeBlobKey: string;
  readonly stdinBlobKey: string;
  readonly savedAt: number;
  readonly label?: string;
  readonly fileCount: number;
  readonly files: ReadonlyArray<PersistedDraftFileRef>;
}

interface PersistedDraftStoreV2 {
  readonly version: 2;
  readonly blobs: Record<string, string>;
  readonly snapshots: PersistedDraftMeta[];
}

interface LegacyDraftStoreV1 {
  readonly versions?: CompilerDraftSnapshot[];
}

function makeSnapshotId(): string {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

@Injectable({ providedIn: 'root' })
export class CompilerDraftService {
  readonly storageWarning = signal<string | null>(null);
  private readonly blobStore = new Map<string, string>();
  private readonly blobByteSizes = new Map<string, number>();
  private readonly fingerprintCache = new Map<
    string,
    { codeRef: string; blobKey: string; byteSize: number }
  >();
  private snapshotMetas: PersistedDraftMeta[] = [];
  private snapshotSignatures = new Map<string, string>();

  readonly versions = signal<ReadonlyArray<CompilerDraftSnapshot>>(this.load());
  readonly lastSavedAt = signal<number | null>(this.versions()[0]?.savedAt ?? null);

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingInput: DraftSaveInput | null = null;

  scheduleAutoSave(input: DraftSaveInput): void {
    this.pendingInput = input;
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      const queued = this.pendingInput;
      this.pendingInput = null;
      if (queued) {
        this.saveSnapshot(queued);
      }
    }, AUTO_SAVE_DEBOUNCE_MS);
  }

  flushPendingSave(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    const queued = this.pendingInput;
    this.pendingInput = null;
    if (queued) {
      this.saveSnapshot(queued);
    }
  }

  saveSnapshot(input: DraftSaveInput): CompilerDraftSnapshot | null {
    const fileRefs: PersistedDraftFileRef[] = input.files.map((f) => {
      const { blobKey, byteSize } = this.getFingerprint(f.id, f.code);
      return {
        id: f.id,
        filename: f.filename,
        languageId: f.languageId,
        blobKey,
        byteSize
      };
    });
    const stdinFp = this.getFingerprint('__stdin__', input.stdin).blobKey;
    const activeFp = this.getFingerprint('__active__', input.activeCode).blobKey;
    const signature = this.buildMetaSignature(stdinFp, fileRefs);

    const latestMeta = this.snapshotMetas[0];
    if (latestMeta && this.snapshotSignatures.get(latestMeta.id) === signature) {
      return null;
    }

    // Store unique content blobs once (shared across snapshots).
    this.putBlob(stdinFp, input.stdin);
    this.putBlob(activeFp, input.activeCode);
    for (let i = 0; i < input.files.length; i += 1) {
      this.putBlob(fileRefs[i].blobKey, input.files[i].code, fileRefs[i].byteSize);
    }

    const now = Date.now();
    const meta: PersistedDraftMeta = {
      id: makeSnapshotId(),
      filename: input.activeFilename,
      languageId: input.activeLanguageId,
      activeBlobKey: activeFp,
      stdinBlobKey: stdinFp,
      savedAt: now,
      ...(input.label ? { label: input.label } : {}),
      fileCount: fileRefs.length,
      files: fileRefs
    };

    this.snapshotSignatures.set(meta.id, signature);
    this.snapshotMetas = [meta, ...this.snapshotMetas].slice(0, COMPILER_MAX_DRAFT_VERSIONS);
    this.enforceBudgetAndGc();

    const nextSnapshots = this.snapshotMetas.map((m) => this.hydrateSnapshot(m));
    this.versions.set(nextSnapshots);
    this.lastSavedAt.set(nextSnapshots[0]?.savedAt ?? null);
    this.persist();
    return nextSnapshots[0] ?? null;
  }

  deleteSnapshot(id: string): void {
    this.snapshotMetas = this.snapshotMetas.filter((m) => m.id !== id);
    this.snapshotSignatures.delete(id);
    this.garbageCollectBlobs();
    const next = this.snapshotMetas.map((m) => this.hydrateSnapshot(m));
    this.versions.set(next);
    this.lastSavedAt.set(next[0]?.savedAt ?? null);
    this.persist();
  }

  clearAll(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    this.pendingInput = null;
    this.snapshotMetas = [];
    this.snapshotSignatures.clear();
    this.blobStore.clear();
    this.blobByteSizes.clear();
    this.fingerprintCache.clear();
    this.versions.set([]);
    this.lastSavedAt.set(null);
    this.storageWarning.set(null);
    this.persist();
  }

  getPersistedBlobBytes(): number {
    let total = 0;
    for (const size of this.blobByteSizes.values()) {
      total += size;
    }
    return total;
  }

  getUniqueBlobCount(): number {
    return this.blobStore.size;
  }

  private getFingerprint(cacheKey: string, code: string): { blobKey: string; byteSize: number } {
    const cached = this.fingerprintCache.get(cacheKey);
    if (cached && cached.codeRef === code) {
      return { blobKey: cached.blobKey, byteSize: cached.byteSize };
    }
    const blobKey = fastStringFingerprint(code);
    const byteSize = utf8ByteLength(code);
    this.fingerprintCache.set(cacheKey, { codeRef: code, blobKey, byteSize });
    return { blobKey, byteSize };
  }

  private putBlob(blobKey: string, content: string, knownBytes?: number): void {
    if (!this.blobStore.has(blobKey)) {
      this.blobStore.set(blobKey, content);
      this.blobByteSizes.set(blobKey, knownBytes ?? utf8ByteLength(content));
    }
  }

  private buildMetaSignature(stdinBlobKey: string, files: ReadonlyArray<PersistedDraftFileRef>): string {
    const parts = [stdinBlobKey];
    for (const f of files) {
      parts.push(`${f.filename}:${f.languageId}:${f.blobKey}`);
    }
    return parts.join('|');
  }

  private hydrateSnapshot(meta: PersistedDraftMeta): CompilerDraftSnapshot {
    return {
      id: meta.id,
      filename: meta.filename,
      languageId: meta.languageId,
      code: this.blobStore.get(meta.activeBlobKey) ?? '',
      stdin: this.blobStore.get(meta.stdinBlobKey) ?? '',
      savedAt: meta.savedAt,
      ...(meta.label ? { label: meta.label } : {}),
      fileCount: meta.fileCount,
      files: meta.files.map((f) => ({
        id: f.id,
        filename: f.filename,
        languageId: f.languageId,
        code: this.blobStore.get(f.blobKey) ?? ''
      }))
    };
  }

  private garbageCollectBlobs(): void {
    const referenced = new Set<string>();
    for (const meta of this.snapshotMetas) {
      referenced.add(meta.activeBlobKey);
      referenced.add(meta.stdinBlobKey);
      for (const f of meta.files) {
        referenced.add(f.blobKey);
      }
    }
    for (const key of this.blobStore.keys()) {
      if (!referenced.has(key)) {
        this.blobStore.delete(key);
        this.blobByteSizes.delete(key);
      }
    }
  }

  private enforceBudgetAndGc(): void {
    this.garbageCollectBlobs();
    while (
      this.snapshotMetas.length > 1 &&
      this.getPersistedBlobBytes() > COMPILER_LIMITS.maxDraftStorageBytes
    ) {
      const removed = this.snapshotMetas.pop();
      if (removed) this.snapshotSignatures.delete(removed.id);
      this.garbageCollectBlobs();
    }
  }

  private load(): CompilerDraftSnapshot[] {
    if (typeof localStorage === 'undefined') return [];
    try {
      const raw = localStorage.getItem(COMPILER_DRAFTS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Partial<PersistedDraftStoreV2 & LegacyDraftStoreV1>;

      if (parsed.version === 2 && parsed.blobs && Array.isArray(parsed.snapshots)) {
        for (const [key, val] of Object.entries(parsed.blobs)) {
          if (typeof val === 'string') {
            this.putBlob(key, val);
          }
        }
        this.snapshotMetas = parsed.snapshots
          .filter(
            (m): m is PersistedDraftMeta =>
              !!m &&
              typeof m.id === 'string' &&
              typeof m.filename === 'string' &&
              typeof m.languageId === 'string' &&
              typeof m.savedAt === 'number' &&
              Array.isArray(m.files)
          )
          .slice(0, COMPILER_MAX_DRAFT_VERSIONS);
        for (const m of this.snapshotMetas) {
          this.snapshotSignatures.set(m.id, this.buildMetaSignature(m.stdinBlobKey, m.files));
        }
        this.enforceBudgetAndGc();
        return this.snapshotMetas.map((m) => this.hydrateSnapshot(m));
      }

      // Migrate legacy v1 inline snapshots into deduplicated blob store.
      if (Array.isArray(parsed.versions)) {
        const legacy = parsed.versions
          .filter(
            (item): item is CompilerDraftSnapshot =>
              !!item &&
              typeof item.id === 'string' &&
              typeof item.filename === 'string' &&
              typeof item.languageId === 'string' &&
              typeof item.code === 'string' &&
              typeof item.savedAt === 'number' &&
              Array.isArray(item.files)
          )
          .slice(0, COMPILER_MAX_DRAFT_VERSIONS);

        this.snapshotMetas = legacy.map((item) => {
          const activeBlobKey = fastStringFingerprint(item.code);
          const stdinBlobKey = fastStringFingerprint(item.stdin ?? '');
          this.putBlob(activeBlobKey, item.code);
          this.putBlob(stdinBlobKey, item.stdin ?? '');
          const files: PersistedDraftFileRef[] = item.files.map((f) => {
            const blobKey = fastStringFingerprint(f.code);
            const byteSize = utf8ByteLength(f.code);
            this.putBlob(blobKey, f.code, byteSize);
            return {
              id: f.id,
              filename: f.filename,
              languageId: f.languageId,
              blobKey,
              byteSize
            };
          });
          const meta: PersistedDraftMeta = {
            id: item.id,
            filename: item.filename,
            languageId: item.languageId,
            activeBlobKey,
            stdinBlobKey,
            savedAt: item.savedAt,
            ...(item.label ? { label: item.label } : {}),
            fileCount: files.length,
            files
          };
          this.snapshotSignatures.set(meta.id, this.buildMetaSignature(stdinBlobKey, files));
          return meta;
        });
        this.enforceBudgetAndGc();
        return this.snapshotMetas.map((m) => this.hydrateSnapshot(m));
      }

      return [];
    } catch {
      return [];
    }
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    if (this.snapshotMetas.length === 0) {
      try {
        localStorage.removeItem(COMPILER_DRAFTS_STORAGE_KEY);
        this.storageWarning.set(null);
      } catch {
        // Ignore removal errors
      }
      return;
    }

    const writeStore = (): void => {
      const blobsObj: Record<string, string> = {};
      for (const [k, v] of this.blobStore.entries()) {
        blobsObj[k] = v;
      }
      const payload: PersistedDraftStoreV2 = {
        version: 2,
        blobs: blobsObj,
        snapshots: this.snapshotMetas
      };
      localStorage.setItem(COMPILER_DRAFTS_STORAGE_KEY, JSON.stringify(payload));
    };

    try {
      writeStore();
      const totalBytes = this.getPersistedBlobBytes();
      if (totalBytes > COMPILER_LIMITS.maxDraftStorageBytes) {
        this.storageWarning.set(
          `Draft history exceeds ${formatByteLimit(COMPILER_LIMITS.maxDraftStorageBytes)} (${formatByteLimit(totalBytes)}). Older snapshots were pruned.`
        );
      } else {
        this.storageWarning.set(null);
      }
    } catch (err) {
      const isQuota =
        (err as { name?: string })?.name === 'QuotaExceededError' ||
        (err as { name?: string })?.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        (err as { code?: number })?.code === 22;

      if (isQuota && this.snapshotMetas.length > 1) {
        // Retry once keeping only the latest snapshot.
        this.snapshotMetas = [this.snapshotMetas[0]];
        this.snapshotSignatures.clear();
        const latest = this.snapshotMetas[0];
        this.snapshotSignatures.set(
          latest.id,
          this.buildMetaSignature(latest.stdinBlobKey, latest.files)
        );
        this.garbageCollectBlobs();
        const nextSnapshots = this.snapshotMetas.map((m) => this.hydrateSnapshot(m));
        this.versions.set(nextSnapshots);
        try {
          writeStore();
          this.storageWarning.set('Browser storage is full — kept only the latest draft snapshot.');
          return;
        } catch {
          // Fall through to full warning below
        }
      }

      this.storageWarning.set(
        `Draft history could not be saved (${formatByteLimit(this.getPersistedBlobBytes())}). Download your files to avoid losing work.`
      );
    }
  }
}
