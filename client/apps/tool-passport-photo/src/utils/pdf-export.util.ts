// apps/tool-passport-photo/src/utils/pdf-export.util.ts

const PT_PER_INCH = 72;
const MM_PER_INCH = 25.4;

/**
 * Wraps a baseline JPEG image into a single-page PDF 1.4 document with exact
 * physical page dimensions in millimeters (/MediaBox in PDF points).
 */
export function buildSinglePagePdfFromJpeg(
  jpegBytes: Uint8Array,
  imageWidthPx: number,
  imageHeightPx: number,
  pageWidthMm: number,
  pageHeightMm: number
): Blob {
  const widthPt = Number(((pageWidthMm / MM_PER_INCH) * PT_PER_INCH).toFixed(4));
  const heightPt = Number(((pageHeightMm / MM_PER_INCH) * PT_PER_INCH).toFixed(4));

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // Object 0 placeholder
  let cursor = 0;

  const pushBytes = (bytes: Uint8Array): void => {
    chunks.push(bytes);
    cursor += bytes.byteLength;
  };

  const pushStr = (text: string): void => {
    pushBytes(enc.encode(text));
  };

  const contentStream = `q\n${widthPt} 0 0 ${heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentLen = enc.encode(contentStream).byteLength;

  // Header (%PDF-1.4 + binary marker comment per PDF spec)
  pushStr('%PDF-1.4\n');
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  // 1: Catalog
  offsets.push(cursor);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(cursor);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page with exact physical MediaBox [0 0 widthPt heightPt]
  offsets.push(cursor);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${widthPt} ${heightPt}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`
  );

  // 4: Content stream placing the full-page print sheet image at exact MediaBox
  offsets.push(cursor);
  pushStr(
    `4 0 obj\n<< /Length ${contentLen} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  // 5: Embedded JPEG XObject
  offsets.push(cursor);
  pushStr(
    `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${Math.round(imageWidthPx)} /Height ${Math.round(imageHeightPx)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.byteLength} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // Cross-reference table
  const xrefStart = cursor;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const blobParts: BlobPart[] = chunks.map(
    c => c.buffer.slice(c.byteOffset, c.byteOffset + c.byteLength) as ArrayBuffer
  );
  return new Blob(blobParts, { type: 'application/pdf' });
}
