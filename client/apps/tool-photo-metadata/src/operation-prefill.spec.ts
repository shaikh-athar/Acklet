// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { PhotoMetadataComponent } from './photo-metadata.component';
import { PhotoMetadataStateService } from './services/photo-metadata-state.service';

describe('Batch 1 Operation Prefill Controls (Photo Metadata)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies mode, color profile retention, and preferred tab across every ready photo-metadata operation', () => {
    const ops = getOperationsForTool('photo-metadata');
    expect(ops.length).toBe(3);

    const injector = createEnvironmentInjector(
      [PhotoMetadataStateService],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new PhotoMetadataComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      if (op.prefill['mode']) {
        expect(comp.state.options().mode).toBe(op.prefill['mode']);
      }
      if (typeof op.prefill['keepColorProfileAndOrientation'] === 'boolean') {
        expect(comp.state.options().keepColorProfileAndOrientation).toBe(
          op.prefill['keepColorProfileAndOrientation']
        );
      }
      if (op.prefill['preferredTab']) {
        expect(comp.state.preferredTab()).toBe(op.prefill['preferredTab']);
      }
    }
  });
});
