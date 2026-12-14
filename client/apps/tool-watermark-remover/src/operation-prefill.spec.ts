// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { WatermarkRemoverComponent } from './watermark-remover.component';
import { ImageValidationService } from './services/image-validation.service';
import { WatermarkDetectorService } from './services/watermark-detector.service';
import { InpaintingEngineService } from './services/inpainting-engine.service';
import { ExportService } from './services/export.service';
import { SubjectProtectionService } from './services/subject-protection.service';
import { MetadataPreservationService } from './services/metadata-preservation.service';
import { BatchProcessorService } from './services/batch-processor.service';

describe('Batch 3 Operation Prefill Controls (Watermark Remover)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies detection sensitivity and inpainting mode across ready watermark-remover operations', () => {
    const ops = getOperationsForTool('watermark-remover');
    expect(ops.length).toBe(2);

    const injector = createEnvironmentInjector(
      [
        { provide: ImageValidationService, useValue: {} },
        { provide: WatermarkDetectorService, useValue: {} },
        { provide: InpaintingEngineService, useValue: {} },
        { provide: ExportService, useValue: {} },
        { provide: SubjectProtectionService, useValue: {} },
        { provide: MetadataPreservationService, useValue: {} },
        { provide: BatchProcessorService, useValue: {} },
      ],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new WatermarkRemoverComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.detectionSensitivity()).toBe(op.prefill['sensitivity']);
      expect(comp.inpaintingMode()).toBe(op.prefill['mode']);
    }
  });
});
