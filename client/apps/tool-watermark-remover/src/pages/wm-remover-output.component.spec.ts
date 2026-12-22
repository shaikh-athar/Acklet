// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { Router } from '@angular/router';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { WmRemoverOutputComponent } from './wm-remover-output.component';
import { WmRemoverStateService, WmLocalSession } from '../services/wm-remover-state.service';
import { WmRemoverApiService } from '../services/wm-remover-api.service';

describe('WmRemoverOutputComponent', () => {
  let stateMock: {
    localSession: ReturnType<typeof signal<WmLocalSession | null>>;
    selectedResultItem: ReturnType<typeof signal<any>>;
    selectedResultIndex: ReturnType<typeof signal<number>>;
    noticeMessage: ReturnType<typeof signal<string | null>>;
    errorMessage: ReturnType<typeof signal<string | null>>;
    restoreFromIndexedDbIfEmpty: ReturnType<typeof vi.fn>;
    continueCleaningFromResult: ReturnType<typeof vi.fn>;
    resetAll: ReturnType<typeof vi.fn>;
    navigate: ReturnType<typeof vi.fn>;
  };

  let routerMock: { url: string; navigateByUrl: ReturnType<typeof vi.fn> };
  let comp: WmRemoverOutputComponent;

  beforeEach(() => {
    stateMock = {
      localSession: signal<WmLocalSession | null>(null),
      selectedResultItem: signal<any>(null),
      selectedResultIndex: signal(0),
      noticeMessage: signal<string | null>(null),
      errorMessage: signal<string | null>(null),
      restoreFromIndexedDbIfEmpty: vi.fn(async () => false),
      continueCleaningFromResult: vi.fn(async () => {}),
      resetAll: vi.fn(),
      navigate: vi.fn(async () => true),
    };
    routerMock = { url: '/watermark-remover/result', navigateByUrl: vi.fn(async () => true) };

    const injector = createEnvironmentInjector([
      { provide: WmRemoverStateService, useValue: stateMock },
      { provide: Router, useValue: routerMock },
    ]);
    comp = runInInjectionContext(injector, () => new WmRemoverOutputComponent());
  });

  it('removes Cleaning Summary, Inspect Detail, metadata list, Need another pass, and repeated Download/Adjust buttons', () => {
    const outputSrc = fs.readFileSync(path.resolve(__dirname, 'wm-remover-output.component.ts'), 'utf8');

    expect(outputSrc).not.toContain('cleaningSummary');
    expect(outputSrc).not.toContain('processedCleanlyAndSavedInYour');
    expect(outputSrc).not.toContain('inspectDetailTitle');
    expect(outputSrc).not.toContain('wmRemoverOutput.file');
    expect(outputSrc).not.toContain('wmRemoverOutput.pipeline');
    expect(outputSrc).not.toContain('wmRemoverOutput.batchCount');
    expect(outputSrc).not.toContain('needAnotherPass');
    expect(outputSrc).not.toContain('adjustMaskAmpReRun');
    expect(outputSrc).not.toContain('wmRemoverOutput.adjust');

    const downloadOccurrences = outputSrc.match(/watermark-remover\.output\.downloadCount/g) ?? [];
    expect(downloadOccurrences.length).toBe(1);
    expect(outputSrc).toContain('watermark-remover.wmRemoverOutput.cleanAgain');
    expect(outputSrc).toContain('watermark-remover.wmRemoverOutput.cleanAgainTooltip');
    expect(outputSrc).toContain('name="broom-sparkles"');
  });

  it('cleanAgain invokes continueCleaningFromResult on WmRemoverStateService', async () => {
    await comp.cleanAgain();
    expect(stateMock.continueCleaningFromResult).toHaveBeenCalledWith(routerMock);
  });

  it('WmRemoverStateService.continueCleaningFromResult loads the cleaned resultBlob (not original) for iterative cleaning', async () => {
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    let urlSeq = 0;
    URL.createObjectURL = vi.fn(() => `blob:test-${++urlSeq}`);
    URL.revokeObjectURL = vi.fn();

    const injector = createEnvironmentInjector([
      { provide: WmRemoverApiService, useValue: {} },
    ]);
    const realState = runInInjectionContext(injector, () => new WmRemoverStateService());
    vi.spyOn(realState as any, 'probeDimensions').mockResolvedValue({ width: 320, height: 240 });

    const originalFile = new File(['orig-watermarked'], 'images__3_.jpeg', { type: 'image/jpeg' });
    const cleanedBlob = new Blob(['cleaned-once-bytes'], { type: 'image/jpeg' });

    realState.files.set([
      {
        id: 'orig-id-1',
        file: originalFile,
        previewUrl: 'blob:orig-1',
        width: 320,
        height: 240,
        sizeBytes: originalFile.size,
        extension: 'jpeg',
      },
    ]);
    realState.localSession.set({
      jobId: 'job-1',
      mode: 'inpaint',
      useOcr: true,
      outputFormat: 'jpg',
      totalFiles: 1,
      completedFiles: 1,
      failedFiles: 0,
      zipBlob: null,
      zipUrl: null,
      items: [
        {
          fileId: 'f-1',
          originalFilename: 'images__3_.jpeg',
          width: 320,
          height: 240,
          outputFormat: 'jpg',
          status: 'COMPLETED',
          detectedRegions: [],
          processingMs: 500,
          methodUsed: 'lama-crop-onnx',
          warning: 'Watermark covers complex texture',
          error: null,
          originalBlob: new Blob(['orig-bytes'], { type: 'image/jpeg' }),
          maskBlob: new Blob(['mask-bytes'], { type: 'image/png' }),
          resultBlob: cleanedBlob,
          originalUrl: 'blob:orig',
          maskUrl: 'blob:mask',
          resultUrl: 'blob:cleaned',
        },
      ],
    });

    await realState.continueCleaningFromResult(routerMock as unknown as Router);

    const activeFiles = realState.files();
    expect(activeFiles.length).toBe(1);
    expect(activeFiles[0].id).not.toBe('orig-id-1');
    expect(activeFiles[0].file.size).toBe(cleanedBlob.size);
    expect(activeFiles[0].file.type).toBe('image/jpeg');
    expect(activeFiles[0].file.name).toBe('images__3_.jpg');
    expect(realState.detectedRegions()).toEqual([]);
    expect(routerMock.navigateByUrl).toHaveBeenCalledWith('/watermark-remover/upload');

    URL.createObjectURL = origCreateObjectUrl;
    URL.revokeObjectURL = origRevokeObjectUrl;
  });

  it('renders inline non-blocking single & batch quality notices and per-image progress bar without scores', () => {
    const outputSrc = fs.readFileSync(path.resolve(__dirname, 'wm-remover-output.component.ts'), 'utf8');

    expect(outputSrc).toContain('watermark-remover.wmRemoverOutput.singleQualityNotice');
    expect(outputSrc).toContain('watermark-remover.wmRemoverOutput.batchQualityNotice');
    expect(outputSrc).toContain('wm-quality-notice');
    expect(outputSrc).toContain('ts-progress-bar');
    expect(outputSrc).toContain("item.status === 'PROCESSING'");
    expect(outputSrc).toContain("item.status === 'COMPLETED' && (!item.resultUrl || !item.originalUrl)");
    expect(outputSrc).toContain("item.status === 'FAILED'");
    expect(outputSrc).toContain('wm-chip-thumb');
    expect(outputSrc).toContain('it.resultUrl || it.originalUrl');
    expect(outputSrc).not.toContain('QUEUED');
    // Download link must NOT be disabled by needsReview
    expect(outputSrc).not.toContain('[class.disabled]="item.needsReview"');
    expect(outputSrc).not.toContain('psnr');
    expect(outputSrc).not.toContain('ssim');
  });

  it('shows Remove Another tooltip by default for 10 seconds, hides it, and supports hover/zoom controls', async () => {
    vi.useFakeTimers();
    stateMock.localSession.set({
      jobId: 'job-1', mode: 'inpaint', useOcr: true, outputFormat: 'png',
      totalFiles: 1, completedFiles: 1, failedFiles: 0, qualityReviewCount: 0,
      zipBlob: null, zipUrl: null, items: [],
    });

    await comp.ngOnInit();
    expect(comp.showCleanAgainHint()).toBe(true);

    vi.advanceTimersByTime(9999);
    expect(comp.showCleanAgainHint()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(comp.showCleanAgainHint()).toBe(false);

    comp.isCleanAgainHovered.set(true);
    expect(comp.isCleanAgainHovered()).toBe(true);

    comp.ngOnDestroy();
    vi.useRealTimers();

    // Slider zoom controls
    expect(comp.sliderZoom()).toBeNull();
    comp.sliderZoomIn();
    expect(comp.sliderZoom()).toBe(1.5);
    comp.sliderZoomIn();
    expect(comp.sliderZoom()).toBe(2);
    comp.sliderZoomOut();
    expect(comp.sliderZoom()).toBe(1.5);
    comp.resetSliderZoom();
    expect(comp.sliderZoom()).toBeNull();
  });
});
