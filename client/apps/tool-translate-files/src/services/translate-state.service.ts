import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, interval, retry, switchMap } from 'rxjs';
import {
  CapabilitiesInfo,
  GlossaryEntry,
  LanguageInfo,
  OutputMode,
  QueuedLocalFile,
  TargetTranslationTask,
  TranslateTone,
  TranslationJob,
} from '../models/translate.models';
import { TranslateApiService } from './translate-api.service';
import { DEFAULT_LIMITS, parseGlossaryCsv, precheckFileBeforeUpload } from '../utils/file-precheck.util';
import { getQuickChipLanguages } from '../utils/language-registry.util';
import { logFilePerf, logSummaryPerf, logTextPerf } from '../utils/translate-perf-log.util';

@Injectable({ providedIn: 'root' })
export class TranslateStateService {
  private readonly api = inject(TranslateApiService);
  private streamSub: Subscription | null = null;
  private pollSub: Subscription | null = null;
  private activeStreamJobId: string | null = null;
  private lastSeenVersion = 0;

  readonly capabilities = signal<CapabilitiesInfo | null>(null);
  readonly files = signal<QueuedLocalFile[]>([]);
  readonly errorMessage = signal<string | null>(null);
  readonly submitting = signal<boolean>(false);

  // Input configuration:
  // sourceLanguage starts 'auto' and automatically updates to the detected language once detected.
  // targetLanguage & outputMode start null (user must explicitly choose; job cannot start without both).
  readonly sourceLanguage = signal<string>('auto');
  readonly sourceManuallyOverridden = signal<boolean>(false);
  readonly targetLanguage = signal<string | null>(null);
  readonly outputMode = signal<OutputMode | null>(null);
  readonly textExportFormat = signal<'txt' | 'md'>('txt');
  readonly tone = signal<TranslateTone>('neutral');
  readonly preserveFormatting = signal<boolean>(true);
  readonly translateHeadersFooters = signal<boolean>(false);
  readonly translateSpeakerNotes = signal<boolean>(false);
  readonly translateChartText = signal<boolean>(false);
  readonly translateSheetNames = signal<boolean>(false);
  readonly translateAttributes = signal<boolean>(false);
  readonly bilingualOutput = signal<boolean>(false);
  readonly userApprovedCloudOcr = signal<boolean>(false);
  readonly glossary = signal<GlossaryEntry[]>([]);

  // Output & live tracking (cached locally while keeping retention-window state for page refresh recovery)
  readonly activeJob = signal<TranslationJob | null>(null);
  readonly selectedPreviewTaskId = signal<string | null>(null);
  readonly highlightedSegmentId = signal<string | null>(null);
  readonly cachedDownloadUrls = signal<Record<string, string>>({});
  readonly cachedOutputBlobs = signal<Record<string, Blob>>({});
  readonly cachedZipUrl = signal<string | null>(null);
  readonly readyNotification = signal<string | null>(null);
  private cachingJobId: string | null = null;
  private notifiedJobId: string | null = null;
  private summaryLoggedJobId: string | null = null;
  private sseStartMs: number | null = null;
  private firstSseLatencyMs: number | null = null;
  private previewFetchInflight = new Set<string>();
  private static readonly ACTIVE_JOB_STORAGE_KEY = 'acklet_translate_active_job_id';

  readonly languages = computed<LanguageInfo[]>(
    () => this.capabilities()?.languages ?? []
  );

  readonly showRegionalLanguages = signal<boolean>(false);

  readonly retentionMinutes = computed<number>(
    () => this.activeJob()?.retentionMinutes ?? this.capabilities()?.retentionMinutes ?? 30
  );

  readonly limits = computed(() => ({
    maxFileSizeBytes: this.capabilities()?.maxFileSizeBytes ?? DEFAULT_LIMITS.maxFileSizeBytes,
    maxFileCount: this.capabilities()?.maxFileCount ?? DEFAULT_LIMITS.maxFileCount,
    maxPages: this.capabilities()?.maxPages ?? DEFAULT_LIMITS.maxPages,
  }));

  readonly detectedPrimaryLanguage = computed(() => {
    const first = this.files().find((f) => f.detection)?.detection;
    if (!first) return null;
    return {
      code: first.detectedLanguage,
      name: first.detectedLanguageName,
      confidence: first.confidence,
      mixed: first.mixedLanguageDocument,
      segments: first.segmentLanguages,
    };
  });

  readonly selectedTargetInfo = computed<LanguageInfo | null>(() => {
    const code = this.targetLanguage();
    if (!code) return null;
    return this.languages().find((l) => l.code === code) ?? null;
  });

  readonly quickTargetLanguages = computed<LanguageInfo[]>(() => {
    const src = this.sourceLanguage() !== 'auto'
      ? this.sourceLanguage()
      : (this.detectedPrimaryLanguage()?.code ?? '');
    return getQuickChipLanguages(this.languages(), src);
  });

  readonly workloadEstimate = computed(() => {
    const list = this.files();
    let totalChars = 0;
    let totalSegments = 0;
    let totalPages = 0;
    let estMs = 0;

    for (const f of list) {
      if (f.detection) {
        totalChars += f.detection.charCount;
        totalSegments += f.detection.segmentCount;
        totalPages += f.detection.pageCount;
        estMs += f.detection.estimatedDurationMs;
      } else {
        totalPages += 1;
        estMs += 3000;
      }
    }

    return {
      fileCount: list.length,
      totalChars,
      totalSegments,
      totalPages,
      estimatedSeconds: Math.max(2, Math.round(estMs / 1000)),
    };
  });

  readonly canSubmit = computed(() => {
    const list = this.files();
    const tgt = this.targetLanguage();
    const src = this.sourceLanguage();
    const mode = this.outputMode();
    return (
      list.length > 0 &&
      list.every((f) => !f.validationError && !f.detecting) &&
      !!tgt &&
      tgt !== src &&
      !!mode &&
      !this.submitting()
    );
  });

  readonly unreliableSummary = computed(() => {
    const files = this.files();
    let unreliable = 0;
    let scanned = false;
    for (const f of files) {
      unreliable += f.detection?.unreliableBlockCount ?? 0;
      if (f.detection?.hasScannedPages) scanned = true;
    }
    return { unreliable, scanned };
  });

  readonly selectedPreviewTask = computed<TargetTranslationTask | null>(() => {
    const job = this.activeJob();
    if (!job) return null;
    const allTasks = job.files.flatMap((f) => f.targets);
    if (allTasks.length === 0) return null;
    const chosenId = this.selectedPreviewTaskId();
    if (chosenId) {
      const found = allTasks.find((t) => t.taskId === chosenId);
      if (found) return found;
    }
    return allTasks.find((t) => t.status === 'DONE') ?? allTasks[0];
  });

  loadCapabilities(): void {
    if (this.capabilities()) return;
    this.api.getCapabilities().pipe(retry({ count: 2, delay: 750 })).subscribe({
      next: (caps) => this.capabilities.set(caps),
      error: () => {
        // Retry automatically on next navigation if backend is temporarily unreachable
      },
    });
  }

  setSourceLanguageManual(code: string): void {
    this.sourceManuallyOverridden.set(true);
    this.sourceLanguage.set(code);
    if (this.targetLanguage() === code) {
      this.targetLanguage.set(null);
    }
  }

  selectTargetLanguage(code: string | null): void {
    if (!code) {
      this.targetLanguage.set(null);
      return;
    }
    this.targetLanguage.set(code);
  }

  async replaceAllFiles(incoming: File[]): Promise<void> {
    this.files.set([]);
    this.errorMessage.set(null);
    if (!this.sourceManuallyOverridden()) {
      this.sourceLanguage.set('auto');
    }
    await this.addFiles(incoming);
  }

  async replaceSingleFile(localId: string, incoming: File): Promise<void> {
    this.removeFile(localId);
    await this.addFiles([incoming]);
  }

  async addFiles(incoming: File[]): Promise<void> {
    this.errorMessage.set(null);
    if (!incoming || incoming.length === 0) return;

    const lim = this.limits();
    // Single-file workflow: always inspect only the selected/dropped file and replace any previous one
    const file = incoming[0];
    const check = await precheckFileBeforeUpload(file, lim);
    if (!check.valid) {
      this.errorMessage.set(check.error ?? `Unable to load "${file.name}".`);
      return;
    }

    const localId = `loc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const entry: QueuedLocalFile = {
      localId,
      file,
      format: check.extension,
      detecting: true,
    };
    this.files.set([entry]);

    const tDetect0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    logTextPerf('DETECTION', 'START', { fileExt: check.extension, sizeBytes: file.size });
    this.api.detectFile(file).subscribe({
      next: (det) => {
        logTextPerf('DETECTION', 'END', {
          fileExt: check.extension,
          durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - tDetect0,
          langPair: `${det.detectedLanguage}->-`,
          pages: det.pageCount,
          cacheHit: Boolean(det.cacheHit),
        });
        this.files.update((list) =>
          list.map((item) =>
            item.localId === localId ? { ...item, detecting: false, detection: det } : item
          )
        );
        // Mark the detected language as selected in the source dropdown automatically
        if (!this.sourceManuallyOverridden() && det.detectedLanguage) {
          this.sourceLanguage.set(det.detectedLanguage);
          if (this.targetLanguage() === det.detectedLanguage) {
            this.targetLanguage.set(null);
          }
        }
      },
      error: (err) => {
        const msg = err?.error?.message || `Pre-flight check failed for "${file.name}".`;
        this.files.update((list) =>
          list.map((item) =>
            item.localId === localId ? { ...item, detecting: false, validationError: msg } : item
          )
        );
        this.errorMessage.set(msg);
      },
    });
  }

  removeFile(localId: string): void {
    this.files.update((list) => list.filter((f) => f.localId !== localId));
    if (this.files().length === 0) {
      this.sourceLanguage.set('auto');
      this.sourceManuallyOverridden.set(false);
    }
  }

  clearFiles(): void {
    this.files.set([]);
    this.errorMessage.set(null);
    this.sourceLanguage.set('auto');
    this.sourceManuallyOverridden.set(false);
  }

  addGlossaryPair(source: string, target: string): void {
    const s = source.trim();
    const t = target.trim();
    if (!s || !t) return;
    this.glossary.update((list) => {
      const filtered = list.filter((g) => g.source.toLowerCase() !== s.toLowerCase());
      return [...filtered, { id: `gl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, source: s, target: t }];
    });
  }

  importGlossaryCsv(csvText: string): number {
    const rows = parseGlossaryCsv(csvText);
    for (const r of rows) {
      this.addGlossaryPair(r.source, r.target);
    }
    return rows.length;
  }

  removeGlossaryPair(id: string): void {
    this.glossary.update((list) => list.filter((g) => g.id !== id));
  }

  startTranslation(router: Router): void {
    const target = this.targetLanguage();
    const mode = this.outputMode();
    if (!this.canSubmit() || !target || !mode) return;
    this.errorMessage.set(null);
    this.submitting.set(true);

    const glossaryMap: Record<string, string> = {};
    for (const entry of this.glossary()) {
      glossaryMap[entry.source] = entry.target;
    }

    const rawFiles = this.files().map((f) => f.file);
    const tUpload0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    logFilePerf('UPLOAD', 'START', {
      mode,
      fileExt: rawFiles[0] ? rawFiles[0].name.split('.').pop()?.toLowerCase() : '-',
      langPair: `${this.sourceLanguage()}->${target}`,
      files: rawFiles.length,
    });
    this.api
      .createJob(rawFiles, {
        sourceLanguage: this.sourceLanguage(),
        targetLanguages: [target],
        tone: this.tone(),
        outputMode: mode,
        textExportFormat: this.textExportFormat(),
        preserveFormatting: mode === 'PRESERVE_LAYOUT' && this.preserveFormatting(),
        translateHeadersFooters: this.translateHeadersFooters(),
        translateSpeakerNotes: this.translateSpeakerNotes(),
        translateChartText: this.translateChartText(),
        translateSheetNames: this.translateSheetNames(),
        translateAttributes: this.translateAttributes(),
        bilingualOutput: this.bilingualOutput(),
        userApprovedCloudOcr: this.userApprovedCloudOcr(),
        glossary: glossaryMap,
      })
      .subscribe({
        next: (job) => {
          logFilePerf('UPLOAD', 'END', {
            mode: job.outputMode,
            jobId: job.jobId,
            fileExt: job.files[0]?.format,
            langPair: `${this.sourceLanguage()}->${target}`,
            durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - tUpload0,
            pages: job.totalPages,
          });
          this.submitting.set(false);
          this.persistActiveJobId(job.jobId);
          this.readyNotification.set(null);
          this.notifiedJobId = null;
          this.summaryLoggedJobId = null;
          this.sseStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          this.firstSseLatencyMs = null;
          this.lastSeenVersion = job.version ?? 0;
          this.activeJob.set(job);
          this.selectedPreviewTaskId.set(job.files[0]?.targets[0]?.taskId ?? null);
          this.watchJobProgress(job.jobId);
          void router.navigateByUrl(
            `${this.buildScreenUrl(router, 'output')}?jobId=${encodeURIComponent(job.jobId)}`
          );
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMessage.set(
            err?.error?.message || 'Unable to start translation job. Please review your files and try again.'
          );
        },
      });
  }

  retryFailed(taskId?: string): void {
    const job = this.activeJob();
    if (!job) return;
    this.api.retryFailed(job.jobId, taskId).subscribe({
      next: (updated) => {
        this.activeJob.set(updated);
        this.watchJobProgress(updated.jobId);
      },
      error: (err) => {
        this.errorMessage.set(err?.error?.message || 'Failed to re-queue translation task.');
      },
    });
  }

  deleteActiveJobNow(router: Router): void {
    const job = this.activeJob();
    this.stopWatchers();
    if (job) {
      this.api.deleteJob(job.jobId).subscribe({ error: () => {} });
    }
    this.activeJob.set(null);
    this.clearPersistedJobId();
    this.readyNotification.set(null);
    this.selectedPreviewTaskId.set(null);
    this.highlightedSegmentId.set(null);
    this.revokeCachedUrls();
    this.targetLanguage.set(null);
    this.outputMode.set(null);
    this.userApprovedCloudOcr.set(false);
    this.clearFiles();
    void router.navigateByUrl(this.buildScreenUrl(router, ''));
  }

  /** Return to the Input step with uploaded file & settings preserved so user can tweak options. */
  backToInput(router: Router): void {
    const prev = this.activeJob();
    this.stopWatchers();
    if (prev) {
      this.api.deleteJob(prev.jobId).subscribe({ error: () => {} });
    }
    this.activeJob.set(null);
    this.clearPersistedJobId();
    this.readyNotification.set(null);
    this.selectedPreviewTaskId.set(null);
    this.highlightedSegmentId.set(null);
    this.revokeCachedUrls();
    this.errorMessage.set(null);
    this.submitting.set(false);
    void router.navigateByUrl(this.buildScreenUrl(router, 'input'));
  }

  startNewJob(router: Router): void {
    const prev = this.activeJob();
    this.stopWatchers();
    if (prev) {
      this.api.deleteJob(prev.jobId).subscribe({ error: () => {} });
    }
    this.activeJob.set(null);
    this.clearPersistedJobId();
    this.readyNotification.set(null);
    this.selectedPreviewTaskId.set(null);
    this.highlightedSegmentId.set(null);
    this.revokeCachedUrls();
    this.targetLanguage.set(null);
    this.outputMode.set(null);
    this.userApprovedCloudOcr.set(false);
    this.clearFiles();
    void router.navigateByUrl(this.buildScreenUrl(router, ''));
  }

  dismissReadyNotification(): void {
    this.readyNotification.set(null);
  }

  rehydrateJobIfNeeded(queryJobId: string | null | undefined, onMissing: () => void, retryCount = 0): void {
    const candidate = (queryJobId || '').trim() || this.readPersistedJobId();
    if (this.activeJob()) {
      const existing = this.activeJob()!;
      if (!candidate || existing.jobId === candidate) {
        this.persistActiveJobId(existing.jobId);
        const settled = existing.files.every((f) =>
          f.targets.every((t) => t.status === 'DONE' || t.status === 'FAILED')
        );
        if (!settled) {
          this.watchJobProgress(existing.jobId);
        }
        return;
      }
    }
    if (!candidate) {
      onMissing();
      return;
    }
    this.api.getJob(candidate).subscribe({
      next: (job) => {
        this.persistActiveJobId(job.jobId);
        this.applyJobUpdate(job);
        if (!this.selectedPreviewTaskId()) {
          const firstTarget = job.files[0]?.targets[0]?.taskId ?? null;
          this.selectedPreviewTaskId.set(firstTarget);
        }
        const settled = job.files.every((f) =>
          f.targets.every((t) => t.status === 'DONE' || t.status === 'FAILED')
        );
        if (!settled) {
          this.watchJobProgress(job.jobId);
        }
      },
      error: (err) => {
        const status = err?.status;
        if (retryCount < 2 && (status === 404 || status === 0 || (typeof status === 'number' && status >= 500))) {
          setTimeout(() => this.rehydrateJobIfNeeded(candidate, onMissing, retryCount + 1), 350);
          return;
        }
        if (status === 404 || status === 410) {
          this.clearPersistedJobId();
          onMissing();
          return;
        }
        // Keep persisted ID on transient offline errors and poll cleanly until backend recovers
        this.watchJobProgress(candidate);
      },
    });
  }

  private persistActiveJobId(jobId: string): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(TranslateStateService.ACTIVE_JOB_STORAGE_KEY, jobId);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }

  private readPersistedJobId(): string | null {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(TranslateStateService.ACTIVE_JOB_STORAGE_KEY);
      }
    } catch {
      return null;
    }
    return null;
  }

  private clearPersistedJobId(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.removeItem(TranslateStateService.ACTIVE_JOB_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }

  watchJobProgress(jobId: string): void {
    // Keep exactly one open EventSource / watcher per jobId (avoid teardown/reopen churn on navigation)
    if ((this.streamSub || this.pollSub) && this.activeStreamJobId === jobId) {
      return;
    }
    this.stopWatchers();
    this.activeStreamJobId = jobId;
    this.streamSub = this.api
      .streamJobEvents(jobId, () => (this.lastSeenVersion > 0 ? String(this.lastSeenVersion) : null))
      .subscribe({
        next: (job) => this.applyJobUpdate(job),
        error: () => {
          this.streamSub = null;
          this.startPolling(jobId);
        },
      });
  }

  private startPolling(jobId: string): void {
    this.pollSub?.unsubscribe();
    this.activeStreamJobId = jobId;
    this.pollSub = interval(1500)
      .pipe(switchMap(() => this.api.getJob(jobId)))
      .subscribe({
        next: (job) => {
          this.applyJobUpdate(job);
          const allSettled = job.files.every((f) =>
            f.targets.every((t) => t.status === 'DONE' || t.status === 'FAILED')
          );
          if (allSettled) {
            this.stopWatchers();
          }
        },
        error: (err) => {
          if (err?.status === 404 || err?.status === 410) {
            this.stopWatchers();
          }
        },
      });
  }

  private applyJobUpdate(job: TranslationJob): void {
    const prevJob = this.activeJob();
    const prevStatus = prevJob?.status;
    if (this.firstSseLatencyMs == null && this.sseStartMs != null) {
      this.firstSseLatencyMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - this.sseStartMs;
      logTextPerf('SSE_FIRST_EVENT', 'EVENT', {
        mode: job.outputMode,
        jobId: job.jobId,
        fileExt: job.files[0]?.format,
        durationMs: this.firstSseLatencyMs,
        jobStage: job.currentStage,
      });
    }
    this.lastSeenVersion = Math.max(this.lastSeenVersion, job.version ?? 0);

    // Merge incremental per-page SSE payloads cleanly without clobbering earlier completed pages
    let mergedJob = job;
    if (prevJob && prevJob.jobId === job.jobId) {
      const prevPreviews = new Map<string, TargetTranslationTask['previewPairs']>();
      for (const f of prevJob.files) {
        for (const t of f.targets) {
          if (t.previewPairs && t.previewPairs.length > 0) {
            prevPreviews.set(t.taskId, t.previewPairs);
          }
        }
      }
      mergedJob = {
        ...job,
        files: job.files.map((f) => ({
          ...f,
          targets: f.targets.map((t) => {
            const existing = prevPreviews.get(t.taskId) ?? [];
            const incomingFull = t.previewPairs && t.previewPairs.length > 0 ? t.previewPairs : null;
            const incomingDelta = t.lastCompletedPagePairs && t.lastCompletedPagePairs.length > 0
              ? t.lastCompletedPagePairs
              : null;
            if (incomingFull) {
              return t;
            }
            if (incomingDelta) {
              // Key defensively by locationHint + segmentId so distinct pages can never overwrite each other
              const byKey = new Map<string, TargetTranslationTask['previewPairs'][number]>();
              const keyOf = (p: TargetTranslationTask['previewPairs'][number]) =>
                `${p.locationHint || ''}|${p.segmentId}`;
              for (const p of existing) byKey.set(keyOf(p), p);
              for (const p of incomingDelta) byKey.set(keyOf(p), p);
              const mergedPairs = Array.from(byKey.values()).sort((a, b) => {
                const ma = /page\s+(\d+)/i.exec(a.locationHint || '') || /page=(\d+)/i.exec(a.nodeAddress || '');
                const mb = /page\s+(\d+)/i.exec(b.locationHint || '') || /page=(\d+)/i.exec(b.nodeAddress || '');
                const pa = ma ? Number(ma[1]) : 1;
                const pb = mb ? Number(mb[1]) : 1;
                return pa !== pb ? pa - pb : a.index - b.index;
              });
              return { ...t, previewPairs: mergedPairs };
            }
            if (existing.length > 0) {
              return { ...t, previewPairs: existing };
            }
            return t;
          }),
        })),
      };
    } else {
      // Initial rehydrate / first SSE event: if delta exists without previewPairs, seed it
      mergedJob = {
        ...job,
        files: job.files.map((f) => ({
          ...f,
          targets: f.targets.map((t) =>
            (!t.previewPairs || t.previewPairs.length === 0) &&
            t.lastCompletedPagePairs &&
            t.lastCompletedPagePairs.length > 0
              ? { ...t, previewPairs: [...t.lastCompletedPagePairs].sort((a, b) => a.index - b.index) }
              : t
          ),
        })),
      };
    }

    this.activeJob.set(mergedJob);
    const currentPreview = this.selectedPreviewTaskId();
    if (!currentPreview) {
      const firstDone = mergedJob.files.flatMap((f) => f.targets).find((t) => t.status === 'DONE');
      if (firstDone) {
        this.selectedPreviewTaskId.set(firstDone.taskId);
      }
    }

    const allSettled = mergedJob.files.every((f) =>
      f.targets.every((t) => t.status === 'DONE' || t.status === 'FAILED')
    );
    if (allSettled) {
      if (prevStatus && prevStatus !== 'DONE' && mergedJob.status === 'DONE' && this.notifiedJobId !== mergedJob.jobId) {
        this.notifiedJobId = mergedJob.jobId;
        const fname = mergedJob.files[0]?.targets[0]?.outputFileName || mergedJob.files[0]?.originalFileName || 'Translation';
        this.readyNotification.set(`${fname} is ready to download.`);
      }
      if (this.cachingJobId !== mergedJob.jobId) {
        this.cachingJobId = mergedJob.jobId;
        void this.cacheOutputsLocally(mergedJob);
      }
      if (this.summaryLoggedJobId !== mergedJob.jobId) {
        this.summaryLoggedJobId = mergedJob.jobId;
        logSummaryPerf(mergedJob, this.firstSseLatencyMs);
      }
      // Fetch full preview pairs once on completion if not included in the SSE delta
      const activeTask = this.selectedPreviewTask();
      if (activeTask && activeTask.status === 'DONE' && (!activeTask.previewPairs || activeTask.previewPairs.length === 0)) {
        this.loadTaskPreview(activeTask.taskId);
      }
    }
  }

  loadTaskPreview(taskId: string, offset = 0, limit = 2500): void {
    const job = this.activeJob();
    if (!job || this.previewFetchInflight.has(taskId)) return;
    const owner = job.files.find((f) => f.targets.some((t) => t.taskId === taskId));
    if (!owner) return;
    this.previewFetchInflight.add(taskId);
    const tPrev0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.api.getTaskPreview(job.jobId, owner.fileId, taskId, offset, limit).subscribe({
      next: (res) => {
        logTextPerf('PREVIEW_FETCH', 'END', {
          mode: job.outputMode,
          jobId: job.jobId,
          taskId,
          fileExt: owner.format,
          durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - tPrev0,
          pairs: res.pairs.length,
          total: res.total,
        });
        this.previewFetchInflight.delete(taskId);
        this.activeJob.update((cur) => {
          if (!cur || cur.jobId !== job.jobId) return cur;
          return {
            ...cur,
            files: cur.files.map((f) =>
              f.fileId !== owner.fileId
                ? f
                : {
                    ...f,
                    targets: f.targets.map((t) =>
                      t.taskId === taskId ? { ...t, previewPairs: res.pairs } : t
                    ),
                  }
            ),
          };
        });
      },
      error: () => {
        this.previewFetchInflight.delete(taskId);
      },
    });
  }

  private async cacheOutputsLocally(job: TranslationJob): Promise<void> {
    const doneTasks = job.files.flatMap((f) => f.targets).filter((t) => t.status === 'DONE' && t.downloadUrl);
    if (doneTasks.length === 0) return;

    try {
      const urlMap: Record<string, string> = {};
      const blobMap: Record<string, Blob> = {};
      for (const task of doneTasks) {
        if (!task.downloadUrl) continue;
        const tBlob0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const resp = await fetch(task.downloadUrl, { cache: 'no-store' });
        if (resp.ok) {
          const blob = await resp.blob();
          blobMap[task.taskId] = blob;
          urlMap[task.taskId] = URL.createObjectURL(blob);
          logFilePerf('OUTPUT_BLOB_FETCH', 'END', {
            mode: job.outputMode || task.outputMode,
            jobId: job.jobId,
            taskId: task.taskId,
            fileExt: job.files[0]?.format,
            durationMs: (typeof performance !== 'undefined' ? performance.now() : Date.now()) - tBlob0,
            sizeBytes: blob.size,
          });
        }
      }
      if (Object.keys(urlMap).length > 0) {
        this.cachedOutputBlobs.set(blobMap);
        this.cachedDownloadUrls.set(urlMap);
      }

      if (job.files.length > 1 && job.zipDownloadUrl) {
        const zipResp = await fetch(job.zipDownloadUrl, { cache: 'no-store' });
        if (zipResp.ok) {
          const zipBlob = await zipResp.blob();
          this.cachedZipUrl.set(URL.createObjectURL(zipBlob));
        }
      }
    } catch {
      // Fall back to direct endpoint URL if pre-fetch is interrupted
    }
  }

  private revokeCachedUrls(): void {
    const urls = this.cachedDownloadUrls();
    for (const url of Object.values(urls)) {
      URL.revokeObjectURL(url);
    }
    this.cachedDownloadUrls.set({});
    this.cachedOutputBlobs.set({});
    const zip = this.cachedZipUrl();
    if (zip) {
      URL.revokeObjectURL(zip);
    }
    this.cachedZipUrl.set(null);
    this.cachingJobId = null;
  }

  stopWatchers(): void {
    this.streamSub?.unsubscribe();
    this.streamSub = null;
    this.pollSub?.unsubscribe();
    this.pollSub = null;
    this.activeStreamJobId = null;
  }

  buildScreenUrl(router: Router, screen: '' | 'input' | 'output'): string {
    const current = router.url.split('?')[0].toLowerCase();
    let prefix = '';
    if (current.startsWith('/tools/translate-files')) {
      prefix = '/tools/translate-files';
    } else if (current.startsWith('/translate-files')) {
      prefix = '/translate-files';
    }
    return screen ? `${prefix}/${screen}` : prefix || '/';
  }
}
