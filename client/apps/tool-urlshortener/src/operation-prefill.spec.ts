// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeAll } from 'vitest';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { createEnvironmentInjector, ElementRef, EnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { getOperationsForTool } from '../../../packages/shared/src/operations.config';
import { UrlShortenerComponent } from './components/url-shortener.component';
import { ShortenerService } from './services/shortener.service';
import { ShortenerSecurityService } from './services/shortener-security.service';
import { ShortenerStorageService } from './services/shortener-storage.service';

describe('Batch 3 Operation Prefill Controls (URL Shortener)', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  it('applies advanced options, one-time link mode, and UTM visibility across all 5 ready url-shortener operations', () => {
    const ops = getOperationsForTool('url-shortener');
    expect(ops.length).toBe(5);

    const injector = createEnvironmentInjector(
      [
        { provide: ElementRef, useValue: { nativeElement: document.createElement('div') } },
        {
          provide: ShortenerService,
          useValue: {
            isServiceUnreachable: signal(false),
            isListLoading: signal(false),
            isDevSampleMode: signal(false),
          },
        },
        { provide: ShortenerSecurityService, useValue: {} },
        { provide: ShortenerStorageService, useValue: {} },
      ],
      getTestBed().inject(EnvironmentInjector)
    );
    const comp = runInInjectionContext(injector, () => new UrlShortenerComponent());

    for (const op of ops) {
      comp.showOptions.set(false);
      comp.formIsOneTime.set(false);
      comp.showUtmSection.set(false);

      comp.applyOperationPrefill(op.prefill);

      if (op.prefill['showOptions']) {
        expect(comp.showOptions()).toBe(true);
      }
      if (op.prefill['formIsOneTime']) {
        expect(comp.formIsOneTime()).toBe(true);
      }
      if (op.prefill['focusField'] === 'utm') {
        expect(comp.showUtmSection()).toBe(true);
      }
    }
  });
});
