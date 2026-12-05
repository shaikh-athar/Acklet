// apps/tool-file-converter/src/services/post-conversion-actions.service.ts

export type PostConversionFormat = 'ics' | 'vcf' | 'geojson';

export type ValidationStatusKind = 'idle' | 'validating' | 'valid' | 'warning' | 'invalid';

export interface ParsedIcsAttendee {
  name?: string;
  email?: string;
  role?: string;
  partstat?: string;
}

export interface ParsedIcsEvent {
  index: number;
  componentType: 'VEVENT' | 'VTODO';
  uid?: string;
  summary: string;
  description?: string;
  location?: string;
  startRaw: string;
  endRaw?: string;
  startDisplay: string;
  endDisplay?: string;
  startGoogleToken?: string;
  endGoogleToken?: string;
  allDay: boolean;
  timezone?: string;
  organizerName?: string;
  organizerEmail?: string;
  attendees: ParsedIcsAttendee[];
  rrule?: string;
  alarmsCount: number;
}

export interface ParsedVcfContact {
  index: number;
  fullName: string;
  firstName?: string;
  lastName?: string;
  emails: Array<{ value: string; types: string[] }>;
  phones: Array<{ value: string; types: string[] }>;
  organization?: string;
  title?: string;
  address?: string;
  url?: string;
  bday?: string;
  note?: string;
  version?: string;
}

export interface GeoFeatureSummary {
  index: number;
  id?: string;
  label: string;
  geometryType: string;
  centroid: [number, number]; // [lng, lat]
  properties: Record<string, unknown>;
}

export interface InspectedConversionOutput {
  format: PostConversionFormat;
  valid: boolean;
  status: ValidationStatusKind;
  recordCount: number;
  recordNounSingular: string;
  recordNounPlural: string;
  summary: string;
  errors: string[];
  warnings: string[];
  rawText: string;
  calendarName?: string;
  calendarTimezone?: string;
  events?: ParsedIcsEvent[];
  contacts?: ParsedVcfContact[];
  features?: GeoFeatureSummary[];
  geometrySummary?: string;
}

export interface ExternalActionFeedback {
  status: 'opened' | 'download-assisted' | 'warning' | 'error';
  providerLabel: string;
  message: string;
  detail?: string;
}

const MAX_EXTERNAL_URL_LEN = 2000;
const MAX_GEOJSON_HASH_LEN = 16000;

export function isPostConversionActionFormat(format?: string | null): format is PostConversionFormat {
  const norm = (format || '').trim().toLowerCase();
  return norm === 'ics' || norm === 'vcf' || norm === 'geojson';
}

export function formatRecordCountBadge(inspection?: InspectedConversionOutput | null): string {
  if (!inspection) return '';
  if (inspection.status === 'validating') return 'Validating…';
  if (!inspection.valid) return inspection.errors[0] ? 'Invalid output' : '0 valid records';
  const n = inspection.recordCount;
  const noun = n === 1 ? inspection.recordNounSingular : inspection.recordNounPlural;
  return `${n.toLocaleString()} ${noun}`;
}

export function inspectConvertedOutput(format: PostConversionFormat, rawText: string): InspectedConversionOutput {
  if (!rawText || !rawText.trim()) {
    return buildInvalidInspection(format, rawText || '', ['Converted file output is empty.']);
  }

  switch (format) {
    case 'ics':
      return inspectIcs(rawText);
    case 'vcf':
      return inspectVcf(rawText);
    case 'geojson':
      return inspectGeoJson(rawText);
  }
}

function buildInvalidInspection(format: PostConversionFormat, rawText: string, errors: string[], warnings: string[] = []): InspectedConversionOutput {
  const nouns = format === 'ics'
    ? ['event', 'events']
    : format === 'vcf'
      ? ['contact', 'contacts']
      : ['location', 'locations'];
  return {
    format,
    valid: false,
    status: 'invalid',
    recordCount: 0,
    recordNounSingular: nouns[0],
    recordNounPlural: nouns[1],
    summary: errors[0] || 'Output failed validation.',
    errors,
    warnings,
    rawText
  };
}

// ── ICS Parsing & Validation ─────────────────────────────────────────────────

function unfoldRfcLines(raw: string): string[] {
  const unfolded = raw.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  return unfolded.split(/\r?\n/);
}

function unescapeIcsText(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

interface ParsedContentLine {
  name: string;
  params: Record<string, string>;
  value: string;
}

function parseContentLine(line: string): ParsedContentLine | null {
  if (!line || !line.trim()) return null;
  let inQuotes = false;
  let colonIdx = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ':' && !inQuotes) {
      colonIdx = i;
      break;
    }
  }
  if (colonIdx <= 0) return null;

  const left = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);

  const segments: string[] = [];
  let buf = '';
  inQuotes = false;
  for (let i = 0; i < left.length; i++) {
    const ch = left[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      buf += ch;
    } else if (ch === ';' && !inQuotes) {
      segments.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  segments.push(buf);

  const name = segments[0].trim().toUpperCase();
  const params: Record<string, string> = {};
  for (let i = 1; i < segments.length; i++) {
    const eq = segments[i].indexOf('=');
    if (eq > 0) {
      const k = segments[i].slice(0, eq).trim().toUpperCase();
      const v = segments[i].slice(eq + 1).trim().replace(/^"(.*)"$/, '$1');
      params[k] = v;
    }
  }
  return { name, params, value };
}

interface ParsedIcsTemporal {
  valid: boolean;
  allDay: boolean;
  googleToken?: string;
  display: string;
}

function parseIcsDateToken(rawValue: string, tzid?: string, fallbackHoursOffset = 0, fallbackDaysOffset = 0): ParsedIcsTemporal {
  const clean = rawValue.trim();
  const dateOnlyMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnlyMatch) {
    const y = Number(dateOnlyMatch[1]);
    const m = Number(dateOnlyMatch[2]);
    const d = Number(dateOnlyMatch[3]);
    if (m < 1 || m > 12 || d < 1 || d > 31) {
      return { valid: false, allDay: true, display: clean };
    }
    const base = new Date(Date.UTC(y, m - 1, d + fallbackDaysOffset, fallbackHoursOffset, 0, 0));
    const yy = base.getUTCFullYear();
    const mm = String(base.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(base.getUTCDate()).padStart(2, '0');
    const token = `${yy}${mm}${dd}`;
    const display = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC'
    }) + ' (All day)';
    return {
      valid: true,
      allDay: true,
      googleToken: token,
      display
    };
  }

  const dtMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/i);
  if (!dtMatch) {
    return { valid: false, allDay: false, display: clean };
  }

  const y = Number(dtMatch[1]);
  const m = Number(dtMatch[2]);
  const d = Number(dtMatch[3]);
  const hh = Number(dtMatch[4]);
  const mi = Number(dtMatch[5]);
  const ss = Number(dtMatch[6]);
  const isUtc = dtMatch[7].toUpperCase() === 'Z';

  const epoch = Date.UTC(y, m - 1, d, hh + fallbackHoursOffset, mi, ss) + (fallbackDaysOffset * 86400_000);
  const dt = new Date(epoch);
  if (Number.isNaN(dt.getTime())) {
    return { valid: false, allDay: false, display: clean };
  }

  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  const h2 = String(dt.getUTCHours()).padStart(2, '0');
  const m2 = String(dt.getUTCMinutes()).padStart(2, '0');
  const s2 = String(dt.getUTCSeconds()).padStart(2, '0');

  const googleToken = isUtc
    ? `${yy}${mm}${dd}T${h2}${m2}${s2}Z`
    : `${yy}${mm}${dd}T${h2}${m2}${s2}`;

  const display = `${yy}-${mm}-${dd} ${h2}:${m2}${isUtc ? ' UTC' : tzid ? ` (${tzid})` : ''}`;
  return {
    valid: true,
    allDay: false,
    googleToken,
    display
  };
}

function stripMailto(raw: string): string {
  return raw.replace(/^mailto:/i, '').trim();
}

function isPlaceholderCalAddress(email: string): boolean {
  return email.toLowerCase().endsWith('@acklet.invalid');
}

function inspectIcs(rawText: string): InspectedConversionOutput {
  const lines = unfoldRfcLines(rawText);
  const errors: string[] = [];
  const warnings: string[] = [];

  let hasBeginCal = false;
  let hasEndCal = false;
  let calendarName: string | undefined;
  let calendarTimezone: string | undefined;

  let activeComponent: 'VEVENT' | 'VTODO' | null = null;
  let inAlarm = false;
  let currentProps: ParsedContentLine[] = [];
  let alarmCount = 0;

  const events: ParsedIcsEvent[] = [];

  for (const rawLine of lines) {
    const parsed = parseContentLine(rawLine);
    if (!parsed) continue;

    if (parsed.name === 'BEGIN') {
      const val = parsed.value.trim().toUpperCase();
      if (val === 'VCALENDAR') {
        hasBeginCal = true;
      } else if (val === 'VEVENT' || val === 'VTODO') {
        activeComponent = val;
        currentProps = [];
        alarmCount = 0;
        inAlarm = false;
      } else if (val === 'VALARM' && activeComponent) {
        inAlarm = true;
        alarmCount++;
      }
      continue;
    }

    if (parsed.name === 'END') {
      const val = parsed.value.trim().toUpperCase();
      if (val === 'VCALENDAR') {
        hasEndCal = true;
      } else if (val === 'VALARM') {
        inAlarm = false;
      } else if ((val === 'VEVENT' || val === 'VTODO') && activeComponent === val) {
        const built = buildParsedIcsEvent(events.length, val, currentProps, alarmCount, calendarTimezone);
        if (!built.startValid) {
          errors.push(`Event #${events.length + 1} (${built.event.summary}) is missing a valid DTSTART.`);
        }
        events.push(built.event);
        activeComponent = null;
        currentProps = [];
      }
      continue;
    }

    if (!activeComponent) {
      if (parsed.name === 'X-WR-CALNAME' && parsed.value.trim()) {
        calendarName = unescapeIcsText(parsed.value.trim());
      } else if (parsed.name === 'X-WR-TIMEZONE' && parsed.value.trim()) {
        calendarTimezone = parsed.value.trim();
      }
      continue;
    }

    if (!inAlarm) {
      currentProps.push(parsed);
    }
  }

  if (!hasBeginCal || !hasEndCal) {
    errors.push('ICS calendar is missing BEGIN:VCALENDAR or END:VCALENDAR boundaries.');
  }
  if (events.length === 0) {
    errors.push('No VEVENT or VTODO records found in the converted ICS file.');
  }
  if (events.length > 1) {
    warnings.push(`Contains ${events.length} events. Google Calendar links open 1 event at a time; "Add to Google Calendar" will download the .ics and open Google Calendar Import for all events.`);
  }

  const valid = errors.length === 0 && events.length > 0;
  return {
    format: 'ics',
    valid,
    status: !valid ? 'invalid' : warnings.length > 0 ? 'warning' : 'valid',
    recordCount: events.length,
    recordNounSingular: 'event',
    recordNounPlural: 'events',
    summary: valid
      ? `${events.length} valid calendar ${events.length === 1 ? 'event' : 'events'}${calendarTimezone ? ` (${calendarTimezone})` : ''}`
      : errors[0],
    errors,
    warnings,
    rawText,
    calendarName,
    calendarTimezone,
    events
  };
}

function buildParsedIcsEvent(
  index: number,
  componentType: 'VEVENT' | 'VTODO',
  props: ParsedContentLine[],
  alarmsCount: number,
  calTz?: string
): { event: ParsedIcsEvent; startValid: boolean } {
  let uid: string | undefined;
  let summary = `Event ${index + 1}`;
  let description: string | undefined;
  let location: string | undefined;
  let dtstartProp: ParsedContentLine | undefined;
  let dtendProp: ParsedContentLine | undefined;
  let organizerName: string | undefined;
  let organizerEmail: string | undefined;
  let rrule: string | undefined;
  const attendees: ParsedIcsAttendee[] = [];

  for (const p of props) {
    switch (p.name) {
      case 'UID':
        uid = unescapeIcsText(p.value.trim());
        break;
      case 'SUMMARY':
        if (p.value.trim()) summary = unescapeIcsText(p.value.trim());
        break;
      case 'DESCRIPTION':
        description = unescapeIcsText(p.value.trim());
        break;
      case 'LOCATION':
        location = unescapeIcsText(p.value.trim());
        break;
      case 'DTSTART':
        dtstartProp = p;
        break;
      case 'DTEND':
      case 'DUE':
        dtendProp = p;
        break;
      case 'RRULE':
        rrule = p.value.trim();
        break;
      case 'ORGANIZER': {
        organizerName = p.params['CN'] ? unescapeIcsText(p.params['CN']) : undefined;
        const email = stripMailto(p.value);
        if (email) organizerEmail = email;
        break;
      }
      case 'ATTENDEE': {
        const email = stripMailto(p.value);
        attendees.push({
          name: p.params['CN'] ? unescapeIcsText(p.params['CN']) : undefined,
          email: email || undefined,
          role: p.params['ROLE'],
          partstat: p.params['PARTSTAT']
        });
        break;
      }
    }
  }

  const tzid = dtstartProp?.params['TZID'] || calTz;
  const startTemp = dtstartProp
    ? parseIcsDateToken(dtstartProp.value, tzid)
    : { valid: false, allDay: false, display: 'Missing start date' };

  let endTemp: ParsedIcsTemporal | null = null;
  if (dtendProp) {
    endTemp = parseIcsDateToken(dtendProp.value, dtendProp.params['TZID'] || tzid);
  } else if (dtstartProp && startTemp.valid) {
    endTemp = parseIcsDateToken(
      dtstartProp.value,
      tzid,
      startTemp.allDay ? 0 : 1,
      startTemp.allDay ? 1 : 0
    );
  }

  return {
    startValid: startTemp.valid,
    event: {
      index,
      componentType,
      uid,
      summary,
      description,
      location,
      startRaw: dtstartProp?.value || '',
      endRaw: dtendProp?.value,
      startDisplay: startTemp.display,
      endDisplay: endTemp?.display,
      startGoogleToken: startTemp.googleToken,
      endGoogleToken: endTemp?.googleToken,
      allDay: startTemp.allDay,
      timezone: tzid || (dtstartProp?.value.trim().toUpperCase().endsWith('Z') ? 'UTC' : undefined),
      organizerName,
      organizerEmail,
      attendees,
      rrule,
      alarmsCount
    }
  };
}

// ── VCF Parsing & Validation ─────────────────────────────────────────────────

function unescapeVcfText(val: string): string {
  return val
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\');
}

function splitUnescapedSemicolons(raw: string): string[] {
  const parts: string[] = [];
  let buf = '';
  let escaped = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (escaped) {
      buf += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      buf += ch;
      continue;
    }
    if (ch === ';') {
      parts.push(unescapeVcfText(buf).trim());
      buf = '';
      continue;
    }
    buf += ch;
  }
  parts.push(unescapeVcfText(buf).trim());
  return parts;
}

function extractVcardTypes(params: Record<string, string>, rawLeftPrefix?: string): string[] {
  const rawType = params['TYPE'] || '';
  const list = rawType
    .split(',')
    .map(s => s.trim().toUpperCase())
    .filter(s => s && s !== 'INTERNET' && s !== 'VOICE' && s !== 'PREF');
  if (list.length > 0) return list;
  if (rawLeftPrefix) {
    return rawLeftPrefix
      .split(';')
      .slice(1)
      .filter(seg => !seg.includes('=') && !/^(INTERNET|VOICE|PREF|UTF-8)$/i.test(seg.trim()))
      .map(s => s.trim().toUpperCase())
      .filter(Boolean);
  }
  return [];
}

function inspectVcf(rawText: string): InspectedConversionOutput {
  const lines = unfoldRfcLines(rawText);
  const errors: string[] = [];
  const warnings: string[] = [];

  const contacts: ParsedVcfContact[] = [];
  let inCard = false;
  let cardLines: Array<{ line: ParsedContentLine; rawLeft: string }> = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(':');
    const parsed = parseContentLine(trimmed);
    if (!parsed) continue;

    if (parsed.name === 'BEGIN' && parsed.value.trim().toUpperCase() === 'VCARD') {
      inCard = true;
      cardLines = [];
      continue;
    }

    if (parsed.name === 'END' && parsed.value.trim().toUpperCase() === 'VCARD') {
      if (!inCard) {
        errors.push('Unexpected END:VCARD without matching BEGIN:VCARD.');
        continue;
      }
      const built = buildParsedVcfContact(contacts.length, cardLines);
      if (!built.hasIdentity) {
        errors.push(`Contact #${contacts.length + 1} is missing name, email, and phone fields.`);
      }
      contacts.push(built.contact);
      inCard = false;
      cardLines = [];
      continue;
    }

    if (inCard) {
      cardLines.push({ line: parsed, rawLeft: colon > 0 ? trimmed.slice(0, colon) : parsed.name });
    }
  }

  if (inCard) {
    errors.push('Unclosed VCARD block (missing END:VCARD).');
  }
  if (contacts.length === 0) {
    errors.push('No valid VCARD contact records found in the converted VCF file.');
  }

  const valid = errors.length === 0 && contacts.length > 0;
  return {
    format: 'vcf',
    valid,
    status: !valid ? 'invalid' : warnings.length > 0 ? 'warning' : 'valid',
    recordCount: contacts.length,
    recordNounSingular: 'contact',
    recordNounPlural: 'contacts',
    summary: valid
      ? `${contacts.length} valid ${contacts.length === 1 ? 'contact' : 'contacts'} ready for Google Contacts`
      : errors[0],
    errors,
    warnings,
    rawText,
    contacts
  };
}

function buildParsedVcfContact(
  index: number,
  entries: Array<{ line: ParsedContentLine; rawLeft: string }>
): { contact: ParsedVcfContact; hasIdentity: boolean } {
  let fn = '';
  let firstName: string | undefined;
  let lastName: string | undefined;
  const emails: Array<{ value: string; types: string[] }> = [];
  const phones: Array<{ value: string; types: string[] }> = [];
  let organization: string | undefined;
  let title: string | undefined;
  let address: string | undefined;
  let url: string | undefined;
  let bday: string | undefined;
  let note: string | undefined;
  let version: string | undefined;

  for (const { line, rawLeft } of entries) {
    const cleanPropName = line.name.includes('.') ? line.name.slice(line.name.lastIndexOf('.') + 1) : line.name;
    switch (cleanPropName) {
      case 'VERSION':
        version = line.value.trim();
        break;
      case 'FN':
        if (line.value.trim()) fn = unescapeVcfText(line.value.trim());
        break;
      case 'N': {
        const parts = splitUnescapedSemicolons(line.value);
        if (parts[0]) lastName = parts[0];
        if (parts[1]) firstName = parts[1];
        if (!fn) {
          fn = [parts[1], parts[2], parts[0]].filter(Boolean).join(' ').trim();
        }
        break;
      }
      case 'EMAIL': {
        const val = line.value.trim();
        if (val) emails.push({ value: val, types: extractVcardTypes(line.params, rawLeft) });
        break;
      }
      case 'TEL': {
        const val = line.value.trim();
        if (val) phones.push({ value: val, types: extractVcardTypes(line.params, rawLeft) });
        break;
      }
      case 'ORG': {
        const parts = splitUnescapedSemicolons(line.value).filter(Boolean);
        if (parts.length > 0) organization = parts.join(' · ');
        break;
      }
      case 'TITLE':
        if (line.value.trim()) title = unescapeVcfText(line.value.trim());
        break;
      case 'ADR': {
        const parts = splitUnescapedSemicolons(line.value).filter(Boolean);
        if (parts.length > 0 && !address) address = parts.join(', ');
        break;
      }
      case 'URL':
        if (line.value.trim() && !url) url = line.value.trim();
        break;
      case 'BDAY':
        if (line.value.trim()) bday = line.value.trim();
        break;
      case 'NOTE':
        if (line.value.trim()) note = unescapeVcfText(line.value.trim());
        break;
    }
  }

  const hasIdentity = Boolean(fn || emails.length > 0 || phones.length > 0);
  const resolvedName = fn || emails[0]?.value || phones[0]?.value || `Contact ${index + 1}`;
  if (!firstName && !lastName && resolvedName && !resolvedName.includes('@')) {
    const spaceIdx = resolvedName.indexOf(' ');
    if (spaceIdx > 0) {
      firstName = resolvedName.slice(0, spaceIdx);
      lastName = resolvedName.slice(spaceIdx + 1);
    } else {
      firstName = resolvedName;
    }
  }

  return {
    hasIdentity,
    contact: {
      index,
      fullName: resolvedName,
      firstName,
      lastName,
      emails,
      phones,
      organization,
      title,
      address,
      url,
      bday,
      note,
      version
    }
  };
}

// ── GeoJSON Parsing & Validation ─────────────────────────────────────────────

const GEO_ROOT_TYPES = new Set([
  'FeatureCollection',
  'Feature',
  'Point',
  'MultiPoint',
  'LineString',
  'MultiLineString',
  'Polygon',
  'MultiPolygon',
  'GeometryCollection'
]);

function isValidCoordPair(coord: unknown): coord is [number, number] {
  if (!Array.isArray(coord) || coord.length < 2) return false;
  const lng = coord[0];
  const lat = coord[1];
  return typeof lng === 'number' && typeof lat === 'number'
    && Number.isFinite(lng) && Number.isFinite(lat)
    && lng >= -180 && lng <= 180
    && lat >= -90 && lat <= 90;
}

function resolveFeatureLabel(props: Record<string, unknown>, id: string | undefined, idx: number): string {
  const candidates = ['name', 'title', 'place_label', 'site_name', 'label', 'location_title', 'formatted_location', 'address', 'city'];
  for (const key of candidates) {
    const matchKey = Object.keys(props).find(k => k.toLowerCase() === key);
    if (matchKey && props[matchKey] != null && String(props[matchKey]).trim()) {
      return String(props[matchKey]).trim();
    }
  }
  return id ? String(id) : `Location #${idx + 1}`;
}

function collectCoordinates(geom: any, out: Array<[number, number]>, errors: string[]): void {
  if (!geom || typeof geom !== 'object') return;
  const type = String(geom.type || '');
  const coords = geom.coordinates;

  switch (type) {
    case 'Point':
      if (!isValidCoordPair(coords)) {
        errors.push('Invalid Point coordinate (expected [longitude, latitude] within [-180..180, -90..90]).');
        return;
      }
      out.push([coords[0], coords[1]]);
      break;
    case 'MultiPoint':
    case 'LineString':
      if (!Array.isArray(coords) || coords.length === 0) {
        errors.push(`Empty ${type} coordinates.`);
        return;
      }
      for (const c of coords) {
        if (!isValidCoordPair(c)) {
          errors.push(`Invalid ${type} coordinate out of range.`);
          return;
        }
        out.push([c[0], c[1]]);
      }
      break;
    case 'MultiLineString':
    case 'Polygon':
      if (!Array.isArray(coords) || coords.length === 0) return;
      for (const part of coords) {
        if (!Array.isArray(part)) continue;
        for (const c of part) {
          if (!isValidCoordPair(c)) {
            errors.push(`Invalid ${type} coordinate out of range.`);
            return;
          }
          out.push([c[0], c[1]]);
        }
      }
      break;
    case 'MultiPolygon':
      if (!Array.isArray(coords) || coords.length === 0) return;
      for (const polyRaw of coords) {
        if (!Array.isArray(polyRaw)) continue;
        for (const ring of polyRaw) {
          if (!Array.isArray(ring)) continue;
          for (const c of ring) {
            if (!isValidCoordPair(c)) {
              errors.push('Invalid MultiPolygon coordinate out of range.');
              return;
            }
            out.push([c[0], c[1]]);
          }
        }
      }
      break;
    case 'GeometryCollection':
      if (Array.isArray(geom.geometries)) {
        for (const sub of geom.geometries) {
          collectCoordinates(sub, out, errors);
        }
      }
      break;
    default:
      errors.push(`Unsupported GeoJSON geometry type "${type}".`);
  }
}

function inspectGeoJson(rawText: string): InspectedConversionOutput {
  let root: any;
  try {
    root = JSON.parse(rawText);
  } catch {
    return buildInvalidInspection('geojson', rawText, ['Converted GeoJSON is not valid JSON.']);
  }

  if (!root || typeof root !== 'object' || !GEO_ROOT_TYPES.has(String(root.type || ''))) {
    return buildInvalidInspection('geojson', rawText, ['Root object is missing a valid GeoJSON "type" (e.g. FeatureCollection, Feature, or Point).']);
  }

  const rawFeatures: any[] = root.type === 'FeatureCollection'
    ? (Array.isArray(root.features) ? root.features : [])
    : root.type === 'Feature'
      ? [root]
      : [{ type: 'Feature', geometry: root, properties: {} }];

  if (rawFeatures.length === 0) {
    return buildInvalidInspection('geojson', rawText, ['GeoJSON FeatureCollection contains 0 features.']);
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  const features: GeoFeatureSummary[] = [];
  const typeCounts = new Map<string, number>();

  rawFeatures.forEach((feat, idx) => {
    if (!feat || typeof feat !== 'object' || !feat.geometry) {
      warnings.push(`Feature #${idx + 1} has null geometry and was skipped.`);
      return;
    }
    const allCoords: Array<[number, number]> = [];
    const featErrors: string[] = [];
    collectCoordinates(feat.geometry, allCoords, featErrors);
    if (featErrors.length > 0) {
      errors.push(`Feature #${idx + 1}: ${featErrors[0]}`);
      return;
    }
    if (allCoords.length === 0) {
      warnings.push(`Feature #${idx + 1} has empty coordinates.`);
      return;
    }

    let sumLng = 0;
    let sumLat = 0;
    for (const [lng, lat] of allCoords) {
      sumLng += lng;
      sumLat += lat;
    }

    const props = (feat.properties && typeof feat.properties === 'object' && !Array.isArray(feat.properties))
      ? (feat.properties as Record<string, unknown>)
      : {};
    const id = feat.id != null ? String(feat.id) : undefined;
    const geomType = String(feat.geometry.type || 'Geometry');
    typeCounts.set(geomType, (typeCounts.get(geomType) || 0) + 1);

    features.push({
      index: idx,
      id,
      label: resolveFeatureLabel(props, id, idx),
      geometryType: geomType,
      centroid: [sumLng / allCoords.length, sumLat / allCoords.length],
      properties: props
    });
  });

  if (features.length === 0 && errors.length === 0) {
    errors.push('No valid coordinates found in GeoJSON output.');
  }

  const valid = errors.length === 0 && features.length > 0;
  const geomSummary = Array.from(typeCounts.entries())
    .map(([t, c]) => `${c} ${t}${c === 1 ? '' : 's'}`)
    .join(', ');

  return {
    format: 'geojson',
    valid,
    status: !valid ? 'invalid' : warnings.length > 0 ? 'warning' : 'valid',
    recordCount: features.length,
    recordNounSingular: 'location',
    recordNounPlural: 'locations',
    summary: valid
      ? `${features.length.toLocaleString()} valid ${features.length === 1 ? 'location' : 'locations'} (${geomSummary})`
      : errors[0],
    errors,
    warnings,
    rawText,
    features,
    geometrySummary: geomSummary
  };
}

// ── Google & geojson.io URL Builders ─────────────────────────────────────────

export function buildGoogleCalendarEventUrl(
  event: ParsedIcsEvent,
  calTimezone?: string
): { url: string; truncated: boolean } {
  const detailsParts: string[] = [];
  if (event.description) detailsParts.push(event.description);
  if (event.organizerName || event.organizerEmail) {
    const orgLabel = [event.organizerName, event.organizerEmail && !isPlaceholderCalAddress(event.organizerEmail) ? `<${event.organizerEmail}>` : '']
      .filter(Boolean)
      .join(' ');
    if (orgLabel) detailsParts.push(`Organizer: ${orgLabel}`);
  }
  const fullDetails = detailsParts.join('\n\n');

  const dates = event.startGoogleToken && event.endGoogleToken
    ? `${event.startGoogleToken}/${event.endGoogleToken}`
    : (event.startGoogleToken ? `${event.startGoogleToken}/${event.startGoogleToken}` : '');

  const realAttendees = event.attendees
    .map(a => a.email)
    .filter((e): e is string => Boolean(e && !isPlaceholderCalAddress(e)));

  const buildUrl = (detailsText: string, includeAttendees: boolean) => {
    const params = new URLSearchParams();
    params.set('action', 'TEMPLATE');
    params.set('text', event.summary);
    if (dates) params.set('dates', dates);
    const tz = event.timezone || calTimezone;
    if (tz && tz.includes('/')) params.set('ctz', tz);
    if (detailsText) params.set('details', detailsText);
    if (event.location) params.set('location', event.location);
    if (includeAttendees && realAttendees.length > 0) {
      params.set('add', realAttendees.slice(0, 20).join(','));
    }
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  };

  let truncated = false;
  let url = buildUrl(fullDetails, true);
  if (url.length > MAX_EXTERNAL_URL_LEN && fullDetails.length > 240) {
    truncated = true;
    url = buildUrl(fullDetails.slice(0, 240) + '…', true);
  }
  if (url.length > MAX_EXTERNAL_URL_LEN) {
    truncated = true;
    url = buildUrl(fullDetails.slice(0, 120), false);
  }
  return { url, truncated };
}

export function buildGeoJsonIoUrl(rawGeoJson: string): { url: string; inlineData: boolean } {
  try {
    const compact = JSON.stringify(JSON.parse(rawGeoJson));
    const encoded = encodeURIComponent(compact);
    if (encoded.length <= MAX_GEOJSON_HASH_LEN) {
      return {
        url: `https://geojson.io/#data=data:application/json,${encoded}`,
        inlineData: true
      };
    }
  } catch {
    // Fall back to opening geojson.io directly
  }
  return {
    url: 'https://geojson.io/',
    inlineData: false
  };
}

export function buildGoogleMapsPointUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}
