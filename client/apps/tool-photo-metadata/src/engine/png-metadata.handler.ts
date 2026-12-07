// apps/tool-photo-metadata/src/engine/png-metadata.handler.ts
import {
  GpsCoordinates,
  MetadataGroup,
  MetadataTag,
  ParsedMetadataResult,
  RemovalOptions,
  SegmentInfo,
} from './metadata.models';
import {
  bytesMatchAscii,
  computePngChunkCrc,
  concatUint8Arrays,
  decodeLatin1,
  decodeUtf8,
  inflateDeflateBytes,
  parseIccProfileName,
  readAsciiString,
  readUint32BE,
  writeUint32BE,
} from './binary-reader.util';
import {
  extractOrientationOnlyTiff,
  parseTiffExif,
  stripGpsFromTiff,
} from './tiff-exif.parser';
import { parseXmpXml, stripLocationFromXmp } from './xmp-iptc.parser';

const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const EXIF_PREFIX = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0x00, 0x00]);

const COLOR_PROFILE_CHUNKS = new Set(['iCCP', 'sRGB', 'gAMA', 'cHRM', 'cICP', 'mDCv', 'cLLi', 'pHYs']);
const METADATA_CHUNKS = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

interface PngChunk {
  type: string;
  typeBytes: Uint8Array;
  data: Uint8Array;
  crc: number;
  rawBytes: Uint8Array;
}

export function walkPngChunks(bytes: Uint8Array): PngChunk[] {
  if (bytes.length < 33) {
    throw new Error('Invalid PNG file: file too short.');
  }
  for (let i = 0; i < 8; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) {
      throw new Error('Invalid PNG file signature.');
    }
  }

  const chunks: PngChunk[] = [];
  let pos = 8;
  let hasIend = false;

  while (pos + 12 <= bytes.length) {
    const length = readUint32BE(bytes, pos);
    const totalLen = 12 + length;
    if (pos + totalLen > bytes.length) {
      throw new Error('Corrupted PNG chunk length.');
    }

    const typeBytes = bytes.subarray(pos + 4, pos + 8);
    const type = readAsciiString(typeBytes, 0, 4);
    const data = bytes.subarray(pos + 8, pos + 8 + length);
    const crc = readUint32BE(bytes, pos + 8 + length);
    const expectedCrc = computePngChunkCrc(typeBytes, data);
    if (crc !== expectedCrc) {
      throw new Error(`Corrupted PNG chunk "${type}": CRC-32 mismatch.`);
    }

    if (chunks.length === 0 && type !== 'IHDR') {
      throw new Error('Invalid PNG file: first chunk must be IHDR.');
    }

    const rawBytes = bytes.subarray(pos, pos + totalLen);
    chunks.push({ type, typeBytes, data, crc, rawBytes });
    pos += totalLen;

    if (type === 'IEND') {
      hasIend = true;
      break;
    }
  }

  if (!hasIend) {
    throw new Error('Corrupted or truncated PNG file: missing IEND chunk.');
  }

  return chunks;
}

function buildPngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new Uint8Array(4);
  for (let i = 0; i < 4; i++) typeBytes[i] = type.charCodeAt(i);
  const crc = computePngChunkCrc(typeBytes, data);

  const out = new Uint8Array(12 + data.length);
  writeUint32BE(out, 0, data.length);
  out.set(typeBytes, 4);
  out.set(data, 8);
  writeUint32BE(out, 8 + data.length, crc);
  return out;
}

function classifyPngTextKeyword(keyword: string): { label: string; group: MetadataGroup; isLocation?: boolean } {
  const lower = keyword.toLowerCase();
  if (lower.includes('software') || lower.includes('creator') || lower.includes('source')) {
    return { label: `${keyword} (PNG text)`, group: 'Software' };
  }
  if (lower.includes('date') || lower.includes('time') || lower.includes('creation')) {
    return { label: `${keyword} (PNG text)`, group: 'Date & Time' };
  }
  if (lower.includes('author') || lower.includes('copyright') || lower.includes('artist')) {
    return { label: `${keyword} (PNG text)`, group: 'Camera & Device' };
  }
  if (lower.includes('gps') || lower.includes('location') || lower.includes('latitude') || lower.includes('longitude') || lower === 'city' || lower === 'country') {
    return { label: `${keyword} (PNG text)`, group: 'Location', isLocation: true };
  }
  return { label: `${keyword} (PNG text)`, group: 'Other' };
}

export async function parsePngMetadata(
  bytes: Uint8Array,
  formatOverride?: 'png' | 'apng'
): Promise<ParsedMetadataResult> {
  const chunks = walkPngChunks(bytes);
  const tags: MetadataTag[] = [];
  const segments: SegmentInfo[] = [];
  const tagOccurrences = new Map<string, number>();
  const nextOccurrenceId = (base: string): string => {
    const count = tagOccurrences.get(base) ?? 0;
    tagOccurrences.set(base, count + 1);
    return `${base}#${count}`;
  };

  let width = 0;
  let height = 0;
  let hasExif = false;
  let hasXmp = false;
  let hasIptc = false;
  let hasComments = false;
  let hasThumbnail = false;
  let hasColorProfile = false;
  let colorProfileName: string | undefined;
  let orientation: number | undefined;
  let gps: GpsCoordinates | null = null;
  let hasDeviceSerial = false;

  for (const chunk of chunks) {
    if (chunk.type === 'IHDR' && chunk.data.length >= 13) {
      width = readUint32BE(chunk.data, 0);
      height = readUint32BE(chunk.data, 4);
      segments.push({ name: 'IHDR (Image Header)', sizeBytes: chunk.rawBytes.length, category: 'image' });
      continue;
    }

    if (chunk.type === 'eXIf') {
      hasExif = true;
      segments.push({ name: 'eXIf (EXIF)', sizeBytes: chunk.rawBytes.length, category: 'metadata' });
      const payload = bytesMatchAscii(chunk.data, 0, 'Exif\0\0') ? chunk.data.subarray(6) : chunk.data;
      const tiff = parseTiffExif(payload);
      tags.push(...tiff.tags);
      if (tiff.gps && !gps) gps = tiff.gps;
      if (tiff.orientation !== undefined) orientation = tiff.orientation;
      if (tiff.hasThumbnail) hasThumbnail = true;
      if (tiff.hasDeviceSerial) hasDeviceSerial = true;
      continue;
    }

    if (chunk.type === 'tEXt') {
      const nul = chunk.data.indexOf(0);
      if (nul > 0) {
        const keyword = decodeLatin1(chunk.data.subarray(0, nul));
        const text = decodeLatin1(chunk.data.subarray(nul + 1));
        segments.push({ name: `tEXt (${keyword})`, sizeBytes: chunk.rawBytes.length, category: 'metadata' });
        if (keyword === 'XML:com.adobe.xmp') {
          hasXmp = true;
          const xmp = parseXmpXml(text);
          tags.push(...xmp.tags);
          if (xmp.gps && !gps) gps = xmp.gps;
          if (xmp.hasDeviceSerial) hasDeviceSerial = true;
        } else {
          if (keyword.toLowerCase().includes('comment')) hasComments = true;
          if (keyword.toLowerCase() === 'raw profile type iptc') hasIptc = true;
          if (keyword.toLowerCase() === 'raw profile type exif') hasExif = true;
          if (keyword.toLowerCase() === 'raw profile type xmp') hasXmp = true;
          const cls = classifyPngTextKeyword(keyword);
          tags.push({
            id: nextOccurrenceId(`PNG:tEXt:${keyword}`),
            tagId: `tEXt:${keyword}`,
            label: cls.label,
            value: text.length > 300 ? `${text.slice(0, 300)}…` : text,
            group: cls.group,
            source: 'PNG Chunk',
            isHiddenMetadata: true,
            isLocation: cls.isLocation,
          });
        }
      }
      continue;
    }

    if (chunk.type === 'zTXt') {
      const nul = chunk.data.indexOf(0);
      if (nul > 0 && nul + 2 <= chunk.data.length) {
        const keyword = decodeLatin1(chunk.data.subarray(0, nul));
        segments.push({ name: `zTXt (${keyword})`, sizeBytes: chunk.rawBytes.length, category: 'metadata' });
        const compressed = chunk.data.subarray(nul + 2);
        const inflated = await inflateDeflateBytes(compressed);
        const text = inflated ? decodeLatin1(inflated) : `Compressed text (${compressed.length} bytes)`;

        if (keyword === 'XML:com.adobe.xmp' && inflated) {
          hasXmp = true;
          const xmp = parseXmpXml(text);
          tags.push(...xmp.tags);
          if (xmp.gps && !gps) gps = xmp.gps;
          if (xmp.hasDeviceSerial) hasDeviceSerial = true;
        } else {
          if (keyword.toLowerCase().includes('comment')) hasComments = true;
          if (keyword.toLowerCase() === 'raw profile type iptc') hasIptc = true;
          if (keyword.toLowerCase() === 'raw profile type exif') hasExif = true;
          if (keyword.toLowerCase() === 'raw profile type xmp') hasXmp = true;
          const cls = classifyPngTextKeyword(keyword);
          tags.push({
            id: nextOccurrenceId(`PNG:zTXt:${keyword}`),
            tagId: `zTXt:${keyword}`,
            label: cls.label,
            value: text.length > 300 ? `${text.slice(0, 300)}…` : text,
            group: cls.group,
            source: 'PNG Chunk',
            isHiddenMetadata: true,
            isLocation: cls.isLocation,
          });
        }
      }
      continue;
    }

    if (chunk.type === 'iTXt') {
      const nul1 = chunk.data.indexOf(0);
      if (nul1 > 0 && nul1 + 3 <= chunk.data.length) {
        const keyword = decodeLatin1(chunk.data.subarray(0, nul1));
        const compFlag = chunk.data[nul1 + 1];
        let pos = nul1 + 3; // skip compFlag + compMethod
        const nul2 = chunk.data.indexOf(0, pos);
        if (nul2 >= 0) {
          pos = nul2 + 1;
          const nul3 = chunk.data.indexOf(0, pos);
          if (nul3 >= 0) {
            pos = nul3 + 1;
            const rawTextBytes = chunk.data.subarray(pos);
            let text = '';
            if (compFlag === 1) {
              const inflated = await inflateDeflateBytes(rawTextBytes);
              text = inflated ? decodeUtf8(inflated) : `Compressed UTF-8 text (${rawTextBytes.length} bytes)`;
            } else {
              text = decodeUtf8(rawTextBytes);
            }

            segments.push({ name: `iTXt (${keyword})`, sizeBytes: chunk.rawBytes.length, category: 'metadata' });
            if (keyword === 'XML:com.adobe.xmp' || text.includes('<x:xmpmeta') || text.includes('<rdf:RDF')) {
              hasXmp = true;
              const xmp = parseXmpXml(text);
              tags.push(...xmp.tags);
              if (xmp.gps && !gps) gps = xmp.gps;
              if (xmp.hasDeviceSerial) hasDeviceSerial = true;
            } else {
              if (keyword.toLowerCase().includes('comment')) hasComments = true;
              const cls = classifyPngTextKeyword(keyword);
              tags.push({
                id: nextOccurrenceId(`PNG:iTXt:${keyword}`),
                tagId: `iTXt:${keyword}`,
                label: cls.label,
                value: text.length > 300 ? `${text.slice(0, 300)}…` : text,
                group: cls.group,
                source: 'PNG Chunk',
                isHiddenMetadata: true,
                isLocation: cls.isLocation,
              });
            }
          }
        }
      }
      continue;
    }

    if (chunk.type === 'tIME' && chunk.data.length >= 7) {
      const year = (chunk.data[0] << 8) | chunk.data[1];
      const month = String(chunk.data[2]).padStart(2, '0');
      const day = String(chunk.data[3]).padStart(2, '0');
      const hour = String(chunk.data[4]).padStart(2, '0');
      const min = String(chunk.data[5]).padStart(2, '0');
      const sec = String(chunk.data[6]).padStart(2, '0');
      segments.push({ name: 'tIME (Last Modified)', sizeBytes: chunk.rawBytes.length, category: 'metadata' });
      tags.push({
        id: 'PNG:tIME',
        tagId: 'tIME',
        label: 'PNG modification timestamp',
        value: `${year}-${month}-${day} ${hour}:${min}:${sec}`,
        group: 'Date & Time',
        source: 'PNG Chunk',
        isHiddenMetadata: true,
      });
      continue;
    }

    if (chunk.type === 'iCCP') {
      hasColorProfile = true;
      const nul = chunk.data.indexOf(0);
      const profileName = nul > 0 ? decodeLatin1(chunk.data.subarray(0, nul)) : 'Embedded ICC Profile';
      let parsedName = profileName;
      if (nul > 0 && nul + 2 < chunk.data.length) {
        const inflated = await inflateDeflateBytes(chunk.data.subarray(nul + 2));
        if (inflated) {
          parsedName = parseIccProfileName(inflated) || profileName;
        }
      }
      colorProfileName = parsedName;
      segments.push({ name: 'iCCP (ICC Color Profile)', sizeBytes: chunk.rawBytes.length, category: 'color-profile' });
      tags.push({
        id: 'PNG:iCCP',
        tagId: 'iCCP',
        label: 'Color profile',
        value: parsedName,
        group: 'Image Info',
        source: 'ICC Profile',
        isHiddenMetadata: false,
      });
      continue;
    }

    if (chunk.type === 'sRGB') {
      hasColorProfile = true;
      if (!colorProfileName) colorProfileName = 'sRGB';
      segments.push({ name: 'sRGB', sizeBytes: chunk.rawBytes.length, category: 'color-profile' });
      continue;
    }

    if (COLOR_PROFILE_CHUNKS.has(chunk.type)) {
      segments.push({ name: chunk.type, sizeBytes: chunk.rawBytes.length, category: 'color-profile' });
      continue;
    }

    if (chunk.type === 'IDAT' || chunk.type === 'PLTE' || chunk.type === 'IEND' || chunk.type === 'acTL' || chunk.type === 'fcTL' || chunk.type === 'fdAT') {
      segments.push({ name: chunk.type, sizeBytes: chunk.rawBytes.length, category: 'image' });
    }
  }

  const isApng = formatOverride === 'apng' || chunks.some((c) => c.type === 'acTL');
  const hasHiddenMetadata =
    hasExif || hasXmp || hasIptc || hasComments || tags.some((t) => t.isHiddenMetadata);

  return {
    format: isApng ? 'apng' : 'png',
    formatLabel: isApng ? 'APNG' : 'PNG',
    width,
    height,
    tags,
    hasHiddenMetadata,
    hasExif,
    hasXmp,
    hasIptc,
    hasComments,
    hasThumbnail,
    hasColorProfile,
    colorProfileName,
    orientation,
    gps,
    hasDeviceSerial,
    segments,
  };
}

export async function cleanPngBytes(bytes: Uint8Array, options: RemovalOptions): Promise<Uint8Array> {
  const chunks = walkPngChunks(bytes);
  const kept: Uint8Array[] = [PNG_SIGNATURE];
  const textEncoder = new TextEncoder();

  for (const chunk of chunks) {
    if (options.mode === 'all') {
      if (chunk.type === 'eXIf') {
        if (options.keepColorProfileAndOrientation) {
          const hasPrefix = bytesMatchAscii(chunk.data, 0, 'Exif\0\0');
          const rawTiff = hasPrefix ? chunk.data.subarray(6) : chunk.data;
          const oriTiff = extractOrientationOnlyTiff(rawTiff);
          if (oriTiff) {
            const nextPayload = hasPrefix ? concatUint8Arrays([EXIF_PREFIX, oriTiff]) : oriTiff;
            kept.push(buildPngChunk('eXIf', nextPayload));
          }
        }
        continue;
      }
      if (METADATA_CHUNKS.has(chunk.type)) {
        continue;
      }
      if (COLOR_PROFILE_CHUNKS.has(chunk.type) && chunk.type !== 'pHYs') {
        if (!options.keepColorProfileAndOrientation) {
          continue;
        }
      }
      kept.push(chunk.rawBytes);
      continue;
    }

    // Mode: 'location-only'
    if (chunk.type === 'eXIf') {
      const hasPrefix = bytesMatchAscii(chunk.data, 0, 'Exif\0\0');
      const rawTiff = hasPrefix ? chunk.data.subarray(6) : chunk.data;
      const strippedTiff = stripGpsFromTiff(rawTiff, {
        stripOrientation: !options.keepColorProfileAndOrientation,
      });
      if (strippedTiff && strippedTiff.length > 0) {
        const nextPayload = hasPrefix
          ? concatUint8Arrays([EXIF_PREFIX, strippedTiff])
          : strippedTiff;
        kept.push(buildPngChunk('eXIf', nextPayload));
      }
      continue;
    }

    if (chunk.type === 'iTXt') {
      const nul1 = chunk.data.indexOf(0);
      if (nul1 > 0 && nul1 + 3 <= chunk.data.length) {
        const keyword = decodeLatin1(chunk.data.subarray(0, nul1));
        const compFlag = chunk.data[nul1 + 1];
        let pos = nul1 + 3;
        const nul2 = chunk.data.indexOf(0, pos);
        const nul3 = nul2 >= 0 ? chunk.data.indexOf(0, nul2 + 1) : -1;
        if (nul3 >= 0) {
          pos = nul3 + 1;
          const rawTextBytes = chunk.data.subarray(pos);
          let text = '';
          if (compFlag === 1) {
            const inflated = await inflateDeflateBytes(rawTextBytes);
            if (inflated) text = decodeUtf8(inflated);
          } else {
            text = decodeUtf8(rawTextBytes);
          }

          if (keyword === 'XML:com.adobe.xmp' || text.includes('<x:xmpmeta') || text.includes('<rdf:RDF')) {
            if (text) {
              const strippedXml = stripLocationFromXmp(text);
              // Write uncompressed UTF-8 iTXt with preserved keyword & language headers
              const header = new Uint8Array(pos);
              header.set(chunk.data.subarray(0, pos));
              header[nul1 + 1] = 0; // compression flag = 0
              header[nul1 + 2] = 0; // compression method = 0
              const newData = concatUint8Arrays([header, textEncoder.encode(strippedXml)]);
              kept.push(buildPngChunk('iTXt', newData));
              continue;
            }
          } else if (classifyPngTextKeyword(keyword).isLocation) {
            continue;
          }
        }
      }
    }

    if (chunk.type === 'tEXt' || chunk.type === 'zTXt') {
      const nul = chunk.data.indexOf(0);
      if (nul > 0) {
        const keyword = decodeLatin1(chunk.data.subarray(0, nul));
        if (keyword === 'XML:com.adobe.xmp') {
          let xml = '';
          if (chunk.type === 'tEXt') {
            xml = decodeLatin1(chunk.data.subarray(nul + 1));
          } else if (nul + 2 <= chunk.data.length) {
            const inflated = await inflateDeflateBytes(chunk.data.subarray(nul + 2));
            if (inflated) xml = decodeLatin1(inflated);
          }
          if (xml) {
            const strippedXml = stripLocationFromXmp(xml);
            const kwBytes = chunk.data.subarray(0, nul + 1);
            kept.push(buildPngChunk('tEXt', concatUint8Arrays([kwBytes, textEncoder.encode(strippedXml)])));
            continue;
          }
        } else if (classifyPngTextKeyword(keyword).isLocation) {
          continue;
        }
      }
    }

    if (COLOR_PROFILE_CHUNKS.has(chunk.type) && chunk.type !== 'pHYs') {
      if (!options.keepColorProfileAndOrientation) {
        continue;
      }
    }

    kept.push(chunk.rawBytes);
  }

  return concatUint8Arrays(kept);
}
