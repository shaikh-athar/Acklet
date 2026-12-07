// apps/tool-photo-metadata/src/engine/xmp-iptc.parser.ts
import {
  GpsCoordinates,
  MetadataGroup,
  MetadataTag,
} from './metadata.models';
import {
  buildOpenStreetMapUrl,
  bytesMatchAscii,
  concatUint8Arrays,
  decodeUtf8,
  formatDms,
  readUint16BE,
  readUint32BE,
  writeUint32BE,
} from './binary-reader.util';

interface XmpTagDescriptor {
  label: string;
  group: MetadataGroup;
  isLocation?: boolean;
  isDeviceSerial?: boolean;
}

const XMP_KNOWN_TAGS: Record<string, XmpTagDescriptor> = {
  'tiff:Make': { label: 'Camera make (XMP)', group: 'Camera & Device' },
  'tiff:Model': { label: 'Camera model (XMP)', group: 'Camera & Device' },
  'aux:Lens': { label: 'Lens (XMP)', group: 'Camera & Device' },
  'aux:LensInfo': { label: 'Lens info (XMP)', group: 'Camera & Device' },
  'aux:SerialNumber': { label: 'Device serial number (XMP)', group: 'Camera & Device', isDeviceSerial: true },
  'exifEX:BodySerialNumber': { label: 'Device serial number (XMP)', group: 'Camera & Device', isDeviceSerial: true },
  'exifEX:LensSerialNumber': { label: 'Lens serial number (XMP)', group: 'Camera & Device', isDeviceSerial: true },
  'exifEX:LensMake': { label: 'Lens make (XMP)', group: 'Camera & Device' },
  'exifEX:LensModel': { label: 'Lens model (XMP)', group: 'Camera & Device' },
  'dc:creator': { label: 'Creator (XMP)', group: 'Camera & Device' },
  'dc:rights': { label: 'Copyright (XMP)', group: 'Camera & Device' },

  'exif:ExposureTime': { label: 'Shutter speed (XMP)', group: 'Exposure' },
  'exif:FNumber': { label: 'Aperture (XMP)', group: 'Exposure' },
  'exif:ISOSpeedRatings': { label: 'ISO sensitivity (XMP)', group: 'Exposure' },
  'exif:FocalLength': { label: 'Focal length (XMP)', group: 'Exposure' },
  'exif:ExposureBiasValue': { label: 'Exposure bias (XMP)', group: 'Exposure' },

  'exif:DateTimeOriginal': { label: 'Date taken (XMP)', group: 'Date & Time' },
  'xmp:CreateDate': { label: 'Date created (XMP)', group: 'Date & Time' },
  'xmp:ModifyDate': { label: 'Date modified (XMP)', group: 'Date & Time' },
  'xmp:MetadataDate': { label: 'Metadata date (XMP)', group: 'Date & Time' },
  'photoshop:DateCreated': { label: 'Date created (Photoshop XMP)', group: 'Date & Time' },

  'tiff:Orientation': { label: 'Orientation (XMP)', group: 'Image Info' },
  'tiff:ImageWidth': { label: 'Image width (XMP)', group: 'Image Info' },
  'tiff:ImageLength': { label: 'Image height (XMP)', group: 'Image Info' },
  'exif:ColorSpace': { label: 'Color space (XMP)', group: 'Image Info' },
  'photoshop:ColorMode': { label: 'Color mode (XMP)', group: 'Image Info' },
  'photoshop:ICCProfile': { label: 'ICC profile name (XMP)', group: 'Image Info' },

  'exif:GPSLatitude': { label: 'Latitude (XMP)', group: 'Location', isLocation: true },
  'exif:GPSLongitude': { label: 'Longitude (XMP)', group: 'Location', isLocation: true },
  'exif:GPSAltitude': { label: 'Altitude (XMP)', group: 'Location', isLocation: true },
  'exif:GPSAltitudeRef': { label: 'Altitude reference (XMP)', group: 'Location', isLocation: true },
  'exif:GPSTimeStamp': { label: 'GPS timestamp (XMP)', group: 'Date & Time', isLocation: true },
  'exif:GPSVersionID': { label: 'GPS version (XMP)', group: 'Location', isLocation: true },
  'photoshop:City': { label: 'City (XMP)', group: 'Location', isLocation: true },
  'photoshop:State': { label: 'State / Province (XMP)', group: 'Location', isLocation: true },
  'photoshop:Country': { label: 'Country (XMP)', group: 'Location', isLocation: true },
  'Iptc4xmpCore:Location': { label: 'Sublocation (XMP)', group: 'Location', isLocation: true },
  'Iptc4xmpCore:CountryCode': { label: 'Country code (XMP)', group: 'Location', isLocation: true },

  'xmp:CreatorTool': { label: 'Creator software (XMP)', group: 'Software' },
  'tiff:Software': { label: 'Software (XMP)', group: 'Software' },

  'dc:title': { label: 'Title (XMP)', group: 'Other' },
  'dc:description': { label: 'Description (XMP)', group: 'Other' },
  'dc:subject': { label: 'Keywords (XMP)', group: 'Other' },
  'xmpMM:DocumentID': { label: 'Document ID (XMP)', group: 'Other' },
  'xmpMM:InstanceID': { label: 'Instance ID (XMP)', group: 'Other' },
  'xmpMM:OriginalDocumentID': { label: 'Original document ID (XMP)', group: 'Other' },
};

const XMP_IGNORED_PREFIXES = new Set(['xmlns', 'rdf', 'x', 'xml']);

export function parseXmpXml(xmpXml: string): {
  tags: MetadataTag[];
  gps: GpsCoordinates | null;
  hasDeviceSerial: boolean;
} {
  const tags: MetadataTag[] = [];
  const seen = new Set<string>();
  let hasDeviceSerial = false;
  let rawLat: string | undefined;
  let rawLon: string | undefined;
  let rawAlt: string | undefined;

  const pushTag = (qname: string, value: string) => {
    const cleanVal = decodeXmlEntities(value.replace(/\s+/g, ' ').trim());
    if (!cleanVal) return;

    const prefix = qname.includes(':') ? qname.split(':')[0] : '';
    if (XMP_IGNORED_PREFIXES.has(prefix) || qname === 'rdf:about') return;

    const desc = XMP_KNOWN_TAGS[qname];
    const isLocation =
      Boolean(desc?.isLocation) ||
      qname.startsWith('exif:GPS') ||
      qname.includes('Location') ||
      qname === 'photoshop:City' ||
      qname === 'photoshop:State' ||
      qname === 'photoshop:Country';

    const isSerial = Boolean(desc?.isDeviceSerial) || /SerialNumber/i.test(qname);
    if (isSerial) hasDeviceSerial = true;

    if (qname === 'exif:GPSLatitude') rawLat = cleanVal;
    if (qname === 'exif:GPSLongitude') rawLon = cleanVal;
    if (qname === 'exif:GPSAltitude') rawAlt = cleanVal;

    const id = `XMP:${qname}`;
    if (seen.has(id)) return;
    seen.add(id);

    tags.push({
      id,
      tagId: qname,
      label: desc?.label ?? humanizeXmpKey(qname),
      value: cleanVal,
      group: desc?.group ?? (isLocation ? 'Location' : 'Other'),
      source: 'XMP',
      isHiddenMetadata: true,
      isLocation,
      isDeviceSerial: isSerial,
    });
  };

  // 1. Extract attributes on <rdf:Description ...> and other elements
  const attrRe = /\b([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(xmpXml)) !== null) {
    pushTag(m[1], m[2] ?? m[3] ?? '');
  }

  // 2. Extract simple element values & rdf:Seq/rdf:Bag/rdf:Alt lists without letting
  //    outer wrapper elements (<x:xmpmeta>, <rdf:RDF>, <rdf:Description>) swallow children.
  const elemRe =
    /<(?!\/)(?!(?:xmlns|rdf|x|xml):)([a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+)(?:\s+(?:[^>"']|"[^"]*"|'[^']*')*)?(?<!\/)>([\s\S]*?)<\/\1>/g;
  while ((m = elemRe.exec(xmpXml)) !== null) {
    const qname = m[1];
    const body = m[2];
    const prefix = qname.split(':')[0];
    if (XMP_IGNORED_PREFIXES.has(prefix)) continue;

    if (body.includes('<rdf:li')) {
      const items: string[] = [];
      const liRe = /<rdf:li(?:\s[^>]*)?>([\s\S]*?)<\/rdf:li>/g;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRe.exec(body)) !== null) {
        const text = liMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (text) items.push(text);
      }
      if (items.length > 0) {
        pushTag(qname, items.join(', '));
      }
    } else {
      const stripped = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (stripped) {
        pushTag(qname, stripped);
      }
    }
  }

  let gps: GpsCoordinates | null = null;
  if (rawLat && rawLon) {
    const lat = parseXmpCoordinate(rawLat);
    const lon = parseXmpCoordinate(rawLon);
    if (lat !== null && lon !== null) {
      const alt = rawAlt ? parseFloat(rawAlt) : undefined;
      gps = {
        latitude: Math.round(lat * 1_000_000) / 1_000_000,
        longitude: Math.round(lon * 1_000_000) / 1_000_000,
        altitude: alt !== undefined && Number.isFinite(alt) ? Math.round(alt * 100) / 100 : undefined,
        latitudeDms: formatDms(lat, true),
        longitudeDms: formatDms(lon, false),
        openStreetMapUrl: buildOpenStreetMapUrl(lat, lon),
      };
    }
  }

  return { tags, gps, hasDeviceSerial };
}

/**
 * Strips GPS and location properties from an XMP XML packet while preserving other XMP fields.
 */
export function stripLocationFromXmp(xmpXml: string): string {
  let cleaned = xmpXml;

  // Remove GPS & location XML elements
  const locationElements = [
    'exif:GPS[A-Za-z0-9_]*',
    'photoshop:City',
    'photoshop:State',
    'photoshop:Country',
    'Iptc4xmpCore:Location',
    'Iptc4xmpCore:CountryCode',
    'Iptc4xmpExt:LocationShown',
    'Iptc4xmpExt:LocationCreated',
  ];

  for (const pattern of locationElements) {
    const elemRe = new RegExp(`<(${pattern})(?:\\s[^>]*)?>[\\s\\S]*?<\\/\\1>\\s*`, 'g');
    cleaned = cleaned.replace(elemRe, '');
    const selfCloseRe = new RegExp(`<(${pattern})(?:\\s[^>]*)?\\/>\\s*`, 'g');
    cleaned = cleaned.replace(selfCloseRe, '');
    const attrRe = new RegExp(`\\s+${pattern}\\s*=\\s*(?:"[^"]*"|'[^']*')`, 'g');
    cleaned = cleaned.replace(attrRe, '');
  }

  return cleaned;
}

function parseXmpCoordinate(raw: string): number | null {
  const trimmed = raw.trim();
  // Format 1: decimal number e.g. 37.7749 or -122.4194
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    const val = parseFloat(trimmed);
    return Number.isFinite(val) ? val : null;
  }

  // Format 2: EXIF XMP format e.g. "37,46.4900N" or "37,46,29.4N"
  const match = trimmed.match(/^(\d+),(\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?([NSEW])$/i);
  if (!match) return null;

  const deg = parseFloat(match[1]);
  const min = parseFloat(match[2]);
  const sec = match[3] ? parseFloat(match[3]) : 0;
  const hemi = match[4].toUpperCase();
  let val = deg + min / 60 + sec / 3600;
  if (hemi === 'S' || hemi === 'W') val = -val;
  return Number.isFinite(val) ? val : null;
}

function humanizeXmpKey(qname: string): string {
  const local = qname.includes(':') ? qname.split(':')[1] : qname;
  const spaced = local.replace(/([a-z])([A-Z])/g, '$1 $2');
  return `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)} (XMP)`;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

// ═══════════════════════════════════════════════════════════════════════════
// IPTC-IIM (JPEG APP13 / Photoshop 8BIM Resource 0x0404)
// ═══════════════════════════════════════════════════════════════════════════

interface IptcDescriptor {
  key: string;
  label: string;
  group: MetadataGroup;
  isLocation?: boolean;
}

const IPTC_RECORD2_TAGS: Record<number, IptcDescriptor> = {
  5: { key: 'ObjectName', label: 'Title (IPTC)', group: 'Other' },
  25: { key: 'Keywords', label: 'Keywords (IPTC)', group: 'Other' },
  27: { key: 'ContentLocationCode', label: 'Location code (IPTC)', group: 'Location', isLocation: true },
  28: { key: 'ContentLocationName', label: 'Location name (IPTC)', group: 'Location', isLocation: true },
  55: { key: 'DateCreated', label: 'Date created (IPTC)', group: 'Date & Time' },
  60: { key: 'TimeCreated', label: 'Time created (IPTC)', group: 'Date & Time' },
  80: { key: 'Byline', label: 'Creator / Photographer (IPTC)', group: 'Camera & Device' },
  85: { key: 'BylineTitle', label: 'Creator title (IPTC)', group: 'Camera & Device' },
  90: { key: 'City', label: 'City (IPTC)', group: 'Location', isLocation: true },
  92: { key: 'Sublocation', label: 'Sublocation (IPTC)', group: 'Location', isLocation: true },
  95: { key: 'ProvinceState', label: 'State / Province (IPTC)', group: 'Location', isLocation: true },
  100: { key: 'CountryCode', label: 'Country code (IPTC)', group: 'Location', isLocation: true },
  101: { key: 'CountryName', label: 'Country (IPTC)', group: 'Location', isLocation: true },
  105: { key: 'Headline', label: 'Headline (IPTC)', group: 'Other' },
  110: { key: 'Credit', label: 'Credit (IPTC)', group: 'Other' },
  115: { key: 'Source', label: 'Source (IPTC)', group: 'Other' },
  116: { key: 'CopyrightNotice', label: 'Copyright notice (IPTC)', group: 'Camera & Device' },
  120: { key: 'CaptionAbstract', label: 'Caption / Description (IPTC)', group: 'Other' },
};

const IPTC_LOCATION_DATASETS = new Set([27, 28, 90, 92, 95, 100, 101]);

export function parseIptcApp13(app13Payload: Uint8Array): { tags: MetadataTag[]; hasIptc: boolean } {
  const tags: MetadataTag[] = [];
  let hasIptc = false;

  // Photoshop 3.0 header: "Photoshop 3.0\0"
  let offset = 0;
  if (bytesMatchAscii(app13Payload, 0, 'Photoshop 3.0\0')) {
    offset = 14;
  }

  while (offset + 12 <= app13Payload.length) {
    if (!bytesMatchAscii(app13Payload, offset, '8BIM')) break;
    const resourceId = readUint16BE(app13Payload, offset + 4);
    const nameLen = app13Payload[offset + 6];
    const nameBlockLen = 1 + nameLen + ((1 + nameLen) % 2); // Padded to even
    const sizeOff = offset + 6 + nameBlockLen;
    if (sizeOff + 4 > app13Payload.length) break;

    const dataSize = readUint32BE(app13Payload, sizeOff);
    const dataStart = sizeOff + 4;
    const dataEnd = Math.min(app13Payload.length, dataStart + dataSize);

    if (resourceId === 0x0404) {
      hasIptc = true;
      parseIptcDatasets(app13Payload.subarray(dataStart, dataEnd), tags);
    }

    offset = dataStart + dataSize + (dataSize % 2);
  }

  return { tags, hasIptc };
}

function parseIptcDatasets(iptcBytes: Uint8Array, outTags: MetadataTag[]): void {
  let pos = 0;
  const multiValues = new Map<string, string[]>();

  while (pos + 5 <= iptcBytes.length) {
    if (iptcBytes[pos] !== 0x1c) {
      pos++;
      continue;
    }
    const record = iptcBytes[pos + 1];
    const dataset = iptcBytes[pos + 2];
    const len = readUint16BE(iptcBytes, pos + 3);
    const start = pos + 5;
    const end = Math.min(iptcBytes.length, start + len);
    pos = end;

    if (record !== 2 || len === 0) continue;
    const val = decodeUtf8(iptcBytes.subarray(start, end));
    if (!val) continue;

    const key = `${record}:${dataset}`;
    const list = multiValues.get(key) ?? [];
    list.push(val);
    multiValues.set(key, list);
  }

  for (const [key, values] of multiValues.entries()) {
    const dataset = Number(key.split(':')[1]);
    const meta = IPTC_RECORD2_TAGS[dataset];
    outTags.push({
      id: `IPTC:${key}`,
      tagId: meta ? `IPTC 2:${dataset} (${meta.key})` : `IPTC 2:${dataset}`,
      label: meta?.label ?? `IPTC field 2:${dataset}`,
      value: values.join(', '),
      group: meta?.group ?? 'Other',
      source: 'IPTC',
      isHiddenMetadata: true,
      isLocation: meta?.isLocation,
    });
  }
}

/**
 * Strips IPTC location datasets (City, Sublocation, State, Country, etc.) from JPEG APP13 payload.
 */
export function stripLocationFromApp13(app13Payload: Uint8Array): Uint8Array | null {
  if (!bytesMatchAscii(app13Payload, 0, 'Photoshop 3.0\0')) {
    return app13Payload;
  }

  const out: Uint8Array[] = [app13Payload.subarray(0, 14)];
  let offset = 14;
  let keptBlocks = 0;

  while (offset + 12 <= app13Payload.length) {
    if (!bytesMatchAscii(app13Payload, offset, '8BIM')) break;
    const resourceId = readUint16BE(app13Payload, offset + 4);
    const nameLen = app13Payload[offset + 6];
    const nameBlockLen = 1 + nameLen + ((1 + nameLen) % 2);
    const sizeOff = offset + 6 + nameBlockLen;
    if (sizeOff + 4 > app13Payload.length) break;

    const dataSize = readUint32BE(app13Payload, sizeOff);
    const dataStart = sizeOff + 4;
    const dataEnd = Math.min(app13Payload.length, dataStart + dataSize);
    const paddedBlockEnd = dataStart + dataSize + (dataSize % 2);

    if (resourceId === 0x0404) {
      const filteredIptc = filterIptcLocationDatasets(app13Payload.subarray(dataStart, dataEnd));
      if (filteredIptc.length > 0) {
        const headerSlice = app13Payload.slice(offset, sizeOff + 4);
        writeUint32BE(headerSlice, sizeOff - offset, filteredIptc.length);
        out.push(headerSlice, filteredIptc);
        if (filteredIptc.length % 2 === 1) {
          out.push(new Uint8Array([0]));
        }
        keptBlocks++;
      }
    } else {
      out.push(app13Payload.subarray(offset, Math.min(app13Payload.length, paddedBlockEnd)));
      keptBlocks++;
    }

    offset = paddedBlockEnd;
  }

  return keptBlocks > 0 ? concatUint8Arrays(out) : null;
}

export function parseRawIptcBlock(iptcBytes: Uint8Array): { tags: MetadataTag[] } {
  const tags: MetadataTag[] = [];
  parseIptcDatasets(iptcBytes, tags);
  return { tags };
}

export function stripLocationFromRawIptc(iptcBytes: Uint8Array): Uint8Array {
  return filterIptcLocationDatasets(iptcBytes);
}

function filterIptcLocationDatasets(iptcBytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let pos = 0;
  while (pos + 5 <= iptcBytes.length) {
    if (iptcBytes[pos] !== 0x1c) break;
    const record = iptcBytes[pos + 1];
    const dataset = iptcBytes[pos + 2];
    const len = readUint16BE(iptcBytes, pos + 3);
    const end = Math.min(iptcBytes.length, pos + 5 + len);

    if (!(record === 2 && IPTC_LOCATION_DATASETS.has(dataset))) {
      chunks.push(iptcBytes.subarray(pos, end));
    }
    pos = end;
  }
  return concatUint8Arrays(chunks);
}
