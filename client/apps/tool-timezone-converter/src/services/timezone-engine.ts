// apps/tool-timezone-converter/src/services/timezone-engine.ts
import { getActiveI18nLocale, hasI18nKey, tKey } from '@acklet/shared';
import {
  ConvertedZoneResult,
  DstTransitionStatus,
  MeetingParticipantConfig,
  MeetingPlanResult,
  OverlapWindow,
  ParsedDateTimeInput,
  PlannerTimelineSlot,
  SourceResolutionResult,
  TimeFormatMode,
  WorldClockCardData,
  ZoneCatalogEntry,
  ZoneRuntimeInfo,
} from '../models/timezone.models';

interface ZonedWallParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/**
 * Search aliases (abbreviations, common city/country names) mapped to canonical IANA zones.
 * These are strictly for search discoverability — offsets are NEVER hardcoded.
 */
const ZONE_SEARCH_ALIASES: Record<string, string[]> = {
  'UTC': ['UTC', 'GMT', 'Coordinated Universal Time', 'Zulu'],
  'Etc/UTC': ['UTC', 'GMT', 'Coordinated Universal Time'],
  'America/New_York': ['EST', 'EDT', 'ET', 'Eastern', 'NYC', 'US Eastern', 'Boston', 'Miami', 'Washington'],
  'America/Chicago': ['CST', 'CDT', 'CT', 'Central', 'US Central', 'Dallas', 'Houston', 'Austin'],
  'America/Denver': ['MST', 'MDT', 'MT', 'Mountain', 'US Mountain', 'Boulder'],
  'America/Phoenix': ['MST', 'Arizona'],
  'America/Los_Angeles': ['PST', 'PDT', 'PT', 'Pacific', 'US Pacific', 'San Francisco', 'SF', 'Seattle', 'Silicon Valley'],
  'America/Anchorage': ['AKST', 'AKDT', 'Alaska'],
  'Pacific/Honolulu': ['HST', 'Hawaii'],
  'America/Toronto': ['EST', 'EDT', 'Canada Eastern', 'Ottawa', 'Montreal'],
  'America/Vancouver': ['PST', 'PDT', 'Canada Pacific'],
  'America/Sao_Paulo': ['BRT', 'BRST', 'Brazil', 'Rio'],
  'America/Mexico_City': ['CST', 'CDT', 'Mexico'],
  'America/Argentina/Buenos_Aires': ['ART', 'Buenos Aires', 'Argentina'],
  'Europe/London': ['GMT', 'BST', 'UK', 'United Kingdom', 'Britain', 'England'],
  'Europe/Dublin': ['GMT', 'IST', 'Ireland'],
  'Europe/Paris': ['CET', 'CEST', 'France'],
  'Europe/Berlin': ['CET', 'CEST', 'Germany', 'Munich', 'Frankfurt'],
  'Europe/Madrid': ['CET', 'CEST', 'Spain'],
  'Europe/Rome': ['CET', 'CEST', 'Italy'],
  'Europe/Amsterdam': ['CET', 'CEST', 'Netherlands'],
  'Europe/Zurich': ['CET', 'CEST', 'Switzerland', 'Geneva'],
  'Europe/Athens': ['EET', 'EEST', 'Greece'],
  'Europe/Istanbul': ['TRT', 'Turkey'],
  'Europe/Moscow': ['MSK', 'Russia'],
  'Africa/Cairo': ['EET', 'EEST', 'Egypt'],
  'Africa/Johannesburg': ['SAST', 'South Africa'],
  'Africa/Lagos': ['WAT', 'Nigeria'],
  'Asia/Dubai': ['GST', 'UAE', 'Abu Dhabi'],
  'Asia/Karachi': ['PKT', 'Pakistan', 'Lahore', 'Islamabad'],
  'Asia/Kolkata': ['IST', 'India', 'Mumbai', 'Delhi', 'New Delhi', 'Bengaluru', 'Bangalore', 'Chennai', 'Hyderabad', 'Pune', 'Calcutta', 'Asia/Calcutta'],
  'Asia/Kathmandu': ['NPT', 'Nepal', 'Katmandu', 'Asia/Katmandu'],
  'Asia/Ho_Chi_Minh': ['ICT', 'Vietnam', 'Saigon', 'Asia/Saigon'],
  'Europe/Kyiv': ['EET', 'EEST', 'Ukraine', 'Kiev', 'Europe/Kiev'],
  'Asia/Dhaka': ['BST', 'BDT', 'Bangladesh'],
  'Asia/Colombo': ['IST', 'SLST', 'Sri Lanka'],
  'Asia/Bangkok': ['ICT', 'Thailand'],
  'Asia/Jakarta': ['WIB', 'Indonesia'],
  'Asia/Singapore': ['SGT', 'Singapore'],
  'Asia/Hong_Kong': ['HKT', 'Hong Kong'],
  'Asia/Shanghai': ['CST', 'China', 'Beijing', 'Shenzhen'],
  'Asia/Taipei': ['CST', 'Taiwan'],
  'Asia/Seoul': ['KST', 'Korea', 'South Korea'],
  'Asia/Tokyo': ['JST', 'Japan', 'Osaka', 'Kyoto'],
  'Australia/Perth': ['AWST', 'Western Australia'],
  'Australia/Adelaide': ['ACST', 'ACDT', 'South Australia'],
  'Australia/Sydney': ['AEST', 'AEDT', 'Australia', 'Melbourne', 'Canberra'],
  'Pacific/Auckland': ['NZST', 'NZDT', 'New Zealand', 'Wellington'],
  'Pacific/Kiritimati': ['LINT', 'Line Islands', 'Christmas Island'],
  'Pacific/Apia': ['WSST', 'WSDT', 'Samoa'],
  'America/St_Johns': ['NST', 'NDT', 'Newfoundland'],
  'Australia/Lord_Howe': ['LHST', 'LHDT', 'Lord Howe'],
};

const FALLBACK_ZONES: string[] = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Istanbul',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Karachi',
  'Asia/Kolkata',
  'Asia/Kathmandu',
  'Asia/Singapore',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
];

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>();
const displayFormatterCache = new Map<string, Intl.DateTimeFormat>();
const offsetFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = partsFormatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    partsFormatterCache.set(timeZone, fmt);
  }
  return fmt;
}

function getOffsetFormatter(timeZone: string, style: 'short' | 'shortOffset' | 'longOffset'): Intl.DateTimeFormat {
  const key = `${timeZone}|${style}`;
  let fmt = offsetFormatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: style,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    offsetFormatterCache.set(key, fmt);
  }
  return fmt;
}

function getDisplayFormatter(
  timeZone: string,
  optionsKey: string,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-US'
): Intl.DateTimeFormat {
  const key = `${locale}|${timeZone}|${optionsKey}`;
  let fmt = displayFormatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, { ...options, timeZone });
    displayFormatterCache.set(key, fmt);
  }
  return fmt;
}

export function isValidIanaZone(zoneId: string): boolean {
  if (!zoneId || typeof zoneId !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zoneId });
    return true;
  } catch {
    return false;
  }
}

export function getUserLocalZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) {
      const modern = CLDR_MODERN_ZONE_MAP[tz];
      if (modern && isValidIanaZone(modern)) return modern;
      if (isValidIanaZone(tz)) return tz;
    }
  } catch {
    // ignore
  }
  return 'UTC';
}

const CLDR_MODERN_ZONE_MAP: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Europe/Kiev': 'Europe/Kyiv',
};

export function getSupportedIanaZones(): string[] {
  const intlAny = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  if (typeof intlAny.supportedValuesOf === 'function') {
    try {
      const raw = intlAny.supportedValuesOf('timeZone');
      const normalized = new Set<string>(['UTC']);
      for (const z of raw) {
        const modern = CLDR_MODERN_ZONE_MAP[z];
        if (modern && isValidIanaZone(modern)) {
          normalized.add(modern);
        } else {
          normalized.add(z);
        }
      }
      return Array.from(normalized);
    } catch {
      // ignore and fall back
    }
  }
  return [...FALLBACK_ZONES];
}

export function toTimezoneCityKey(zoneId: string): string {
  if (zoneId === 'UTC' || zoneId === 'Etc/UTC') return 'utc';
  const modern = CLDR_MODERN_ZONE_MAP[zoneId] ?? zoneId;
  return modern.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function toTimezoneRegionKey(zoneId: string): string {
  if (zoneId === 'UTC' || zoneId === 'Etc/UTC') return 'universal';
  const parts = zoneId.split('/');
  if (parts.length <= 1) return zoneId.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  return parts.slice(0, -1).join('_').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

export function formatZoneCity(zoneId: string): string {
  const key = `timezone.cities.${toTimezoneCityKey(zoneId)}`;
  if (hasI18nKey(key)) return tKey(key);
  if (zoneId === 'UTC' || zoneId === 'Etc/UTC') return 'UTC';
  const parts = zoneId.split('/');
  const leaf = parts[parts.length - 1] || zoneId;
  return leaf.replace(/_/g, ' ');
}

export function formatZoneRegion(zoneId: string): string {
  const key = `timezone.regions.${toTimezoneRegionKey(zoneId)}`;
  if (hasI18nKey(key)) return tKey(key);
  if (zoneId === 'UTC' || zoneId === 'Etc/UTC') return 'Universal';
  const parts = zoneId.split('/');
  if (parts.length <= 1) return zoneId;
  return parts.slice(0, -1).join(' / ').replace(/_/g, ' ');
}

const catalogByLocale = new Map<string, ZoneCatalogEntry[]>();

export function getZoneCatalog(): ZoneCatalogEntry[] {
  const loc = getActiveI18nLocale();
  const cached = catalogByLocale.get(loc);
  if (cached) return cached;
  const zones = getSupportedIanaZones();
  const built = zones.map((id) => {
    const city = formatZoneCity(id);
    const region = formatZoneRegion(id);
    const rawLeaf = (id === 'UTC' || id === 'Etc/UTC') ? 'UTC' : (id.split('/').pop() || id).replace(/_/g, ' ');
    const aliases = ZONE_SEARCH_ALIASES[id] ?? [];
    const searchTokens = [id, city, rawLeaf, region, ...aliases].join(' ').toLowerCase();
    return {
      id,
      city,
      region,
      searchTokens,
      aliases,
    };
  });
  catalogByLocale.set(loc, built);
  return built;
}

export function getZonedWallParts(epochMs: number, timeZone: string): ZonedWallParts {
  const parts = getPartsFormatter(timeZone).formatToParts(new Date(epochMs));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  // Guard against hour 24 edge in any non-standard ICU build
  const hour = map['hour'] === 24 ? 0 : (map['hour'] ?? 0);
  return {
    year: map['year'] ?? 1970,
    month: map['month'] ?? 1,
    day: map['day'] ?? 1,
    hour,
    minute: map['minute'] ?? 0,
    second: map['second'] ?? 0,
  };
}

function wallPartsToUtcMs(p: Pick<ZonedWallParts, 'year' | 'month' | 'day' | 'hour' | 'minute'>): number {
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
}

/**
 * Computes the UTC offset in minutes for `timeZone` at a given UTC instant `epochMs`.
 * Positive means ahead of UTC (e.g. +330 for Asia/Kolkata).
 */
export function getZoneOffsetMinutes(epochMs: number, timeZone: string): number {
  const wall = getZonedWallParts(epochMs, timeZone);
  const wallAsUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second, 0);
  return Math.round((wallAsUtc - epochMs) / 60000);
}

export function formatOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return 'UTC+0';
  const sign = offsetMinutes > 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0 ? `UTC${sign}${hours}` : `UTC${sign}${hours}:${String(mins).padStart(2, '0')}`;
}

const ZONE_ABBREVIATION_MAP: Record<string, { std: string; dst?: string }> = {
  'America/New_York': { std: 'EST', dst: 'EDT' },
  'America/Toronto': { std: 'EST', dst: 'EDT' },
  'America/Detroit': { std: 'EST', dst: 'EDT' },
  'America/Indiana/Indianapolis': { std: 'EST', dst: 'EDT' },
  'America/Chicago': { std: 'CST', dst: 'CDT' },
  'America/Winnipeg': { std: 'CST', dst: 'CDT' },
  'America/Mexico_City': { std: 'CST', dst: 'CDT' },
  'America/Denver': { std: 'MST', dst: 'MDT' },
  'America/Edmonton': { std: 'MST', dst: 'MDT' },
  'America/Phoenix': { std: 'MST' },
  'America/Los_Angeles': { std: 'PST', dst: 'PDT' },
  'America/Vancouver': { std: 'PST', dst: 'PDT' },
  'America/Anchorage': { std: 'AKST', dst: 'AKDT' },
  'Pacific/Honolulu': { std: 'HST' },
  'America/St_Johns': { std: 'NST', dst: 'NDT' },
  'America/Halifax': { std: 'AST', dst: 'ADT' },
  'America/Sao_Paulo': { std: 'BRT', dst: 'BRST' },
  'America/Argentina/Buenos_Aires': { std: 'ART' },
  'America/Santiago': { std: 'CLT', dst: 'CLST' },
  'America/Bogota': { std: 'COT' },
  'America/Lima': { std: 'PET' },
  'Europe/London': { std: 'GMT', dst: 'BST' },
  'Europe/Dublin': { std: 'GMT', dst: 'IST' },
  'Europe/Lisbon': { std: 'WET', dst: 'WEST' },
  'Atlantic/Reykjavik': { std: 'GMT' },
  'Europe/Paris': { std: 'CET', dst: 'CEST' },
  'Europe/Berlin': { std: 'CET', dst: 'CEST' },
  'Europe/Madrid': { std: 'CET', dst: 'CEST' },
  'Europe/Rome': { std: 'CET', dst: 'CEST' },
  'Europe/Amsterdam': { std: 'CET', dst: 'CEST' },
  'Europe/Brussels': { std: 'CET', dst: 'CEST' },
  'Europe/Zurich': { std: 'CET', dst: 'CEST' },
  'Europe/Vienna': { std: 'CET', dst: 'CEST' },
  'Europe/Stockholm': { std: 'CET', dst: 'CEST' },
  'Europe/Oslo': { std: 'CET', dst: 'CEST' },
  'Europe/Copenhagen': { std: 'CET', dst: 'CEST' },
  'Europe/Warsaw': { std: 'CET', dst: 'CEST' },
  'Europe/Prague': { std: 'CET', dst: 'CEST' },
  'Europe/Budapest': { std: 'CET', dst: 'CEST' },
  'Europe/Athens': { std: 'EET', dst: 'EEST' },
  'Europe/Bucharest': { std: 'EET', dst: 'EEST' },
  'Europe/Helsinki': { std: 'EET', dst: 'EEST' },
  'Europe/Kyiv': { std: 'EET', dst: 'EEST' },
  'Europe/Kiev': { std: 'EET', dst: 'EEST' },
  'Africa/Cairo': { std: 'EET', dst: 'EEST' },
  'Europe/Istanbul': { std: 'TRT' },
  'Europe/Moscow': { std: 'MSK' },
  'Africa/Johannesburg': { std: 'SAST' },
  'Africa/Lagos': { std: 'WAT' },
  'Africa/Nairobi': { std: 'EAT' },
  'Asia/Dubai': { std: 'GST' },
  'Asia/Muscat': { std: 'GST' },
  'Asia/Riyadh': { std: 'AST' },
  'Asia/Jerusalem': { std: 'IST', dst: 'IDT' },
  'Asia/Tehran': { std: 'IRST', dst: 'IRDT' },
  'Asia/Karachi': { std: 'PKT' },
  'Asia/Kolkata': { std: 'IST' },
  'Asia/Calcutta': { std: 'IST' },
  'Asia/Colombo': { std: 'IST' },
  'Asia/Kathmandu': { std: 'NPT' },
  'Asia/Katmandu': { std: 'NPT' },
  'Asia/Dhaka': { std: 'BST' },
  'Asia/Bangkok': { std: 'ICT' },
  'Asia/Ho_Chi_Minh': { std: 'ICT' },
  'Asia/Saigon': { std: 'ICT' },
  'Asia/Jakarta': { std: 'WIB' },
  'Asia/Singapore': { std: 'SGT' },
  'Asia/Kuala_Lumpur': { std: 'MYT' },
  'Asia/Manila': { std: 'PHT' },
  'Asia/Hong_Kong': { std: 'HKT' },
  'Asia/Shanghai': { std: 'CST' },
  'Asia/Taipei': { std: 'CST' },
  'Asia/Seoul': { std: 'KST' },
  'Asia/Tokyo': { std: 'JST' },
  'Australia/Perth': { std: 'AWST' },
  'Australia/Adelaide': { std: 'ACST', dst: 'ACDT' },
  'Australia/Darwin': { std: 'ACST' },
  'Australia/Brisbane': { std: 'AEST' },
  'Australia/Sydney': { std: 'AEST', dst: 'AEDT' },
  'Australia/Melbourne': { std: 'AEST', dst: 'AEDT' },
  'Australia/Hobart': { std: 'AEST', dst: 'AEDT' },
  'Pacific/Auckland': { std: 'NZST', dst: 'NZDT' },
};

export function getZoneAbbreviation(epochMs: number, timeZone: string): string {
  if (timeZone === 'UTC' || timeZone === 'Etc/UTC') return 'UTC';

  const modernZone = CLDR_MODERN_ZONE_MAP[timeZone] ?? timeZone;
  const dst = isDstActive(epochMs, timeZone);
  const mapped = ZONE_ABBREVIATION_MAP[modernZone] ?? ZONE_ABBREVIATION_MAP[timeZone];
  if (mapped) {
    return dst && mapped.dst ? mapped.dst : mapped.std;
  }

  try {
    const parts = getOffsetFormatter(timeZone, 'short').formatToParts(new Date(epochMs));
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value?.trim();
    if (tzPart && /^[A-Z]{2,5}$/.test(tzPart) && !/^GMT[+-]?/i.test(tzPart) && !/^UTC[+-]?/i.test(tzPart)) {
      return tzPart;
    }
  } catch {
    // ignore
  }
  return formatOffsetLabel(getZoneOffsetMinutes(epochMs, timeZone));
}

export function isDstActive(epochMs: number, timeZone: string): boolean {
  const year = getZonedWallParts(epochMs, timeZone).year;
  const jan1 = Date.UTC(year, 0, 1, 12, 0, 0);
  const jul1 = Date.UTC(year, 6, 1, 12, 0, 0);
  const janOffset = getZoneOffsetMinutes(jan1, timeZone);
  const julOffset = getZoneOffsetMinutes(jul1, timeZone);
  if (janOffset === julOffset) return false;
  const currentOffset = getZoneOffsetMinutes(epochMs, timeZone);
  const standardOffset = Math.min(janOffset, julOffset);
  return currentOffset > standardOffset;
}

export function parseDateTimeStrings(dateStr: string, timeStr: string): {
  parsed?: ParsedDateTimeInput;
  error?: string;
  errorKey?: string;
  errorParams?: Record<string, string | number>;
} {
  const trimmedDate = (dateStr ?? '').trim();
  const trimmedTime = (timeStr ?? '').trim();

  if (!trimmedDate) {
    return { error: 'Enter a valid date (YYYY-MM-DD).', errorKey: 'timezone.errors.enterValidDate' };
  }
  if (!trimmedTime) {
    return { error: 'Enter a valid time (HH:MM).', errorKey: 'timezone.errors.enterValidTime' };
  }

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmedDate);
  if (!dateMatch) {
    return { error: 'Date must be in YYYY-MM-DD format.', errorKey: 'timezone.errors.dateFormat' };
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { error: 'Date is out of valid calendar range.', errorKey: 'timezone.errors.dateRange' };
  }

  // Strict calendar verification (catches e.g. 2026-02-29, 2026-04-31)
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return {
      error: `Calendar date ${trimmedDate} does not exist.`,
      errorKey: 'timezone.errors.dateNotExist',
      errorParams: { date: trimmedDate },
    };
  }

  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(trimmedTime);
  if (!timeMatch) {
    return { error: 'Time must be in HH:MM format.', errorKey: 'timezone.errors.timeFormat' };
  }

  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return { error: 'Time must be between 00:00 and 23:59.', errorKey: 'timezone.errors.timeRange' };
  }

  return { parsed: { year, month, day, hour, minute } };
}

function sameWallMinute(a: ZonedWallParts, b: ParsedDateTimeInput): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute
  );
}

function formatDateYmd(p: Pick<ZonedWallParts, 'year' | 'month' | 'day'>): string {
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function formatTime24Hm(p: Pick<ZonedWallParts, 'hour' | 'minute'>): string {
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/**
 * Resolves a wall-clock date+time in `sourceZone` to an exact UTC epoch timestamp,
 * detecting DST spring-forward gaps and fall-back repeated hours.
 */
export function resolveSourceDateTime(
  dateStr: string,
  timeStr: string,
  sourceZone: string
): SourceResolutionResult {
  if (!isValidIanaZone(sourceZone)) {
    return {
      valid: false,
      error: `Unknown time zone "${sourceZone}".`,
      errorKey: 'timezone.errors.unknownZone',
      errorParams: { zone: sourceZone },
      dstStatus: 'normal',
    };
  }

  const { parsed, error, errorKey, errorParams } = parseDateTimeStrings(dateStr, timeStr);
  if (!parsed) {
    return {
      valid: false,
      error: error ?? 'Invalid date or time.',
      errorKey: errorKey ?? 'timezone.errors.invalidDateTime',
      errorParams,
      dstStatus: 'normal',
    };
  }

  const targetUtc = wallPartsToUtcMs(parsed);

  // Probe surrounding offsets to find all exact wall-clock matches (handles DST repeated hours)
  const initialOffset = getZoneOffsetMinutes(targetUtc, sourceZone);
  let candidate = targetUtc - initialOffset * 60000;
  for (let i = 0; i < 3; i++) {
    const parts = getZonedWallParts(candidate, sourceZone);
    const diffMs = wallPartsToUtcMs(parts) - targetUtc;
    if (diffMs === 0) break;
    candidate -= diffMs;
  }

  const exactMatches = new Set<number>();
  const probes = [0, -60, 60, -30, 30, -120, 120];
  for (const deltaMin of probes) {
    const probeMs = candidate + deltaMin * 60000;
    const probeParts = getZonedWallParts(probeMs, sourceZone);
    if (sameWallMinute(probeParts, parsed)) {
      // Align second to 0
      exactMatches.add(probeMs - probeParts.second * 1000);
    }
  }

  if (exactMatches.size > 0) {
    const sorted = Array.from(exactMatches).sort((a, b) => a - b);
    const chosen = sorted[0];
    const resolvedParts = getZonedWallParts(chosen, sourceZone);

    let dstStatus: DstTransitionStatus = 'normal';
    let dstNotice: string | undefined;
    let dstNoticeKey: string | undefined;
    let dstNoticeParams: Record<string, string | number> | undefined;

    if (sorted.length > 1) {
      dstStatus = 'repeated';
      const firstAbbr = getZoneAbbreviation(sorted[0], sourceZone);
      const secondAbbr = getZoneAbbreviation(sorted[1], sourceZone);
      const time24 = formatTime24Hm(parsed);
      const city = formatZoneCity(sourceZone);
      dstNotice = `${time24} occurs twice in ${city} (DST fall back: ${firstAbbr} / ${secondAbbr}). Showing first occurrence (${firstAbbr}).`;
      dstNoticeKey = 'timezone.errors.dstRepeated';
      dstNoticeParams = { time: time24, city, firstAbbr, secondAbbr };
    }

    return {
      valid: true,
      epochMs: chosen,
      dstStatus,
      dstNotice,
      dstNoticeKey,
      dstNoticeParams,
      resolvedDate: formatDateYmd(resolvedParts),
      resolvedTime24: formatTime24Hm(resolvedParts),
      sourceParts: {
        year: resolvedParts.year,
        month: resolvedParts.month,
        day: resolvedParts.day,
        hour: resolvedParts.hour,
        minute: resolvedParts.minute,
      },
    };
  }

  // Non-existent wall-clock time (DST spring-forward gap).
  // Advance past the gap from the pre-transition offset ('compatible' semantics).
  const approxEpoch = targetUtc - initialOffset * 60000;
  const offsetBefore = getZoneOffsetMinutes(approxEpoch - 12 * 3600_000, sourceZone);
  const offsetAfter = getZoneOffsetMinutes(approxEpoch + 12 * 3600_000, sourceZone);
  const gapAdjusted = targetUtc - offsetBefore * 60000;
  const resolvedParts = getZonedWallParts(gapAdjusted, sourceZone);
  const abbr = getZoneAbbreviation(gapAdjusted, sourceZone);
  const gapMinutes = Math.max(1, offsetAfter - offsetBefore);

  const time24 = formatTime24Hm(parsed);
  const adjusted24 = formatTime24Hm(resolvedParts);
  const city = formatZoneCity(sourceZone);

  return {
    valid: true,
    epochMs: gapAdjusted,
    dstStatus: 'skipped',
    dstNotice: `${time24} does not exist in ${city} (clocks spring forward ${gapMinutes}m). Adjusted to ${adjusted24} ${abbr}.`,
    dstNoticeKey: 'timezone.errors.dstSkipped',
    dstNoticeParams: { time: time24, city, gapMinutes, adjusted: adjusted24, abbr },
    resolvedDate: formatDateYmd(resolvedParts),
    resolvedTime24: formatTime24Hm(resolvedParts),
    sourceParts: {
      year: resolvedParts.year,
      month: resolvedParts.month,
      day: resolvedParts.day,
      hour: resolvedParts.hour,
      minute: resolvedParts.minute,
    },
  };
}

export function formatMinutesDifference(diffMinutes: number, zeroLabel?: string): string {
  if (diffMinutes === 0) {
    if (zeroLabel === 'Same as source') return tKey('timezone.convert.sameAsSource');
    if (zeroLabel === 'Your zone') return tKey('timezone.common.yourZone');
    return zeroLabel ?? tKey('timezone.common.sameTime');
  }
  const sign = diffMinutes > 0 ? '+' : '-';
  const abs = Math.abs(diffMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  if (hours > 0 && mins > 0) return `${sign}${hours}h ${mins}m`;
  if (hours > 0) return `${sign}${hours}h`;
  return `${sign}${mins}m`;
}

export function formatTimeDisplay(
  epochMs: number,
  timeZone: string,
  format: TimeFormatMode,
  locale = 'en-US'
): string {
  const fmt = getDisplayFormatter(
    timeZone,
    `time-${format}`,
    {
      hour: format === '12h' ? 'numeric' : '2-digit',
      minute: '2-digit',
      hour12: format === '12h',
      hourCycle: format === '24h' ? 'h23' : undefined,
    },
    locale
  );
  return fmt.format(new Date(epochMs));
}

export function formatDateDisplay(epochMs: number, timeZone: string, locale = 'en-US'): string {
  const fmt = getDisplayFormatter(
    timeZone,
    'date-med',
    {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    },
    locale
  );
  return fmt.format(new Date(epochMs));
}

export function formatWeekdayDisplay(epochMs: number, timeZone: string, locale = 'en-US'): string {
  const fmt = getDisplayFormatter(
    timeZone,
    'weekday-short',
    {
      weekday: 'short',
    },
    locale
  );
  return fmt.format(new Date(epochMs));
}

export function computeCalendarDayDelta(
  target: Pick<ZonedWallParts, 'year' | 'month' | 'day'>,
  source: Pick<ZonedWallParts, 'year' | 'month' | 'day'>
): number {
  const tUtc = Date.UTC(target.year, target.month - 1, target.day);
  const sUtc = Date.UTC(source.year, source.month - 1, source.day);
  return Math.round((tUtc - sUtc) / 86_400_000);
}

export function formatDayDeltaLabel(dayDelta: number): string {
  if (dayDelta === 0) return tKey('timezone.convert.sameDay');
  if (dayDelta === 1) return tKey('timezone.convert.nextDayLong');
  if (dayDelta === -1) return tKey('timezone.convert.prevDayLong');
  return dayDelta > 0
    ? tKey('timezone.convert.daysPlus', { count: dayDelta })
    : tKey('timezone.convert.daysMinus', { count: Math.abs(dayDelta) });
}

export function convertToTargetZone(
  epochMs: number,
  sourceZone: string,
  targetZone: string,
  userZone: string,
  format: TimeFormatMode,
  nowMs: number,
  locale = 'en-US'
): ConvertedZoneResult {
  const sourceParts = getZonedWallParts(epochMs, sourceZone);
  const targetParts = getZonedWallParts(epochMs, targetZone);

  const sourceOffset = getZoneOffsetMinutes(epochMs, sourceZone);
  const targetOffset = getZoneOffsetMinutes(epochMs, targetZone);
  const userOffset = getZoneOffsetMinutes(epochMs, userZone);

  const dayDelta = computeCalendarDayDelta(targetParts, sourceParts);
  const dayDeltaLabel = formatDayDeltaLabel(dayDelta);

  const formattedTime = formatTimeDisplay(epochMs, targetZone, format, locale);
  const formattedDate = formatDateDisplay(epochMs, targetZone, locale);
  const formattedWeekday = formatWeekdayDisplay(epochMs, targetZone, locale);
  const abbreviation = getZoneAbbreviation(epochMs, targetZone);
  const offsetLabel = formatOffsetLabel(targetOffset);
  const isDst = isDstActive(epochMs, targetZone);

  const diffFromSourceMinutes = targetOffset - sourceOffset;
  const diffFromUserMinutes = targetOffset - userOffset;
  const diffFromSourceLabel = formatMinutesDifference(diffFromSourceMinutes, 'Same as source');
  const diffFromUserLabel = formatMinutesDifference(diffFromUserMinutes, 'Your zone');

  const liveTimeFormatted = formatTimeDisplay(nowMs, targetZone, format, locale);
  const liveDateFormatted = `${formatWeekdayDisplay(nowMs, targetZone, locale)}, ${formatDateDisplay(nowMs, targetZone, locale)}`;

  const city = formatZoneCity(targetZone);
  const region = formatZoneRegion(targetZone);

  const copyText = `${city} (${targetZone}): ${formattedTime}, ${formattedWeekday}, ${formattedDate} (${abbreviation}, ${offsetLabel})`;

  return {
    zoneId: targetZone,
    city,
    region,
    formattedTime,
    formattedDate,
    formattedWeekday,
    abbreviation,
    offsetMinutes: targetOffset,
    offsetLabel,
    isDst,
    diffFromSourceLabel,
    diffFromUserLabel,
    diffFromSourceMinutes,
    diffFromUserMinutes,
    dayDelta,
    dayDeltaLabel,
    liveTimeFormatted,
    liveDateFormatted,
    copyText,
  };
}

export function getZoneRuntimeInfo(zoneId: string, nowMs: number, locale = 'en-US'): ZoneRuntimeInfo {
  const offsetMinutes = getZoneOffsetMinutes(nowMs, zoneId);
  const parts = getZonedWallParts(nowMs, zoneId);
  return {
    id: zoneId,
    city: formatZoneCity(zoneId),
    region: formatZoneRegion(zoneId),
    abbreviation: getZoneAbbreviation(nowMs, zoneId),
    offsetMinutes,
    offsetLabel: formatOffsetLabel(offsetMinutes),
    isDst: isDstActive(nowMs, zoneId),
    isDaytime: parts.hour >= 6 && parts.hour < 18,
    localHour: parts.hour,
    liveTime12: formatTimeDisplay(nowMs, zoneId, '12h', locale),
    liveTime24: formatTimeDisplay(nowMs, zoneId, '24h', locale),
    liveDate: `${formatWeekdayDisplay(nowMs, zoneId, locale)}, ${formatDateDisplay(nowMs, zoneId, locale)}`,
  };
}

export function buildWorldClockCard(
  zoneId: string,
  userZone: string,
  format: TimeFormatMode,
  nowMs: number,
  locale = 'en-US'
): WorldClockCardData {
  const info = getZoneRuntimeInfo(zoneId, nowMs, locale);
  const userOffset = getZoneOffsetMinutes(nowMs, userZone);
  const diffFromUserMinutes = info.offsetMinutes - userOffset;
  return {
    zoneId,
    city: info.city,
    region: info.region,
    liveTime: format === '12h' ? info.liveTime12 : info.liveTime24,
    liveDate: info.liveDate,
    abbreviation: info.abbreviation,
    offsetLabel: info.offsetLabel,
    isDst: info.isDst,
    isDaytime: info.isDaytime,
    diffFromUserLabel: formatMinutesDifference(diffFromUserMinutes, 'Your zone'),
    diffFromUserMinutes,
  };
}

export function isWorkingMinute(
  hour: number,
  minute: number,
  startHour: number,
  endHour: number
): boolean {
  if (startHour === endHour) return false;
  const current = hour * 60 + minute;
  const start = startHour * 60;
  const end = endHour * 60;
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

export function formatHourOption(hour: number, format: TimeFormatMode, locale = 'en-US'): string {
  const normalized = ((hour % 24) + 24) % 24;
  if (locale && locale !== 'en-US') {
    try {
      const sample = new Date(Date.UTC(2026, 0, 1, normalized, 0, 0));
      return new Intl.DateTimeFormat(locale, {
        timeZone: 'UTC',
        hour: format === '12h' ? 'numeric' : '2-digit',
        minute: '2-digit',
        hour12: format === '12h',
        hourCycle: format === '24h' ? 'h23' : undefined,
      }).format(sample);
    } catch {
      // fallback below
    }
  }
  if (format === '24h') {
    return `${String(normalized).padStart(2, '0')}:00`;
  }
  if (normalized === 0) return '12:00 AM';
  if (normalized === 12) return '12:00 PM';
  return normalized < 12 ? `${normalized}:00 AM` : `${normalized - 12}:00 PM`;
}

function formatDurationMinutes(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function getConstantOffsetInRange(startMs: number, endMs: number, zoneId: string): number | null {
  const o0 = getZoneOffsetMinutes(startMs, zoneId);
  const quarter = Math.floor((endMs - startMs) / 4);
  for (let k = 1; k <= 4; k++) {
    const sample = k === 4 ? endMs : startMs + quarter * k;
    if (getZoneOffsetMinutes(sample, zoneId) !== o0) {
      return null;
    }
  }
  return o0;
}

function getHourMinuteFast(
  epochMs: number,
  zoneId: string,
  constOffsetMinutes: number | null
): { hour: number; minute: number } {
  if (constOffsetMinutes !== null) {
    const d = new Date(epochMs + constOffsetMinutes * 60_000);
    return { hour: d.getUTCHours(), minute: d.getUTCMinutes() };
  }
  const w = getZonedWallParts(epochMs, zoneId);
  return { hour: w.hour, minute: w.minute };
}

function formatHourMinuteLabel(hour: number, minute: number, format: TimeFormatMode): string {
  const mm = String(minute).padStart(2, '0');
  if (format === '24h') {
    return `${String(hour).padStart(2, '0')}:${mm}`;
  }
  const h12 = hour % 12 || 12;
  const suffix = hour < 12 ? 'AM' : 'PM';
  return `${h12}:${mm} ${suffix}`;
}

/**
 * Evaluates 48 half-hour slots across the selected date in `baseZone` and identifies
 * all overlapping working-hour windows and the optimal ("best") meeting window.
 */
export function computeMeetingPlan(
  dateStr: string,
  baseZone: string,
  participants: MeetingParticipantConfig[],
  format: TimeFormatMode,
  locale = 'en-US'
): MeetingPlanResult {
  if (!isValidIanaZone(baseZone)) {
    return {
      valid: false,
      error: `Unknown base time zone "${baseZone}".`,
      errorKey: 'timezone.errors.unknownBaseZone',
      errorParams: { zone: baseZone },
      baseZone,
      dateStr,
      slots: [],
      windows: [],
      bestWindow: null,
      maxPartialCount: 0,
      bestPartialWindow: null,
    };
  }

  const startResolution = resolveSourceDateTime(dateStr, '00:00', baseZone);
  if (!startResolution.valid || startResolution.epochMs === undefined) {
    return {
      valid: false,
      error: startResolution.error ?? 'Enter a valid meeting date.',
      errorKey: startResolution.errorKey ?? 'timezone.errors.enterMeetingDate',
      errorParams: startResolution.errorParams,
      baseZone,
      dateStr,
      slots: [],
      windows: [],
      bestWindow: null,
      maxPartialCount: 0,
      bestPartialWindow: null,
    };
  }

  const dayStartMs = startResolution.epochMs;
  const slotCount = 48;
  const slotDurationMs = 30 * 60_000;
  const dayEndMs = dayStartMs + slotCount * slotDurationMs;
  const baseStartParts = getZonedWallParts(dayStartMs, baseZone);

  const baseConstOffset = getConstantOffsetInRange(dayStartMs, dayEndMs, baseZone);
  const participantConstOffsets = participants.map((p) =>
    getConstantOffsetInRange(dayStartMs, dayEndMs, p.zoneId)
  );

  const slots: PlannerTimelineSlot[] = [];
  let maxPartialCount = 0;

  for (let i = 0; i < slotCount; i++) {
    const startMs = dayStartMs + i * slotDurationMs;
    const endMs = startMs + slotDurationMs;
    // Sample midpoint (+15m) so boundary checks handle 30-min offsets cleanly
    const sampleMs = startMs + 15 * 60_000;
    const baseHm = getHourMinuteFast(startMs, baseZone, baseConstOffset);

    const participantStates = participants.map((p, idx) => {
      const pConst = participantConstOffsets[idx];
      const pSampleHm = getHourMinuteFast(sampleMs, p.zoneId, pConst);
      const pStartHm = getHourMinuteFast(startMs, p.zoneId, pConst);
      const available = isWorkingMinute(pSampleHm.hour, pSampleHm.minute, p.startHour, p.endHour);
      return {
        zoneId: p.zoneId,
        available,
        localTimeLabel: formatHourMinuteLabel(pStartHm.hour, pStartHm.minute, format),
        localHour: pSampleHm.hour,
        localMinute: pSampleHm.minute,
      };
    });

    const availableCount = participantStates.filter((s) => s.available).length;
    if (availableCount > maxPartialCount) {
      maxPartialCount = availableCount;
    }

    const isFullOverlap = participants.length >= 2 && availableCount === participants.length;

    slots.push({
      index: i,
      startMs,
      endMs,
      baseTimeLabel: formatHourMinuteLabel(baseHm.hour, baseHm.minute, format),
      baseHourLabel: format === '24h'
        ? String(baseHm.hour).padStart(2, '0')
        : (baseHm.hour === 0 ? '12a' : baseHm.hour === 12 ? '12p' : baseHm.hour < 12 ? `${baseHm.hour}a` : `${baseHm.hour - 12}p`),
      isHourStart: i % 2 === 0,
      availableCount,
      isFullOverlap,
      isBestWindow: false,
      participantStates,
    });
  }

  // Group consecutive full-overlap slots into windows
  const rawRuns: Array<{ startIdx: number; endIdx: number }> = [];
  let runStart: number | null = null;
  for (let i = 0; i < slots.length; i++) {
    if (slots[i].isFullOverlap) {
      if (runStart === null) runStart = i;
    } else if (runStart !== null) {
      rawRuns.push({ startIdx: runStart, endIdx: i - 1 });
      runStart = null;
    }
  }
  if (runStart !== null) {
    rawRuns.push({ startIdx: runStart, endIdx: slots.length - 1 });
  }

  const windows: OverlapWindow[] = rawRuns.map((run, idx) => {
    const startMs = slots[run.startIdx].startMs;
    const endMs = slots[run.endIdx].endMs;
    const durationMinutes = (run.endIdx - run.startIdx + 1) * 30;
    const midMs = (startMs + endMs) / 2;

    // Score prefers longer continuous overlap + midpoint near 13:00 local time across participants
    let middayPenalty = 0;
    for (const p of participants) {
      const midParts = getZonedWallParts(midMs, p.zoneId);
      const localDecHour = midParts.hour + midParts.minute / 60;
      middayPenalty += Math.abs(localDecHour - 13);
    }
    const avgPenalty = participants.length > 0 ? middayPenalty / participants.length : 0;
    const score = durationMinutes * 10 - avgPenalty * 15;

    const zoneDetails = participants.map((p) => {
      const startParts = getZonedWallParts(startMs, p.zoneId);
      const dayDelta = computeCalendarDayDelta(startParts, baseStartParts);
      const offsetLabel = formatOffsetLabel(getZoneOffsetMinutes(startMs, p.zoneId));
      const abbreviation = getZoneAbbreviation(startMs, p.zoneId);
      const startStr = formatTimeDisplay(startMs, p.zoneId, format, locale);
      const endStr = formatTimeDisplay(endMs, p.zoneId, format, locale);
      return {
        zoneId: p.zoneId,
        city: formatZoneCity(p.zoneId),
        timeRange: `${startStr} – ${endStr}`,
        dayDelta,
        dayDeltaLabel: formatDayDeltaLabel(dayDelta),
        offsetLabel,
        abbreviation,
      };
    });

    const baseStartStr = formatTimeDisplay(startMs, baseZone, format, locale);
    const baseEndStr = formatTimeDisplay(endMs, baseZone, format, locale);

    return {
      id: `window-${idx}`,
      startMs,
      endMs,
      durationMinutes,
      durationLabel: formatDurationMinutes(durationMinutes),
      baseTimeRange: `${baseStartStr} – ${baseEndStr}`,
      isBest: false,
      score,
      zoneDetails,
    };
  });

  let bestWindow: OverlapWindow | null = null;
  if (windows.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < windows.length; i++) {
      if (windows[i].score > windows[bestIdx].score) {
        bestIdx = i;
      }
    }
    windows[bestIdx].isBest = true;
    bestWindow = windows[bestIdx];

    const bestRun = rawRuns[bestIdx];
    for (let s = bestRun.startIdx; s <= bestRun.endIdx; s++) {
      slots[s].isBestWindow = true;
    }
  }

  let bestPartialWindow: MeetingPlanResult['bestPartialWindow'] = null;
  if (windows.length === 0 && participants.length >= 2 && maxPartialCount > 0) {
    let bestStart = -1;
    let bestEnd = -1;
    let curStart = -1;
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].availableCount === maxPartialCount) {
        if (curStart === -1) curStart = i;
      } else if (curStart !== -1) {
        if (bestStart === -1 || i - 1 - curStart > bestEnd - bestStart) {
          bestStart = curStart;
          bestEnd = i - 1;
        }
        curStart = -1;
      }
    }
    if (curStart !== -1 && (bestStart === -1 || slots.length - 1 - curStart > bestEnd - bestStart)) {
      bestStart = curStart;
      bestEnd = slots.length - 1;
    }
    if (bestStart !== -1) {
      const pStart = formatTimeDisplay(slots[bestStart].startMs, baseZone, format, locale);
      const pEnd = formatTimeDisplay(slots[bestEnd].endMs, baseZone, format, locale);
      bestPartialWindow = {
        baseTimeRange: `${pStart} – ${pEnd}`,
        availableCount: maxPartialCount,
        totalCount: participants.length,
      };
    }
  }

  return {
    valid: true,
    baseZone,
    dateStr,
    slots,
    windows,
    bestWindow,
    maxPartialCount,
    bestPartialWindow,
  };
}

const POPULAR_ZONE_ORDER = [
  'America/New_York',
  'Europe/London',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'America/Los_Angeles',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Singapore',
  'Australia/Sydney',
  'Asia/Dubai',
  'UTC',
  'America/Chicago',
  'Asia/Kathmandu',
  'Pacific/Auckland',
];

const POPULAR_RANK = new Map(POPULAR_ZONE_ORDER.map((id, idx) => [id, idx]));

/**
 * Searches the IANA catalog by city, zone ID, region, or common abbreviation.
 * Ranks exact abbreviation/city prefix matches above substring matches.
 */
export function searchZones(query: string, limit = 40): ZoneCatalogEntry[] {
  const catalog = getZoneCatalog();
  const q = query.trim().toLowerCase();
  if (!q) {
    const byId = new Map(catalog.map((c) => [c.id, c]));
    const picked: ZoneCatalogEntry[] = [];
    const seen = new Set<string>();
    for (const id of POPULAR_ZONE_ORDER) {
      const entry = byId.get(id);
      if (entry) {
        picked.push(entry);
        seen.add(id);
      }
    }
    for (const entry of catalog) {
      if (picked.length >= limit) break;
      if (!seen.has(entry.id)) {
        picked.push(entry);
      }
    }
    return picked;
  }

  const scored: Array<{ entry: ZoneCatalogEntry; score: number }> = [];
  for (const entry of catalog) {
    const cityLower = entry.city.toLowerCase();
    const idLower = entry.id.toLowerCase();
    const aliasMatchExact = entry.aliases.some((a) => a.toLowerCase() === q);
    const aliasMatchPrefix = entry.aliases.some((a) => a.toLowerCase().startsWith(q));

    let score = 0;
    if (idLower === q || cityLower === q) {
      score = 100;
    } else if (aliasMatchExact) {
      score = 95;
    } else if (cityLower.startsWith(q)) {
      score = 80;
    } else if (aliasMatchPrefix) {
      score = 70;
    } else if (idLower.includes(q)) {
      score = 50;
    } else if (entry.searchTokens.includes(q)) {
      score = 30;
    }

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const rankA = POPULAR_RANK.get(a.entry.id) ?? 999;
    const rankB = POPULAR_RANK.get(b.entry.id) ?? 999;
    if (rankA !== rankB) return rankA - rankB;
    return a.entry.city.localeCompare(b.entry.city);
  });
  return scored.slice(0, limit).map((s) => s.entry);
}

export function getTodayInputsInZone(zoneId: string, nowMs = Date.now()): { date: string; time24: string } {
  const parts = getZonedWallParts(nowMs, isValidIanaZone(zoneId) ? zoneId : 'UTC');
  return {
    date: formatDateYmd(parts),
    time24: formatTime24Hm(parts),
  };
}
