import type { OutputMode, TranslationJob } from '../models/translate.models';

export type PerfChannel = 'FILE' | 'TEXT';
export type PerfEvent = 'START' | 'END' | 'EVENT';

export interface PerfFields {
  mode?: OutputMode | string | null;
  jobId?: string | null;
  taskId?: string | null;
  fileExt?: string | null;
  langPair?: string | null;
  durationMs?: number;
  [key: string]: string | number | boolean | null | undefined;
}

export function perfModeTag(mode?: OutputMode | string | null): 'TEXT_EXPORT' | 'PRESERVE_FILE' | 'UNKNOWN' {
  if (mode === 'TEXT_ONLY' || mode === 'TEXT_EXPORT') return 'TEXT_EXPORT';
  if (mode === 'PRESERVE_LAYOUT' || mode === 'PRESERVE_FILE') return 'PRESERVE_FILE';
  return 'UNKNOWN';
}

function formatFields(fields: PerfFields): string {
  const ordered: string[] = [
    `mode=${perfModeTag(fields.mode)}`,
    `jobId=${fields.jobId || '-'}`,
    `taskId=${fields.taskId || '-'}`,
    `fileExt=${fields.fileExt || '-'}`,
    `langPair=${fields.langPair || '-'}`,
  ];
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === '') continue;
    if (k === 'mode' || k === 'jobId' || k === 'taskId' || k === 'fileExt' || k === 'langPair') continue;
    ordered.push(`${k}=${typeof v === 'number' ? Math.round(v * 100) / 100 : v}`);
  }
  return ordered.join(' ');
}

function emit(channel: PerfChannel, stage: string, event: PerfEvent, fields: PerfFields): void {
  if (typeof console === 'undefined') return;
  const line = `[TRANSLATE][${channel}][FE] ${formatFields(fields)} stage=${stage} event=${event}`;
  console.info(line);
}

export function logFilePerf(stage: string, event: PerfEvent, fields: PerfFields = {}): void {
  emit('FILE', stage, event, fields);
}

export function logTextPerf(stage: string, event: PerfEvent, fields: PerfFields = {}): void {
  emit('TEXT', stage, event, fields);
}

const FILE_STAGES = new Set(['UPLOAD', 'PAGE_COUNT', 'EXTRACTION', 'QUALITY_GATE', 'OCR', 'PDF_BUILD', 'FILE_BUILD', 'VERIFICATION']);
const TEXT_STAGES = new Set(['DETECTION', 'TRANSLATION', 'QA_ROUND_TRIP']);

export function logSummaryPerf(job: TranslationJob, firstSseMs?: number | null): void {
  if (typeof console === 'undefined' || !job) return;
  const stages = job.stageElapsedMs || {};
  const file = job.files[0];
  const task = file?.targets[0];
  const mode = perfModeTag(job.outputMode || task?.outputMode);
  const langPair = `${file?.detectedSourceLanguage || 'auto'}->${task?.targetLanguage || '-'}`;

  let fileMs = 0;
  let textMs = 0;
  let stageSumMs = 0;
  for (const [k, v] of Object.entries(stages)) {
    const ms = Number(v) || 0;
    stageSumMs += ms;
    const upper = k.toUpperCase();
    if (FILE_STAGES.has(upper)) fileMs += ms;
    else if (TEXT_STAGES.has(upper)) textMs += ms;
  }
  const createdMs = job.createdAt ? Date.parse(job.createdAt) : NaN;
  const completedMs = job.completedAt ? Date.parse(job.completedAt) : Date.now();
  const totalWallMs = Number.isFinite(createdMs) ? Math.max(stageSumMs, completedMs - createdMs) : stageSumMs;
  const denom = Math.max(1, stageSumMs);

  const stageRows = Object.entries(stages).map(([stage, ms]) => ({
    stage: stage.toLowerCase(),
    channel: FILE_STAGES.has(stage.toUpperCase()) ? 'FILE' : 'TEXT',
    durationMs: Math.round(ms),
    sharePct: Math.round((ms / denom) * 1000) / 10,
  }));

  console.info(
    `[TRANSLATE][SUMMARY][FE] mode=${mode} jobId=${job.jobId} fileExt=${file?.format || '-'} langPair=${langPair}` +
    ` totalMs=${Math.round(totalWallMs)} fileMs=${Math.round(fileMs)} textMs=${Math.round(textMs)}` +
    ` firstSseMs=${firstSseMs != null ? Math.round(firstSseMs) : -1}` +
    ` firstPageMs=${job.firstPageLatencyMs != null ? Math.round(job.firstPageLatencyMs) : -1}`
  );
  if (typeof console.table === 'function' && stageRows.length > 0) {
    console.table(stageRows);
  }
}
