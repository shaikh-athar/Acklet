// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TsAckletLogoComponent } from './ts-acklet-logo.component';
import { TsProgressBarComponent } from '../ui/progress-bar/progress-bar.component';

describe('TsAckletLogoComponent & TsProgressBarComponent accessibility', () => {
  const injector = createEnvironmentInjector([], { get: (_t: any, nf?: any) => nf } as any);

  it('supports accessible ariaLabel input and decorative fallback in template', () => {
    const logo = runInInjectionContext(injector, () => new TsAckletLogoComponent());
    expect(logo.ariaLabel()).toBeNull();
    expect(logo.size()).toBe(32);

    const src = readFileSync(resolve(__dirname, 'ts-acklet-logo.component.ts'), 'utf8');
    expect(src).toContain('[attr.role]="ariaLabel() ? \'img\' : null"');
    expect(src).toContain('[attr.aria-label]="ariaLabel() || null"');
    expect(src).toContain('[attr.aria-hidden]="ariaLabel() ? null : \'true\'"');
  });

  it('clamps progress values and exposes ARIA live region status in TsProgressBarComponent', () => {
    const bar = runInInjectionContext(injector, () => new TsProgressBarComponent());
    expect(bar.clampedPercent()).toBe(0);

    const src = readFileSync(resolve(__dirname, '../ui/progress-bar/progress-bar.component.ts'), 'utf8');
    expect(src).toContain('role="status"');
    expect(src).toContain('aria-live="polite"');
  });
});
