// apps/tool-file-converter/src/services/adapters/calendar-conversion.adapter.ts
import { Injectable } from '@angular/core';
import { IConversionAdapter } from '../adapter.interface';
import { ConversionOptions, ConversionResult, ExecutionMode, FileCategory, FormatDescriptor } from '../../models/converter.models';

const SUPPORTED_OUTPUTS_MAP: Record<string, FormatDescriptor[]> = {
  ics: [
    { format: 'csv', label: 'CSV Data (.csv)', extension: 'csv', mimeType: 'text/csv', category: 'calendar', executionMode: 'browser', description: 'Tabular spreadsheet view of events and tasks (RFC 5545)', lossless: false },
    { format: 'json', label: 'JSON (.json)', extension: 'json', mimeType: 'application/json', category: 'calendar', executionMode: 'browser', description: 'Structured JSON preserving metadata, timezones, attendees, alarms, and overrides', lossless: true }
  ]
};

export interface IcsPerson {
  email: string | null;
  cn: string | null;
  role?: string | null;
  partstat?: string | null;
}

export interface IcsAlarm {
  action: string | null;
  trigger: string | null;
  description: string | null;
  raw_properties: Record<string, string | null>;
}

export interface IcsTimezoneObservance {
  tzoffsetfrom: string | null;
  tzoffsetto: string | null;
  tzname: string | null;
  dtstart: string | null;
  rrule: string | null;
  raw_properties: Record<string, string | null>;
}

export interface IcsTimezone {
  tzid: string | null;
  standard: IcsTimezoneObservance[];
  daylight: IcsTimezoneObservance[];
  raw_properties: Record<string, string | null>;
}

export interface IcsEventRecord {
  type: 'VEVENT' | 'VTODO';
  uid: string | null;
  series_uid: string | null;
  recurrence_id: string | null;
  original_start: string | null;
  moved_start: string | null;
  summary: string | null;
  start: string | null;
  end: string | null;
  end_exclusive: boolean | null;
  end_inclusive: string | null;
  all_day: boolean;
  timezone: string | null;
  utc_offset: string | null;
  floating: boolean;
  due: string | null;
  priority: number | null;
  percent_complete: number | null;
  location: string | null;
  description: string | null;
  status: string | null;
  organizer: { email: string | null; cn: string | null } | null;
  attendees: Array<{ email: string | null; cn: string | null; role: string | null; partstat: string | null }>;
  rrule: string | null;
  exdates: string[];
  alarms: IcsAlarm[];
  categories: string[] | null;
  dtstamp: string | null;
  raw_properties: Record<string, unknown>;
}

export interface IcsCalendarJson {
  prodid: string | null;
  version: string | null;
  method: string | null;
  timezones: IcsTimezone[];
  raw_properties: Record<string, unknown>;
  events: IcsEventRecord[];
}

interface ParsedDateInfo {
  iso: string;
  allDay: boolean;
  timezone: string | null;
  floating: boolean;
  dateParts?: { y: number; m: number; d: number; h?: number; mi?: number; s?: number };
}

interface RawItemBuilder {
  type: 'VEVENT' | 'VTODO';
  uid: string | null;
  recurrenceId: string | null;
  summary: string | null;
  dtstart?: ParsedDateInfo;
  dtend?: ParsedDateInfo;
  due?: ParsedDateInfo;
  dtstamp: string | null;
  priority: number | null;
  percentComplete: number | null;
  location: string | null;
  description: string | null;
  status: string | null;
  organizer: { email: string | null; cn: string | null } | null;
  attendees: Array<{ email: string | null; cn: string | null; role: string | null; partstat: string | null }>;
  rrule: string | null;
  exdates: string[];
  alarms: IcsAlarm[];
  categories: string[] | null;
  rawProperties: Record<string, unknown>;
}

const CSV_HEADERS = [
  'UID', 'Summary', 'Start', 'End', 'All-Day', 'Timezone',
  'Location', 'Description', 'Status', 'Organizer',
  'Attendees', 'Attendees Role', 'Attendees Status',
  'Recurrence Rule', 'Recurrence ID', 'Exceptions',
  'Alarm Trigger', 'Due', 'Priority', 'Percent Complete', 'DTSTAMP'
];

@Injectable({
  providedIn: 'root'
})
export class CalendarConversionAdapter implements IConversionAdapter {
  readonly id = 'calendar-adapter';
  readonly name = 'Calendar Conversion Adapter';
  readonly category: FileCategory = 'calendar';
  readonly executionMode: ExecutionMode = 'browser';

  canConvert(sourceFormat: string, targetFormat: string): boolean {
    const src = sourceFormat.toLowerCase();
    const tgt = targetFormat.toLowerCase();
    const available = SUPPORTED_OUTPUTS_MAP[src];
    return Boolean(available?.some(o => o.format === tgt));
  }

  getSupportedOutputs(sourceFormat: string): FormatDescriptor[] {
    return SUPPORTED_OUTPUTS_MAP[sourceFormat.toLowerCase()] || [];
  }

  async convert(
    file: File,
    sourceFormat: string,
    targetFormat: string,
    options?: ConversionOptions,
    onProgress?: (progress: number, stage?: string) => void,
    abortSignal?: AbortSignal
  ): Promise<ConversionResult> {
    const startTime = performance.now();
    const src = sourceFormat.toLowerCase();
    const tgt = targetFormat.toLowerCase();
    if (abortSignal?.aborted) throw new Error('Conversion cancelled by user.');

    onProgress?.(20, 'Reading iCalendar stream...');
    const rawText = await file.text();
    if (abortSignal?.aborted) throw new Error('Conversion cancelled by user.');

    onProgress?.(50, 'Parsing calendar events...');
    let converted = '';
    if (src === 'ics' && tgt === 'csv') {
      converted = this.convertIcsToCsv(rawText, file.name, options?.csvDelimiter || ',');
    } else if (src === 'ics' && tgt === 'json') {
      converted = this.convertIcsToJson(rawText, file.name);
    } else {
      throw new Error(`Calendar adapter does not support ${src} -> ${tgt}`);
    }

    onProgress?.(90, 'Finalizing output...');
    const mime = tgt === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8';
    const blob = new Blob([converted], { type: mime });
    onProgress?.(100, 'Calendar conversion complete!');

    const dot = file.name.lastIndexOf('.');
    const baseName = dot > 0 ? file.name.slice(0, dot) : file.name;
    return {
      success: true,
      blob,
      outputFormat: tgt,
      outputExtension: tgt,
      outputFileName: `${baseName}.${tgt}`,
      outputSize: blob.size,
      durationMs: Math.round(performance.now() - startTime)
    };
  }

  convertIcsToCsv(rawText: string, fileName = 'input.ics', delimiter = ','): string {
    const { calendar, warnings } = this.parseIcs(rawText, fileName);
    const calDropped: string[] = [];
    if (calendar.prodid !== null) calDropped.push('PRODID');
    if (calendar.version !== null) calDropped.push('VERSION');
    if (calendar.method !== null) calDropped.push('METHOD');
    if (calendar.timezones.length > 0) calDropped.push('VTIMEZONE');
    for (const k of Object.keys(calendar.raw_properties)) {
      calDropped.push(k.toUpperCase());
    }
    if (calDropped.length > 0) {
      console.warn(`ICS -> CSV omitted VCALENDAR metadata from ${fileName}: ${calDropped.join(', ')}`);
    }

    const rows: string[] = [CSV_HEADERS.join(delimiter)];

    for (const item of calendar.events) {
      const uidLabel = item.uid || '(no-uid)';
      const organizer = item.organizer
        ? (item.organizer.cn && item.organizer.email
          ? `${item.organizer.cn} <${item.organizer.email}>`
          : (item.organizer.email || item.organizer.cn || ''))
        : '';

      const attendees = item.attendees
        .map(a => a.cn && a.email ? `${a.cn} <${a.email}>` : (a.email || a.cn || ''))
        .filter(Boolean)
        .join('; ');

      const hasRoles = item.attendees.some(a => Boolean(a.role));
      const attendeesRole = hasRoles ? item.attendees.map(a => a.role || '').join('; ') : '';

      const hasStatuses = item.attendees.some(a => Boolean(a.partstat));
      const attendeesStatus = hasStatuses ? item.attendees.map(a => a.partstat || '').join('; ') : '';

      const alarmTrigger = item.alarms
        .map(a => a.trigger || '')
        .filter(Boolean)
        .join('; ');

      const row = [
        item.uid ?? '',
        item.summary ?? '',
        item.start ?? '',
        item.end ?? '',
        item.all_day ? 'TRUE' : 'FALSE',
        item.timezone ?? '',
        item.location ?? '',
        item.description ?? '',
        item.status ?? '',
        organizer,
        attendees,
        attendeesRole,
        attendeesStatus,
        item.rrule ?? '',
        item.recurrence_id ?? '',
        item.exdates.join('; '),
        alarmTrigger,
        item.due ?? '',
        item.priority !== null && item.priority !== undefined ? String(item.priority) : '',
        item.percent_complete !== null && item.percent_complete !== undefined ? String(item.percent_complete) : '',
        item.dtstamp ?? ''
      ].map(v => this.escapeCsvCell(v, delimiter));

      rows.push(row.join(delimiter));

      this.logItemCsvWarnings(uidLabel, item);
    }

    if (warnings.length > 0) {
      console.warn(`ICS -> CSV warnings for ${fileName}:`, warnings);
    }
    return rows.join('\n') + '\n';
  }

  convertIcsToJson(rawText: string, fileName = 'input.ics'): string {
    const { calendar, warnings } = this.parseIcs(rawText, fileName);
    if (warnings.length > 0) {
      console.warn(`ICS -> JSON warnings for ${fileName}:`, warnings);
    }
    return JSON.stringify(calendar, null, 2) + '\n';
  }

  private logItemCsvWarnings(uidLabel: string, item: IcsEventRecord): void {
    if (item.categories && item.categories.length > 0) {
      console.warn(`ICS -> CSV [UID=${uidLabel}] omitted property 'CATEGORIES' not supported in CSV.`);
    }
    if (item.alarms && item.alarms.length > 0) {
      const omitted = new Set<string>();
      for (const a of item.alarms) {
        if (a.action !== null) omitted.add('VALARM.ACTION');
        if (a.description !== null) omitted.add('VALARM.DESCRIPTION');
        if (a.raw_properties) {
          for (const k of Object.keys(a.raw_properties)) {
            omitted.add(`VALARM.${k.toUpperCase()}`);
          }
        }
      }
      for (const prop of omitted) {
        console.warn(`ICS -> CSV [UID=${uidLabel}] omitted property '${prop}' not supported in CSV.`);
      }
    }
    for (const k of Object.keys(item.raw_properties || {})) {
      if (k.toLowerCase() === 'dtstamp') continue;
      console.warn(`ICS -> CSV [UID=${uidLabel}] omitted property '${k.toUpperCase()}' not supported in CSV.`);
    }
  }

  private parseIcs(rawText: string, fileName: string): { calendar: IcsCalendarJson; warnings: string[] } {
    const cleaned = rawText.replace(/^\uFEFF/, '');
    if (!cleaned.trim()) {
      throw new Error(`INVALID_CALENDAR_EVENT: Empty iCalendar file '${fileName}': no calendar data found.`);
    }

    const rawLines = cleaned.split(/\r\n|\r|\n/);
    const unfolded: string[] = [];
    for (const line of rawLines) {
      if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
        unfolded[unfolded.length - 1] += line.slice(1);
      } else {
        unfolded.push(line);
      }
    }

    let sawVcalendar = false;
    let unknownDepth = 0;

    let prodid: string | null = null;
    let version: string | null = null;
    let method: string | null = null;
    const calRawProperties: Record<string, unknown> = {};
    const timezones: IcsTimezone[] = [];
    const vtzFallbackOffsets = new Map<string, string>();

    let currentTz: IcsTimezone | null = null;
    let currentTzObs: IcsTimezoneObservance | null = null;
    let currentTzObsType: 'STANDARD' | 'DAYLIGHT' | null = null;

    let currentItem: RawItemBuilder | null = null;
    let currentAlarm: IcsAlarm | null = null;
    const builders: RawItemBuilder[] = [];
    const warnings: string[] = [];

    for (const line of unfolded) {
      if (!line.trim()) continue;
      const cl = this.parseContentLine(line);
      if (!cl) {
        warnings.push(`Skipped malformed iCalendar line in ${fileName}: ${line}`);
        continue;
      }

      const prop = cl.name;
      const val = cl.value.trim();

      if (prop === 'BEGIN') {
        const comp = val.toUpperCase();
        if (comp === 'VCALENDAR') {
          sawVcalendar = true;
        } else if (comp === 'VTIMEZONE' && !currentItem && !currentTz) {
          currentTz = { tzid: null, standard: [], daylight: [], raw_properties: {} };
        } else if ((comp === 'STANDARD' || comp === 'DAYLIGHT') && currentTz) {
          currentTzObsType = comp;
          currentTzObs = { tzoffsetfrom: null, tzoffsetto: null, tzname: null, dtstart: null, rrule: null, raw_properties: {} };
        } else if ((comp === 'VEVENT' || comp === 'VTODO') && !currentItem) {
          currentItem = {
            type: comp,
            uid: null,
            recurrenceId: null,
            summary: null,
            dtstamp: null,
            priority: null,
            percentComplete: null,
            location: null,
            description: null,
            status: null,
            organizer: null,
            attendees: [],
            rrule: null,
            exdates: [],
            alarms: [],
            categories: null,
            rawProperties: {}
          };
        } else if (comp === 'VALARM' && currentItem && !currentAlarm) {
          currentAlarm = { action: null, trigger: null, description: null, raw_properties: {} };
        } else {
          unknownDepth++;
        }
        continue;
      }

      if (prop === 'END') {
        const comp = val.toUpperCase();
        if (comp === 'VALARM' && currentAlarm && currentItem) {
          currentItem.alarms.push(currentAlarm);
          currentAlarm = null;
        } else if (currentTzObsType && comp === currentTzObsType && currentTz && currentTzObs) {
          if (comp === 'STANDARD') {
            currentTz.standard.push(currentTzObs);
            if (currentTz.tzid && currentTzObs.tzoffsetto && !vtzFallbackOffsets.has(currentTz.tzid)) {
              vtzFallbackOffsets.set(currentTz.tzid, this.normalizeOffsetString(currentTzObs.tzoffsetto));
            }
          } else {
            currentTz.daylight.push(currentTzObs);
          }
          currentTzObs = null;
          currentTzObsType = null;
        } else if (comp === 'VTIMEZONE' && currentTz) {
          timezones.push(currentTz);
          currentTz = null;
        } else if (currentItem && comp === currentItem.type) {
          builders.push(currentItem);
          currentItem = null;
        } else if (unknownDepth > 0) {
          unknownDepth--;
        }
        continue;
      }

      if (!sawVcalendar) {
        throw new Error(`INVALID_CALENDAR_EVENT: Invalid iCalendar file '${fileName}': missing BEGIN:VCALENDAR header.`);
      }
      if (unknownDepth > 0) continue;

      if (currentAlarm) {
        if (prop === 'ACTION') currentAlarm.action = this.emptyToNull(this.unescapeText(val));
        else if (prop === 'TRIGGER') currentAlarm.trigger = this.emptyToNull(this.unescapeText(val));
        else if (prop === 'DESCRIPTION') currentAlarm.description = this.emptyToNull(this.unescapeText(cl.value));
        else currentAlarm.raw_properties[prop.toLowerCase()] = this.emptyToNull(this.unescapeText(cl.value));
        continue;
      }

      if (currentTzObs) {
        if (prop === 'TZOFFSETFROM') currentTzObs.tzoffsetfrom = this.emptyToNull(val);
        else if (prop === 'TZOFFSETTO') currentTzObs.tzoffsetto = this.emptyToNull(val);
        else if (prop === 'TZNAME') currentTzObs.tzname = this.emptyToNull(this.unescapeText(val));
        else if (prop === 'DTSTART') currentTzObs.dtstart = this.parseDate(val, cl.params).iso;
        else if (prop === 'RRULE') currentTzObs.rrule = this.emptyToNull(val);
        else currentTzObs.raw_properties[prop.toLowerCase()] = this.emptyToNull(this.unescapeText(val));
        continue;
      }

      if (currentTz) {
        if (prop === 'TZID') currentTz.tzid = this.emptyToNull(this.unescapeText(val));
        else currentTz.raw_properties[prop.toLowerCase()] = this.emptyToNull(this.unescapeText(val));
        continue;
      }

      if (!currentItem) {
        if (prop === 'PRODID') prodid = this.emptyToNull(this.unescapeText(val));
        else if (prop === 'VERSION') version = this.emptyToNull(this.unescapeText(val));
        else if (prop === 'METHOD') method = this.emptyToNull(this.unescapeText(val));
        else calRawProperties[prop.toLowerCase()] = this.emptyToNull(this.unescapeText(val));
        continue;
      }

      this.applyProperty(prop, cl.params, cl.value, currentItem);
    }

    if (!sawVcalendar) {
      throw new Error(`INVALID_CALENDAR_EVENT: Invalid iCalendar file '${fileName}': missing BEGIN:VCALENDAR header.`);
    }
    if (currentItem) {
      builders.push(currentItem);
      warnings.push(`Truncated component in ${fileName}: missing END:${currentItem.type}`);
    }
    if (builders.length === 0) {
      throw new Error(`NO_CALENDAR_EVENTS: No VEVENT or VTODO entries found in '${fileName}'.`);
    }

    const seriesUids = new Set<string>();
    for (const b of builders) {
      if (b.uid && (b.rrule || b.recurrenceId)) {
        seriesUids.add(b.uid);
      }
    }

    const events = builders.map(b => this.finalizeBuilder(b, seriesUids, vtzFallbackOffsets));
    return {
      calendar: {
        prodid,
        version,
        method,
        timezones,
        raw_properties: calRawProperties,
        events
      },
      warnings
    };
  }

  private applyProperty(prop: string, params: Record<string, string>, rawVal: string, item: RawItemBuilder): void {
    const trimmed = rawVal.trim();
    switch (prop) {
      case 'UID':
        item.uid = this.emptyToNull(this.unescapeText(trimmed));
        break;
      case 'SUMMARY':
        item.summary = this.emptyToNull(this.unescapeText(rawVal));
        break;
      case 'DTSTART':
        item.dtstart = this.parseDate(trimmed, params);
        break;
      case 'DTEND':
        item.dtend = this.parseDate(trimmed, params);
        break;
      case 'DUE':
        item.due = this.parseDate(trimmed, params);
        break;
      case 'DTSTAMP': {
        const iso = this.parseDate(trimmed, params).iso;
        item.dtstamp = iso;
        item.rawProperties['dtstamp'] = iso;
        break;
      }
      case 'PRIORITY': {
        const parsed = parseInt(trimmed, 10);
        item.priority = Number.isNaN(parsed) ? null : parsed;
        break;
      }
      case 'PERCENT-COMPLETE': {
        const parsed = parseInt(trimmed, 10);
        item.percentComplete = Number.isNaN(parsed) ? null : parsed;
        break;
      }
      case 'LOCATION':
        item.location = this.emptyToNull(this.unescapeText(rawVal));
        break;
      case 'DESCRIPTION':
        item.description = this.emptyToNull(this.unescapeText(rawVal));
        break;
      case 'STATUS':
        item.status = this.emptyToNull(this.unescapeText(trimmed));
        break;
      case 'ORGANIZER':
        item.organizer = {
          email: this.emptyToNull(this.stripMailto(trimmed)),
          cn: params['CN'] ? this.emptyToNull(this.unescapeText(params['CN'])) : null
        };
        break;
      case 'ATTENDEE':
        item.attendees.push({
          email: this.emptyToNull(this.stripMailto(trimmed)),
          cn: params['CN'] ? this.emptyToNull(this.unescapeText(params['CN'])) : null,
          role: params['ROLE'] ? this.emptyToNull(this.unescapeText(params['ROLE'])) : null,
          partstat: params['PARTSTAT'] ? this.emptyToNull(this.unescapeText(params['PARTSTAT'])) : null
        });
        break;
      case 'RRULE':
        item.rrule = this.emptyToNull(trimmed);
        break;
      case 'EXDATE':
        for (const tok of trimmed.split(',')) {
          if (tok.trim()) item.exdates.push(this.parseDate(tok.trim(), params).iso);
        }
        break;
      case 'RECURRENCE-ID':
        item.recurrenceId = this.parseDate(trimmed, params).iso;
        break;
      case 'CATEGORIES': {
        const cats = this.splitUnescapedCommas(trimmed).map(c => this.unescapeText(c.trim())).filter(Boolean);
        item.categories = cats.length > 0 ? cats : null;
        break;
      }
      default:
        item.rawProperties[prop.toLowerCase()] = this.emptyToNull(this.unescapeText(trimmed));
        break;
    }
  }

  private finalizeBuilder(
    b: RawItemBuilder,
    seriesUids: Set<string>,
    vtzFallbackOffsets: Map<string, string>
  ): IcsEventRecord {
    const allDay = Boolean(b.dtstart?.allDay);
    const start = b.dtstart?.iso ?? null;
    const end = b.dtend?.iso ?? null;

    let end_exclusive: boolean | null = null;
    let end_inclusive: string | null = null;
    if (allDay && end !== null && b.dtend?.dateParts) {
      end_exclusive = true;
      const { y, m, d } = b.dtend.dateParts;
      const dt = new Date(Date.UTC(y, m - 1, d));
      dt.setUTCDate(dt.getUTCDate() - 1);
      end_inclusive = dt.toISOString().slice(0, 10);
    }

    let timezone: string | null = null;
    if (!allDay) {
      timezone = b.dtstart?.timezone ?? b.dtend?.timezone ?? b.due?.timezone ?? null;
    }
    const floating = !allDay && Boolean(b.dtstart?.floating) && timezone === null;
    let utc_offset: string | null = null;
    if (!allDay && !floating && timezone) {
      utc_offset = this.resolveUtcOffset(timezone, b.dtstart?.dateParts ?? b.due?.dateParts, vtzFallbackOffsets);
    }

    const isOverride = b.recurrenceId !== null;
    const inSeries = Boolean(b.uid) && (isOverride || Boolean(b.rrule) || seriesUids.has(b.uid!));
    const series_uid = inSeries ? b.uid : null;

    return {
      type: b.type,
      uid: b.uid,
      series_uid,
      recurrence_id: b.recurrenceId,
      original_start: isOverride ? b.recurrenceId : null,
      moved_start: isOverride ? start : null,
      summary: b.summary,
      start,
      end,
      end_exclusive,
      end_inclusive,
      all_day: allDay,
      timezone,
      utc_offset,
      floating,
      due: b.due?.iso ?? null,
      priority: b.priority,
      percent_complete: b.percentComplete,
      location: b.location,
      description: b.description,
      status: b.status,
      organizer: b.organizer,
      attendees: b.attendees,
      rrule: b.rrule,
      exdates: b.exdates,
      alarms: b.alarms,
      categories: b.categories,
      dtstamp: b.dtstamp,
      raw_properties: b.rawProperties
    };
  }

  private resolveUtcOffset(
    timezone: string,
    parts: { y: number; m: number; d: number; h?: number; mi?: number; s?: number } | undefined,
    vtzFallbackOffsets: Map<string, string>
  ): string | null {
    if (timezone.toUpperCase() === 'UTC') return '+00:00';
    try {
      const refDate = parts
        ? new Date(Date.UTC(parts.y, parts.m - 1, parts.d, parts.h ?? 0, parts.mi ?? 0, parts.s ?? 0))
        : new Date();
      const fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        timeZoneName: 'longOffset'
      });
      const tzPart = fmt.formatToParts(refDate).find(p => p.type === 'timeZoneName')?.value || '';
      if (tzPart === 'GMT' || tzPart === 'UTC') return '+00:00';
      const m = tzPart.match(/(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?/);
      if (m) {
        return `${m[1]}${m[2].padStart(2, '0')}:${(m[3] || '00').padStart(2, '0')}`;
      }
    } catch {
      // Fall back to VTIMEZONE observance offset
    }
    return vtzFallbackOffsets.get(timezone) ?? null;
  }

  private normalizeOffsetString(raw: string): string {
    const clean = raw.trim();
    const m = clean.match(/^([+-])(\d{2}):?(\d{2})$/);
    if (m) return `${m[1]}${m[2]}:${m[3]}`;
    return clean;
  }

  private parseContentLine(line: string): { name: string; params: Record<string, string>; value: string } | null {
    let inQuotes = false;
    let colonIdx = -1;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ':' && !inQuotes) {
        colonIdx = i;
        break;
      }
    }
    if (colonIdx <= 0) return null;
    const left = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);
    const segments = this.splitRespectingQuotes(left, ';');
    if (!segments[0]?.trim()) return null;
    const params: Record<string, string> = {};
    for (let i = 1; i < segments.length; i++) {
      const eq = segments[i].indexOf('=');
      if (eq > 0) {
        const pk = segments[i].slice(0, eq).trim().toUpperCase();
        let pv = segments[i].slice(eq + 1).trim();
        if (pv.startsWith('"') && pv.endsWith('"') && pv.length >= 2) pv = pv.slice(1, -1);
        params[pk] = pv;
      }
    }
    return { name: segments[0].trim().toUpperCase(), params, value };
  }

  private splitRespectingQuotes(s: string, delim: string): string[] {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (const ch of s) {
      if (ch === '"') inQuotes = !inQuotes;
      if (ch === delim && !inQuotes) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  }

  private splitUnescapedCommas(raw: string): string[] {
    const out: string[] = [];
    let cur = '';
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === '\\' && i + 1 < raw.length) {
        cur += raw[i] + raw[++i];
      } else if (raw[i] === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += raw[i];
      }
    }
    out.push(cur);
    return out;
  }

  private parseDate(raw: string, params: Record<string, string>): ParsedDateInfo {
    const tzParam = params['TZID'] ? params['TZID'] : null;
    const valueIsDate = (params['VALUE'] || '').toUpperCase() === 'DATE';
    const dMatch = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (valueIsDate || dMatch) {
      if (dMatch) {
        const y = parseInt(dMatch[1], 10);
        const m = parseInt(dMatch[2], 10);
        const d = parseInt(dMatch[3], 10);
        return {
          iso: `${dMatch[1]}-${dMatch[2]}-${dMatch[3]}`,
          allDay: true,
          timezone: null,
          floating: false,
          dateParts: { y, m, d }
        };
      }
      return { iso: raw, allDay: true, timezone: null, floating: false };
    }
    const dtMatch = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})([Zz])?$/);
    if (dtMatch) {
      const isUtc = Boolean(dtMatch[7]);
      const effTz = isUtc ? 'UTC' : tzParam;
      return {
        iso: `${dtMatch[1]}-${dtMatch[2]}-${dtMatch[3]}T${dtMatch[4]}:${dtMatch[5]}:${dtMatch[6]}${isUtc ? 'Z' : ''}`,
        allDay: false,
        timezone: effTz,
        floating: !isUtc && tzParam === null,
        dateParts: {
          y: parseInt(dtMatch[1], 10),
          m: parseInt(dtMatch[2], 10),
          d: parseInt(dtMatch[3], 10),
          h: parseInt(dtMatch[4], 10),
          mi: parseInt(dtMatch[5], 10),
          s: parseInt(dtMatch[6], 10)
        }
      };
    }
    const isUtc = raw.endsWith('Z') || raw.endsWith('z');
    return {
      iso: raw,
      allDay: false,
      timezone: isUtc ? 'UTC' : tzParam,
      floating: !isUtc && tzParam === null
    };
  }

  private unescapeText(v: string): string {
    if (!v) return '';
    let out = '';
    for (let i = 0; i < v.length; i++) {
      const c = v[i];
      if (c === '\\' && i + 1 < v.length) {
        const next = v[i + 1];
        if (next === 'n' || next === 'N') {
          out += '\n';
          i++;
          continue;
        }
        if (next === ',' || next === ';' || next === '\\') {
          out += next;
          i++;
          continue;
        }
      }
      out += c;
    }
    return out;
  }

  private emptyToNull(v: string | null | undefined): string | null {
    return !v ? null : v;
  }

  private stripMailto(s: string): string {
    return s.replace(/^mailto:/i, '').trim();
  }

  private escapeCsvCell(v: string, delim: string): string {
    if (!v) return '';
    if (v.includes(delim) || v.includes('"') || v.includes('\n') || v.includes('\r')) {
      return `"${v.replace(/"/g, '""')}"`;
    }
    return v;
  }
}
