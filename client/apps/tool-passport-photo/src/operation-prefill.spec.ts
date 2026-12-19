// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { PassportPhotoComponent } from './passport-photo.component';

describe('Batch 1 Operation Prefill Controls (Passport Photo)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('selects the matching country/exam preset across every ready passport-photo operation', () => {
    const ops = getOperationsForTool('passport-photo');
    expect(ops.length).toBe(12);

    const injector = createEnvironmentInjector([], getTestBed().inject(EnvironmentInjector));
    const comp = runInInjectionContext(injector, () => new PassportPhotoComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.selectedPresetId()).toBe(op.prefill['presetId']);
    }
  });
});
