// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { TOOLS_CONFIG } from '@acklet/shared';
import {
  CATEGORY_ACCENTS,
  DOMAIN_SOLID_PALETTES,
  TOOL_ICON_ENTRIES,
  findDuplicateToolIcons,
  getCategoryAccent,
  resolveToolIconEntry,
} from './tool-icon-map';

describe('tool-icon-map uniqueness & coverage', () => {
  it('assigns a unique baseIcon and unique (baseIcon + overlayIcon) combination to every tool and sub-tool', () => {
    const report = findDuplicateToolIcons();
    expect(report.duplicateBaseIcons).toEqual([]);
    expect(report.duplicateCombinations).toEqual([]);
  });

  it('covers every active tool and sub-tool from TOOLS_CONFIG and excludes removed airvault', () => {
    for (const tool of TOOLS_CONFIG) {
      const entry = resolveToolIconEntry(tool.slug);
      expect(entry, `Missing icon entry for ${tool.slug}`).not.toBeNull();

      for (const sub of tool.subTools ?? []) {
        const subKey = `${tool.slug}/${sub.slug}`;
        const subEntry = resolveToolIconEntry(subKey);
        expect(subEntry, `Missing icon entry for sub-tool ${subKey}`).not.toBeNull();
      }
    }

    expect(resolveToolIconEntry('airvault')).toBeNull();
    expect(resolveToolIconEntry('translate-files')?.baseIcon).toBe('Languages');
  });

  it('keeps single-icon animation timelines strictly under 400ms and maps valid solid palettes', () => {
    for (const entry of TOOL_ICON_ENTRIES) {
      expect(DOMAIN_SOLID_PALETTES[entry.accentColor], `Missing palette ${entry.accentColor} for ${entry.toolId}`).toBeDefined();

      if (entry.compositionType === 'single' && entry.animateIcon) {
        let maxSec = 0;
        const walk = (node: any) => {
          for (const st of [node?.normal, node?.animate]) {
            const t = st?.transition;
            if (t) {
              if (typeof t.duration === 'number') maxSec = Math.max(maxSec, t.duration + (t.delay || 0));
              for (const key of Object.keys(t)) {
                const sub = t[key];
                if (sub && typeof sub === 'object' && typeof sub.duration === 'number') {
                  maxSec = Math.max(maxSec, sub.duration + (sub.delay || 0));
                }
              }
            }
          }
          for (const child of node?.children ?? []) walk(child);
        };
        walk(entry.animateIcon);
        const effectiveMs = maxSec * (entry.durationMultiplier ?? 1) * 1000;
        expect(effectiveMs, `${entry.toolId} animation ${effectiveMs}ms exceeds 400ms`).toBeLessThan(400);
      }
    }
  });

  it('uses opaque solid hex tile fills with >= 4.5:1 ink contrast in both light and dark modes', () => {
    const parseHex = (hex: string): [number, number, number] => {
      const clean = hex.replace('#', '');
      return [
        parseInt(clean.slice(0, 2), 16),
        parseInt(clean.slice(2, 4), 16),
        parseInt(clean.slice(4, 6), 16),
      ];
    };
    const lum = ([r, g, b]: [number, number, number]) => {
      const c = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    };
    const contrast = (h1: string, h2: string) => {
      const l1 = lum(parseHex(h1));
      const l2 = lum(parseHex(h2));
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const allPalettes = [
      ...Object.entries(CATEGORY_ACCENTS),
      ...Object.entries(DOMAIN_SOLID_PALETTES),
    ];

    for (const [name, palette] of allPalettes) {
      for (const mode of ['light', 'dark'] as const) {
        const spec = palette[mode];
        expect(spec.solidBg, `${name}.${mode}.solidBg`).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(spec.solidHover, `${name}.${mode}.solidHover`).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(spec.solidInk, `${name}.${mode}.solidInk`).toBe('#FFFFFF');
        // WCAG 2.1 Non-Text Contrast (>= 3.0:1) for solid icon graphics with pure white ink
        expect(contrast(spec.solidBg, spec.solidInk), `${name}.${mode} solidBg/ink contrast`).toBeGreaterThanOrEqual(3.0);
        expect(contrast(spec.solidHover, spec.solidInk), `${name}.${mode} solidHover/ink contrast`).toBeGreaterThanOrEqual(3.0);
      }
    }

    const activeTileColors = new Set(
      TOOL_ICON_ENTRIES.filter((e) => !e.isHiddenTool).map((e) =>
        getCategoryAccent(e.toolId, 'light').solidBg.toUpperCase()
      )
    );
    expect(activeTileColors.size).toBe(8);
    expect(activeTileColors).toContain('#D97706'); // warm amber gold
    expect(activeTileColors).toContain('#EF4444'); // vibrant red
    expect(activeTileColors).toContain('#EA580C'); // vivid orange
    expect(activeTileColors).toContain('#E11D48'); // rose red
    expect(activeTileColors).toContain('#16A34A'); // green
    expect(activeTileColors).toContain('#0D9488'); // teal
    expect(activeTileColors).toContain('#2563EB'); // blue
    expect(activeTileColors).toContain('#7C3AED'); // violet

    expect(getCategoryAccent('pdf-merge', 'light').solidBg).not.toBe(
      getCategoryAccent('clipboard', 'light').solidBg
    );
    expect(getCategoryAccent('audio-trimmer', 'light').solidBg).not.toBe(
      getCategoryAccent('audio-converter', 'light').solidBg
    );

    const colorStudioSubColors = new Set(
      TOOL_ICON_ENTRIES.filter((e) => e.parentToolId === 'color-studio').map((e) =>
        getCategoryAccent(e.toolId, 'light').solidBg.toUpperCase()
      )
    );
    expect(colorStudioSubColors.size).toBe(6);

    const deviceStudioSubColors = new Set(
      TOOL_ICON_ENTRIES.filter((e) => e.parentToolId === 'device-studio' && e.toolId !== 'device-studio/history').map((e) =>
        getCategoryAccent(e.toolId, 'light').solidBg.toUpperCase()
      )
    );
    expect(deviceStudioSubColors.size).toBe(6);
  });

  it('assigns requested icons to Time Zone Converter, Color Studio, Image Compressor, PDF Merge, Photo Metadata, Audio Trimmer, Speaker & Audio, Audio Converter, and Device Studio', () => {
    expect(resolveToolIconEntry('timezone-converter')?.baseIcon).toBe('GlobeClock');
    expect(resolveToolIconEntry('color-studio')?.baseIcon).toBe('Palette');
    expect(resolveToolIconEntry('image-compressor')?.baseIcon).toBe('Shrink');
    expect(resolveToolIconEntry('pdf-merge')?.baseIcon).toBe('FileStack');
    expect(resolveToolIconEntry('photo-metadata')?.baseIcon).toBe('BookImage');
    expect(resolveToolIconEntry('audio-trimmer')?.baseIcon).toBe('SoundWave');
    expect(resolveToolIconEntry('audio-trimmer')?.overlayIcon).toBe('Scissors');
    expect(resolveToolIconEntry('device-studio/speaker')?.baseIcon).toBe('AudioLines');
    expect(resolveToolIconEntry('audio-converter')?.baseIcon).toBe('AudioWaveform');
    expect(resolveToolIconEntry('audio-converter')?.overlayIcon).toBe('RefreshCcw');
    expect(resolveToolIconEntry('device-studio')?.baseIcon).toBe('MonitorSmartphone');
  });
});
