// @vitest-environment jsdom
// apps/tool-pdf/src/pdf-pages.spec.ts
import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import { TOOL_REGISTRY } from '@acklet/tool-registry';
import { getToolUrl } from '@acklet/shared';
import { FileTransferService, buttonVariants } from '@acklet/tool-shell';
import { resolveActivePdfToolId } from './app/app.component';
import { PDF_AD_CONFIG, PDF_TOOL_LIMITS } from './config/pdf-tools.config';
import { PdfMergePageComponent } from './pages/pdf-merge-page.component';
import { PdfSplitPageComponent } from './pages/pdf-split-page.component';
import { PdfCompressPageComponent } from './pages/pdf-compress-page.component';
import { validateSinglePdfFile } from './services/pdf-validation';
import {
  expandCustomPageRange,
  getSequenceSuggestions,
  parseCustomSequence,
  resolveSequenceBadgeTokens,
  sanitizeMergedFilename,
  serializeCustomSequence
} from './services/merge.service';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CORPUS_DIR = path.resolve(__dirname, '../../../../tests/corpus');
const TOKENS_CSS = path.resolve(__dirname, '../../../packages/tool-shell/src/styles/tokens.css');
const BASE_CSS = path.resolve(__dirname, '../../../packages/tool-shell/src/styles/base.css');

function readCorpusAsBrowserFile(fileName: string, mime = 'application/pdf'): File {
  const bytes = readFileSync(path.join(CORPUS_DIR, fileName));
  return new File([bytes], fileName, { type: mime });
}

async function createTaggedPdfFile(fileName: string, pageCount: number, tagPrefix: string): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pageCount; i++) {
    const page = doc.addPage([200 + i * 10, 300]);
    page.drawText(`${tagPrefix}-P${i}`, { x: 20, y: 150, size: 14, color: rgb(0, 0, 0) });
  }
  const bytes = await doc.save();
  return new File([new Uint8Array(bytes)], fileName, { type: 'application/pdf' });
}

function createInContext<T>(factory: () => T, extraProviders: Array<[any, any]> = []): T {
  const map = new Map<any, any>(extraProviders);
  const rootInjector = {
    get: (token: any, notFound?: any) => (map.has(token) ? map.get(token) : notFound)
  } as any;
  const envInjector = createEnvironmentInjector([], rootInjector);
  return runInInjectionContext(envInjector, factory);
}

describe('Task 1: Global Button Icon-Text Gap Token', () => {
  it('defines --ts-btn-gap: 8px and applies it cleanly across shared button variants while keeping icon-only centered', () => {
    const tokens = readFileSync(TOKENS_CSS, 'utf8');
    const base = readFileSync(BASE_CSS, 'utf8');

    expect(tokens).toContain('--ts-btn-gap: 8px;');
    expect(base).toContain('display: inline-flex;');
    expect(base).toContain('gap: var(--ts-btn-gap, 8px);');
    expect(base).toContain(':where(.spartan-input:not(.borderless-input))');

    const defaultClasses = buttonVariants({ variant: 'default', size: 'default' });
    const iconClasses = buttonVariants({ variant: 'ghost', size: 'icon-sm' });
    expect(defaultClasses).toContain('gap-[var(--ts-btn-gap,8px)]');
    expect(iconClasses).toContain('gap-0');
  });
});

describe('Separated PDF Subdomain Routing & Manifests', () => {
  it('registers three distinct PDF tools with no combined switcher manifest', () => {
    expect(TOOL_REGISTRY['pdf']).toBeUndefined();
    expect(TOOL_REGISTRY['pdf-tools']).toBeUndefined();

    expect(TOOL_REGISTRY['pdf-merge']).toBeDefined();
    expect(TOOL_REGISTRY['pdf-split']).toBeDefined();
    expect(TOOL_REGISTRY['pdf-compress']).toBeDefined();

    for (const slug of ['pdf-merge', 'pdf-split', 'pdf-compress']) {
      const m = TOOL_REGISTRY[slug];
      expect(m.subdomain).toBe(slug);
      expect(m.executionMode).toBe('browser');
      expect(m.layout).toBe('fullBleed');
      expect(m.about).toBeUndefined();
      expect(m.howTo).toBeUndefined();
      expect(m.faqs).toBeUndefined();
      expect(m.navLinks).toEqual([{ id: 'tool', label: 'Tool' }]);
      expect(m.related).toContain('file-converter');
    }
  });

  it('builds distinct subdomain URLs and resolves subdomains without path params', () => {
    expect(getToolUrl('pdf-merge', { baseDomain: 'localhost', isProduction: false, portMap: { portal: 4200 } })).toBe(
      'http://pdf-merge.localhost:4200'
    );
    expect(getToolUrl('pdf-split', { baseDomain: 'localhost', isProduction: false, portMap: { portal: 4200 } })).toBe(
      'http://pdf-split.localhost:4200'
    );
    expect(getToolUrl('pdf-compress', { baseDomain: 'localhost', isProduction: false, portMap: { portal: 4200 } })).toBe(
      'http://pdf-compress.localhost:4200'
    );
    expect(resolveActivePdfToolId('pdf-merge.localhost', '/', '')).toBe('pdf-merge');
    expect(resolveActivePdfToolId('pdf-split.localhost', '/', '')).toBe('pdf-split');
    expect(resolveActivePdfToolId('pdf-compress.localhost', '/', '')).toBe('pdf-compress');
    expect(PDF_AD_CONFIG.slots['below-card']).toBeTruthy();
  });
});

describe('PDF Validation (non-PDF, oversized, encrypted, corrupt)', () => {
  it('rejects non-PDF, fake, oversized, and encrypted files clearly', async () => {
    const fake = readCorpusAsBrowserFile('fake.pdf');
    await expect(validateSinglePdfFile(fake)).rejects.toThrow(/signature|corrupted/i);

    const png = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'photo.png', { type: 'image/png' });
    await expect(validateSinglePdfFile(png)).rejects.toThrow(/not a PDF file/i);

    const oversized = new File([new Uint8Array(PDF_TOOL_LIMITS.maxFileSizeBytes + 1)], 'huge.pdf', {
      type: 'application/pdf'
    });
    await expect(validateSinglePdfFile(oversized)).rejects.toThrow(/exceeds/i);

    const doc = await PDFDocument.create();
    doc.addPage();
    const raw = await doc.save();
    const encryptedBytes = new Uint8Array(raw.length + 12);
    encryptedBytes.set(raw);
    encryptedBytes.set(new TextEncoder().encode('/Encrypt 1 0'), raw.length);
    const encrypted = new File([encryptedBytes], 'locked.pdf', { type: 'application/pdf' });
    await expect(validateSinglePdfFile(encrypted)).rejects.toThrow(/password-protected|encrypted/i);
  });
});

describe('Tasks 2-6: PdfMergePageComponent Full Workflow', () => {
  it('validates custom page range helpers, advanced sequence bidirectional sync, and output filename rules', () => {
    expect(expandCustomPageRange('1-3', 5, 1)).toEqual({
      valid: true,
      pageNumbers: [1, 2, 3],
      error: null
    });
    expect(expandCustomPageRange('2, 2', 5, 1)).toEqual({
      valid: true,
      pageNumbers: [2, 2],
      error: null
    });
    expect(expandCustomPageRange('6', 5, 2).error).toBe('File 2 has 5 pages.');
    expect(expandCustomPageRange('5-2', 5, 1).valid).toBe(false);
    expect(expandCustomPageRange('abc', 5, 1).valid).toBe(false);

    const files = [
      { id: 'f1', pageCount: 5 },
      { id: 'f2', pageCount: 6 },
      { id: 'f3', pageCount: 8 }
    ];
    const parsed = parseCustomSequence('1:1-3, 2:4-6, 3:7-8', files);
    expect(parsed.valid).toBe(true);
    expect(parsed.rows).toEqual([
      { fileId: 'f1', pageRange: '1-3' },
      { fileId: 'f2', pageRange: '4-6' },
      { fileId: 'f3', pageRange: '7-8' }
    ]);

    expect(
      serializeCustomSequence(
        parsed.rows.map((r, i) => ({ id: `r${i}`, fileId: r.fileId, pageRange: r.pageRange })),
        files
      )
    ).toBe('1:1-3, 2:4-6, 3:7-8');

    expect(sanitizeMergedFilename('report:2026*final?')).toEqual({
      filename: 'report2026final.pdf',
      error: null
    });
    expect(sanitizeMergedFilename('my-doc.pdf').filename).toBe('my-doc.pdf');
    expect(sanitizeMergedFilename('   ').error).toBe('File name cannot be empty.');
    const longBase = 'a'.repeat(120);
    const clamped = sanitizeMergedFilename(longBase);
    expect(clamped.filename.endsWith('.pdf')).toBe(true);
    expect(clamped.filename.length).toBeLessThanOrEqual(100);
  });

  it('reorders by drag and buttons, supports custom page slices (1:1-3, 2:4-6, 5:7-8), opens in-place system preview, supports Back without reset, and hands off in memory', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:test-preview-${Math.random()}`);
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => ({} as Window));

    const page = createInContext(() => new PdfMergePageComponent());
    const f1 = await createTaggedPdfFile('one.pdf', 5, 'F1');
    const f2 = await createTaggedPdfFile('two.pdf', 6, 'F2');
    const f3 = await createTaggedPdfFile('three.pdf', 4, 'F3');
    const f4 = await createTaggedPdfFile('four.pdf', 4, 'F4');
    const f5 = await createTaggedPdfFile('five.pdf', 8, 'F5');

    await page.onFilesAdded([f1, f2, f3, f4, f5]);
    expect(page.items()).toHaveLength(5);

    // Drag reorder then restore with Move buttons
    page.reorderItem(0, 1);
    expect(page.items()[0].name).toBe('two.pdf');
    page.moveUp(1);
    expect(page.items()[0].name).toBe('one.pdf');

    // Task 2: In-place system PDF preview (never opens another browser tab)
    page.openInputPreview(page.items()[1]);
    expect(page.lastPreviewedTarget()?.title).toBe('two.pdf');
    expect(createUrlSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).not.toHaveBeenCalled();

    // Smooth close transition on preview modal
    page.closePreview();
    expect(page.isClosingPreview()).toBe(true);
    await new Promise(resolve => setTimeout(resolve, 220));
    expect(page.lastPreviewedTarget()).toBeNull();
    expect(revokeUrlSpy).toHaveBeenCalledTimes(1);

    // Task 4: Custom pages mode matching exact spec example (1:1-3, 2:4-6, 5:7-8) + Custom Dropdown
    page.setMergeMode('custom');
    const firstRowId = page.customRows()[0].id;
    page.toggleFileDropdown(firstRowId);
    expect(page.openFileDropdownRowId()).toBe(firstRowId);
    page.selectCustomRowFile(firstRowId, page.items()[1].id);
    expect(page.openFileDropdownRowId()).toBeNull();
    expect(page.getFileDisplayMeta(page.customRows()[0].fileId)?.item.name).toBe('two.pdf');

    page.onAdvancedSequenceInput('1:1-3, 2:4-6, 5:7-8');
    expect(page.advancedSequenceError()).toBeNull();
    expect(page.customRows()).toHaveLength(3);
    expect(page.outputSummaryText()).toBe('Output: 8 pages from 3 files');
    expect(page.canMerge()).toBe(true);

    // Invalid range disables Merge and shows file page count error
    const secondRowId = page.customRows()[1].id;
    page.onCustomRowRangeInput(secondRowId, '9');
    expect(page.canMerge()).toBe(false);
    expect(page.evaluatedCustomRows()[1].validation.error).toBe('File 2 has 6 pages.');

    // Restore valid sequence and run merge
    page.onAdvancedSequenceInput('1:1-3, 2:4-6, 5:7-8');
    await page.runMerge();

    // Task 5 & Task 6: Separate Result view, base filename + constant .pdf, in-place Preview
    const res = page.result();
    expect(res).not.toBeNull();
    expect(res!.totalPages).toBe(8);
    expect(page.outputFilenameInput()).toBe('merged.pdf');
    expect(page.outputFilenameBase()).toBe('merged');

    // Verify exact merged page sequence widths (200 + origPage*10): F1(1,2,3)=210,220,230; F2(4,5,6)=240,250,260; F5(7,8)=270,280
    const mergedDoc = await PDFDocument.load(res!.bytes);
    expect(mergedDoc.getPageCount()).toBe(8);
    const widths = mergedDoc.getPages().map(p => p.getWidth());
    expect(widths).toEqual([210, 220, 230, 240, 250, 260, 270, 280]);

    page.onOutputFilenameInput('quarterly/report*2026.pdf');
    page.normalizeFilenameOnBlur();
    expect(page.outputFilenameInput()).toBe('quarterlyreport2026.pdf');
    expect(page.outputFilenameBase()).toBe('quarterlyreport2026');

    page.openMergedPreview();
    expect(page.lastPreviewedTarget()?.title).toBe('quarterlyreport2026.pdf');
    expect(page.lastPreviewedTarget()?.byteLength).toBe(res!.bytes.byteLength);
    expect(openSpy).not.toHaveBeenCalled();

    page.downloadResult();
    expect(page.hasDownloaded()).toBe(true);

    let handedOff: { toolId: string; file: File } | null = null;
    page.openToolWithFile.subscribe(evt => {
      handedOff = evt;
    });
    page.handoffToTool('pdf-split');
    expect(handedOff).not.toBeNull();
    expect(handedOff!.toolId).toBe('pdf-split');
    expect(handedOff!.file.name).toBe('quarterlyreport2026.pdf');
    expect(handedOff!.file.size).toBe(res!.bytes.byteLength);

    // Back returns to workspace while keeping uploaded files and custom slices intact
    page.backToWorkspace();
    expect(page.result()).toBeNull();
    expect(page.items()).toHaveLength(5);
    expect(page.customRows()).toHaveLength(3);
    expect(page.mergeMode()).toBe('custom');

    // Start over clears all files, result, and preview URLs from memory
    page.startOver();
    expect(page.items()).toHaveLength(0);
    expect(page.result()).toBeNull();
    expect(page.customRows()).toHaveLength(0);
    expect(page.lastPreviewedTarget()).toBeNull();
    expect(revokeUrlSpy).toHaveBeenCalledTimes(2);

    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    openSpy.mockRestore();
  });

  it('resolves sequence numbers to highlighted file-name badges and provides number autocomplete suggestions', async () => {
    const page = createInContext(() => new PdfMergePageComponent());
    const f1 = await createTaggedPdfFile('alankar.pdf', 10, 'A');
    const f2 = await createTaggedPdfFile('farming.pdf', 7, 'B');
    await page.onFilesAdded([f1, f2]);

    const tokens = resolveSequenceBadgeTokens('1:1-3, 2:4-5', page.items());
    expect(tokens.map(t => ({ name: t.fileName, pages: t.pageRange, valid: t.valid }))).toEqual([
      { name: 'alankar.pdf', pages: '1-3', valid: true },
      { name: 'farming.pdf', pages: '4-5', valid: true }
    ]);

    // Typing a partial file number "2" suggests file 2 in sequence format
    const suggestions = getSequenceSuggestions('1:1-3, 2', page.items());
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0].fileName).toBe('farming.pdf');
    expect(suggestions[0].suggestedExpression).toBe('2:1-7');

    page.setMergeMode('custom');
    page.onAdvancedSequenceInput('1:1-3, 2');
    expect(page.sequenceSuggestionsOpen()).toBe(true);
    page.applySequenceSuggestion(page.sequenceSuggestions()[0]);
    expect(page.advancedSequenceText()).toBe('1:1-3, 2:1-7');
    expect(page.resolvedSequenceBadges().map(b => b.fileName)).toEqual(['alankar.pdf', 'farming.pdf']);
    expect(page.sequenceSuggestionsOpen()).toBe(false);
    expect(page.advancedSequenceError()).toBeNull();
  });
});

describe('PdfSplitPageComponent & PdfCompressPageComponent (Session Memory Handoff)', () => {
  it('applies preset chip state, validates ranges, splits PDF/ZIP, and consumes in-memory transferred files', async () => {
    const transfer = new FileTransferService();
    const page = createInContext(() => new PdfSplitPageComponent(), [[FileTransferService, transfer]]);

    page.onPresetSelected(page.landing.chips[1]);
    expect(page.mode()).toBe('every-n');

    const multi = readCorpusAsBrowserFile('multipage_table_01.pdf');
    transfer.setPendingFiles([multi]);
    // Simulate signal consumption in test
    await page.onFilesSelected(transfer.consumePendingFiles());
    expect(page.selectedFile()).not.toBeNull();

    page.setMode('range');
    page.onRangeInput('999');
    expect(page.rangeError()).toBeTruthy();
    expect(page.canSplit()).toBe(false);

    page.onRangeInput('1');
    await page.runSplit();
    expect(page.result()?.outputFormat).toBe('pdf');

    page.setMode('each-page');
    await page.runSplit();
    const zipRes = page.result();
    expect(zipRes?.outputFormat).toBe('zip');
    const zip = await JSZip.loadAsync(await zipRes!.blob.arrayBuffer());
    expect(Object.keys(zip.files).length).toBe(page.selectedFile()!.pageCount);
  });

  it('compresses real scanned PDF and verifies output details', async () => {
    const transfer = new FileTransferService();
    const page = createInContext(() => new PdfCompressPageComponent(), [[FileTransferService, transfer]]);
    page.onPresetSelected(page.landing.chips[0]);
    expect(page.level()).toBe('medium');

    const scanned = readCorpusAsBrowserFile('scanned_page_01.pdf');
    await page.onFilesSelected([scanned]);
    await page.runCompress();
    const res = page.result();
    expect(res).not.toBeNull();
    expect(res!.compressedBytes).toBeLessThanOrEqual(scanned.size);
    const outDoc = await PDFDocument.load(res!.bytes);
    expect(outDoc.getPageCount()).toBe(page.selectedFile()!.pageCount);
  });
});
