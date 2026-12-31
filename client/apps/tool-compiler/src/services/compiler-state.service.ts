// apps/tool-compiler/src/services/compiler-state.service.ts
import { Injectable, OnDestroy, computed, signal } from '@angular/core';
import {
  COMPILER_LIMITS,
  CompilerLanguage,
  DEFAULT_LANGUAGES,
  EXTENSION_TO_LANGUAGE,
  LanguageId,
  formatByteLimit,
  utf8ByteLength,
} from '../models/compiler.models';

export const COMPILER_PROJECT_STORAGE_KEY = 'acklet_compiler_project_v1';
export const COMPILER_PROJECT_IDB_NAME = 'acklet_compiler_db_v1';
const COMPILER_PROJECT_IDB_STORE = 'projects';
const COMPILER_PROJECT_IDB_KEY = 'active_project';
const LOCAL_STORAGE_MIRROR_LIMIT_BYTES = 256 * 1024;

interface PersistedProjectPayload {
  readonly files: ReadonlyArray<CompilerFileTab>;
  readonly activeFileId: string;
  readonly folders: ReadonlyArray<string>;
  readonly savedAt: number;
}

export interface CompilerFileTab {
  readonly id: string;
  readonly filename: string;
  readonly languageId: LanguageId;
  readonly code: string;
  readonly folder?: string;
}

export type CompilerRunStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'compile-error'
  | 'runtime-error'
  | 'timeout'
  | 'canceled'
  | 'pending-sandbox'
  | 'error';

export interface CompilerSqlTable {
  readonly columns: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
}

export interface CompilerRunResult {
  readonly executionId?: string;
  readonly status: CompilerRunStatus;
  readonly language: CompilerLanguage;
  readonly filename: string;
  readonly codeSnapshot: string;
  readonly stdinSnapshot: string;
  readonly stdout: string;
  readonly stderr: string;
  readonly compileOutput?: string;
  readonly exitCode?: number | null;
  readonly errorLine?: number | null;
  readonly runtimeMs?: number | null;
  readonly memoryKb?: number | null;
  readonly htmlPreview?: string | null;
  readonly previewSessionId?: string | null;
  readonly previewUrl?: string | null;
  readonly dbSessionId?: string | null;
  readonly sqlTables?: ReadonlyArray<CompilerSqlTable>;
  readonly message: string;
  readonly lineCount: number;
  readonly byteSize: number;
  readonly executedAt: Date;
}

export interface CodeImportResult {
  readonly ok: boolean;
  readonly filename?: string;
  readonly languageId?: LanguageId;
  readonly tabId?: string;
  readonly warning?: string;
  readonly error?: string;
}

export interface MultiCodeImportResult {
  readonly imported: CodeImportResult[];
  readonly rejected: CodeImportResult[];
}

export function detectLanguageFromFilename(filename: string): LanguageId | null {
  const clean = filename.trim();
  if (!clean.includes('.')) return null;
  const ext = clean.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_TO_LANGUAGE[ext] ?? null;
}

export function detectLanguageFromSnippet(code: string): LanguageId | null {
  const sample = code.slice(0, 1000);
  if (/#include\s*<iostream>|std::cout|std::vector/.test(sample)) return 'cpp';
  if (/#include\s*<stdio\.h>|\bprintf\s*\(/.test(sample)) return 'c';
  if (/public\s+class\s+\w+|System\.out\.print/.test(sample)) return 'java';
  if (/\bdef\s+\w+\s*\(|if\s+__name__\s*==|\bprint\s*\(/.test(sample)) return 'python';
  if (/\bconsole\.log\s*\(|\basync\s+function\b|\bconst\s+\w+\s*=/.test(sample)) return 'javascript';
  return null;
}

let nextTabCounter = 1;
function makeTabId(): string {
  nextTabCounter += 1;
  return `tab-${Date.now()}-${nextTabCounter}`;
}

@Injectable({ providedIn: 'root' })
export class CompilerStateService implements OnDestroy {
  readonly languages = signal<ReadonlyArray<CompilerLanguage>>(DEFAULT_LANGUAGES);
  readonly errorLine = signal<number | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly storageWarning = signal<string | null>(null);
  readonly stdin = signal<string>('');
  readonly lastRun = signal<CompilerRunResult | null>(null);
  readonly isRunning = signal<boolean>(false);
  readonly expanded = signal<boolean>(false);

  private readonly fileByteCache = new Map<string, { codeRef: string; byteSize: number }>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private projectDirty = false;
  private localEditsSinceBoot = false;
  private bootLocalSavedAt = 0;
  private idbPromise: Promise<IDBDatabase | null> | null = null;

  private readonly onWindowFlush = () => {
    this.flushPendingSave();
  };

  private readonly onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      this.flushPendingSave();
    }
  };

  toggleExpanded(): void {
    this.expanded.update((v) => !v);
  }

  setExpanded(next: boolean): void {
    if (this.expanded() !== next) {
      this.expanded.set(next);
    }
  }

  dismissStorageWarning(): void {
    this.storageWarning.set(null);
  }

  private readonly defaultPy = DEFAULT_LANGUAGES[0];
  readonly openFiles = signal<CompilerFileTab[]>([
    {
      id: 'tab-initial-py',
      filename: this.defaultPy.defaultFilename,
      languageId: this.defaultPy.id,
      code: this.defaultPy.starterCode,
    },
  ]);
  readonly activeFileId = signal<string>('tab-initial-py');
  readonly folders = signal<ReadonlyArray<string>>([]);

  constructor() {
    this.loadProjectFromStorage();
    void this.hydrateFromIndexedDb();
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.onWindowFlush);
      window.addEventListener('beforeunload', this.onWindowFlush);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  ngOnDestroy(): void {
    this.flushPendingSave();
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.onWindowFlush);
      window.removeEventListener('beforeunload', this.onWindowFlush);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  getFileBytes(tab: CompilerFileTab): number {
    const cached = this.fileByteCache.get(tab.id);
    if (cached && cached.codeRef === tab.code) {
      return cached.byteSize;
    }
    const byteSize = utf8ByteLength(tab.code);
    this.fileByteCache.set(tab.id, { codeRef: tab.code, byteSize });
    return byteSize;
  }

  private scheduleProjectSave(): void {
    this.localEditsSinceBoot = true;
    this.projectDirty = true;
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistProjectNow();
    }, COMPILER_LIMITS.projectSaveDebounceMs);
  }

  flushPendingSave(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.projectDirty) {
      this.persistProjectNow();
    }
  }

  private persistProjectNow(): void {
    this.projectDirty = false;
    const files = this.openFiles();
    const activeFileId = this.activeFileId();
    const folders = this.folders();
    const savedAt = Date.now();
    const totalBytes = this.computeTotalBytes(files);
    const payload: PersistedProjectPayload = { files, activeFileId, folders, savedAt };

    const hasIdb = typeof indexedDB !== 'undefined';
    if (hasIdb) {
      void this.writeToIndexedDb(payload, totalBytes);
      // Mirror only small projects synchronously to localStorage as instant-boot/hard-kill backup.
      if (totalBytes <= LOCAL_STORAGE_MIRROR_LIMIT_BYTES) {
        this.writeToLocalStorage(payload, totalBytes, true);
      } else {
        this.clearLegacyLocalStorage();
      }
      return;
    }

    this.writeToLocalStorage(payload, totalBytes, false);
  }

  private saveProject(): void {
    this.scheduleProjectSave();
  }

  private computeTotalBytes(files: ReadonlyArray<CompilerFileTab>): number {
    let sum = 0;
    for (const file of files) {
      sum += this.getFileBytes(file);
    }
    return sum;
  }

  isFileDirty(tab: CompilerFileTab): boolean {
    const lang = this.languages().find((l) => l.id === tab.languageId);
    if (!lang) return tab.code.trim().length > 0;
    return tab.code.trim() !== lang.starterCode.trim();
  }

  validateFileName(
    raw: string,
    excludeId?: string
  ): { ok: boolean; normalized?: string; languageId?: LanguageId; error?: string } {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { ok: false, error: 'Enter a file name.' };
    }
    if (/[/\\:*?"<>|]/.test(trimmed)) {
      return { ok: false, error: 'Invalid characters in file name.' };
    }
    const currentLang = this.activeLanguage();
    const hasExt = trimmed.includes('.') && !trimmed.endsWith('.');
    const normalized = hasExt ? trimmed : `${trimmed.replace(/\.$/, '')}.${currentLang.extension}`;
    const duplicate = this.openFiles().some(
      (f) => f.id !== excludeId && f.filename.toLowerCase() === normalized.toLowerCase()
    );
    if (duplicate) {
      return { ok: false, error: 'A file with this name already exists.' };
    }
    const detected = detectLanguageFromFilename(normalized);
    const activeMatch = detected
      ? this.languages().find((l) => l.id === detected && l.status === 'active')
      : undefined;
    return {
      ok: true,
      normalized,
      languageId: activeMatch?.id ?? currentLang.id
    };
  }

  createNamedFile(
    raw: string,
    folder?: string
  ): { ok: boolean; tab?: CompilerFileTab; error?: string } {
    const check = this.validateFileName(raw);
    if (!check.ok || !check.normalized || !check.languageId) {
      return { ok: false, error: check.error };
    }
    const lang = this.languages().find((l) => l.id === check.languageId) ?? this.activeLanguage();
    const tab: CompilerFileTab = {
      id: makeTabId(),
      filename: check.normalized,
      languageId: lang.id,
      code: lang.starterCode,
      ...(folder ? { folder } : {})
    };
    this.openFiles.update((prev) => [...prev, tab]);
    this.activeFileId.set(tab.id);
    this.errorLine.set(null);
    this.errorMessage.set(null);
    this.saveProject();
    return { ok: true, tab };
  }

  replaceActiveFileWithLanguage(lang: CompilerLanguage): void {
    const activeId = this.activeFileId();
    this.openFiles.update((list) =>
      list.map((tab) =>
        tab.id === activeId
          ? {
              ...tab,
              filename: lang.defaultFilename,
              languageId: lang.id,
              code: lang.starterCode
            }
          : tab
      )
    );
    this.errorLine.set(null);
    this.errorMessage.set(null);
    this.saveProject();
  }

  addFolder(rawName: string): { ok: boolean; name?: string; error?: string } {
    const clean = rawName.trim();
    if (!clean) return { ok: false, error: 'Enter a folder name.' };
    if (/[/\\:*?"<>|]/.test(clean)) return { ok: false, error: 'Invalid characters in folder name.' };
    if (this.folders().some((f) => f.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, error: 'A folder with this name already exists.' };
    }
    this.folders.update((prev) => [...prev, clean]);
    this.saveProject();
    return { ok: true, name: clean };
  }

  renameFolder(oldName: string, rawNewName: string): { ok: boolean; name?: string; error?: string } {
    const clean = rawNewName.trim();
    if (!clean) return { ok: false, error: 'Enter a folder name.' };
    if (/[/\\:*?"<>|]/.test(clean)) return { ok: false, error: 'Invalid characters in folder name.' };
    if (
      clean.toLowerCase() !== oldName.toLowerCase() &&
      this.folders().some((f) => f.toLowerCase() === clean.toLowerCase())
    ) {
      return { ok: false, error: 'A folder with this name already exists.' };
    }
    this.folders.update((prev) => prev.map((f) => (f === oldName ? clean : f)));
    this.openFiles.update((prev) =>
      prev.map((tab) => (tab.folder === oldName ? { ...tab, folder: clean } : tab))
    );
    this.saveProject();
    return { ok: true, name: clean };
  }

  private loadProjectFromStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(COMPILER_PROJECT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistedProjectPayload>;
      this.applyPersistedPayload(parsed);
      this.bootLocalSavedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : 0;
    } catch {
      // Ignore corrupt project storage
    }
  }

  private applyPersistedPayload(parsed: Partial<PersistedProjectPayload>): boolean {
    let applied = false;
    if (Array.isArray(parsed.files) && parsed.files.length > 0) {
      const validFiles = parsed.files.filter(
        (f) => f && typeof f.id === 'string' && typeof f.filename === 'string' && typeof f.code === 'string'
      );
      if (validFiles.length > 0) {
        this.openFiles.set(validFiles);
        const nextActive = validFiles.some((f) => f.id === parsed.activeFileId)
          ? (parsed.activeFileId as string)
          : validFiles[0].id;
        this.activeFileId.set(nextActive);
        applied = true;
      }
    }
    if (Array.isArray(parsed.folders)) {
      this.folders.set(parsed.folders.filter((f) => typeof f === 'string' && f.trim().length > 0));
    }
    return applied;
  }

  private openIndexedDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    if (this.idbPromise) return this.idbPromise;
    this.idbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(COMPILER_PROJECT_IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(COMPILER_PROJECT_IDB_STORE)) {
            db.createObjectStore(COMPILER_PROJECT_IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          this.idbPromise = null;
          resolve(null);
        };
        req.onblocked = () => resolve(null);
      } catch {
        this.idbPromise = null;
        resolve(null);
      }
    });
    return this.idbPromise;
  }

  private async hydrateFromIndexedDb(): Promise<void> {
    const db = await this.openIndexedDb();
    if (!db) return;
    try {
      const record = await new Promise<PersistedProjectPayload | undefined>((resolve, reject) => {
        const tx = db.transaction(COMPILER_PROJECT_IDB_STORE, 'readonly');
        const req = tx.objectStore(COMPILER_PROJECT_IDB_STORE).get(COMPILER_PROJECT_IDB_KEY);
        req.onsuccess = () => resolve(req.result as PersistedProjectPayload | undefined);
        req.onerror = () => reject(req.error);
      });
      if (record && !this.localEditsSinceBoot && (record.savedAt ?? 0) >= this.bootLocalSavedAt) {
        this.applyPersistedPayload(record);
      } else if (!record && this.bootLocalSavedAt > 0) {
        const payload: PersistedProjectPayload = {
          files: this.openFiles(),
          activeFileId: this.activeFileId(),
          folders: this.folders(),
          savedAt: this.bootLocalSavedAt,
        };
        void this.writeToIndexedDb(payload, this.computeTotalBytes(payload.files));
      }
    } catch {
      // Ignore read errors and fall back to localStorage state.
    }
  }

  private async writeToIndexedDb(payload: PersistedProjectPayload, totalBytes: number): Promise<void> {
    const db = await this.openIndexedDb();
    if (!db) {
      this.writeToLocalStorage(payload, totalBytes, false);
      return;
    }
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(COMPILER_PROJECT_IDB_STORE, 'readwrite');
        tx.objectStore(COMPILER_PROJECT_IDB_STORE).put(payload, COMPILER_PROJECT_IDB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      this.storageWarning.set(null);
      if (totalBytes > LOCAL_STORAGE_MIRROR_LIMIT_BYTES) {
        this.clearLegacyLocalStorage();
      }
    } catch (err) {
      if (this.isQuotaError(err)) {
        this.storageWarning.set(
          `Project is too large to auto-save in browser storage (${formatByteLimit(totalBytes)}). Download your files to avoid losing work.`
        );
      } else {
        this.writeToLocalStorage(payload, totalBytes, false);
      }
    }
  }

  private writeToLocalStorage(
    payload: PersistedProjectPayload,
    totalBytes: number,
    isOptionalMirror: boolean
  ): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(COMPILER_PROJECT_STORAGE_KEY, JSON.stringify(payload));
      if (!isOptionalMirror) {
        this.storageWarning.set(null);
      }
    } catch (err) {
      if (this.isQuotaError(err)) {
        if (!isOptionalMirror) {
          this.storageWarning.set(
            `Project is too large to auto-save in browser storage (${formatByteLimit(totalBytes)}). Download your files to avoid losing work.`
          );
        }
      } else if (!isOptionalMirror) {
        this.storageWarning.set('Could not save project to browser storage. Download your files to avoid losing work.');
      }
    }
  }

  private clearLegacyLocalStorage(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(COMPILER_PROJECT_STORAGE_KEY);
      }
    } catch {
      // Ignore removal error
    }
  }

  private isQuotaError(err: unknown): boolean {
    if (!err) return false;
    const name = (err as { name?: string }).name ?? '';
    const code = (err as { code?: number }).code;
    return name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014;
  }

  readonly activeFile = computed<CompilerFileTab>(() => {
    const list = this.openFiles();
    return list.find((f) => f.id === this.activeFileId()) ?? list[0];
  });

  readonly activeLanguageId = computed<LanguageId>(() => this.activeFile().languageId);

  readonly activeLanguage = computed<CompilerLanguage>(
    () => this.languages().find((l) => l.id === this.activeLanguageId()) ?? this.languages()[0]
  );

  readonly currentCode = computed<string>(() => this.activeFile().code);
  readonly currentFilename = computed<string>(() => this.activeFile().filename);

  readonly activeFileBytes = computed<number>(() => this.getFileBytes(this.activeFile()));
  readonly totalProjectBytes = computed<number>(() => this.computeTotalBytes(this.openFiles()));
  readonly activeFileExceedsLimit = computed<boolean>(
    () => this.activeFileBytes() > COMPILER_LIMITS.maxCodeBytes
  );
  readonly totalProjectExceedsLimit = computed<boolean>(
    () => this.totalProjectBytes() > COMPILER_LIMITS.maxTotalProjectBytes
  );
  readonly executionLimitWarning = computed<string | null>(() => {
    const active = this.activeFile();
    const activeBytes = this.activeFileBytes();
    if (activeBytes > COMPILER_LIMITS.maxCodeBytes) {
      return `${active.filename} is ${formatByteLimit(activeBytes)}, exceeding the ${formatByteLimit(COMPILER_LIMITS.maxCodeBytes)} per-file execution limit. Trim or split this file before running.`;
    }
    const totalBytes = this.totalProjectBytes();
    if (totalBytes > COMPILER_LIMITS.maxTotalProjectBytes) {
      return `Total project size is ${formatByteLimit(totalBytes)}, exceeding the ${formatByteLimit(COMPILER_LIMITS.maxTotalProjectBytes)} execution limit. Close or shrink unused files before running.`;
    }
    return null;
  });

  selectFileTab(tabId: string): void {
    const target = this.openFiles().find((f) => f.id === tabId);
    if (!target) return;
    if (this.activeFileId() !== tabId) {
      this.flushPendingSave();
    }
    this.activeFileId.set(tabId);
    this.errorLine.set(null);
    this.errorMessage.set(null);
    this.scheduleProjectSave();
  }

  addNewFile(langId?: LanguageId): CompilerFileTab {
    const targetLang =
      this.languages().find((l) => l.id === (langId ?? this.activeLanguageId()) && l.status === 'active') ??
      this.activeLanguage();
    const existing = new Set(this.openFiles().map((f) => f.filename.toLowerCase()));
    let candidate = targetLang.defaultFilename;
    if (existing.has(candidate.toLowerCase())) {
      const base = candidate.replace(/\.[^.]+$/, '');
      let n = 2;
      while (existing.has(`${base}${n}.${targetLang.extension}`.toLowerCase())) {
        n += 1;
      }
      candidate = `${base}${n}.${targetLang.extension}`;
    }

    const tab: CompilerFileTab = {
      id: makeTabId(),
      filename: candidate,
      languageId: targetLang.id,
      code: targetLang.starterCode,
    };
    this.openFiles.update((prev) => [...prev, tab]);
    this.activeFileId.set(tab.id);
    this.errorLine.set(null);
    this.errorMessage.set(null);
    return tab;
  }

  duplicateFileTab(tabId: string): CompilerFileTab | null {
    const source = this.openFiles().find((f) => f.id === tabId);
    if (!source) return null;
    const dotIdx = source.filename.lastIndexOf('.');
    const base = dotIdx > 0 ? source.filename.slice(0, dotIdx) : source.filename;
    const ext = dotIdx > 0 ? source.filename.slice(dotIdx) : '';
    const existing = new Set(this.openFiles().map((f) => f.filename.toLowerCase()));
    let n = 2;
    let candidate = `${base}-copy${ext}`;
    while (existing.has(candidate.toLowerCase())) {
      candidate = `${base}-copy-${n}${ext}`;
      n += 1;
    }
    const copy: CompilerFileTab = {
      id: makeTabId(),
      filename: candidate,
      languageId: source.languageId,
      code: source.code,
    };
    this.openFiles.update((prev) => [...prev, copy]);
    this.activeFileId.set(copy.id);
    this.errorLine.set(null);
    this.errorMessage.set(null);
    this.saveProject();
    return copy;
  }

  closeFileTab(tabId: string): void {
    const list = this.openFiles();
    if (list.length <= 1) return;
    const idx = list.findIndex((f) => f.id === tabId);
    if (idx === -1) return;
    const nextList = list.filter((f) => f.id !== tabId);
    this.fileByteCache.delete(tabId);
    this.openFiles.set(nextList);
    if (this.activeFileId() === tabId) {
      const fallback = nextList[Math.min(idx, nextList.length - 1)];
      this.activeFileId.set(fallback.id);
    }
    this.errorLine.set(null);
    this.saveProject();
  }

  selectLanguage(lang: CompilerLanguage): boolean {
    if (lang.status !== 'active') return false;
    const existingTab = this.openFiles().find((f) => f.languageId === lang.id);
    if (existingTab) {
      this.activeFileId.set(existingTab.id);
      this.errorLine.set(null);
      this.errorMessage.set(null);
      return true;
    }
    this.addNewFile(lang.id);
    return true;
  }

  setCode(code: string): void {
    const activeId = this.activeFileId();
    this.openFiles.update((list) =>
      list.map((tab) => (tab.id === activeId ? { ...tab, code } : tab))
    );
    if (this.errorLine() !== null) {
      this.errorLine.set(null);
    }
    this.saveProject();
  }

  setFilename(raw: string): { changedLanguageTo?: CompilerLanguage } {
    const cleaned = raw.trim().replace(/[/\\:*?"<>|]/g, '');
    if (!cleaned) return {};
    const current = this.activeFile();
    const currentLang = this.activeLanguage();
    const hasExt = cleaned.includes('.') && !cleaned.endsWith('.');
    const finalName = hasExt ? cleaned : `${cleaned.replace(/\.$/, '')}.${currentLang.extension}`;
    const mappedLangId = detectLanguageFromFilename(finalName);

    let nextLangId = current.languageId;
    let changedLanguageTo: CompilerLanguage | undefined;
    if (mappedLangId && mappedLangId !== currentLang.id) {
      const targetLang = this.languages().find((l) => l.id === mappedLangId && l.status === 'active');
      if (targetLang) {
        nextLangId = targetLang.id;
        changedLanguageTo = targetLang;
      }
    }

    this.openFiles.update((list) =>
      list.map((tab) =>
        tab.id === current.id ? { ...tab, filename: finalName, languageId: nextLangId } : tab
      )
    );
    this.saveProject();
    return changedLanguageTo ? { changedLanguageTo } : {};
  }

  async importCodeFile(file: File): Promise<CodeImportResult> {
    if (file.size > COMPILER_LIMITS.maxCodeBytes) {
      const msg = `${file.name} is too large (${formatByteLimit(file.size)}). Max size is ${formatByteLimit(COMPILER_LIMITS.maxCodeBytes)}.`;
      this.errorMessage.set(msg);
      return { ok: false, filename: file.name, error: msg };
    }

    let text: string;
    try {
      text = await file.text();
    } catch {
      const msg = `Could not read ${file.name}.`;
      this.errorMessage.set(msg);
      return { ok: false, filename: file.name, error: msg };
    }

    const byteSize = utf8ByteLength(text);
    if (byteSize > COMPILER_LIMITS.maxCodeBytes) {
      const msg = `${file.name} exceeds the ${formatByteLimit(COMPILER_LIMITS.maxCodeBytes)} limit (${formatByteLimit(byteSize)}).`;
      this.errorMessage.set(msg);
      return { ok: false, filename: file.name, error: msg };
    }

    const detected = detectLanguageFromFilename(file.name) ?? detectLanguageFromSnippet(text);
    const activeMatch = detected
      ? this.languages().find((l) => l.id === detected && l.status === 'active')
      : undefined;

    const target = activeMatch ?? this.activeLanguage();
    let warning: string | undefined;
    if (detected && !activeMatch) {
      const coming = this.languages().find((l) => l.id === detected);
      warning = `${coming?.name ?? detected.toUpperCase()} execution is coming soon. Opened ${file.name} in ${target.name} mode.`;
    }

    const safeName = file.name.trim().replace(/[/\\:*?"<>|]/g, '') || target.defaultFilename;
    const existingTab = this.openFiles().find(
      (f) => f.filename.toLowerCase() === safeName.toLowerCase()
    );
    let tabId: string;
    if (existingTab) {
      tabId = existingTab.id;
      this.openFiles.update((list) =>
        list.map((t) =>
          t.id === tabId ? { ...t, filename: safeName, languageId: target.id, code: text } : t
        )
      );
    } else {
      tabId = makeTabId();
      const newTab: CompilerFileTab = {
        id: tabId,
        filename: safeName,
        languageId: target.id,
        code: text,
      };
      this.openFiles.update((list) => [...list, newTab]);
    }

    this.activeFileId.set(tabId);
    this.errorLine.set(null);
    this.errorMessage.set(null);
    this.scheduleProjectSave();

    return {
      ok: true,
      filename: safeName,
      languageId: target.id,
      tabId,
      ...(warning ? { warning } : {}),
    };
  }

  async importCodeFiles(files: readonly File[]): Promise<MultiCodeImportResult> {
    const imported: CodeImportResult[] = [];
    const rejected: CodeImportResult[] = [];
    for (const file of files) {
      const res = await this.importCodeFile(file);
      if (res.ok) imported.push(res);
      else rejected.push(res);
    }
    return { imported, rejected };
  }

  prepareRunSnapshot(): CompilerRunResult {
    const code = this.currentCode();
    const language = this.activeLanguage();
    const filename = this.currentFilename();
    const byteSize = new TextEncoder().encode(code).byteLength;
    const lineCount = code.length === 0 ? 0 : code.split(/\r\n|\r|\n/).length;

    const result: CompilerRunResult = {
      status: 'pending-sandbox',
      language,
      filename,
      codeSnapshot: code,
      stdinSnapshot: this.stdin(),
      stdout: '',
      stderr: '',
      compileOutput: '',
      exitCode: null,
      errorLine: null,
      runtimeMs: null,
      memoryKb: null,
      message: 'Ready to run in an isolated sandbox.',
      lineCount,
      byteSize,
      executedAt: new Date(),
    };
    this.lastRun.set(result);
    return result;
  }

  restoreFiles(
    files: ReadonlyArray<CompilerFileTab>,
    stdin: string,
    activeFilename?: string
  ): void {
    if (files.length === 0) return;
    const cloned = files.map((f) => ({
      id: f.id || makeTabId(),
      filename: f.filename,
      languageId: f.languageId,
      code: f.code,
    }));
    const target =
      (activeFilename
        ? cloned.find((f) => f.filename.toLowerCase() === activeFilename.toLowerCase())
        : undefined) ?? cloned[0];
    this.openFiles.set(cloned);
    this.activeFileId.set(target.id);
    this.stdin.set(stdin);
    this.errorLine.set(null);
    this.errorMessage.set(null);
    this.scheduleProjectSave();
  }

  startOver(): void {
    const py = DEFAULT_LANGUAGES[0];
    this.fileByteCache.clear();
    this.openFiles.set([
      {
        id: 'tab-initial-py',
        filename: py.defaultFilename,
        languageId: py.id,
        code: py.starterCode,
      },
    ]);
    this.activeFileId.set('tab-initial-py');
    this.stdin.set('');
    this.lastRun.set(null);
    this.isRunning.set(false);
    this.expanded.set(false);
    this.errorLine.set(null);
    this.errorMessage.set(null);
    this.scheduleProjectSave();
  }
}
