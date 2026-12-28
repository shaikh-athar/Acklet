// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { ClipboardComponent } from './clipboard.component';
import { ClipboardApiService } from './services/clipboard-api.service';
import { ClipboardSyncService } from './services/clipboard-sync.service';
import { ClipboardHistoryService } from './services/clipboard-history.service';
import { QrLoaderService } from './services/qr-loader.service';

describe('Batch 4 Operation Prefill Controls (Online Clipboard)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies activeTab across both ready clipboard operations', () => {
    const ops = getOperationsForTool('clipboard');
    expect(ops.length).toBe(2);

    const injector = createEnvironmentInjector(
      [
        { provide: ClipboardApiService, useValue: {} },
        { provide: ClipboardSyncService, useValue: {} },
        { provide: ClipboardHistoryService, useValue: { isPrivateMode: () => false } },
        { provide: QrLoaderService, useValue: {} },
      ],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new ClipboardComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.activeTab()).toBe(op.prefill['activeTab']);
    }
  });
});
