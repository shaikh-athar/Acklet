// packages/audio/src/audio-time.util.ts

export interface TrimRange {
  start: number;
  end: number;
}

export interface TrimHistoryState {
  past: TrimRange[];
  present: TrimRange;
  future: TrimRange[];
}

export function formatTimeMmSsMs(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '00:00.00';
  }
  const totalCentis = Math.round(seconds * 100);
  const mins = Math.floor(totalCentis / 6000);
  const secs = Math.floor((totalCentis % 6000) / 100);
  const centis = totalCentis % 100;

  return (
    String(mins).padStart(2, '0') +
    ':' +
    String(secs).padStart(2, '0') +
    '.' +
    String(centis).padStart(2, '0')
  );
}

export function parseTimeMmSsMs(raw: string): number | null {
  const value = (raw ?? '').trim();
  if (!value) return null;

  if (value.includes(':')) {
    const parts = value.split(':');
    if (parts.length !== 2) return null;

    const minStr = parts[0].trim();
    const secStr = parts[1].trim();
    if (!/^\d+$/.test(minStr) || !/^\d+(\.\d+)?$/.test(secStr)) return null;

    const mins = Number(minStr);
    const secs = Number(secStr);
    if (!Number.isFinite(mins) || !Number.isFinite(secs) || secs < 0 || secs >= 60) {
      return null;
    }

    return Math.round((mins * 60 + secs) * 1000) / 1000;
  }

  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  return Math.round(numeric * 1000) / 1000;
}

/**
 * Formats typed numeric digits smoothly into `mm:ss.ms` (`00:00.00`) without requiring `:` or `.`.
 * Preserves explicit decimal seconds (e.g. `8.5`) or explicit `m:ss` formats if typed manually.
 */
export function autoFormatTrimTimeInput(
  rawValue: string,
  prevValue = '',
  cursorAtEnd = true
): string {
  const cleaned = (rawValue ?? '').replace(/[^\d:.]/g, '');
  if (!cleaned) return '';

  // Allow typing explicit decimal seconds like "8.5" or "12.25" when no colon exists
  if (cleaned.includes('.') && !cleaned.includes(':')) {
    const firstDot = cleaned.indexOf('.');
    const intPart = cleaned.slice(0, firstDot).replace(/\D/g, '').slice(0, 4);
    const fracPart = cleaned.slice(firstDot + 1).replace(/\D/g, '').slice(0, 2);
    return `${intPart}.${fracPart}`;
  }

  // Respect explicit single colon entered on an unformatted draft (e.g. "1:25" or "1:25.5")
  const prevHasColon = (prevValue ?? '').includes(':');
  if (cleaned.includes(':') && !prevHasColon && cleaned.length < 8) {
    const [rawMin, ...rest] = cleaned.split(':');
    const mins = rawMin.replace(/\D/g, '').slice(0, 2);
    const secRaw = rest.join('');
    if (secRaw.includes('.')) {
      const [sPart, fPart = ''] = secRaw.split('.');
      return `${mins}:${sPart.replace(/\D/g, '').slice(0, 2)}.${fPart.replace(/\D/g, '').slice(0, 2)}`;
    }
    return `${mins}:${secRaw.replace(/\D/g, '').slice(0, 2)}`;
  }

  // Auto-format pure digit entry or edits over existing `mm:ss.ms` mask
  let digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.length > 6) {
    digits = cursorAtEnd ? digits.slice(-6) : digits.slice(0, 6);
  }

  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  }
  return `${digits.slice(0, 2)}:${digits.slice(2, 4)}.${digits.slice(4)}`;
}

export type TimeInputValidationResult =
  | { status: 'valid'; seconds: number }
  | { status: 'incomplete' }
  | { status: 'invalid'; error: string };

/**
 * Validates and parses a user-entered trim timestamp against `[0, durationSec]`.
 */
export function validateAndParseTimeInput(
  rawValue: string,
  durationSec: number,
  label: 'Start' | 'End',
  allowPartial = false
): TimeInputValidationResult {
  const value = (rawValue ?? '').trim();
  if (!value) {
    return allowPartial
      ? { status: 'incomplete' }
      : { status: 'invalid', error: `Enter ${label.toLowerCase()} time as mm:ss.ms (for example 00:08.50).` };
  }

  if (allowPartial && (value.endsWith(':') || value.endsWith('.'))) {
    return { status: 'incomplete' };
  }

  const normalized = value.endsWith('.') || value.endsWith(':') ? `${value}0` : value;
  let totalSec: number | null = null;

  if (normalized.includes(':')) {
    const match = /^(\d{1,3}):(\d{1,2})(?:\.(\d{1,3}))?$/.exec(normalized);
    if (!match) {
      return {
        status: 'invalid',
        error: `Enter ${label.toLowerCase()} time as mm:ss.ms (for example 00:08.50).`,
      };
    }
    const mins = Number(match[1]);
    const secs = Number(match[2]);
    const frac = match[3] ? Number(`0.${match[3]}`) : 0;
    if (!Number.isFinite(secs) || secs < 0 || secs >= 60) {
      return {
        status: 'invalid',
        error: `${label} seconds (${String(secs).padStart(2, '0')}) must be between 00 and 59.`,
      };
    }
    totalSec = Math.round((mins * 60 + secs + frac) * 1000) / 1000;
  } else {
    totalSec = parseTimeMmSsMs(normalized);
    if (totalSec === null) {
      return {
        status: 'invalid',
        error: `Enter ${label.toLowerCase()} time as mm:ss.ms (for example 00:08.50).`,
      };
    }
  }

  if (totalSec < 0) {
    return { status: 'invalid', error: `${label} time cannot be negative.` };
  }

  const totalCentis = Math.round(totalSec * 100);
  const durationCentis = Math.round(durationSec * 100);
  if (durationSec > 0 && totalSec > durationSec + 0.005 && totalCentis > durationCentis) {
    return {
      status: 'invalid',
      error: `${label} time (${formatTimeMmSsMs(totalSec)}) cannot exceed duration (${formatTimeMmSsMs(durationSec)}).`,
    };
  }

  return {
    status: 'valid',
    seconds: durationSec > 0 ? Math.min(durationSec, totalSec) : totalSec,
  };
}

export function clampTrimRange(
  startSec: number,
  endSec: number,
  durationSec: number,
  minClipSec = 0.05
): TrimRange {
  const total = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  if (total <= 0) {
    return { start: 0, end: 0 };
  }

  const effectiveMin = Math.min(minClipSec, total);
  let start = Number.isFinite(startSec) ? Math.max(0, startSec) : 0;
  let end = Number.isFinite(endSec) ? Math.min(total, endSec) : total;

  if (start > total - effectiveMin) {
    start = Math.max(0, total - effectiveMin);
  }
  if (end < start + effectiveMin) {
    end = Math.min(total, start + effectiveMin);
  }
  if (end - start < effectiveMin) {
    start = Math.max(0, end - effectiveMin);
  }

  return {
    start: Math.round(start * 1000) / 1000,
    end: Math.round(end * 1000) / 1000,
  };
}

export function applyRingtoneTrimRange(
  currentStartSec: number,
  _currentEndSec: number,
  durationSec: number,
  maxRingtoneSec = 30,
  minClipSec = 0.05
): TrimRange {
  const total = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  if (total <= 0) return { start: 0, end: 0 };

  const start = Math.max(0, Math.min(currentStartSec, Math.max(0, total - minClipSec)));
  const cappedEnd = Math.min(total, start + maxRingtoneSec);
  return clampTrimRange(start, cappedEnd, total, minClipSec);
}

export function createTrimHistory(initial: TrimRange): TrimHistoryState {
  return {
    past: [],
    present: { ...initial },
    future: [],
  };
}

export function pushTrimHistory(state: TrimHistoryState, next: TrimRange, maxSteps = 50): TrimHistoryState {
  if (
    Math.abs(state.present.start - next.start) < 0.001 &&
    Math.abs(state.present.end - next.end) < 0.001
  ) {
    return state;
  }

  const past = [...state.past, { ...state.present }];
  if (past.length > maxSteps) {
    past.shift();
  }
  return {
    past,
    present: { ...next },
    future: [],
  };
}

export function undoTrimHistory(state: TrimHistoryState): TrimHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: { ...previous },
    future: [{ ...state.present }, ...state.future],
  };
}

export function redoTrimHistory(state: TrimHistoryState): TrimHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, { ...state.present }],
    present: { ...next },
    future: state.future.slice(1),
  };
}

export function buildAudioOutputBaseName(
  originalName: string,
  suffix: '_trimmed' | '_full' | '_converted'
): string {
  const clean = (originalName || 'audio').trim();
  const dotIdx = clean.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
  const safeBase =
    rawBase
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+|\.+$/g, '') || 'audio';

  if (safeBase.endsWith(suffix)) {
    return safeBase;
  }
  return `${safeBase}${suffix}`;
}

export function sanitizeOutputBaseName(value: string, fallbackBase: string): string {
  const cleaned = (value || '')
    .trim()
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/^\.+|\.+$/g, '');
  return cleaned || fallbackBase;
}

export function buildAudioOutputFilename(
  originalName: string,
  suffix: '_trimmed' | '_full' | '_converted',
  extension: string
): string {
  const ext = (extension || 'mp3').replace(/^\./, '').toLowerCase();
  const base = buildAudioOutputBaseName(originalName, suffix);
  return `${base}.${ext}`;
}

export function splitFilenameBaseAndExt(filename: string): { base: string; ext: string } {
  const clean = (filename || 'audio').trim();
  const dotIdx = clean.lastIndexOf('.');
  if (dotIdx > 0 && dotIdx < clean.length - 1) {
    return { base: clean.slice(0, dotIdx), ext: clean.slice(dotIdx + 1) };
  }
  return { base: clean, ext: '' };
}

export function renameFilenamePreservingExtension(
  currentFilename: string,
  newBaseName: string
): string {
  const { base: fallbackBase, ext } = splitFilenameBaseAndExt(currentFilename);
  const safeBase = sanitizeOutputBaseName(newBaseName, fallbackBase || 'audio');
  return ext ? `${safeBase}.${ext}` : safeBase;
}
