// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter } from '@angular/router';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { AudioConverterLandingComponent } from './pages/audio-converter-landing.component';
import { AudioConverterStateService } from './services/audio-converter-state.service';
import { AudioFileStoreService } from '@acklet/audio';

describe('Batch 2 Operation Prefill Controls (Audio Converter)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies output format, bitrateKbps, bitDepth, and sampleRateHz across ready operations', () => {
    const ops = getOperationsForTool('audio-converter');
    expect(ops.length).toBe(6);

    const injector = createEnvironmentInjector(
      [provideRouter([]), AudioFileStoreService, AudioConverterStateService],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new AudioConverterLandingComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.id, op.h1, op.prefill);
      expect(comp.state.selectedChipId()).toBe(op.id);
      expect(comp.state.outputFormat()).toBe(op.prefill['format']);
      if (op.prefill['bitrateKbps']) {
        expect(comp.state.bitrateKbps()).toBe(op.prefill['bitrateKbps']);
      }
      if (op.prefill['bitDepth']) {
        expect(comp.state.bitDepth()).toBe(op.prefill['bitDepth']);
      }
      if (op.prefill['sampleRateHz']) {
        expect(comp.state.sampleRateHz()).toBe(op.prefill['sampleRateHz']);
      }
    }
  });
});
