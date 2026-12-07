// apps/tool-photo-metadata/src/engine/isobmff-metadata.handler.ts
import {
  GpsCoordinates,
  MetadataTag,
  ParsedMetadataResult,
  RemovalOptions,
  SegmentInfo,
  VerificationResult,
} from './metadata.models';
import {
  bytesMatchAscii,
  decodeUtf8,
  parseIccProfileName,
  readAsciiString,
  readUint16BE,
  readUint32BE,
} from './binary-reader.util';
import { parseTiffExif, stripGpsFromTiff } from './tiff-exif.parser';
import { parseXmpXml, stripLocationFromXmp } from './xmp-iptc.parser';

export interface IsoBox {
  type: string;
  start: number;
  headerSize: number;
  end: number;
}

export function walkIsoBoxes(bytes: Uint8Array, start: number, end: number): IsoBox[] {
  const boxes: IsoBox[] = [];
  let pos = start;
  while (pos + 8 <= end) {
    let size = readUint32BE(bytes, pos);
    const type = readAsciiString(bytes, pos + 4, pos + 8);
    let headerSize = 8;

    if (size === 1) {
      if (pos + 16 > end) break;
      // Use lower 32 bits for realistic browser file sizes (<4GB)
      const hi = readUint32BE(bytes, pos + 8);
      const lo = readUint32BE(bytes, pos + 12);
      if (hi > 0) size = end - pos;
      else size = lo;
      headerSize = 16;
    } else if (size === 0) {
      size = end - pos;
    }

    if (size < headerSize || pos + size > end) break;
    boxes.push({ type, start: pos, headerSize, end: pos + size });
    pos += size;
  }
  return boxes;
}

interface MetaItemRef {
  itemId: number;
  itemType: string;
  contentType: string;
  infeTypePos: number;
  extents: Array<{ offset: number; length: number }>;
  constructionMethod: number;
}

interface IsoMetadataScan {
  width: number;
  height: number;
  orientation?: number;
  iccBytes?: Uint8Array;
  colorBox?: IsoBox;
  irotBox?: IsoBox;
  items: MetaItemRef[];
  topExifBoxes: Array<{ box: IsoBox; tiffOffset: number }>;
  topXmpBoxes: Array<{ box: IsoBox; xmlStart: number }>;
  idatPayloadStart: number;
  irefBox?: IsoBox;
}

function scanMetaBox(bytes: Uint8Array, meta: IsoBox, topBoxes: IsoBox[]): IsoMetadataScan {
  const result: IsoMetadataScan = {
    width: 0,
    height: 0,
    items: [],
    topExifBoxes: [],
    topXmpBoxes: [],
    idatPayloadStart: 0,
  };

  for (const tb of topBoxes) {
    if (tb.type === 'Exif' && tb.end - (tb.start + tb.headerSize) > 8) {
      result.topExifBoxes.push({ box: tb, tiffOffset: tb.start + tb.headerSize + 4 });
    } else if (tb.type === 'xml ' && tb.end - (tb.start + tb.headerSize) > 4) {
      result.topXmpBoxes.push({ box: tb, xmlStart: tb.start + tb.headerSize });
    }
  }

  // meta is a FullBox (4 bytes version+flags after header)
  const metaContentStart = meta.start + meta.headerSize + 4;
  if (metaContentStart > meta.end) return result;

  const subBoxes = walkIsoBoxes(bytes, metaContentStart, meta.end);
  const itemMap = new Map<number, MetaItemRef>();

  const idatBox = subBoxes.find((b) => b.type === 'idat');
  if (idatBox) {
    result.idatPayloadStart = idatBox.start + idatBox.headerSize;
  }

  result.irefBox = subBoxes.find((b) => b.type === 'iref');

  // 1. Parse iinf (Item Info)
  const iinf = subBoxes.find((b) => b.type === 'iinf');
  if (iinf && iinf.end - (iinf.start + iinf.headerSize) >= 6) {
    const version = bytes[iinf.start + iinf.headerSize];
    const entryCountOff = iinf.start + iinf.headerSize + 4;
    const listStart = version === 0 ? entryCountOff + 2 : entryCountOff + 4;
    const infeBoxes = walkIsoBoxes(bytes, listStart, iinf.end);

    for (const infe of infeBoxes) {
      if (infe.type !== 'infe') continue;
      const p = infe.start + infe.headerSize;
      if (p + 8 > infe.end) continue;
      const infeVer = bytes[p];
      let itemId = 0;
      let typePos = 0;
      let nameStart = 0;

      if (infeVer === 2 && p + 12 <= infe.end) {
        itemId = readUint16BE(bytes, p + 4);
        typePos = p + 8;
        nameStart = p + 12;
      } else if (infeVer === 3 && p + 14 <= infe.end) {
        itemId = readUint32BE(bytes, p + 4);
        typePos = p + 10;
        nameStart = p + 14;
      } else {
        continue;
      }

      const itemType = readAsciiString(bytes, typePos, typePos + 4);
      let contentType = '';
      if (itemType === 'mime' && nameStart < infe.end) {
        // item_name\0 then content_type\0
        let s = nameStart;
        while (s < infe.end && bytes[s] !== 0) s++;
        s++;
        if (s < infe.end) {
          contentType = readAsciiString(bytes, s, infe.end);
        }
      }

      const entry: MetaItemRef = {
        itemId,
        itemType,
        contentType,
        infeTypePos: typePos,
        extents: [],
        constructionMethod: 0,
      };
      itemMap.set(itemId, entry);
      result.items.push(entry);
    }
  }

  // 2. Parse iloc (Item Location)
  const iloc = subBoxes.find((b) => b.type === 'iloc');
  if (iloc && iloc.end - (iloc.start + iloc.headerSize) >= 8) {
    let p = iloc.start + iloc.headerSize;
    const ilocVer = bytes[p];
    p += 4; // FullBox version + flags
    if (p + 2 <= iloc.end) {
      const byte6 = bytes[p++];
      const byte7 = bytes[p++];
      const offsetSize = (byte6 >>> 4) & 0x0f;
      const lengthSize = byte6 & 0x0f;
      const baseOffsetSize = (byte7 >>> 4) & 0x0f;
      const indexSize = ilocVer === 1 || ilocVer === 2 ? byte7 & 0x0f : 0;

      const readVarUint = (size: number): number => {
        let val = 0;
        for (let k = 0; k < size; k++) {
          if (p >= iloc.end) return val;
          val = val * 256 + bytes[p++];
        }
        return val;
      };

      const itemCount = ilocVer < 2 ? readUint16BE(bytes, p) : readUint32BE(bytes, p);
      p += ilocVer < 2 ? 2 : 4;

      for (let i = 0; i < itemCount && p + 6 <= iloc.end; i++) {
        const itemId = ilocVer < 2 ? readUint16BE(bytes, p) : readUint32BE(bytes, p);
        p += ilocVer < 2 ? 2 : 4;

        let constructionMethod = 0;
        if (ilocVer === 1 || ilocVer === 2) {
          const methodWord = readUint16BE(bytes, p);
          constructionMethod = methodWord & 0x0f;
          p += 2;
        }

        p += 2; // data_reference_index
        const baseOffset = readVarUint(baseOffsetSize);
        const extentCount = readUint16BE(bytes, p);
        p += 2;

        const target = itemMap.get(itemId);
        if (target) target.constructionMethod = constructionMethod;

        for (let e = 0; e < extentCount; e++) {
          if (indexSize > 0) readVarUint(indexSize);
          const extOff = readVarUint(offsetSize);
          const extLen = readVarUint(lengthSize);
          const fileStart =
            constructionMethod === 1 && result.idatPayloadStart > 0
              ? result.idatPayloadStart + baseOffset + extOff
              : baseOffset + extOff;
          if (target && extLen > 0 && fileStart + extLen <= bytes.length) {
            target.extents.push({ offset: fileStart, length: extLen });
          }
        }
      }
    }
  }

  // 3. Parse iprp -> ipco (ispe, colr, irot)
  const iprp = subBoxes.find((b) => b.type === 'iprp');
  if (iprp) {
    const ipco = walkIsoBoxes(bytes, iprp.start + iprp.headerSize, iprp.end).find((b) => b.type === 'ipco');
    if (ipco) {
      for (const prop of walkIsoBoxes(bytes, ipco.start + ipco.headerSize, ipco.end)) {
        const p = prop.start + prop.headerSize;
        if (prop.type === 'ispe' && p + 12 <= prop.end) {
          const w = readUint32BE(bytes, p + 4);
          const h = readUint32BE(bytes, p + 8);
          if (w > result.width && h > result.height) {
            result.width = w;
            result.height = h;
          }
        } else if (prop.type === 'colr' && p + 4 <= prop.end) {
          const colorType = readAsciiString(bytes, p, p + 4);
          if ((colorType === 'prof' || colorType === 'rICC') && !result.iccBytes) {
            result.iccBytes = bytes.subarray(p + 4, prop.end);
            result.colorBox = prop;
          }
        } else if (prop.type === 'irot' && p + 1 <= prop.end) {
          const angleIdx = bytes[p] & 0x03;
          // HEIF irot angle counter-clockwise: 0->1, 1->8(270 CW), 2->3(180), 3->6(90 CW)
          const mapOri = [1, 8, 3, 6];
          result.orientation = mapOri[angleIdx];
          result.irotBox = prop;
        }
      }
    }
  }

  return result;
}

function isXmpMetaItem(item: MetaItemRef): boolean {
  return (
    item.itemType === 'xml ' ||
    (item.itemType === 'mime' &&
      (item.contentType.toLowerCase().includes('rdf+xml') ||
        item.contentType.toLowerCase().includes('xmp')))
  );
}

function readItemPayload(bytes: Uint8Array, item: MetaItemRef): Uint8Array | null {
  if (item.extents.length === 0) return null;
  if (item.extents.length === 1) {
    return bytes.subarray(item.extents[0].offset, item.extents[0].offset + item.extents[0].length);
  }
  let total = 0;
  for (const ex of item.extents) total += ex.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const ex of item.extents) {
    out.set(bytes.subarray(ex.offset, ex.offset + ex.length), pos);
    pos += ex.length;
  }
  return out;
}

function findTiffStartInExifItem(payload: Uint8Array): number {
  if (payload.length < 12) return -1;
  // Standard ISOBMFF Exif item starts with 4-byte offset to TIFF header ('II' or 'MM' or 'Exif\0\0')
  const declaredOff = readUint32BE(payload, 0);
  const candidate = 4 + declaredOff;
  if (candidate + 8 <= payload.length) {
    if (
      (payload[candidate] === 0x49 && payload[candidate + 1] === 0x49) ||
      (payload[candidate] === 0x4d && payload[candidate + 1] === 0x4d)
    ) {
      return candidate;
    }
    if (bytesMatchAscii(payload, candidate, 'Exif\0\0')) {
      return candidate + 6;
    }
  }
  // Fallback scan
  for (let i = 0; i + 8 <= Math.min(payload.length, 32); i++) {
    if (
      (payload[i] === 0x49 && payload[i + 1] === 0x49 && payload[i + 2] === 0x2a && payload[i + 3] === 0x00) ||
      (payload[i] === 0x4d && payload[i + 1] === 0x4d && payload[i + 2] === 0x00 && payload[i + 3] === 0x2a)
    ) {
      return i;
    }
  }
  return -1;
}

export function parseIsobmffMetadata(
  bytes: Uint8Array,
  format: 'avif' | 'heic' | 'jxl'
): ParsedMetadataResult {
  const formatLabel = format === 'avif' ? 'AVIF' : format === 'heic' ? 'HEIC' : 'JXL';
  const source = format === 'jxl' ? 'JXL Box' : 'ISOBMFF Box';

  // Bare JPEG XL codestream (FF 0A) contains no ISOBMFF boxes or metadata
  if (format === 'jxl' && bytes[0] === 0xff && bytes[1] === 0x0a) {
    return {
      format: 'jxl',
      formatLabel: 'JXL',
      width: 0,
      height: 0,
      tags: [],
      hasHiddenMetadata: false,
      hasExif: false,
      hasXmp: false,
      hasIptc: false,
      hasComments: false,
      hasThumbnail: false,
      hasColorProfile: false,
      gps: null,
      hasDeviceSerial: false,
      segments: [{ name: 'JXL Codestream', sizeBytes: bytes.length, category: 'image' }],
    };
  }

  const topBoxes = walkIsoBoxes(bytes, 0, bytes.length);
  const metaBox = topBoxes.find((b) => b.type === 'meta');
  const segments: SegmentInfo[] = topBoxes.map((b) => ({
    name: `${b.type} box`,
    sizeBytes: b.end - b.start,
    category:
      b.type === 'Exif' || b.type === 'xml ' || b.type === 'jxlc'
        ? b.type === 'jxlc'
          ? 'image'
          : 'metadata'
        : b.type === 'mdat' || b.type === 'ftyp'
          ? 'image'
          : 'image',
  }));

  const scan = metaBox
    ? scanMetaBox(bytes, metaBox, topBoxes)
    : {
        width: 0,
        height: 0,
        items: [],
        topExifBoxes: topBoxes
          .filter((b) => b.type === 'Exif')
          .map((box) => ({ box, tiffOffset: box.start + box.headerSize + 4 })),
        topXmpBoxes: topBoxes
          .filter((b) => b.type === 'xml ')
          .map((box) => ({ box, xmlStart: box.start + box.headerSize })),
        idatPayloadStart: 0,
      };

  const tags: MetadataTag[] = [];
  let hasExif = false;
  let hasXmp = false;
  let hasThumbnail = false;
  let hasDeviceSerial = false;
  let hasColorProfile = Boolean(scan.iccBytes && scan.iccBytes.length > 0);
  let colorProfileName = scan.iccBytes ? parseIccProfileName(scan.iccBytes) ?? 'Embedded ICC' : undefined;
  let orientation = scan.orientation;
  let gps: GpsCoordinates | null = null;

  if (hasColorProfile && colorProfileName && scan.iccBytes) {
    segments.push({ name: `ICC Profile (${colorProfileName})`, sizeBytes: scan.iccBytes.length, category: 'color-profile' });
    tags.push({
      id: `${formatLabel}:ICC`,
      tagId: 'colr',
      label: 'Color profile',
      value: colorProfileName,
      group: 'Image Info',
      source: 'ICC Profile',
      isHiddenMetadata: false,
    });
  }

  const processExifTiff = (tiffBytes: Uint8Array, boxSize: number) => {
    hasExif = true;
    segments.push({ name: 'Exif Item', sizeBytes: boxSize, category: 'metadata' });
    const parsed = parseTiffExif(tiffBytes);
    tags.push(...parsed.tags);
    if (parsed.hasThumbnail) hasThumbnail = true;
    if (parsed.hasDeviceSerial) hasDeviceSerial = true;
    if (orientation === undefined && parsed.orientation !== undefined) orientation = parsed.orientation;
    if (!gps && parsed.gps) gps = parsed.gps;
  };

  const processXmpStr = (xml: string, boxSize: number) => {
    hasXmp = true;
    segments.push({ name: 'XMP Item', sizeBytes: boxSize, category: 'metadata' });
    const parsed = parseXmpXml(xml);
    tags.push(...parsed.tags);
    if (parsed.hasDeviceSerial) hasDeviceSerial = true;
    if (!gps && parsed.gps) gps = parsed.gps;
  };

  for (const item of scan.items) {
    if (item.itemType === 'Exif') {
      const payload = readItemPayload(bytes, item);
      if (payload) {
        const tiffOff = findTiffStartInExifItem(payload);
        if (tiffOff >= 0) processExifTiff(payload.subarray(tiffOff), payload.length);
      }
    } else if (isXmpMetaItem(item)) {
      const payload = readItemPayload(bytes, item);
      if (payload) {
        const xml = decodeUtf8(payload);
        if (xml.includes('<')) processXmpStr(xml, payload.length);
      }
    }
  }

  for (const tb of scan.topExifBoxes) {
    if (tb.tiffOffset < tb.box.end) {
      processExifTiff(bytes.subarray(tb.tiffOffset, tb.box.end), tb.box.end - tb.box.start);
    }
  }
  for (const tb of scan.topXmpBoxes) {
    const xml = decodeUtf8(bytes.subarray(tb.xmlStart, tb.box.end));
    if (xml.includes('<')) processXmpStr(xml, tb.box.end - tb.box.start);
  }

  // Ensure Image Info width/height if `ispe` reported dimensions
  if (scan.width > 0 && scan.height > 0 && !tags.some((t) => t.label === 'Dimensions')) {
    tags.push({
      id: `${formatLabel}:Dimensions`,
      tagId: 'ispe',
      label: 'Dimensions',
      value: `${scan.width} × ${scan.height} px`,
      group: 'Image Info',
      source,
      isHiddenMetadata: false,
    });
  }

  return {
    format,
    formatLabel,
    width: scan.width,
    height: scan.height,
    tags,
    hasHiddenMetadata: hasExif || hasXmp || hasThumbnail || Boolean(gps) || tags.some((t) => t.isHiddenMetadata),
    hasExif,
    hasXmp,
    hasIptc: false,
    hasComments: false,
    hasThumbnail,
    hasColorProfile,
    colorProfileName,
    orientation,
    gps,
    hasDeviceSerial,
    segments,
  };
}

/**
 * Losslessly removes or scrubs EXIF & XMP items/boxes inside ISOBMFF containers
 * in-place so all primary image `iloc` / `mdat` pixel byte offsets remain 100% invariant.
 */
export function cleanIsobmffBytes(
  bytes: Uint8Array,
  format: 'avif' | 'heic' | 'jxl',
  options: RemovalOptions
): Uint8Array {
  if (format === 'jxl' && bytes[0] === 0xff && bytes[1] === 0x0a) {
    return bytes.slice();
  }

  const out = new Uint8Array(bytes);
  const topBoxes = walkIsoBoxes(out, 0, out.length);
  const metaBox = topBoxes.find((b) => b.type === 'meta');

  const neutralizeBox = (box: IsoBox) => {
    // Convert box type to 'free' and zero payload bytes to keep file size & offsets invariant
    out[box.start + 4] = 0x66; // f
    out[box.start + 5] = 0x72; // r
    out[box.start + 6] = 0x65; // e
    out[box.start + 7] = 0x65; // e
    out.fill(0, box.start + box.headerSize, box.end);
  };

  for (const tb of topBoxes) {
    if (tb.type === 'Exif') {
      if (options.mode === 'all') {
        neutralizeBox(tb);
      } else {
        const tiffStart = tb.start + tb.headerSize + 4;
        if (tiffStart < tb.end) {
          const origTiff = out.subarray(tiffStart, tb.end);
          const stripped = stripGpsFromTiff(origTiff, {
            stripOrientation: !options.keepColorProfileAndOrientation,
          });
          out.fill(0, tiffStart, tb.end);
          if (stripped && stripped.length <= origTiff.length) {
            out.set(stripped, tiffStart);
          }
        }
      }
    } else if (tb.type === 'xml ') {
      if (options.mode === 'all') {
        neutralizeBox(tb);
      } else {
        const xmlStart = tb.start + tb.headerSize;
        const xml = decodeUtf8(out.subarray(xmlStart, tb.end));
        const stripped = stripLocationFromXmp(xml);
        const enc = new TextEncoder().encode(stripped);
        out.fill(0x20, xmlStart, tb.end);
        if (enc.length <= tb.end - xmlStart) {
          out.set(enc, xmlStart);
        }
      }
    }
  }

  if (!metaBox) return out;

  const scan = scanMetaBox(out, metaBox, topBoxes);

  if (!options.keepColorProfileAndOrientation) {
    if (scan.colorBox) neutralizeBox(scan.colorBox);
    if (scan.irotBox) neutralizeBox(scan.irotBox);
  }

  for (const item of scan.items) {
    if (item.itemType === 'Exif') {
      if (options.mode === 'all') {
        // Zero all EXIF bytes in mdat/idat and mark infe item type 'free'
        for (const ext of item.extents) out.fill(0, ext.offset, ext.offset + ext.length);
        out[item.infeTypePos] = 0x66;
        out[item.infeTypePos + 1] = 0x72;
        out[item.infeTypePos + 2] = 0x65;
        out[item.infeTypePos + 3] = 0x65;
      } else if (item.extents.length === 1) {
        const ext = item.extents[0];
        const payload = out.subarray(ext.offset, ext.offset + ext.length);
        const tiffRel = findTiffStartInExifItem(payload);
        if (tiffRel >= 0) {
          const origTiff = payload.subarray(tiffRel);
          const stripped = stripGpsFromTiff(origTiff, {
            stripOrientation: !options.keepColorProfileAndOrientation,
          });
          out.fill(0, ext.offset + tiffRel, ext.offset + ext.length);
          if (stripped && stripped.length <= origTiff.length) {
            out.set(stripped, ext.offset + tiffRel);
          }
        }
      }
    } else if (isXmpMetaItem(item)) {
      if (options.mode === 'all') {
        for (const ext of item.extents) out.fill(0, ext.offset, ext.offset + ext.length);
        out[item.infeTypePos] = 0x66;
        out[item.infeTypePos + 1] = 0x72;
        out[item.infeTypePos + 2] = 0x65;
        out[item.infeTypePos + 3] = 0x65;
      } else if (item.extents.length === 1) {
        const ext = item.extents[0];
        const xml = decodeUtf8(out.subarray(ext.offset, ext.offset + ext.length));
        const stripped = stripLocationFromXmp(xml);
        const enc = new TextEncoder().encode(stripped);
        out.fill(0x20, ext.offset, ext.offset + ext.length);
        if (enc.length <= ext.length) {
          out.set(enc, ext.offset);
        }
      }
    }
  }

  return out;
}

export function verifyIsobmff(
  bytes: Uint8Array,
  format: 'avif' | 'heic' | 'jxl',
  options: RemovalOptions
): VerificationResult {
  try {
    const parsed = parseIsobmffMetadata(bytes, format);
    const label = format === 'avif' ? 'AVIF' : format === 'heic' ? 'HEIC' : 'JXL';
    const disallowedColor = !options.keepColorProfileAndOrientation && parsed.hasColorProfile;

    if (options.mode === 'all') {
      const clean = !parsed.hasExif && !parsed.hasXmp && !parsed.gps && !disallowedColor;
      return {
        passed: clean,
        formatValid: true,
        exifPresent: parsed.hasExif,
        xmpPresent: parsed.hasXmp,
        iptcPresent: false,
        gpsPresent: Boolean(parsed.gps),
        commentsPresent: false,
        errorMessage: clean ? undefined : `Verification failed: EXIF or XMP metadata still remains in ${label}.`,
        details: clean ? `Verified clean: 0 active EXIF or XMP items remain in ${label} container.` : `Residual ${label} metadata detected.`,
      };
    }

    const gpsPresent = Boolean(parsed.gps) || parsed.tags.some((t) => t.isLocation);
    const cleanLoc = !gpsPresent && !disallowedColor;
    return {
      passed: cleanLoc,
      formatValid: true,
      exifPresent: parsed.hasExif,
      xmpPresent: parsed.hasXmp,
      iptcPresent: false,
      gpsPresent,
      commentsPresent: false,
      errorMessage: cleanLoc ? undefined : `Verification failed: location metadata remains in ${label}.`,
      details: cleanLoc ? `Verified: 0 GPS or location tags remain in ${label}.` : `Residual ${label} location metadata detected.`,
    };
  } catch (err) {
    return {
      passed: false,
      formatValid: false,
      exifPresent: false,
      xmpPresent: false,
      iptcPresent: false,
      gpsPresent: false,
      commentsPresent: false,
      errorMessage: err instanceof Error ? err.message : 'Invalid container structure.',
      details: 'ISOBMFF verification failed.',
    };
  }
}
