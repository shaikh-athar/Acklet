// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ResponsiveService, HapticService } from '@acklet/tool-shell';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { QRGeneratorComponent } from './qr-generator.component';
import { QRGeneratorService } from './services/qr-generator.service';
import { QRHistoryService } from './services/qr-history.service';
import { QrDynamicService } from './services/qr-dynamic.service';
import { SmartLinkService } from './services/smart-link.service';
import { TempQrService } from './services/temp-qr.service';

describe('Batch 3 Operation Prefill Controls (QR Generator)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies contentType across all 7 ready qr-generator operations', () => {
    const ops = getOperationsForTool('qr-generator');
    expect(ops.length).toBe(7);

    const injector = createEnvironmentInjector(
      [
        { provide: QRGeneratorService, useValue: {} },
        { provide: QRHistoryService, useValue: {} },
        { provide: QrDynamicService, useValue: {} },
        { provide: ResponsiveService, useValue: { isPhone: () => false, isTabletPortrait: () => false, isSm: () => false } },
        { provide: HapticService, useValue: { trigger: () => {} } },
        { provide: SmartLinkService, useValue: {} },
        { provide: TempQrService, useValue: {} },
      ],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new QRGeneratorComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      expect(comp.selectedType()).toBe(op.prefill['contentType']);
      expect(comp.visibleTypes()).toContain(op.prefill['contentType']);
    }
  });
});
