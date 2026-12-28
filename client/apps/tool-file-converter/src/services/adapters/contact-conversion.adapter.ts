// apps/tool-file-converter/src/services/adapters/contact-conversion.adapter.ts
import { Injectable } from '@angular/core';
import { IConversionAdapter } from '../adapter.interface';
import { ConversionOptions, ConversionResult, ExecutionMode, FileCategory, FormatDescriptor } from '../../models/converter.models';

const SUPPORTED_OUTPUTS_MAP: Record<string, FormatDescriptor[]> = {
  vcf: [
    { format: 'csv', label: 'CSV Spreadsheet', extension: 'csv', mimeType: 'text/csv', category: 'contact', executionMode: 'browser', description: 'Universal tabular format compatible with Excel and Google Sheets', lossless: false },
    { format: 'json', label: 'JSON Data (.json)', extension: 'json', mimeType: 'application/json', category: 'contact', executionMode: 'browser', description: 'Structured JSON array preserving all vCard properties and metadata', lossless: true }
  ],
  csv: [
    { format: 'vcf', label: 'vCard (.vcf)', extension: 'vcf', mimeType: 'text/vcard', category: 'contact', executionMode: 'browser', description: 'Universal contact card format for Apple Contacts, Android, and Outlook', lossless: true }
  ]
};

interface VcfTypedValue {
  type?: string;
  value: string;
}

interface VcfNameParts {
  family: string;
  given: string;
  additional: string;
  prefix: string;
  suffix: string;
}

interface VcfOrgParts {
  organization: string;
  units: string[];
}

interface VcfAdrParts {
  type?: string;
  poBox: string;
  extended: string;
  street: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
}

interface VcfPhotoMeta {
  encoding: string;
  type: string;
  has_data: boolean;
}

interface VcfContactRecord {
  version?: string;
  fn: string;
  n?: VcfNameParts;
  emails: VcfTypedValue[];
  phones: VcfTypedValue[];
  titles: string[];
  org?: VcfOrgParts;
  adrs: VcfAdrParts[];
  bday: string;
  rev: string;
  anniversary: string;
  uid: string;
  urls: VcfTypedValue[];
  categories: string[];
  geoRaw: string;
  geoLat?: number;
  geoLon?: number;
  tz: string;
  notes: string[];
  photo?: VcfPhotoMeta;
  extraProps: Record<string, VcfTypedValue[]>;
  csvDroppedProperties: string[];
  hasAnyProperty: boolean;
}

@Injectable({
  providedIn: 'root'
})
export class ContactConversionAdapter implements IConversionAdapter {
  readonly id = 'contact-adapter';
  readonly name = 'Contact Conversion Adapter';
  readonly category: FileCategory = 'contact';
  readonly executionMode: ExecutionMode = 'browser';

  canConvert(sourceFormat: string, targetFormat: string): boolean {
    const src = sourceFormat.toLowerCase();
    const tgt = targetFormat.toLowerCase();
    const available = SUPPORTED_OUTPUTS_MAP[src];
    if (!available) return false;
    return available.some(out => out.format === tgt);
  }

  getSupportedOutputs(sourceFormat: string): FormatDescriptor[] {
    const src = sourceFormat.toLowerCase();
    return SUPPORTED_OUTPUTS_MAP[src] || [];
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

    if (abortSignal?.aborted) {
      throw new Error('Conversion cancelled by user.');
    }

    onProgress?.(15, 'Reading contact data...');
    const rawText = await file.text();

    if (abortSignal?.aborted) {
      throw new Error('Conversion cancelled by user.');
    }

    onProgress?.(45, 'Parsing contact records...');

    let convertedText = '';

    if (src === 'vcf' && tgt === 'csv') {
      const delimiter = options?.csvDelimiter || ',';
      convertedText = this.convertVcfToCsv(rawText, delimiter);
    } else if (src === 'vcf' && tgt === 'json') {
      convertedText = this.convertVcfToJson(rawText);
    } else if (src === 'csv' && tgt === 'vcf') {
      convertedText = this.convertCsvToVcf(rawText);
    } else {
      throw new Error(`Unsupported contact conversion direction: ${sourceFormat} to ${targetFormat}`);
    }

    if (abortSignal?.aborted) {
      throw new Error('Conversion cancelled by user.');
    }

    onProgress?.(85, 'Validating output format...');

    const targetMime = tgt === 'csv'
      ? 'text/csv;charset=utf-8'
      : tgt === 'json'
        ? 'application/json;charset=utf-8'
        : 'text/vcard;charset=utf-8';
    const outputBlob = new Blob([convertedText], { type: targetMime });

    onProgress?.(100, 'Contact conversion complete!');

    const baseName = this.extractBaseName(file.name);
    const outputExtension = tgt;
    const outputFileName = `${baseName}.${outputExtension}`;

    return {
      success: true,
      blob: outputBlob,
      outputFormat: tgt,
      outputExtension,
      outputFileName,
      outputSize: outputBlob.size,
      durationMs: Math.round(performance.now() - startTime)
    };
  }

  private convertVcfToCsv(vcfText: string, delimiter: string = ','): string {
    const contacts = this.parseVcfContacts(vcfText);
    if (contacts.length === 0) {
      throw new Error('No valid vCard contact records found in the uploaded VCF file.');
    }

    const headers = [
      'Name', 'Email', 'Email Types', 'Phone', 'Phone Types',
      'Title', 'Organization', 'Address', 'Birthday', 'URL', 'Categories', 'Notes', 'Has Photo'
    ];

    const escapeCsv = (val: string) => {
      if (!val) return '';
      if (val.includes(delimiter) || val.includes('"') || val.includes('\n') || val.includes('\r')) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    };

    const csvRows = [headers.join(delimiter)];

    contacts.forEach((c, idx) => {
      const contactNum = idx + 1;
      const resolvedName = this.resolveVcfContactName(c);
      const emailValues = c.emails.map(e => e.value).join('; ');
      const emailTypes = this.joinVcfTypes(c.emails);
      const phoneValues = c.phones.map(p => p.value).join('; ');
      const phoneTypes = this.joinVcfTypes(c.phones);
      const title = c.titles.join('; ');
      const org = c.org ? [c.org.organization, ...c.org.units].filter(Boolean).join(' / ') : '';
      const address = c.adrs
        .map(a => [a.poBox, a.extended, a.street, a.city, a.region, a.postalCode, a.country].filter(Boolean).join(', '))
        .filter(Boolean)
        .join('; ');
      const birthday = c.bday;
      const url = c.urls.map(u => u.value).join('; ');
      const categories = c.categories.join(', ');
      const notes = c.notes.join('\n');
      const hasPhoto = c.photo?.has_data ? 'TRUE' : 'FALSE';

      for (const dropped of c.csvDroppedProperties) {
        const label = resolvedName || `Contact #${contactNum}`;
        console.warn(`Contact #${contactNum} (${label}): dropped property '${dropped}' not supported in CSV.`);
      }

      const row = [
        resolvedName, emailValues, emailTypes, phoneValues, phoneTypes,
        title, org, address, birthday, url, categories, notes, hasPhoto
      ].map(escapeCsv);
      csvRows.push(row.join(delimiter));
    });

    return csvRows.join('\n') + '\n';
  }

  private convertVcfToJson(vcfText: string): string {
    const contacts = this.parseVcfContacts(vcfText);
    if (contacts.length === 0) {
      throw new Error('No valid vCard contact records found in the uploaded VCF file.');
    }

    const out = contacts.map(c => {
      const obj: Record<string, unknown> = {};
      if (c.version) obj['version'] = c.version;
      obj['fn'] = this.resolveVcfContactName(c);
      if (c.n) obj['n'] = c.n;
      if (c.emails.length > 0) obj['emails'] = c.emails;
      if (c.phones.length > 0) obj['phones'] = c.phones;
      if (c.titles.length === 1) obj['title'] = c.titles[0];
      else if (c.titles.length > 1) obj['title'] = c.titles;
      if (c.org) obj['org'] = c.org;
      if (c.adrs.length > 0) obj['adr'] = c.adrs;
      if (c.bday) obj['bday'] = c.bday;
      if (c.rev) obj['rev'] = c.rev;
      if (c.anniversary) obj['anniversary'] = c.anniversary;
      if (c.uid) obj['uid'] = c.uid;
      if (c.urls.length > 0) obj['urls'] = c.urls;
      if (c.categories.length > 0) obj['categories'] = c.categories;
      if (c.geoLat !== undefined && c.geoLon !== undefined) {
        obj['geo'] = { latitude: c.geoLat, longitude: c.geoLon };
      } else if (c.geoRaw) {
        obj['geo'] = { raw: c.geoRaw };
      }
      if (c.tz) obj['tz'] = c.tz;
      if (c.notes.length > 0) obj['note'] = c.notes.join('\n');
      if (c.photo) obj['photo'] = c.photo;
      for (const [key, vals] of Object.entries(c.extraProps)) {
        if (vals.length === 1 && !vals[0].type) {
          obj[key] = vals[0].value;
        } else {
          obj[key] = vals.map(v => (v.type ? { type: v.type, value: v.value } : { value: v.value }));
        }
      }
      return obj;
    });

    return JSON.stringify(out, null, 2) + '\n';
  }

  private parseVcfContacts(vcfText: string): VcfContactRecord[] {
    const normalized = vcfText.replace(/^\uFEFF+/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const rawLines = normalized.split('\n');
    const unfolded: string[] = [];

    for (const line of rawLines) {
      if (unfolded.length > 0 && line.length > 0 && (line[0] === ' ' || line[0] === '\t')) {
        unfolded[unfolded.length - 1] += line.slice(1);
      } else if (
        unfolded.length > 0 &&
        this.isQpSoftBreakContinuation(unfolded[unfolded.length - 1], line)
      ) {
        const prev = unfolded[unfolded.length - 1];
        unfolded[unfolded.length - 1] = prev.slice(0, -1) + line;
      } else {
        unfolded.push(line);
      }
    }

    const contacts: VcfContactRecord[] = [];
    let current: VcfContactRecord | null = null;
    let groupRefs = new Map<string, VcfTypedValue[]>();
    let groupLabels = new Map<string, string>();

    for (const line of unfolded) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed.toUpperCase() === 'BEGIN:VCARD') {
        current = {
          fn: '', emails: [], phones: [], titles: [], adrs: [],
          bday: '', rev: '', anniversary: '', uid: '', urls: [], categories: [],
          geoRaw: '', tz: '', notes: [], extraProps: {},
          csvDroppedProperties: [], hasAnyProperty: false
        };
        groupRefs = new Map();
        groupLabels = new Map();
        continue;
      }
      if (trimmed.toUpperCase() === 'END:VCARD') {
        if (current && current.hasAnyProperty) {
          for (const [grp, label] of groupLabels.entries()) {
            for (const tv of groupRefs.get(grp) || []) {
              if (!tv.type) tv.type = label;
            }
          }
          contacts.push(current);
        }
        current = null;
        groupRefs = new Map();
        groupLabels = new Map();
        continue;
      }
      if (!current) continue;

      const colonIdx = this.findFirstUnquotedColon(line);
      if (colonIdx <= 0) continue;

      const left = line.slice(0, colonIdx).trim();
      const rawValue = line.slice(colonIdx + 1);
      const leftParts = left.split(';');
      const rawProp = leftParts[0].trim();
      const dotIdx = rawProp.lastIndexOf('.');
      const groupName = dotIdx >= 0 ? rawProp.slice(0, dotIdx).trim().toLowerCase() : '';
      const propName = (dotIdx >= 0 ? rawProp.slice(dotIdx + 1) : rawProp).toUpperCase();

      let isQp = false;
      let isBase64 = false;
      let charset = 'utf-8';
      const params: string[] = [];
      for (let i = 1; i < leftParts.length; i++) {
        const param = leftParts[i].trim();
        if (!param) continue;
        params.push(param);
        const upper = param.toUpperCase();
        if (upper === 'QUOTED-PRINTABLE' || upper === 'ENCODING=QUOTED-PRINTABLE') {
          isQp = true;
        } else if (upper === 'BASE64' || upper === 'B' || upper === 'ENCODING=BASE64' || upper === 'ENCODING=B') {
          isBase64 = true;
        } else if (upper.startsWith('CHARSET=')) {
          charset = param.slice(8).replace(/"/g, '').trim().toLowerCase() || 'utf-8';
        }
      }

      if (propName === 'VERSION') {
        current.version = rawValue.trim();
        continue;
      }

      current.hasAnyProperty = true;
      const types = this.extractVcfParamTypes(propName, params);

      switch (propName) {
        case 'FN':
          current.fn = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          break;
        case 'N': {
          const comps = this.decodeVcfComponents(rawValue, ';', isQp, charset);
          current.n = {
            family: comps[0] || '',
            given: comps[1] || '',
            additional: comps[2] || '',
            prefix: comps[3] || '',
            suffix: comps[4] || ''
          };
          break;
        }
        case 'EMAIL': {
          let val = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          if (val.toLowerCase().startsWith('mailto:')) val = val.slice(7).trim();
          if (val) {
            const entry: VcfTypedValue = types ? { type: types, value: val } : { value: val } as VcfTypedValue;
            current.emails.push(entry);
            if (groupName) {
              const arr = groupRefs.get(groupName) || [];
              arr.push(entry);
              groupRefs.set(groupName, arr);
            }
          }
          break;
        }
        case 'TEL': {
          let val = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          if (val.toLowerCase().startsWith('tel:')) val = val.slice(4).trim();
          if (val) {
            const entry: VcfTypedValue = types ? { type: types, value: val } : { value: val } as VcfTypedValue;
            current.phones.push(entry);
            if (groupName) {
              const arr = groupRefs.get(groupName) || [];
              arr.push(entry);
              groupRefs.set(groupName, arr);
            }
          }
          break;
        }
        case 'TITLE': {
          const val = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          if (val) current.titles.push(val);
          break;
        }
        case 'ORG': {
          const nonEmpty = this.decodeVcfComponents(rawValue, ';', isQp, charset).filter(Boolean);
          if (nonEmpty.length > 0) {
            current.org = { organization: nonEmpty[0], units: nonEmpty.slice(1) };
          }
          break;
        }
        case 'ADR': {
          const comps = this.decodeVcfComponents(rawValue, ';', isQp, charset);
          const adr: VcfAdrParts = {
            ...(types ? { type: types } : {} as any),
            poBox: comps[0] || '',
            extended: comps[1] || '',
            street: comps[2] || '',
            city: comps[3] || '',
            region: comps[4] || '',
            postalCode: comps[5] || '',
            country: comps[6] || ''
          };
          if (adr.poBox || adr.extended || adr.street || adr.city || adr.region || adr.postalCode || adr.country) {
            current.adrs.push(adr);
          }
          break;
        }
        case 'BDAY':
          current.bday = this.normalizeVcardIsoDate(this.decodeVcfScalar(rawValue.trim(), isQp, charset));
          break;
        case 'REV':
          current.rev = this.normalizeVcardIsoDate(this.decodeVcfScalar(rawValue.trim(), isQp, charset));
          current.csvDroppedProperties.push('REV');
          break;
        case 'ANNIVERSARY':
          current.anniversary = this.normalizeVcardIsoDate(this.decodeVcfScalar(rawValue.trim(), isQp, charset));
          current.csvDroppedProperties.push('ANNIVERSARY');
          break;
        case 'UID':
          current.uid = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          current.csvDroppedProperties.push('UID');
          break;
        case 'URL': {
          const val = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          if (val) {
            const entry: VcfTypedValue = types ? { type: types, value: val } : { value: val } as VcfTypedValue;
            current.urls.push(entry);
            if (groupName) {
              const arr = groupRefs.get(groupName) || [];
              arr.push(entry);
              groupRefs.set(groupName, arr);
            }
          }
          break;
        }
        case 'X-ABLABEL': {
          const cleaned = this.cleanAppleVcfLabel(this.decodeVcfScalar(rawValue.trim(), isQp, charset));
          if (groupName && cleaned) {
            groupLabels.set(groupName, cleaned);
          } else if (cleaned) {
            if (!current.extraProps['x-ablabel']) current.extraProps['x-ablabel'] = [];
            current.extraProps['x-ablabel'].push({ type: types, value: cleaned });
            current.csvDroppedProperties.push('X-ABLABEL');
          }
          break;
        }
        case 'CATEGORIES':
          for (const cat of this.decodeVcfComponents(rawValue, ',', isQp, charset)) {
            if (cat) current.categories.push(cat);
          }
          break;
        case 'GEO': {
          const val = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          current.geoRaw = val;
          const coordText = val.toLowerCase().startsWith('geo:') ? val.slice(4) : val;
          const parts = coordText.includes(';') ? coordText.split(';') : coordText.split(',');
          if (parts.length === 2) {
            const lat = Number(parts[0].trim());
            const lon = Number(parts[1].trim());
            if (!Number.isNaN(lat) && !Number.isNaN(lon)) {
              current.geoLat = lat;
              current.geoLon = lon;
            }
          }
          current.csvDroppedProperties.push('GEO');
          break;
        }
        case 'TZ':
          current.tz = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          current.csvDroppedProperties.push('TZ');
          break;
        case 'NOTE': {
          const val = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          if (val) current.notes.push(val);
          break;
        }
        case 'PHOTO': {
          const trimmedVal = rawValue.trim();
          const enc = isBase64 || trimmedVal.toLowerCase().includes(';base64,') ? 'base64' : 'uri';
          const imgType = this.resolvePhotoType(params, trimmedVal);
          const hasData = trimmedVal.length > 0;
          current.photo = { encoding: enc, type: imgType, has_data: hasData };
          if (hasData) current.csvDroppedProperties.push('PHOTO (base64 data omitted)');
          break;
        }
        default: {
          const val = this.decodeVcfScalar(rawValue.trim(), isQp, charset);
          if (val) {
            const k = propName.toLowerCase();
            if (!current.extraProps[k]) current.extraProps[k] = [];
            current.extraProps[k].push({ type: types, value: val });
            current.csvDroppedProperties.push(propName);
          }
          break;
        }
      }
    }

    return contacts;
  }

  private resolveVcfContactName(c: VcfContactRecord): string {
    if (c.fn.trim()) return c.fn;
    if (c.n) {
      return [c.n.prefix, c.n.given, c.n.additional, c.n.family, c.n.suffix]
        .filter(s => s && s.trim().length > 0)
        .join(' ')
        .trim();
    }
    return '';
  }

  private joinVcfTypes(items: VcfTypedValue[]): string {
    const anyTyped = items.some(v => Boolean(v.type));
    if (!anyTyped) return '';
    return items.map(v => v.type || '').join('; ');
  }

  private isQpSoftBreakContinuation(prev: string, current: string): boolean {
    if (!prev.endsWith('=')) return false;
    const colon = this.findFirstUnquotedColon(prev);
    if (colon <= 0) return false;
    if (!prev.slice(0, colon).toUpperCase().includes('QUOTED-PRINTABLE')) return false;
    const curUpper = current.trim().toUpperCase();
    return curUpper !== 'END:VCARD' && curUpper !== 'BEGIN:VCARD';
  }

  private findFirstUnquotedColon(line: string): number {
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '"') inQuotes = !inQuotes;
      else if (line[i] === ':' && !inQuotes) return i;
    }
    return -1;
  }

  private decodeVcfComponents(raw: string, delim: string, isQp: boolean, charset: string): string[] {
    const parts: string[] = [];
    let cur = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === '\\' && i + 1 < raw.length) {
        cur += ch + raw[i + 1];
        i++;
      } else if (ch === delim) {
        parts.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    parts.push(cur);
    return parts.map(p => this.decodeVcfScalar(p.trim(), isQp, charset));
  }

  private decodeVcfScalar(raw: string, isQp: boolean, charset: string): string {
    const s = isQp ? this.decodeQuotedPrintable(raw, charset) : raw;
    return this.unescapeVCard(s);
  }

  private decodeQuotedPrintable(input: string, charset: string): string {
    if (!input.includes('=')) return input;
    const bytes: number[] = [];
    const encoder = new TextEncoder();
    for (let i = 0; i < input.length; i++) {
      const ch = input[i];
      if (ch === '=') {
        if (i + 2 < input.length && /^[0-9A-Fa-f]{2}$/.test(input.slice(i + 1, i + 3))) {
          bytes.push(parseInt(input.slice(i + 1, i + 3), 16));
          i += 2;
        } else if (i + 1 < input.length && (input[i + 1] === '\r' || input[i + 1] === '\n')) {
          continue;
        } else if (i === input.length - 1) {
          continue;
        } else {
          bytes.push(0x3d);
        }
      } else if (ch.charCodeAt(0) < 0x80) {
        bytes.push(ch.charCodeAt(0));
      } else {
        for (const b of encoder.encode(ch)) bytes.push(b);
      }
    }
    try {
      return new TextDecoder(charset).decode(new Uint8Array(bytes));
    } catch {
      return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
    }
  }

  private cleanAppleVcfLabel(raw: string): string {
    const t = (raw || '').trim();
    const m = t.match(/^_\$!<(.+?)>!\$_$/);
    return m ? m[1].trim() : t;
  }

  private extractVcfParamTypes(propName: string, params: string[]): string {
    const isPhoto = propName === 'PHOTO';
    const ignored = new Set(['INTERNET', 'VOICE', 'PREF', 'UTF-8', 'ISO-8859-1', 'QUOTED-PRINTABLE', 'BASE64', '8BIT', '7BIT', 'BINARY', 'B']);
    const specific: string[] = [];
    const pushUnique = (val: string) => { if (val && !specific.includes(val)) specific.push(val); };

    for (const param of params) {
      const upper = param.toUpperCase();
      if (upper.startsWith('TYPE=')) {
        for (const rawTok of param.slice(5).replace(/"/g, '').split(',')) {
          const clean = this.cleanAppleVcfLabel(rawTok);
          if (!clean) continue;
          const tUpper = clean.toUpperCase();
          if (ignored.has(tUpper)) continue;
          const wasApple = clean !== rawTok.trim();
          pushUnique(wasApple ? clean : (isPhoto ? tUpper : clean.toLowerCase()));
        }
      } else if (!param.includes('=')) {
        const clean = this.cleanAppleVcfLabel(param);
        const cUpper = clean.toUpperCase();
        if (clean && !ignored.has(cUpper)) {
          const wasApple = clean !== param.trim();
          pushUnique(wasApple ? clean : (isPhoto ? cUpper : clean.toLowerCase()));
        }
      }
    }
    return specific.join(',');
  }

  private resolvePhotoType(params: string[], rawValue: string): string {
    for (const p of params) {
      const u = p.toUpperCase();
      if (u.startsWith('MEDIATYPE=')) {
        const media = u.slice(10).replace(/"/g, '').trim();
        const slash = media.indexOf('/');
        return (slash >= 0 ? media.slice(slash + 1) : media).toUpperCase();
      }
    }
    const pType = this.extractVcfParamTypes('PHOTO', params);
    if (pType) return pType.split(',')[0].toUpperCase();
    const lower = rawValue.toLowerCase();
    if (lower.startsWith('data:image/')) {
      const semi = lower.indexOf(';', 11);
      const comma = lower.indexOf(',', 11);
      const end = semi >= 0 ? semi : comma;
      if (end > 11) return rawValue.slice(11, end).toUpperCase();
    }
    return 'UNKNOWN';
  }

  private normalizeVcardIsoDate(raw: string): string {
    const t = raw.trim();
    if (!t) return '';
    const d = t.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (d) return `${d[1]}-${d[2]}-${d[3]}`;
    const dt = t.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z|[+-]\d{2}:?\d{2})?$/);
    if (dt) {
      let tz = dt[7] || '';
      if (tz.length === 5 && !tz.includes(':')) tz = `${tz.slice(0, 3)}:${tz.slice(3)}`;
      return `${dt[1]}-${dt[2]}-${dt[3]}T${dt[4]}:${dt[5]}:${dt[6]}${tz}`;
    }
    if (/^--\d{4}$/.test(t)) return `--${t.slice(2, 4)}-${t.slice(4, 6)}`;
    return t;
  }

  private convertCsvToVcf(csvText: string): string {
    const lines = this.parseCsvLines(csvText);
    if (lines.length < 2) {
      throw new Error('CSV file must contain at least a header row and one contact row.');
    }

    const headers = lines[0].map(h => h.trim().toLowerCase());

    const idxFullName = headers.findIndex(h => h.includes('full name') || h === 'name');
    const idxFirstName = headers.findIndex(h => h.includes('first name') || h === 'firstname' || h === 'given name');
    const idxLastName = headers.findIndex(h => h.includes('last name') || h === 'lastname' || h === 'family name' || h === 'surname');
    const idxPhone = headers.findIndex(h => h.includes('phone') || h.includes('mobile') || h.includes('cell') || h === 'tel');
    const idxEmail = headers.findIndex(h => h.includes('email') || h === 'mail');
    const idxOrg = headers.findIndex(h => h.includes('organization') || h.includes('company') || h.includes('org'));
    const idxTitle = headers.findIndex(h => h.includes('title') || h.includes('job') || h.includes('role'));
    const idxStreet = headers.findIndex(h => h.includes('street') || h.includes('address'));
    const idxCity = headers.findIndex(h => h.includes('city'));
    const idxState = headers.findIndex(h => h.includes('state') || h.includes('region') || h.includes('province'));
    const idxPostal = headers.findIndex(h => h.includes('postal') || h.includes('zip'));
    const idxCountry = headers.findIndex(h => h.includes('country'));
    const idxNotes = headers.findIndex(h => h.includes('note') || h.includes('comment') || h.includes('description'));

    const vcards: string[] = [];

    for (let r = 1; r < lines.length; r++) {
      const row = lines[r];
      if (row.length === 0 || row.every(cell => !cell.trim())) continue;

      let fullName = idxFullName !== -1 ? (row[idxFullName] || '').trim() : '';
      const firstName = idxFirstName !== -1 ? (row[idxFirstName] || '').trim() : '';
      const lastName = idxLastName !== -1 ? (row[idxLastName] || '').trim() : '';
      const phone = idxPhone !== -1 ? (row[idxPhone] || '').trim() : '';
      const email = idxEmail !== -1 ? (row[idxEmail] || '').trim() : '';
      const org = idxOrg !== -1 ? (row[idxOrg] || '').trim() : '';
      const title = idxTitle !== -1 ? (row[idxTitle] || '').trim() : '';
      const street = idxStreet !== -1 ? (row[idxStreet] || '').trim() : '';
      const city = idxCity !== -1 ? (row[idxCity] || '').trim() : '';
      const state = idxState !== -1 ? (row[idxState] || '').trim() : '';
      const postal = idxPostal !== -1 ? (row[idxPostal] || '').trim() : '';
      const country = idxCountry !== -1 ? (row[idxCountry] || '').trim() : '';
      const notes = idxNotes !== -1 ? (row[idxNotes] || '').trim() : '';

      if (!fullName && (firstName || lastName)) {
        fullName = `${firstName} ${lastName}`.trim();
      }

      if (!fullName && !phone && !email) continue;

      const vcfBlock: string[] = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${this.escapeVCard(fullName || 'Unnamed Contact')}`,
        `N:${this.escapeVCard(lastName)};${this.escapeVCard(firstName)};;;`
      ];

      if (phone) {
        // Can be semicolon separated phone numbers
        const phones = phone.split(';').map(p => p.trim()).filter(Boolean);
        for (const p of phones) {
          vcfBlock.push(`TEL;TYPE=CELL:${p}`);
        }
      }

      if (email) {
        const emails = email.split(';').map(e => e.trim()).filter(Boolean);
        for (const e of emails) {
          vcfBlock.push(`EMAIL;TYPE=INTERNET:${e}`);
        }
      }

      if (org) {
        vcfBlock.push(`ORG:${this.escapeVCard(org)}`);
      }

      if (title) {
        vcfBlock.push(`TITLE:${this.escapeVCard(title)}`);
      }

      if (street || city || state || postal || country) {
        vcfBlock.push(`ADR;TYPE=HOME:;;${this.escapeVCard(street)};${this.escapeVCard(city)};${this.escapeVCard(state)};${this.escapeVCard(postal)};${this.escapeVCard(country)}`);
      }

      if (notes) {
        vcfBlock.push(`NOTE:${this.escapeVCard(notes)}`);
      }

      vcfBlock.push('END:VCARD');
      vcards.push(vcfBlock.join('\r\n'));
    }

    if (vcards.length === 0) {
      throw new Error('No valid contact entries found in CSV file.');
    }

    return vcards.join('\r\n') + '\r\n';
  }

  private parseCsvLines(csvText: string): string[][] {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentCell = '';
    let insideQuotes = false;

    // Detect delimiter from first row (comma or semicolon)
    const firstLine = csvText.split(/\r?\n/)[0] || '';
    const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';

    for (let i = 0; i < csvText.length; i++) {
      const char = csvText[i];
      const nextChar = csvText[i + 1];

      if (insideQuotes) {
        if (char === '"') {
          if (nextChar === '"') {
            currentCell += '"';
            i++; // Skip escaped quote
          } else {
            insideQuotes = false;
          }
        } else {
          currentCell += char;
        }
      } else {
        if (char === '"') {
          insideQuotes = true;
        } else if (char === delimiter) {
          currentRow.push(currentCell.trim());
          currentCell = '';
        } else if (char === '\n' || char === '\r') {
          if (char === '\r' && nextChar === '\n') {
            i++;
          }
          currentRow.push(currentCell.trim());
          currentCell = '';
          if (currentRow.length > 0 && currentRow.some(c => c.length > 0)) {
            rows.push(currentRow);
          }
          currentRow = [];
        } else {
          currentCell += char;
        }
      }
    }

    if (currentCell.length > 0 || currentRow.length > 0) {
      currentRow.push(currentCell.trim());
      if (currentRow.some(c => c.length > 0)) {
        rows.push(currentRow);
      }
    }

    return rows;
  }

  private escapeVCard(val: string): string {
    return val
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\n/g, '\\n');
  }

  private unescapeVCard(val: string): string {
    if (!val.includes('\\')) return val;
    let out = '';
    for (let i = 0; i < val.length; i++) {
      const ch = val[i];
      if (ch === '\\' && i + 1 < val.length) {
        const next = val[i + 1];
        if (next === 'n' || next === 'N') out += '\n';
        else out += next;
        i++;
      } else {
        out += ch;
      }
    }
    return out;
  }

  private extractBaseName(filename: string): string {
    const lastDot = filename.lastIndexOf('.');
    if (lastDot === -1) return filename;
    return filename.substring(0, lastDot);
  }
}

