// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ToolThemeService } from '@acklet/tool-shell';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { JsonLensComponent } from './data-lens.component';

describe('Batch 3 Operation Prefill Controls (DataLens)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies format, minify mode, diff mode, and target conversion across all 9 ready datalens operations', () => {
    const ops = getOperationsForTool('datalens');
    expect(ops.length).toBe(9);

    const injector = createEnvironmentInjector(
      [{ provide: ToolThemeService, useValue: { effectiveTheme: () => 'dark' } }],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new JsonLensComponent());

    for (const op of ops) {
      comp.minify.set(false);
      comp.isDiffMode.set(false);
      comp.preferredConvertTarget.set(null);

      comp.applyOperationPrefill(op.prefill);

      if (op.prefill['activeFormat']) {
        expect(comp.activeFormat()).toBe(op.prefill['activeFormat']);
      }
      if (op.prefill['operation'] === 'minify') {
        expect(comp.minify()).toBe(true);
      } else if (op.prefill['operation'] === 'format') {
        expect(comp.minify()).toBe(false);
      }
      if (op.prefill['inspectorTab'] === 'diff') {
        expect(comp.isDiffMode()).toBe(true);
      }
      if (op.prefill['convertTo']) {
        expect(comp.preferredConvertTarget()).toBe(op.prefill['convertTo']);
      }
    }
  });
});
