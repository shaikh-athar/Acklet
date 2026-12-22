// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { ChangeDetectorRef, createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { PdfMergePageComponent } from './pages/pdf-merge-page.component';
import { PdfSplitPageComponent } from './pages/pdf-split-page.component';
import { PdfCompressPageComponent } from './pages/pdf-compress-page.component';

describe('Batch 2 Operation Prefill Controls (PDF Merge, Split, Compress)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  const makeInjector = () =>
    createEnvironmentInjector(
      [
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

  it('applies mergeMode across ready pdf-merge operations', () => {
    const ops = getOperationsForTool('pdf-merge');
    expect(ops.length).toBe(2);
    const comp = runInInjectionContext(makeInjector(), () => new PdfMergePageComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.mergeMode()).toBe(op.prefill['mergeMode']);
    }
  });

  it('applies mode, range, and everyN across ready pdf-split operations', () => {
    const ops = getOperationsForTool('pdf-split');
    expect(ops.length).toBe(3);
    const comp = runInInjectionContext(makeInjector(), () => new PdfSplitPageComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.mode()).toBe(op.prefill['mode']);
      if (op.prefill['range']) {
        expect(comp.rangeExpression()).toBe(op.prefill['range']);
      }
      if (op.prefill['everyN']) {
        expect(comp.everyN()).toBe(op.prefill['everyN']);
      }
    }
  });

  it('applies compression level across ready pdf-compress operations', () => {
    const ops = getOperationsForTool('pdf-compress');
    expect(ops.length).toBe(3);
    const comp = runInInjectionContext(makeInjector(), () => new PdfCompressPageComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.level()).toBe(op.prefill['level']);
    }
  });
});
