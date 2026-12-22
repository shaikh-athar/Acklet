// @vitest-environment jsdom
// apps/tool-pdf/src/pdf-pages.spec.ts
import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, rgb } from 'pdf-lib';
import JSZip from 'jszip';
import { TOOL_REGISTRY } from '@acklet/tool-registry';
import { getToolUrl, tKey } from '@acklet/shared';
import { FileTransferService, buttonVariants } from '@acklet/tool-shell';
import { resolveActivePdfToolId } from './app/app.component';
import { PDF_AD_CONFIG, PDF_TOOL_LIMITS } from './config/pdf-tools.config';
import { PdfMergePageComponent } from './pages/pdf-merge-page.component';
import { PdfSplitPageComponent } from './pages/pdf-split-page.component';
import { PdfCompressPageComponent } from './pages/pdf-compress-page.component';
import { PdfPageEditorComponent } from './components/pdf-page-editor.component';
import { createDefaultPagePlan, getPagePlanEditSummary } from './core/pdf-common';
import { getPdfJs } from './core/pdfjs-loader';
import { NON_LATIN_MARK_ERROR, validateOutputMarks } from './core/pdf-output-marks';
import {
  applyBlankDetectionToPagePlan,
  detectBlankPages,
  formatBlankRemovalEstimate,
  formatBlankRemovedNotice,
  isPixelBufferNearWhite
} from './core/pdf-blank-pages';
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
      expect(m.slug).toBe(slug);
      expect(m.subdomain).toBeUndefined();
      expect(m.executionMode).toBe('browser');
      expect(m.layout).toBe('fullBleed');
      expect(m.about).toBeUndefined();
      expect(m.howTo).toBeUndefined();
      expect(m.faqs).toBeUndefined();
      expect(m.navLinks).toEqual([{ id: 'tool', label: 'Tool' }]);
      expect(m.related).toContain('file-converter');
    }
  });

  it('builds path-based tools host URLs and resolves PDF tools by path and legacy hostname', () => {
    expect(getToolUrl('pdf-merge', { baseDomain: 'localhost', isProduction: false, portMap: { portal: 4200 } })).toBe(
      'http://tools.localhost:4200/pdf-merge'
    );
    expect(getToolUrl('pdf-split', { baseDomain: 'localhost', isProduction: false, portMap: { portal: 4200 } })).toBe(
      'http://tools.localhost:4200/pdf-split'
    );
    expect(getToolUrl('pdf-compress', { baseDomain: 'localhost', isProduction: false, portMap: { portal: 4200 } })).toBe(
      'http://tools.localhost:4200/pdf-compress'
    );
    expect(resolveActivePdfToolId('tools.localhost', '/pdf-merge', '')).toBe('pdf-merge');
    expect(resolveActivePdfToolId('tools.localhost', '/pdf-split', '')).toBe('pdf-split');
    expect(resolveActivePdfToolId('tools.localhost', '/pdf-compress', '')).toBe('pdf-compress');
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

describe('PdfSplitPageComponent & PdfCompressPageComponent (3-Page Flow & Session Memory Handoff)', () => {
  it('omits multi-file limits from PDF Split landing subtext', () => {
    const page = createInContext(() => new PdfSplitPageComponent());
    expect(tKey(page.landing.subtext)).toBe('Extract page ranges, split every N pages, or save each page separately.');
    expect(tKey(page.landing.subtext)).not.toContain('Up to 20 files');
  });

  it('runs full 3-page Split workflow: input preview/filename, range split/ZIP parts, output rename, Back, Split again, and handoff', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:split-preview-${Math.random()}`);
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const transfer = new FileTransferService();
    const page = createInContext(() => new PdfSplitPageComponent(), [[FileTransferService, transfer]]);

    page.onPresetSelected(page.landing.chips[1]);
    expect(page.mode()).toBe('every-n');

    const multi = readCorpusAsBrowserFile('multipage_table_01.pdf');
    transfer.setPendingFiles([multi]);
    page.consumeTransferredFiles();
    // Wait for async file validation
    await new Promise(resolve => setTimeout(resolve, 60));
    expect(page.selectedFile()).not.toBeNull();
    expect(page.selectedFile()!.name).toBe('multipage_table_01.pdf');

    // Input page preview opens in-place preview overlay
    page.openInputPreview();
    expect(page.previewController.activePreview()?.title).toBe('multipage_table_01.pdf');
    page.closePreview();

    page.setMode('range');
    page.onRangeInput('999');
    expect(page.rangeError()).toBeTruthy();
    expect(page.canSplit()).toBe(false);

    page.onRangeInput('1');
    await page.runSplit();
    expect(page.result()?.outputFormat).toBe('pdf');
    expect(page.outputFilenameBase()).toBeTruthy();

    // Rename output with constant .pdf extension, preview output, and test Back / Split again
    page.onOutputFilenameInput('chapter:one?.pdf');
    page.normalizeFilenameOnBlur();
    expect(page.outputFilenameInput()).toBe('chapterone.pdf');
    expect(page.outputFilenameBase()).toBe('chapterone');

    page.openOutputPreview();
    expect(page.previewController.activePreview()?.title).toBe('chapterone.pdf');

    page.downloadResult();
    expect(page.hasDownloaded()).toBe(true);

    let handedOff: { toolId: string; file: File } | null = null;
    page.openToolWithFile.subscribe(evt => {
      handedOff = evt;
    });
    page.handoffToTool('pdf-compress');
    expect(handedOff?.toolId).toBe('pdf-compress');
    expect(handedOff?.file.name).toBe('chapterone.pdf');

    // Back / Split again preserves loaded PDF & settings without clearing files
    page.splitAgain();
    expect(page.result()).toBeNull();
    expect(page.selectedFile()?.name).toBe('multipage_table_01.pdf');
    expect(page.mode()).toBe('range');

    // Each-page ZIP split with individual part preview + .zip rename
    page.setMode('each-page');
    await page.runSplit();
    const zipRes = page.result();
    expect(zipRes?.outputFormat).toBe('zip');
    expect(zipRes!.outputs.length).toBe(page.selectedFile()!.pageCount);

    page.onOutputFilenameInput('all_sections');
    page.normalizeFilenameOnBlur();
    expect(page.outputFilenameInput()).toBe('all_sections.zip');
    expect(page.outputFilenameBase()).toBe('all_sections');

    page.openPartPreview(zipRes!.outputs[0]);
    expect(page.previewController.activePreview()?.title).toBe(zipRes!.outputs[0].filename);

    const zip = await JSZip.loadAsync(await zipRes!.blob.arrayBuffer());
    expect(Object.keys(zip.files).length).toBe(page.selectedFile()!.pageCount);

    page.startOver();
    expect(page.selectedFile()).toBeNull();
    expect(page.result()).toBeNull();
    expect(page.previewController.activePreview()).toBeNull();
    expect(revokeUrlSpy).toHaveBeenCalled();

    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  });

  it('runs full 3-page Compress workflow: input preview/filename, compress metrics, rename, Back, Compress again, and handoff', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:compress-preview-${Math.random()}`);
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const transfer = new FileTransferService();
    const page = createInContext(() => new PdfCompressPageComponent(), [[FileTransferService, transfer]]);
    page.onPresetSelected(page.landing.chips[0]);
    expect(page.level()).toBe('medium');

    const scanned = readCorpusAsBrowserFile('scanned_page_01.pdf');
    await page.onFilesSelected([scanned]);
    expect(page.selectedFile()?.name).toBe('scanned_page_01.pdf');

    page.openInputPreview();
    expect(page.previewController.activePreview()?.title).toBe('scanned_page_01.pdf');

    await page.runCompress();
    const res = page.result();
    expect(res).not.toBeNull();
    expect(res!.compressedBytes).toBeLessThanOrEqual(scanned.size);
    const outDoc = await PDFDocument.load(res!.bytes);
    expect(outDoc.getPageCount()).toBe(page.selectedFile()!.pageCount);

    page.onOutputFilenameInput('clean*scan.pdf');
    page.normalizeFilenameOnBlur();
    expect(page.outputFilenameInput()).toBe('cleanscan.pdf');
    expect(page.outputFilenameBase()).toBe('cleanscan');

    page.openOutputPreview();
    expect(page.previewController.activePreview()?.title).toBe('cleanscan.pdf');

    page.downloadResult();
    expect(page.hasDownloaded()).toBe(true);

    let handedOff: { toolId: string; file: File } | null = null;
    page.openToolWithFile.subscribe(evt => {
      handedOff = evt;
    });
    page.handoffToTool('pdf-split');
    expect(handedOff?.toolId).toBe('pdf-split');
    expect(handedOff?.file.name).toBe('cleanscan.pdf');

    // Back / Compress again preserves loaded file & level
    page.backToWorkspace();
    expect(page.result()).toBeNull();
    expect(page.selectedFile()?.name).toBe('scanned_page_01.pdf');
    expect(page.level()).toBe('medium');

    page.startOver();
    expect(page.selectedFile()).toBeNull();
    expect(page.previewController.activePreview()).toBeNull();
    expect(revokeUrlSpy).toHaveBeenCalled();

    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
  });
});

describe('Item 1: In-Place Page Editor (Merge & Split)', () => {
  function sha256Hex(bytes: Uint8Array): string {
    return createHash('sha256').update(bytes).digest('hex');
  }

  it('stays responsive (<200ms per action) on a 30-page PDF and enforces last-page deletion guard', async () => {
    const thirtyFile = await createTaggedPdfFile('thirty.pdf', 30, 'T30');
    const thirtyBytes = new Uint8Array(await thirtyFile.arrayBuffer());
    const originalHash = sha256Hex(thirtyBytes);

    const editor = createInContext(() => new PdfPageEditorComponent());
    editor.entries.set(createDefaultPagePlan(30));

    const measure = (fn: () => void): number => {
      const start = performance.now();
      fn();
      return performance.now() - start;
    };

    expect(measure(() => editor.rotateRight(0))).toBeLessThan(200);
    expect(editor.entries()[0].rotation).toBe(90);

    expect(measure(() => editor.rotateLeft(1))).toBeLessThan(200);
    expect(editor.entries()[1].rotation).toBe(270);

    expect(measure(() => editor.deletePage(5))).toBeLessThan(200);
    expect(editor.entries()[5].deleted).toBe(true);
    expect(editor.activeCount()).toBe(29);

    expect(measure(() => editor.undoDelete(5))).toBeLessThan(200);
    expect(editor.entries()[5].deleted).toBe(false);
    expect(editor.activeCount()).toBe(30);

    expect(measure(() => editor.reorderPage(0, 14))).toBeLessThan(200);
    expect(editor.entries()[14].sourcePageIndex).toBe(1);

    // Delete 29 pages -> last remaining page cannot be deleted
    for (let i = 0; i < 29; i++) {
      editor.deletePage(i);
    }
    expect(editor.activeCount()).toBe(1);
    editor.deletePage(29);
    expect(editor.activeCount()).toBe(1);
    expect(editor.lastPageNotice()).toBe('At least 1 page must remain.');

    editor.resetEdits();
    expect(editor.activeCount()).toBe(30);
    expect(editor.hasEdits()).toBe(false);
    expect(sha256Hex(thirtyBytes)).toBe(originalHash);
  });

  it('applies non-destructive page plan to Merge All & Custom output while leaving source file hashes unchanged', async () => {
    const mergePage = createInContext(() => new PdfMergePageComponent());
    const f1 = await createTaggedPdfFile('alpha.pdf', 4, 'A'); // widths: 210, 220, 230, 240
    const f2 = await createTaggedPdfFile('beta.pdf', 2, 'B');  // widths: 210, 220

    const f1HashBefore = sha256Hex(new Uint8Array(await f1.arrayBuffer()));
    await mergePage.onFilesAdded([f1, f2]);

    // Edit alpha.pdf: rotate orig p1 (+90), delete orig p2, move orig p3 first -> edited order: [p3(0°), p1(90°), p4(0°)]
    const plan = createDefaultPagePlan(4);
    plan[0].rotation = 90;
    plan[1].deleted = true;
    const reordered = [plan[2], plan[0], plan[1], plan[3]];
    mergePage.openPageEditor(mergePage.items()[0].id);
    expect(mergePage.editingItem()?.id).toBe(mergePage.items()[0].id);
    mergePage.onItemPagePlanChange(mergePage.items()[0].id, reordered);
    mergePage.closePageEditor();

    expect(mergePage.activePageCountFor(mergePage.items()[0])).toBe(3);
    expect(mergePage.anyFileEdited()).toBe(true);
    expect(mergePage.totalInputPages()).toBe(5);

    // Merge All Pages -> exact order [230(0°), 210(90°), 240(0°), 210(0°), 220(0°)]
    await mergePage.runMerge();
    const allRes = mergePage.result()!;
    const allDoc = await PDFDocument.load(allRes.bytes);
    expect(allDoc.getPageCount()).toBe(5);
    expect(allDoc.getPages().map(p => p.getWidth())).toEqual([230, 210, 240, 210, 220]);
    expect(allDoc.getPage(1).getRotation().angle).toBe(90);

    // Source file hash unchanged
    const f1HashAfter = sha256Hex(mergePage.items()[0].bytes);
    expect(f1HashAfter).toBe(f1HashBefore);

    // Merge Custom Pages refers to edited order: 1:1-2 takes alpha edited pages 1 & 2 ([230(0°), 210(90°)])
    mergePage.backToWorkspace();
    mergePage.setMergeMode('custom');
    mergePage.onAdvancedSequenceInput('1:1-2, 2:2');
    expect(mergePage.advancedSequenceError()).toBeNull();
    await mergePage.runMerge();
    const customDoc = await PDFDocument.load(mergePage.result()!.bytes);
    expect(customDoc.getPageCount()).toBe(3);
    expect(customDoc.getPages().map(p => p.getWidth())).toEqual([230, 210, 220]);
    expect(customDoc.getPage(1).getRotation().angle).toBe(90);
  });

  it('applies non-destructive page plan to Split range & every-n modes using edited page numbers', async () => {
    const splitPage = createInContext(() => new PdfSplitPageComponent());
    const doc = await createTaggedPdfFile('split-src.pdf', 4, 'S'); // widths 210, 220, 230, 240
    const hashBefore = sha256Hex(new Uint8Array(await doc.arrayBuffer()));

    await splitPage.onFilesSelected([doc]);
    splitPage.openPageEditor();
    expect(splitPage.isEditingPages()).toBe(true);

    // Delete orig p1, rotate orig p2 by 90°, swap orig p3 & p4 -> edited pages: [p2(90°)=220, p4(0°)=240, p3(0°)=230]
    const plan = createDefaultPagePlan(4);
    plan[0].deleted = true;
    plan[1].rotation = 90;
    const editedPlan = [plan[0], plan[1], plan[3], plan[2]];
    splitPage.onPagePlanChange(editedPlan);
    splitPage.closePageEditor();

    expect(splitPage.editedPageCount()).toBe(3);
    expect(splitPage.hasPageEdits()).toBe(true);

    splitPage.setMode('range');
    splitPage.onRangeInput('4');
    expect(splitPage.rangeError()).toBeTruthy();

    splitPage.onRangeInput('1-2');
    expect(splitPage.rangeError()).toBeNull();
    await splitPage.runSplit();

    const outDoc = await PDFDocument.load(splitPage.result()!.primaryBytes!);
    expect(outDoc.getPageCount()).toBe(2);
    expect(outDoc.getPages().map(p => p.getWidth())).toEqual([220, 240]);
    expect(outDoc.getPage(0).getRotation().angle).toBe(90);
    expect(sha256Hex(splitPage.selectedFile()!.bytes)).toBe(hashBefore);
  });
});

describe('Item 2: Click-to-Select Pages for Ranges', () => {
  it('syncs click selection and typed range two-ways, supports Shift+click contiguous ranges, and keyboard Space toggle', () => {
    const editor = createInContext(() => new PdfPageEditorComponent());
    editor.entries.set(createDefaultPagePlan(8));

    // Clicking pages 1, 2, 3, 5 -> produces "1-3, 5" and "4 pages selected"
    editor.onThumbClick({}, 1);
    editor.onThumbClick({}, 2);
    editor.onThumbClick({}, 3);
    editor.onThumbClick({}, 5);
    expect(editor.rangeInputText()).toBe('1-3, 5');
    expect(editor.selectionCountText()).toBe('4 pages selected');

    // Typing "2, 4-6" updates selectedPages identically
    editor.onRangeTextInput('2, 4-6');
    expect(Array.from(editor.selectedPages()).sort((a, b) => a - b)).toEqual([2, 4, 5, 6]);
    expect(editor.selectionCountText()).toBe('4 pages selected');

    // Clear then Shift+click contiguous range in order: click 2 then Shift+click 6 -> "2-6"
    editor.clearSelection();
    editor.onThumbClick({}, 2);
    editor.onThumbClick({ shiftKey: true }, 6);
    expect(editor.rangeInputText()).toBe('2-6');
    expect(editor.selectionCountText()).toBe('5 pages selected');

    // Keyboard Space toggles selection and prevents scrolling
    let prevented = false;
    editor.onThumbKeydown(
      { key: ' ', shiftKey: false, preventDefault: () => { prevented = true; } } as any,
      8
    );
    expect(prevented).toBe(true);
    expect(editor.selectedPages().has(8)).toBe(true);
    expect(editor.rangeInputText()).toBe('2-6, 8');
  });

  it('opens Custom Merge row Pick pages grid and confirms selected range into that row', async () => {
    const mergePage = createInContext(() => new PdfMergePageComponent());
    const f1 = await createTaggedPdfFile('doc-one.pdf', 6, 'D1');
    await mergePage.onFilesAdded([f1]);

    mergePage.setMergeMode('custom');
    const rowId = mergePage.customRows()[0].id;
    mergePage.openPagePickerForRow(rowId);
    expect(mergePage.pickingTarget()?.row.id).toBe(rowId);
    expect(mergePage.pickingTarget()?.item.name).toBe('doc-one.pdf');

    mergePage.onPickPagesConfirmed(rowId, '1-3, 5');
    expect(mergePage.pickingTarget()).toBeNull();
    expect(mergePage.customRows()[0].pageRange).toBe('1-3, 5');
    expect(mergePage.advancedSequenceText()).toBe('1:1-3, 5');
    expect(mergePage.outputSummaryText()).toBe('Output: 4 pages from 1 file');
  });
});

describe('Item 3: Output Options (Page Numbers, Header & Watermark)', () => {
  async function extractPageTexts(pdfBytes: Uint8Array): Promise<string[]> {
    const pdfjs = await getPdfJs();
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(pdfBytes), useWorkerFetch: false });
    try {
      const doc = await loadingTask.promise;
      const texts: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const line = content.items
          .map((item: { str?: string }) => item.str || '')
          .join(' ')
          .trim();
        texts.push(line);
        page.cleanup();
      }
      return texts;
    } finally {
      await loadingTask.destroy().catch(() => undefined);
    }
  }

  it('draws accurate page numbers on custom merged output and keeps watermark readable at 5% & 50% without blocking body text', async () => {
    const mergePage = createInContext(() => new PdfMergePageComponent());
    const f1 = await createTaggedPdfFile('first.pdf', 3, 'BODYA');
    const f2 = await createTaggedPdfFile('second.pdf', 3, 'BODYB');
    await mergePage.onFilesAdded([f1, f2]);

    mergePage.setMergeMode('custom');
    mergePage.onAdvancedSequenceInput('1:1-2, 2:2-3');

    // 5% opacity watermark + header + "Page {n} of {total}"
    mergePage.outputOptions.set({
      pageNumbersEnabled: true,
      pageNumberPosition: 'bottom-right',
      pageNumberFormat: 'page-of-total',
      headerText: 'Acklet Merge Header',
      watermarkText: 'CONFIDENTIAL',
      watermarkOpacityPercent: 5,
      watermarkRotation: 45
    });

    await mergePage.runMerge();
    const res5 = mergePage.result()!;
    const texts5 = await extractPageTexts(res5.bytes);
    expect(texts5).toHaveLength(4);
    expect(texts5[0]).toContain('BODYA-P1');
    expect(texts5[0]).toContain('Acklet Merge Header');
    expect(texts5[0]).toContain('CONFIDENTIAL');
    expect(texts5[0]).toContain('Page 1 of 4');
    expect(texts5[3]).toContain('BODYB-P3');
    expect(texts5[3]).toContain('Page 4 of 4');

    // 50% opacity at 0 degrees + "{n}" format
    mergePage.backToWorkspace();
    mergePage.outputOptions.set({
      pageNumbersEnabled: true,
      pageNumberPosition: 'bottom-center',
      pageNumberFormat: 'number',
      headerText: '',
      watermarkText: 'DRAFT COPY',
      watermarkOpacityPercent: 50,
      watermarkRotation: 0
    });
    await mergePage.runMerge();
    const texts50 = await extractPageTexts(mergePage.result()!.bytes);
    expect(texts50[0]).toContain('BODYA-P1');
    expect(texts50[0]).toContain('DRAFT COPY');
    expect(texts50[0]).toContain('1');

    // Start over resets output options
    mergePage.startOver();
    expect(mergePage.outputOptions().pageNumbersEnabled).toBe(false);
    expect(mergePage.outputOptions().headerText).toBe('');
    expect(mergePage.outputOptions().watermarkText).toBe('');
  });

  it('applies output options to both Split single-PDF and Split ZIP files and flags non-Latin text without disabling Merge', async () => {
    // Non-Latin validation (Gujarati, Hindi, Emoji) blocks only affected option
    for (const sample of ['ગુજરાતી', 'हिन्दी', '📄']) {
      const check = validateOutputMarks({
        pageNumbersEnabled: true,
        pageNumberPosition: 'bottom-center',
        pageNumberFormat: 'number',
        headerText: sample,
        watermarkText: 'VALID',
        watermarkOpacityPercent: 20,
        watermarkRotation: 45
      });
      expect(check.headerError).toBe(NON_LATIN_MARK_ERROR);
      expect(check.watermarkError).toBeNull();
      expect(check.effectiveOptions.headerText).toBe('');
      expect(check.effectiveOptions.watermarkText).toBe('VALID');
    }

    const mergePage = createInContext(() => new PdfMergePageComponent());
    const f1 = await createTaggedPdfFile('latin1.pdf', 2, 'L1');
    const f2 = await createTaggedPdfFile('latin2.pdf', 2, 'L2');
    await mergePage.onFilesAdded([f1, f2]);
    mergePage.outputOptions.update(o => ({
      ...o,
      headerText: 'हिन्दी Header',
      watermarkText: 'SAFE_MARK'
    }));
    // Merge button stays enabled even when header contains non-Latin text
    expect(mergePage.canMerge()).toBe(true);
    await mergePage.runMerge();
    const mergedTexts = await extractPageTexts(mergePage.result()!.bytes);
    expect(mergedTexts[0]).not.toContain('Header');
    expect(mergedTexts[0]).toContain('SAFE_MARK');

    // Split ZIP applies marks to each extracted file
    const splitPage = createInContext(() => new PdfSplitPageComponent());
    const src = await createTaggedPdfFile('mark-split.pdf', 2, 'MS');
    await splitPage.onFilesSelected([src]);
    splitPage.setMode('each-page');
    splitPage.outputOptions.set({
      pageNumbersEnabled: true,
      pageNumberPosition: 'bottom-center',
      pageNumberFormat: 'page-of-total',
      headerText: 'Split Header',
      watermarkText: 'INTERNAL',
      watermarkOpacityPercent: 25,
      watermarkRotation: 45
    });
    await splitPage.runSplit();
    const zipOutputs = splitPage.result()!.outputs;
    expect(zipOutputs).toHaveLength(2);
    const part1Texts = await extractPageTexts(zipOutputs[0].bytes);
    expect(part1Texts[0]).toContain('Split Header');
    expect(part1Texts[0]).toContain('INTERNAL');
    expect(part1Texts[0]).toContain('Page 1 of 1');
  });

  // ── Item 4: Remove blank pages ────────────────────────────────────────────
  function createTinySignaturePngBytes(): Uint8Array {
    // Minimal 16x16 RGB PNG with white background and faint gray (210, 210, 210) signature pixels.
    const width = 16;
    const height = 16;
    const raw = Buffer.alloc(height * (1 + width * 3));
    for (let y = 0; y < height; y++) {
      const rowOffset = y * (1 + width * 3);
      raw[rowOffset] = 0; // filter none
      for (let x = 0; x < width; x++) {
        const px = rowOffset + 1 + x * 3;
        const isInk = y >= 6 && y <= 8 && x >= 3 && x <= 12;
        const v = isInk ? 210 : 254;
        raw[px] = v;
        raw[px + 1] = v;
        raw[px + 2] = v;
      }
    }

    const crcTable = (() => {
      const table = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
          c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[n] = c >>> 0;
      }
      return table;
    })();

    const pngChunk = (type: string, data: Buffer): Buffer => {
      const lenBuf = Buffer.alloc(4);
      lenBuf.writeUInt32BE(data.length, 0);
      const typeBuf = Buffer.from(type, 'ascii');
      let crc = 0xffffffff;
      for (const b of typeBuf) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
      for (const b of data) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
      const crcBuf = Buffer.alloc(4);
      crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
      return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
    };

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // bit depth
    ihdr[9] = 2; // RGB
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    return new Uint8Array(
      Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        pngChunk('IHDR', ihdr),
        pngChunk('IDAT', deflateSync(raw)),
        pngChunk('IEND', Buffer.alloc(0))
      ])
    );
  }

  function makeSolidRgbaBuffer(width: number, height: number, rgbValue: number): Uint8ClampedArray {
    const buf = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      buf[i * 4] = rgbValue;
      buf[i * 4 + 1] = rgbValue;
      buf[i * 4 + 2] = rgbValue;
      buf[i * 4 + 3] = 255;
    }
    return buf;
  }

  it('removes 2 middle blank pages, keeps faint scanned signature/stamp fixture, and allows page-editor restore', async () => {
    // 1. Verify low-res pixel threshold edge: 99.3% near-white (faint ink 0.7%) -> kept; 99.8% white -> blank
    const faintScanBuffer = makeSolidRgbaBuffer(100, 140, 255); // 14,000 pixels
    for (let p = 0; p < 100; p++) {
      // 100 faint gray signature pixels = 0.71% -> 99.29% white < 99.5%
      faintScanBuffer[p * 4] = 215;
      faintScanBuffer[p * 4 + 1] = 215;
      faintScanBuffer[p * 4 + 2] = 215;
    }
    expect(isPixelBufferNearWhite(faintScanBuffer)).toBe(false);

    const blankBuffer = makeSolidRgbaBuffer(100, 140, 252); // 100% RGB > 245
    expect(isPixelBufferNearWhite(blankBuffer)).toBe(true);

    // 2. Build PDF with 2 blank pages in middle: [p1 text, p2 blank, p3 blank, p4 faint scan PNG, p5 text]
    const doc = await PDFDocument.create();
    const p1 = doc.addPage([210, 300]);
    p1.drawText('COVER-PAGE', { x: 24, y: 260, size: 12 });
    doc.addPage([220, 300]); // p2: truly blank
    doc.addPage([230, 300]); // p3: truly blank
    const p4 = doc.addPage([240, 300]); // p4: near-empty faint scanned signature PNG (XObject)
    const sigPng = await doc.embedPng(createTinySignaturePngBytes());
    p4.drawImage(sigPng, { x: 40, y: 40, width: 48, height: 18 });
    const p5 = doc.addPage([250, 300]);
    p5.drawText('LAST-PAGE', { x: 24, y: 260, size: 12 });

    const srcBytes = new Uint8Array(await doc.save());

    const detection = await detectBlankPages(srcBytes, {
      renderPixelsForPage: async (_pageNum, w, h) => makeSolidRgbaBuffer(w, h, 255)
    });
    expect(detection.totalPages).toBe(5);
    expect(detection.blankPageNumbers).toEqual([2, 3]);
    expect(formatBlankRemovalEstimate(detection.blankPageNumbers.length)).toBe(
      '2 blank pages will be removed.'
    );

    // Verify faint scanned page 4 stayed non-blank and blank pages 2,3 are excluded from Split output
    const plan = applyBlankDetectionToPagePlan(createDefaultPagePlan(5), detection.blankPageNumbers);
    const editor = createInContext(() => new PdfPageEditorComponent());
    editor.removeBlankPagesEnabled = (() => true) as unknown as typeof editor.removeBlankPagesEnabled;
    editor.entries.set(plan);
    expect(editor.visibleEntries()).toHaveLength(5);
    expect(editor.isBlankFiltered(editor.entries()[1])).toBe(true);
    expect(editor.isBlankFiltered(editor.entries()[3])).toBe(false);
    expect(editor.activeCount()).toBe(3);

    const splitPage = createInContext(() => new PdfSplitPageComponent());
    const srcFile = new File([srcBytes], 'with-blanks.pdf', { type: 'application/pdf' });
    await splitPage.onFilesSelected([srcFile]);
    splitPage.pagePlan.set(plan);
    splitPage.blankScanned.set(true);
    splitPage.removeBlankPages.set(true);
    splitPage.setMode('range');
    splitPage.onRangeInput('1-3');
    await splitPage.runSplit();

    const splitRes = splitPage.result()!;
    expect(splitRes.removedBlankCount).toBe(2);
    expect(formatBlankRemovedNotice(splitRes.removedBlankCount)).toBe('2 blank pages removed.');
    const outDoc = await PDFDocument.load(splitRes.primaryBytes!);
    expect(outDoc.getPages().map(p => p.getWidth())).toEqual([210, 240, 250]);

    // Restoring blank page 2 keeps it in output while blank page 3 is still removed
    editor.restoreBlankPage(1);
    splitPage.pagePlan.set(editor.entries());
    splitPage.onRangeInput('1-4');
    await splitPage.runSplit();
    const restoredDoc = await PDFDocument.load(splitPage.result()!.primaryBytes!);
    expect(splitPage.result()!.removedBlankCount).toBe(1);
    expect(restoredDoc.getPages().map(p => p.getWidth())).toEqual([210, 220, 240, 250]);
  });

  it('completes blank-page detection on a 100-page PDF under 5 seconds with progress reporting', async () => {
    const doc = await PDFDocument.create();
    for (let i = 1; i <= 100; i++) {
      const page = doc.addPage([200, 280]);
      if (i % 2 === 1) {
        page.drawText(`Page ${i}`, { x: 20, y: 250, size: 11 });
      }
    }
    const bytes = new Uint8Array(await doc.save());

    let progressCalls = 0;
    let lastChecked = 0;
    const res = await detectBlankPages(bytes, {
      onProgress: (checked, total) => {
        progressCalls++;
        lastChecked = checked;
        expect(total).toBe(100);
      },
      renderPixelsForPage: async (_pageNum, w, h) => makeSolidRgbaBuffer(w, h, 255)
    });

    expect(res.totalPages).toBe(100);
    expect(res.blankPageNumbers).toHaveLength(50);
    expect(res.blankPageNumbers[0]).toBe(2);
    expect(res.blankPageNumbers[49]).toBe(100);
    expect(progressCalls).toBe(100);
    expect(lastChecked).toBe(100);
    expect(res.elapsedMs).toBeLessThan(5000);
  });

  it('summarizes active page counts and edit operations for file row Edited badges', () => {
    const clean = getPagePlanEditSummary(10, createDefaultPagePlan(10));
    expect(clean.edited).toBe(false);
    expect(clean.activeCount).toBe(10);
    expect(clean.detailLabel).toBe('');

    const plan = createDefaultPagePlan(10);
    plan[0].rotation = 90;
    plan[2].deleted = true;
    plan[4].deleted = true;
    const reordered = [plan[1], plan[0], ...plan.slice(2)];

    const editedSummary = getPagePlanEditSummary(10, reordered);
    expect(editedSummary.edited).toBe(true);
    expect(editedSummary.activeCount).toBe(8);
    expect(editedSummary.deletedCount).toBe(2);
    expect(editedSummary.rotatedCount).toBe(1);
    expect(editedSummary.reordered).toBe(true);
    expect(editedSummary.detailLabel).toBe('2 removed · 1 rotated · reordered');
  });
});
