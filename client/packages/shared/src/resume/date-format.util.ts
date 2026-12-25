// apps/tool-resume-builder/src/utils/date-format.util.ts

import type { CountryCode } from './resume.models';
import { getCountryRule } from './country-rules.config';

const MONTH_ABBR = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const YEAR_MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

/**
 * Formats a YYYY-MM string according to the target country's date convention.
 */
export function formatMonthYear(
  value: string | undefined | null,
  country?: CountryCode
): string {
  if (!value) return '';
  const trimmed = value.trim();
  const match = YEAR_MONTH_RE.exec(trimmed);
  if (!match) return trimmed;
  const year = match[1];
  const month = match[2];
  const rule = getCountryRule(country);
  if (rule.dateFormatStyle === 'mm-yyyy') {
    return `${month}/${year}`;
  }
  if (rule.dateFormatStyle === 'yyyy-mm') {
    return `${year}/${month}`;
  }
  const monthIdx = Number(month) - 1;
  return `${MONTH_ABBR[monthIdx]} ${year}`;
}

/**
 * Formats a start/end pair consistently using the target country's date format and present label.
 */
export function formatDateRange(
  startDate: string,
  endDate: string,
  isCurrent: boolean,
  country?: CountryCode
): string {
  const rule = getCountryRule(country);
  const start = formatMonthYear(startDate, country);
  const end = isCurrent ? rule.datePresentLabel : formatMonthYear(endDate, country);
  if (start && end) return `${start} \u2013 ${end}`;
  if (start) return start;
  if (end) return end;
  return '';
}

/**
 * Returns true if the start date is strictly after the end date (when both are valid YYYY-MM).
 */
export function isDateRangeInverted(
  startDate: string,
  endDate: string,
  isCurrent: boolean
): boolean {
  if (isCurrent) return false;
  if (!startDate || !endDate) return false;
  if (!YEAR_MONTH_RE.test(startDate.trim()) || !YEAR_MONTH_RE.test(endDate.trim())) {
    return false;
  }
  return startDate.trim() > endDate.trim();
}

/**
 * Formats an ISO timestamp as relative human-friendly copy ("just now", "1 min ago", etc.).
 */
export function formatRelativeSavedTime(iso: string, nowMs = Date.now()): string {
  if (!iso) return 'just now';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'just now';

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return 'just now';

  const mins = Math.round(diffSec / 60);
  if (mins <= 1) return '1 min ago';
  if (mins < 60) return `${mins} mins ago`;

  const hrs = Math.round(mins / 60);
  if (hrs <= 1) return '1 hr ago';
  if (hrs < 24) return `${hrs} hrs ago`;

  const days = Math.round(hrs / 24);
  return days <= 1 ? '1 day ago' : `${days} days ago`;
}
