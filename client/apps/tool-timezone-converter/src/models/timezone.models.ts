// apps/tool-timezone-converter/src/models/timezone.models.ts

export type TimeFormatMode = '12h' | '24h';

export type DstTransitionStatus = 'normal' | 'skipped' | 'repeated';

export interface ZoneCatalogEntry {
  /** Canonical IANA zone identifier, e.g. "America/New_York" */
  id: string;
  /** Friendly city/place display name, e.g. "New York" */
  city: string;
  /** Region prefix, e.g. "America" */
  region: string;
  /** Lowercased search haystack including aliases, city, region, and abbreviations */
  searchTokens: string;
  /** Common abbreviation aliases associated with this zone */
  aliases: string[];
}

export interface ZoneRuntimeInfo {
  id: string;
  city: string;
  region: string;
  abbreviation: string;
  offsetMinutes: number;
  offsetLabel: string;
  isDst: boolean;
  isDaytime: boolean;
  localHour: number;
  liveTime12: string;
  liveTime24: string;
  liveDate: string;
}

export interface WorldClockCardData {
  zoneId: string;
  city: string;
  region: string;
  liveTime: string;
  liveDate: string;
  abbreviation: string;
  offsetLabel: string;
  isDst: boolean;
  isDaytime: boolean;
  diffFromUserLabel: string;
  diffFromUserMinutes?: number;
  sunriseLabel?: string;
  sunsetLabel?: string;
  polarStatus?: 'day' | 'night' | null;
  sunrisePct?: number;
  sunsetPct?: number;
  nowPct?: number;
  isPolarDay?: boolean;
  isPolarNight?: boolean;
}

export interface NaturalTimeParseResult {
  ok: boolean;
  date?: string;
  time24?: string;
  sourceZone?: string;
  targetZone?: string;
  summary?: string;
  error?: string;
  errorKey?: string;
  errorParams?: Record<string, string | number>;
}

export interface PersistedTimezoneState {
  sourceZone?: string;
  targetZones?: string[];
  worldClockZones?: string[];
  plannerParticipants?: MeetingParticipantConfig[];
  timeFormat?: TimeFormatMode;
}

export interface MeetingParticipantConfig {
  zoneId: string;
  startHour: number; // 0..23
  endHour: number;   // 1..24
}

export interface PlannerParticipantSlot {
  zoneId: string;
  available: boolean;
  localTimeLabel: string;
  localHour: number;
  localMinute: number;
}

export interface PlannerTimelineSlot {
  index: number;
  startMs: number;
  endMs: number;
  baseTimeLabel: string;
  baseHourLabel: string;
  isHourStart: boolean;
  availableCount: number;
  isFullOverlap: boolean;
  isBestWindow: boolean;
  participantStates: PlannerParticipantSlot[];
}

export interface OverlapWindowZoneDetail {
  zoneId: string;
  city: string;
  timeRange: string;
  dayDelta?: number;
  dayDeltaLabel: string;
  offsetLabel: string;
  abbreviation?: string;
}

export interface OverlapWindow {
  id: string;
  startMs: number;
  endMs: number;
  durationMinutes: number;
  durationLabel: string;
  baseTimeRange: string;
  isBest: boolean;
  score: number;
  zoneDetails: OverlapWindowZoneDetail[];
}

export interface MeetingPlanResult {
  valid: boolean;
  error?: string;
  errorKey?: string;
  errorParams?: Record<string, string | number>;
  baseZone: string;
  dateStr: string;
  slots: PlannerTimelineSlot[];
  windows: OverlapWindow[];
  bestWindow: OverlapWindow | null;
  maxPartialCount: number;
  bestPartialWindow: {
    baseTimeRange: string;
    availableCount: number;
    totalCount: number;
  } | null;
}

export interface ParsedDateTimeInput {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface SourceResolutionResult {
  valid: boolean;
  error?: string;
  errorKey?: string;
  errorParams?: Record<string, string | number>;
  epochMs?: number;
  dstStatus: DstTransitionStatus;
  dstNotice?: string;
  dstNoticeKey?: string;
  dstNoticeParams?: Record<string, string | number>;
  resolvedDate?: string;
  resolvedTime24?: string;
  sourceParts?: {
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
  };
}

export interface ConvertedZoneResult {
  zoneId: string;
  city: string;
  region: string;
  formattedTime: string;
  formattedDate: string;
  formattedWeekday: string;
  abbreviation: string;
  offsetMinutes: number;
  offsetLabel: string;
  isDst: boolean;
  diffFromSourceLabel: string;
  diffFromUserLabel: string;
  diffFromSourceMinutes?: number;
  diffFromUserMinutes?: number;
  dayDelta: number;
  dayDeltaLabel: string;
  liveTimeFormatted: string;
  liveDateFormatted: string;
  /** Exact text displayed and copied to clipboard */
  copyText: string;
}
