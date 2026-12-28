// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { DeviceStudioComponent } from './components/device-studio.component';
import { DeviceStudioStateService } from './services/device-studio-state.service';
import { AdConfigService } from './components/ads';

describe('Batch 4 Operation Prefill Controls (Device Studio)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('activates the target Device Studio module across all 6 ready operations', () => {
    const ops = getOperationsForTool('device-studio');
    expect(ops.length).toBe(6);

    const injector = createEnvironmentInjector(
      [
        DeviceStudioStateService,
        { provide: AdConfigService, useValue: { enableAds: () => false } },
      ],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new DeviceStudioComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.state.activeTab()).toBe(op.prefill['module']);
    }
  });
});
