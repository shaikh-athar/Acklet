// apps/tool-passport-photo/src/utils/dpi-metadata.util.ts

/**
 * Writes DPI resolution metadata into JPEG (JFIF APP0) and PNG (pHYs chunk) byte arrays.
 * 100% pure TypeScript, zero external dependencies.
 */
export function injectDpiIntoJpegBytes(bytes: Uint8Array, dpi: number): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }

  const safeDpi = Math.max(1, Math.min(2400, Math.round(dpi)));

  // Update existing JFIF APP0 segment if directly after SOI (FF D8)
  if (
    bytes.length >= 18 &&
    bytes[2] === 0xff &&
    bytes[3] === 0xe0 &&
    bytes[6] === 0x4a && // J
    bytes[7] === 0x46 && // F
    bytes[8] === 0x49 && // I
    bytes[9] === 0x46 && // F
    bytes[10] === 0x00
  ) {
    const copy = new Uint8Array(bytes);
    copy[13] = 1; // 1 = dots per inch
    copy[14] = (safeDpi >> 8) & 0xff;
    copy[15] = safeDpi & 0xff;
    copy[16] = (safeDpi >> 8) & 0xff;
    copy[17] = safeDpi & 0xff;
    return copy;
  }

  // Otherwise insert a 18-byte JFIF APP0 segment right after SOI
  const jfifSegment = new Uint8Array([
    0xff, 0xe0, // APP0
    0x00, 0x10, // length = 16
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x01, // version 1.1
    0x01, // units = DPI
    (safeDpi >> 8) & 0xff, safeDpi & 0xff,
    (safeDpi >> 8) & 0xff, safeDpi & 0xff,
    0x00, 0x00
  ]);

  const result = new Uint8Array(bytes.length + jfifSegment.length);
  result.set(bytes.subarray(0, 2), 0);
  result.set(jfifSegment, 2);
  result.set(bytes.subarray(2), 2 + jfifSegment.length);
  return result;
}

/**
 * Injects or replaces the PNG pHYs chunk right after IHDR (byte 33).
 */
export function injectDpiIntoPngBytes(bytes: Uint8Array, dpi: number): Uint8Array {
  if (
    bytes.length < 33 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47
  ) {
    return bytes;
  }

  const safeDpi = Math.max(1, Math.min(2400, Math.round(dpi)));
  const pixelsPerMeter = Math.round(safeDpi / 0.0254);

  // Build 21-byte pHYs chunk: length(4) + "pHYs"(4) + xPpm(4) + yPpm(4) + unit(1) + crc(4)
  const physChunk = new Uint8Array(21);
  const view = new DataView(physChunk.buffer);
  view.setUint32(0, 9, false);
  physChunk[4] = 0x70; // p
  physChunk[5] = 0x48; // H
  physChunk[6] = 0x59; // Y
  physChunk[7] = 0x73; // s
  view.setUint32(8, pixelsPerMeter, false);
  view.setUint32(12, pixelsPerMeter, false);
  physChunk[16] = 1; // meter

  const crc = computeCrc32(physChunk.subarray(4, 17));
  view.setUint32(17, crc, false);

  // Remove any existing pHYs chunk first so we don't duplicate
  const stripped = stripExistingPhysChunk(bytes);
  const result = new Uint8Array(stripped.length + physChunk.length);
  result.set(stripped.subarray(0, 33), 0);
  result.set(physChunk, 33);
  result.set(stripped.subarray(33), 33 + physChunk.length);
  return result;
}

function stripExistingPhysChunk(bytes: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  let foundPhys = false;

  while (offset + 12 <= bytes.length) {
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 4);
    const length = view.getUint32(0, false);
    const totalChunkLen = 12 + length;
    if (offset + totalChunkLen > bytes.length) {
      return bytes;
    }
    const isPhys =
      bytes[offset + 4] === 0x70 &&
      bytes[offset + 5] === 0x48 &&
      bytes[offset + 6] === 0x59 &&
      bytes[offset + 7] === 0x73;

    if (isPhys) {
      foundPhys = true;
    } else {
      chunks.push(bytes.subarray(offset, offset + totalChunkLen));
    }
    offset += totalChunkLen;
  }

  if (!foundPhys) return bytes;

  const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    merged.set(c, pos);
    pos += c.length;
  }
  return merged;
}

function computeCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc ^= data[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export async function injectDpiIntoBlob(
  blob: Blob,
  format: 'jpg' | 'png',
  dpi: number
): Promise<Blob> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const updated =
    format === 'jpg'
      ? injectDpiIntoJpegBytes(bytes, dpi)
      : injectDpiIntoPngBytes(bytes, dpi);

  const copy = new Uint8Array(updated.length);
  copy.set(updated);
  return new Blob([copy], {
    type: format === 'jpg' ? 'image/jpeg' : 'image/png'
  });
}
