// @vitest-environment jsdom
// apps/tool-pdf/src/pdf-organize.spec.ts
import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { createHash } from 'node:crypto';
import { PDFDocument, rgb } from 'pdf-lib';
import { TOOL_REGISTRY } from '@acklet/tool-registry';
import {
  OPERATIONS_CONFIG,
  getToolUrl,
  resolveToolSlugFromPath
} from '@acklet/shared';
import { FileTransferService } from '@acklet/tool-shell';
import { resolveActivePdfToolId } from './app/app.component';
import { PDF_ORGANIZE_LANDING_CONFIG } from './config/pdf-tools.config';
import { PdfOrganizePageComponent } from './pages/pdf-organize-page.component';
import { PdfPageEditorComponent } from './components/pdf-page-editor.component';
import { organizePdf } from './core/organize';
import { createDefaultPagePlan } from './core/pdf-common';
import {
  OrganizeService,
  applyOrganizePresetToPlan,
  sanitizeOrganizedFilename
} from './services/organize.service';

async function createTaggedPdfBytes(pageCount: number, tagPrefix = 'ORG'): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= pageCount; i++) {
    // Distinct page heights encode original page index cleanly in output metadata/dimensions
    const page = doc.addPage([300 + i * 5, 400 + i * 10]);
    page.drawText(`${tagPrefix}-PAGE-${i}`, { x: 24, y: 200, size: 14, color: rgb(0, 0, 0) });
  }
  return new Uint8Array(await doc.save());
}

async function createTaggedPdfFile(
  fileName: string,
  pageCount: number,
  tagPrefix = 'ORG'
): Promise<{ file: File; bytes: Uint8Array }> {
  const bytes = await createTaggedPdfBytes(pageCount, tagPrefix);
  return {
    file: new File([new Uint8Array(bytes)], fileName, { type: 'application/pdf' }),
    bytes
  };
}

function makeMinimalEncryptedPdfFile(fileName = 'locked.pdf'): File {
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
  return new File([new TextEncoder().encode(pdf)], fileName, { type: 'application/pdf' });
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function createInContext<T>(factory: () => T, extraProviders: Array<[any, any]> = []): T {
  const map = new Map<any, any>(extraProviders);
  const rootInjector = {
    get: (token: any, notFound?: any) => (map.has(token) ? map.get(token) : notFound)
  } as any;
  const envInjector = createEnvironmentInjector([], rootInjector);
  return runInInjectionContext(envInjector, factory);
}

describe('PDF Organize: Manifest, Routing & SEO Operations', () => {
  it('registers pdf-organize manifest, routes, and tools.config URLs', () => {
    const m = TOOL_REGISTRY['pdf-organize'];
    expect(m).toBeDefined();
    expect(m.name).toBe('PDF Organize');
    expect(m.slug).toBe('pdf-organize');
    expect(m.executionMode).toBe('browser');
    expect(m.requiresBackend).toBe(false);
    expect(m.layout).toBe('fullBleed');
    expect(m.about).toBeTruthy();
    expect(m.howTo?.length).toBe(3);
    expect(m.faqs?.map(f => f.question)).toEqual([
      'Does it upload my file?',
      'Can I undo?',
      'Does it change the original?',
      'Why is a page missing?'
    ]);
    expect(m.related).toEqual(['pdf-merge', 'pdf-split', 'pdf-compress']);

    expect(resolveToolSlugFromPath('/pdf-organize')).toBe('pdf-organize');
    expect(resolveToolSlugFromPath('/tools/pdf-organize')).toBe('pdf-organize');
    expect(resolveActivePdfToolId('tools.localhost', '/pdf-organize', '')).toBe('pdf-organize');
    expect(resolveActivePdfToolId('pdf-organize.localhost', '/', '')).toBe('pdf-organize');
    expect(getToolUrl('pdf-organize', { baseDomain: 'localhost', isProduction: false, portMap: { portal: 4200 } })).toBe(
      'http://tools.localhost:4200/pdf-organize'
    );
  });

  it('registers organize-pdf-pages, reverse-pdf-pages, and rotate-all-pdf-pages in OPERATIONS_CONFIG', () => {
    const slugs = OPERATIONS_CONFIG.filter(op => op.toolSlug === 'pdf-organize').map(o => o.operationSlug);
    expect(slugs).toEqual(['organize-pdf-pages', 'reverse-pdf-pages', 'rotate-all-pdf-pages']);
  });

  it('configures rotating headlines, subtext, and 3x6 popular chips for landing', () => {
    expect(PDF_ORGANIZE_LANDING_CONFIG.headlines.length).toBeGreaterThanOrEqual(5);
    expect(PDF_ORGANIZE_LANDING_CONFIG.headlines[0]).toEqual({
      text: 'Put your PDF pages in order.',
      highlight: 'in order.'
    });
    expect(PDF_ORGANIZE_LANDING_CONFIG.subtext).toBe('One file, up to 500 pages, 50 MB.');
    expect(PDF_ORGANIZE_LANDING_CONFIG.chipGroups.length).toBe(3);
    for (const grp of PDF_ORGANIZE_LANDING_CONFIG.chipGroups) {
      expect(grp.length).toBe(6);
    }
  });
});

describe('PDF Organize: Core Engine, Performance & Acceptance Checks', () => {
  it('reverses a 10-page PDF so output order is 10 down to 1', async () => {
    const bytes = await createTaggedPdfBytes(10, 'REV');
    const originalHash = sha256(bytes);
    const plan = applyOrganizePresetToPlan(createDefaultPagePlan(10), 'reverse');

    const result = await organizePdf({ name: 'ten.pdf', bytes }, plan);
    expect(result.filename).toBe('organized.pdf');
    expect(result.pageCount).toBe(10);
    expect(result.reordered).toBe(true);

    const outDoc = await PDFDocument.load(result.bytes);
    expect(outDoc.getPageCount()).toBe(10);
    // Page i in original has height 400 + i*10
    for (let idx = 0; idx < 10; idx++) {
      const expectedOrigPage = 10 - idx;
      expect(outDoc.getPage(idx).getHeight()).toBe(400 + expectedOrigPage * 10);
    }
    expect(sha256(bytes)).toBe(originalHash);
  });

  it('applies exact page order, 90/180/270 rotations, and deletions while keeping original hash identical', async () => {
    const bytes = await createTaggedPdfBytes(5, 'ROT');
    const originalHash = sha256(bytes);
    // Plan: [page 4 (90°), page 2 (deleted), page 5 (180°), page 1 (270°), page 3 (0°)]
    const plan = [
      { sourcePageIndex: 4, rotation: 90 as const, deleted: false },
      { sourcePageIndex: 2, rotation: 0 as const, deleted: true },
      { sourcePageIndex: 5, rotation: 180 as const, deleted: false },
      { sourcePageIndex: 1, rotation: 270 as const, deleted: false },
      { sourcePageIndex: 3, rotation: 0 as const, deleted: false }
    ];

    const res = await organizePdf({ name: 'five.pdf', bytes }, plan);
    expect(res.pageCount).toBe(4);
    expect(res.deletedCount).toBe(1);
    expect(res.rotatedCount).toBe(3);
    expect(res.reordered).toBe(true);

    const outDoc = await PDFDocument.load(res.bytes);
    expect(outDoc.getPageCount()).toBe(4);
    expect(outDoc.getPage(0).getHeight()).toBe(400 + 4 * 10);
    expect(outDoc.getPage(0).getRotation().angle).toBe(90);
    expect(outDoc.getPage(1).getHeight()).toBe(400 + 5 * 10);
    expect(outDoc.getPage(1).getRotation().angle).toBe(180);
    expect(outDoc.getPage(2).getHeight()).toBe(400 + 1 * 10);
    expect(outDoc.getPage(2).getRotation().angle).toBe(270);
    expect(outDoc.getPage(3).getHeight()).toBe(400 + 3 * 10);
    expect(outDoc.getPage(3).getRotation().angle).toBe(0);

    // Original buffer completely untouched
    expect(sha256(bytes)).toBe(originalHash);
  });

  it('handles 30-page PDF rotate, delete, undo, reorder, reverse, and rotate-all under 200ms', () => {
    const editor = createInContext(() => new PdfPageEditorComponent());
    editor.entries.set(createDefaultPagePlan(30));

    const t0 = performance.now();
    editor.rotateRight(0);
    editor.deletePage(5);
    editor.undoDelete(5);
    editor.reorderPage(0, 29);
    editor.reverseOrder();
    editor.rotateAll(90);
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(200);
    expect(editor.entries().length).toBe(30);
    expect(editor.entries().every(e => !e.deleted)).toBe(true);
    expect(editor.entries().every(e => e.rotation === 90 || e.rotation === 180)).toBe(true);
  });

  it('prevents deleting the last remaining page and shows "At least 1 page must remain."', () => {
    const editor = createInContext(() => new PdfPageEditorComponent());
    editor.entries.set(createDefaultPagePlan(2));

    editor.deletePage(0);
    expect(editor.activeCount()).toBe(1);
    expect(editor.lastPageNotice()).toBeNull();

    editor.deletePage(1);
    expect(editor.activeCount()).toBe(1);
    expect(editor.lastPageNotice()).toBe('At least 1 page must remain.');
  });

  it('sanitizes invalid filename characters and preserves .pdf suffix', () => {
    expect(sanitizeOrganizedFilename('my/bad:file*name?.pdf')).toEqual({
      filename: 'mybadfilename.pdf',
      error: null
    });
    expect(sanitizeOrganizedFilename('custom-report')).toEqual({
      filename: 'custom-report.pdf',
      error: null
    });
    expect(sanitizeOrganizedFilename('   ').error).toBe('File name cannot be empty.');
  });
});

describe('PDF Organize: Page Component Flow, Validation, Cleanup & Handoff', () => {
  it('opens workspace on file drop, keeps Organize disabled until a change is made, and computes live summary', async () => {
    const comp = createInContext(() => new PdfOrganizePageComponent());
    const { file } = await createTaggedPdfFile('deck.pdf', 4);

    await comp.onFilesSelected([file]);
    expect(comp.selectedFile()?.name).toBe('deck.pdf');
    expect(comp.hasChanges()).toBe(false);
    expect(comp.canOrganize()).toBe(false);
    expect(comp.footerSummaryText()).toBe('Output: 4 pages');

    comp.reversePageOrder();
    expect(comp.hasChanges()).toBe(true);
    expect(comp.canOrganize()).toBe(true);
    expect(comp.footerSummaryText()).toBe('Output: 4 pages · reordered');

    comp.rotateAllRight();
    expect(comp.footerSummaryText()).toBe('Output: 4 pages · 4 rotated · reordered');

    comp.resetEdits();
    expect(comp.hasChanges()).toBe(false);
    expect(comp.canOrganize()).toBe(false);
  });

  it('runs organize into separate result view, preserves edits on Back, and supports handoff', async () => {
    const transfer = new FileTransferService();
    const comp = createInContext(() => new PdfOrganizePageComponent(), [
      [FileTransferService, transfer]
    ]);
    const handoffSpy = vi.fn();
    comp.openToolWithFile.subscribe(handoffSpy);

    const { file, bytes } = await createTaggedPdfFile('report.pdf', 5);
    const originalHash = sha256(bytes);

    await comp.onFilesSelected([file]);
    comp.onPagePlanChange([
      { sourcePageIndex: 5, rotation: 90, deleted: false },
      { sourcePageIndex: 1, rotation: 0, deleted: false },
      { sourcePageIndex: 2, rotation: 0, deleted: true },
      { sourcePageIndex: 3, rotation: 180, deleted: false },
      { sourcePageIndex: 4, rotation: 0, deleted: false }
    ]);

    await comp.runOrganize();
    const res = comp.result();
    expect(res).not.toBeNull();
    expect(res!.outputFileName).toBe('organized.pdf');
    expect(res!.pageCount).toBe(4);
    expect(res!.rotatedCount).toBe(2);
    expect(res!.deletedCount).toBe(1);
    expect(res!.reordered).toBe(true);

    // Back preserves edits
    comp.backToWorkspace();
    expect(comp.result()).toBeNull();
    expect(comp.hasChanges()).toBe(true);
    expect(comp.pagePlan()[0].sourcePageIndex).toBe(5);

    // Re-run and verify handoff
    await comp.runOrganize();
    comp.handoffToTool('pdf-split');
    expect(handoffSpy).toHaveBeenCalledTimes(1);
    expect(handoffSpy.mock.calls[0][0].toolId).toBe('pdf-split');
    expect(handoffSpy.mock.calls[0][0].file.name).toBe('organized.pdf');

    // Original file untouched
    expect(sha256(bytes)).toBe(originalHash);
  });

  it('rejects encrypted PDF with exact message "This PDF is password protected. Unlock it first."', async () => {
    const comp = createInContext(() => new PdfOrganizePageComponent());
    const locked = makeMinimalEncryptedPdfFile();

    await comp.onFilesSelected([locked]);
    expect(comp.selectedFile()).toBeNull();
    expect(comp.fileValidationError()).toBe('This PDF is password protected. Unlock it first.');
  });

  it('revokes object URLs and clears page plan & caches on Start over', async () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-organize-preview');

    const comp = createInContext(() => new PdfOrganizePageComponent());
    const { file } = await createTaggedPdfFile('cleanup.pdf', 3);

    await comp.onFilesSelected([file]);
    comp.pageThumbCache.set(1, 'data:image/jpeg;base64,abc');
    comp.openInputPreview();
    expect(comp.previewController.activePreview()?.url).toBe('blob:mock-organize-preview');

    comp.startOver();
    expect(comp.selectedFile()).toBeNull();
    expect(comp.pagePlan()).toEqual([]);
    expect(comp.pageThumbCache.size).toBe(0);
    expect(comp.previewController.activePreview()).toBeNull();
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-organize-preview');

    createSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});
