// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { TempEmailComponent } from './temp-email.component';
import { TempEmailService } from './services/temp-email.service';

describe('Batch 4 Operation Prefill Controls (Temp Email)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies modal prefill across both ready temp-email operations', () => {
    const ops = getOperationsForTool('temp-email');
    expect(ops.length).toBe(2);

    const injector = createEnvironmentInjector(
      [{ provide: TempEmailService, useValue: { initialize: () => {}, cleanup: () => {} } }],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new TempEmailComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.showCustomModal()).toBe(Boolean(op.prefill['showCustomModal']));
    }
  });
});
