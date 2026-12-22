// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import {
  createEnvironmentInjector,
  DestroyRef,
  EnvironmentInjector,
  PLATFORM_ID,
  runInInjectionContext,
} from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { TimezoneConverterComponent } from './components/timezone-converter.component';

describe('Batch 4 Operation Prefill Controls (Time Zone Converter)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies activeTab, sourceZone, and targetZones across all 6 ready timezone-converter operations', () => {
    const ops = getOperationsForTool('timezone-converter');
    expect(ops.length).toBe(6);

    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DestroyRef, useValue: { onDestroy: () => () => {} } },
      ],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new TimezoneConverterComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.activeTab()).toBe(op.prefill['activeTab']);
      if (op.prefill['sourceZone']) {
        expect(comp.sourceZone()).toBe(op.prefill['sourceZone']);
      }
      if (op.prefill['targetZones']) {
        expect(comp.targetZones()).toEqual(op.prefill['targetZones']);
      }
    }
  });
});
