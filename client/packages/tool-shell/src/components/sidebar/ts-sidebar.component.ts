import { Component, input, inject, signal, computed, effect, HostListener, ElementRef, ChangeDetectionStrategy, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolRegistryItem } from '@acklet/tool-registry';
import { getToolsHubUrl, getPortalUrl, hasI18nKey } from '@acklet/shared';
import { ToolSidebarService } from '../../services/tool-sidebar.service';
import { SidebarStateService } from '../../services/sidebar-state.service';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsAnimatedIconComponent } from '../icon/ts-animated-icon.component';
import { TsAckletLogoComponent } from '../icon/ts-acklet-logo.component';
import { TsToolListComponent, FAVORITES_KEY } from './ts-tool-list.component';
import { TsSearchComponent } from '../search/ts-search.component';
import { TsTooltipDirective } from '../primitive/ts-tooltip.directive';
import { ToolSettingsService } from '../../services/tool-settings.service';
import { DrawerGestureService } from '../../services/drawer-gesture.service';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-sidebar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class.is-pinned]': 'sidebarState.isPinned()',
    '[class.is-peek]': 'sidebarState.isPeek()',
    '[class.is-hidden]': 'sidebarState.isHidden()',
    '[class.is-mobile-open]': 'sidebarService.isMobileDrawerOpen()',
    '[attr.data-mode]': 'sidebarState.mode()'
  },
  imports: [
    CommonModule,
    TsIconComponent,
    TsAnimatedIconComponent,
    TsAckletLogoComponent,
    TsToolListComponent,
    TsSearchComponent,
    TsTooltipDirective, TranslocoPipe
  ],
  template: `
    <!-- Desktop Left Sidebar (Floating / Pinned Card) -->
    <aside
      #sidebarCard
      class="ts-sidebar-card hide-mobile"
      [class.is-pinned]="sidebarState.isPinned()"
      [class.is-peek]="sidebarState.isPeek()"
      [class.is-hidden]="sidebarState.isHidden()"
      [class.is-solid]="isSolidSurface()"
      [attr.data-surface-mode]="isSolidSurface() ? 'solid' : 'glass'"
      [attr.aria-hidden]="sidebarState.isHidden()"
      [inert]="sidebarState.isHidden()"
      [style.width.px]="sidebarWidth()"
      [attr.aria-label]="i18n.t('shell.sidebar.directoryAria')"
    >
      <div class="ts-sidebar-inner">
        <!-- 1. Top Action Rows: All tools + Search tools -->
        <div class="ts-sidebar-top-actions">
          <!-- Row 1: 3x3 animated grid icon + All tools -->
          <a
            [href]="hubUrl"
            class="ts-action-row"
            [title]="i18n.t('shell.sidebar.browseAllTools')"
            [attr.aria-label]="i18n.t('shell.sidebar.browseAllTools')"
            (pointerenter)="hoveredAction.set('all-tools')"
            (pointerleave)="clearActionHover('all-tools')"
            (focus)="hoveredAction.set('all-tools')"
            (blur)="clearActionHover('all-tools')"
          >
            <ts-animated-icon
              name="grid-3x3"
              [size]="19"
              class="ts-action-row-icon"
              [active]="hoveredAction() === 'all-tools'"
            />
            <span class="ts-action-row-label">{{ i18n.t('shell.drawer.allToolsTitle') }}</span>
          </a>

          <!-- Row 2: search icon + Search tools OR Inline ts-search -->
          @if (showInlineSearch()) {
            <div class="ts-sidebar-search-container">
              <ts-search 
                #searchInput
                [value]="searchQuery()" 
                (valueChange)="searchQuery.set($event)" 
                (keydown)="onSearchKeydown($event)"
              />
            </div>
          } @else {
            <button 
              type="button" 
              class="ts-action-row ts-action-search-btn"
              (pointerenter)="hoveredAction.set('search-tools')"
              (pointerleave)="clearActionHover('search-tools')"
              (focus)="hoveredAction.set('search-tools')"
              (blur)="clearActionHover('search-tools')"
              (click)="openSearch()"
              [attr.aria-label]="i18n.t('shell.sidebar.searchTools')"
            >
              <ts-animated-icon
                name="search"
                [size]="19"
                class="ts-action-row-icon"
                [active]="hoveredAction() === 'search-tools'"
              />
              <span class="ts-action-row-label">{{ i18n.t('shell.sidebar.searchTools') }}</span>
              <kbd class="ts-search-kbd">⌘K</kbd>
            </button>
          }
        </div>

        <!-- 2. Nav Area: Scrolls Internally -->
        <div class="ts-sidebar-scroll-body">
          <ts-tool-list 
            [tools]="tools()" 
            [currentSlug]="currentSlug()" 
            [isRail]="false"
            [searchQuery]="searchQuery()"
          />

        </div>

        <!-- 3. Pinned Bottom Bar: Help (left) + Settings (right) -->
        <div class="ts-sidebar-pinned-footer">
          <a 
            [href]="portalUrl + '/community/help'" 
            class="ts-footer-btn" 
            target="_blank" 
            rel="noopener noreferrer" 
            [tsTooltip]="i18n.t('shell.sidebar.helpTooltip')"
            [attr.aria-label]="i18n.t('shell.sidebar.helpTooltip')"
            (pointerenter)="hoveredAction.set('footer-help')"
            (pointerleave)="clearActionHover('footer-help')"
            (focus)="hoveredAction.set('footer-help')"
            (blur)="clearActionHover('footer-help')"
          >
            <ts-animated-icon
              name="circle-question-mark"
              [size]="18"
              [active]="hoveredAction() === 'footer-help'"
            />
          </a>
          <button
            type="button"
            class="ts-footer-btn ts-settings-footer-btn"
            (pointerenter)="hoveredAction.set('footer-settings')"
            (pointerleave)="clearActionHover('footer-settings')"
            (focus)="hoveredAction.set('footer-settings')"
            (blur)="clearActionHover('footer-settings')"
            (click)="toggleSettings()"
            [tsTooltip]="i18n.t('shell.settings.title')"
            [attr.aria-label]="i18n.t('shell.settings.title')"
          >
            <ts-animated-icon
              name="settings"
              [size]="18"
              [active]="hoveredAction() === 'footer-settings'"
            />
          </button>
        </div>
      </div>
    </aside>

    <!-- Mobile Drawer Overlay (Sheet <1024px) -->
    @if (sidebarService.isMobileDrawerOpen()) {
      <div 
        class="ts-mobile-sheet-backdrop" 
        (click)="sidebarService.closeMobileDrawer()" 
        (keydown)="onBackdropKeydown($event)"
        (pointerdown)="onBackdropPointerDown($event)"
        (pointermove)="onBackdropPointerMove($event)"
        (pointerup)="onBackdropPointerUp($event)"
        role="dialog" 
        aria-modal="true" 
        [attr.aria-label]="i18n.t('shell.sidebar.mobileMenuAria')"
      >
        <aside 
          class="ts-mobile-sheet-panel" 
          (click)="$event.stopPropagation()"
          (pointerdown)="onPanelPointerDown($event)"
          (pointermove)="onPanelPointerMove($event)"
          (pointerup)="onPanelPointerUp($event)"
          (touchstart)="onTouchStart($event)"
          (touchmove)="onTouchMove($event)"
          (touchend)="onTouchEnd($event)"
          [style.transform]="touchTranslateX()"
        >
          <div class="ts-sheet-header">
            <a [href]="hubUrl" class="ts-brand-link" (click)="sidebarService.closeMobileDrawer()">
              <ts-acklet-logo [size]="20" class="ts-brand-mark" />
              <span class="ts-brand-wordmark">Acklet</span>
            </a>
            <button 
              type="button" 
              class="ts-sheet-close-btn"
              (click)="onCloseButtonClick($event)"
              [attr.aria-label]="i18n.t('shell.drawer.shortcutClose')"
            >
              <ts-icon name="x" [size]="18" />
            </button>
          </div>          <!-- Updated Mobile/Tablet Sidebar matching Desktop Card Design -->
          <div class="ts-sidebar-inner ts-mobile-sidebar-inner">
            <!-- 1. Top Action Rows: All tools + Search tools -->
            <div class="ts-sidebar-top-actions">
              <a
                [href]="hubUrl"
                class="ts-action-row"
                (pointerenter)="hoveredAction.set('mobile-all-tools')"
                (pointerleave)="clearActionHover('mobile-all-tools')"
                (click)="sidebarService.closeMobileDrawer()"
                [title]="i18n.t('shell.sidebar.browseAllTools')"
                [attr.aria-label]="i18n.t('shell.sidebar.browseAllTools')"
              >
                <ts-animated-icon
                  name="grid-3x3"
                  [size]="19"
                  class="ts-action-row-icon"
                  [active]="hoveredAction() === 'mobile-all-tools'"
                />
                <span class="ts-action-row-label">{{ i18n.t('shell.drawer.allToolsTitle') }}</span>
              </a>

              @if (showInlineSearch()) {
                <div class="ts-sidebar-search-container">
                  <ts-search 
                    #searchInputMobile
                    [value]="searchQuery()" 
                    (valueChange)="searchQuery.set($event)" 
                    (keydown)="onSearchKeydown($event)"
                  />
                </div>
              } @else {
                <button 
                  type="button" 
                  class="ts-action-row ts-action-search-btn"
                  (pointerenter)="hoveredAction.set('mobile-search')"
                  (pointerleave)="clearActionHover('mobile-search')"
                  (click)="openSearch()"
                  [attr.aria-label]="i18n.t('shell.sidebar.searchTools')"
                >
                  <ts-animated-icon
                    name="search"
                    [size]="19"
                    class="ts-action-row-icon"
                    [active]="hoveredAction() === 'mobile-search'"
                  />
                  <span class="ts-action-row-label">{{ i18n.t('shell.sidebar.searchTools') }}</span>
                  <kbd class="ts-search-kbd">⌘K</kbd>
                </button>
              }
            </div>

            <!-- 2. Nav Area: Scrolls Internally with same ts-tool-list -->
            <div class="ts-sidebar-scroll-body">
              <ts-tool-list 
                [tools]="tools()" 
                [currentSlug]="currentSlug()" 
                [isRail]="false"
                [searchQuery]="searchQuery()"
              />
            </div>

            <!-- 3. Pinned Bottom Bar: Help (left) + Settings (right) -->
            <div class="ts-sidebar-pinned-footer">
              <a 
                [href]="portalUrl + '/community/help'" 
                class="ts-footer-btn" 
                target="_blank" 
                rel="noopener noreferrer" 
                [tsTooltip]="i18n.t('shell.sidebar.helpTooltip')"
                [attr.aria-label]="i18n.t('shell.sidebar.helpTooltip')"
                (click)="onHelpClick($event)"
              >
                <ts-animated-icon name="circle-question-mark" [size]="18" />
              </a>
              <button
                type="button"
                class="ts-footer-btn ts-settings-footer-btn"
                (click)="onSettingsClick($event)"
                [tsTooltip]="i18n.t('shell.settings.title')"
                [attr.aria-label]="i18n.t('shell.settings.title')"
              >
                <ts-animated-icon name="settings" [size]="18" />
              </button>
            </div>
          </div>
        </aside>
      </div>
    }
  `,
  styles: [`
    :host {
      display: block;
      height: 100%;
      min-height: 0;
      position: absolute;
      inset-inline-start: 0;
      top: 0;
      bottom: 0;
      width: var(--sidebar-width, 272px);
      z-index: 50;
      pointer-events: none;
      transition: width 240ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    :host(.is-pinned) {
      position: relative;
      inset-inline-start: auto;
      top: auto;
      bottom: auto;
      width: 100%;
      z-index: 10;
      pointer-events: auto;
    }

    :host(.is-peek) {
      pointer-events: auto;
      z-index: 950 !important;
    }

    :host(.is-mobile-open) {
      pointer-events: auto !important;
    }

    .ts-sidebar-card {
      position: relative;
      height: 100%;
      width: 100%;
      /* Glass card: gradient fill, blur, edge ring, shadow */
      background: linear-gradient(
        180deg,
        color-mix(in srgb, var(--ts-glass, #F0F3FF) var(--ts-a1-pct, calc(var(--ts-a1, .52) * 100%)), transparent),
        color-mix(in srgb, var(--ts-glass, #F0F3FF) var(--ts-a2-pct, calc(var(--ts-a2, .34) * 100%)), transparent)
      );
      -webkit-backdrop-filter: var(--ts-blur, blur(5px) saturate(160%));
      backdrop-filter: var(--ts-blur, blur(5px) saturate(160%));
      border-radius: var(--shell-radius, 20px);
      box-shadow: var(--ts-edge), var(--ts-shadow);
      border: none;
      overflow: hidden;
      flex-shrink: 0;
      box-sizing: border-box;
      min-width: 0;
      min-height: 0;
      user-select: none;
      z-index: var(--ts-z-chrome, 10);
      transform: translateZ(0);
      transition: transform 240ms cubic-bezier(0.16, 1, 0.3, 1),
                  opacity 240ms ease-out,
                  box-shadow 240ms ease,
                  background var(--ts-dur-hover, 220ms) var(--ts-ease);
    }

    :host(.is-hidden) .ts-sidebar-card {
      transform: translateX(calc(-100% - 24px));
      opacity: 0;
      pointer-events: none;
    }

    :host(.is-peek) .ts-sidebar-card {
      transform: translateX(0);
      opacity: 1;
      pointer-events: auto;
      box-shadow: var(--ts-edge), 0 20px 48px -12px rgba(0, 0, 0, 0.5), var(--ts-shadow);
    }

    :host(.is-pinned) .ts-sidebar-card {
      transform: none;
      opacity: 1;
      pointer-events: auto;
      box-shadow: var(--ts-edge), var(--ts-shadow);
    }

    /* Smart Solid Accent-Tinted Surface: activates automatically when peek floats over images, canvases, or low-contrast content */
    .ts-sidebar-card.is-solid {
      background: color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 6%, var(--ts-glass, #F0F3FF));
      -webkit-backdrop-filter: none;
      backdrop-filter: none;
      border: 1px solid color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 20%, transparent);
      box-shadow: 0 22px 52px -12px color-mix(in srgb, var(--tool-accent, var(--accent, #2563EB)) 22%, rgba(15, 23, 42, 0.32)),
                  var(--ts-edge);
    }

    :host-context([data-theme="dark"]) .ts-sidebar-card.is-solid {
      background: color-mix(in srgb, var(--tool-accent, var(--accent, #3B82F6)) 12%, #0F172A);
      border-color: color-mix(in srgb, var(--tool-accent, var(--accent, #3B82F6)) 28%, rgba(255, 255, 255, 0.1));
      box-shadow: 0 24px 56px -12px rgba(0, 0, 0, 0.65),
                  var(--ts-edge);
    }

    .ts-sidebar-card.is-solid .ts-action-row {
      color: var(--text, #0F172A);
    }

    :host-context([data-theme="dark"]) .ts-sidebar-card.is-solid .ts-action-row {
      color: var(--text, #F1F5F9);
    }

    :host(.is-peek) .ts-sidebar-top-actions {
      animation: tsStaggerIn 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
      animation-delay: 40ms;
    }
    :host(.is-peek) .ts-sidebar-scroll-body {
      animation: tsStaggerIn 220ms cubic-bezier(0.16, 1, 0.3, 1) both;
      animation-delay: 80ms;
    }
    :host(.is-peek) .ts-sidebar-pinned-footer {
      animation: tsStaggerIn 200ms cubic-bezier(0.16, 1, 0.3, 1) both;
      animation-delay: 120ms;
    }
    @keyframes tsStaggerIn {
      from {
        opacity: 0;
        transform: translateX(-8px);
      }
      to {
        opacity: 1;
        transform: translateX(0);
      }
    }

    .ts-sidebar-inner {
      display: flex;
      flex-direction: column;
      height: 100%;
      padding: 12px;
      box-sizing: border-box;
      overflow: hidden;
      background: transparent;
    }

    /* Top Action Rows: 36px, radius 10px, padding 0 10px, icon 20px, gap 12px, text 14.5px/20px weight 400 --text-2 */
    .ts-sidebar-top-actions {
      display: flex;
      flex-direction: column;
      gap: 2px;
      background: transparent;
      flex-shrink: 0;
    }

    .ts-action-row {
      display: flex;
      align-items: center;
      gap: 12px;
      height: 36px;
      padding: 0 10px;
      border-radius: 10px;
      text-decoration: none;
      color: var(--text-2, #52525B);
      background: transparent;
      border: none;
      outline: none;
      cursor: pointer;
      box-sizing: border-box;
      user-select: none;
      transition: background-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  transform var(--ts-dur-press, 150ms) var(--ts-ease);
    }

    @media (hover: hover) {
      .ts-action-row:hover {
        background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
        color: var(--tool-accent, #2563EB) !important;
        text-decoration: none !important;
      }
      .ts-action-row:hover .ts-action-row-icon,
      .ts-action-row:hover .ts-action-row-label {
        color: var(--tool-accent, #2563EB) !important;
        text-decoration: none !important;
      }
    }

    .ts-action-row:active {
      transform: scale(0.98);
    }

    .ts-action-row:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent-strong)) !important;
      outline-offset: 1px;
    }

    :host-context([data-theme="dark"]) .ts-action-row {
      color: var(--text-2, #B3B3B8);
    }

    :host-context([data-theme="dark"]) .ts-action-row:hover {
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.14));
      color: var(--tool-accent, #60A5FA) !important;
    }

    :host-context([data-theme="dark"]) .ts-action-row:hover .ts-action-row-icon,
    :host-context([data-theme="dark"]) .ts-action-row:hover .ts-action-row-label {
      color: var(--tool-accent, #60A5FA) !important;
    }

    .ts-action-row-icon {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
      color: var(--text-3, #8E8E93);
      transition: color var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    .ts-action-row-label {
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 14.5px;
      line-height: 20px;
      font-weight: 400;
      color: inherit;
      white-space: nowrap;
      transition: opacity 200ms var(--ts-ease);
    }

    .ts-sidebar-card.is-collapsed .ts-action-row-label {
      opacity: 0;
      pointer-events: none;
    }

    .ts-sidebar-search-container {
      width: 100%;
      height: 36px;
      display: flex;
      align-items: center;
    }

    .ts-search-kbd {
      margin-left: auto;
      font-family: var(--font-mono, ui-monospace, monospace);
      font-size: 11px;
      font-weight: 500;
      line-height: 1;
      padding: 3px 6px;
      border-radius: 6px;
      background: var(--ts-kbd-bg, rgba(15, 23, 42, 0.05));
      color: var(--text-3, #8E8E93);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.08));
      box-shadow: 0 1px 0 rgba(0, 0, 0, 0.04);
      user-select: none;
      pointer-events: none;
    }

    :host-context([data-theme="dark"]) .ts-search-kbd {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.1);
      color: var(--text-3, #71717A);
    }

    /* Rail top/footer icon columns */
    .ts-rail-top-column,
    .ts-rail-footer-column {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      width: 100%;
    }

    .ts-rail-action-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: transparent;
      border: none;
      outline: none;
      color: var(--text-2, #52525B);
      cursor: pointer;
      text-decoration: none;
      transition: background-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  transform var(--ts-dur-press, 150ms) var(--ts-ease);
    }

    @media (hover: hover) {
      .ts-rail-action-btn:hover {
        background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
        color: var(--tool-accent, #2563EB) !important;
        text-decoration: none !important;
      }
    }

    .ts-rail-action-btn:active {
      transform: scale(0.98);
    }

    .ts-rail-action-btn:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent-strong)) !important;
      outline-offset: 1px;
    }

    :host-context([data-theme="dark"]) .ts-rail-action-btn {
      color: var(--text-2, #B3B3B8);
    }

    :host-context([data-theme="dark"]) .ts-rail-action-btn:hover {
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.14));
      color: var(--tool-accent, #60A5FA) !important;
    }

    .ts-sidebar-search-row {
      padding: 8px 10px;
      border-bottom: 1px solid var(--border, rgba(0, 0, 0, 0.06));
      background: transparent;
      flex-shrink: 0;
    }

    .ts-sidebar-scroll-body {
      flex: 1;
      overflow-y: auto;
      padding: 0;
      background: transparent;
      scrollbar-width: none;
      -ms-overflow-style: none;
      display: flex;
      flex-direction: column;
    }

    .ts-sidebar-scroll-body::-webkit-scrollbar {
      display: none;
    }

    .ts-sidebar-details-container {
      margin-top: 16px;
      padding: 0 4px 12px;
      width: 100%;
      box-sizing: border-box;
    }

    .ts-sidebar-details-container ::ng-deep .ts-details-panel {
      padding: 14px 16px;
      border-radius: 14px;
      background: rgba(15, 23, 42, 0.035);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.06));
      box-shadow: none;
    }

    :host-context([data-theme="dark"]) .ts-sidebar-details-container ::ng-deep .ts-details-panel {
      background: rgba(255, 255, 255, 0.03);
      border-color: rgba(255, 255, 255, 0.08);
    }

    .ts-sidebar-pinned-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 8px 4px 0;
      border-top: 1px solid var(--ts-tree-line, rgba(15, 23, 42, 0.08));
      background: transparent;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .ts-sidebar-pinned-footer {
      border-top-color: var(--ts-tree-line, rgba(255, 255, 255, 0.08));
    }

    .ts-footer-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: transparent;
      border: none;
      outline: none;
      color: var(--text-2, #52525B);
      cursor: pointer;
      text-decoration: none;
      pointer-events: auto !important;
      transition: background-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  transform var(--ts-dur-press, 150ms) var(--ts-ease);
    }

    @media (hover: hover) {
      .ts-footer-btn:hover {
        background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
        color: var(--tool-accent, #2563EB) !important;
        text-decoration: none !important;
      }
    }

    .ts-footer-btn:active {
      transform: scale(0.98);
    }

    .ts-footer-btn:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent-strong)) !important;
      outline-offset: 1px;
    }

    :host-context([data-theme="dark"]) .ts-footer-btn {
      color: var(--text-2, #B3B3B8);
    }

    :host-context([data-theme="dark"]) .ts-footer-btn:hover {
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.14));
      color: var(--tool-accent, #60A5FA) !important;
    }

    .ts-hover-toggle-btn.is-hover-disabled {
      color: var(--text-3, #A1A1AA);
      opacity: 0.6;
    }

    .ts-hover-toggle-btn:not(.is-hover-disabled) {
      color: var(--accent-strong, #111111);
    }

    :host-context([data-theme="dark"]) .ts-hover-toggle-btn:not(.is-hover-disabled) {
      color: var(--accent-brand, #38BDF8);
    }

    .ts-footer-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 8px;
      border-radius: 8px;
      color: var(--text-muted, #71717A);
      font-size: 13px;
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-weight: 600;
      text-decoration: none;
      transition: color 150ms ease, background-color 150ms ease;
    }

    .ts-rail-footer-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: var(--ts-radius-control, 12px);
      background: transparent;
      border: none;
      outline: none;
      color: var(--text-muted, #71717A);
      cursor: pointer;
      text-decoration: none;
      transition: background-color 150ms ease, color 150ms ease;
    }

    .ts-rail-footer-btn:hover {
      background: var(--surface-hover, #F4F4F5);
      color: var(--text, #18181B);
    }

    :host-context([data-theme="dark"]) .ts-rail-footer-btn:hover {
      background: var(--surface-hover, #1E1E22);
      color: #FFFFFF;
    }

    .ts-rail-footer-btn:focus-visible {
      outline: 2px solid var(--ts-focus-ring, #18181B) !important;
      outline-offset: 2px;
    }

    /* Mobile Offcanvas Sheet */
    .ts-mobile-sheet-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      z-index: var(--ts-z-overlay, 100);
      display: flex;
      justify-content: flex-start;
      animation: tsFadeIn 150ms ease-out;
      touch-action: pan-y;
      pointer-events: auto !important;
    }

    .ts-mobile-sheet-panel {
      width: 86vw;
      max-width: 320px;
      height: calc(100% - 20px);
      margin: 10px;
      border-radius: var(--shell-radius, 20px);
      background: var(--bg-card, var(--card, #ffffff));
      color: var(--text, #18181b);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.12));
      display: flex;
      flex-direction: column;
      box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.25), 0 0 0 1px var(--border, rgba(0, 0, 0, 0.08));
      animation: tsSlideIn 200ms cubic-bezier(0.16, 1, 0.3, 1);
      touch-action: pan-y;
      will-change: transform;
      overflow: hidden;
      z-index: 101;
      pointer-events: auto !important;
    }

    :host-context([data-theme="dark"]) .ts-mobile-sheet-panel,
    [data-theme="dark"] .ts-mobile-sheet-panel {
      background: var(--bg-card, var(--surface-1, #18181b));
      color: var(--text, #fcfcfc);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
      box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.6), 0 0 0 1px var(--border, rgba(255, 255, 255, 0.08));
    }

    .ts-mobile-sidebar-inner {
      height: 100%;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    .ts-sheet-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 16px;
      height: 56px;
      border-bottom: 1px solid var(--border, rgba(0, 0, 0, 0.08));
    }

    .ts-brand-link {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--text, #18181B);
    }

    :host-context([data-theme="dark"]) .ts-brand-link {
      color: var(--text, #FCFCFC);
    }

    .ts-brand-wordmark {
      font-family: var(--font-heading, "Scoutie Sans", sans-serif);
      font-size: 18px;
      font-weight: 800;
      color: var(--text);
    }

    .ts-sheet-close-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 44px;
      height: 44px;
      min-width: 44px;
      min-height: 44px;
      border-radius: 10px;
      background: transparent;
      border: none;
      outline: none;
      color: var(--text-muted, #71717A);
      cursor: pointer;
      pointer-events: auto !important;
      transition: background-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  color var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    .ts-sheet-close-btn:hover {
      background: var(--surface-hover, #F4F4F5);
      color: var(--text, #18181B);
    }

    :host-context([data-theme="dark"]) .ts-sheet-close-btn:hover {
      background: var(--surface-hover, #1E1E22);
      color: #FCFCFC;
    }

    .ts-sheet-sections {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      background: var(--surface-hover, #F4F4F5);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    :host-context([data-theme="dark"]) .ts-sheet-sections {
      background: #18181B;
      border-bottom-color: var(--border, rgba(255, 255, 255, 0.08));
    }

    .ts-sheet-section-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted, #71717A);
    }

    :host-context([data-theme="dark"]) .ts-sheet-section-title {
      color: #A1A1AA;
    }

    .ts-sheet-section-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .ts-sheet-section-pill {
      display: inline-flex;
      align-items: center;
      min-height: 36px;
      padding: 4px 14px;
      border-radius: var(--ts-radius-full, 9999px);
      background: var(--surface, #FFFFFF);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      color: var(--text, #18181B);
      font-size: 13px;
      font-weight: 600;
      font-family: inherit;
      cursor: pointer;
      text-decoration: none;
      transition: background-color 150ms ease, color 150ms ease;
    }

    :host-context([data-theme="dark"]) .ts-sheet-section-pill {
      background: #202024;
      border-color: rgba(255, 255, 255, 0.1);
      color: #FCFCFC;
    }

    .ts-sheet-section-pill:hover {
      background: var(--accent-soft, #10302D);
      color: var(--accent-strong, #2DD4BF);
    }

    .ts-sheet-mobile-actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 0 16px 12px;
      border-bottom: 1px solid var(--border, rgba(0, 0, 0, 0.06));
    }

    :host-context([data-theme="dark"]) .ts-sheet-mobile-actions {
      border-bottom-color: var(--border, rgba(255, 255, 255, 0.08));
    }

    .ts-sheet-action-btn {
      display: flex;
      align-items: center;
      gap: 10px;
      height: 40px;
      padding: 0 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--surface-hover, #F4F4F5);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      color: var(--text, #18181B);
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      outline: none;
      transition: background-color 150ms ease;
    }

    :host-context([data-theme="dark"]) .ts-sheet-action-btn {
      background: #202024;
      border-color: rgba(255, 255, 255, 0.08);
      color: var(--text, #FCFCFC);
    }

    .ts-sheet-action-btn.is-favorited {
      color: #EAB308;
    }

    .ts-sheet-star-icon {
      fill: #EAB308;
      color: #EAB308;
    }

    @keyframes tsFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes tsSlideIn {
      from { transform: translateX(-100%); }
      to { transform: translateX(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      :host,
      .ts-sidebar-card,
      .ts-mobile-sheet-backdrop,
      .ts-mobile-sheet-panel,
      :host(.is-peek) .ts-sidebar-top-actions,
      :host(.is-peek) .ts-sidebar-scroll-body,
      :host(.is-peek) .ts-sidebar-pinned-footer {
        transition: none !important;
        animation: none !important;
      }
    }

    @media (max-width: 1023px) {
      :host {
        display: contents !important;
        position: static !important;
        pointer-events: auto !important;
      }
      .hide-mobile {
        display: none !important;
      }
    }
  `]
})
export class TsSidebarComponent implements OnDestroy {
  readonly tools = input.required<ToolRegistryItem[]>();
  readonly tool = input<ToolRegistryItem | null>(null);
  readonly currentSlug = input<string>('');

  readonly sidebarState = inject(SidebarStateService);
  readonly sidebarService = inject(ToolSidebarService);
  readonly settingsService = inject(ToolSettingsService);
  readonly i18n = inject(ToolI18nService);
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  readonly sidebarWidth = computed(() => this.sidebarService.width());
  readonly portalUrl = getPortalUrl();
  readonly hubUrl = getToolsHubUrl();

  /** Automatically switches peek sidebar from translucent glass to solid accent-tinted surface when over busy/low-contrast content. */
  readonly isSolidSurface = signal<boolean>(false);

  private backdropRafId: number | null = null;
  private themeObserver: MutationObserver | null = null;
  private readonly onViewportChange = (): void => {
    if (this.sidebarState.isPeek()) {
      this.scheduleBackdropCheck();
    }
  };

  toggleSettings(): void {
    this.settingsService.toggle();
  }

  readonly showInlineSearch = signal<boolean>(false);
  readonly searchQuery = signal<string>('');
  readonly copiedLink = signal<boolean>(false);
  readonly isFavorited = signal<boolean>(false);
  readonly hoveredAction = signal<string | null>(null);

  clearActionHover(key: string): void {
    if (this.hoveredAction() === key) {
      this.hoveredAction.set(null);
    }
  }

  openSearch(): void {
    this.showInlineSearch.set(true);
    setTimeout(() => {
      if (typeof document !== 'undefined') {
        const input = document.querySelector('.ts-sidebar-search-container input') as HTMLInputElement | null;
        input?.focus();
      }
    }, 50);
  }

  openSearchFromRail(): void {
    this.sidebarService.toggleCollapse();
    this.openSearch();
  }

  @HostListener('window:keydown', ['$event'])
  onWindowKeydown(event: KeyboardEvent): void {
    if ((event.metaKey || event.ctrlKey) && (event.key === 'k' || event.key === 'K')) {
      const target = event.target as HTMLElement | null;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isInput && target?.closest('.ts-sidebar-search-container')) {
        return;
      }
      event.preventDefault();
      if (this.sidebarState.isHidden()) {
        this.sidebarState.peekOpen();
      }
      this.openSearch();
    }
  }

  onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.searchQuery.set('');
      this.showInlineSearch.set(false);
    }
  }

  copyShareLink(): void {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    const url = window.location.href.split('#')[0];
    navigator.clipboard.writeText(url).then(() => {
      this.copiedLink.set(true);
      setTimeout(() => this.copiedLink.set(false), 2000);
    }).catch(() => { });
  }

  private readonly drawerGesture = inject(DrawerGestureService);

  // Touch & pointer swipe to dismiss mobile drawer (follows finger, respects thresholds)
  private readonly internalTouchTranslate = signal<string | null>(null);
  readonly touchTranslateX = computed<string | null>(() => {
    const gestureOffset = this.drawerGesture.dragTranslateX();
    if (gestureOffset !== null) {
      return `translateX(${gestureOffset}px)`;
    }
    return this.internalTouchTranslate();
  });

  private touchStartX = 0;
  private touchStartY = 0;
  private isSwiping = false;

  onCloseButtonClick(e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    this.sidebarService.closeMobileDrawer();
  }

  onSettingsClick(e: Event): void {
    e.stopPropagation();
    e.preventDefault();
    this.sidebarService.closeMobileDrawer();
    this.settingsService.open();
  }

  onHelpClick(e: MouseEvent): void {
    e.stopPropagation();
    this.sidebarService.closeMobileDrawer();
    if (typeof window !== 'undefined') {
      window.open(this.portalUrl + '/community/help', '_blank', 'noopener,noreferrer');
    }
  }

  onPanelPointerDown(e: PointerEvent): void {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this.drawerGesture.startSwipeLeft(e.clientX, e.clientY, e.target as HTMLElement);
    }
  }

  onPanelPointerMove(e: PointerEvent): void {
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && this.drawerGesture.isDragging()) {
      this.drawerGesture.moveSwipe(e.clientX, e.clientY, true);
    }
  }

  onPanelPointerUp(e: PointerEvent): void {
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && this.drawerGesture.isDragging()) {
      const action = this.drawerGesture.endSwipe(true);
      if (action === 'close') {
        this.sidebarService.closeMobileDrawer();
      }
    }
  }

  onBackdropPointerDown(e: PointerEvent): void {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      this.drawerGesture.startSwipeLeft(e.clientX, e.clientY, e.target as HTMLElement);
    }
  }

  onBackdropPointerMove(e: PointerEvent): void {
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && this.drawerGesture.isDragging()) {
      this.drawerGesture.moveSwipe(e.clientX, e.clientY, true);
    }
  }

  onBackdropPointerUp(e: PointerEvent): void {
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && this.drawerGesture.isDragging()) {
      const action = this.drawerGesture.endSwipe(true);
      if (action === 'close') {
        this.sidebarService.closeMobileDrawer();
      }
    }
  }

  onTouchStart(e: TouchEvent): void {
    if (e.touches.length !== 1) return;
    this.touchStartX = e.touches[0].clientX;
    this.touchStartY = e.touches[0].clientY;
    this.isSwiping = false;
    this.drawerGesture.startSwipeLeft(this.touchStartX, this.touchStartY, e.target as HTMLElement);
  }

  onTouchMove(e: TouchEvent): void {
    if (e.touches.length !== 1) return;
    const clientX = e.touches[0].clientX;
    const clientY = e.touches[0].clientY;
    const deltaX = clientX - this.touchStartX;
    const deltaY = clientY - this.touchStartY;

    if (deltaX < 0 && Math.abs(deltaX) > Math.abs(deltaY) * 1.05) {
      this.isSwiping = true;
      this.internalTouchTranslate.set(`translateX(${deltaX}px)`);
      this.drawerGesture.moveSwipe(clientX, clientY, true);
    }
  }

  onTouchEnd(e: TouchEvent): void {
    const currentX = e.changedTouches[0]?.clientX ?? 0;
    const deltaX = currentX - this.touchStartX;
    let shouldClose = false;

    if (this.drawerGesture.isDragging()) {
      const action = this.drawerGesture.endSwipe(true);
      if (action === 'close') {
        shouldClose = true;
      }
    }

    if (!shouldClose && (this.isSwiping || deltaX < -35)) {
      if (deltaX < -35) {
        shouldClose = true;
      }
    }

    this.internalTouchTranslate.set(null);
    this.isSwiping = false;

    if (shouldClose) {
      this.sidebarService.closeMobileDrawer();
    }
  }

  constructor() {
    effect(() => {
      this.tool();
      this.currentSlug();
      this.loadFavoriteState();
    });

    effect(() => {
      const peek = this.sidebarState.isPeek();
      if (peek) {
        this.attachBackdropListeners();
        this.scheduleBackdropCheck();
      } else {
        this.detachBackdropListeners();
        this.isSolidSurface.set(false);
      }
    });

    effect(() => {
      const open = this.sidebarService.isMobileDrawerOpen();
      this.sidebarState.setMobileOpen(open);
      if (typeof document !== 'undefined') {
        if (open) {
          document.body.style.overflow = 'hidden';
          setTimeout(() => {
            const closeBtn = document.querySelector('.ts-sheet-close-btn') as HTMLButtonElement | null;
            closeBtn?.focus();
          }, 60);
        } else {
          document.body.style.overflow = '';
        }
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', () => this.loadFavoriteState());
    }
  }

  ngOnDestroy(): void {
    this.detachBackdropListeners();
    if (typeof document !== 'undefined') {
      document.body.style.overflow = '';
    }
  }

  private attachBackdropListeners(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    window.addEventListener('resize', this.onViewportChange, { passive: true });
    document.addEventListener('scroll', this.onViewportChange, { passive: true, capture: true });
    if (!this.themeObserver && typeof MutationObserver !== 'undefined') {
      this.themeObserver = new MutationObserver(() => this.scheduleBackdropCheck());
      this.themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
  }

  private detachBackdropListeners(): void {
    if (this.backdropRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.backdropRafId);
      this.backdropRafId = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.onViewportChange);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('scroll', this.onViewportChange, { capture: true } as EventListenerOptions);
    }
    if (this.themeObserver) {
      this.themeObserver.disconnect();
      this.themeObserver = null;
    }
  }

  private scheduleBackdropCheck(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.backdropRafId !== null) return;
    const run = () => {
      this.backdropRafId = null;
      this.isSolidSurface.set(this.detectBusyOrLowContrastBackdrop());
    };
    if (typeof requestAnimationFrame === 'function') {
      this.backdropRafId = requestAnimationFrame(run);
    } else {
      run();
    }
  }

  detectBusyOrLowContrastBackdrop(): boolean {
    if (typeof document === 'undefined' || typeof window === 'undefined') return false;
    if (typeof document.elementsFromPoint !== 'function') return false;

    const host = this.hostRef.nativeElement;
    const card = host.querySelector('.ts-sidebar-card') as HTMLElement | null;
    if (!card) return false;

    const rect = card.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return false;

    // Sample while sidebar is positioned in peek layout (even if slightly animating in, use final target edge)
    const sampleLeft = Math.max(4, Math.min(window.innerWidth - 20, rect.left >= 0 ? rect.left + 8 : 8));
    const sampleRight = Math.max(sampleLeft + 16, Math.min(window.innerWidth - 8, (rect.left >= 0 ? rect.right : rect.width) - 8));
    const sampleTop = Math.max(4, rect.top + 16);
    const sampleBottom = Math.max(sampleTop + 16, Math.min(window.innerHeight - 4, rect.bottom - 16));

    const cols = 3;
    const rows = 5;
    const luminances: number[] = [];
    const isDark =
      document.documentElement.getAttribute('data-theme') === 'dark' ||
      document.body?.getAttribute('data-theme') === 'dark';

    for (let r = 0; r < rows; r++) {
      const y = sampleTop + ((sampleBottom - sampleTop) * (r + 0.5)) / rows;
      for (let c = 0; c < cols; c++) {
        const x = sampleLeft + ((sampleRight - sampleLeft) * (c + 0.5)) / cols;
        const stack = document.elementsFromPoint(x, y);
        const lum = this.evaluatePointBackdrop(stack, host, isDark);
        if (lum === 'busy') {
          return true;
        }
        if (typeof lum === 'number') {
          luminances.push(lum);
        }
      }
    }

    if (luminances.length >= 2) {
      let minL = 1;
      let maxL = 0;
      for (const l of luminances) {
        if (l < minL) minL = l;
        if (l > maxL) maxL = l;
      }
      if (maxL - minL > 0.25) return true;
      const avg = luminances.reduce((a, b) => a + b, 0) / luminances.length;
      if (!isDark && avg < 0.72) return true;
      if (isDark && avg > 0.32) return true;
    }

    return false;
  }

  private evaluatePointBackdrop(stack: Element[], sidebarHost: HTMLElement, isDark: boolean): number | 'busy' | null {
    for (const el of stack) {
      if (sidebarHost.contains(el) || el === sidebarHost) continue;
      if (!(el instanceof HTMLElement || el instanceof SVGElement)) continue;

      const tag = el.tagName.toLowerCase();
      if (tag === 'img' || tag === 'canvas' || tag === 'video' || tag === 'iframe' || tag === 'picture') {
        const r = el.getBoundingClientRect();
        if (r.width >= 64 && r.height >= 64) {
          return 'busy';
        }
        continue;
      }
      if (tag === 'svg') {
        const r = el.getBoundingClientRect();
        if (r.width >= 100 && r.height >= 100) {
          return 'busy';
        }
        continue;
      }

      if (!(el instanceof HTMLElement)) continue;
      const cs = window.getComputedStyle(el);
      if (cs.backgroundImage && cs.backgroundImage.includes('url(')) {
        return 'busy';
      }
      const parsed = parseRgba(cs.backgroundColor);
      if (parsed && parsed.a >= 0.35) {
        const lum = relativeLuminance(parsed.r, parsed.g, parsed.b);
        if (!isDark && lum < 0.72) return 'busy';
        if (isDark && lum > 0.32) return 'busy';
        return lum;
      }
    }
    return null;
  }

  private loadFavoriteState(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const slug = this.tool()?.slug || this.currentSlug();
        if (!slug) {
          this.isFavorited.set(false);
          return;
        }
        const raw = window.localStorage.getItem(FAVORITES_KEY);
        const list: string[] = raw ? JSON.parse(raw) : [];
        this.isFavorited.set(list.includes(slug));
      }
    } catch {}
  }

  toggleFavorite(): void {
    const next = !this.isFavorited();
    this.isFavorited.set(next);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const slug = this.tool()?.slug || this.currentSlug();
        if (slug) {
          const raw = window.localStorage.getItem(FAVORITES_KEY);
          let list: string[] = raw ? JSON.parse(raw) : [];
          if (next) {
            if (!list.includes(slug)) list.push(slug);
          } else {
            list = list.filter(s => s !== slug);
          }
          window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
          window.dispatchEvent(new Event('storage'));
        }
      }
    } catch {}
  }

  readonly sectionLinks = computed<{ id: string; label: string }[]>(() => {
    const t = this.tool();
    if (!t) return [];
    if (t.navLinks && t.navLinks.length > 0) {
      return t.navLinks.map(l => ({
        ...l,
        label: l.label === 'Tool' ? this.i18n.t('shell.nav.tool') : (hasI18nKey(l.label) ? this.i18n.t(l.label) : l.label),
      }));
    }
    const links = [{ id: 'tool', label: this.i18n.t('shell.nav.tool') }];
    if (t.about || t.description || t.shortDescription || (t.features && t.features.length > 0)) {
      links.push({ id: 'about', label: this.i18n.t('shell.nav.about') });
    }
    if ((t.howTo && t.howTo.length > 0) || (t.howItWorks && t.howItWorks.length > 0)) {
      links.push({ id: 'how-to-use', label: this.i18n.t('shell.nav.howToUse') });
    }
    if (t.faqs && t.faqs.length > 0) {
      links.push({ id: 'faq', label: this.i18n.t('shell.nav.faq') });
    }
    if ((t.related && t.related.length > 0) || (t.suggestedTools && t.suggestedTools.length > 0)) {
      links.push({ id: 'related', label: this.i18n.t('shell.nav.related') });
    }
    return links;
  });

  scrollToSection(event: MouseEvent, sectionId: string): void {
    event.preventDefault();
    this.sidebarService.closeMobileDrawer();

    if (typeof document === 'undefined') return;

    const performScroll = () => {
      const scrollContainer = (document.querySelector('.ts-main-scroll-container') || document.getElementById('main-content')) as HTMLElement | null;

      if (sectionId === 'tool') {
        if (scrollContainer) {
          scrollContainer.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          const toolEl = document.getElementById('tool');
          if (toolEl) {
            toolEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }
        return;
      }

      const targetEl = document.getElementById(sectionId);
      if (targetEl) {
        if (scrollContainer) {
          const containerRect = scrollContainer.getBoundingClientRect();
          const targetRect = targetEl.getBoundingClientRect();
          const scrollOffset = targetRect.top - containerRect.top + scrollContainer.scrollTop;
          scrollContainer.scrollTo({
            top: Math.max(0, scrollOffset - 24),
            behavior: 'smooth'
          });
        } else {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      } else {
        setTimeout(() => {
          const retryEl = document.getElementById(sectionId);
          if (retryEl && scrollContainer) {
            const containerRect = scrollContainer.getBoundingClientRect();
            const targetRect = retryEl.getBoundingClientRect();
            const scrollOffset = targetRect.top - containerRect.top + scrollContainer.scrollTop;
            scrollContainer.scrollTo({
              top: Math.max(0, scrollOffset - 24),
              behavior: 'smooth'
            });
          }
        }, 100);
      }
    };

    setTimeout(performScroll, 50);
  }


  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.sidebarService.isMobileDrawerOpen()) {
      this.sidebarService.closeMobileDrawer();
    }
    if (this.sidebarState.isPeek()) {
      this.sidebarState.peekClose();
    }
  }

  onBackdropKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.sidebarService.closeMobileDrawer();
    }
  }
}

export function parseRgba(color: string): { r: number; g: number; b: number; a: number } | null {
  if (!color || color === 'transparent') return null;
  const match = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (!match) return null;
  return {
    r: Number(match[1]),
    g: Number(match[2]),
    b: Number(match[3]),
    a: match[4] !== undefined ? Number(match[4]) : 1,
  };
}

export function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}
