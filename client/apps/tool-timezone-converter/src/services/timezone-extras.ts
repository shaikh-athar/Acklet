// apps/tool-timezone-converter/src/services/timezone-extras.ts
import {
  MeetingParticipantConfig,
  NaturalTimeParseResult,
  OverlapWindow,
  TimeFormatMode,
} from '../models/timezone.models';
import {
  formatZoneCity,
  getZonedWallParts,
  getZoneOffsetMinutes,
  isValidIanaZone,
  searchZones,
} from './timezone-engine';

/**
 * Representative coordinates [lat, lon] for major IANA cities to render solar sunrise/sunset bars.
 * Unmapped zones fall back to solar-meridian approximation.
 */
const ZONE_COORDS: Record<string, [number, number]> = {
  'UTC': [51.48, 0.0],
  'Etc/UTC': [51.48, 0.0],
  'America/New_York': [40.71, -74.01],
  'America/Chicago': [41.88, -87.63],
  'America/Denver': [39.74, -104.99],
  'America/Phoenix': [33.45, -112.07],
  'America/Los_Angeles': [34.05, -118.24],
  'America/Anchorage': [61.22, -149.9],
  'Pacific/Honolulu': [21.31, -157.86],
  'America/Toronto': [43.65, -79.38],
  'America/Vancouver': [49.28, -123.12],
  'America/Mexico_City': [19.43, -99.13],
  'America/Sao_Paulo': [-23.55, -46.63],
  'America/Argentina/Buenos_Aires': [-34.6, -58.38],
  'America/St_Johns': [47.56, -52.71],
  'Europe/London': [51.51, -0.13],
  'Europe/Dublin': [53.35, -6.26],
  'Europe/Paris': [48.86, 2.35],
  'Europe/Berlin': [52.52, 13.41],
  'Europe/Madrid': [40.42, -3.7],
  'Europe/Rome': [41.9, 12.5],
  'Europe/Amsterdam': [52.37, 4.9],
  'Europe/Zurich': [47.37, 8.54],
  'Europe/Athens': [37.98, 23.73],
  'Europe/Istanbul': [41.01, 28.98],
  'Europe/Moscow': [55.76, 37.62],
  'Europe/Kyiv': [50.45, 30.52],
  'Africa/Cairo': [30.04, 31.24],
  'Africa/Johannesburg': [-26.2, 28.05],
  'Africa/Lagos': [6.52, 3.38],
  'Asia/Dubai': [25.2, 55.27],
  'Asia/Karachi': [24.86, 67.01],
  'Asia/Kolkata': [22.57, 88.36],
  'Asia/Kathmandu': [27.72, 85.32],
  'Asia/Dhaka': [23.81, 90.41],
  'Asia/Colombo': [6.93, 79.86],
  'Asia/Bangkok': [13.76, 100.5],
  'Asia/Jakarta': [-6.21, 106.85],
  'Asia/Singapore': [1.35, 103.82],
  'Asia/Hong_Kong': [22.32, 114.17],
  'Asia/Shanghai': [31.23, 121.47],
  'Asia/Taipei': [25.03, 121.57],
  'Asia/Seoul': [37.57, 126.98],
  'Asia/Tokyo': [35.68, 139.69],
  'Australia/Perth': [-31.95, 115.86],
  'Australia/Adelaide': [-34.93, 138.6],
  'Australia/Sydney': [-33.87, 151.21],
  'Pacific/Auckland': [-36.85, 174.76],
  'Pacific/Kiritimati': [1.87, -157.43],
  'Pacific/Apia': [-13.83, -171.76],
};

export interface SunBarMetrics {
  sunriseLabel: string;
  sunsetLabel: string;
  sunriseMinutes: number;
  sunsetMinutes: number;
  currentMinutes: number;
  sunrisePct: number;
  sunsetPct: number;
  nowPct: number;
  isPolarDay: boolean;
  isPolarNight: boolean;
  isApproximate: boolean;
}

function formatMinuteOfDay(totalMinutes: number, format: TimeFormatMode, locale = 'en-US'): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  if (locale && locale !== 'en-US') {
    try {
      const sample = new Date(Date.UTC(2026, 0, 1, h, m, 0));
      return new Intl.DateTimeFormat(locale, {
        timeZone: 'UTC',
        hour: format === '12h' ? 'numeric' : '2-digit',
        minute: '2-digit',
        hour12: format === '12h',
        hourCycle: format === '24h' ? 'h23' : undefined,
      }).format(sample);
    } catch {
      // fall back to default formatting
    }
  }
  if (format === '24h') {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function computeSunTimesForZone(
  epochMs: number,
  zoneId: string,
  format: TimeFormatMode,
  locale = 'en-US'
): SunBarMetrics {
  const parts = getZonedWallParts(epochMs, zoneId);
  const currentMinutes = parts.hour * 60 + parts.minute;
  const nowPct = (currentMinutes / 1440) * 100;

  const offsetMin = getZoneOffsetMinutes(epochMs, zoneId);
  const coords = ZONE_COORDS[zoneId];
  const isApproximate = !coords;
  const lat = coords ? coords[0] : 0;
  const lon = coords ? coords[1] : (offsetMin / 60) * 15;

  const startOfYear = Date.UTC(parts.year, 0, 0);
  const currentDay = Date.UTC(parts.year, parts.month - 1, parts.day);
  const dayOfYear = Math.round((currentDay - startOfYear) / 86_400_000);

  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));

  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  const latRad = (lat * Math.PI) / 180;
  const zenithRad = (90.833 * Math.PI) / 180;
  const cosHA =
    Math.cos(zenithRad) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);

  if (cosHA > 1) {
    return {
      sunriseLabel: 'Polar night',
      sunsetLabel: 'No sunset',
      sunriseMinutes: 0,
      sunsetMinutes: 0,
      currentMinutes,
      sunrisePct: 50,
      sunsetPct: 50,
      nowPct,
      isPolarDay: false,
      isPolarNight: true,
      isApproximate,
    };
  }

  if (cosHA < -1) {
    return {
      sunriseLabel: 'Midnight sun',
      sunsetLabel: '24h daylight',
      sunriseMinutes: 0,
      sunsetMinutes: 1440,
      currentMinutes,
      sunrisePct: 0,
      sunsetPct: 100,
      nowPct,
      isPolarDay: true,
      isPolarNight: false,
      isApproximate,
    };
  }

  const haDeg = (Math.acos(cosHA) * 180) / Math.PI;
  const sunriseUtcMin = 720 - 4 * (lon + haDeg) - eqTime;
  const sunsetUtcMin = 720 - 4 * (lon - haDeg) - eqTime;

  const sunriseMinutes = ((Math.round(sunriseUtcMin + offsetMin) % 1440) + 1440) % 1440;
  const sunsetMinutes = ((Math.round(sunsetUtcMin + offsetMin) % 1440) + 1440) % 1440;

    return {
      sunriseLabel: (isApproximate ? '~' : '') + formatMinuteOfDay(sunriseMinutes, format, locale),
      sunsetLabel: (isApproximate ? '~' : '') + formatMinuteOfDay(sunsetMinutes, format, locale),
    sunriseMinutes,
    sunsetMinutes,
    currentMinutes,
    sunrisePct: (sunriseMinutes / 1440) * 100,
    sunsetPct: (sunsetMinutes / 1440) * 100,
    nowPct,
    isPolarDay: false,
    isPolarNight: false,
    isApproximate,
  };
}

// ── Natural Language Time Query Parser ───────────────────────────────────────

const WEEKDAYS: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

function addDaysYmd(year: number, month: number, day: number, deltaDays: number): string {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function resolveZonePhrase(phrase: string): string | undefined {
  const cleaned = phrase.trim().replace(/^the\s+/i, '');
  if (!cleaned) return undefined;
  if (cleaned.toUpperCase() === 'UTC' || cleaned.toUpperCase() === 'GMT') {
    return 'UTC';
  }
  if (cleaned.includes('/') && isValidIanaZone(cleaned)) {
    return cleaned;
  }
  const matches = searchZones(cleaned, 3);
  return matches[0]?.id;
}

/**
 * Parses natural-language time expressions such as:
 * - "3pm tomorrow in Tokyo"
 * - "10:30 am next monday in IST"
 * - "14:00 London to New York"
 * - "noon Dec 25 in UTC"
 */
export function parseNaturalTimeQuery(
  rawQuery: string,
  referenceZone: string,
  nowMs = Date.now()
): NaturalTimeParseResult {
  const trimmed = (rawQuery ?? '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Type a phrase like "3pm tomorrow in Tokyo".',
      errorKey: 'timezone.errors.nlEmpty',
    };
  }

  let working = trimmed;
  let sourceZone: string | undefined;
  let targetZone: string | undefined;

  // Extract optional "to <targetZone>" at the end
  const toMatch = /\s+to\s+([a-zA-Z0-9_/\s-]+)$/i.exec(working);
  if (toMatch) {
    const candidateTarget = resolveZonePhrase(toMatch[1]);
    if (candidateTarget) {
      targetZone = candidateTarget;
      working = working.slice(0, toMatch.index).trim();
    }
  }

  // Extract optional "in/at/from <sourceZone>"
  const inMatch = /\s+(?:in|at|from)\s+([a-zA-Z0-9_/\s-]+)$/i.exec(working);
  if (inMatch) {
    const candidateSrc = resolveZonePhrase(inMatch[1]);
    if (!candidateSrc) {
      const zoneQuery = inMatch[1].trim();
      return {
        ok: false,
        error: `Could not find time zone "${zoneQuery}".`,
        errorKey: 'timezone.errors.nlZoneNotFound',
        errorParams: { zone: zoneQuery },
      };
    }
    sourceZone = candidateSrc;
    working = working.slice(0, inMatch.index).trim();
  }

  // Extract time component
  let hour: number | null = null;
  let minute = 0;

  if (/\bnoon\b/i.test(working)) {
    hour = 12;
    minute = 0;
    working = working.replace(/\bnoon\b/i, '').trim();
  } else if (/\bmidnight\b/i.test(working)) {
    hour = 0;
    minute = 0;
    working = working.replace(/\bmidnight\b/i, '').trim();
  } else {
    const ampmMatch = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(working);
    if (ampmMatch) {
      const rawH = Number(ampmMatch[1]);
      const rawM = ampmMatch[2] ? Number(ampmMatch[2]) : 0;
      const meridiem = ampmMatch[3].toLowerCase();
      if (rawH < 1 || rawH > 12 || rawM > 59) {
        return { ok: false, error: 'Time out of valid 12-hour range.', errorKey: 'timezone.errors.nlRange12h' };
      }
      hour = meridiem === 'pm' ? (rawH === 12 ? 12 : rawH + 12) : (rawH === 12 ? 0 : rawH);
      minute = rawM;
      working = (working.slice(0, ampmMatch.index) + ' ' + working.slice(ampmMatch.index + ampmMatch[0].length)).trim();
    } else {
      const h24Match = /\b(\d{1,2}):(\d{2})\b/.exec(working);
      if (h24Match) {
        const rawH = Number(h24Match[1]);
        const rawM = Number(h24Match[2]);
        if (rawH > 23 || rawM > 59) {
          return { ok: false, error: 'Time out of valid 24-hour range.', errorKey: 'timezone.errors.nlRange24h' };
        }
        hour = rawH;
        minute = rawM;
        working = (working.slice(0, h24Match.index) + ' ' + working.slice(h24Match.index + h24Match[0].length)).trim();
      }
    }
  }

  if (hour === null) {
    return {
      ok: false,
      error: 'Include a time like "3pm", "10:30 am", "15:00", or "noon".',
      errorKey: 'timezone.errors.nlIncludeTime',
    };
  }

  const effectiveSource = sourceZone ?? referenceZone;
  const refParts = getZonedWallParts(nowMs, effectiveSource);
  let resolvedDate: string | undefined;

  // Extract date component
  if (/\btoday\b/i.test(working)) {
    resolvedDate = addDaysYmd(refParts.year, refParts.month, refParts.day, 0);
    working = working.replace(/\btoday\b/i, '').trim();
  } else if (/\btomorrow\b/i.test(working)) {
    resolvedDate = addDaysYmd(refParts.year, refParts.month, refParts.day, 1);
    working = working.replace(/\btomorrow\b/i, '').trim();
  } else if (/\byesterday\b/i.test(working)) {
    resolvedDate = addDaysYmd(refParts.year, refParts.month, refParts.day, -1);
    working = working.replace(/\byesterday\b/i, '').trim();
  } else {
    const isoMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(working);
    if (isoMatch) {
      resolvedDate = isoMatch[1];
      working = working.replace(isoMatch[0], '').trim();
    } else {
      const weekdayMatch = /\b(?:(next)\s+)?(sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat)\b/i.exec(working);
      if (weekdayMatch) {
        const forceNextWeek = Boolean(weekdayMatch[1]);
        const targetDow = WEEKDAYS[weekdayMatch[2].toLowerCase()];
        const currentDow = new Date(Date.UTC(refParts.year, refParts.month - 1, refParts.day)).getUTCDay();
        let delta = (targetDow - currentDow + 7) % 7;
        if (delta === 0 || (forceNextWeek && delta < 7)) {
          if (delta === 0) delta = 7;
        }
        resolvedDate = addDaysYmd(refParts.year, refParts.month, refParts.day, delta);
        working = working.replace(weekdayMatch[0], '').trim();
      } else {
        const monthDayMatch = /\b([a-zA-Z]+)\s+(\d{1,2})(?:,?\s*(\d{4}))?\b/.exec(working);
        const dayMonthMatch = /\b(\d{1,2})\s+([a-zA-Z]+)(?:,?\s*(\d{4}))?\b/.exec(working);
        if (monthDayMatch && MONTHS[monthDayMatch[1].toLowerCase()]) {
          const m = MONTHS[monthDayMatch[1].toLowerCase()];
          const d = Number(monthDayMatch[2]);
          const y = monthDayMatch[3] ? Number(monthDayMatch[3]) : refParts.year;
          resolvedDate = addDaysYmd(y, m, d, 0);
          working = working.replace(monthDayMatch[0], '').trim();
        } else if (dayMonthMatch && MONTHS[dayMonthMatch[2].toLowerCase()]) {
          const d = Number(dayMonthMatch[1]);
          const m = MONTHS[dayMonthMatch[2].toLowerCase()];
          const y = dayMonthMatch[3] ? Number(dayMonthMatch[3]) : refParts.year;
          resolvedDate = addDaysYmd(y, m, d, 0);
          working = working.replace(dayMonthMatch[0], '').trim();
        }
      }
    }
  }

  // If leftover words exist and no sourceZone was matched with "in", try resolving leftover as zone
  const leftover = working.replace(/\b(?:on|for)\b/gi, '').trim();
  if (!sourceZone && leftover) {
    const inferredZone = resolveZonePhrase(leftover);
    if (inferredZone) {
      sourceZone = inferredZone;
    } else {
      return {
        ok: false,
        error: `Could not understand "${leftover}". Try "3pm tomorrow in Tokyo".`,
        errorKey: 'timezone.errors.nlUnknownPhrase',
        errorParams: { phrase: leftover },
      };
    }
  }

  const finalZone = sourceZone ?? referenceZone;
  if (!resolvedDate) {
    const p = getZonedWallParts(nowMs, finalZone);
    resolvedDate = addDaysYmd(p.year, p.month, p.day, 0);
  }

  const time24 = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const summary = `${time24} on ${resolvedDate} in ${formatZoneCity(finalZone)}${targetZone ? ` → ${formatZoneCity(targetZone)}` : ''}`;

  return {
    ok: true,
    date: resolvedDate,
    time24,
    sourceZone: finalZone,
    targetZone,
    summary,
  };
}

// ── ICS Calendar Export ──────────────────────────────────────────────────────

function formatIcsUtcStamp(epochMs: number): string {
  const d = new Date(epochMs);
  return (
    String(d.getUTCFullYear()).padStart(4, '0') +
    String(d.getUTCMonth() + 1).padStart(2, '0') +
    String(d.getUTCDate()).padStart(2, '0') +
    'T' +
    String(d.getUTCHours()).padStart(2, '0') +
    String(d.getUTCMinutes()).padStart(2, '0') +
    String(d.getUTCSeconds()).padStart(2, '0') +
    'Z'
  );
}

function escapeIcsText(val: string): string {
  return val
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildIcsCalendarEvent(
  win: OverlapWindow,
  title = 'Team Meeting (Acklet Time Zone Planner)',
  nowMs = Date.now()
): string {
  const uid = `acklet-${win.startMs}-${win.endMs}@acklet.com`;
  const descriptionLines = [
    `Scheduled via Acklet Time Zone Converter (${win.durationLabel})`,
    ...win.zoneDetails.map((d) => `${d.city} (${d.zoneId}): ${d.timeRange} (${d.offsetLabel})`),
  ];

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Acklet//Time Zone Converter//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${formatIcsUtcStamp(nowMs)}`,
    `DTSTART:${formatIcsUtcStamp(win.startMs)}`,
    `DTEND:${formatIcsUtcStamp(win.endMs)}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(descriptionLines.join('\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

// ── Shareable URL State Codec ────────────────────────────────────────────────

export interface ShareableConverterState {
  tab: 'convert' | 'clock' | 'planner';
  sourceZone: string;
  targetZones: string[];
  date: string;
  time: string;
  format: TimeFormatMode;
  worldClockZones: string[];
  plannerParticipants: MeetingParticipantConfig[];
  plannerDate: string;
  plannerBaseZone: string;
}

export function encodeShareQueryString(
  state: ShareableConverterState,
  preserveToolParam = false
): string {
  const params = new URLSearchParams();
  if (preserveToolParam) {
    params.set('tool', 'timezone-converter');
  }
  params.set('tab', state.tab);
  params.set('src', state.sourceZone);
  if (state.targetZones.length > 0) {
    params.set('to', state.targetZones.join(','));
  }
  if (state.date) params.set('d', state.date);
  if (state.time) params.set('t', state.time);
  params.set('fmt', state.format);
  if (state.worldClockZones.length > 0) {
    params.set('wc', state.worldClockZones.join(','));
  }
  if (state.plannerParticipants.length > 0) {
    params.set(
      'mp',
      state.plannerParticipants
        .map((p) => `${p.zoneId}@${p.startHour}-${p.endHour}`)
        .join(',')
    );
  }
  if (state.plannerDate) params.set('md', state.plannerDate);
  if (state.plannerBaseZone) params.set('mb', state.plannerBaseZone);
  return params.toString();
}

export function decodeShareQueryString(search: string): Partial<ShareableConverterState> | null {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const hasState =
    params.has('src') ||
    params.has('to') ||
    params.has('wc') ||
    params.has('mp') ||
    params.has('tab');
  if (!hasState) return null;

  const result: Partial<ShareableConverterState> = {};

  const tab = params.get('tab');
  if (tab === 'convert' || tab === 'clock' || tab === 'planner') {
    result.tab = tab;
  }

  const src = params.get('src');
  if (src && isValidIanaZone(src)) {
    result.sourceZone = src;
  }

  const toRaw = params.get('to');
  if (toRaw !== null) {
    result.targetZones = toRaw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => isValidIanaZone(s));
  }

  const d = params.get('d');
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
    result.date = d;
  }

  const t = params.get('t');
  if (t && /^\d{2}:\d{2}$/.test(t)) {
    result.time = t;
  }

  const fmt = params.get('fmt');
  if (fmt === '12h' || fmt === '24h') {
    result.format = fmt;
  }

  const wcRaw = params.get('wc');
  if (wcRaw) {
    const wc = wcRaw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => isValidIanaZone(s));
    if (wc.length > 0) result.worldClockZones = wc;
  }

  const mpRaw = params.get('mp');
  if (mpRaw) {
    const parsed: MeetingParticipantConfig[] = [];
    for (const token of mpRaw.split(',')) {
      const m = /^([^@]+)@(\d{1,2})-(\d{1,2})$/.exec(token.trim());
      if (m && isValidIanaZone(m[1])) {
        const startHour = Math.min(23, Math.max(0, Number(m[2])));
        const endHour = Math.min(24, Math.max(1, Number(m[3])));
        parsed.push({ zoneId: m[1], startHour, endHour });
      }
    }
    if (parsed.length > 0) result.plannerParticipants = parsed;
  }

  const md = params.get('md');
  if (md && /^\d{4}-\d{2}-\d{2}$/.test(md)) {
    result.plannerDate = md;
  }

  const mb = params.get('mb');
  if (mb && isValidIanaZone(mb)) {
    result.plannerBaseZone = mb;
  }

  return result;
}
