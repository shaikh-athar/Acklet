// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import {
  ChangeDetectorRef,
  ElementRef,
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext
} from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { ImageCompressorComponent } from './image-compressor.component';
import { CompressorStateService } from './services/compressor-state.service';

describe('Batch 1 Operation Prefill Controls (Image Compressor)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  let envInjector: EnvironmentInjector;

  beforeEach(() => {
    envInjector = createEnvironmentInjector(
      [
        CompressorStateService,
        {
          provide: ChangeDetectorRef,
          useValue: {
            markForCheck() {},
            detectChanges() {},
            checkNoChanges() {},
            detach() {},
            reattach() {}
          }
        },
        { provide: ElementRef, useValue: new ElementRef(document.createElement('div')) }
      ],
      getTestBed().inject(EnvironmentInjector)
    );
  });

  it('applies every ready image-compressor operation prefill onto CompressorStateService cleanly', () => {
    const ops = getOperationsForTool('image-compressor');
    expect(ops.length).toBe(11);

    for (const op of ops) {
      const comp = runInInjectionContext(envInjector, () => new ImageCompressorComponent());
      comp.applyOperationPrefill(op.prefill);
      const settings = comp.state.globalSettings();

      if (op.operationSlug.includes('-to-')) {
        const expected = op.prefill['targetFileSize'] as { targetValue: number; targetUnit: 'KB' | 'MB' };
        expect(settings.mode).toBe('custom');
        expect(settings.targetFileSize?.enabled).toBe(true);
        expect(settings.targetFileSize?.targetValue).toBe(expected.targetValue);
        expect(settings.targetFileSize?.targetUnit).toBe(expected.targetUnit);
      } else if (op.prefill['outputFormat']) {
        expect(settings.outputFormat).toBe(op.prefill['outputFormat']);
      } else if (op.prefill['developerPreset']) {
        expect(settings.developerPreset).toBe(op.prefill['developerPreset']);
      }
    }
  });
});
