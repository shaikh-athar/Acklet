// apps/tool-watermark-remover/src/app/app.component.spec.ts
import '@angular/compiler';
import { describe, it, expect, vi } from 'vitest';
import { DestroyRef, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AppComponent } from './app.component';

describe('AppComponent (Watermark Remover)', () => {
  it('initializes with the watermark remover manifest and sets route title on navigation', () => {
    const events$ = new Subject<any>();
    const setTitle = vi.fn();
    const routerMock = {
      events: events$.asObservable(),
      routerState: {
        snapshot: {
          root: {
            firstChild: {
              title: 'Watermark Remover: Upload — Acklet',
              firstChild: null,
            },
          },
        },
      },
    };
    const envInjector = createEnvironmentInjector(
      [
        { provide: Router, useValue: routerMock },
        { provide: Title, useValue: { setTitle } },
        { provide: DestroyRef, useValue: { onDestroy: vi.fn() } },
      ],
      { get: (_t: any, nf?: any) => nf } as any
    );

    runInInjectionContext(envInjector, () => {
      const comp = new AppComponent();
      expect(comp.manifest).toBeDefined();
      expect(comp.manifest.slug).toBe('watermark-remover');
      expect(comp.manifest.category).toBe('Images');
      expect(comp.shellConfig.layout).toBe('fullBleed');

      events$.next(new NavigationEnd(1, '/watermark-remover/upload', '/watermark-remover/upload'));
      expect(setTitle).toHaveBeenCalledWith('Watermark Remover: Upload — Acklet');
    });
  });
});
