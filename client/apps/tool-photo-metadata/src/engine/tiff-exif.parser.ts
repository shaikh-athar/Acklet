// apps/tool-photo-metadata/src/engine/tiff-exif.parser.ts
import {
  GpsCoordinates,
  MetadataGroup,
  MetadataSource,
  MetadataTag,
} from './metadata.models';
import {
  buildOpenStreetMapUrl,
  concatUint8Arrays,
  decodeUtf8,
  formatDms,
} from './binary-reader.util';

interface TagMeta {
  key: string;
  label: string;
  group: MetadataGroup;
  isDeviceSerial?: boolean;
  isLocation?: boolean;
  formatter?: (raw: ParsedTiffValue, allValues?: Map<number, ParsedTiffValue>) => string;
}

interface ParsedTiffValue {
  tag: number;
  type: number;
  count: number;
  rawBytes: Uint8Array;
  numbers?: number[];
  rationals?: Array<{ num: number; den: number; value: number }>;
  text?: string;
}

const TYPE_BYTE_SIZE: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  6: 1, // SBYTE
  7: 1, // UNDEFINED
  8: 2, // SSHORT
  9: 4, // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
};

const ORIENTATION_LABELS: Record<number, string> = {
  1: 'Normal (0°)',
  2: 'Mirrored horizontally',
  3: 'Rotated 180°',
  4: 'Mirrored vertically',
  5: 'Mirrored horizontally & rotated 270°',
  6: 'Rotated 90° clockwise',
  7: 'Mirrored horizontally & rotated 90°',
  8: 'Rotated 270° clockwise',
};

const EXPOSURE_PROGRAM_LABELS: Record<number, string> = {
  0: 'Not defined',
  1: 'Manual',
  2: 'Normal program',
  3: 'Aperture priority',
  4: 'Shutter priority',
  5: 'Creative program',
  6: 'Action program',
  7: 'Portrait mode',
  8: 'Landscape mode',
};

const METERING_MODE_LABELS: Record<number, string> = {
  0: 'Unknown',
  1: 'Average',
  2: 'Center-weighted average',
  3: 'Spot',
  4: 'Multi-spot',
  5: 'Pattern / Evaluative',
  6: 'Partial',
  255: 'Other',
};

const RESOLUTION_UNIT_LABELS: Record<number, string> = {
  1: 'No unit',
  2: 'Inches (DPI)',
  3: 'Centimeters (DPCM)',
};

const WHITE_BALANCE_LABELS: Record<number, string> = {
  0: 'Auto',
  1: 'Manual',
};

const FLASH_LABELS: Record<number, string> = {
  0x00: 'No flash',
  0x01: 'Flash fired',
  0x05: 'Strobe return light not detected',
  0x07: 'Strobe return light detected',
  0x09: 'Flash fired (compulsory)',
  0x0d: 'Flash fired (compulsory, return not detected)',
  0x0f: 'Flash fired (compulsory, return detected)',
  0x10: 'Flash did not fire (compulsory off)',
  0x18: 'Flash did not fire (auto)',
  0x19: 'Flash fired (auto)',
  0x1d: 'Flash fired (auto, return not detected)',
  0x1f: 'Flash fired (auto, return detected)',
  0x20: 'No flash function',
  0x41: 'Flash fired (red-eye reduction)',
};

const IFD0_EXIF_TAGS: Record<number, TagMeta> = {
  // Camera & Device
  0x010f: { key: 'Make', label: 'Camera make', group: 'Camera & Device' },
  0x0110: { key: 'Model', label: 'Camera model', group: 'Camera & Device' },
  0xa433: { key: 'LensMake', label: 'Lens make', group: 'Camera & Device' },
  0xa434: { key: 'LensModel', label: 'Lens model', group: 'Camera & Device' },
  0xa431: { key: 'BodySerialNumber', label: 'Device serial number', group: 'Camera & Device', isDeviceSerial: true },
  0xa435: { key: 'LensSerialNumber', label: 'Lens serial number', group: 'Camera & Device', isDeviceSerial: true },
  0xa430: { key: 'CameraOwnerName', label: 'Camera owner', group: 'Camera & Device', isDeviceSerial: true },
  0x013b: { key: 'Artist', label: 'Creator / Artist', group: 'Camera & Device' },
  0x8298: { key: 'Copyright', label: 'Copyright notice', group: 'Camera & Device' },
  0xc614: { key: 'UniqueCameraModel', label: 'Unique camera model', group: 'Camera & Device' },
  0xc62f: { key: 'CameraSerialNumber', label: 'Camera serial number', group: 'Camera & Device', isDeviceSerial: true },
  0x927c: { key: 'MakerNote', label: 'Manufacturer maker notes', group: 'Other' },

  // Exposure
  0x829a: {
    key: 'ExposureTime',
    label: 'Shutter speed',
    group: 'Exposure',
    formatter: (v) => formatExposureTime(v),
  },
  0x829d: {
    key: 'FNumber',
    label: 'Aperture',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `f/${roundClean(n, 2)}` : formatGenericValue(v);
    },
  },
  0x8827: { key: 'ISOSpeedRatings', label: 'ISO sensitivity', group: 'Exposure' },
  0x8833: { key: 'ISOSpeed', label: 'ISO speed', group: 'Exposure' },
  0x8822: {
    key: 'ExposureProgram',
    label: 'Exposure program',
    group: 'Exposure',
    formatter: (v) => lookupEnum(v, EXPOSURE_PROGRAM_LABELS),
  },
  0x9204: {
    key: 'ExposureBiasValue',
    label: 'Exposure bias',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `${n > 0 ? '+' : ''}${roundClean(n, 2)} EV` : formatGenericValue(v);
    },
  },
  0x9207: {
    key: 'MeteringMode',
    label: 'Metering mode',
    group: 'Exposure',
    formatter: (v) => lookupEnum(v, METERING_MODE_LABELS),
  },
  0x9209: {
    key: 'Flash',
    label: 'Flash',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      if (n === undefined) return formatGenericValue(v);
      return FLASH_LABELS[n] ?? ((n & 1) ? `Flash fired (0x${n.toString(16)})` : `Did not fire (0x${n.toString(16)})`);
    },
  },
  0x920a: {
    key: 'FocalLength',
    label: 'Focal length',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `${roundClean(n, 2)} mm` : formatGenericValue(v);
    },
  },
  0xa405: {
    key: 'FocalLengthIn35mmFilm',
    label: '35mm equivalent focal length',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `${n} mm` : formatGenericValue(v);
    },
  },
  0xa403: {
    key: 'WhiteBalance',
    label: 'White balance',
    group: 'Exposure',
    formatter: (v) => lookupEnum(v, WHITE_BALANCE_LABELS),
  },
  0xa402: {
    key: 'ExposureMode',
    label: 'Exposure mode',
    group: 'Exposure',
    formatter: (v) => lookupEnum(v, { 0: 'Auto', 1: 'Manual', 2: 'Auto bracket' }),
  },
  0xa406: {
    key: 'SceneCaptureType',
    label: 'Scene capture type',
    group: 'Exposure',
    formatter: (v) => lookupEnum(v, { 0: 'Standard', 1: 'Landscape', 2: 'Portrait', 3: 'Night scene' }),
  },
  0x9201: {
    key: 'ShutterSpeedValue',
    label: 'APEX shutter speed',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      if (n === undefined) return formatGenericValue(v);
      const sec = Math.pow(2, -n);
      return sec < 1 ? `1/${Math.round(1 / sec)} s (${roundClean(n, 2)} EV)` : `${roundClean(sec, 2)} s`;
    },
  },
  0x9202: {
    key: 'ApertureValue',
    label: 'APEX aperture',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      if (n === undefined) return formatGenericValue(v);
      return `f/${roundClean(Math.pow(2, n / 2), 2)}`;
    },
  },
  0x9203: {
    key: 'BrightnessValue',
    label: 'Scene brightness',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `${roundClean(n, 2)} EV` : formatGenericValue(v);
    },
  },
  0x9205: {
    key: 'MaxApertureValue',
    label: 'Max lens aperture',
    group: 'Exposure',
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `f/${roundClean(Math.pow(2, n / 2), 2)}` : formatGenericValue(v);
    },
  },
  0xa404: { key: 'DigitalZoomRatio', label: 'Digital zoom ratio', group: 'Exposure' },
  0xa408: { key: 'Contrast', label: 'Contrast', group: 'Exposure' },
  0xa409: { key: 'Saturation', label: 'Saturation', group: 'Exposure' },
  0xa40a: { key: 'Sharpness', label: 'Sharpness', group: 'Exposure' },

  // Date & Time
  0x9003: { key: 'DateTimeOriginal', label: 'Date taken', group: 'Date & Time', formatter: formatExifDate },
  0x9004: { key: 'DateTimeDigitized', label: 'Date digitized', group: 'Date & Time', formatter: formatExifDate },
  0x0132: { key: 'DateTime', label: 'Date modified', group: 'Date & Time', formatter: formatExifDate },
  0x9010: { key: 'OffsetTime', label: 'Timezone offset (modified)', group: 'Date & Time' },
  0x9011: { key: 'OffsetTimeOriginal', label: 'Timezone offset (taken)', group: 'Date & Time' },
  0x9012: { key: 'OffsetTimeDigitized', label: 'Timezone offset (digitized)', group: 'Date & Time' },
  0x9290: { key: 'SubSecTime', label: 'Sub-second time', group: 'Date & Time' },
  0x9291: { key: 'SubSecTimeOriginal', label: 'Sub-second time (taken)', group: 'Date & Time' },
  0x9292: { key: 'SubSecTimeDigitized', label: 'Sub-second time (digitized)', group: 'Date & Time' },

  // Image Info
  0x0112: {
    key: 'Orientation',
    label: 'Orientation',
    group: 'Image Info',
    formatter: (v) => lookupEnum(v, ORIENTATION_LABELS),
  },
  0x011a: { key: 'XResolution', label: 'Horizontal resolution (DPI)', group: 'Image Info' },
  0x011b: { key: 'YResolution', label: 'Vertical resolution (DPI)', group: 'Image Info' },
  0x0128: {
    key: 'ResolutionUnit',
    label: 'Resolution unit',
    group: 'Image Info',
    formatter: (v) => lookupEnum(v, RESOLUTION_UNIT_LABELS),
  },
  0xa001: {
    key: 'ColorSpace',
    label: 'Color space',
    group: 'Image Info',
    formatter: (v) => lookupEnum(v, { 1: 'sRGB', 2: 'Adobe RGB', 0xffff: 'Uncalibrated' }),
  },
  0xa002: { key: 'PixelXDimension', label: 'EXIF width', group: 'Image Info' },
  0xa003: { key: 'PixelYDimension', label: 'EXIF height', group: 'Image Info' },
  0x0100: { key: 'ImageWidth', label: 'TIFF width', group: 'Image Info' },
  0x0101: { key: 'ImageLength', label: 'TIFF height', group: 'Image Info' },
  0x0102: { key: 'BitsPerSample', label: 'Bits per channel', group: 'Image Info' },
  0x0103: { key: 'Compression', label: 'TIFF compression', group: 'Image Info' },
  0x0213: {
    key: 'YCbCrPositioning',
    label: 'Chroma positioning',
    group: 'Image Info',
    formatter: (v) => lookupEnum(v, { 1: 'Centered', 2: 'Co-sited' }),
  },

  // Software
  0x0131: { key: 'Software', label: 'Software / Firmware', group: 'Software' },
  0x000b: { key: 'ProcessingSoftware', label: 'Processing software', group: 'Software' },
  0x013c: { key: 'HostComputer', label: 'Host computer / OS', group: 'Software' },

  // Other
  0x010e: { key: 'ImageDescription', label: 'Image description', group: 'Other' },
  0x9286: { key: 'UserComment', label: 'User comment', group: 'Other', formatter: formatUserComment },
  0xa420: { key: 'ImageUniqueID', label: 'Unique image ID', group: 'Other' },
  0x9000: { key: 'ExifVersion', label: 'EXIF version', group: 'Other', formatter: formatByteVersion },
  0xa000: { key: 'FlashpixVersion', label: 'Flashpix version', group: 'Other', formatter: formatByteVersion },
  0x9c9b: { key: 'XPTitle', label: 'Windows title', group: 'Other', formatter: formatUtf16Le },
  0x9c9c: { key: 'XPComment', label: 'Windows comment', group: 'Other', formatter: formatUtf16Le },
  0x9c9d: { key: 'XPAuthor', label: 'Windows author', group: 'Camera & Device', formatter: formatUtf16Le },
  0x9c9e: { key: 'XPKeywords', label: 'Windows keywords', group: 'Other', formatter: formatUtf16Le },
  0x9c9f: { key: 'XPSubject', label: 'Windows subject', group: 'Other', formatter: formatUtf16Le },
};

const GPS_TAGS: Record<number, TagMeta> = {
  0x0000: { key: 'GPSVersionID', label: 'GPS tag version', group: 'Location', isLocation: true },
  0x0001: { key: 'GPSLatitudeRef', label: 'Latitude hemisphere', group: 'Location', isLocation: true },
  0x0002: { key: 'GPSLatitude', label: 'Latitude (raw DMS)', group: 'Location', isLocation: true },
  0x0003: { key: 'GPSLongitudeRef', label: 'Longitude hemisphere', group: 'Location', isLocation: true },
  0x0004: { key: 'GPSLongitude', label: 'Longitude (raw DMS)', group: 'Location', isLocation: true },
  0x0005: {
    key: 'GPSAltitudeRef',
    label: 'Altitude reference',
    group: 'Location',
    isLocation: true,
    formatter: (v) => (firstNumber(v) === 1 ? 'Below sea level' : 'Above sea level'),
  },
  0x0006: {
    key: 'GPSAltitude',
    label: 'Altitude',
    group: 'Location',
    isLocation: true,
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `${roundClean(n, 2)} m` : formatGenericValue(v);
    },
  },
  0x0007: { key: 'GPSTimeStamp', label: 'GPS time (UTC)', group: 'Date & Time', isLocation: true },
  0x000c: { key: 'GPSSpeedRef', label: 'Speed unit', group: 'Location', isLocation: true },
  0x000d: { key: 'GPSSpeed', label: 'Movement speed', group: 'Location', isLocation: true },
  0x0010: { key: 'GPSImgDirectionRef', label: 'Compass direction ref', group: 'Location', isLocation: true },
  0x0011: {
    key: 'GPSImgDirection',
    label: 'Compass heading',
    group: 'Location',
    isLocation: true,
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `${roundClean(n, 1)}°` : formatGenericValue(v);
    },
  },
  0x0012: { key: 'GPSMapDatum', label: 'Geodetic datum', group: 'Location', isLocation: true },
  0x001b: { key: 'GPSProcessingMethod', label: 'Location method', group: 'Location', isLocation: true },
  0x001d: { key: 'GPSDateStamp', label: 'GPS date', group: 'Date & Time', isLocation: true, formatter: formatExifDate },
  0x001f: {
    key: 'GPSHPositioningError',
    label: 'Position accuracy',
    group: 'Location',
    isLocation: true,
    formatter: (v) => {
      const n = firstNumber(v);
      return n !== undefined ? `±${roundClean(n, 1)} m` : formatGenericValue(v);
    },
  },
};

export interface ParsedTiffOutput {
  tags: MetadataTag[];
  gps: GpsCoordinates | null;
  orientation?: number;
  hasThumbnail: boolean;
  hasDeviceSerial: boolean;
}

/**
 * Parses a TIFF-formatted EXIF payload (starting with 'II' or 'MM').
 */
export function parseTiffExif(tiffBytes: Uint8Array): ParsedTiffOutput {
  const tags: MetadataTag[] = [];
  let gps: GpsCoordinates | null = null;
  let orientation: number | undefined;
  let hasThumbnail = false;
  let hasDeviceSerial = false;

  if (tiffBytes.length < 8) {
    return { tags, gps, orientation, hasThumbnail, hasDeviceSerial };
  }

  const isLe =
    tiffBytes[0] === 0x49 && tiffBytes[1] === 0x49
      ? true
      : tiffBytes[0] === 0x4d && tiffBytes[1] === 0x4d
        ? false
        : null;

  if (isLe === null) {
    return { tags, gps, orientation, hasThumbnail, hasDeviceSerial };
  }

  const view = new DataView(tiffBytes.buffer, tiffBytes.byteOffset, tiffBytes.byteLength);
  const magic = view.getUint16(2, isLe);
  if (magic !== 0x002a) {
    return { tags, gps, orientation, hasThumbnail, hasDeviceSerial };
  }

  const ifd0Offset = view.getUint32(4, isLe);
  let exifIfdOffset = 0;
  let gpsIfdOffset = 0;
  let interopIfdOffset = 0;

  const visitedIfds = new Set<number>();

  const readIfd = (
    offset: number,
    source: MetadataSource,
    catalog: Record<number, TagMeta>
  ): { nextIfdOffset: number; values: Map<number, ParsedTiffValue> } => {
    const values = new Map<number, ParsedTiffValue>();
    if (offset <= 0 || offset + 2 > tiffBytes.length || visitedIfds.has(offset)) {
      return { nextIfdOffset: 0, values };
    }
    visitedIfds.add(offset);

    const count = view.getUint16(offset, isLe);
    if (offset + 2 + count * 12 > tiffBytes.length) {
      return { nextIfdOffset: 0, values };
    }

    for (let i = 0; i < count; i++) {
      const entryOff = offset + 2 + i * 12;
      const tag = view.getUint16(entryOff, isLe);
      const type = view.getUint16(entryOff + 2, isLe);
      const valCount = view.getUint32(entryOff + 4, isLe);
      const valFieldOff = entryOff + 8;

      if (source === 'EXIF (IFD0)') {
        if (tag === 0x8769) {
          exifIfdOffset = view.getUint32(valFieldOff, isLe);
          continue;
        }
        if (tag === 0x8825) {
          gpsIfdOffset = view.getUint32(valFieldOff, isLe);
          continue;
        }
      }
      if (source === 'EXIF (Camera)' && tag === 0xa005) {
        interopIfdOffset = view.getUint32(valFieldOff, isLe);
        continue;
      }

      const parsed = parseTiffEntryValue(tiffBytes, view, isLe, tag, type, valCount, valFieldOff);
      if (!parsed) continue;
      values.set(tag, parsed);

      if (tag === 0x0112 && source === 'EXIF (IFD0)') {
        const ori = firstNumber(parsed);
        if (ori !== undefined) orientation = ori;
      }

      const meta = catalog[tag];
      const tagHex = `0x${tag.toString(16).toUpperCase().padStart(4, '0')}`;
      const label = meta?.label ?? `Tag ${tagHex}`;
      const formatted = meta?.formatter ? meta.formatter(parsed, values) : formatGenericValue(parsed);

      if (meta?.isDeviceSerial && formatted) {
        hasDeviceSerial = true;
      }

      if (tag === 0x927c && source === 'EXIF (Camera)') {
        tags.push({
          id: `${source}:${tagHex}`,
          tagId: `${tagHex} (MakerNote)`,
          label: 'Manufacturer maker notes',
          value: `Embedded binary block (${parsed.rawBytes.length} bytes)`,
          group: 'Other',
          source,
          isHiddenMetadata: true,
        });
        continue;
      }

      // Skip raw GPS DMS/Ref entries from generic list if we'll summarize Latitude/Longitude cleanly,
      // OR keep them in tags with clear labels for the searchable table!
      tags.push({
        id: `${source}:${tagHex}`,
        tagId: meta ? `${tagHex} (${meta.key})` : tagHex,
        label,
        value: formatted,
        group: meta?.group ?? 'Other',
        source,
        isHiddenMetadata: true,
        isLocation: meta?.isLocation,
        isDeviceSerial: meta?.isDeviceSerial,
      });
    }

    const nextOffPos = offset + 2 + count * 12;
    const nextIfdOffset = nextOffPos + 4 <= tiffBytes.length ? view.getUint32(nextOffPos, isLe) : 0;
    return { nextIfdOffset, values };
  };

  const ifd0 = readIfd(ifd0Offset, 'EXIF (IFD0)', IFD0_EXIF_TAGS);

  if (exifIfdOffset > 0) {
    readIfd(exifIfdOffset, 'EXIF (Camera)', IFD0_EXIF_TAGS);
  }

  if (interopIfdOffset > 0) {
    readIfd(interopIfdOffset, 'EXIF (Interop)', {
      0x0001: { key: 'InteropIndex', label: 'Interoperability index', group: 'Other' },
      0x0002: { key: 'InteropVersion', label: 'Interoperability version', group: 'Other', formatter: formatByteVersion },
    });
  }

  if (gpsIfdOffset > 0) {
    const gpsIfd = readIfd(gpsIfdOffset, 'EXIF (GPS)', GPS_TAGS);
    gps = buildGpsSummary(gpsIfd.values);
    if (gps) {
      tags.unshift(
        {
          id: 'GPS:LatitudeSummary',
          tagId: 'GPSLatitude',
          label: 'Latitude',
          value: `${gps.latitude.toFixed(6)}° (${gps.latitudeDms})`,
          rawValue: String(gps.latitude),
          group: 'Location',
          source: 'EXIF (GPS)',
          isHiddenMetadata: true,
          isLocation: true,
        },
        {
          id: 'GPS:LongitudeSummary',
          tagId: 'GPSLongitude',
          label: 'Longitude',
          value: `${gps.longitude.toFixed(6)}° (${gps.longitudeDms})`,
          rawValue: String(gps.longitude),
          group: 'Location',
          source: 'EXIF (GPS)',
          isHiddenMetadata: true,
          isLocation: true,
        }
      );
      if (gps.altitude !== undefined) {
        tags.splice(2, 0, {
          id: 'GPS:AltitudeSummary',
          tagId: 'GPSAltitude',
          label: 'Altitude',
          value: `${gps.altitude} m (${gps.altitudeRef ?? 'Above sea level'})`,
          rawValue: String(gps.altitude),
          group: 'Location',
          source: 'EXIF (GPS)',
          isHiddenMetadata: true,
          isLocation: true,
        });
      }
    }
  }

  // Check IFD1 for embedded JPEG thumbnail
  if (ifd0.nextIfdOffset > 0 && ifd0.nextIfdOffset + 2 <= tiffBytes.length) {
    const ifd1 = readIfd(ifd0.nextIfdOffset, 'EXIF (Thumbnail)', {
      0x0201: { key: 'JPEGInterchangeFormat', label: 'Thumbnail offset', group: 'Other' },
      0x0202: { key: 'JPEGInterchangeFormatLength', label: 'Embedded thumbnail size', group: 'Other', formatter: (v) => `${firstNumber(v) ?? 0} bytes` },
      0x0103: { key: 'ThumbnailCompression', label: 'Thumbnail compression', group: 'Other' },
    });
    if (ifd1.values.size > 0 || ifd1.values.has(0x0201)) {
      hasThumbnail = true;
      const thumbLen = firstNumber(ifd1.values.get(0x0202));
      tags.push({
        id: 'EXIF:ThumbnailPresent',
        tagId: 'IFD1 Thumbnail',
        label: 'Embedded thumbnail',
        value: thumbLen ? `Yes (${thumbLen} bytes)` : 'Yes (embedded preview)',
        group: 'Other',
        source: 'EXIF (Thumbnail)',
        isHiddenMetadata: true,
      });
    }
  }

  return { tags, gps, orientation, hasThumbnail, hasDeviceSerial };
}

function buildGpsSummary(values: Map<number, ParsedTiffValue>): GpsCoordinates | null {
  const latVal = values.get(0x0002);
  const lonVal = values.get(0x0004);
  if (!latVal?.rationals || latVal.rationals.length < 3 || !lonVal?.rationals || lonVal.rationals.length < 3) {
    return null;
  }

  const latRef = (values.get(0x0001)?.text || 'N').toUpperCase();
  const lonRef = (values.get(0x0003)?.text || 'E').toUpperCase();

  let latitude =
    latVal.rationals[0].value +
    latVal.rationals[1].value / 60 +
    latVal.rationals[2].value / 3600;
  let longitude =
    lonVal.rationals[0].value +
    lonVal.rationals[1].value / 60 +
    lonVal.rationals[2].value / 3600;

  if (latRef.startsWith('S')) latitude = -Math.abs(latitude);
  if (lonRef.startsWith('W')) longitude = -Math.abs(longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;

  let altitude: number | undefined;
  let altitudeRef: 'Above sea level' | 'Below sea level' | undefined;
  const altVal = values.get(0x0006);
  const altNum = altVal ? firstNumber(altVal) : undefined;
  if (altNum !== undefined) {
    const isBelow = firstNumber(values.get(0x0005)) === 1;
    altitudeRef = isBelow ? 'Below sea level' : 'Above sea level';
    altitude = roundClean(isBelow ? -Math.abs(altNum) : altNum, 2);
  }

  let timestamp: string | undefined;
  const dateStr = values.get(0x001d)?.text;
  const timeVal = values.get(0x0007)?.rationals;
  if (timeVal && timeVal.length >= 3) {
    const hh = String(Math.floor(timeVal[0].value)).padStart(2, '0');
    const mm = String(Math.floor(timeVal[1].value)).padStart(2, '0');
    const ss = String(Math.floor(timeVal[2].value)).padStart(2, '0');
    timestamp = dateStr ? `${dateStr.replace(/:/g, '-')} ${hh}:${mm}:${ss} UTC` : `${hh}:${mm}:${ss} UTC`;
  } else if (dateStr) {
    timestamp = dateStr.replace(/:/g, '-');
  }

  return {
    latitude: Math.round(latitude * 1_000_000) / 1_000_000,
    longitude: Math.round(longitude * 1_000_000) / 1_000_000,
    altitude,
    altitudeRef,
    latitudeDms: formatDms(latitude, true),
    longitudeDms: formatDms(longitude, false),
    timestamp,
    openStreetMapUrl: buildOpenStreetMapUrl(latitude, longitude),
  };
}

function parseTiffEntryValue(
  tiffBytes: Uint8Array,
  view: DataView,
  isLe: boolean,
  tag: number,
  type: number,
  count: number,
  valFieldOff: number
): ParsedTiffValue | null {
  const unitSize = TYPE_BYTE_SIZE[type];
  if (!unitSize || count > 2_000_000) return null;

  const byteLen = unitSize * count;
  let dataStart = valFieldOff;
  if (byteLen > 4) {
    const ptr = view.getUint32(valFieldOff, isLe);
    if (ptr + byteLen > tiffBytes.length) return null;
    dataStart = ptr;
  } else if (valFieldOff + byteLen > tiffBytes.length) {
    return null;
  }

  const rawBytes = tiffBytes.subarray(dataStart, dataStart + byteLen);
  const parsed: ParsedTiffValue = { tag, type, count, rawBytes };

  if (type === 2) {
    parsed.text = decodeUtf8(rawBytes);
    return parsed;
  }

  if (type === 5 || type === 10) {
    const rationals: Array<{ num: number; den: number; value: number }> = [];
    for (let i = 0; i < count; i++) {
      const off = dataStart + i * 8;
      const num = type === 10 ? view.getInt32(off, isLe) : view.getUint32(off, isLe);
      const den = type === 10 ? view.getInt32(off + 4, isLe) : view.getUint32(off + 4, isLe);
      rationals.push({ num, den, value: den !== 0 ? num / den : 0 });
    }
    parsed.rationals = rationals;
    return parsed;
  }

  if (type === 1 || type === 3 || type === 4 || type === 6 || type === 8 || type === 9) {
    const numbers: number[] = [];
    const maxItems = Math.min(count, 64);
    for (let i = 0; i < maxItems; i++) {
      const off = dataStart + i * unitSize;
      switch (type) {
        case 1:
          numbers.push(view.getUint8(off));
          break;
        case 6:
          numbers.push(view.getInt8(off));
          break;
        case 3:
          numbers.push(view.getUint16(off, isLe));
          break;
        case 8:
          numbers.push(view.getInt16(off, isLe));
          break;
        case 4:
          numbers.push(view.getUint32(off, isLe));
          break;
        case 9:
          numbers.push(view.getInt32(off, isLe));
          break;
      }
    }
    parsed.numbers = numbers;
  }

  return parsed;
}

function firstNumber(v?: ParsedTiffValue): number | undefined {
  if (!v) return undefined;
  if (v.numbers && v.numbers.length > 0) return v.numbers[0];
  if (v.rationals && v.rationals.length > 0) return v.rationals[0].value;
  return undefined;
}

function roundClean(num: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
}

function lookupEnum(v: ParsedTiffValue, table: Record<number, string>): string {
  const n = firstNumber(v);
  if (n === undefined) return formatGenericValue(v);
  return table[n] ?? `Unknown (${n})`;
}

function formatExposureTime(v: ParsedTiffValue): string {
  const r = v.rationals?.[0];
  if (!r || r.den === 0) return formatGenericValue(v);
  if (r.value >= 1) return `${roundClean(r.value, 2)} s`;
  if (r.value > 0) {
    const inv = Math.round(1 / r.value);
    return `1/${inv} s`;
  }
  return '0 s';
}

function formatExifDate(v: ParsedTiffValue): string {
  const text = v.text || '';
  const match = text.match(/^(\d{4}):(\d{2}):(\d{2})(.*)$/);
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}${match[4]}`;
  }
  return text;
}

function formatByteVersion(v: ParsedTiffValue): string {
  const raw = decodeUtf8(v.rawBytes);
  if (/^\d{4}$/.test(raw)) {
    return `${raw.slice(0, 2)}.${raw.slice(2)}`;
  }
  return raw || formatGenericValue(v);
}

function formatUtf16Le(v: ParsedTiffValue): string {
  const chars: string[] = [];
  for (let i = 0; i + 1 < v.rawBytes.length; i += 2) {
    const code = v.rawBytes[i] | (v.rawBytes[i + 1] << 8);
    if (code === 0) break;
    chars.push(String.fromCharCode(code));
  }
  return chars.join('').trim();
}

function formatUserComment(v: ParsedTiffValue): string {
  if (v.rawBytes.length <= 8) return decodeUtf8(v.rawBytes);
  const prefix = decodeUtf8(v.rawBytes.subarray(0, 8));
  const rest = v.rawBytes.subarray(8);
  if (prefix.startsWith('UNICODE')) {
    return formatUtf16Le({ ...v, rawBytes: rest });
  }
  return decodeUtf8(rest);
}

function formatGenericValue(v: ParsedTiffValue): string {
  if (v.text !== undefined) return v.text || '(empty)';
  if (v.rationals && v.rationals.length > 0) {
    if (v.rationals.length === 1) {
      return String(roundClean(v.rationals[0].value, 4));
    }
    return v.rationals.map((r) => roundClean(r.value, 4)).join(', ');
  }
  if (v.numbers && v.numbers.length > 0) {
    return v.numbers.join(', ');
  }
  if (v.rawBytes.length <= 16) {
    return Array.from(v.rawBytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ');
  }
  return `Binary (${v.rawBytes.length} bytes)`;
}

// ═══════════════════════════════════════════════════════════════════════════
// SURGICAL GPS-ONLY STRIPPING (REBUILDS TIFF WITHOUT GPS IFD OR GPS BYTES)
// ═══════════════════════════════════════════════════════════════════════════

interface WritableIfdEntry {
  tag: number;
  type: number;
  count: number;
  valueBytes: Uint8Array;
  subIfdEntries?: WritableIfdEntry[];
}

/**
 * Extracts EXIF Orientation (0x0112) from a TIFF block and serializes a minimal,
 * strictly orientation-only TIFF IFD0 (containing ONLY tag 0x0112, zero camera/GPS/
 * date/serial/thumbnail tags). Returns null if orientation is absent or normal (1).
 */
export function extractOrientationOnlyTiff(tiffBytes: Uint8Array): Uint8Array | null {
  const { orientation } = parseTiffExif(tiffBytes);
  if (orientation === undefined || orientation < 2 || orientation > 8) {
    return null;
  }

  const out = new Uint8Array(26);
  const view = new DataView(out.buffer);
  out[0] = 0x49; // 'I'
  out[1] = 0x49; // 'I'
  view.setUint16(2, 0x002a, true);
  view.setUint32(4, 8, true); // IFD0 offset
  view.setUint16(8, 1, true); // 1 entry
  view.setUint16(10, 0x0112, true); // Orientation tag
  view.setUint16(12, 3, true); // SHORT
  view.setUint32(14, 1, true); // count = 1
  view.setUint16(18, orientation, true);
  // bytes 22..25 remain 0 (nextIFD = 0)
  return out;
}

/**
 * Rebuilds a TIFF/EXIF binary block without the GPSInfoIFD (tag 0x8825) and without
 * any GPS coordinates/bytes in the resulting buffer.
 * Preserves IFD0, ExifIFD, InteropIFD, and IFD1 thumbnail cleanly.
 */
export function stripGpsFromTiff(
  tiffBytes: Uint8Array,
  options?: { stripOrientation?: boolean }
): Uint8Array | null {
  if (tiffBytes.length < 8) return tiffBytes;

  const isLe =
    tiffBytes[0] === 0x49 && tiffBytes[1] === 0x49
      ? true
      : tiffBytes[0] === 0x4d && tiffBytes[1] === 0x4d
        ? false
        : null;
  if (isLe === null) return tiffBytes;

  const view = new DataView(tiffBytes.buffer, tiffBytes.byteOffset, tiffBytes.byteLength);
  if (view.getUint16(2, isLe) !== 0x002a) return tiffBytes;

  const ifd0Offset = view.getUint32(4, isLe);
  const visited = new Set<number>();

  const collectIfd = (
    offset: number,
    isIfd0: boolean,
    isExifIfd: boolean
  ): { entries: WritableIfdEntry[]; nextIfdOffset: number; thumbData?: Uint8Array; thumbOffsetIdx?: number } => {
    const entries: WritableIfdEntry[] = [];
    if (offset <= 0 || offset + 2 > tiffBytes.length || visited.has(offset)) {
      return { entries, nextIfdOffset: 0 };
    }
    visited.add(offset);

    const count = view.getUint16(offset, isLe);
    if (offset + 2 + count * 12 > tiffBytes.length) {
      return { entries, nextIfdOffset: 0 };
    }

    let thumbOffsetVal = 0;
    let thumbLenVal = 0;

    for (let i = 0; i < count; i++) {
      const entryOff = offset + 2 + i * 12;
      const tag = view.getUint16(entryOff, isLe);
      const type = view.getUint16(entryOff + 2, isLe);
      const valCount = view.getUint32(entryOff + 4, isLe);
      const valFieldOff = entryOff + 8;

      // Drop GPSInfoIFDPointer completely!
      if (isIfd0 && tag === 0x8825) {
        continue;
      }
      if (isIfd0 && options?.stripOrientation && tag === 0x0112) {
        continue;
      }

      const unitSize = TYPE_BYTE_SIZE[type];
      if (!unitSize || valCount > 2_000_000) continue;
      const byteLen = unitSize * valCount;

      // Sub-IFD pointers
      if (isIfd0 && tag === 0x8769) {
        const subOff = view.getUint32(valFieldOff, isLe);
        const sub = collectIfd(subOff, false, true);
        if (sub.entries.length > 0) {
          entries.push({
            tag,
            type: 4,
            count: 1,
            valueBytes: new Uint8Array(4),
            subIfdEntries: sub.entries,
          });
        }
        continue;
      }

      if (isExifIfd && tag === 0xa005) {
        const interopOff = view.getUint32(valFieldOff, isLe);
        const interop = collectIfd(interopOff, false, false);
        if (interop.entries.length > 0) {
          entries.push({
            tag,
            type: 4,
            count: 1,
            valueBytes: new Uint8Array(4),
            subIfdEntries: interop.entries,
          });
        }
        continue;
      }

      if (!isIfd0 && !isExifIfd) {
        if (tag === 0x0201) thumbOffsetVal = view.getUint32(valFieldOff, isLe);
        if (tag === 0x0202) thumbLenVal = view.getUint32(valFieldOff, isLe);
      }

      let valueBytes: Uint8Array;
      if (byteLen <= 4) {
        valueBytes = tiffBytes.slice(valFieldOff, valFieldOff + 4);
      } else {
        const ptr = view.getUint32(valFieldOff, isLe);
        if (ptr + byteLen > tiffBytes.length) continue;
        valueBytes = tiffBytes.slice(ptr, ptr + byteLen);
      }

      entries.push({ tag, type, count: valCount, valueBytes });
    }

    let thumbData: Uint8Array | undefined;
    let thumbOffsetIdx: number | undefined;
    if (!isIfd0 && !isExifIfd && thumbOffsetVal > 0 && thumbLenVal > 0 && thumbOffsetVal + thumbLenVal <= tiffBytes.length) {
      thumbData = tiffBytes.slice(thumbOffsetVal, thumbOffsetVal + thumbLenVal);
      thumbOffsetIdx = entries.findIndex((e) => e.tag === 0x0201);
    }

    const nextOffPos = offset + 2 + count * 12;
    const nextIfdOffset = nextOffPos + 4 <= tiffBytes.length ? view.getUint32(nextOffPos, isLe) : 0;
    return { entries, nextIfdOffset, thumbData, thumbOffsetIdx };
  };

  const ifd0 = collectIfd(ifd0Offset, true, false);
  if (ifd0.entries.length === 0) {
    return null;
  }

  const ifd1 = ifd0.nextIfdOffset > 0 ? collectIfd(ifd0.nextIfdOffset, false, false) : null;

  // Serialize cleanly from offset 8
  const chunks: Uint8Array[] = [];
  let cursor = 8;

  const header = new Uint8Array(8);
  const hView = new DataView(header.buffer);
  header[0] = isLe ? 0x49 : 0x4d;
  header[1] = isLe ? 0x49 : 0x4d;
  hView.setUint16(2, 0x002a, isLe);
  hView.setUint32(4, 8, isLe);
  chunks.push(header);

  const serializeIfd = (
    entries: WritableIfdEntry[],
    hasNextIfd: boolean,
    extraBlob?: Uint8Array,
    extraPtrTag?: number
  ): { nextOffsetPlaceholderPos?: number } => {
    const ifdStart = cursor;
    const dirLen = 2 + entries.length * 12 + 4;
    const dirBytes = new Uint8Array(dirLen);
    const dView = new DataView(dirBytes.buffer);
    dView.setUint16(0, entries.length, isLe);
    chunks.push(dirBytes);
    cursor += dirLen;

    const dataChunks: Uint8Array[] = [];

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const entryOff = 2 + i * 12;
      dView.setUint16(entryOff, entry.tag, isLe);
      dView.setUint16(entryOff + 2, entry.type, isLe);
      dView.setUint32(entryOff + 4, entry.count, isLe);

      if (entry.subIfdEntries) {
        // Defer sub-IFD serialization after this IFD's value data
        continue;
      }

      if (extraPtrTag !== undefined && entry.tag === extraPtrTag && extraBlob) {
        // Will point to extraBlob placed right after value data
        continue;
      }

      const unitSize = TYPE_BYTE_SIZE[entry.type] || 1;
      const byteLen = unitSize * entry.count;
      if (byteLen <= 4) {
        dirBytes.set(entry.valueBytes.subarray(0, 4), entryOff + 8);
      } else {
        dView.setUint32(entryOff + 8, cursor, isLe);
        const paddedLen = entry.valueBytes.length + (entry.valueBytes.length % 2);
        const padded = new Uint8Array(paddedLen);
        padded.set(entry.valueBytes);
        dataChunks.push(padded);
        cursor += paddedLen;
      }
    }

    if (extraBlob && extraPtrTag !== undefined) {
      const idx = entries.findIndex((e) => e.tag === extraPtrTag);
      if (idx >= 0) {
        dView.setUint32(2 + idx * 12 + 8, cursor, isLe);
        const paddedLen = extraBlob.length + (extraBlob.length % 2);
        const padded = new Uint8Array(paddedLen);
        padded.set(extraBlob);
        dataChunks.push(padded);
        cursor += paddedLen;
      }
    }

    for (const dc of dataChunks) {
      chunks.push(dc);
    }

    // Serialize any sub-IFDs now
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.subIfdEntries) {
        dView.setUint32(2 + i * 12 + 8, cursor, isLe);
        serializeIfd(entry.subIfdEntries, false);
      }
    }

    const nextPos = ifdStart + 2 + entries.length * 12;
    if (hasNextIfd) {
      dView.setUint32(2 + entries.length * 12, cursor, isLe);
    } else {
      dView.setUint32(2 + entries.length * 12, 0, isLe);
    }

    return { nextOffsetPlaceholderPos: nextPos };
  };

  const hasIfd1 = Boolean(ifd1 && ifd1.entries.length > 0);
  serializeIfd(ifd0.entries, hasIfd1);
  if (hasIfd1 && ifd1) {
    serializeIfd(ifd1.entries, false, ifd1.thumbData, ifd1.thumbData ? 0x0201 : undefined);
  }

  return concatUint8Arrays(chunks);
}
