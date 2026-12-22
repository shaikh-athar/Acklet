// apps/tool-watermark-remover/src/watermark-remover.component.spec.ts
import '@angular/compiler';
import { describe, it, expect, beforeEach } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { WatermarkRemoverComponent } from './watermark-remover.component';
import { ImageValidationService } from './services/image-validation.service';
import { WatermarkDetectorService } from './services/watermark-detector.service';
import { InpaintingEngineService } from './services/inpainting-engine.service';
import { QualityEvaluatorService } from './services/quality-evaluator.service';
import { ExportService } from './services/export.service';
import { SAMPLE_WATERMARK_IMAGES } from './models/sample-images.data';

import { ZipExportService } from './services/zip-export.service';
import { MetadataPreservationService } from './services/metadata-preservation.service';
import { SubjectProtectionService } from './services/subject-protection.service';
import { TiledInpaintingService } from './services/tiled-inpainting.service';

describe('WatermarkRemoverComponent', () => {
  const envInjector = createEnvironmentInjector([
    QualityEvaluatorService,
    ImageValidationService,
    WatermarkDetectorService,
    TiledInpaintingService,
    InpaintingEngineService,
    MetadataPreservationService,
    SubjectProtectionService,
    ExportService,
    ZipExportService
  ]);

  let comp: WatermarkRemoverComponent;

  beforeEach(() => {
    runInInjectionContext(envInjector, () => {
      comp = new WatermarkRemoverComponent();
    });
  });

  it('initializes in upload stage with default brush tool at 25px', () => {
    expect(comp.stage()).toBe('upload');
    expect(comp.activeTool()).toBe('brush');
    expect(comp.brushSize()).toBe(25);
    expect(comp.hasMask()).toBe(false);
    expect(comp.isProcessing()).toBe(false);
  });

  it('updates active tool on tool selection including pan', () => {
    comp.onToolChange('rectangle');
    expect(comp.activeTool()).toBe('rectangle');

    comp.onToolChange('eraser');
    expect(comp.activeTool()).toBe('eraser');

    comp.onToolChange('pan');
    expect(comp.activeTool()).toBe('pan');

    comp.onToolChange('protect');
    expect(comp.activeTool()).toBe('protect');

    comp.onToolChange('brush');
    expect(comp.activeTool()).toBe('brush');
  });

  it('updates brush size correctly', () => {
    comp.onBrushSizeChange(45);
    expect(comp.brushSize()).toBe(45);
  });

  it('rejects invalid file formats on drop', () => {
    const invalidFile = new File(['text content'], 'test.pdf', { type: 'application/pdf' });
    comp.onFileDropped(invalidFile);
    expect(comp.errorMessage()).toContain('Unsupported format');
    expect(comp.stage()).toBe('upload');
  });

  it('resets to upload stage on onReplaceImage when no mask exists', () => {
    comp.stage.set('edit');
    comp.hasMask.set(false);
    comp.onReplaceImage();
    expect(comp.stage()).toBe('upload');
    expect(comp.currentImage()).toBeNull();
  });

  it('prompts confirmation when replacing image with unsaved masks or edits', () => {
    comp.stage.set('edit');
    comp.hasMask.set(true);

    comp.onPromptReplaceImage();

    expect(comp.confirmDialog()).not.toBeNull();
    expect(comp.confirmDialog()?.title).toBe('Replace Image?');
    expect(comp.stage()).toBe('edit'); // Still in edit until confirmed

    // Test cancel
    comp.onCancelDialogAction();
    expect(comp.confirmDialog()).toBeNull();
    expect(comp.stage()).toBe('edit');

    // Test confirm
    comp.onPromptReplaceImage();
    comp.onConfirmDialogAction();
    expect(comp.confirmDialog()).toBeNull();
    expect(comp.stage()).toBe('upload');
  });

  it('handles keyboard shortcuts for tool switching and brush sizing', () => {
    const dummyTarget = {} as EventTarget;
    comp.handleGlobalShortcuts({ key: 'r', target: dummyTarget } as unknown as KeyboardEvent);
    expect(comp.activeTool()).toBe('rectangle');

    comp.handleGlobalShortcuts({ key: 'e', target: dummyTarget } as unknown as KeyboardEvent);
    expect(comp.activeTool()).toBe('eraser');

    comp.handleGlobalShortcuts({ key: 'p', target: dummyTarget } as unknown as KeyboardEvent);
    expect(comp.activeTool()).toBe('protect');

    comp.handleGlobalShortcuts({ key: 'h', target: dummyTarget } as unknown as KeyboardEvent);
    expect(comp.activeTool()).toBe('pan');

    comp.handleGlobalShortcuts({ key: 'b', target: dummyTarget } as unknown as KeyboardEvent);
    expect(comp.activeTool()).toBe('brush');

    const initialSize = comp.brushSize();
    comp.handleGlobalShortcuts({ key: ']', target: dummyTarget } as unknown as KeyboardEvent);
    expect(comp.brushSize()).toBe(initialSize + 5);

    comp.handleGlobalShortcuts({ key: '[', target: dummyTarget } as unknown as KeyboardEvent);
    expect(comp.brushSize()).toBe(initialSize);
  });

  it('handles sample selection and loads image', () => {
    const sample = SAMPLE_WATERMARK_IMAGES[0];
    comp.onSampleSelected(sample);
    expect(comp.errorMessage()).toBeNull();
  });

  it('cancels processing gracefully', () => {
    comp.isProcessing.set(true);
    comp.onCancelProcessing();
    expect(comp.isProcessing()).toBe(false);
  });

  it('switches back from comparison to edit on onReEditMask', () => {
    comp.stage.set('comparing');
    comp.onReEditMask();
    expect(comp.stage()).toBe('edit');
  });

  it('supports Phase 3 sensitivity and inpainting mode switching with retry', () => {
    comp.detectionSensitivity.set('high');
    expect(comp.detectionSensitivity()).toBe('high');

    comp.inpaintingMode.set('fast');
    expect(comp.inpaintingMode()).toBe('fast');

    comp.stage.set('comparing');
    comp.onRetryWithUltra();
    expect(comp.inpaintingMode()).toBe('ultra');
    expect(comp.stage()).toBe('edit');
  });
});
