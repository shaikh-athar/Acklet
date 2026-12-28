// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import {
  ChangeDetectorRef,
  createEnvironmentInjector,
  EnvironmentInjector,
  inject,
  runInInjectionContext
} from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { ImageConverterV2Component } from './image-converter-v2.component';
import { FileConverterComponent as ImageConverterV1Component } from './file-converter.component';
import { FileConverterComponent } from './converter.component';
import { ConverterStateV2Service } from './services/converter-state-v2.service';
import { ConversionEngineService } from './services/conversion-engine.service';

describe('Batch 1 Operation Prefill Controls (Image Converter & File Converter)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('prefills targetFormat across every ready image-converter operation (V1 & V2)', () => {
    const ops = getOperationsForTool('image-converter');
    expect(ops.length).toBe(14);

    const injector = createEnvironmentInjector(
      [
        provideHttpClient(),
        {
          provide: ConversionEngineService,
          useFactory: () => new ConversionEngineService()
        },
        {
          provide: ConverterStateV2Service,
          useFactory: () => new ConverterStateV2Service(inject(ConversionEngineService))
        },
        {
          provide: ChangeDetectorRef,
          useValue: {
            markForCheck() {},
            detectChanges() {},
            checkNoChanges() {},
            detach() {},
            reattach() {}
          }
        }
      ],
      getTestBed().inject(EnvironmentInjector)
    );

    const v2 = runInInjectionContext(injector, () => new ImageConverterV2Component());
    const v1 = runInInjectionContext(injector, () => new ImageConverterV1Component());

    for (const op of ops) {
      v2.applyOperationPrefill(op.prefill);
      expect(v2.state.targetFormat()).toBe(op.prefill['targetFormat']);

      v1.applyOperationPrefill(op.prefill);
      expect(v1.engine.batchTargetFormat()).toBe(op.prefill['targetFormat']);
    }
  });

  it('prefills targetFormat across every ready file-converter operation', () => {
    const ops = getOperationsForTool('file-converter');
    expect(ops.length).toBe(15);

    const injector = createEnvironmentInjector(
      [provideHttpClient()],
      getTestBed().inject(EnvironmentInjector)
    );
    const fc = runInInjectionContext(injector, () => new FileConverterComponent());

    for (const op of ops) {
      fc.applyOperationPrefill(op.prefill);
      expect(fc.options().targetFormat).toBe(op.prefill['targetFormat']);
    }
  });
});
