// packages/tool-shell/src/components/topbar/ts-topbar.component.ts
import {
  Component,
  input,
  output,
  inject,
  computed,
  signal,
  OnInit,
  OnDestroy,
  ElementRef,
  viewChild,
  viewChildren,
  AfterViewInit,
  NgZone,
  ChangeDetectionStrategy,
  effect,
  HostListener
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolSidebarService } from '../../services/tool-sidebar.service';
import { SidebarStateService } from '../../services/sidebar-state.service';
import { ToolThemeService } from '../../services/tool-theme.service';
import { getToolsHubUrl, getPortalUrl } from '@acklet/shared';
import { ToolRegistryItem } from '@acklet/tool-registry';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsAckletLogoComponent } from '../icon/ts-acklet-logo.component';
import { TS_ICON_MAP } from '../icon/ts-icon-map';
import { TsNavbarOpenInService } from '../../services/navbar-open-in.service';
import { TsThemeToggleComponent } from '../theme/ts-theme-toggle.component';
import { TsTooltipDirective } from '../primitive/ts-tooltip.directive';
import { HlmKbdImports } from '../../helm/kbd';
import { FAVORITES_KEY } from '../sidebar/ts-tool-list.component';

export interface SectionNavLink {
  id: string;
  label: string;
}

@Component({
  selector: 'ts-topbar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    TsIconComponent,
    TsAckletLogoComponent,
    TsThemeToggleComponent,
    TsTooltipDirective,
    HlmKbdImports
  ],
  template: `
    <header class="ts-topbar-card" [class.has-openin]="!!openInCtx()" role="banner">
      <!-- ══════════════════════════════════════════════════════ -->
      <!-- Left Zone: Logo / Name + Current Tool Chip Breadcrumb   -->
      <!-- ══════════════════════════════════════════════════════ -->
      <div class="ts-zone-left">
        <!-- Acklet Brand Mark Link to Tools Hub (Logo only, blue gradient on hover) -->
        <a
          [href]="hubUrl"
          class="ts-brand-link"
          title="Acklet Tools Hub"
          aria-label="Acklet Tools Hub"
          (pointerenter)="brandHovered.set(true)"
          (pointerleave)="brandHovered.set(false)"
          (focusin)="brandHovered.set(true)"
          (focusout)="brandHovered.set(false)"
        >
          <ts-acklet-logo [size]="34" [active]="brandHovered()" class="ts-brand-mark" />
        </a>

        <!-- Current Tool Heading Title (typography matched to tool header, hairline divider) -->
        @if (tool(); as currentTool) {
          <span class="ts-breadcrumb-divider" aria-hidden="true"></span>
          @if (subTool()) {
            <a
              [href]="parentToolUrl() || (portalUrl + '/' + currentTool.slug)"
              class="ts-tool-chip ts-tool-chip-link"
              [attr.aria-label]="'Parent tool: ' + (currentTool.breadcrumbLabel || currentTool.sidebarLabel || currentTool.name)"
            >
              <span class="ts-tool-chip-name">{{ currentTool.breadcrumbLabel || currentTool.sidebarLabel || currentTool.name }}</span>
            </a>
            <ts-icon name="chevron-right" [size]="15" class="ts-subtool-chevron" />
            <div
              class="ts-tool-chip ts-subtool-chip"
              [attr.aria-label]="'Current sub-tool: ' + subTool()"
            >
              <span class="ts-tool-chip-name">{{ subTool() }}</span>
            </div>
          } @else {
            <div
              class="ts-tool-chip"
              [attr.aria-label]="'Current tool: ' + (currentTool.breadcrumbLabel || currentTool.sidebarLabel || currentTool.name)"
            >
              <span class="ts-tool-chip-name">{{ currentTool.breadcrumbLabel || currentTool.sidebarLabel || currentTool.name }}</span>
            </div>
          }
        }
      </div>

      <!-- ══════════════════════════════════════════════════════ -->
      <!-- Center Zone: Tool Section Anchor Links + Scroll Spy   -->
      <!-- ══════════════════════════════════════════════════════ -->
      <nav class="ts-zone-center" aria-label="Tool sections">
        @if (sectionLinks().length > 0) {
          <div class="ts-nav-links-track" #navTrack>
            <!-- Sliding Active Pill Indicator -->
            <div 
              class="ts-nav-active-pill" 
              [class.is-ready]="isIndicatorReady()"
              [style.transform]="indicatorTransform()"
              [style.width.px]="indicatorWidth()"
              aria-hidden="true"
            ></div>

            @for (link of sectionLinks(); track link.id; let idx = $index) {
              <a 
                #navLinkBtns
                [href]="'#' + link.id" 
                class="ts-nav-link-btn"
                [class.active]="activeSection() === link.id"
                (click)="scrollToSection($event, link.id)"
              >
                {{ link.label }}
              </a>
            }
          </div>
        }
      </nav>

      <!-- ══════════════════════════════════════════════════════ -->
      <!-- Right Zone: Open in, Share, Save, Theme, Tools Drawer -->
      <!-- ══════════════════════════════════════════════════════ -->
      <div class="ts-zone-right">
        <!-- Share / Copy Link Button -->
        <button 
          type="button" 
          class="ts-nav-action-btn hide-xs"
          (click)="copyShareLink()"
          [attr.aria-label]="copiedLink() ? 'Link copied to clipboard' : 'Copy link to tool'"
          [tsTooltip]="copiedLink() ? 'Copied!' : 'Copy link'"
        >
          <ts-icon [name]="copiedLink() ? 'check' : 'link'" [size]="20" />
          <span class="ts-action-label hide-below-1100">{{ copiedLink() ? 'Copied' : 'Share' }}</span>
        </button>

        <!-- Save / Favorite Button with Jewel Accent Gradient & Celebration Sparkles -->
        <button 
          type="button" 
          class="ts-nav-action-btn ts-save-btn hide-xs"
          [class.is-favorited]="isFavorited()"
          [class.is-celebrating]="isCelebrating()"
          (click)="toggleFavorite()"
          [attr.aria-label]="isFavorited() ? 'Remove from favorites' : 'Add to favorites'"
          [tsTooltip]="isFavorited() ? 'Saved' : 'Save tool'"
        >
          <div class="ts-star-stage" aria-hidden="true">
            <svg class="ts-nav-star-svg" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon 
                points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
                [attr.fill]="isFavorited() ? 'currentColor' : 'transparent'"
                stroke="currentColor"
              />
            </svg>
            <svg class="ts-star-sparkle sp-1" viewBox="0 0 24 24"><path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="currentColor"/></svg>
            <svg class="ts-star-sparkle sp-2" viewBox="0 0 24 24"><path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="currentColor"/></svg>
            <svg class="ts-star-sparkle sp-3" viewBox="0 0 24 24"><path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="currentColor"/></svg>
            <svg class="ts-star-sparkle sp-4" viewBox="0 0 24 24"><path d="M12 0L14.5 9.5L24 12L14.5 14.5L12 24L9.5 14.5L0 12L9.5 9.5L12 0Z" fill="currentColor"/></svg>
          </div>
          <span class="ts-action-label hide-below-1100">{{ isFavorited() ? 'Saved' : 'Save' }}</span>
        </button>

        <!-- ONE Single Theme Toggle (Desktop Only; moved to Navigation Sheet on Mobile/Tablet) -->
        <ts-theme-toggle />

        <!-- Navigation Menu Button (4 circles grid) -->
        <button
          type="button"
          class="ts-tools-grid-btn"
          [class.active]="isNavMenuOpen()"
          (click)="toggleNavMenu($event)"
          [attr.aria-expanded]="isNavMenuOpen()"
          aria-label="Navigation menu"
          tsTooltip="Navigation"
        >
          <ts-icon name="layout-grid-circles" [size]="18" />
        </button>

        <!-- Optional Primary Action Button if configured -->
        @if (showPrimaryAction()) {
          <a 
            [href]="portalUrl + '/auth/login'" 
            class="ts-btn-primary-cta"
            title="Sign in or join Acklet"
          >
            <span>Get Started</span>
            <ts-icon name="arrow-right" [size]="13" class="hide-mobile" />
          </a>
        }
      </div>
    </header>

    <!-- Navigation Menu: Tablet Anchored Popover / Mobile Clean Sheet -->
    @if (isNavMenuOpen() || isNavMenuClosing()) {
      <div 
        class="ts-nav-backdrop"
        [class.is-closing]="isNavMenuClosing()"
        (click)="closeNavMenu()" 
        aria-hidden="true"
      ></div>

      <nav 
        class="ts-nav-panel"
        [class.has-openin]="!!openInCtx()"
        [class.is-closing]="isNavMenuClosing()"
        role="dialog" 
        aria-modal="true" 
        aria-label="Navigation menu"
        (click)="$event.stopPropagation()"
        (touchstart)="onTouchStart($event)"
        (touchmove)="onTouchMove($event)"
        (touchend)="onTouchEnd($event)"
        tabindex="-1"
      >
        <!-- Mobile Sheet Handle & Header (Visible on phone) -->
        <div class="ts-nav-sheet-header">
          <div class="ts-nav-sheet-handle" aria-hidden="true"></div>
          <div class="ts-nav-sheet-title-row">
            <span class="ts-nav-sheet-title">Navigation</span>
            <button 
              type="button" 
              class="ts-nav-sheet-close-btn" 
              (click)="closeNavMenu()"
              aria-label="Close navigation menu"
            >
              <ts-icon name="x" [size]="18" />
            </button>
          </div>
        </div>

        <!-- Section Navigation Links -->
        <div class="ts-nav-panel-links" role="menu">
          @for (link of sectionLinks(); track link.id) {
            <button 
              type="button" 
              role="menuitem"
              class="ts-nav-panel-item" 
              [class.active]="activeSection() === link.id"
              (click)="onNavMenuItemClick($event, link.id)"
            >
              <span class="ts-nav-item-text">{{ link.label }}</span>
              @if (activeSection() === link.id) {
                <span class="ts-nav-item-active-pill">Active</span>
              }
            </button>
          }
        </div>

        <div class="ts-nav-panel-divider" role="separator"></div>

        <!-- Secondary Actions: Share & Save Tool & Acklet Tools -->
        <div class="ts-nav-panel-actions">

          <button 
            type="button" 
            role="menuitem"
            class="ts-nav-panel-item ts-nav-action-row" 
            (click)="onNavShareClick()"
          >
            <ts-icon [name]="copiedLink() ? 'check' : 'link'" [size]="18" class="ts-nav-action-icon" />
            <span class="ts-nav-item-text">{{ copiedLink() ? 'Link Copied!' : 'Share Tool' }}</span>
          </button>

          <button 
            type="button" 
            role="menuitem"
            class="ts-nav-panel-item ts-nav-action-row" 
            [class.is-favorited]="isFavorited()"
            (click)="onNavSaveClick()"
          >
            <ts-icon name="star" [size]="18" class="ts-nav-action-icon" [class.is-fav]="isFavorited()" />
            <span class="ts-nav-item-text">{{ isFavorited() ? 'Saved to Favorites' : 'Save Tool' }}</span>
          </button>

          @if (showSidebar()) {
            <button 
              type="button" 
              role="menuitem"
              class="ts-nav-panel-item ts-nav-action-row" 
              (click)="openToolsDrawerFromNav()"
            >
              <ts-icon name="grid" [size]="18" class="ts-nav-action-icon" />
              <span class="ts-nav-item-text">Acklet Tools</span>
            </button>
          }
        </div>

        <div class="ts-nav-panel-divider" role="separator"></div>

        <!-- Dark Mode Toggle Switch in Navigation Sheet -->
        <div class="ts-nav-theme-row" (click)="toggleTheme()" role="menuitem">
          <div class="ts-nav-theme-left">
            <ts-icon name="moon" [size]="18" class="ts-nav-action-icon" />
            <span class="ts-nav-item-text">Dark Mode</span>
          </div>
          <button
            type="button"
            class="ts-nav-theme-toggle-switch"
            [class.is-dark]="isDark()"
            (click)="$event.stopPropagation(); toggleTheme()"
            role="switch"
            [attr.aria-checked]="isDark()"
            aria-label="Toggle dark mode"
          >
            <span class="ts-nav-switch-knob"></span>
          </button>
        </div>
      </nav>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ts-topbar-card {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      height: var(--header-height, 64px);
      padding: 0 16px;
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
      position: relative;
      z-index: var(--ts-z-chrome, 11);
      user-select: none;
      box-sizing: border-box;
      min-width: 0;
      overflow: visible;
      transition: background var(--ts-dur-base, 200ms) var(--ts-ease),
                  box-shadow var(--ts-dur-base, 200ms) var(--ts-ease);
    }

    /* Left Zone */
    .ts-zone-left {
      display: flex;
      align-items: center;
      gap: 10px;
      justify-self: start;
      min-width: 0;
    }

    .ts-mobile-menu-btn {
      display: none;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: transparent;
      border: none;
      outline: none;
      color: var(--text);
      cursor: pointer;
      transition: background-color var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    .ts-mobile-menu-btn:hover {
      background: var(--ts-row-hover, rgba(15, 23, 42, 0.035));
    }

    .ts-brand-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 4px;
      margin: -4px 0;
      border-radius: 10px;
      text-decoration: none;
      color: var(--text, #18181B);
      outline: none;
      flex-shrink: 0;
      transition: transform var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    :host-context([data-theme="dark"]) .ts-brand-link {
      color: var(--text, #FCFCFC);
    }

    .ts-brand-mark {
      color: var(--text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      height: 34px;
      flex-shrink: 0;
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .ts-brand-link:hover .ts-brand-mark,
    .ts-brand-link:focus-visible .ts-brand-mark {
      transform: scale(1.07);
    }

    /* Hairline Vertical Divider between Acklet mark and active tool name */
    .ts-breadcrumb-divider {
      display: inline-block;
      width: 1.5px;
      height: 22px;
      border-radius: 999px;
      background: rgba(15, 23, 42, 0.14);
      flex-shrink: 0;
      user-select: none;
    }

    [data-theme="dark"] .ts-breadcrumb-divider {
      background: rgba(255, 255, 255, 0.16);
    }

    .ts-subtool-chevron {
      color: var(--text-muted, #94A3B8);
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
    }

    /* Current Tool Title (heading-matched typography, no icon, no pill badge) */
    .ts-tool-chip {
      display: inline-flex;
      align-items: center;
      padding: 0;
      background: transparent;
      border: none;
      color: var(--text, #0F172A);
      font-family: var(--font-heading, "Scoutie Sans", sans-serif);
      font-size: 23px;
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.15;
      white-space: nowrap;
      overflow: hidden;
      max-width: 300px;
      min-width: 0;
    }

    [data-theme="dark"] .ts-tool-chip {
      background: transparent;
      border-color: transparent;
      color: var(--text, #F4F4F5);
    }

    .ts-tool-chip-name {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    a.ts-tool-chip-link {
      text-decoration: none;
      cursor: pointer;
      font-size: 18px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-secondary, #64748B);
      transition: color 0.15s ease;
    }

    [data-theme="dark"] a.ts-tool-chip-link {
      color: #94A3B8;
    }

    a.ts-tool-chip-link:hover,
    a.ts-tool-chip-link:focus-visible {
      color: var(--accent, #2563EB);
    }

    /* Center Zone */
    .ts-zone-center {
      display: flex;
      align-items: center;
      justify-content: center;
      justify-self: center;
      height: 100%;
      min-width: 0;
      max-width: 100%;
      overflow: hidden;
      position: relative;
      -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%);
      mask-image: linear-gradient(90deg, transparent 0, #000 12px, #000 calc(100% - 12px), transparent 100%);
    }

    .ts-nav-links-track {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 3px 8px;
      background: transparent;
      border-radius: var(--ts-radius-full, 9999px);
      max-width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
      scroll-snap-type: x mandatory;
      -webkit-overflow-scrolling: touch;
      overscroll-behavior-x: contain;
    }

    .ts-nav-links-track::-webkit-scrollbar {
      display: none;
    }

    .ts-nav-link-btn {
      scroll-snap-align: center;
      flex-shrink: 0;
    }

    .ts-nav-active-pill {
      position: absolute;
      top: 3px;
      left: 0;
      height: calc(100% - 6px);
      border-radius: var(--ts-radius-full, 9999px);
      background: var(--accent-soft);
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
      z-index: 1;
      pointer-events: none;
      opacity: 0;
      transition: transform var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)),
                  width var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)),
                  opacity var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1));
    }

    .ts-nav-active-pill.is-ready {
      opacity: 1;
    }

    .ts-nav-link-btn {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      padding: 5px 14px;
      border-radius: var(--ts-radius-full, 9999px);
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 13.5px;
      font-weight: 500;
      color: var(--text-muted, #71717A);
      text-decoration: none;
      background: transparent;
      outline: none;
      cursor: pointer;
      white-space: nowrap;
      transition: color 150ms ease, background-color 150ms ease;
    }

    .ts-nav-link-btn:hover:not(.active) {
      color: var(--tool-accent, var(--accent)) !important;
      background: var(--tool-accent-soft, var(--accent-soft)) !important;
    }

    [data-theme="dark"] .ts-nav-link-btn:hover:not(.active) {
      color: var(--tool-accent, var(--accent)) !important;
      background: var(--tool-accent-soft, var(--accent-soft)) !important;
    }

    .ts-nav-link-btn.active,
    .ts-nav-link-btn.active * {
      color: var(--tool-accent, var(--accent)) !important;
      font-weight: 700 !important;
      opacity: 1 !important;
      visibility: visible !important;
    }

    :host-context([data-theme="dark"]) .ts-nav-link-btn.active,
    :host-context([data-theme="dark"]) .ts-nav-link-btn.active *,
    [data-theme="dark"] .ts-nav-link-btn.active,
    [data-theme="dark"] .ts-nav-link-btn.active * {
      color: var(--tool-accent, var(--accent)) !important;
      font-weight: 700 !important;
      opacity: 1 !important;
      visibility: visible !important;
    }

    .ts-nav-link-btn:focus-visible {
      outline: 2px solid var(--accent-strong) !important;
      outline-offset: 1px;
      z-index: 3;
    }

    /* Right Zone */
    .ts-zone-right {
      display: flex;
      align-items: center;
      gap: 8px;
      justify-self: end;
    }

    .ts-nav-action-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--ts-btn-gap, 8px);
      height: 40px;
      min-width: 40px;
      padding: 0 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: transparent;
      border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      color: var(--text-muted, #71717A);
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      outline: none;
      user-select: none;
      transition: background-color 150ms ease, color 150ms ease, transform 100ms ease;
    }

    :host-context([data-theme="dark"]) .ts-nav-action-btn {
      border-color: var(--border, rgba(255, 255, 255, 0.1));
      color: var(--text-muted, #A1A1AA);
    }

    .ts-nav-action-btn:hover {
      background: var(--tool-accent-soft, var(--accent-soft)) !important;
      color: var(--tool-accent, var(--accent)) !important;
      border-color: var(--tool-accent-border, var(--accent-border)) !important;
    }

    :host-context([data-theme="dark"]) .ts-nav-action-btn:hover {
      background: var(--tool-accent-soft, var(--accent-soft)) !important;
      color: var(--tool-accent, var(--accent)) !important;
      border-color: var(--tool-accent-border, var(--accent-border)) !important;
    }

    .ts-nav-action-btn:active {
      transform: scale(0.97);
    }

    .ts-nav-action-btn:focus-visible {
      outline: 2px solid var(--ts-focus-ring) !important;
      outline-offset: 2px;
    }

    /* Tools Drawer Grid Button on Right - Only visible on small screen */
    .ts-tools-grid-btn {
      display: none;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      min-width: 40px;
      min-height: 40px;
      border-radius: var(--ts-radius-control, 12px);
      background: transparent;
      border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      color: var(--text-muted, #71717a);
      cursor: pointer;
      outline: none;
      transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease, transform 100ms ease;
    }

    :host-context([data-theme="dark"]) .ts-tools-grid-btn {
      border-color: var(--border, rgba(255, 255, 255, 0.1));
      color: var(--text-muted, #a1a1aa);
    }

    .ts-tools-grid-btn:hover,
    .ts-tools-grid-btn.active {
      background: var(--tool-accent-soft, var(--accent-soft)) !important;
      color: var(--tool-accent, var(--accent)) !important;
      border-color: var(--tool-accent-border, var(--accent-border)) !important;
    }

    :host-context([data-theme="dark"]) .ts-tools-grid-btn:hover,
    :host-context([data-theme="dark"]) .ts-tools-grid-btn.active {
      background: var(--tool-accent-soft, var(--accent-soft)) !important;
      color: var(--tool-accent, var(--accent)) !important;
      border-color: var(--tool-accent-border, var(--accent-border)) !important;
    }

    .ts-tools-grid-btn:active {
      transform: scale(0.97);
    }

    .ts-tools-grid-btn:focus-visible {
      outline: 2px solid var(--ts-focus-ring) !important;
      outline-offset: 2px;
    }

    /* Navigation Menu Backdrop & Panel (Tablet Anchored Popover / Mobile Clean Sheet) */
    .ts-nav-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      backdrop-filter: blur(4px);
      -webkit-backdrop-filter: blur(4px);
      z-index: 998;
      animation: tsTopbarBackdropOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .ts-nav-backdrop.is-closing {
      animation: tsTopbarBackdropClose var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      pointer-events: none;
    }

    .ts-nav-panel {
      position: absolute;
      top: calc(100% + 8px);
      left: 16px;
      width: 250px;
      border-radius: 16px;
      background: var(--bg-card, var(--card, #ffffff));
      color: var(--text, #09090b);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.12));
      box-shadow: 0 16px 36px -6px rgba(0, 0, 0, 0.18), 0 0 0 1px var(--border, rgba(0, 0, 0, 0.06));
      z-index: 999;
      padding: 8px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      box-sizing: border-box;
      transform-origin: top right;
      animation: tsTopbarPopoverOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .ts-nav-panel.has-openin {
      left: auto;
      right: 16px;
      width: 280px;
    }

    .ts-nav-panel.is-closing {
      animation: tsTopbarPopoverClose var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      pointer-events: none;
    }

    /* Scoped Navbar "Open in" Control & Popover */
    .ts-openin-wrapper {
      position: relative;
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
    }

    .ts-openin-btn {
      white-space: nowrap;
      padding: 0 12px;
    }

    .ts-openin-btn.is-disabled,
    .ts-openin-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
      pointer-events: auto;
    }

    .ts-openin-btn.is-disabled:hover,
    .ts-openin-btn:disabled:hover {
      background: transparent !important;
      color: var(--text-muted, #71717A) !important;
      border-color: var(--border, rgba(0, 0, 0, 0.08)) !important;
    }

    .ts-openin-chevron {
      transition: transform var(--ts-motion-chevron-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1));
      flex-shrink: 0;
    }

    .ts-openin-chevron.is-rotated {
      transform: rotate(180deg);
    }

    .ts-openin-dropdown {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      min-width: 268px;
      max-width: 320px;
      border-radius: 14px;
      background: var(--bg-card, var(--card, #ffffff));
      color: var(--text, #09090b);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.12));
      box-shadow: 0 16px 36px -6px rgba(0, 0, 0, 0.18), 0 0 0 1px var(--border, rgba(0, 0, 0, 0.06));
      padding: 8px;
      z-index: 1000;
      display: flex;
      flex-direction: column;
      gap: 2px;
      box-sizing: border-box;
      transform-origin: top right;
      animation: tsTopbarPopoverOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .ts-openin-dropdown.is-closing {
      animation: tsTopbarPopoverClose var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      pointer-events: none;
    }

    :host-context([data-theme="dark"]) .ts-openin-dropdown {
      background: var(--bg-card, var(--surface-1, #18181b));
      color: var(--text, #fcfcfc);
      border-color: var(--border, rgba(255, 255, 255, 0.12));
      box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.6), 0 0 0 1px var(--border, rgba(255, 255, 255, 0.08));
    }

    .ts-openin-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px 8px;
      margin-bottom: 4px;
      border-bottom: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      font-size: 12px;
    }

    :host-context([data-theme="dark"]) .ts-openin-header {
      border-bottom-color: rgba(255, 255, 255, 0.1);
    }

    .ts-openin-filename {
      font-weight: 600;
      color: var(--text, #0f172a);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      min-width: 0;
    }

    :host-context([data-theme="dark"]) .ts-openin-filename {
      color: #f8fafc;
    }

    .ts-openin-format {
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 5px;
      background: var(--accent-soft, #eff6ff);
      color: var(--tool-accent, var(--accent, #2563eb));
      flex-shrink: 0;
    }

    .ts-openin-item-wrap {
      width: 100%;
      animation: tsTopbarPopoverOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) backwards;
      animation-delay: calc(var(--item-index, 0) * var(--ts-motion-stagger, 20ms));
    }

    .ts-openin-dropdown.is-closing .ts-openin-item-wrap {
      animation: none;
    }

    .ts-openin-item {
      position: relative;
      width: 100%;
      min-height: 40px;
      padding: 8px 10px;
      border-radius: 9px;
      border: none;
      background: transparent;
      color: var(--text, #0f172a);
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 13px;
      font-weight: 500;
      display: flex;
      align-items: center;
      gap: 10px;
      cursor: pointer;
      text-align: left;
      box-sizing: border-box;
      overflow: hidden;
      transition: background-color 140ms ease, color 140ms ease;
    }

    :host-context([data-theme="dark"]) .ts-openin-item {
      color: #f8fafc;
    }

    .ts-openin-item:hover:not(:disabled) {
      background: var(--tool-accent-soft, var(--accent-soft, rgba(37, 99, 235, 0.08)));
      color: var(--tool-accent, var(--accent, #2563eb));
    }

    .ts-openin-item:focus-visible {
      outline: 2px solid var(--ts-focus-ring, #2563eb);
      outline-offset: -2px;
    }

    .ts-openin-item.is-unconfigured,
    .ts-openin-item:disabled {
      opacity: 0.65;
      cursor: not-allowed;
    }

    .ts-openin-item-icon {
      width: 20px;
      height: 20px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .ts-openin-item-text {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ts-openin-setup-pill {
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(100, 116, 139, 0.14);
      color: #475569;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .ts-openin-setup-pill {
      background: rgba(148, 163, 184, 0.2);
      color: #cbd5e1;
    }

    .ts-openin-empty-note {
      padding: 8px 10px;
      font-size: 12.5px;
      line-height: 1.45;
      color: var(--text-muted, #64748b);
      user-select: text;
    }

    :host-context([data-theme="dark"]) .ts-openin-empty-note {
      color: #94a3b8;
    }

    .ts-openin-progress-track {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 2.5px;
      background: rgba(37, 99, 235, 0.18);
      overflow: hidden;
    }

    .ts-openin-progress-fill {
      display: block;
      height: 100%;
      background: var(--tool-accent, #2563eb);
      transition: width 150ms ease;
    }

    .ts-openin-item-error {
      padding: 4px 10px 6px;
      font-size: 12px;
      line-height: 1.4;
      color: #dc2626;
    }

    :host-context([data-theme="dark"]) .ts-openin-item-error {
      color: #f87171;
    }

    .ts-openin-consent {
      margin: 4px 2px 6px;
      padding: 10px;
      border-radius: 10px;
      background: var(--surface-inset, #f8fafc);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    :host-context([data-theme="dark"]) .ts-openin-consent {
      background: rgba(255, 255, 255, 0.04);
      border-color: rgba(255, 255, 255, 0.12);
    }

    .ts-openin-consent-text {
      margin: 0;
      font-size: 12px;
      line-height: 1.45;
      color: var(--text, #0f172a);
    }

    :host-context([data-theme="dark"]) .ts-openin-consent-text {
      color: #e2e8f0;
    }

    .ts-openin-consent-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }

    .ts-openin-consent-btn {
      padding: 5px 10px;
      border-radius: 7px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid transparent;
      cursor: pointer;
    }

    .ts-openin-consent-btn.is-cancel {
      background: transparent;
      border-color: var(--border, rgba(0, 0, 0, 0.14));
      color: var(--text, #0f172a);
    }

    :host-context([data-theme="dark"]) .ts-openin-consent-btn.is-cancel {
      color: #e2e8f0;
      border-color: rgba(255, 255, 255, 0.16);
    }

    .ts-openin-consent-btn.is-confirm {
      background: var(--tool-accent, #2563eb);
      color: #ffffff;
    }

    .ts-nav-openin-section {
      display: flex;
      flex-direction: column;
      gap: 2px;
      width: 100%;
    }

    .ts-nav-openin-heading {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 12px 6px;
      font-size: 11.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted, #64748b);
    }

    .ts-nav-openin-file {
      text-transform: none;
      letter-spacing: normal;
      font-weight: 600;
      color: var(--text, #0f172a);
      max-width: 150px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    :host-context([data-theme="dark"]) .ts-nav-openin-file {
      color: #e2e8f0;
    }

    @keyframes tsTopbarBackdropOpen {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes tsTopbarBackdropClose {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @keyframes tsTopbarPopoverOpen {
      from {
        opacity: 0;
        transform: scale(0.96) translateY(6px);
      }
      to {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
    }

    @keyframes tsTopbarPopoverClose {
      from {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
      to {
        opacity: 0;
        transform: scale(0.96) translateY(6px);
      }
    }

    @keyframes tsTopbarSheetOpen {
      from {
        opacity: 0;
        transform: translateY(16px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes tsTopbarSheetClose {
      from {
        opacity: 1;
        transform: translateY(0);
      }
      to {
        opacity: 0;
        transform: translateY(16px);
      }
    }

    :host-context([data-theme="dark"]) .ts-nav-panel {
      background: var(--bg-card, var(--surface-1, #18181b));
      color: var(--text, #fcfcfc);
      border-color: var(--border, rgba(255, 255, 255, 0.12));
      box-shadow: 0 20px 48px -12px rgba(0, 0, 0, 0.6), 0 0 0 1px var(--border, rgba(255, 255, 255, 0.08));
    }

    .ts-nav-sheet-header {
      display: none;
    }

    .ts-nav-panel-links,
    .ts-nav-panel-actions {
      display: flex;
      flex-direction: column;
      gap: 2px;
      width: 100%;
    }

    .ts-nav-panel-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 44px;
      height: 44px;
      padding: 0 14px;
      border-radius: 10px;
      border: none;
      background: transparent;
      color: var(--text, #18181b);
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
      transition: background-color 150ms ease, color 150ms ease;
      user-select: none;
    }

    :host-context([data-theme="dark"]) .ts-nav-panel-item {
      color: var(--text, #f1f5f9);
    }

    .ts-nav-panel-item:hover {
      background: var(--surface-hover, rgba(15, 23, 42, 0.05));
      color: var(--accent, #2563eb);
    }

    :host-context([data-theme="dark"]) .ts-nav-panel-item:hover {
      background: var(--surface-hover, rgba(255, 255, 255, 0.08));
      color: var(--accent, #3b82f6);
    }

    .ts-nav-panel-item.active {
      background: var(--accent-soft, rgba(37, 99, 235, 0.1));
      color: var(--accent-strong, var(--accent, #1d4ed8));
      font-weight: 700;
    }

    :host-context([data-theme="dark"]) .ts-nav-panel-item.active {
      background: var(--accent-soft, rgba(59, 130, 246, 0.16));
      color: var(--accent-strong, var(--accent, #60a5fa));
    }

    .ts-nav-item-active-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 9999px;
      background: var(--accent, #111111);
      color: var(--accent-ink, #ffffff);
    }

    :host-context([data-theme="dark"]) .ts-nav-item-active-pill {
      background: var(--accent, #60a5fa);
      color: #000000;
    }

    .ts-nav-action-row {
      justify-content: flex-start;
      gap: 12px;
    }

    .ts-nav-action-icon {
      flex-shrink: 0;
      color: var(--text-muted, #71717a);
    }

    .ts-nav-action-icon.is-fav {
      color: #eab308;
      fill: #eab308;
    }

    .ts-nav-panel-divider {
      height: 1px;
      background: var(--border, rgba(0, 0, 0, 0.08));
      margin: 4px 6px;
    }

    :host-context([data-theme="dark"]) .ts-nav-panel-divider {
      background: var(--border, rgba(255, 255, 255, 0.1));
    }

    /* Dark/Light Theme Row in Navigation Sheet */
    .ts-nav-theme-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: 44px;
      height: 44px;
      padding: 0 14px;
      border-radius: 10px;
      cursor: pointer;
      user-select: none;
      box-sizing: border-box;
      transition: background-color 150ms ease;
    }

    .ts-nav-theme-row:hover {
      background: var(--surface-hover, rgba(15, 23, 42, 0.05));
    }

    :host-context([data-theme="dark"]) .ts-nav-theme-row:hover {
      background: var(--surface-hover, rgba(255, 255, 255, 0.08));
    }

    .ts-nav-theme-left {
      display: flex;
      align-items: center;
      gap: 12px;
      color: var(--text, #18181b);
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 14px;
      font-weight: 500;
    }

    :host-context([data-theme="dark"]) .ts-nav-theme-left {
      color: var(--text, #f1f5f9);
    }

    .ts-nav-theme-toggle-switch {
      position: relative;
      display: inline-flex;
      align-items: center;
      width: 44px;
      height: 24px;
      min-width: 44px;
      min-height: 24px;
      border-radius: 9999px;
      background: var(--border, rgba(15, 23, 42, 0.18));
      border: none;
      padding: 2px;
      cursor: pointer;
      outline: none;
      box-sizing: border-box;
      transition: background-color 200ms ease;
    }

    :host-context([data-theme="dark"]) .ts-nav-theme-toggle-switch {
      background: var(--border, rgba(255, 255, 255, 0.18));
    }

    .ts-nav-theme-toggle-switch.is-dark {
      background: var(--accent, #3b82f6);
    }

    .ts-nav-switch-knob {
      display: block;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: #ffffff;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
      transition: transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
      transform: translateX(0);
    }

    .ts-nav-theme-toggle-switch.is-dark .ts-nav-switch-knob {
      transform: translateX(20px);
    }

    /* Mobile Sheet Layout for Navigation Menu (sm: <=639px) */
    @media (max-width: 639px) {
      .ts-nav-panel {
        position: fixed;
        left: 0;
        right: 0;
        bottom: 0;
        top: auto;
        width: 100%;
        max-width: 100%;
        border-radius: 20px 20px 0 0;
        padding: 12px 16px calc(16px + env(safe-area-inset-bottom, 0px)) 16px;
        box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.25);
        animation: tsTopbarSheetOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
        max-height: 85dvh;
        overflow-y: auto;
      }

      .ts-nav-panel.is-closing {
        animation: tsTopbarSheetClose var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      }

      .ts-nav-sheet-header {
        display: flex;
        flex-direction: column;
        align-items: center;
        width: 100%;
        padding-bottom: 8px;
        margin-bottom: 4px;
        border-bottom: 1px solid var(--border, rgba(0, 0, 0, 0.06));
      }

      :host-context([data-theme="dark"]) .ts-nav-sheet-header {
        border-bottom-color: var(--border, rgba(255, 255, 255, 0.08));
      }

      .ts-nav-sheet-handle {
        width: 36px;
        height: 4px;
        border-radius: 2px;
        background: var(--border, rgba(0, 0, 0, 0.2));
        margin-bottom: 10px;
      }

      :host-context([data-theme="dark"]) .ts-nav-sheet-handle {
        background: var(--border, rgba(255, 255, 255, 0.2));
      }

      .ts-nav-sheet-title-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
      }

      .ts-nav-sheet-title {
        font-family: var(--font-heading, "Scoutie Sans", sans-serif);
        font-size: 16px;
        font-weight: 700;
        color: var(--text);
      }

      .ts-nav-sheet-close-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 44px;
        height: 44px;
        min-width: 44px;
        min-height: 44px;
        border-radius: 10px;
        border: none;
        background: transparent;
        color: var(--text-muted);
        cursor: pointer;
      }
    }

    @keyframes tsSlideUp {
      from { transform: translateY(100%); }
      to { transform: translateY(0); }
    }

    /* Enhanced Light Theme Navbar Focus & Capsule Track */
    :host-context([data-theme="light"]) .ts-nav-links-track,
    :host-context(:not([data-theme="dark"])) .ts-nav-links-track {
      background: rgba(15, 23, 42, 0.05);
      border: 1px solid rgba(15, 23, 42, 0.08);
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.03);
    }

    :host-context([data-theme="light"]) .ts-nav-active-pill,
    :host-context(:not([data-theme="dark"])) .ts-nav-active-pill {
      background: #FFFFFF;
      border: 1px solid var(--accent-border, rgba(37, 99, 235, 0.22));
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.09), 0 0 0 1px var(--accent-border, rgba(37, 99, 235, 0.08));
    }

    :host-context([data-theme="light"]) .ts-nav-link-btn,
    :host-context(:not([data-theme="dark"])) .ts-nav-link-btn {
      color: #64748B;
      font-weight: 500;
    }

    :host-context([data-theme="light"]) .ts-nav-link-btn:hover:not(.active),
    :host-context(:not([data-theme="dark"])) .ts-nav-link-btn:hover:not(.active) {
      color: #0F172A;
      background: rgba(15, 23, 42, 0.04);
    }

    :host-context([data-theme="light"]) .ts-nav-link-btn.active,
    :host-context([data-theme="light"]) .ts-nav-link-btn.active *,
    :host-context(:not([data-theme="dark"])) .ts-nav-link-btn.active,
    :host-context(:not([data-theme="dark"])) .ts-nav-link-btn.active *,
    [data-theme="light"] .ts-nav-link-btn.active,
    [data-theme="light"] .ts-nav-link-btn.active * {
      color: var(--tool-accent, var(--accent, #2563EB)) !important;
      font-weight: 700 !important;
      letter-spacing: -0.01em;
      opacity: 1 !important;
      visibility: visible !important;
    }

    /* Enhanced Dark Theme Navbar Calm & High-Legibility Focus Links */
    :host-context([data-theme="dark"]) .ts-nav-links-track {
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid rgba(255, 255, 255, 0.08);
      box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.25);
    }

    :host-context([data-theme="dark"]) .ts-nav-active-pill {
      background: var(--accent-soft, rgba(59, 130, 246, 0.16));
      border: 1px solid var(--accent-border, rgba(59, 130, 246, 0.35));
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35), 0 0 8px -2px var(--accent-glow, rgba(59, 130, 246, 0.25));
    }

    :host-context([data-theme="dark"]) .ts-nav-link-btn {
      color: #94A3B8;
      font-weight: 500;
    }

    :host-context([data-theme="dark"]) .ts-nav-link-btn:hover:not(.active) {
      color: #F8FAFC;
      background: rgba(255, 255, 255, 0.08);
    }

    :host-context([data-theme="dark"]) .ts-nav-link-btn.active,
    :host-context([data-theme="dark"]) .ts-nav-link-btn.active *,
    [data-theme="dark"] .ts-nav-link-btn.active,
    [data-theme="dark"] .ts-nav-link-btn.active * {
      color: var(--tool-accent, var(--accent, #60A5FA)) !important;
      font-weight: 700 !important;
      letter-spacing: -0.01em;
      opacity: 1 !important;
      visibility: visible !important;
    }

    /* Save Button Stage, Gradient & Celebration Animation */
    .ts-star-stage {
      position: relative;
      width: 20px;
      height: 20px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .ts-nav-star-svg {
      width: 18px;
      height: 18px;
      stroke: currentColor;
      fill: transparent;
      transform: translateZ(0);
      transition: fill 250ms ease, stroke 250ms ease, transform 250ms cubic-bezier(.22, 1, .36, 1);
    }

    .ts-save-btn:hover .ts-nav-star-svg {
      color: var(--accent);
      transform: scale(1.08);
    }

    .ts-save-btn.is-favorited {
      background: linear-gradient(135deg, var(--accent, #0284C7) 0%, color-mix(in srgb, var(--accent, #0284C7) 85%, #000000) 100%) !important;
      border-color: color-mix(in srgb, var(--accent, #0284C7) 90%, #ffffff) !important;
      color: #ffffff !important;
      box-shadow: 0 3px 12px color-mix(in srgb, var(--accent, #0284C7) 45%, transparent);
    }

    .ts-save-btn.is-favorited:hover {
      background: linear-gradient(135deg, color-mix(in srgb, var(--accent, #0284C7) 90%, #000000) 0%, color-mix(in srgb, var(--accent, #0284C7) 75%, #000000) 100%) !important;
      color: #ffffff !important;
    }

    .ts-save-btn.is-favorited .ts-nav-star-svg {
      color: #ffffff !important;
      fill: #ffffff !important;
      stroke: #ffffff !important;
      filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.2));
    }

    .ts-save-btn.is-favorited .ts-action-label {
      color: #ffffff !important;
      background: none !important;
      -webkit-text-fill-color: initial !important;
      font-weight: 700;
      letter-spacing: -0.01em;
    }

    @keyframes tsStarPop {
      0% { transform: scale(1) rotate(0deg); }
      30% { transform: scale(1.35) rotate(-15deg); }
      60% { transform: scale(0.9) rotate(8deg); }
      80% { transform: scale(1.1) rotate(-3deg); }
      100% { transform: scale(1) rotate(0deg); }
    }

    .ts-save-btn.is-celebrating .ts-nav-star-svg {
      animation: tsStarPop 700ms cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
    }

    /* Micro-burst sparkle star particles */
    .ts-star-sparkle {
      position: absolute;
      width: 9px;
      height: 9px;
      opacity: 0;
      pointer-events: none;
      transform-origin: center;
    }

    .ts-save-btn.is-celebrating .ts-star-sparkle.sp-1 {
      animation: tsBurstStar1 650ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .ts-save-btn.is-celebrating .ts-star-sparkle.sp-2 {
      animation: tsBurstStar2 650ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .ts-save-btn.is-celebrating .ts-star-sparkle.sp-3 {
      animation: tsBurstStar3 650ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .ts-save-btn.is-celebrating .ts-star-sparkle.sp-4 {
      animation: tsBurstStar4 650ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }

    @keyframes tsBurstStar1 {
      0% { transform: translate(0, 0) scale(0.2) rotate(0deg); opacity: 1; }
      100% { transform: translate(-14px, -14px) scale(1) rotate(-45deg); opacity: 0; }
    }
    @keyframes tsBurstStar2 {
      0% { transform: translate(0, 0) scale(0.2) rotate(0deg); opacity: 1; }
      100% { transform: translate(14px, -14px) scale(1) rotate(45deg); opacity: 0; }
    }
    @keyframes tsBurstStar3 {
      0% { transform: translate(0, 0) scale(0.2) rotate(0deg); opacity: 1; }
      100% { transform: translate(-14px, 14px) scale(1) rotate(-30deg); opacity: 0; }
    }
    @keyframes tsBurstStar4 {
      0% { transform: translate(0, 0) scale(0.2) rotate(0deg); opacity: 1; }
      100% { transform: translate(14px, 14px) scale(1) rotate(30deg); opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-save-btn.is-celebrating .ts-nav-star-svg,
      .ts-save-btn.is-celebrating .ts-star-sparkle {
        animation: none !important;
      }
      .ts-openin-dropdown,
      .ts-openin-dropdown.is-closing,
      .ts-openin-item-wrap,
      .ts-nav-panel,
      .ts-nav-panel.is-closing,
      .ts-nav-backdrop,
      .ts-nav-backdrop.is-closing {
        animation: tsTopbarReducedFadeIn var(--ts-motion-reduced-dur, 80ms) linear forwards !important;
        transform: none !important;
      }
      .ts-openin-dropdown.is-closing,
      .ts-nav-panel.is-closing,
      .ts-nav-backdrop.is-closing {
        animation: tsTopbarReducedFadeOut var(--ts-motion-reduced-dur, 80ms) linear forwards !important;
        transform: none !important;
      }
      .ts-nav-active-pill {
        transition: opacity var(--ts-motion-reduced-dur, 80ms) linear !important;
      }
      .ts-openin-chevron {
        transition-duration: 0ms !important;
      }
    }

    @keyframes tsTopbarReducedFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes tsTopbarReducedFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    /* Desktop with Open in (900px - 1180px): ensure Share, Save, Theme & Open in never wrap or shift */
    @media (min-width: 900px) and (max-width: 1180px) {
      .ts-topbar-card.has-openin {
        grid-template-columns: auto 1fr auto;
      }
    }

    /* Below 900px: Move "Open in" from topbar right group into the navbar menu */
    @media (max-width: 899px) {
      .ts-topbar-card.has-openin .ts-openin-wrapper {
        display: none !important;
      }
      .ts-topbar-card.has-openin .ts-tools-grid-btn {
        display: inline-flex !important;
        width: 44px;
        min-width: 44px;
        height: 44px;
        min-height: 44px;
      }
    }

    /* Large & XL screens (>=1024px): Full layout with text labels, 64px height */
    @media (min-width: 1024px) {
      .ts-topbar-card {
        height: 64px;
      }
    }

    /* Hide text labels below lg (<1024px): Share & Save become icon-only with 44px touch target */
    @media (max-width: 1023px) {
      .hide-below-1100 {
        display: none !important;
      }
      .ts-nav-action-btn {
        padding: 0;
        width: 44px;
        min-width: 44px;
        min-height: 44px;
        height: 44px;
        display: inline-flex !important;
        align-items: center;
        justify-content: center;
      }
    }

    /* Small screens (<640px): Breadcrumb shows only current tool; Share & Save remain icon buttons */
    @media (max-width: 639px) {
      .ts-brand-link,
      .ts-breadcrumb-divider,
      .ts-subtool-chevron,
      .ts-tool-chip-link {
        display: none !important;
      }
      .ts-nav-action-btn.hide-xs {
        display: inline-flex !important;
      }
    }

    .ts-btn-primary-cta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 36px;
      padding: 0 16px;
      border-radius: var(--ts-radius-full, 9999px);
      background: var(--text, #18181B);
      color: var(--bg, #FFFFFF);
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 13.5px;
      font-weight: 600;
      text-decoration: none;
      transition: opacity 150ms ease, transform 150ms ease;
      white-space: nowrap;
    }

    .ts-btn-primary-cta:hover {
      opacity: 0.92;
      transform: scale(0.98);
    }

    /* Responsive Breakpoints: Exact standardized 4 breakpoints */
    /* Medium screens (md: 768px - 1023px): Logo, title, center segmented Generator control, icon-only Share/Save, theme toggle visible, 56px height */
    @media (min-width: 768px) and (max-width: 1023px) {
      .ts-topbar-card {
        padding: 0 12px;
        height: 56px;
        display: flex;
        align-items: center;
        justify-content: space-between;
      }
      .ts-zone-left {
        gap: 10px;
        min-width: 0;
        flex: 0 1 auto;
      }
      .ts-tool-chip {
        max-width: 210px;
        font-size: 18px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ts-zone-center {
        min-width: 0;
        flex: 0 1 auto;
        max-width: clamp(160px, 30vw, 240px);
      }
      .ts-nav-link-btn {
        padding: 5px 10px;
        font-size: 13px;
      }
      .ts-zone-right {
        gap: 8px;
        flex-shrink: 0;
      }
      .ts-tools-grid-btn {
        display: none !important;
      }
    }

    /* Small screens (Mobile <768px): Hide center navigation tabs, display tool chip, Share, Save, Theme and Menu button */
    @media (max-width: 767px) {
      .hide-xs {
        display: none !important;
      }
      .ts-tools-grid-btn {
        display: inline-flex !important;
        width: 44px;
        min-width: 44px;
        height: 44px;
        min-height: 44px;
      }
      ts-theme-toggle {
        display: inline-flex !important;
        width: 44px;
        min-width: 44px;
        height: 44px;
        min-height: 44px;
      }
      .ts-zone-center {
        display: none !important;
      }
      .ts-topbar-card {
        grid-template-columns: 1fr auto;
        height: 56px;
        padding: 0 8px;
        border-radius: 16px;
      }
      .ts-zone-left {
        gap: 6px;
        min-width: 0;
        flex: 1;
        overflow: hidden;
      }
      .ts-tool-chip:not(.ts-tool-chip-link) {
        max-width: clamp(130px, 46vw, 220px);
        font-size: 17.5px;
        overflow: hidden;
        display: inline-flex !important;
      }
      .ts-subtool-chevron,
      .ts-tool-chip-link,
      a.ts-tool-chip-link {
        display: none !important;
      }
      .ts-tool-chip-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ts-zone-right {
        gap: 4px;
        flex-shrink: 0;
      }
      .hide-mobile {
        display: none !important;
      }
      .ts-search-btn {
        padding: 0 10px;
        height: 44px;
        min-height: 44px;
        min-width: 44px;
      }
      .ts-btn-primary-cta {
        padding: 0 14px;
        font-size: 13px;
        height: 44px;
        min-height: 44px;
      }
    }
  `]
})
export class TsTopbarComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly tool = input<ToolRegistryItem | null>(null);
  readonly subTool = input<string | null>(null);
  readonly parentToolUrl = input<string | null>(null);
  readonly currentCategory = input<string>('Utilities');
  readonly activeTabId = input<string>('');
  readonly showSidebar = input<boolean>(true);
  readonly showPrimaryAction = input<boolean>(false);
  readonly showSearch = input<boolean>(true);

  readonly tabChange = output<string>();
  readonly openCommandPalette = output<void>();
  readonly aboutClick = output<void>();
  readonly dynamicLinksClick = output<void>();

  readonly sidebarService = inject(ToolSidebarService);
  readonly sidebarState = inject(SidebarStateService);
  readonly themeService = inject(ToolThemeService, { optional: true });
  readonly openInService = inject(TsNavbarOpenInService, { optional: true });
  readonly openInCtx = computed(() => this.openInService?.context() ?? null);
  readonly portalUrl = getPortalUrl();
  readonly hubUrl = getToolsHubUrl();
  private readonly zone = inject(NgZone);

  readonly isDark = computed(() => this.themeService?.effectiveTheme() === 'dark');

  readonly navTrack = viewChild<ElementRef<HTMLElement>>('navTrack');
  readonly navLinkBtns = viewChildren<ElementRef<HTMLAnchorElement>>('navLinkBtns');
  readonly openInTriggerBtn = viewChild<ElementRef<HTMLButtonElement>>('openInTriggerBtn');
  readonly openInMenuRef = viewChild<ElementRef<HTMLElement>>('openInMenu');

  readonly activeSection = signal<string>('tool');
  readonly indicatorWidth = signal<number>(0);
  readonly indicatorTransform = signal<string>('translateX(0px)');
  readonly isIndicatorReady = signal<boolean>(false);
  readonly copiedLink = signal<boolean>(false);
  readonly isFavorited = signal<boolean>(false);
  readonly brandHovered = signal<boolean>(false);

  private readonly elementRef = inject(ElementRef);
  readonly isNavMenuOpen = signal<boolean>(false);
  readonly isNavMenuClosing = signal<boolean>(false);
  readonly isOpenInMenuOpen = signal<boolean>(false);
  readonly isOpenInMenuClosing = signal<boolean>(false);

  private navMenuCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private openInCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private touchStartY = 0;
  private touchCurrentY = 0;

  private getMotionDurationMs(isClose: boolean): number {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return 80;
    }
    return isClose ? 240 : 320;
  }

  resolvePlatformIcon(iconKey: string): string {
    return TS_ICON_MAP[iconKey] ? iconKey : 'external-link';
  }

  toggleOpenInMenu(event?: Event): void {
    event?.stopPropagation();
    const ctx = this.openInCtx();
    if (!ctx?.selectedFileName) return;
    if (this.isOpenInMenuOpen()) {
      this.closeOpenInMenu(false);
    } else {
      this.openOpenInMenu();
    }
  }

  openOpenInMenu(): void {
    if (!this.openInCtx()?.selectedFileName) return;
    if (this.openInCloseTimer) {
      clearTimeout(this.openInCloseTimer);
      this.openInCloseTimer = null;
    }
    this.isOpenInMenuClosing.set(false);
    this.isOpenInMenuOpen.set(true);
  }

  closeOpenInMenu(restoreFocus = false, immediate = false): void {
    if (!this.isOpenInMenuOpen() && !this.isOpenInMenuClosing()) return;
    if (immediate) {
      if (this.openInCloseTimer) clearTimeout(this.openInCloseTimer);
      this.openInCloseTimer = null;
      this.isOpenInMenuClosing.set(false);
      this.isOpenInMenuOpen.set(false);
      if (restoreFocus) {
        this.openInTriggerBtn()?.nativeElement.focus();
      }
      return;
    }
    this.isOpenInMenuOpen.set(false);
    this.isOpenInMenuClosing.set(true);
    if (this.openInCloseTimer) clearTimeout(this.openInCloseTimer);
    this.openInCloseTimer = setTimeout(() => {
      this.isOpenInMenuClosing.set(false);
      this.openInCloseTimer = null;
      if (restoreFocus) {
        this.openInTriggerBtn()?.nativeElement.focus();
      }
    }, this.getMotionDurationMs(true));
  }

  onOpenInTriggerKeydown(event: KeyboardEvent): void {
    if (!this.openInCtx()?.selectedFileName) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (!this.isOpenInMenuOpen()) {
          this.openOpenInMenu();
        }
        setTimeout(() => {
          const first = this.openInMenuRef()?.nativeElement.querySelector<HTMLElement>(
            'button:not([disabled])'
          );
          first?.focus();
        }, 16);
      }
    } else if (event.key === 'Escape' && this.isOpenInMenuOpen()) {
      event.preventDefault();
      event.stopPropagation();
      this.closeOpenInMenu(true);
    }
  }

  onOpenInMenuKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeOpenInMenu(true);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const menuEl = this.openInMenuRef()?.nativeElement;
      if (!menuEl) return;
      const items = Array.from(menuEl.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
      if (items.length === 0) return;
      const curIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      const nextIdx =
        event.key === 'ArrowDown'
          ? (curIdx + 1) % items.length
          : (curIdx - 1 + items.length) % items.length;
      items[nextIdx].focus();
    }
  }

  onNavbarPlatformItemClick(appId: string, configured: boolean): void {
    if (!configured) return;
    this.openInCtx()?.onSelectPlatform(appId);
  }

  onNavbarDownloadSelected(): void {
    this.openInCtx()?.onDownloadSelected();
    this.closeOpenInMenu(false);
  }

  toggleNavMenu(event?: MouseEvent): void {
    if (event) {
      event.stopPropagation();
    }
    if (this.isNavMenuOpen()) {
      this.closeNavMenu();
    } else {
      if (this.navMenuCloseTimer) {
        clearTimeout(this.navMenuCloseTimer);
        this.navMenuCloseTimer = null;
      }
      this.isNavMenuClosing.set(false);
      this.isNavMenuOpen.set(true);
      this.updateBodyScrollLock(true);
    }
  }

  closeNavMenu(immediate = false): void {
    if (!this.isNavMenuOpen() && !this.isNavMenuClosing()) return;
    this.updateBodyScrollLock(false);
    if (immediate) {
      if (this.navMenuCloseTimer) clearTimeout(this.navMenuCloseTimer);
      this.navMenuCloseTimer = null;
      this.isNavMenuClosing.set(false);
      this.isNavMenuOpen.set(false);
      return;
    }
    this.isNavMenuOpen.set(false);
    this.isNavMenuClosing.set(true);
    if (this.navMenuCloseTimer) clearTimeout(this.navMenuCloseTimer);
    this.navMenuCloseTimer = setTimeout(() => {
      this.isNavMenuClosing.set(false);
      this.navMenuCloseTimer = null;
    }, this.getMotionDurationMs(true));
  }

  private updateBodyScrollLock(locked: boolean): void {
    if (typeof document === 'undefined') return;
    if (locked) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
  }

  onTouchStart(event: TouchEvent): void {
    if (event.touches.length > 0) {
      this.touchStartY = event.touches[0].clientY;
      this.touchCurrentY = this.touchStartY;
    }
  }

  onTouchMove(event: TouchEvent): void {
    if (event.touches.length > 0) {
      this.touchCurrentY = event.touches[0].clientY;
    }
  }

  onTouchEnd(event: TouchEvent): void {
    const deltaY = this.touchCurrentY - this.touchStartY;
    // Swipe down by at least 50px closes the navigation bottom sheet
    if (deltaY > 50) {
      this.closeNavMenu();
    }
    this.touchStartY = 0;
    this.touchCurrentY = 0;
  }

  @HostListener('keydown', ['$event'])
  onPanelKeyDown(event: KeyboardEvent): void {
    if (!this.isNavMenuOpen() || event.key !== 'Tab') return;
    const panel = this.elementRef.nativeElement.querySelector('.ts-nav-panel');
    if (!panel) return;
    const focusable = panel.querySelectorAll('button:not([disabled]), a:not([disabled]), [tabindex="0"]');
    if (focusable.length === 0) return;
    const first = focusable[0] as HTMLElement;
    const last = focusable[focusable.length - 1] as HTMLElement;

    if (event.shiftKey) {
      if (document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  toggleTheme(): void {
    this.themeService?.toggleTheme();
  }

  openToolsDrawerFromNav(): void {
    this.closeNavMenu();
    this.sidebarService.openMobileDrawer();
  }

  toggleToolsDrawer(event?: MouseEvent): void {
    if (event) {
      event.stopPropagation();
    }
    this.sidebarService.toggleMobileDrawer();
  }

  onNavMenuItemClick(event: MouseEvent, sectionId: string): void {
    this.closeNavMenu();
    if (sectionId === 'dynamic') {
      this.activeSection.set('dynamic');
      this.dynamicLinksClick.emit();
      this.tabChange.emit('dynamic');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('acklet:switch-tab', { detail: 'dynamic' }));
      }
      return;
    }
    if (sectionId === 'tool') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('acklet:switch-tab', { detail: 'tool' }));
      }
    }
    this.scrollToSection(event, sectionId);
  }

  onNavShareClick(): void {
    this.closeNavMenu();
    this.shareTool();
  }

  onNavSaveClick(): void {
    this.toggleFavorite();
  }

  shareTool(): void {
    if (typeof window === 'undefined') return;
    const url = window.location.href.split('#')[0];
    const sub = this.subTool();
    const title = sub ? `${sub} — ${this.tool()?.name || 'Acklet'}` : (this.tool()?.name || 'Acklet Tool');
    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator.share({ title, url }).catch(() => { });
    } else {
      this.copyShareLink();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (this.isNavMenuOpen()) {
      if (!this.elementRef.nativeElement.querySelector('.ts-nav-panel')?.contains(target) &&
        !this.elementRef.nativeElement.querySelector('.ts-tools-grid-btn')?.contains(target)) {
        this.closeNavMenu();
      }
    }
    if (this.isOpenInMenuOpen()) {
      if (!this.elementRef.nativeElement.querySelector('.ts-openin-wrapper')?.contains(target)) {
        this.closeOpenInMenu(false);
      }
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event?: Event): void {
    if (this.isOpenInMenuOpen()) {
      event?.stopPropagation();
      this.closeOpenInMenu(true);
      return;
    }
    if (this.isNavMenuOpen()) {
      this.closeNavMenu();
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

  readonly isCelebrating = signal<boolean>(false);

  private loadFavoriteState(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const sub = this.subTool();
        const baseSlug = this.tool()?.slug;
        const slug = sub ? `${baseSlug}/${sub.toLowerCase().replace(/\s+/g, '-')}` : baseSlug;
        if (!slug) {
          this.isFavorited.set(false);
          return;
        }
        const raw = window.localStorage.getItem(FAVORITES_KEY);
        const list: string[] = raw ? JSON.parse(raw) : [];
        this.isFavorited.set(list.includes(slug) || (!sub && baseSlug ? list.includes(baseSlug) : false));
      }
    } catch { }
  }

  toggleFavorite(): void {
    const next = !this.isFavorited();
    this.isFavorited.set(next);
    if (next) {
      this.isCelebrating.set(true);
      setTimeout(() => this.isCelebrating.set(false), 850);
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const sub = this.subTool();
        const baseSlug = this.tool()?.slug;
        const slug = sub ? `${baseSlug}/${sub.toLowerCase().replace(/\s+/g, '-')}` : baseSlug;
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
    } catch { }
  }

  private intersectionObserver?: IntersectionObserver;
  private boundScrollListener?: () => void;
  private scrollContainerEl?: HTMLElement | null;

  constructor() {
    effect(() => {
      this.tool();
      this.subTool();
      this.loadFavoriteState();
    });

    effect(() => {
      const links = this.sectionLinks();
      const tabId = this.activeTabId();
      if (tabId) {
        this.activeSection.set(tabId);
      } else if (links.length > 0 && !links.some(l => l.id === this.activeSection())) {
        this.activeSection.set(links[0].id);
      }
      if (links.length > 0 && typeof window !== 'undefined') {
        setTimeout(() => {
          this.updatePillIndicator();
          this.setupScrollSpy();
        }, 50);
      }
    });

    effect(() => {
      const tabId = this.activeTabId();
      if (tabId) {
        this.activeSection.set(tabId);
        if (typeof window !== 'undefined') {
          setTimeout(() => this.updatePillIndicator(), 50);
        }
      }
    });

    effect(() => {
      const ctx = this.openInCtx();
      if (!ctx?.selectedFileName && (this.isOpenInMenuOpen() || this.isOpenInMenuClosing())) {
        this.closeOpenInMenu(false, true);
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', () => this.loadFavoriteState());
    }
  }

  // Build section links from tool definition
  readonly sectionLinks = computed<SectionNavLink[]>(() => {
    const t = this.tool();
    if (!t) return [];

    // Custom nav links from registry if provided
    if (t.navLinks && t.navLinks.length > 0) {
      return t.navLinks;
    }

    const links: SectionNavLink[] = [
      { id: 'tool', label: 'Tool' }
    ];

    if (t.about || t.description || t.shortDescription || (t.features && t.features.length > 0)) {
      links.push({ id: 'about', label: 'About' });
    }
    if ((t.howTo && t.howTo.length > 0) || (t.howItWorks && t.howItWorks.length > 0)) {
      links.push({ id: 'how-to-use', label: 'How to use' });
    }
    if (t.faqs && t.faqs.length > 0) {
      links.push({ id: 'faq', label: 'FAQ' });
    }
    if ((t.related && t.related.length > 0) || (t.suggestedTools && t.suggestedTools.length > 0)) {
      links.push({ id: 'related', label: 'Related' });
    }

    return links;
  });

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      setTimeout(() => {
        this.setupScrollSpy();
        this.handleInitialHash();
      }, 250);
    }
  }

  private handleInitialHash(): void {
    if (typeof window === 'undefined' || !window.location.hash) return;
    const hash = window.location.hash.replace('#', '');
    const valid = this.sectionLinks().some(l => l.id === hash);
    if (valid) {
      setTimeout(() => {
        this.scrollToSection(new MouseEvent('click'), hash);
      }, 350);
    }
  }

  ngAfterViewInit(): void {
    setTimeout(() => {
      this.updatePillIndicator();
      this.setupScrollSpy();
    }, 250);
  }

  ngOnDestroy(): void {
    if (this.navMenuCloseTimer) clearTimeout(this.navMenuCloseTimer);
    if (this.openInCloseTimer) clearTimeout(this.openInCloseTimer);
    this.updateBodyScrollLock(false);
    this.intersectionObserver?.disconnect();
    if (this.scrollContainerEl && this.boundScrollListener) {
      this.scrollContainerEl.removeEventListener('scroll', this.boundScrollListener);
    }
  }

  scrollToSection(event: MouseEvent, sectionId: string): void {
    event.preventDefault();
    this.activeSection.set(sectionId);
    this.updatePillIndicator();
    this.tabChange.emit(sectionId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('acklet:switch-tab', { detail: sectionId }));
    }

    if (typeof document === 'undefined') return;

    if (sectionId === 'dynamic') {
      this.dynamicLinksClick.emit();
      return;
    }

    const scrollContainer = (document.querySelector('.ts-main-scroll-container') || document.getElementById('main-content')) as HTMLElement | null;

    if (sectionId === 'tool') {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('acklet:switch-tab', { detail: 'tool' }));
      }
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

    const performScroll = (el: HTMLElement) => {
      if (scrollContainer) {
        const containerRect = scrollContainer.getBoundingClientRect();
        const targetRect = el.getBoundingClientRect();
        const scrollOffset = targetRect.top - containerRect.top + scrollContainer.scrollTop;
        scrollContainer.scrollTo({
          top: Math.max(0, scrollOffset - 24),
          behavior: 'smooth'
        });
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };

    const targetEl = document.getElementById(sectionId);
    if (targetEl) {
      performScroll(targetEl);
    } else {
      setTimeout(() => {
        const retryEl = document.getElementById(sectionId);
        if (retryEl) {
          performScroll(retryEl);
        }
      }, 100);
    }
  }

  private setupScrollSpy(): void {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;

    const scrollContainer = (document.querySelector('.ts-main-scroll-container') || document.getElementById('main-content')) as HTMLElement | null;
    if (!scrollContainer) return;

    if (this.scrollContainerEl && this.boundScrollListener) {
      this.scrollContainerEl.removeEventListener('scroll', this.boundScrollListener);
    }
    const links = this.sectionLinks();
    this.intersectionObserver = new IntersectionObserver((entries) => {
      this.zone.run(() => {
        const currentLinks = this.sectionLinks();
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            if (id && currentLinks.some(l => l.id === id)) {
              this.activeSection.set(id);
              this.updatePillIndicator();
            }
          }
        }
      });
    }, {
      root: scrollContainer,
      rootMargin: '-10% 0px -70% 0px',
      threshold: 0
    });

    links.forEach(l => {
      const el = document.getElementById(l.id);
      if (el) {
        this.intersectionObserver?.observe(el);
      }
    });

    this.boundScrollListener = () => {
      const currentLinks = this.sectionLinks();
      const hasToolSection = currentLinks.some(l => l.id === 'tool');
      if (hasToolSection && scrollContainer.scrollTop < 80 && this.activeSection() !== 'tool') {
        this.zone.run(() => {
          this.activeSection.set('tool');
          this.updatePillIndicator();
        });
      }
    };
    this.scrollContainerEl = scrollContainer;
    scrollContainer.addEventListener('scroll', this.boundScrollListener, { passive: true });
  }

  private updatePillIndicator(): void {
    const track = this.navTrack()?.nativeElement;
    const btns = this.navLinkBtns();
    if (!track || !btns || btns.length === 0) return;

    const links = this.sectionLinks();
    if (links.length === 0) return;

    let currentId = this.activeSection();
    let activeIdx = links.findIndex(l => l.id === currentId);

    if (activeIdx === -1) {
      const tabId = this.activeTabId();
      if (tabId && links.some(l => l.id === tabId)) {
        currentId = tabId;
      } else {
        currentId = links[0].id;
      }
      this.activeSection.set(currentId);
      activeIdx = links.findIndex(l => l.id === currentId);
    }

    if (activeIdx === -1 || !btns[activeIdx]) {
      this.isIndicatorReady.set(false);
      return;
    }

    const btnEl = btns[activeIdx].nativeElement;
    const left = btnEl.offsetLeft;
    const width = btnEl.offsetWidth;

    if (width > 0) {
      this.indicatorWidth.set(width);
      this.indicatorTransform.set(`translateX(${left}px)`);
      this.isIndicatorReady.set(true);

      if (track.scrollWidth > track.clientWidth) {
        btnEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
    }
  }
}
