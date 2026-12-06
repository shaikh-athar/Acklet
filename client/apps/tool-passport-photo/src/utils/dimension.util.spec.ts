// apps/tool-passport-photo/src/utils/dimension.util.spec.ts
import { describe, it, expect } from 'vitest';
import {
  convertUnitToPixels,
  resolveTargetPixelSpec,
  formatPhysicalDimensions
} from './dimension.util';
import { PASSPORT_PRESETS } from '../config/passport-presets.config';
import { CustomDimensionSpec } from '../models/passport-photo.models';

const DEFAULT_CUSTOM: CustomDimensionSpec = {
  width: 35,
  height: 45,
  unit: 'mm',
  dpi: 300,
  maxSizeKb: 300
};

describe('dimension.util', () => {
  it('converts mm, cm, in, and px accurately at 300 DPI', () => {
    expect(convertUnitToPixels(35, 'mm', 300)).toBe(413);
    expect(convertUnitToPixels(45, 'mm', 300)).toBe(531);
    expect(convertUnitToPixels(50, 'mm', 300)).toBe(591);
    expect(convertUnitToPixels(70, 'mm', 300)).toBe(827);
    expect(convertUnitToPixels(3.5, 'cm', 300)).toBe(413);
    expect(convertUnitToPixels(2, 'in', 300)).toBe(600);
    expect(convertUnitToPixels(512, 'px', 300)).toBe(512);
  });

  it('produces exact preset-to-pixel conversions for all built-in presets at 300 DPI', () => {
    const byId = Object.fromEntries(PASSPORT_PRESETS.map(p => [p.id, p]));

    const india = resolveTargetPixelSpec(byId['india-passport'], DEFAULT_CUSTOM);
    expect(india.pixelWidth).toBe(413);
    expect(india.pixelHeight).toBe(413);
    expect(india.dpi).toBe(300);

    const us = resolveTargetPixelSpec(byId['us-passport'], DEFAULT_CUSTOM);
    expect(us.pixelWidth).toBe(600);
    expect(us.pixelHeight).toBe(600);

    const uk = resolveTargetPixelSpec(byId['uk-passport'], DEFAULT_CUSTOM);
    expect(uk.pixelWidth).toBe(413);
    expect(uk.pixelHeight).toBe(531);

    const schengen = resolveTargetPixelSpec(byId['schengen-visa'], DEFAULT_CUSTOM);
    expect(schengen.pixelWidth).toBe(413);
    expect(schengen.pixelHeight).toBe(531);

    const canada = resolveTargetPixelSpec(byId['canada-passport'], DEFAULT_CUSTOM);
    expect(canada.pixelWidth).toBe(591);
    expect(canada.pixelHeight).toBe(827);

    const uae = resolveTargetPixelSpec(byId['uae-visa'], DEFAULT_CUSTOM);
    expect(uae.pixelWidth).toBe(508);
    expect(uae.pixelHeight).toBe(650);

    const indiaPan = resolveTargetPixelSpec(byId['india-pan-form'], DEFAULT_CUSTOM);
    expect(indiaPan.pixelWidth).toBe(295);
    expect(indiaPan.pixelHeight).toBe(413);
  });

  it('resolves custom preset values in cm, in, mm, and px', () => {
    const customPreset = PASSPORT_PRESETS.find(p => p.id === 'custom')!;

    const cmSpec = resolveTargetPixelSpec(customPreset, {
      width: 4,
      height: 6,
      unit: 'cm',
      dpi: 300,
      maxSizeKb: 250
    });
    expect(cmSpec.pixelWidth).toBe(472);
    expect(cmSpec.pixelHeight).toBe(709);

    const pxSpec = resolveTargetPixelSpec(customPreset, {
      width: 800,
      height: 1000,
      unit: 'px',
      dpi: 150,
      maxSizeKb: 250
    });
    expect(pxSpec.pixelWidth).toBe(800);
    expect(pxSpec.pixelHeight).toBe(1000);
    expect(pxSpec.dpi).toBe(150);
  });

  it('formats physical dimensions cleanly including mm equivalent for inches', () => {
    expect(formatPhysicalDimensions(35, 35, 'mm')).toBe('35 × 35 mm');
    expect(formatPhysicalDimensions(2, 2, 'in')).toBe('2 × 2 in (51 × 51 mm)');
  });
});
