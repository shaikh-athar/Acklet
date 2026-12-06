// apps/tool-pdf/src/core/pdf-crypto.ts
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFObject,
  PDFRawStream,
  PDFRef,
  PDFString
} from 'pdf-lib';
import { canRenderCanvas, getPdfJs } from './pdfjs-loader';
import { PdfOperationError } from './pdf-common';

// Standard PDF 1.4 encryption padding string (32 bytes, ISO 32000-1 Section 7.6.3.3)
const PDF_PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a
]);

/**
 * Pure TypeScript MD5 digest (RFC 1321) returning 16-byte Uint8Array.
 */
function md5(input: Uint8Array): Uint8Array {
  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  const origLen = input.length;
  const bitLen = origLen * 8;
  const padLen = ((origLen + 8) % 64 === 0) ? 64 : 64 - ((origLen + 8) % 64);
  const totalLen = origLen + 1 + ((56 - ((origLen + 1) % 64) + 64) % 64) + 8;
  void padLen;

  const buf = new Uint8Array(totalLen);
  buf.set(input);
  buf[origLen] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(totalLen - 8, bitLen >>> 0, true);
  view.setUint32(totalLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      const temp = D;
      D = C;
      C = B;
      const sum = (A + F + K[i] + M[g]) >>> 0;
      const rotated = ((sum << s[i]) | (sum >>> (32 - s[i]))) >>> 0;
      B = (B + rotated) >>> 0;
      A = temp;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;

  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 0xff;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
  }

  const out = new Uint8Array(data.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i < data.length; i++) {
    x = (x + 1) & 0xff;
    y = (y + S[x]) & 0xff;
    const tmp = S[x];
    S[x] = S[y];
    S[y] = tmp;
    out[i] = data[i] ^ S[(S[x] + S[y]) & 0xff];
  }
  return out;
}

function padPassword(password: string): Uint8Array {
  const encoded = new TextEncoder().encode(password);
  const out = new Uint8Array(32);
  const copyLen = Math.min(32, encoded.length);
  out.set(encoded.subarray(0, copyLen), 0);
  if (copyLen < 32) {
    out.set(PDF_PADDING.subarray(0, 32 - copyLen), copyLen);
  }
  return out;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function computeOwnerKey(ownerPwd: string, userPwd: string): Uint8Array {
  let hash = md5(padPassword(ownerPwd || userPwd));
  for (let i = 0; i < 50; i++) {
    hash = md5(hash);
  }
  const key = hash.subarray(0, 16);
  let out = rc4(key, padPassword(userPwd));
  for (let i = 1; i <= 19; i++) {
    const iterKey = key.map((b) => b ^ i);
    out = rc4(iterKey, out);
  }
  return out;
}

function computeEncryptionKey(
  userPwd: string,
  ownerEntry: Uint8Array,
  permissions: number,
  fileId: Uint8Array
): Uint8Array {
  const padded = padPassword(userPwd);
  const pBytes = new Uint8Array(4);
  new DataView(pBytes.buffer).setInt32(0, permissions, true);

  const combined = new Uint8Array(padded.length + ownerEntry.length + 4 + fileId.length);
  let offset = 0;
  combined.set(padded, offset);
  offset += padded.length;
  combined.set(ownerEntry, offset);
  offset += ownerEntry.length;
  combined.set(pBytes, offset);
  offset += 4;
  combined.set(fileId, offset);

  let hash = md5(combined);
  for (let i = 0; i < 50; i++) {
    hash = md5(hash.subarray(0, 16));
  }
  return hash.subarray(0, 16);
}

function computeUserEntry(encKey: Uint8Array, fileId: Uint8Array): Uint8Array {
  const combined = new Uint8Array(PDF_PADDING.length + fileId.length);
  combined.set(PDF_PADDING, 0);
  combined.set(fileId, PDF_PADDING.length);

  let out = rc4(encKey, md5(combined));
  for (let i = 1; i <= 19; i++) {
    const iterKey = encKey.map((b) => b ^ i);
    out = rc4(iterKey, out);
  }

  const result = new Uint8Array(32);
  result.set(out, 0);
  return result;
}

function deriveObjectKey(encKey: Uint8Array, objectNumber: number, generationNumber: number): Uint8Array {
  const input = new Uint8Array(encKey.length + 5);
  input.set(encKey, 0);
  input[encKey.length] = objectNumber & 0xff;
  input[encKey.length + 1] = (objectNumber >> 8) & 0xff;
  input[encKey.length + 2] = (objectNumber >> 16) & 0xff;
  input[encKey.length + 3] = generationNumber & 0xff;
  input[encKey.length + 4] = (generationNumber >> 8) & 0xff;
  return md5(input);
}

function encryptObjectTree(
  obj: PDFObject,
  objKey: Uint8Array,
  context: PDFDocument['context']
): PDFObject {
  if (obj instanceof PDFString) {
    const encrypted = rc4(objKey, obj.asBytes());
    return PDFHexString.of(toHex(encrypted));
  }
  if (obj instanceof PDFHexString) {
    const encrypted = rc4(objKey, obj.asBytes());
    return PDFHexString.of(toHex(encrypted));
  }
  if (obj instanceof PDFArray) {
    for (let i = 0; i < obj.size(); i++) {
      const child = obj.get(i);
      const updated = encryptObjectTree(child, objKey, context);
      if (updated !== child) {
        obj.set(i, updated);
      }
    }
    return obj;
  }
  if (obj instanceof PDFDict) {
    for (const [key, val] of obj.entries()) {
      const updated = encryptObjectTree(val, objKey, context);
      if (updated !== val) {
        obj.set(key, updated);
      }
    }
    return obj;
  }
  if (obj instanceof PDFRawStream) {
    encryptObjectTree(obj.dict, objKey, context);
    const encryptedContents = rc4(objKey, obj.getContents());
    return PDFRawStream.of(obj.dict, encryptedContents);
  }
  return obj;
}

/**
 * Encrypts an unencrypted PDF byte array using PDF 1.4 Standard Security Handler
 * (RC4 128-bit, /V 2 /R 3).
 */
export async function encryptPdfBytes(
  plainPdfBytes: Uint8Array,
  userPassword: string,
  ownerPassword?: string
): Promise<Uint8Array> {
  if (!userPassword) {
    return plainPdfBytes;
  }

  // Reload to ensure every stream is a finalized PDFRawStream without object streams
  const baseDoc = await PDFDocument.load(plainPdfBytes);
  const normalizedBytes = await baseDoc.save({ useObjectStreams: false });
  const doc = await PDFDocument.load(normalizedBytes);
  const context = doc.context;

  const fileId = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(fileId);
  } else {
    for (let i = 0; i < 16; i++) fileId[i] = (Math.random() * 256) | 0;
  }

  const permissions = -4; // Standard print + copy + modify permissions when unlocked
  const ownerEntry = computeOwnerKey(ownerPassword || `${userPassword}__owner`, userPassword);
  const encKey = computeEncryptionKey(userPassword, ownerEntry, permissions, fileId);
  const userEntry = computeUserEntry(encKey, fileId);

  const encryptDict = context.obj({
    Filter: 'Standard',
    V: 2,
    R: 3,
    Length: 128,
    P: permissions,
    O: PDFHexString.of(toHex(ownerEntry)),
    U: PDFHexString.of(toHex(userEntry))
  });
  const encryptRef = context.register(encryptDict);

  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (ref === encryptRef) continue;
    const objKey = deriveObjectKey(encKey, ref.objectNumber, ref.generationNumber);
    const updated = encryptObjectTree(object, objKey, context);
    if (updated !== object) {
      context.assign(ref, updated);
    }
  }

  // Encrypt Info / ID strings only in indirect objects; trailer ID stays unencrypted per spec
  const idHex = PDFHexString.of(toHex(fileId));
  const idArray = context.obj([idHex, idHex]);
  context.trailerInfo.Encrypt = encryptRef;
  context.trailerInfo.ID = idArray;

  return doc.save({ useObjectStreams: false });
}

/**
 * Unlocks a password-protected PDF using pdfjs-dist and rebuilds a clean unencrypted
 * PDF in browser memory so pdf-lib operations (merge/split/compress) can run on it.
 */
export async function unlockPdfWithPassword(
  encryptedBytes: Uint8Array,
  password: string,
  filename = 'document.pdf'
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  if (!password) {
    throw new PdfOperationError('INVALID_INPUT', 'Enter the PDF password to unlock it.');
  }
  if (!canRenderCanvas()) {
    throw new PdfOperationError(
      'ENCRYPTED_PDF',
      `"${filename}" requires a browser environment with Canvas support to unlock.`
    );
  }

  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(encryptedBytes),
    password,
    useWorkerFetch: false
  });

  try {
    const pdfDoc = await loadingTask.promise;
    const outDoc = await PDFDocument.create();
    const numPages = pdfDoc.numPages;

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const renderViewport = page.getViewport({ scale: 2 });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) {
        throw new PdfOperationError('PROCESSING_FAILED', 'Canvas context unavailable.');
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport: renderViewport,
        canvas
      }).promise;

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.92)
      );
      canvas.width = 0;
      canvas.height = 0;
      page.cleanup();

      if (!blob) {
        throw new PdfOperationError('PROCESSING_FAILED', 'Failed to render unlocked page.');
      }
      const jpegBytes = new Uint8Array(await blob.arrayBuffer());
      const embedded = await outDoc.embedJpg(jpegBytes);
      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height
      });
    }

    const bytes = await outDoc.save({ useObjectStreams: true });
    return { bytes, pageCount: numPages };
  } catch (err) {
    if (err instanceof PdfOperationError) throw err;
    const name = (err as any)?.name || '';
    const msg = err instanceof Error ? err.message : String(err);
    if (name === 'PasswordException' || /password/i.test(msg)) {
      throw new PdfOperationError('INVALID_INPUT', 'Incorrect password. Please try again.');
    }
    throw new PdfOperationError('CORRUPTED_PDF', `Unable to unlock "${filename}".`);
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}
