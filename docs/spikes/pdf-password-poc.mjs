/**
 * Item 5 Spike Proof-of-Concept (NOT wired into Angular UI).
 *
 * Demonstrates client-side PDF AES-256 encryption & decryption via `@mssio/qpdf-wasm`
 * running 100% in memory (Emscripten MEMFS, zero network transmission of PDF bytes):
 *   (a) Encrypt a sample PDF with a user password (AES-256, Revision 6 /V 5 /R 6)
 *   (b) Decrypt with the correct user password
 *   (c) Fail cleanly on a wrong password (`QpdfError` with `code === 'INVALID_PASSWORD'`)
 *   (d) Handle owner-password-only PDFs (open & decrypt with empty user password `""`)
 *
 * Execution (from an isolated install containing `@mssio/qpdf-wasm`, e.g. QPDF_SPIKE_MODULE):
 *   QPDF_SPIKE_MODULE=/path/to/@mssio/qpdf-wasm/dist/index.js node docs/spikes/pdf-password-poc.mjs
 */

import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';

async function loadQpdfApi() {
  const overridePath = process.env.QPDF_SPIKE_MODULE;
  const specifier = overridePath ? pathToFileURL(overridePath).href : '@mssio/qpdf-wasm';
  const { createQpdf } = await import(specifier);
  // In a browser with `Worker`, createQpdf({ workers: 1 }) automatically runs inside a module Web Worker
  // and fetches the same-origin bundled `.wasm` asset once. No third-party or PDF-data network calls happen.
  return createQpdf();
}

function buildMinimalSamplePdf() {
  const encoder = new TextEncoder();
  const chunks = [];
  let byteLength = 0;

  const push = (str) => {
    const bytes = encoder.encode(str);
    const offset = byteLength;
    chunks.push(bytes);
    byteLength += bytes.byteLength;
    return offset;
  };

  push('%PDF-1.4\n');
  const o1 = push('1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n');
  const o2 = push('2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n');
  const o3 = push('3 0 obj<</Type/Page/MediaBox[0 0 200 200]/Parent 2 0 R>>endobj\n');
  const xrefOffset = byteLength;
  push('xref\n0 4\n0000000000 65535 f \n');
  for (const offset of [o1, o2, o3]) {
    push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer<</Size 4/Root 1 0 R>>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  const out = new Uint8Array(byteLength);
  let pos = 0;
  for (const chunk of chunks) {
    out.set(chunk, pos);
    pos += chunk.byteLength;
  }
  return out;
}

async function runSpikePoc() {
  const samplePdf = buildMinimalSamplePdf();
  const tLoad0 = performance.now();
  const api = await loadQpdfApi();
  const loadMs = Math.round((performance.now() - tLoad0) * 10) / 10;

  try {
    // (a) Encrypt with AES-256 + user password
    const userPassword = 'acklet-user-pass-2026';
    const ownerPassword = 'acklet-owner-pass-2026';
    const encrypted = await api.encrypt(samplePdf, {
      userPassword,
      ownerPassword,
      bits: 256
    });
    const headerDump = new TextDecoder('latin1').decode(encrypted.output);
    const isAes256 = /\/V\s*5\b/.test(headerDump) && /\/R\s*6\b/.test(headerDump);

    // (b) Decrypt with correct password
    const decrypted = await api.decrypt(encrypted.output, { password: userPassword });
    const decInfo = await api.info(decrypted.output);

    // (c) Wrong password fails cleanly with INVALID_PASSWORD
    let wrongPasswordResult = { failedCleanly: false, code: null, message: null };
    try {
      await api.decrypt(encrypted.output, { password: 'wrong-password' });
    } catch (err) {
      wrongPasswordResult = {
        failedCleanly: err?.code === 'INVALID_PASSWORD',
        code: err?.code ?? null,
        message: err?.message ?? String(err)
      };
    }

    // (d) Owner-password-only PDF (userPassword: '') opens without prompting user for a password
    const ownerProtected = await api.encrypt(samplePdf, {
      userPassword: '',
      ownerPassword: 'owner-restrictions-only',
      bits: 256,
      allow: { print: false, modify: false, extract: false }
    });
    const ownerInfo = await api.info(ownerProtected.output);
    const ownerUnlocked = await api.decrypt(ownerProtected.output, { password: '' });
    const ownerUnlockedInfo = await api.info(ownerUnlocked.output);

    // Confirm unencrypted file state detection
    const plainInfo = await api.info(samplePdf);

    console.log(
      JSON.stringify(
        {
          loadMs,
          encryptAes256: {
            bytes: encrypted.output.byteLength,
            isAes256
          },
          decryptWithCorrectPassword: {
            bytes: decrypted.output.byteLength,
            encryptedAfterDecrypt: decInfo.encrypted,
            pageCount: decInfo.pageCount
          },
          wrongPasswordResult,
          ownerPasswordOnly: {
            encryptedInitially: ownerInfo.encrypted,
            openedWithoutUserPassword: true,
            encryptedAfterEmptyDecrypt: ownerUnlockedInfo.encrypted,
            bytes: ownerUnlocked.output.byteLength
          },
          unencryptedDetection: {
            encrypted: plainInfo.encrypted,
            pageCount: plainInfo.pageCount
          }
        },
        null,
        2
      )
    );
  } finally {
    await api.terminate();
  }
}

runSpikePoc().catch((err) => {
  console.error('PoC failed:', err);
  process.exitCode = 1;
});
