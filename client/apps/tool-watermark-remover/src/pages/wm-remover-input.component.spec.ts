// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { Router } from '@angular/router';
import { WmRemoverInputComponent } from './wm-remover-input.component';
import { WmRemoverStateService } from '../services/wm-remover-state.service';
import { WmRemoverLibraryService } from '../services/wm-remover-library.service';
import { WmDetectedRegion, WmSavedMark, WmSavedMarkMatch } from '../models/wm-remover.models';
import * as fs from 'node:fs';
import * as path from 'node:path';

describe('WmRemoverInputComponent', () => {
  let stateMock: {
    files: ReturnType<typeof signal<any[]>>;
    primaryFile: ReturnType<typeof signal<any>>;
    hasFiles: ReturnType<typeof signal<boolean>>;
    isBatch: ReturnType<typeof signal<boolean>>;
    canUseBatchClean: ReturnType<typeof signal<boolean>>;
    useOcr: ReturnType<typeof signal<boolean>>;
    mode: ReturnType<typeof signal<'inpaint' | 'semi-transparent'>>;
    sensitivity: ReturnType<typeof signal<'high'>>;
    outputFormat: ReturnType<typeof signal<'original' | 'png' | 'jpg' | 'webp'>>;
    detectedRegions: ReturnType<typeof signal<WmDetectedRegion[]>>;
    isDetecting: ReturnType<typeof signal<boolean>>;
    isProcessing: ReturnType<typeof signal<boolean>>;
    progress: ReturnType<typeof signal<number>>;
    errorMessage: ReturnType<typeof signal<string | null>>;
    noticeMessage: ReturnType<typeof signal<string | null>>;
    setActiveFile?: ReturnType<typeof vi.fn>;
    runAutoDetect: ReturnType<typeof vi.fn>;
    submitAndWait: ReturnType<typeof vi.fn>;
    navigate: ReturnType<typeof vi.fn>;
    resetAll: ReturnType<typeof vi.fn>;
  };

  let libraryMock: {
    marks: ReturnType<typeof signal<WmSavedMark[]>>;
    loadMarks: ReturnType<typeof vi.fn>;
    matchUpload: ReturnType<typeof vi.fn>;
    saveConfirmedMark: ReturnType<typeof vi.fn>;
    renameMark: ReturnType<typeof vi.fn>;
    deleteMark: ReturnType<typeof vi.fn>;
  };

  let comp: WmRemoverInputComponent;

  beforeEach(() => {
    const primary = {
      id: 'file-1',
      file: new File(['img'], 'profile.png', { type: 'image/png' }),
      previewUrl: 'blob:profile',
      width: 64,
      height: 64,
      sizeBytes: 1234,
      extension: 'png',
    };

    stateMock = {
      files: signal([primary]),
      primaryFile: signal(primary),
      hasFiles: signal(true),
      isBatch: signal(false),
      canUseBatchClean: signal(false),
      useOcr: signal(true),
      mode: signal('inpaint'),
      sensitivity: signal('high'),
      outputFormat: signal('original'),
      detectedRegions: signal<WmDetectedRegion[]>([]),
      isDetecting: signal(false),
      isProcessing: signal(false),
      progress: signal(0),
      errorMessage: signal<string | null>(null),
      noticeMessage: signal<string | null>(null),
      runAutoDetect: vi.fn(async () => []),
      submitAndWait: vi.fn(async () => {}),
      navigate: vi.fn(async () => true),
      resetAll: vi.fn(),
    };

    libraryMock = {
      marks: signal<WmSavedMark[]>([]),
      loadMarks: vi.fn(async () => []),
      matchUpload: vi.fn(async (): Promise<WmSavedMarkMatch | null> => null),
      saveConfirmedMark: vi.fn(async () => null),
      renameMark: vi.fn(async () => {}),
      deleteMark: vi.fn(async () => {}),
    };

    const injector = createEnvironmentInjector([
      { provide: WmRemoverStateService, useValue: stateMock },
      { provide: WmRemoverLibraryService, useValue: libraryMock },
      { provide: Router, useValue: { url: '/watermark-remover/upload', navigateByUrl: vi.fn() } },
    ]);

    comp = runInInjectionContext(injector, () => new WmRemoverInputComponent());
  });

  it('does NOT auto-detect when onImageReady runs on upload even with useOcr enabled', () => {
    const fakeCtx = {
      clearRect: vi.fn(),
      save: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      restore: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(64 * 64 * 4), width: 64, height: 64 })),
    };
    const fakeCanvas = { width: 0, height: 0, getContext: () => fakeCtx } as unknown as HTMLCanvasElement;
    vi.spyOn(comp, 'maskCanvas').mockReturnValue({ nativeElement: fakeCanvas } as any);

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return { width: 0, height: 0, getContext: () => fakeCtx } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tag);
    });

    comp.onImageReady();

    expect(stateMock.runAutoDetect).not.toHaveBeenCalled();
    expect(comp.noWatermarkFound()).toBe(false);
    expect(comp.undoStack().length).toBe(0);
    vi.restoreAllMocks();
  });

  it('sets noWatermarkFound notice without painting when explicit detectAndPaint finds 0 regions', async () => {
    stateMock.runAutoDetect.mockResolvedValueOnce([]);
    await comp.detectAndPaint();

    expect(stateMock.runAutoDetect).toHaveBeenCalledTimes(1);
    expect(comp.noWatermarkFound()).toBe(true);
    expect(comp.undoStack().length).toBe(0);
  });

  it('keeps detected regions as clickable outlines (not solid canvas fillRect) and allows 1-click removal', async () => {
    const fakeCtx = {
      clearRect: vi.fn(),
      save: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      restore: vi.fn(),
      fillStyle: '#FFFFFF',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(64 * 64 * 4), width: 64, height: 64 })),
    };
    const fakeCanvas = { width: 0, height: 0, getContext: () => fakeCtx } as unknown as HTMLCanvasElement;
    vi.spyOn(comp, 'maskCanvas').mockReturnValue({ nativeElement: fakeCanvas } as any);

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return { width: 0, height: 0, getContext: () => fakeCtx } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tag);
    });

    comp.onImageReady();
    fakeCtx.fillRect.mockClear();
    const detected = [
      { x: 10, y: 12, width: 30, height: 14, confidence: 0.92, source: 'ocr' as const },
      { x: 5, y: 40, width: 20, height: 10, confidence: 0.88, source: 'ocr' as const },
    ];
    stateMock.runAutoDetect.mockImplementationOnce(async () => {
      stateMock.detectedRegions.set(detected);
      return detected;
    });

    await comp.detectAndPaint();

    expect(stateMock.runAutoDetect).toHaveBeenCalledTimes(1);
    expect(comp.noWatermarkFound()).toBe(false);
    expect(fakeCtx.fillRect).not.toHaveBeenCalled();
    expect(stateMock.detectedRegions().length).toBe(2);

    comp.removeDetectedRegion(0);
    expect(stateMock.detectedRegions()).toEqual([detected[1]]);

    await comp.submit();
    expect(stateMock.submitAndWait).toHaveBeenCalledWith(expect.anything(), null, [detected[1]]);
    vi.restoreAllMocks();
  });

  it('removes sensitivity selector, gates Batch Clean on >= 3 images, and uses updated labels', () => {
    const inputSrc = fs.readFileSync(path.resolve(__dirname, 'wm-remover-input.component.ts'), 'utf8');
    const outputSrc = fs.readFileSync(path.resolve(__dirname, 'wm-remover-output.component.ts'), 'utf8');

    expect(inputSrc).not.toContain('wm-regions-strip');
    expect(inputSrc).not.toContain('autoDetectSensitivity');
    expect(inputSrc).not.toContain('setSensitivity');
    expect(inputSrc).toContain('state.canUseBatchClean()');
    expect(inputSrc).toContain('watermark-remover.wmRemoverInput.smartFill');
    expect(inputSrc).toContain('watermark-remover.wmRemoverInput.batchClean');
    expect(inputSrc).toContain('watermark-remover.wmRemoverInput.findTextWatermarks');
    expect(inputSrc).toContain('wm-region-outline');

    expect(outputSrc).not.toContain('maskedRegions');
    expect(outputSrc).not.toContain('r.source | uppercase');
  });

  it('uses a circular SVG brush cursor instead of crosshair for Brush and Eraser tools', () => {
    expect(comp.activeTool()).toBe('brush');
    const brushCursor = comp.canvasCursor();
    expect(brushCursor).toContain('url("data:image/svg+xml,');
    expect(brushCursor).not.toContain('crosshair');

    comp.activeTool.set('eraser');
    const eraserCursor = comp.canvasCursor();
    expect(eraserCursor).toContain('url("data:image/svg+xml,');
    expect(eraserCursor).not.toContain('crosshair');

    comp.brushSize.set(60);
    const largerCursor = comp.canvasCursor();
    expect(largerCursor).not.toBe(eraserCursor);

    comp.activeTool.set('rect');
    expect(comp.canvasCursor()).toBe('crosshair');
  });

  it('removes queue UI, omits metadata toggle, and wires Saved Marks library', async () => {
    const inputSrc = fs.readFileSync(path.resolve(__dirname, 'wm-remover-input.component.ts'), 'utf8');
    expect(inputSrc).not.toContain('stageTab');
    expect(inputSrc).not.toContain('wm-queue-gallery');
    expect(inputSrc).not.toContain('batchDashboard.queue');
    expect(inputSrc).not.toContain('preserveMetadata');
    expect(inputSrc).toContain('watermark-remover.library.savedMarkFound');
    expect(inputSrc).toContain('watermark-remover.library.savedMarksBtn');
    expect(inputSrc).toContain('wm-batch-filmstrip');

    comp.openLibrary();
    expect(comp.libraryOpen()).toBe(true);
    expect(libraryMock.loadMarks).toHaveBeenCalled();

    const match: WmSavedMarkMatch = {
      markId: 'm-1',
      name: 'Brand Logo',
      x: 10,
      y: 12,
      width: 24,
      height: 16,
      maskDataUrl: null,
    };
    comp.matchedMark.set(match);
    await comp.applySavedMatch(match);
    expect(comp.matchedMark()).toBeNull();
    expect(stateMock.detectedRegions()).toEqual([
      { x: 10, y: 12, width: 24, height: 16, confidence: 1, source: 'template' },
    ]);

    comp.renameSavedMark('m-1', 'Updated Logo');
    expect(libraryMock.renameMark).toHaveBeenCalledWith('m-1', 'Updated Logo');

    comp.deleteSavedMark('m-1');
    expect(libraryMock.deleteMark).toHaveBeenCalledWith('m-1');

    await comp.submit();
    expect(libraryMock.saveConfirmedMark).toHaveBeenCalledTimes(1);
    expect(stateMock.submitAndWait).toHaveBeenCalledTimes(1);
  });

  it('keeps separate per-image regions/masks when switching thumbnails and submits them per image in Smart Fill mode', async () => {
    const file1 = {
      id: 'file-1',
      file: new File(['img1'], 'one.png', { type: 'image/png' }),
      previewUrl: 'blob:one',
      width: 64,
      height: 64,
      sizeBytes: 100,
      extension: 'png',
    };
    const file2 = {
      id: 'file-2',
      file: new File(['img2'], 'two.png', { type: 'image/png' }),
      previewUrl: 'blob:two',
      width: 64,
      height: 64,
      sizeBytes: 120,
      extension: 'png',
    };

    const fakeCtx = {
      clearRect: vi.fn(),
      save: vi.fn(),
      drawImage: vi.fn(),
      fillRect: vi.fn(),
      restore: vi.fn(),
      getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(64 * 64 * 4), width: 64, height: 64 })),
    };
    const fakeCanvas = { width: 0, height: 0, getContext: () => fakeCtx, toBlob: (cb: any) => cb(null) } as unknown as HTMLCanvasElement;
    vi.spyOn(comp, 'maskCanvas').mockReturnValue({ nativeElement: fakeCanvas } as any);
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return { width: 0, height: 0, getContext: () => fakeCtx, toBlob: (cb: any) => cb(null) } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tag);
    });

    stateMock.files.set([file1, file2]);
    stateMock.isBatch.set(true);
    stateMock.primaryFile.set(file1);
    stateMock.setActiveFile = vi.fn((id: string) => {
      stateMock.primaryFile.set(id === 'file-2' ? file2 : file1);
    });

    comp.onImageReady();
    const r1: WmDetectedRegion = { x: 4, y: 6, width: 20, height: 10, confidence: 0.95, source: 'ocr' };
    stateMock.detectedRegions.set([r1]);

    // Switch to image 2
    comp.selectFile('file-2');
    expect(stateMock.setActiveFile).toHaveBeenCalledWith('file-2');
    comp.onImageReady();
    expect(stateMock.detectedRegions()).toEqual([]);

    const r2: WmDetectedRegion = { x: 30, y: 40, width: 18, height: 12, confidence: 0.92, source: 'ocr' };
    stateMock.detectedRegions.set([r2]);

    // Switch back to image 1 -> restores r1 intact
    comp.selectFile('file-1');
    comp.onImageReady();
    expect(stateMock.detectedRegions()).toEqual([r1]);
    expect(comp.hasEditsFor('file-1')).toBe(true);
    expect(comp.hasEditsFor('file-2')).toBe(true);

    // Submit sends separate per-image regions array in file order
    await comp.submit();
    expect(stateMock.submitAndWait).toHaveBeenCalledWith(
      expect.anything(),
      null,
      [r1],
      { masks: [null, null], regions: [[r1], [r2]] }
    );
    vi.restoreAllMocks();
  });

  it('supports zoom in/out/fit controls keeping frame dimensions scaled for pixel-accurate brushing', () => {
    expect(comp.zoomLevel()).toBeNull();
    expect(comp.zoomLabel()).toBe('Fit');
    expect(comp.isZoomed()).toBe(false);

    comp.zoomIn();
    expect(comp.zoomLevel()).toBe(1.5);
    expect(comp.zoomLabel()).toBe('150%');
    expect(comp.zoomedWidth()).toBe(96);
    expect(comp.zoomedHeight()).toBe(96);

    comp.zoomIn();
    comp.zoomIn();
    expect(comp.zoomLevel()).toBe(3);

    comp.zoomOut();
    expect(comp.zoomLevel()).toBe(2);

    comp.resetZoom();
    expect(comp.zoomLevel()).toBeNull();
    expect(comp.zoomedWidth()).toBeNull();
  });
});
