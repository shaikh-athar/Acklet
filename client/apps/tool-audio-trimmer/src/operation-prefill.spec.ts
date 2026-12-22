// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter } from '@angular/router';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { AudioTrimmerLandingComponent } from './pages/audio-trimmer-landing.component';
import { AudioTrimmerStateService } from './services/audio-trimmer-state.service';
import { AudioFileStoreService } from '@acklet/audio';

describe('Batch 2 Operation Prefill Controls (Audio Trimmer)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies format, ringtoneMode, ringtonePlatform, bitrateKbps, fadeIn, and fadeOut across ready operations', () => {
    const ops = getOperationsForTool('audio-trimmer');
    expect(ops.length).toBe(4);

    const injector = createEnvironmentInjector(
      [provideRouter([]), AudioFileStoreService, AudioTrimmerStateService],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new AudioTrimmerLandingComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.id, op.h1, op.prefill);
      expect(comp.state.selectedChipId()).toBe(op.id);
      if (op.prefill['format']) {
        expect(comp.state.outputFormat()).toBe(op.prefill['format']);
      }
      if (op.prefill['ringtoneMode']) {
        expect(comp.state.pendingRingtoneMode()).toBe(true);
        expect(comp.state.ringtonePlatform()).toBe(op.prefill['ringtonePlatform']);
      }
      if (op.prefill['fadeIn'] !== undefined) {
        expect(comp.state.fadeInEnabled()).toBe(Boolean(op.prefill['fadeIn']));
      }
      if (op.prefill['fadeOut'] !== undefined) {
        expect(comp.state.fadeOutEnabled()).toBe(Boolean(op.prefill['fadeOut']));
      }
    }
  });
});
