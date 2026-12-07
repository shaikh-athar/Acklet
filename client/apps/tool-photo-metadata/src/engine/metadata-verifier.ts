// apps/tool-photo-metadata/src/engine/metadata-verifier.ts
import {
  RemovalOptions,
  SupportedImageFormat,
  VerificationResult,
} from './metadata.models';
import {
  bytesMatchAscii,
  computePngChunkCrc,
  decodeLatin1,
  decodeUtf8,
  detectImageFormat,
  inflateDeflateBytes,
  readAsciiString,
  readUint16BE,
  readUint32BE,
  readUint32LE,
} from './binary-reader.util';
import {
  verifyBmp,
  verifyGif,
  verifyIco,
  verifySvg,
} from './gif-bmp-svg-ico-metadata.handler';
import { verifyTiffContainer } from './tiff-container-metadata.handler';
import { verifyIsobmff } from './isobmff-metadata.handler';
import { verifyRaw } from './raw-metadata.handler';

const XMP_LOCATION_RE =
  /(exif:GPS[A-Za-z0-9_]*|photoshop:(?:City|State|Country)|Iptc4xmpCore:(?:Location|CountryCode)|Iptc4xmpExt:(?:LocationShown|LocationCreated|Location))/i;

/**
 * Independent second-reader verifier: re-reads cleaned output bytes from scratch
 * (without trusting the cleaner's internal state) to verify container validity
 * and confirm EXIF, XMP, IPTC, comments, and/or GPS are gone.
 */
export async function verifyCleanedOutput(
  cleanedBytes: Uint8Array,
  expectedFormat: SupportedImageFormat,
  options: RemovalOptions,
  fileName?: string
): Promise<VerificationResult> {
  const detected = detectImageFormat(cleanedBytes, fileName);
  if (detected !== expectedFormat) {
    return {
      passed: false,
      formatValid: false,
      exifPresent: false,
      xmpPresent: false,
      iptcPresent: false,
      gpsPresent: false,
      commentsPresent: false,
      errorMessage: `Output file signature check failed (expected ${expectedFormat.toUpperCase()}).`,
      details: 'Invalid file signature after cleaning.',
    };
  }

  switch (expectedFormat) {
    case 'jpeg':
      return verifyJpeg(cleanedBytes, options);
    case 'png':
    case 'apng':
      return verifyPng(cleanedBytes, options);
    case 'webp':
      return verifyWebp(cleanedBytes, options);
    case 'gif':
      return verifyGif(cleanedBytes, options);
    case 'bmp':
      return verifyBmp(cleanedBytes, options);
    case 'svg':
      return verifySvg(cleanedBytes, options);
    case 'tiff':
      return verifyTiffContainer(cleanedBytes, options);
    case 'avif':
    case 'heic':
    case 'jxl':
      return verifyIsobmff(cleanedBytes, expectedFormat, options);
    case 'ico':
      return verifyIco(cleanedBytes, options);
    case 'raw':
      return verifyRaw(cleanedBytes, fileName, options);
  }
}

interface TiffPresenceInfo {
  hasGpsIfd: boolean;
  hasOrientation: boolean;
  isStrictlyOrientationOnly: boolean;
}

function inspectTiffPresence(tiffBytes: Uint8Array): TiffPresenceInfo {
  const empty: TiffPresenceInfo = {
    hasGpsIfd: false,
    hasOrientation: false,
    isStrictlyOrientationOnly: false,
  };
  if (tiffBytes.length < 8) return empty;
  const isLe =
    tiffBytes[0] === 0x49 && tiffBytes[1] === 0x49
      ? true
      : tiffBytes[0] === 0x4d && tiffBytes[1] === 0x4d
        ? false
        : null;
  if (isLe === null) return empty;

  const view = new DataView(tiffBytes.buffer, tiffBytes.byteOffset, tiffBytes.byteLength);
  if (view.getUint16(2, isLe) !== 0x002a) return empty;

  const ifd0Off = view.getUint32(4, isLe);
  if (ifd0Off <= 0 || ifd0Off + 2 > tiffBytes.length) return empty;

  const count = view.getUint16(ifd0Off, isLe);
  if (ifd0Off + 2 + count * 12 > tiffBytes.length) return empty;

  let hasGpsIfd = false;
  let hasOrientation = false;
  let orientationValidType = false;

  for (let i = 0; i < count; i++) {
    const entryOff = ifd0Off + 2 + i * 12;
    const tag = view.getUint16(entryOff, isLe);
    if (tag === 0x8825) hasGpsIfd = true;
    if (tag === 0x0112) {
      hasOrientation = true;
      const type = view.getUint16(entryOff + 2, isLe);
      const valCount = view.getUint32(entryOff + 4, isLe);
      orientationValidType = type === 3 && valCount === 1;
    }
  }

  const nextOffPos = ifd0Off + 2 + count * 12;
  const nextIfdOffset = nextOffPos + 4 <= tiffBytes.length ? view.getUint32(nextOffPos, isLe) : 0;
  const isStrictlyOrientationOnly =
    count === 1 && hasOrientation && orientationValidType && !hasGpsIfd && nextIfdOffset === 0;

  return { hasGpsIfd, hasOrientation, isStrictlyOrientationOnly };
}

function app13ContainsIptcLocation(app13Payload: Uint8Array): boolean {
  let offset = bytesMatchAscii(app13Payload, 0, 'Photoshop 3.0\0') ? 14 : 0;
  const locDatasets = new Set([27, 28, 90, 92, 95, 100, 101]);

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

    if (resourceId === 0x0404) {
      let p = dataStart;
      while (p + 5 <= dataEnd) {
        if (app13Payload[p] !== 0x1c) break;
        const record = app13Payload[p + 1];
        const dataset = app13Payload[p + 2];
        const len = readUint16BE(app13Payload, p + 3);
        if (record === 2 && locDatasets.has(dataset)) return true;
        p += 5 + len;
      }
    }
    offset = dataStart + dataSize + (dataSize % 2);
  }
  return false;
}

function verifyJpeg(bytes: Uint8Array, options: RemovalOptions): VerificationResult {
  let pos = 2;
  let hasSof = false;
  let hasSos = false;
  let hasEoi = false;

  let exifPresent = false;
  let xmpPresent = false;
  let iptcPresent = false;
  let gpsPresent = false;
  let commentsPresent = false;
  let extraMetadataAppPresent = false;
  let iccPresent = false;
  let orientationPresent = false;

  while (pos < bytes.length) {
    if (bytes[pos] !== 0xff) {
      pos++;
      continue;
    }
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    if (pos >= bytes.length) break;

    const marker = bytes[pos++];
    if (marker === 0xd9) {
      hasEoi = true;
      break;
    }
    if (marker === 0x00 || marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }

    if (pos + 2 > bytes.length) break;
    const len = readUint16BE(bytes, pos);
    if (len < 2 || pos + len > bytes.length) {
      return {
        passed: false,
        formatValid: false,
        exifPresent,
        xmpPresent,
        iptcPresent,
        gpsPresent,
        commentsPresent,
        errorMessage: 'Output JPEG structure is corrupted.',
        details: 'Corrupted segment length detected during verification.',
      };
    }

    const payload = bytes.subarray(pos + 2, pos + len);
    pos += len;

    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
      hasSof = true;
    } else if (marker === 0xda) {
      hasSos = true;
      // Scan past entropy data
      while (pos + 1 < bytes.length) {
        if (bytes[pos] === 0xff) {
          const next = bytes[pos + 1];
          if (next === 0x00) {
            pos += 2;
            continue;
          }
          if (next === 0xff) {
            pos++;
            continue;
          }
          if (next >= 0xd0 && next <= 0xd7) {
            pos += 2;
            continue;
          }
          break;
        }
        pos++;
      }
    } else if (marker === 0xe1) {
      if (bytesMatchAscii(payload, 0, 'Exif\0\0')) {
        const tiffInfo = inspectTiffPresence(payload.subarray(6));
        if (tiffInfo.hasOrientation) orientationPresent = true;
        if (tiffInfo.hasGpsIfd) gpsPresent = true;
        if (!(options.keepColorProfileAndOrientation && tiffInfo.isStrictlyOrientationOnly)) {
          exifPresent = true;
        }
      } else if (
        bytesMatchAscii(payload, 0, 'http://ns.adobe.com/xap/1.0/\0') ||
        bytesMatchAscii(payload, 0, 'http://ns.adobe.com/xmp/extension/\0')
      ) {
        xmpPresent = true;
        const xml = decodeUtf8(payload);
        if (XMP_LOCATION_RE.test(xml)) {
          gpsPresent = true;
        }
      } else {
        extraMetadataAppPresent = true;
      }
    } else if (marker === 0xe2) {
      if (bytesMatchAscii(payload, 0, 'ICC_PROFILE\0')) {
        iccPresent = true;
      }
    } else if (marker === 0xed) {
      iptcPresent = true;
      if (app13ContainsIptcLocation(payload)) {
        gpsPresent = true;
      }
    } else if (marker === 0xfe) {
      commentsPresent = true;
    } else if (marker === 0xee) {
      if (bytesMatchAscii(payload, 0, 'Adobe\0') && payload.length === 12) {
        iccPresent = true;
      } else {
        extraMetadataAppPresent = true;
      }
    } else if ((marker >= 0xe3 && marker <= 0xec) || marker === 0xef) {
      extraMetadataAppPresent = true;
    }
  }

  const formatValid = hasSof && hasSos && hasEoi;
  if (!formatValid) {
    return {
      passed: false,
      formatValid: false,
      exifPresent,
      xmpPresent,
      iptcPresent,
      gpsPresent,
      commentsPresent,
      errorMessage: 'Output JPEG is missing required image frame or scan markers.',
      details: 'JPEG frame validation failed.',
    };
  }

  const disallowedColorOrOri = !options.keepColorProfileAndOrientation && (iccPresent || orientationPresent);

  if (options.mode === 'all') {
    const clean =
      !exifPresent &&
      !xmpPresent &&
      !iptcPresent &&
      !gpsPresent &&
      !commentsPresent &&
      !extraMetadataAppPresent &&
      !disallowedColorOrOri;
    return {
      passed: clean,
      formatValid: true,
      exifPresent,
      xmpPresent,
      iptcPresent,
      gpsPresent,
      commentsPresent,
      errorMessage: clean ? undefined : 'Verification failed: hidden metadata segments still remain in the JPEG file.',
      details: clean
        ? 'Verified clean: 0 EXIF, XMP, IPTC, or comment segments remain.'
        : 'Residual metadata detected during second-pass JPEG scan.',
    };
  }

  // location-only mode
  const cleanLocation = !gpsPresent && !disallowedColorOrOri;
  return {
    passed: cleanLocation,
    formatValid: true,
    exifPresent,
    xmpPresent,
    iptcPresent,
    gpsPresent,
    commentsPresent,
    errorMessage: cleanLocation
      ? undefined
      : gpsPresent
        ? 'Verification failed: GPS or location metadata still remains in the JPEG file.'
        : 'Verification failed: color profile or orientation metadata still remains.',
    details: cleanLocation
      ? 'Verified: 0 GPS or location tags remain.'
      : 'Residual location or disallowed profile/orientation metadata detected during second-pass JPEG scan.',
  };
}

async function verifyPng(bytes: Uint8Array, options: RemovalOptions): Promise<VerificationResult> {
  let pos = 8;
  let firstChunk = true;
  let hasIhdr = false;
  let hasIdat = false;
  let hasIend = false;

  let exifPresent = false;
  let xmpPresent = false;
  let iptcPresent = false;
  let gpsPresent = false;
  let commentsPresent = false;
  let iccPresent = false;
  let orientationPresent = false;

  while (pos + 12 <= bytes.length) {
    const len = readUint32BE(bytes, pos);
    if (pos + 12 + len > bytes.length) {
      return {
        passed: false,
        formatValid: false,
        exifPresent,
        xmpPresent,
        iptcPresent,
        gpsPresent,
        commentsPresent,
        errorMessage: 'Output PNG has an invalid chunk length.',
        details: 'PNG chunk bounds check failed.',
      };
    }

    const typeBytes = bytes.subarray(pos + 4, pos + 8);
    const type = readAsciiString(typeBytes, 0, 4);
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    const storedCrc = readUint32BE(bytes, pos + 8 + len);
    const expectedCrc = computePngChunkCrc(typeBytes, data);

    if (storedCrc !== expectedCrc) {
      return {
        passed: false,
        formatValid: false,
        exifPresent,
        xmpPresent,
        iptcPresent,
        gpsPresent,
        commentsPresent,
        errorMessage: `Output PNG CRC check failed on chunk "${type}".`,
        details: 'PNG chunk CRC mismatch.',
      };
    }

    if (firstChunk && type !== 'IHDR') {
      return {
        passed: false,
        formatValid: false,
        exifPresent,
        xmpPresent,
        iptcPresent,
        gpsPresent,
        commentsPresent,
        errorMessage: 'Output PNG does not start with IHDR.',
        details: 'Missing IHDR at start of PNG.',
      };
    }
    firstChunk = false;

    if (type === 'IHDR') hasIhdr = true;
    if (type === 'IDAT') hasIdat = true;
    if (type === 'IEND') {
      hasIend = true;
      break;
    }

    if (type === 'eXIf') {
      const tiff = bytesMatchAscii(data, 0, 'Exif\0\0') ? data.subarray(6) : data;
      const tiffInfo = inspectTiffPresence(tiff);
      if (tiffInfo.hasOrientation) orientationPresent = true;
      if (tiffInfo.hasGpsIfd) gpsPresent = true;
      if (!(options.keepColorProfileAndOrientation && tiffInfo.isStrictlyOrientationOnly)) {
        exifPresent = true;
      }
    } else if (type === 'iCCP' || type === 'sRGB') {
      iccPresent = true;
    } else if (type === 'tIME') {
      commentsPresent = true;
    } else if (type === 'tEXt' || type === 'zTXt' || type === 'iTXt') {
      const nul = data.indexOf(0);
      const keyword = nul > 0 ? decodeLatin1(data.subarray(0, nul)) : '';
      let text = '';
      if (type === 'tEXt' && nul >= 0) {
        text = decodeLatin1(data.subarray(nul + 1));
      } else if (type === 'zTXt' && nul >= 0 && nul + 2 <= data.length) {
        const inf = await inflateDeflateBytes(data.subarray(nul + 2));
        if (inf) text = decodeLatin1(inf);
      } else if (type === 'iTXt' && nul >= 0 && nul + 3 <= data.length) {
        const compFlag = data[nul + 1];
        const nul2 = data.indexOf(0, nul + 3);
        const nul3 = nul2 >= 0 ? data.indexOf(0, nul2 + 1) : -1;
        if (nul3 >= 0) {
          const raw = data.subarray(nul3 + 1);
          if (compFlag === 1) {
            const inf = await inflateDeflateBytes(raw);
            if (inf) text = decodeUtf8(inf);
          } else {
            text = decodeUtf8(raw);
          }
        }
      }

      if (keyword === 'XML:com.adobe.xmp' || keyword.toLowerCase() === 'raw profile type xmp' || text.includes('<x:xmpmeta')) {
        xmpPresent = true;
        if (XMP_LOCATION_RE.test(text)) gpsPresent = true;
      } else if (keyword.toLowerCase() === 'raw profile type iptc') {
        iptcPresent = true;
      } else if (keyword.toLowerCase() === 'raw profile type exif') {
        exifPresent = true;
      } else {
        commentsPresent = true;
        if (/gps|location|latitude|longitude/i.test(keyword)) {
          gpsPresent = true;
        }
      }
    }

    pos += 12 + len;
  }

  const formatValid = hasIhdr && hasIdat && hasIend;
  if (!formatValid) {
    return {
      passed: false,
      formatValid: false,
      exifPresent,
      xmpPresent,
      iptcPresent,
      gpsPresent,
      commentsPresent,
      errorMessage: 'Output PNG is missing required image chunks.',
      details: 'PNG chunk structure validation failed.',
    };
  }

  const disallowedColorOrOri = !options.keepColorProfileAndOrientation && (iccPresent || orientationPresent);

  if (options.mode === 'all') {
    const clean = !exifPresent && !xmpPresent && !iptcPresent && !gpsPresent && !commentsPresent && !disallowedColorOrOri;
    return {
      passed: clean,
      formatValid: true,
      exifPresent,
      xmpPresent,
      iptcPresent,
      gpsPresent,
      commentsPresent,
      errorMessage: clean ? undefined : 'Verification failed: metadata chunks still remain in the PNG file.',
      details: clean
        ? 'Verified clean: 0 EXIF, XMP, IPTC, or text metadata chunks remain.'
        : 'Residual PNG metadata chunks detected.',
    };
  }

  const cleanLocation = !gpsPresent && !disallowedColorOrOri;
  return {
    passed: cleanLocation,
    formatValid: true,
    exifPresent,
    xmpPresent,
    iptcPresent,
    gpsPresent,
    commentsPresent,
    errorMessage: cleanLocation
      ? undefined
      : gpsPresent
        ? 'Verification failed: GPS or location metadata still remains in the PNG file.'
        : 'Verification failed: color profile or orientation metadata still remains.',
    details: cleanLocation
      ? 'Verified: 0 GPS or location fields remain.'
      : 'Residual location or disallowed profile/orientation metadata detected in PNG.',
  };
}

function verifyWebp(bytes: Uint8Array, options: RemovalOptions): VerificationResult {
  const riffSize = readUint32LE(bytes, 4);
  if (riffSize !== bytes.length - 8) {
    return {
      passed: false,
      formatValid: false,
      exifPresent: false,
      xmpPresent: false,
      iptcPresent: false,
      gpsPresent: false,
      commentsPresent: false,
      errorMessage: 'Output WebP RIFF container size mismatch.',
      details: `Expected RIFF size ${bytes.length - 8}, got ${riffSize}.`,
    };
  }

  let offset = 12;
  let hasImageBitstream = false;
  let vp8xFlags: number | null = null;
  let exifPresent = false;
  let exifChunkPresent = false;
  let xmpPresent = false;
  let gpsPresent = false;
  let iccPresent = false;
  let orientationPresent = false;

  while (offset + 8 <= bytes.length) {
    const fourCC = readAsciiString(bytes, offset, offset + 4);
    const size = readUint32LE(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) {
      return {
        passed: false,
        formatValid: false,
        exifPresent,
        xmpPresent,
        iptcPresent: false,
        gpsPresent,
        commentsPresent: false,
        errorMessage: `Output WebP chunk "${fourCC}" exceeds file bounds.`,
        details: 'Corrupted WebP chunk bounds.',
      };
    }

    const payload = bytes.subarray(dataStart, dataEnd);

    if (fourCC === 'VP8X' && payload.length >= 10) {
      vp8xFlags = payload[0];
    } else if (fourCC === 'VP8 ' || fourCC === 'VP8L' || fourCC === 'ANMF') {
      hasImageBitstream = true;
    } else if (fourCC === 'EXIF') {
      exifChunkPresent = true;
      const tiff = bytesMatchAscii(payload, 0, 'Exif\0\0') ? payload.subarray(6) : payload;
      const tiffInfo = inspectTiffPresence(tiff);
      if (tiffInfo.hasOrientation) orientationPresent = true;
      if (tiffInfo.hasGpsIfd) gpsPresent = true;
      if (!(options.keepColorProfileAndOrientation && tiffInfo.isStrictlyOrientationOnly)) {
        exifPresent = true;
      }
    } else if (fourCC === 'ICCP') {
      iccPresent = true;
    } else if (fourCC === 'XMP ') {
      xmpPresent = true;
      const xml = decodeUtf8(payload);
      if (XMP_LOCATION_RE.test(xml)) gpsPresent = true;
    }

    offset = dataEnd + (size % 2 === 1 ? 1 : 0);
  }

  if (!hasImageBitstream) {
    return {
      passed: false,
      formatValid: false,
      exifPresent,
      xmpPresent,
      iptcPresent: false,
      gpsPresent,
      commentsPresent: false,
      errorMessage: 'Output WebP is missing image bitstream data.',
      details: 'Missing VP8/VP8L/ANMF chunk.',
    };
  }

  // Ensure VP8X flags accurately reflect chunk presence
  if (vp8xFlags !== null) {
    const flagExif = (vp8xFlags & 0x08) !== 0;
    const flagXmp = (vp8xFlags & 0x04) !== 0;
    const flagIccp = (vp8xFlags & 0x20) !== 0;
    if (flagExif !== exifChunkPresent || flagXmp !== xmpPresent || flagIccp !== iccPresent) {
      return {
        passed: false,
        formatValid: false,
        exifPresent,
        xmpPresent,
        iptcPresent: false,
        gpsPresent,
        commentsPresent: false,
        errorMessage: 'Output WebP VP8X flags do not match remaining chunks.',
        details: 'VP8X flag synchronization check failed.',
      };
    }
  }

  const disallowedColorOrOri = !options.keepColorProfileAndOrientation && (iccPresent || orientationPresent);

  if (options.mode === 'all') {
    const clean = !exifPresent && !xmpPresent && !gpsPresent && !disallowedColorOrOri;
    return {
      passed: clean,
      formatValid: true,
      exifPresent,
      xmpPresent,
      iptcPresent: false,
      gpsPresent,
      commentsPresent: false,
      errorMessage: clean ? undefined : 'Verification failed: EXIF or XMP chunks still remain in the WebP file.',
      details: clean
        ? 'Verified clean: 0 EXIF or XMP chunks remain and VP8X/RIFF headers are valid.'
        : 'Residual WebP metadata detected.',
    };
  }

  const cleanLocation = !gpsPresent && !disallowedColorOrOri;
  return {
    passed: cleanLocation,
    formatValid: true,
    exifPresent,
    xmpPresent,
    iptcPresent: false,
    gpsPresent,
    commentsPresent: false,
    errorMessage: cleanLocation
      ? undefined
      : gpsPresent
        ? 'Verification failed: GPS or location metadata still remains in the WebP file.'
        : 'Verification failed: color profile or orientation metadata still remains.',
    details: cleanLocation
      ? 'Verified: 0 GPS or location fields remain and VP8X/RIFF headers are valid.'
      : 'Residual location or disallowed profile/orientation metadata detected in WebP.',
  };
}
