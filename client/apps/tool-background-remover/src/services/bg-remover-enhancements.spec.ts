// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  estimateProcessingSeconds,
  isClientExecutionLabel,
  mmToPx,
  recordProcessingDuration,
  resolveAspectDimensions,
  resolvePassportDimensionsPx,
} from './bg-remover-canvas.service';
import { BgRenderSettings } from '../models/bg-remover.models';

describe('Background Remover Enhancements', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('computes passport mm to pixel dimensions at 300 and 600 DPI', () => {
    expect(mmToPx(35, 300)).toBe(413);
    expect(mmToPx(45, 300)).toBe(531);
    expect(mmToPx(35, 600)).toBe(827);

    const base: BgRenderSettings = {
      preset: 'passport', bgType: 'color', bgValue: '#FFFFFF', aspectRatio: 'original',
      productSize: 2000, productShadow: true, productShadowAmount: 45,
      passportSize: '50x70', passportWmm: 50, passportHmm: 70, passportDpi: 300,
      passportTargetKb: 100, brandProfileId: null, brandLogoPlacement: 'bottom-right',
    };
    expect(resolvePassportDimensionsPx(base)).toEqual({ width: 591, height: 827 });
  });

  it('computes centered aspect ratios for 1:1, 4:5, and 16:9', () => {
    expect(resolveAspectDimensions(1000, 500, 'original')).toEqual({ width: 1000, height: 500 });
    expect(resolveAspectDimensions(1000, 500, '1:1')).toEqual({ width: 1000, height: 1000 });
    expect(resolveAspectDimensions(1000, 1000, '4:5')).toEqual({ width: 1000, height: 1250 });
    expect(resolveAspectDimensions(1000, 1000, '16:9')).toEqual({ width: 1778, height: 1000 });
  });

  it('estimates processing ETA from stored run times and returns privacy labels', () => {
    const fastInitial = estimateProcessingSeconds([{ width: 1000, height: 1000 }], 'fast');
    const preciseInitial = estimateProcessingSeconds([{ width: 1000, height: 1000 }], 'precise');
    expect(preciseInitial).toBeGreaterThan(fastInitial);

    recordProcessingDuration('fast', 1.0, 12000);
    const fastUpdated = estimateProcessingSeconds([{ width: 1000, height: 1000 }], 'fast');
    expect(fastUpdated).toBeGreaterThan(fastInitial);

    expect(isClientExecutionLabel('browser')).toBe('Processed in your browser');
    expect(isClientExecutionLabel('server')).toBe('Processed on secure server');
  });

  it('keeps Landing, Input, and Output minimal with collapsed Advanced, Fix mask, aspect chips, and privacy note', () => {
    const landing = fs.readFileSync(path.resolve(__dirname, '../pages/bg-remover-landing.component.ts'), 'utf8');
    const input = fs.readFileSync(path.resolve(__dirname, '../pages/bg-remover-input.component.ts'), 'utf8');
    const output = fs.readFileSync(path.resolve(__dirname, '../pages/bg-remover-output.component.ts'), 'utf8');

    expect(landing).toContain('background-remover.presets.product');
    expect(landing).toContain('background-remover.presets.passport');
    expect(landing).toContain('background-remover.presets.brand');
    expect(landing).toContain('background-remover.presets.plain');
    expect(landing).toContain('background-remover.presets.privacyNote');
    expect(landing).toContain('popularPresetGroups');
    expect(landing).not.toContain('bg-all-presets-grid');
    expect(landing).not.toContain('showMorePresets');

    expect(input).toContain('advancedOpen = signal<boolean>(false)');
    expect(input).toContain('background-remover.enh.smoothHairEdges');
    expect(input).toContain('background-remover.enh.applyToAll');
    expect(input).toContain('background-remover.enh.etaLabel');

    expect(output).toContain('background-remover.enh.touchUp');
    expect(output).toContain('background-remover.enh.touchUpTooltip');
    expect(output).toContain('TOUCH_UP_TOOLTIP_MS = 10_000');
    expect(output).toContain('bg-zoom-rail');
    expect(output).toContain('bg-color-picker-btn');
    expect(output).toContain('bg-batch-strip');
    expect(output).toContain('maskCanvasCursor');
    expect(output).toContain('background-remover.enh.edgeSoftNote');
    expect(output).toContain('background-remover.enh.aspectRatio');
    expect(output).toContain('background-remover.enh.renameFileAria');
    expect(output).toContain('bg-rename-trigger');
    expect(output).not.toContain('background-remover.bgRemoverOutput.cutoutReady');
    expect(output).not.toContain('background-remover.enh.processedInBrowser');
    expect(output).not.toContain('background-remover.enh.processedOnServer');
    expect(output).not.toContain('background-remover.enh.fileSizeKb');
    expect(output).toContain('bgModalIn');
    expect(output).toContain('bgModalOut');
    expect(output).toContain("'-shadow'");

    expect(input).toContain('bg-rename-trigger');
    expect(input).toContain('bg-batch-filmstrip');
    expect(input).toContain('bg-color-picker-btn');
    expect(input).toContain('canvasCursor');
    expect(input).toContain('bg-tool-bar');
    expect(input).toContain('bg-zoom-rail');
    expect(input).not.toContain('background-remover.enh.brandProfilesDesc');
  });
});
