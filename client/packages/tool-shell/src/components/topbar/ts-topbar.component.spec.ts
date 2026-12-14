// @vitest-environment jsdom
// packages/tool-shell/src/components/topbar/ts-topbar.component.spec.ts
import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@angular/core', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    effect: vi.fn((fn: any) => {
      // Mock effect execution or noop in unit test
    }),
  };
});

import { createEnvironmentInjector, runInInjectionContext, signal, ElementRef, NgZone } from '@angular/core';
import { TsTopbarComponent } from './ts-topbar.component';
import { ToolSidebarService } from '../../services/tool-sidebar.service';
import { SidebarStateService } from '../../services/sidebar-state.service';
import { ToolSettingsService } from '../../services/tool-settings.service';
import { TsNavbarOpenInService } from '../../services/navbar-open-in.service';

describe('TsTopbarComponent - Responsive Navigation & Drawer Roles', () => {
  let component: TsTopbarComponent;
  let mockSidebarService: { toggleMobileDrawer: ReturnType<typeof vi.fn>; isMobileDrawerOpen: any };
  let mockSidebarState: any;
  let mockSettingsService: any;
  let openInService: TsNavbarOpenInService;
  let nativeElement: HTMLElement;

  beforeEach(() => {
    nativeElement = document.createElement('div');
    openInService = new TsNavbarOpenInService();
    mockSidebarService = {
      toggleMobileDrawer: vi.fn(),
      isMobileDrawerOpen: signal(false)
    };
    mockSidebarState = {
      isPinned: signal(true),
      isPeek: signal(false),
      togglePin: vi.fn()
    };
    mockSettingsService = {
      openSettings: vi.fn(),
      isSettingsOpen: signal(false)
    };

    const rootInjector = {
      get: (token: any, notFound?: any) => {
        if (token === ToolSidebarService) return mockSidebarService;
        if (token === SidebarStateService) return mockSidebarState;
        if (token === ToolSettingsService) return mockSettingsService;
        if (token === TsNavbarOpenInService) return openInService;
        if (token === ElementRef) return new ElementRef(nativeElement);
        if (token === NgZone) return { runOutsideAngular: (fn: any) => fn(), run: (fn: any) => fn() };
        return notFound;
      }
    } as any;

    const envInjector = createEnvironmentInjector([], rootInjector);
    runInInjectionContext(envInjector, () => {
      component = new TsTopbarComponent();
    });
  });

  describe('Menu & Drawer Role Assignments', () => {
    it('initializes with navigation menu closed', () => {
      expect(component.isNavMenuOpen()).toBe(false);
    });

    it('toggles navigation menu when toggleNavMenu is called', () => {
      component.toggleNavMenu();
      expect(component.isNavMenuOpen()).toBe(true);

      component.toggleNavMenu();
      expect(component.isNavMenuOpen()).toBe(false);
    });

    it('stops event propagation on toggleNavMenu', () => {
      const stopPropSpy = vi.fn();
      component.toggleNavMenu({ stopPropagation: stopPropSpy } as any);
      expect(stopPropSpy).toHaveBeenCalled();
      expect(component.isNavMenuOpen()).toBe(true);
    });

    it('closes navigation menu via closeNavMenu', () => {
      component.isNavMenuOpen.set(true);
      component.closeNavMenu();
      expect(component.isNavMenuOpen()).toBe(false);
    });

    it('delegates grid button to sidebarService.toggleMobileDrawer()', () => {
      const stopPropSpy = vi.fn();
      component.toggleToolsDrawer({ stopPropagation: stopPropSpy } as any);
      expect(stopPropSpy).toHaveBeenCalled();
      expect(mockSidebarService.toggleMobileDrawer).toHaveBeenCalledTimes(1);
    });
  });

  describe('Navigation Menu Interaction & Dismissal', () => {
    it('closes navigation menu on menu item click', () => {
      component.isNavMenuOpen.set(true);
      const event = { preventDefault: vi.fn() } as any;
      component.onNavMenuItemClick(event, 'about');
      expect(component.isNavMenuOpen()).toBe(false);
    });

    it('closes navigation menu on share click', () => {
      component.isNavMenuOpen.set(true);
      const shareSpy = vi.spyOn(component, 'shareTool').mockImplementation(() => { });
      component.onNavShareClick();
      expect(component.isNavMenuOpen()).toBe(false);
      expect(shareSpy).toHaveBeenCalled();
    });

    it('closes navigation menu on escape key', () => {
      component.isNavMenuOpen.set(true);
      component.onEscape();
      expect(component.isNavMenuOpen()).toBe(false);
    });

    it('dismisses on outside document click', () => {
      component.isNavMenuOpen.set(true);
      const outsideDiv = document.createElement('div');
      document.body.appendChild(outsideDiv);
      component.onDocumentClick({ target: outsideDiv } as any);
      expect(component.isNavMenuOpen()).toBe(false);
      document.body.removeChild(outsideDiv);
    });

    it('locks body scroll when navigation menu opens and restores when closed', () => {
      component.toggleNavMenu();
      expect(component.isNavMenuOpen()).toBe(true);
      expect(document.body.style.overflow).toBe('hidden');

      component.closeNavMenu();
      expect(component.isNavMenuOpen()).toBe(false);
      expect(document.body.style.overflow).toBe('');
    });

    it('closes navigation menu on swipe down gesture', () => {
      component.isNavMenuOpen.set(true);
      component.onTouchStart({ touches: [{ clientY: 100 }] } as any);
      component.onTouchMove({ touches: [{ clientY: 180 }] } as any);
      component.onTouchEnd({} as any);

      expect(component.isNavMenuOpen()).toBe(false);
    });
  });

  describe('Component Template & Styles Definition', () => {
    it('defines 4-circles button wired to toggleNavMenu without hamburger button in topbar', () => {
      const cmp = (TsTopbarComponent as any)['\u0275cmp'];
      expect(cmp).toBeDefined();
      const constsStr = JSON.stringify(cmp.consts);
      expect(constsStr).not.toContain('ts-mobile-menu-btn');
      expect(constsStr).toContain('ts-tools-grid-btn');
      expect(constsStr).toContain('ts-nav-panel');
      expect(constsStr).toContain('ts-nav-backdrop');
      expect(constsStr).toContain('ts-nav-theme-row');
    });

    it('computes section links without Dynamic Links in topbar nav and provides Share/Save in panel', () => {
      (component as any).tool = signal({
        name: 'QR Code Generator',
        slug: 'qr',
        about: 'About QR',
        howTo: ['Step 1'],
        faqs: [{ q: 'Q1', a: 'A1' }],
        related: ['bar-code']
      });
      const links = component.sectionLinks();
      expect(links.map(l => l.id)).toEqual(['tool', 'about', 'how-to-use', 'faq', 'related']);

      const cmp = (TsTopbarComponent as any)['\u0275cmp'];
      expect(cmp).toBeDefined();
      const constsStr = JSON.stringify(cmp.consts);
      expect(constsStr).toContain('ts-nav-panel-actions');
      expect(constsStr).toContain('ts-nav-action-row');
      expect(constsStr).toContain('ts-nav-item-text');
    });

    it('includes responsive styles for popover on desktop/tablet and bottom sheet on mobile with 44px tap targets', () => {
      const cmp = (TsTopbarComponent as any)['\u0275cmp'];
      expect(cmp).toBeDefined();
      const styles = cmp.styles?.join(' ') || '';
      expect(styles).toContain('.ts-nav-panel');
      expect(styles).toContain('@media (max-width: 767px)');
      expect(styles).toContain('min-height: 44px');
      expect(styles).toContain('border-radius: 20px 20px 0 0');
    });

    it('keeps navigation visible on medium devices (768px - 1023px) and restricts 4-circle button to small screens', () => {
      const cmp = (TsTopbarComponent as any)['\u0275cmp'];
      expect(cmp).toBeDefined();
      const styles = cmp.styles?.join(' ') || '';
      expect(styles).toContain('@media (min-width: 768px) and (max-width: 1023px)');
      expect(styles).toContain('.ts-tools-grid-btn');
      expect(styles).toContain('display: none !important');
    });

    it('keeps navbar Open in scoped to registering tools, moves under 900px, and returns focus on Escape', async () => {
      // Unregistered tools (e.g. Image Converter / Image Compressor) see null context
      expect(component.openInCtx()).toBeNull();

      // Registering tool with no selection stays disabled ("Select a file first")
      openInService.setContext({
        selectedFileName: null,
        selectedFormat: null,
        platforms: [],
        emptyNote: 'Select a file first',
        pendingConsentAppId: null,
        consentMessage: 'msg',
        onSelectPlatform: vi.fn(),
        onConfirmConsent: vi.fn(),
        onCancelConsent: vi.fn(),
        onDownloadSelected: vi.fn()
      });
      expect(component.openInCtx()?.selectedFileName).toBeNull();
      component.toggleOpenInMenu();
      expect(component.isOpenInMenuOpen()).toBe(false);

      // Selecting an output enables Open in and Escape returns focus cleanly after close duration
      openInService.setContext({
        selectedFileName: 'report.docx',
        selectedFormat: 'docx',
        platforms: [
          { id: 'gdocs', provider: 'google', label: 'Open in Google Docs', iconKey: 'google-docs', configured: false, state: 'idle', progress: 0 }
        ],
        emptyNote: null,
        pendingConsentAppId: null,
        consentMessage: 'msg',
        onSelectPlatform: vi.fn(),
        onConfirmConsent: vi.fn(),
        onCancelConsent: vi.fn(),
        onDownloadSelected: vi.fn()
      });
      const focusSpy = vi.fn();
      (component as any).openInTriggerBtn = () => ({ nativeElement: { focus: focusSpy } });
      component.toggleOpenInMenu();
      expect(component.isOpenInMenuOpen()).toBe(true);
      component.onEscape({ stopPropagation: vi.fn() } as any);
      expect(component.isOpenInMenuOpen()).toBe(false);
      expect(component.isOpenInMenuClosing()).toBe(true);
      await new Promise(r => setTimeout(r, 270));
      expect(component.isOpenInMenuClosing()).toBe(false);
      expect(focusSpy).toHaveBeenCalledTimes(1);

      const cmp = (TsTopbarComponent as any)['\u0275cmp'];
      const styles = cmp.styles?.join(' ') || '';
      expect(styles).toContain('@media (max-width: 899px)');
      expect(styles).toContain('has-openin');
      expect(styles).toContain('.ts-openin-wrapper');
      expect(styles).toContain('320ms');
      expect(styles).toContain('240ms');
    });

    it('renders larger Acklet logo only with blue hover gradient, vertical divider, and heading-style tool title without badge or tool icon', () => {
      const cmp = (TsTopbarComponent as any)['\u0275cmp'];
      const styles = cmp.styles?.join(' ') || '';
      expect(styles).toContain('width: 34px');
      expect(styles).toContain('height: 34px');
      expect(styles).toContain('font-size: 21px');
      expect(styles).toContain('.ts-breadcrumb-divider');
      expect(styles).toContain('background: transparent');
      expect(styles).toContain('font-weight: 800');
      expect(styles).not.toContain('.ts-brand-wordmark');
      expect(styles).not.toContain('.ts-tool-breadcrumb-icon');
    });
  });
});
