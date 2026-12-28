// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ResponsiveService } from '@acklet/tool-shell';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { BarcodeGeneratorComponent } from './components/barcode-generator.component';
import { ValidatorService } from './services/validator.service';
import { RenderService } from './services/render.service';
import { VerifyService } from './services/verify.service';
import { BarcodeExportService } from './services/barcode-export.service';
import { BarcodeHistoryService } from './services/barcode-history.service';
import { ShareService } from './services/share.service';
import { AnalyticsService } from './services/analytics.service';
import { FormatRegistryService } from './services/format-registry.service';
import { BulkStateService } from './services/bulk-state.service';
import { TempCodeService } from './services/temp-code.service';

describe('Batch 3 Operation Prefill Controls (Barcode Generator)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies tab and barcode format across all 7 ready barcode-generator operations', () => {
    const ops = getOperationsForTool('barcode-generator');
    expect(ops.length).toBe(7);

    const injector = createEnvironmentInjector(
      [
        { provide: ResponsiveService, useValue: { isSm: () => false } },
        { provide: ValidatorService, useValue: { validate: () => ({ valid: true }) } },
        { provide: RenderService, useValue: {} },
        { provide: VerifyService, useValue: {} },
        { provide: BarcodeExportService, useValue: {} },
        { provide: BarcodeHistoryService, useValue: { getNextFreeBarcodeName: () => 'Barcode 1' } },
        { provide: ShareService, useValue: {} },
        { provide: AnalyticsService, useValue: {} },
        { provide: FormatRegistryService, useClass: FormatRegistryService },
        { provide: BulkStateService, useValue: { activeValidRecords: () => [], bulkAlert: () => null } },
        { provide: TempCodeService, useValue: {} },
      ],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new BarcodeGeneratorComponent());

    for (const op of ops) {
      comp.applyOperationPrefill(op.prefill);
      if (op.prefill['tab']) {
        expect(comp.currentTab()).toBe(op.prefill['tab']);
      }
      if (op.prefill['format']) {
        expect(comp.format()).toBe(op.prefill['format']);
      }
    }
  });
});
