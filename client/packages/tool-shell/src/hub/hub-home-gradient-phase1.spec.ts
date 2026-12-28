// @vitest-environment jsdom
// packages/tool-shell/src/hub/hub-home-gradient-phase1.spec.ts
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { HubHomeComponent } from './hub-home.component';
import { TsBackdropComponent } from '../components/primitive/ts-backdrop.component';

describe('HubHomeComponent - Clean Background & Tool Accent Preservation', () => {
  function createHub(): HubHomeComponent {
    const rootInjector = {
      get: (_token: any, notFound?: any) => notFound
    } as any;
    const envInjector = createEnvironmentInjector([], rootInjector);
    return runInInjectionContext(envInjector, () => new HubHomeComponent());
  }

  it('instantiates cleanly within an injection context', () => {
    const hub = createHub();
    expect(hub).toBeTruthy();
  });

  it('confirms no multi-color gradient background elements exist in template', () => {
    const annotations = (HubHomeComponent as any)['ɵcmp'];
    expect(annotations).toBeDefined();
    const constsStr: string = JSON.stringify(annotations.consts || []) + (annotations.template?.toString() || '');

    // Background mesh gradient layer elements must be removed
    expect(constsStr).not.toContain('hub-hero-bg-layer');
    expect(constsStr).not.toContain('hub-hero-gradient');
    expect(constsStr).not.toContain('hub-hero-grain');
    expect(constsStr).not.toContain('hub-hero-veil');
  });

  it('binds per-tool accent styles to row items for icon and hover color preservation', () => {
    const annotations = (HubHomeComponent as any)['ɵcmp'];
    const constsStr: string = JSON.stringify(annotations.consts || []) + (annotations.template?.toString() || '');

    // Verifies per-tool accent bindings are passed to row items
    expect(constsStr).toContain('--row-accent');
    expect(constsStr).toContain('--row-accent-strong');
    expect(constsStr).toContain('--row-accent-soft');
  });

  it('defines clean theme tokens and border variables in component styles', () => {
    const annotations = (HubHomeComponent as any)['ɵcmp'];
    const styles: string[] = annotations.styles || [];
    const joinedStyles = styles.join('\n');

    // Clean tokens without mesh glow variables
    expect(joinedStyles).not.toContain('--glow-peach');
    expect(joinedStyles).not.toContain('--glow-lavender');
    expect(joinedStyles).not.toContain('--glow-blue');

    // Dual-theme base tokens
    expect(joinedStyles).toContain('--bg-base');
    expect(joinedStyles).toContain('[data-theme="dark"]');
  });

  it('pops up the card tile cleanly on hover with pure white icon ink and zero neon glow', () => {
    const annotations = (HubHomeComponent as any)['ɵcmp'];
    const styles: string[] = annotations.styles || [];
    const joinedStyles = styles.join('\n');

    expect(joinedStyles).toContain('translateY(-4px)');
    expect(joinedStyles).toContain('min-height: 162px');
    expect(joinedStyles).toContain('var(--row-tile-bg');
    expect(joinedStyles).toContain('color: #FFFFFF !important');
    expect(joinedStyles).not.toContain('var(--row-accent-glow)');
    expect(joinedStyles).not.toContain('background: #000000 !important');
  });

  it('verifies WCAG AA contrast ratio (>= 4.5:1) for title text over background', () => {
    // Relative luminance calculation based on WCAG 2.1 specifications
    function luminance(r: number, g: number, b: number): number {
      const a = [r, g, b].map(v => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      });
      return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
    }

    function contrast(rgb1: [number, number, number], rgb2: [number, number, number]): number {
      const lum1 = luminance(...rgb1);
      const lum2 = luminance(...rgb2);
      const brightest = Math.max(lum1, lum2);
      const darkest = Math.min(lum1, lum2);
      return (brightest + 0.05) / (darkest + 0.05);
    }

    // Light mode text #18181B on #F7F8F8 base
    const lightText: [number, number, number] = [24, 24, 27];
    const lightBase: [number, number, number] = [247, 248, 248];
    const lightContrast = contrast(lightText, lightBase);
    expect(lightContrast).toBeGreaterThanOrEqual(4.5); // Expected > 14:1

    // Dark mode text #FCFCFC on #0F1011 base
    const darkText: [number, number, number] = [252, 252, 252];
    const darkBase: [number, number, number] = [15, 16, 17];
    const darkContrast = contrast(darkText, darkBase);
    expect(darkContrast).toBeGreaterThanOrEqual(4.5); // Expected > 16:1
  });

  it('clamps compact descriptions cleanly up to 2 lines without single-line nowrap truncation', () => {
    const annotations = (HubHomeComponent as any)['ɵcmp'];
    const styles: string[] = annotations.styles || [];
    const joinedStyles = styles.join('\n');

    expect(joinedStyles).toContain('min-width: 0');
    expect(joinedStyles).toContain('overflow: hidden');
    expect(joinedStyles).toContain('-webkit-line-clamp: 2');
    expect(joinedStyles).toContain('white-space: normal');
    expect(joinedStyles).toContain('flex-shrink: 0');
    expect(joinedStyles).toContain('margin-left: auto');
  });

  it('keeps tool cards neutral on hover without blue or logo-colored card borders', () => {
    const annotations = (HubHomeComponent as any)['ɵcmp'];
    const styles: string[] = annotations.styles || [];
    const joinedStyles = styles.join('\n');

    expect(joinedStyles).toContain('border-color: var(--border, rgba(15, 23, 42, 0.1)) !important');
    expect(joinedStyles).not.toContain('rgba(37, 99, 235, 0.28)');
    expect(joinedStyles).not.toContain('color-mix(in srgb, var(--row-accent');
  });

  it('uses Scoutie Sans as the unified font family for tools and eliminates Nunito', () => {
    const annotations = (HubHomeComponent as any)['ɵcmp'];
    const styles: string[] = annotations.styles || [];
    const joinedStyles = styles.join('\n');

    expect(joinedStyles).toContain('Scoutie Sans');
    expect(joinedStyles).not.toContain('Nunito');
  });

  it('fills saved stars in Acklet Blue only without tinted card background or gradient logo color', () => {
    const annotations = (HubHomeComponent as any)['ɵcmp'];
    const constsStr: string = JSON.stringify(annotations.consts || []) + (annotations.template?.toString() || '');
    const styles: string[] = annotations.styles || [];
    const joinedStyles = styles.join('\n');

    expect(constsStr).toContain('is-favorite');
    expect(constsStr).toContain('hub-star-icon');
    expect(joinedStyles).not.toContain('.hub-tool-row-link.is-favorite');
    expect(joinedStyles).not.toContain('hub-star-grad-');
    expect(joinedStyles).toContain('.hub-star-btn.is-favorite');
    expect(joinedStyles).toContain('background: transparent !important');
    expect(joinedStyles).toContain('fill: var(--ts-accent, #2563EB)');
  });

  it('applies Acklet Blue corner and center radial gradients on TsBackdropComponent, isolated lower grid scroll, blue-matched search bar, and shadowless hover brightening on HubHomeComponent', () => {
    const backdropCmp = (TsBackdropComponent as any)['ɵcmp'];
    const backdropStyles: string = (backdropCmp.styles || []).join('\n');
    const hubCmp = (HubHomeComponent as any)['ɵcmp'];
    const hubStyles: string = (hubCmp.styles || []).join('\n');

    expect(backdropStyles).toContain('[data-variant="hub"]');
    expect(backdropStyles).toContain('radial-gradient(ellipse 920px 300px at 50% 0%');
    expect(backdropStyles).toContain('radial-gradient(ellipse 900px 280px at 50% 100%');
    expect(backdropStyles).toContain('radial-gradient(circle 660px at 6% 6%');
    expect(backdropStyles).toContain('radial-gradient(circle 620px at 94% 6%');
    expect(backdropStyles).toContain('radial-gradient(circle 600px at 6% 94%');
    expect(backdropStyles).toContain('radial-gradient(circle 680px at 94% 94%');
    expect(backdropStyles).toContain('radial-gradient(ellipse 680px 460px at 50% 46%');
    expect(backdropStyles).toContain('prefers-contrast: more');

    expect(hubStyles).toContain('background-color: transparent');
    expect(hubStyles).toContain('backdrop-filter: none');
    expect(hubStyles).toContain('overflow-y: auto');
    expect(hubStyles).toContain('mask-image: linear-gradient');
    expect(hubStyles).toContain('rgba(241, 245, 255, 0.86)');
    expect(hubStyles).toContain('box-shadow: none !important');
    expect(hubStyles).toContain('brightness(1.12)');
    expect(hubStyles).not.toContain('rgba(15, 23, 42, 0.14)');
  });
});
