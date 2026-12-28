// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { ColorStudioComponent } from './components/color-studio.component';
import { ColorStudioStateService } from './services/color-studio-state.service';
import { AdConfigService } from './components/ads';

describe('Batch 4 Operation Prefill Controls (Color Studio)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('activates the target Color Studio module across all 5 ready operations without redirecting URL', () => {
    const ops = getOperationsForTool('color-studio');
    expect(ops.length).toBe(5);

    const injector = createEnvironmentInjector(
      [
        ColorStudioStateService,
        { provide: AdConfigService, useValue: { enableAds: () => false } },
      ],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new ColorStudioComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill, false);
      expect(comp.state.activeTab()).toBe(op.prefill['module']);
    }
  });
});
