// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseRgba, relativeLuminance } from './ts-sidebar.component';

describe('TsSidebar smart solid-surface helpers', () => {
  it('parses rgb/rgba color strings and skips transparent', () => {
    expect(parseRgba('transparent')).toBeNull();
    expect(parseRgba('')).toBeNull();
    expect(parseRgba('rgb(15, 23, 42)')).toEqual({ r: 15, g: 23, b: 42, a: 1 });
    expect(parseRgba('rgba(240, 243, 255, 0.52)')).toEqual({ r: 240, g: 243, b: 255, a: 0.52 });
  });

  it('computes WCAG relative luminance accurately', () => {
    expect(relativeLuminance(0, 0, 0)).toBeCloseTo(0, 4);
    expect(relativeLuminance(255, 255, 255)).toBeCloseTo(1, 4);
    expect(relativeLuminance(15, 23, 42)).toBeLessThan(0.05);
    expect(relativeLuminance(240, 243, 255)).toBeGreaterThan(0.88);
  });

  it('styles solid sidebar using accent-derived tokens for both light and dark themes', () => {
    const src = fs.readFileSync(path.resolve(__dirname, 'ts-sidebar.component.ts'), 'utf8');
    expect(src).toContain('[class.is-solid]="isSolidSurface()"');
    expect(src).toContain('.ts-sidebar-card.is-solid');
    expect(src).toContain('color-mix(in srgb, var(--tool-accent');
    expect(src).toContain('backdrop-filter: none;');
    expect(src).toContain('detectBusyOrLowContrastBackdrop()');
  });
});
