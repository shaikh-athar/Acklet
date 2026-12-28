// apps/tool-pdf/src/core/pdf-operations.spec.ts
import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  formatBytes,
  formatPageSelection,
  hasPdfMagicBytes,
  parsePageRanges,
  validateFileSize
} from '@acklet/shared';
import {
  PDF_MAX_FILE_SIZE_BYTES,
  PdfOperationError,
  inspectPdfFile,
  loadPdfDocument
} from './pdf-common';
import { mergePdfs } from './merge';
import { splitBatchPdfs, splitPdf } from './split';
import { compressBatchPdfs, compressPdf } from './compress';
import { encryptPdfBytes } from './pdf-crypto';
import { getPdfJs } from './pdfjs-loader';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CORPUS_DIR = path.resolve(__dirname, '../../../../../tests/corpus');

function readCorpusPdf(filename: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(CORPUS_DIR, filename)));
}

function makeMinimalEncryptedPdfBytes(): Uint8Array {
  // Minimal valid PDF structure containing an /Encrypt trailer dictionary
  const pdf = `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>
endobj
4 0 obj
<< /Filter /Standard /V 1 /R 2 /O <0000000000000000000000000000000000000000000000000000000000000000> /U <0000000000000000000000000000000000000000000000000000000000000000> /P -4 >>
endobj
xref
0 5
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000181 00000 n 
trailer
<< /Size 5 /Root 1 0 R /Encrypt 4 0 R >>
startxref
385
%%EOF`;
  return new TextEncoder().encode(pdf);
}

async function createLargeMultiPagePdf(pages = 12): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([612, 792]);
    // Draw rich vector shapes to create a substantial multi-page document
    for (let r = 0; r < 60; r++) {
      page.drawRectangle({
        x: (r * 9) % 520,
        y: (r * 13) % 720,
        width: 40,
        height: 16,
        color: rgb(0.15, 0.35, 0.85)
      });
    }
    page.drawText(`Large sample page ${i + 1} of ${pages}`, { x: 48, y: 740, size: 18 });
  }
  return doc.save({ useObjectStreams: false });
}

describe('Shared file utilities', () => {
  it('formats byte sizes consistently', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1024 * 1024 * 2.5)).toBe('2.5 MB');
  });

  it('validates file size limits', () => {
    expect(validateFileSize({ name: 'empty.pdf', size: 0 }, PDF_MAX_FILE_SIZE_BYTES).valid).toBe(false);
    expect(validateFileSize({ name: 'big.pdf', size: PDF_MAX_FILE_SIZE_BYTES + 1 }, PDF_MAX_FILE_SIZE_BYTES).valid).toBe(false);
    expect(validateFileSize({ name: 'ok.pdf', size: 1024 }, PDF_MAX_FILE_SIZE_BYTES).valid).toBe(true);
  });

  it('parses valid and invalid page ranges accurately', () => {
    const ok = parsePageRanges('1-3, 5, 8-10', 12);
    expect(ok.valid).toBe(true);
    expect(ok.pages).toEqual([1, 2, 3, 5, 8, 9, 10]);

    expect(parsePageRanges('0-2', 10).valid).toBe(false);
    expect(parsePageRanges('5-2', 10).valid).toBe(false);
    expect(parsePageRanges('1-11', 10).valid).toBe(false);
    expect(parsePageRanges('1, , 3', 10).valid).toBe(false);
    expect(parsePageRanges('abc', 10).valid).toBe(false);
  });

  it('formats page selection arrays into compact range expressions', () => {
    expect(formatPageSelection([])).toBe('');
    expect(formatPageSelection([5, 1, 3, 2, 8, 9, 10, 5])).toBe('1-3, 5, 8-10');
    expect(formatPageSelection([4])).toBe('4');
  });
});

describe('PDF inspection and error handling across 5+ sample PDFs', () => {
  it('opens small, multi-page, and scanned corpus PDFs cleanly', async () => {
    const small = await loadPdfDocument(readCorpusPdf('sample.pdf'), 'sample.pdf');
    expect(small.getPageCount()).toBeGreaterThanOrEqual(1);

    const multi = await loadPdfDocument(readCorpusPdf('multipage_table_01.pdf'), 'multipage_table_01.pdf');
    expect(multi.getPageCount()).toBeGreaterThanOrEqual(2);

    const scanned = await loadPdfDocument(readCorpusPdf('scanned_page_01.pdf'), 'scanned_page_01.pdf');
    expect(scanned.getPageCount()).toBeGreaterThanOrEqual(1);

    const slides = await loadPdfDocument(readCorpusPdf('slide_deck_01.pdf'), 'slide_deck_01.pdf');
    expect(slides.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('rejects non-PDF, corrupted, oversized, and encrypted PDFs with clear error codes', async () => {
    const nonPdfFile = new File([new TextEncoder().encode('hello world')], 'notes.txt', { type: 'text/plain' });
    await expect(inspectPdfFile(nonPdfFile)).rejects.toMatchObject({ code: 'NOT_PDF' });

    const fakeBytes = readCorpusPdf('fake.pdf');
    expect(hasPdfMagicBytes(fakeBytes)).toBe(false);
    await expect(loadPdfDocument(fakeBytes, 'fake.pdf')).rejects.toMatchObject({ code: 'NOT_PDF' });

    const corruptBytes = readCorpusPdf('sample_corrupt.pdf');
    await expect(loadPdfDocument(corruptBytes, 'sample_corrupt.pdf')).rejects.toBeInstanceOf(PdfOperationError);

    const encryptedBytes = makeMinimalEncryptedPdfBytes();
    await expect(loadPdfDocument(encryptedBytes, 'locked.pdf')).rejects.toMatchObject({ code: 'ENCRYPTED_PDF' });

    const tinyMax = 100;
    const sampleBytes = readCorpusPdf('sample.pdf');
    const oversizedFile = new File([sampleBytes], 'sample.pdf', { type: 'application/pdf' });
    await expect(inspectPdfFile(oversizedFile, 500, tinyMax)).rejects.toMatchObject({ code: 'SIZE_EXCEEDED' });
  });
});

describe('mergePdfs()', () => {
  it('requires at least 2 PDF files', async () => {
    const sample = readCorpusPdf('sample.pdf');
    await expect(mergePdfs([{ name: 'sample.pdf', bytes: sample }])).rejects.toMatchObject({
      code: 'MINIMUM_FILES'
    });
  });

  it('merges small, multi-page, scanned, and large PDFs in order', async () => {
    const small = readCorpusPdf('sample.pdf');
    const multi = readCorpusPdf('multipage_table_01.pdf');
    const scanned = readCorpusPdf('scanned_sample.pdf');
    const large = await createLargeMultiPagePdf(8);

    const expectedTotal =
      (await PDFDocument.load(small)).getPageCount() +
      (await PDFDocument.load(multi)).getPageCount() +
      (await PDFDocument.load(scanned)).getPageCount() +
      8;

    const merged = await mergePdfs(
      [
        { name: 'sample.pdf', bytes: small },
        { name: 'multipage_table_01.pdf', bytes: multi },
        { name: 'scanned_sample.pdf', bytes: scanned },
        { name: 'large.pdf', bytes: large }
      ],
      { outputFilename: 'combined-test.pdf' }
    );

    expect(merged.filename).toBe('combined-test.pdf');
    expect(merged.pageCount).toBe(expectedTotal);
    const reloaded = await PDFDocument.load(merged.bytes);
    expect(reloaded.getPageCount()).toBe(expectedTotal);
  });

  it('enforces maxPages limit on merge', async () => {
    const multi = readCorpusPdf('multipage_table_01.pdf');
    const doc = await PDFDocument.load(multi);
    await expect(
      mergePdfs(
        [
          { name: 'a.pdf', bytes: multi },
          { name: 'b.pdf', bytes: multi }
        ],
        { maxPages: doc.getPageCount() }
      )
    ).rejects.toMatchObject({ code: 'PAGE_LIMIT_EXCEEDED' });
  });
});

describe('splitPdf()', () => {
  it('extracts a page range into a single PDF', async () => {
    const multi = readCorpusPdf('multipage_table_01.pdf');
    const doc = await PDFDocument.load(multi);
    const total = doc.getPageCount();
    const targetRange = total >= 2 ? '1, 2' : '1';

    const res = await splitPdf({
      name: 'multipage_table_01.pdf',
      bytes: multi,
      mode: 'range',
      pageRange: targetRange
    });

    expect(res.isZip).toBe(false);
    expect(res.outputs).toHaveLength(1);
    const outDoc = await PDFDocument.load(res.outputs[0].bytes);
    expect(outDoc.getPageCount()).toBe(total >= 2 ? 2 : 1);
  });

  it('splits every N pages into a ZIP archive', async () => {
    const large = await createLargeMultiPagePdf(5);
    const res = await splitPdf({
      name: 'large-5.pdf',
      bytes: large,
      mode: 'every-n',
      everyN: 2
    });

    expect(res.isZip).toBe(true);
    expect(res.outputs).toHaveLength(3);
    expect(res.outputs.map((o) => o.pageCount)).toEqual([2, 2, 1]);

    const zip = await JSZip.loadAsync(await res.downloadBlob.arrayBuffer());
    expect(Object.keys(zip.files)).toHaveLength(3);
  });

  it('extracts each page into separate PDFs inside a ZIP', async () => {
    const large = await createLargeMultiPagePdf(4);
    const res = await splitPdf({
      name: 'four-pages.pdf',
      bytes: large,
      mode: 'each-page'
    });

    expect(res.isZip).toBe(true);
    expect(res.outputs).toHaveLength(4);
    for (const part of res.outputs) {
      const partDoc = await PDFDocument.load(part.bytes);
      expect(partDoc.getPageCount()).toBe(1);
    }
  });

  it('rejects out-of-range page specifications', async () => {
    const small = readCorpusPdf('sample.pdf');
    await expect(
      splitPdf({
        name: 'sample.pdf',
        bytes: small,
        mode: 'range',
        pageRange: '999'
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
  });
});

describe('compressPdf()', () => {
  it('compresses large uncompressed PDF and reports size metrics', async () => {
    const large = await createLargeMultiPagePdf(10);
    const res = await compressPdf({
      name: 'large-uncompressed.pdf',
      bytes: large,
      level: 'medium'
    });

    expect(res.originalSizeBytes).toBe(large.byteLength);
    expect(res.compressedSizeBytes).toBeLessThan(res.originalSizeBytes);
    expect(res.usedOriginalFallback).toBe(false);
    expect(res.savedPercent).toBeGreaterThan(0);

    const outDoc = await PDFDocument.load(res.bytes);
    expect(outDoc.getPageCount()).toBe(10);
  });

  it('falls back to original file when compressed output is not smaller', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    const initial = await doc.save({ useObjectStreams: true });
    const firstPass = await compressPdf({
      name: 'tiny.pdf',
      bytes: initial,
      level: 'low'
    });

    const res = await compressPdf({
      name: 'tiny.pdf',
      bytes: firstPass.bytes,
      level: 'low'
    });

    expect(res.usedOriginalFallback).toBe(true);
    expect(res.compressedSizeBytes).toBe(res.originalSizeBytes);
    expect(res.filename).toBe('tiny.pdf');
  });

  it('works cleanly on scanned and encrypted corpus edge cases', async () => {
    const scanned = readCorpusPdf('scanned_page_01.pdf');
    const scannedRes = await compressPdf({
      name: 'scanned_page_01.pdf',
      bytes: scanned,
      level: 'high'
    });
    expect(scannedRes.pageCount).toBeGreaterThanOrEqual(1);
    expect(scannedRes.compressedSizeBytes).toBeLessThanOrEqual(scannedRes.originalSizeBytes);

    await expect(
      compressPdf({
        name: 'locked.pdf',
        bytes: makeMinimalEncryptedPdfBytes(),
        level: 'medium'
      })
    ).rejects.toMatchObject({ code: 'ENCRYPTED_PDF' });
  });
});

describe('Phase 3 features (rotate/delete, metadata, target-size, batch, encryption)', () => {
  it('rotates and deletes pages before merge and preserves or strips metadata', async () => {
    const docA = await PDFDocument.create();
    docA.setTitle('Secret Title');
    docA.setAuthor('Alice');
    docA.addPage([200, 300]);
    docA.addPage([200, 300]);
    const bytesA = await docA.save();

    const docB = await PDFDocument.create();
    docB.addPage([200, 300]);
    const bytesB = await docB.save();

    const mergedStripped = await mergePdfs(
      [
        { name: 'a.pdf', bytes: bytesA, excludedPages: [2], pageRotations: { 1: 90 } },
        { name: 'b.pdf', bytes: bytesB }
      ],
      { preserveMetadata: false }
    );
    expect(mergedStripped.pageCount).toBe(2);
    const loadedStripped = await PDFDocument.load(mergedStripped.bytes);
    expect(loadedStripped.getPage(0).getRotation().angle).toBe(90);
    expect(loadedStripped.getTitle() || '').toBe('');

    const mergedKept = await mergePdfs(
      [
        { name: 'a.pdf', bytes: bytesA },
        { name: 'b.pdf', bytes: bytesB }
      ],
      { preserveMetadata: true }
    );
    const loadedKept = await PDFDocument.load(mergedKept.bytes);
    expect(loadedKept.getTitle()).toBe('Secret Title');
    expect(loadedKept.getAuthor()).toBe('Alice');
  });

  it('rotates and deletes pages before split and supports batch split', async () => {
    const large = await createLargeMultiPagePdf(4);
    const single = await splitPdf({
      name: 'four.pdf',
      bytes: large,
      mode: 'each-page',
      excludedPages: [2, 4],
      pageRotations: { 1: 180 }
    });
    expect(single.outputs).toHaveLength(2);
    const p1 = await PDFDocument.load(single.outputs[0].bytes);
    expect(p1.getPage(0).getRotation().angle).toBe(180);

    const small = readCorpusPdf('sample.pdf');
    const multi = readCorpusPdf('multipage_table_01.pdf');
    const batch = await splitBatchPdfs([
      { name: 'sample.pdf', bytes: small, mode: 'each-page' },
      { name: 'multipage.pdf', bytes: multi, mode: 'each-page' }
    ]);
    expect(batch.fileCount).toBe(2);
    expect(batch.totalOutputs).toBeGreaterThanOrEqual(3);
    const zip = await JSZip.loadAsync(await batch.downloadBlob.arrayBuffer());
    expect(Object.keys(zip.files).filter((k) => k.endsWith('.pdf'))).toHaveLength(batch.totalOutputs);
  });

  it('supports target-size compression and batch compression', async () => {
    const large = await createLargeMultiPagePdf(8);
    const targetRes = await compressPdf({
      name: 'large.pdf',
      bytes: large,
      level: 'medium',
      targetSizeBytes: 15 * 1024
    });
    expect(targetRes.targetSizeBytes).toBe(15 * 1024);
    expect(targetRes.compressedSizeBytes).toBeLessThan(targetRes.originalSizeBytes);

    const small = readCorpusPdf('sample.pdf');
    const batch = await compressBatchPdfs([
      { name: 'large.pdf', bytes: large, level: 'medium' },
      { name: 'sample.pdf', bytes: small, level: 'low' }
    ]);
    expect(batch.isZip).toBe(true);
    expect(batch.results).toHaveLength(2);
    const zip = await JSZip.loadAsync(await batch.downloadBlob.arrayBuffer());
    expect(Object.keys(zip.files)).toHaveLength(2);
  });

  it('password-protects PDF output with real RC4-128 encryption verifiable by pdfjs-dist', async () => {
    const sample = readCorpusPdf('sample.pdf');
    const encrypted = await encryptPdfBytes(sample, 'acklet123');

    await expect(loadPdfDocument(encrypted, 'protected.pdf')).rejects.toMatchObject({
      code: 'ENCRYPTED_PDF'
    });

    const pdfjs = await getPdfJs();
    await expect(
      pdfjs.getDocument({ data: new Uint8Array(encrypted), password: 'wrong', useWorkerFetch: false }).promise
    ).rejects.toThrow();

    const opened = await pdfjs.getDocument({
      data: new Uint8Array(encrypted),
      password: 'acklet123',
      useWorkerFetch: false
    }).promise;
    expect(opened.numPages).toBe((await PDFDocument.load(sample)).getPageCount());
  });
});
