// @vitest-environment jsdom
// apps/tool-file-converter/src/motion-token-timing.spec.ts
import '@angular/compiler';
import { describe, it, expect, vi } from 'vitest';

vi.mock('@angular/core', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    effect: vi.fn(() => {})
  };
});

import { createEnvironmentInjector, runInInjectionContext, ElementRef, NgZone, ChangeDetectorRef, signal } from '@angular/core';
import { of } from 'rxjs';
import * as fs from 'fs';
import * as path from 'path';

import {
  TsTopbarComponent,
  TsNavbarOpenInService,
  ToolSidebarService,
  SidebarStateService,
  ToolSettingsService,
  ToolThemeProviderService,
  ToolCapsuleService,
  PerfFlagsService,
  ToolThemeService,
  ToolLayoutComponent
} from '../../../packages/tool-shell/src';
import { FileListComponent } from './components/document-converter/file-list.component';
import { ConversionSettingsComponent } from './components/document-converter/conversion-settings.component';
import { FileConverterComponent } from './converter.component';
import { ConverterApiService } from './converter.service';
import { BrowserConverterService } from './services/browser-converter.service';

describe('Phase 4 Motion Token & Timing Verification (<= 20ms tolerance)', () => {
  const OPEN_MS = 320;
  const CLOSE_MS = 240;
  const TOLERANCE_MS = 20;

  it('defines one canonical motion token across motion.css, tokens.css, topbar, shell, and all File Converter dropdowns/modals', () => {
    const motionCss = fs.readFileSync(path.resolve(__dirname, '../../../packages/tool-shell/src/styles/motion.css'), 'utf-8');
    const tokensCss = fs.readFileSync(path.resolve(__dirname, '../../../packages/tool-shell/src/styles/tokens.css'), 'utf-8');
    const converterCss = fs.readFileSync(path.resolve(__dirname, 'converter.component.css'), 'utf-8');
    const topbarTs = fs.readFileSync(path.resolve(__dirname, '../../../packages/tool-shell/src/components/topbar/ts-topbar.component.ts'), 'utf-8');
    const shellTs = fs.readFileSync(path.resolve(__dirname, '../../../packages/tool-shell/src/components/shell/ts-shell.component.ts'), 'utf-8');
    const fileListTs = fs.readFileSync(path.resolve(__dirname, 'components/document-converter/file-list.component.ts'), 'utf-8');
    const convSettingsTs = fs.readFileSync(path.resolve(__dirname, 'components/document-converter/conversion-settings.component.ts'), 'utf-8');
    const customizeTs = fs.readFileSync(path.resolve(__dirname, 'components/document-converter/customize-modal.component.ts'), 'utf-8');

    // Canonical tokens
    for (const css of [motionCss, tokensCss]) {
      expect(css).toContain('--ts-motion-open-dur: 320ms');
      expect(css).toContain('--ts-motion-open-ease: cubic-bezier(0.2, 0.8, 0.2, 1)');
      expect(css).toContain('--ts-motion-close-dur: 240ms');
      expect(css).toContain('--ts-motion-close-ease: cubic-bezier(0.4, 0, 0.2, 1)');
      expect(css).toContain('--ts-motion-stagger: 20ms');
      expect(css).toContain('--ts-motion-chevron-dur: 240ms');
    }

    // Reduced motion completes opacity under 100ms (80ms) with no movement (transform: none)
    expect(motionCss).toContain('--ts-motion-open-dur: 80ms');
    expect(motionCss).toContain('--ts-motion-close-dur: 80ms');
    expect(motionCss).toContain('transform: none !important');

    // Dropdowns use scale(0.96) translateY(6px) <-> scale(1) translateY(0) + 20ms stagger capped at 8 + 240ms chevron
    for (const src of [converterCss, fileListTs, convSettingsTs, topbarTs]) {
      expect(src).toContain('320ms');
      expect(src).toContain('cubic-bezier(0.2, 0.8, 0.2, 1)');
      expect(src).toContain('240ms');
      expect(src).toContain('cubic-bezier(0.4, 0, 0.2, 1)');
      expect(src).toContain('scale(0.96) translateY(6px)');
      expect(src).toContain('scale(1) translateY(0)');
      expect(src).toContain('rotate(180deg)');
    }

    // Capped stagger at first 8 items
    expect(fileListTs).toContain('idx < 8 ? idx : 7');
    expect(convSettingsTs).toContain('idx < 8 ? idx : 7');
    expect(topbarTs).toContain('idx < 8 ? idx : 7');

    // Modals use translateY(16px) -> 0 (no container size animation)
    for (const modalSrc of [converterCss, customizeTs, convSettingsTs]) {
      expect(modalSrc).toContain('translateY(16px)');
    }

    // Header tab switch uses 320ms cubic-bezier(0.2, 0.8, 0.2, 1) and horizontal 8px slide + opacity
    expect(shellTs).toContain('translateX(8px)');
    expect(shellTs).toContain('320ms');
    expect(shellTs).toContain('cubic-bezier(0.2, 0.8, 0.2, 1)');
    expect(topbarTs).toContain('.ts-nav-active-pill');
  });

  it('measures real close/transition timings for Add Files, Convert to, Navbar Open in, Preview Modal, and Header Tab switch', async () => {
    const results: Array<{ control: string; phase: 'open' | 'close'; tokenMs: number; measuredMs: number }> = [];

    const waitUntil = (pred: () => boolean, timeoutMs = 1000): Promise<number> => {
      const start = performance.now();
      return new Promise((resolve, reject) => {
        const tick = () => {
          if (pred()) {
            resolve(performance.now() - start);
            return;
          }
          if (performance.now() - start > timeoutMs) {
            reject(new Error('Timed out waiting for transition completion'));
            return;
          }
          setTimeout(tick, 4);
        };
        tick();
      });
    };

    // 1. Add Files menu (FileListComponent) close duration == 240ms
    const basicEnv = createEnvironmentInjector([], {
      get: (token: any, nf?: any) => {
        if (token === ElementRef) return new ElementRef(document.createElement('div'));
        if (token === NgZone) return { runOutsideAngular: (fn: any) => fn(), run: (fn: any) => fn() };
        if (token === ChangeDetectorRef) return { markForCheck: () => {}, detectChanges: () => {} };
        return nf;
      }
    } as any);
    const fileList = runInInjectionContext(basicEnv, () => new FileListComponent());
    fileList.toggleAddMenu({ stopPropagation: () => {} } as any);
    expect(fileList.isAddMenuOpen()).toBe(true);
    fileList.closeAddMenu();
    expect(fileList.isAddMenuClosing()).toBe(true);
    const addFilesCloseMs = await waitUntil(() => !fileList.isAddMenuClosing());
    results.push({ control: 'Add Files menu', phase: 'close', tokenMs: CLOSE_MS, measuredMs: addFilesCloseMs });

    // 2. Convert to dropdown (ConversionSettingsComponent) close duration == 240ms
    const convSettings = runInInjectionContext(basicEnv, () => new ConversionSettingsComponent());
    convSettings.toggleDropdown('file-1', { stopPropagation: () => {} } as any);
    expect(convSettings.openDropdownId()).toBe('file-1');
    convSettings.closeDropdown();
    expect(convSettings.closingDropdownId()).toBe('file-1');
    const convertToCloseMs = await waitUntil(() => convSettings.closingDropdownId() === null);
    results.push({ control: 'Convert to dropdown', phase: 'close', tokenMs: CLOSE_MS, measuredMs: convertToCloseMs });

    // 3. Navbar Open in menu (TsTopbarComponent) close duration == 240ms
    const openInSvc = new TsNavbarOpenInService();
    openInSvc.setContext({
      selectedFileName: 'report.docx',
      selectedFormat: 'docx',
      platforms: [],
      emptyNote: null,
      pendingConsentAppId: null,
      consentMessage: '',
      onSelectPlatform: () => {},
      onConfirmConsent: () => {},
      onCancelConsent: () => {},
      onDownloadSelected: () => {}
    });
    const topbarEnv = createEnvironmentInjector([], {
      get: (token: any, nf?: any) => {
        if (token === ToolSidebarService) return { isMobileDrawerOpen: signal(false), toggleMobileDrawer: () => {} };
        if (token === SidebarStateService) return { isPinned: signal(true), isPeek: signal(false) };
        if (token === ToolSettingsService) return { isSettingsOpen: signal(false) };
        if (token === TsNavbarOpenInService) return openInSvc;
        if (token === ElementRef) return new ElementRef(document.createElement('div'));
        if (token === NgZone) return { runOutsideAngular: (fn: any) => fn(), run: (fn: any) => fn() };
        return nf;
      }
    } as any);
    const topbar = runInInjectionContext(topbarEnv, () => new TsTopbarComponent());
    topbar.openOpenInMenu();
    expect(topbar.isOpenInMenuOpen()).toBe(true);
    topbar.closeOpenInMenu(false);
    expect(topbar.isOpenInMenuClosing()).toBe(true);
    const navbarOpenInCloseMs = await waitUntil(() => !topbar.isOpenInMenuClosing());
    results.push({ control: 'Navbar Open in menu', phase: 'close', tokenMs: CLOSE_MS, measuredMs: navbarOpenInCloseMs });

    // 4. Preview Modal (FileConverterComponent) close duration == 240ms
    const fcEnv = createEnvironmentInjector([], {
      get: (token: any, nf?: any) => {
        if (token === ConverterApiService) {
          return {
            getCapabilities: () => of([]),
            validatePageRange: () => ({ valid: true }),
            getPlatformStatus: () => of({ google: { configured: false, connected: false }, microsoft: { configured: false, connected: false } })
          };
        }
        if (token === BrowserConverterService) return { isBrowserPair: () => false };
        if (token === TsNavbarOpenInService) return new TsNavbarOpenInService();
        return nf;
      }
    } as any);
    const converter = runInInjectionContext(fcEnv, () => new FileConverterComponent());
    (converter.files as any).set([{
      fileId: 'm1',
      originalFileName: 'sample.txt',
      sanitizedFileName: 'sample.txt',
      sourceFormat: 'md',
      targetFormat: 'txt',
      sizeBytes: 120,
      status: 'ready',
      progress: 100
    }]);
    converter.openPreview('m1');
    converter.closePreview();
    expect(converter.isClosingPreview()).toBe(true);
    const previewCloseMs = await waitUntil(() => !converter.isClosingPreview() && converter.previewingFile() === null);
    results.push({ control: 'Preview modal', phase: 'close', tokenMs: CLOSE_MS, measuredMs: previewCloseMs });

    // 5. Header Tab Switch (ToolLayoutComponent) duration == 320ms
    const shellEnv = createEnvironmentInjector([], {
      get: (token: any, nf?: any) => {
        if (token === ToolSidebarService) return { width: signal(272) };
        if (token === SidebarStateService) return { isPinned: signal(true), isPeek: signal(false), canHover: signal(true), isHoverEnabled: signal(true) };
        if (token === ToolThemeService) return { effectiveTheme: signal('light'), currentAccent: signal('blue'), currentBackground: signal('auto') };
        if (token === ToolThemeProviderService) return { resolveThemeTokens: () => ({}), toStyleString: () => '' };
        if (token === ToolCapsuleService) return { playToolReveal: () => {} };
        if (token === PerfFlagsService) return {};
        if (token === NgZone) return { runOutsideAngular: (fn: any) => fn(), run: (fn: any) => fn() };
        return nf;
      }
    } as any);
    const shell = runInInjectionContext(shellEnv, () => new ToolLayoutComponent());
    shell.onTabChange('about');
    await waitUntil(() => shell.isTabSwitching());
    const tabSwitchMs = await waitUntil(() => !shell.isTabSwitching());
    results.push({ control: 'Header tab switch', phase: 'open', tokenMs: OPEN_MS, measuredMs: tabSwitchMs });

    for (const r of results) {
      const diff = Math.abs(r.measuredMs - r.tokenMs);
      console.info(`[MOTION_TIMING] ${r.control} (${r.phase}): measured=${r.measuredMs.toFixed(1)}ms token=${r.tokenMs}ms diff=${diff.toFixed(1)}ms`);
      expect(diff, `${r.control} (${r.phase}) measured ${r.measuredMs.toFixed(1)}ms vs token ${r.tokenMs}ms`).toBeLessThanOrEqual(TOLERANCE_MS);
    }
  });
});
