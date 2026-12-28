// @vitest-environment jsdom
// apps/tool-pdf/src/pdf-crop.spec.ts
import '@angular/compiler';
import { describe, expect, it, vi } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { createHash } from 'node:crypto';
import { PDFDocument, PDFName, rgb } from 'pdf-lib';
import { TOOL_REGISTRY } from '@acklet/tool-registry';
import {
  OPERATIONS_CONFIG,
  getToolUrl,
  resolveToolSlugFromPath
} from '@acklet/shared';
import { FileTransferService } from '@acklet/tool-shell';
import { resolveActivePdfToolId } from './app/app.component';
import { PDF_CROP_LANDING_CONFIG } from './config/pdf-tools.config';
import { PdfCropPageComponent } from './pages/pdf-crop-page.component';
import { MISSING_MEDIABOX_ERROR, cropPdf } from './core/crop';
import { CROP_TOO_LARGE_ERROR, PT_PER_MM } from './core/crop-geometry';
import { getPdfJs } from './core/pdfjs-loader';
import { sanitizeCroppedFilename } from './services/crop.service';

async function createSamplePdfBytes(
  sizes: Array<[number, number]> = [
    [600, 800],
    [600, 800],
    [600, 800],
    [600, 800]
  ]
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  sizes.forEach(([w, h], idx) => {
    const page = doc.addPage([w, h]);
    page.drawText(`CROP-PAGE-${idx + 1}`, { x: 40, y: h - 60, size: 16, color: rgb(0, 0, 0) });
  });
  return new Uint8Array(await doc.save());
}

async function createSamplePdfFile(
  fileName: string,
  sizes?: Array<[number, number]>
): Promise<{ file: File; bytes: Uint8Array }> {
  const bytes = await createSamplePdfBytes(sizes);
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

async function createPdfWithoutMediaBoxFile(): Promise<File> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([500, 700]);
  page.drawText('No MediaBox', { x: 20, y: 200, size: 12 });
  page.node.delete(PDFName.of('MediaBox'));
  const bytes = await doc.save({ useObjectStreams: false });
  return new File([new Uint8Array(bytes)], 'no-mediabox.pdf', { type: 'application/pdf' });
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

describe('PDF Crop: Manifest, Routing & SEO Operations', () => {
  it('registers pdf-crop manifest, routes, and tools.config URLs', () => {
    const m = TOOL_REGISTRY['pdf-crop'];
    expect(m).toBeDefined();
    expect(m.name).toBe('PDF Crop');
    expect(m.slug).toBe('pdf-crop');
    expect(m.executionMode).toBe('browser');
    expect(m.requiresBackend).toBe(false);
    expect(m.layout).toBe('fullBleed');
    expect(m.related).toEqual(['pdf-organize', 'pdf-compress', 'pdf-split']);
    expect(m.faqs?.length).toBe(4);

    expect(resolveToolSlugFromPath('/pdf-crop')).toBe('pdf-crop');
    expect(resolveToolSlugFromPath('/tools/pdf-crop')).toBe('pdf-crop');
    expect(resolveActivePdfToolId('tools.localhost', '/pdf-crop', '')).toBe('pdf-crop');
    expect(resolveActivePdfToolId('pdf-crop.localhost', '/', '')).toBe('pdf-crop');
    expect(getToolUrl('pdf-crop', { baseDomain: 'localhost', isProduction: false, portMap: { portal: 4200 } })).toBe(
      'http://tools.localhost:4200/pdf-crop'
    );
  });

  it('registers crop-pdf, crop-pdf-margins, rotate-pdf-pages, rotate-pdf-90-degrees in OPERATIONS_CONFIG', () => {
    const slugs = OPERATIONS_CONFIG.filter(o => o.toolSlug === 'pdf-crop').map(o => o.operationSlug);
    expect(slugs).toEqual([
      'crop-pdf',
      'crop-pdf-margins',
      'rotate-pdf-pages',
      'rotate-pdf-90-degrees'
    ]);
  });

  it('configures rotating headlines, subtext, and 3x6 popular chips', () => {
    expect(PDF_CROP_LANDING_CONFIG.headlines[0]).toEqual({
      text: 'Trim and turn your PDF pages.',
      highlight: 'turn your PDF pages.'
    });
    expect(PDF_CROP_LANDING_CONFIG.subtext).toBe('Crop margins or rotate pages. One file, up to 500 pages.');
    expect(PDF_CROP_LANDING_CONFIG.chipGroups.length).toBe(3);
    for (const grp of PDF_CROP_LANDING_CONFIG.chipGroups) {
      expect(grp.length).toBe(6);
    }
  });
});

describe('PDF Crop: Core Processing, CropBox + MediaBox, Rotation & Scopes', () => {
  it('sets both CropBox and MediaBox, converts rotated crop coordinates, and keeps original hash identical', async () => {
    const bytes = await createSamplePdfBytes([[600, 800]]);
    const originalHash = sha256(bytes);

    // Rotate 90° right (portrait 600x800 -> landscape 800x600) and crop 10% left, 20% top visually
    const res = await cropPdf(
      { name: 'portrait.pdf', bytes },
      {
        margins: { top: 20, right: 0, bottom: 0, left: 10 },
        unit: '%',
        cropScope: 'all',
        rotationDelta: 90,
        rotateScope: 'all'
      }
    );

    expect(res.filename).toBe('cropped.pdf');
    expect(res.croppedPageCount).toBe(1);
    expect(res.rotatedPageCount).toBe(1);

    const outDoc = await PDFDocument.load(res.bytes);
    const outPage = outDoc.getPage(0);
    expect(outPage.getRotation().angle).toBe(90);

    const cropBox = outPage.getCropBox();
    const mediaBox = outPage.getMediaBox();
    expect(cropBox).toEqual(mediaBox);
    // At 90° CW: visual width=800, height=600 -> top=20% of 600 = 120pt -> x += 120, w -= 120; left=10% of 800 = 80pt -> y += 80, h -= 80
    expect(cropBox.x).toBeCloseTo(120, 2);
    expect(cropBox.y).toBeCloseTo(80, 2);
    expect(cropBox.width).toBeCloseTo(480, 2);
    expect(cropBox.height).toBeCloseTo(720, 2);

    // Verify rendered visual viewport in pdfjs-dist is landscape (width 720 > height 480)
    const pdfjs = await getPdfJs();
    const task = pdfjs.getDocument({ data: new Uint8Array(res.bytes), useWorkerFetch: false });
    const pdfJsDoc = await task.promise;
    try {
      const jsPage = await pdfJsDoc.getPage(1);
      const vp = jsPage.getViewport({ scale: 1 });
      expect(vp.width).toBeCloseTo(720, 1);
      expect(vp.height).toBeCloseTo(480, 1);
      jsPage.cleanup();
    } finally {
      await task.destroy();
    }

    expect(sha256(bytes)).toBe(originalHash);
  });

  it('crops only Selected pages and leaves unselected pages at original dimensions', async () => {
    const bytes = await createSamplePdfBytes([
      [600, 800],
      [600, 800],
      [600, 800],
      [600, 800]
    ]);

    const res = await cropPdf(
      { name: 'four.pdf', bytes },
      {
        margins: { top: 10, right: 10, bottom: 10, left: 10 },
        unit: 'mm',
        cropScope: 'selected',
        cropSelectedPages: [1, 3]
      }
    );

    expect(res.croppedPageCount).toBe(2);
    expect(res.rotatedPageCount).toBe(0);

    const outDoc = await PDFDocument.load(res.bytes);
    const expectedDelta = 20 * PT_PER_MM;

    expect(outDoc.getPage(0).getWidth()).toBeCloseTo(600 - expectedDelta, 2);
    expect(outDoc.getPage(1).getWidth()).toBe(600);
    expect(outDoc.getPage(2).getWidth()).toBeCloseTo(600 - expectedDelta, 2);
    expect(outDoc.getPage(3).getWidth()).toBe(600);
  });

  it('applies rotate scopes (landscape only) and per-page rotate overrides only to targeted pages', async () => {
    // Page 1: portrait, Page 2: landscape, Page 3: portrait
    const bytes = await createSamplePdfBytes([
      [600, 800],
      [800, 600],
      [600, 800]
    ]);

    const res = await cropPdf(
      { name: 'mixed.pdf', bytes },
      {
        margins: { top: 0, right: 0, bottom: 0, left: 0 },
        unit: 'mm',
        rotationDelta: 90,
        rotateScope: 'landscape',
        perPageRotationOverrides: { 3: 180 }
      }
    );

    const outDoc = await PDFDocument.load(res.bytes);
    expect(outDoc.getPage(0).getRotation().angle).toBe(0);
    expect(outDoc.getPage(1).getRotation().angle).toBe(90);
    expect(outDoc.getPage(2).getRotation().angle).toBe(180);
  });

  it('rejects a PDF without a MediaBox with the exact required error message', async () => {
    const comp = createInContext(() => new PdfCropPageComponent());
    const badFile = await createPdfWithoutMediaBoxFile();

    await comp.onFilesSelected([badFile]);
    expect(comp.selectedFile()).toBeNull();
    expect(comp.fileValidationError()).toBe(MISSING_MEDIABOX_ERROR);
  });
});

describe('PDF Crop: Page Component Two-Way Sync, Validation, Result & Cleanup', () => {
  it('syncs numeric inputs, unit toggle, equal margins, keyboard box moves, and validates >49% / <10% error', async () => {
    const comp = createInContext(() => new PdfCropPageComponent());
    const { file } = await createSamplePdfFile('sync.pdf', [[600, 800], [800, 600]]);

    await comp.onFilesSelected([file]);
    expect(comp.selectedFile()?.name).toBe('sync.pdf');
    expect(comp.landscapePageNumbers()).toEqual([2]);
    expect(comp.canSubmit()).toBe(false);

    // Numeric input -> updates visual cropBoxPercents
    comp.setUnit('%');
    comp.onMarginInput('left', '10');
    comp.onMarginInput('top', '20');
    expect(comp.cropBoxPercents()).toEqual({
      left: 10,
      top: 20,
      width: 90,
      height: 80
    });
    expect(comp.canSubmit()).toBe(true);

    // Keyboard arrow (1 unit) and Shift+arrow (10 units) on handle 'w'
    comp.onCropKeydown(
      { key: 'ArrowRight', shiftKey: false, preventDefault() {} } as unknown as KeyboardEvent,
      'w'
    );
    expect(comp.margins().left).toBe(11);

    comp.onCropKeydown(
      { key: 'ArrowRight', shiftKey: true, preventDefault() {} } as unknown as KeyboardEvent,
      'w'
    );
    expect(comp.margins().left).toBe(21);

    // > 49% triggers exact error and disables primary button
    comp.onMarginInput('left', '50');
    expect(comp.cropValidationError()).toBe(CROP_TOO_LARGE_ERROR);
    expect(comp.canSubmit()).toBe(false);

    // Equal margins & Reset
    comp.equalMarginMm.set(10);
    comp.setUnit('mm');
    comp.applyEqualMargins();
    expect(comp.margins()).toEqual({ top: 10, right: 10, bottom: 10, left: 10 });
    expect(comp.cropValidationError()).toBeNull();
    expect(comp.canSubmit()).toBe(true);

    comp.resetCropMargins();
    expect(comp.margins()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(comp.canSubmit()).toBe(false);
  });

  it('produces Result view, preserves state on Back, supports handoffs, rejects encrypted PDF, and cleans up on Start over', async () => {
    const transfer = new FileTransferService();
    const comp = createInContext(() => new PdfCropPageComponent(), [
      [FileTransferService, transfer]
    ]);
    const handoffSpy = vi.fn();
    comp.openToolWithFile.subscribe(handoffSpy);

    // Encrypted rejection
    await comp.onFilesSelected([makeMinimalEncryptedPdfFile()]);
    expect(comp.fileValidationError()).toBe('This PDF is password protected. Unlock it first.');

    // Valid file flow
    const { file, bytes } = await createSamplePdfFile('doc.pdf', [[600, 800], [600, 800]]);
    const origHash = sha256(bytes);
    await comp.onFilesSelected([file]);

    comp.setUnit('%');
    comp.onMarginInput('top', '10');
    comp.toggleGlobalRotation(90);
    comp.activeSection.set('fine-tune');
    comp.onFineTunePlanChange(
      comp.fineTunePlan().map((p, idx) => (idx === 1 ? { ...p, rotation: 270 } : p))
    );
    expect(comp.perPageOverrideCount()).toBe(1);
    comp.resetPerPageOverrides();
    expect(comp.perPageOverrideCount()).toBe(0);

    await comp.runCrop();

    const res = comp.result();
    expect(res).not.toBeNull();
    expect(res!.outputFileName).toBe('cropped.pdf');
    expect(res!.summaryLine).toBe('Cropped 2 pages · Rotated 2 pages');
    expect(sanitizeCroppedFilename('bad/name*.pdf').filename).toBe('badname.pdf');

    // Back preserves crop & rotate state
    comp.backToWorkspace();
    expect(comp.result()).toBeNull();
    expect(comp.margins().top).toBe(10);
    expect(comp.rotationDelta()).toBe(90);

    await comp.runCrop();
    comp.handoffToTool('pdf-organize');
    expect(handoffSpy).toHaveBeenCalledTimes(1);
    expect(handoffSpy.mock.calls[0][0].toolId).toBe('pdf-organize');
    expect(sha256(bytes)).toBe(origHash);

    // Start over revokes preview URLs and clears state
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-crop-preview');
    comp.openOutputPreview();
    comp.startOver();

    expect(comp.selectedFile()).toBeNull();
    expect(comp.result()).toBeNull();
    expect(comp.margins()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    expect(comp.rotationDelta()).toBe(0);
    expect(revokeSpy).toHaveBeenCalledWith('blob:mock-crop-preview');

    createSpy.mockRestore();
    revokeSpy.mockRestore();
  });
});
