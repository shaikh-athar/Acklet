// @vitest-environment jsdom
// packages/tool-shell/src/components/topbar/ts-topbar.component.spec.ts
import '@angular/compiler';
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@angular/core', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    effect: vi.fn((_fn: any) => {}),
  };
});

import {
  createEnvironmentInjector,
  runInInjectionContext,
  signal,
  ElementRef,
  NgZone,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { TsAnimatedIconComponent } from '../icon/ts-animated-icon.component';
import { TsThemeToggleComponent } from '../theme/ts-theme-toggle.component';
import { TsSidebarComponent } from '../sidebar/ts-sidebar.component';
import { TsToolListComponent } from '../sidebar/ts-tool-list.component';
import { ToolThemeService } from '../../services/tool-theme.service';
import { TsTopbarComponent } from './ts-topbar.component';
import { TsHeaderUtilityBarComponent } from './ts-header-utility-bar.component';
import { TsProfileMenuComponent } from './ts-profile-menu.component';
import { TsSecondaryDrawerComponent } from './ts-secondary-drawer.component';
import { SECONDARY_DRAWER_ITEMS } from './ts-secondary-drawer.config';
import { ToolAuthService } from '../../services/tool-auth.service';
import { ToolSidebarService } from '../../services/tool-sidebar.service';
import { SidebarStateService } from '../../services/sidebar-state.service';
import { ToolSettingsService } from '../../services/tool-settings.service';
import { TsNavbarOpenInService } from '../../services/navbar-open-in.service';

describe('TsTopbarComponent & Header Auth / Drawer Architecture', () => {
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
      isMobileDrawerOpen: signal(false),
    };
    mockSidebarState = {
      isPinned: signal(true),
      isPeek: signal(false),
      togglePin: vi.fn(),
    };
    mockSettingsService = {
      openSettings: vi.fn(),
      isSettingsOpen: signal(false),
    };

    const rootInjector = {
      get: (token: any, notFound?: any) => {
        if (token === ToolSidebarService) return mockSidebarService;
        if (token === SidebarStateService) return mockSidebarState;
        if (token === ToolSettingsService) return mockSettingsService;
        if (token === TsNavbarOpenInService) return openInService;
        if (token === ElementRef) return new ElementRef(nativeElement);
        if (token === DOCUMENT) return document;
        if (token === NgZone) return { runOutsideAngular: (fn: any) => fn(), run: (fn: any) => fn() };
        return notFound;
      },
    } as any;

    const envInjector = createEnvironmentInjector(
      [{ provide: DOCUMENT, useValue: document }, ToolI18nService],
      rootInjector
    );
    runInInjectionContext(envInjector, () => {
      component = new TsTopbarComponent();
    });
  });

  describe('Header Layout & Utility Bar Integration', () => {
    it('replaces standalone header Share and Save buttons with TsHeaderUtilityBarComponent', () => {
      const cmp = (TsTopbarComponent as any)['\u0275cmp'];
      expect(cmp).toBeDefined();
      const constsStr = JSON.stringify(cmp.consts);
      const deps = typeof cmp.dependencies === 'function' ? cmp.dependencies() : (cmp.dependencies || []);
      expect(deps).toContain(TsHeaderUtilityBarComponent);
      expect(constsStr).not.toContain('ts-save-btn');
      expect(constsStr).not.toContain('ts-nav-panel');
      expect(constsStr).not.toContain('ts-tools-grid-btn');
    });

    it('keeps Theme toggle directly visible alongside Sign in / Avatar and Menu buttons inside utility bar', () => {
      const cmp = (TsHeaderUtilityBarComponent as any)['\u0275cmp'];
      expect(cmp).toBeDefined();
      const constsStr = JSON.stringify(cmp.consts);
      const deps = typeof cmp.dependencies === 'function' ? cmp.dependencies() : (cmp.dependencies || []);
      expect(deps).toContain(TsThemeToggleComponent);
      expect(deps).toContain(TsProfileMenuComponent);
      expect(deps).toContain(TsAnimatedIconComponent);
      expect(constsStr).toContain('ts-signin-btn');
      expect(constsStr).toContain('ts-menu-btn');
      expect(cmp.styles?.join(' ') || '').toContain('.ts-signin-btn');
      expect(constsStr).not.toContain('ts-google-mark');
      expect(constsStr).not.toContain('ts-menu-label');
      expect(constsStr).toContain('aria-haspopup');
      expect(constsStr).toContain('dialog');

      const styles = cmp.styles?.join(' ') || '';
      expect(styles).toContain('background: #2563EB');
      expect(styles).toContain('background: transparent !important');
      expect(styles).toContain('border: none !important');
      expect(styles).toContain('color: var(--accent, #2563EB)');
    });
  });

  describe('Profile Menu Accessibility & Behavior', () => {
    function createProfileComponent(user: any): {
      profileCmp: TsProfileMenuComponent;
      auth: ToolAuthService;
    } {
      const auth = new ToolAuthService();
      auth.user.set(user);
      const hostEl = new ElementRef(document.createElement('div'));
      const rootInjector = {
        get: (token: any, notFound?: any) => {
          if (token === ToolAuthService) return auth;
          if (token === ElementRef) return hostEl;
          return notFound;
        },
      } as any;
      const envInjector = createEnvironmentInjector([ToolI18nService], rootInjector);
      let profileCmp!: TsProfileMenuComponent;
      runInInjectionContext(envInjector, () => {
        profileCmp = new TsProfileMenuComponent();
      });
      return { profileCmp, auth };
    }

    it('defines accessible avatar button, truncated name/email tooltips, and zero duplicated drawer items other than Saved tools', () => {
      const cmp = (TsProfileMenuComponent as any)['\u0275cmp'];
      const constsStr = JSON.stringify(cmp.consts);
      expect(constsStr).toContain('ts-avatar-btn');
      expect(constsStr).toContain('ts-profile-popover');
      expect(constsStr).toContain('aria-haspopup');
      expect(constsStr).toContain('menu');
      expect(constsStr).not.toContain('Languages');
      expect(constsStr).not.toContain('Suggested tools');
      expect(constsStr).not.toContain('Get help');
      expect(constsStr).not.toContain('Share');
    });

    it('opens shared Saved tools view from profile menu and supports Arrow/Escape keyboard navigation', () => {
      const { profileCmp, auth } = createProfileComponent({
        id: 'u-1',
        email: 'dev@acklet.com',
        displayName: 'Dev User',
        provider: 'google',
      });

      const avatarFocusSpy = vi.fn();
      (profileCmp as any).avatarBtn = () => ({ nativeElement: { focus: avatarFocusSpy } });
      const itemFocusSpies = [vi.fn(), vi.fn(), vi.fn()];
      const fakeItems = itemFocusSpies.map((focus) => ({ nativeElement: { focus } }));
      (profileCmp as any).menuItems = () => fakeItems;

      profileCmp.toggleMenu();
      expect(profileCmp.menuOpen()).toBe(true);

      profileCmp.onMenuKeydown(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
      expect(itemFocusSpies[0]).toHaveBeenCalledTimes(1);

      profileCmp.onMenuKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(profileCmp.menuOpen()).toBe(false);

      profileCmp.onOpenSavedTools();
      expect(auth.drawerOpen()).toBe(true);
      expect(auth.activeDrawerPanel()).toBe('saved');

      profileCmp.onOpenProfileInfo();
      expect(auth.drawerOpen()).toBe(false);
      expect(auth.profileModalOpen()).toBe(true);
    });
  });

  describe('Data-Driven Secondary Drawer', () => {
    it('renders drawer entries strictly from SECONDARY_DRAWER_ITEMS config array', () => {
      expect(SECONDARY_DRAWER_ITEMS.map((item) => item.label)).toEqual([
        'Saved tools',
        'Share',
        'Languages',
        'Feedback',
        'Get help',
        'All tools',
      ]);

      const cmp = (TsSecondaryDrawerComponent as any)['\u0275cmp'];
      const styles = cmp.styles?.join(' ') || '';
      const constsStr = JSON.stringify(cmp.consts || []);
      expect(styles).toContain('.ts-bento-popover');
      expect(styles).toContain('.ts-bento-grid');
      expect(styles).toContain('.ts-mobile-only-scrim');
      expect(styles).toContain('.ts-more-tools-btn');
      expect(styles).toContain('.ts-quick-pin-btn.is-saved');
      expect(styles).toContain('.ts-drawer-help-list');
      expect(styles).not.toContain('.ts-subpanel-back-btn');
      expect(constsStr).not.toContain('ts-subpanel-back-btn');
      expect(constsStr).not.toContain('savedLocalNote');
      expect(constsStr).not.toContain('languagesNote');
      expect(constsStr).not.toContain('openCue');
      expect(styles).toContain('tsPopoverOut');
      expect(styles).toContain('tsStageFadeIn');
      expect(styles).toContain('background: transparent !important');
      expect(styles).toContain('@media (max-width: 767px)');
      expect(styles).toContain('@media (prefers-reduced-motion: reduce)');
    });

    it('freezes the active sub-panel (e.g. Languages) during close animation instead of flashing back to root More', async () => {
      const auth = new ToolAuthService();
      const injector = createEnvironmentInjector(
        [
          { provide: DOCUMENT, useValue: document },
          { provide: ToolAuthService, useValue: auth },
          ToolI18nService,
        ],
        { get: (_t: any, notFound?: any) => notFound } as any
      );

      let drawer!: TsSecondaryDrawerComponent;
      runInInjectionContext(injector, () => {
        drawer = new TsSecondaryDrawerComponent();
      });

      auth.openDrawer(null);
      drawer.openSubPanel('languages');
      expect(drawer.effectivePanel()).toBe('languages');

      drawer.closeDrawer();
      expect(auth.drawerOpen()).toBe(false);
      expect(drawer.isClosing()).toBe(true);
      expect(drawer.shouldRenderPopover()).toBe(true);
      expect(drawer.effectivePanel()).toBe('languages');

      await new Promise((r) => setTimeout(r, 200));
      expect(drawer.isClosing()).toBe(false);
      expect(drawer.shouldRenderPopover()).toBe(false);
      expect(drawer.closingPanel()).toBeNull();
    });

    it('wires animated SunMedium/Moon theme toggle and unique animated category + Grid3x3 icons in sidebar', () => {
      const themeCmp = (TsThemeToggleComponent as any)['\u0275cmp'];
      const themeDeps = typeof themeCmp.dependencies === 'function' ? themeCmp.dependencies() : (themeCmp.dependencies || []);
      expect(themeDeps).toContain(TsAnimatedIconComponent);
      expect(JSON.stringify(themeCmp.consts)).toContain('sun-medium');
      expect(JSON.stringify(themeCmp.consts)).toContain('moon');

      const sidebarCmp = (TsSidebarComponent as any)['\u0275cmp'];
      const sidebarDeps = typeof sidebarCmp.dependencies === 'function' ? sidebarCmp.dependencies() : (sidebarCmp.dependencies || []);
      expect(sidebarDeps).toContain(TsAnimatedIconComponent);
      expect(JSON.stringify(sidebarCmp.consts)).toContain('grid-3x3');

      const toolListProto = TsToolListComponent.prototype;
      const cats = [
        'Utilities',
        'Formatters',
        'Media',
        'Design',
        'Diagnostics',
        'Converters',
        'Links/Web',
        'Documents',
        'Images',
        'Developer',
        'Security',
        'Calculators',
        'AI',
      ];
      const icons = cats.map((c) => toolListProto.categoryIcon(c));
      expect(new Set(icons).size).toBe(cats.length);
    });

    it('synchronizes html, .ts-root, and ts-backdrop themes atomically and skips overlapping ViewTransitions on rapid clicks', () => {
      const origMatchMedia = window.matchMedia;
      window.matchMedia = vi.fn().mockImplementation(() => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));

      const rootEl = document.createElement('div');
      rootEl.className = 'ts-root';
      const backdropEl = document.createElement('ts-backdrop');
      document.body.append(rootEl, backdropEl);

      const skipSpy = vi.fn();
      const startVtSpy = vi.fn((cb: () => void) => {
        cb();
        return {
          skipTransition: skipSpy,
          updateCallbackDone: Promise.resolve(),
          finished: new Promise(() => {}),
        };
      });
      (document as any).startViewTransition = startVtSpy;

      const rootInjector = {
        get: (_token: any, notFound?: any) => notFound,
      } as any;
      const envInjector = createEnvironmentInjector([ToolI18nService], rootInjector);
      let themeSvc!: ToolThemeService;
      runInInjectionContext(envInjector, () => {
        themeSvc = new ToolThemeService();
      });

      themeSvc.setTheme('dark', false);
      themeSvc.toggleTheme();
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
      expect(rootEl.getAttribute('data-theme')).toBe('light');
      expect(backdropEl.getAttribute('data-theme')).toBe('light');

      themeSvc.toggleTheme();
      expect(skipSpy).toHaveBeenCalledTimes(1);
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
      expect(rootEl.getAttribute('data-theme')).toBe('dark');
      expect(backdropEl.getAttribute('data-theme')).toBe('dark');

      rootEl.remove();
      backdropEl.remove();
      delete (document as any).startViewTransition;
      window.matchMedia = origMatchMedia;
    });
  });

  describe('Existing Navbar & Open-In Functionality Preserved', () => {
    it('computes section links without Dynamic Links in topbar nav', () => {
      (component as any).tool = signal({
        name: 'QR Code Generator',
        slug: 'qr',
        about: 'About QR',
        howTo: ['Step 1'],
        faqs: [{ q: 'Q1', a: 'A1' }],
        related: ['bar-code'],
      });
      const links = component.sectionLinks();
      expect(links.map((l) => l.id)).toEqual(['tool', 'about', 'how-to-use', 'faq', 'related']);
    });

    it('keeps navbar Open in scoped to registering tools, moves under 900px, and returns focus on Escape', async () => {
      expect(component.openInCtx()).toBeNull();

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
        onDownloadSelected: vi.fn(),
      });
      expect(component.openInCtx()?.selectedFileName).toBeNull();
      component.toggleOpenInMenu();
      expect(component.isOpenInMenuOpen()).toBe(false);

      openInService.setContext({
        selectedFileName: 'report.docx',
        selectedFormat: 'docx',
        platforms: [
          {
            id: 'gdocs',
            provider: 'google',
            label: 'Open in Google Docs',
            iconKey: 'google-docs',
            configured: false,
            state: 'idle',
            progress: 0,
          },
        ],
        emptyNote: null,
        pendingConsentAppId: null,
        consentMessage: 'msg',
        onSelectPlatform: vi.fn(),
        onConfirmConsent: vi.fn(),
        onCancelConsent: vi.fn(),
        onDownloadSelected: vi.fn(),
      });
      const focusSpy = vi.fn();
      (component as any).openInTriggerBtn = () => ({ nativeElement: { focus: focusSpy } });
      component.toggleOpenInMenu();
      expect(component.isOpenInMenuOpen()).toBe(true);
      component.onEscape({ stopPropagation: vi.fn() } as any);
      expect(component.isOpenInMenuOpen()).toBe(false);
      expect(component.isOpenInMenuClosing()).toBe(true);
      await new Promise((r) => setTimeout(r, 270));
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
      expect(styles).toContain('font-size: 23px');
      expect(styles).toContain('.ts-breadcrumb-divider');
      expect(styles).toContain('background: transparent');
      expect(styles).toContain('font-weight: 800');
      expect(styles).not.toContain('.ts-brand-wordmark');
      expect(styles).not.toContain('.ts-tool-breadcrumb-icon');
    });
  });
});
