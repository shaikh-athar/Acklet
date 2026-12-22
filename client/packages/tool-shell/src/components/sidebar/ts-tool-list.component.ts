import { Component, input, computed, signal, inject, OnInit, isDevMode, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolRegistryItem } from '@acklet/tool-registry';
import { getToolUrl, getToolsHubUrl } from '@acklet/shared';
import { ToolSidebarService } from '../../services/tool-sidebar.service';
import { ToolThemeService } from '../../services/tool-theme.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { TsIconComponent } from '../icon/ts-icon.component';
import { TsAnimatedIconComponent } from '../icon/ts-animated-icon.component';
import { TsToolTileComponent } from '../primitive/ts-tool-tile.component';
import { TsTooltipDirective } from '../primitive/ts-tooltip.directive';

import { TranslocoPipe } from '@jsverse/transloco';
export const FAVORITES_KEY = 'acklet.tools.favorites';
export const RECENT_KEY = 'acklet.tools.recent';

@Component({
  selector: 'ts-tool-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TsIconComponent, TsAnimatedIconComponent, TsToolTileComponent, TsTooltipDirective, TranslocoPipe],
  template: `
    <nav class="ts-tool-list-container" [class.is-rail]="isRail()" [attr.aria-label]="i18n.t('shell.sidebar.toolsNavAria')">
      
      @if (searchQuery().trim()) {
        <!-- Search Results Flat View -->
        <div class="ts-search-results-section">
          <div class="ts-search-results-header">
            <span>{{ i18n.plural(filteredTools().length, 'shell.sidebar.toolsFound') }}</span>
          </div>
          <ul class="ts-tools-group-items" role="list">
            @for (tool of filteredTools(); track tool.slug) {
              <li role="listitem">
                <a 
                  [href]="getToolUrl(tool.slug)" 
                  class="ts-tool-item" 
                  [class.active]="tool.slug === currentSlug()"
                  [attr.aria-current]="tool.slug === currentSlug() ? 'page' : null"
                  [tsTooltip]="isRail() ? (i18n.resolveCategory(tool.category) + ' / ' + i18n.resolveToolName(tool)) : ''"
                  tooltipPosition="right"
                  [attr.aria-label]="i18n.resolveToolName(tool)"
                  [style.--row-accent]="getToolAccent(tool)"
                  [style.--row-accent-soft]="getToolAccentSoft(tool)"
                  (click)="onToolSelect()"
                  (pointerenter)="setHoveredItem('search:' + tool.slug)"
                  (pointerleave)="clearHoveredItem('search:' + tool.slug)"
                  (focusin)="setFocusedItem('search:' + tool.slug)"
                  (focusout)="clearFocusedItem('search:' + tool.slug)"
                >
                  @if (treeMarker() === 'dot' && !isRail()) {
                    <span class="ts-hollow-dot" aria-hidden="true"></span>
                  } @else {
                    <ts-tool-tile
                      [toolId]="tool.slug"
                      [icon]="tool.icon"
                      [name]="i18n.resolveToolName(tool)"
                      [size]="20"
                      [flat]="true"
                      [active]="isItemLogoActive('search:' + tool.slug)"
                    />
                  }
                  @if (!isRail()) {
                    <span class="ts-tool-name">{{ i18n.resolveToolName(tool, true) }}</span>
                    @if (tool.slug === currentSlug()) {
                      <span class="ts-active-dot" aria-hidden="true"></span>
                    }
                  }
                </a>
              </li>
            }
          </ul>
        </div>
      } @else {
        <!-- Saved / Favorites Section (if any favorited tools) -->
        @if (!isRail() && favoriteTools().length > 0) {
          <div class="ts-special-section">
            <button 
              type="button" 
              class="ts-group-header-btn ts-special-header-btn"
              (pointerenter)="setHoveredItem('cat:favorites')"
              (pointerleave)="clearHoveredItem('cat:favorites')"
              (focusin)="setFocusedItem('cat:favorites')"
              (focusout)="clearFocusedItem('cat:favorites')"
              (click)="toggleFavoritesOpen()"
              [attr.aria-expanded]="isFavoritesOpen()"
            >
              <div class="ts-group-header-left">
                <ts-animated-icon
                  name="star"
                  [size]="18"
                  class="ts-special-cat-icon ts-star-icon"
                  [active]="isItemLogoActive('cat:favorites')"
                />
                <span class="ts-group-title">{{ i18n.t('shell.categories.favorites') }}</span>
                <span class="ts-count-pill">{{ i18n.formatNumber(favoriteTools().length) }}</span>
              </div>
              <ts-icon 
                name="chevron-right" 
                [size]="14" 
                class="ts-chevron-icon"
                [class.is-expanded]="isFavoritesOpen()"
                [class.is-collapsed]="!isFavoritesOpen()"
              />
            </button>

            @if (isFavoritesOpen()) {
              <ul class="ts-tools-group-items ts-tree-sub-menu" role="list">
                @for (fav of favoriteTools(); track fav.slug) {
                  <li role="listitem">
                    <a 
                      [href]="getToolUrl(fav.slug)" 
                      class="ts-tool-item" 
                      [class.active]="fav.slug === currentSlug()"
                      [attr.aria-current]="fav.slug === currentSlug() ? 'page' : null"
                      [attr.aria-label]="i18n.resolveToolName(fav)"
                      [style.--row-accent]="getToolAccent(fav)"
                      [style.--row-accent-soft]="getToolAccentSoft(fav)"
                      (click)="onToolSelect()"
                      (pointerenter)="setHoveredItem('fav:' + fav.slug)"
                      (pointerleave)="clearHoveredItem('fav:' + fav.slug)"
                      (focusin)="setFocusedItem('fav:' + fav.slug)"
                      (focusout)="clearFocusedItem('fav:' + fav.slug)"
                    >
                      <ts-tool-tile
                        [toolId]="fav.slug"
                        [icon]="fav.icon"
                        [name]="i18n.resolveToolName(fav)"
                        [size]="20"
                        [flat]="true"
                        [active]="isItemLogoActive('fav:' + fav.slug)"
                      />
                      <span class="ts-tool-name">{{ i18n.resolveToolName(fav, true) }}</span>
                    </a>
                  </li>
                }
              </ul>
            }
          </div>
        }

        <!-- Recent Tools Section (if any recently visited tools) -->
        @if (!isRail() && recentTools().length > 0) {
          <div class="ts-special-section">
            <button 
              type="button" 
              class="ts-group-header-btn ts-special-header-btn"
              (pointerenter)="setHoveredItem('cat:recent')"
              (pointerleave)="clearHoveredItem('cat:recent')"
              (focusin)="setFocusedItem('cat:recent')"
              (focusout)="clearFocusedItem('cat:recent')"
              (click)="toggleRecentOpen()"
              [attr.aria-expanded]="isRecentOpen()"
            >
              <div class="ts-group-header-left">
                <ts-animated-icon
                  name="clock"
                  [size]="18"
                  class="ts-special-cat-icon ts-clock-icon"
                  [active]="isItemLogoActive('cat:recent')"
                />
                <span class="ts-group-title">{{ i18n.t('shell.categories.recent') }}</span>
                <span class="ts-count-pill">{{ i18n.formatNumber(recentTools().length) }}</span>
              </div>
              <ts-icon 
                name="chevron-right" 
                [size]="14" 
                class="ts-chevron-icon"
                [class.is-expanded]="isRecentOpen()"
                [class.is-collapsed]="!isRecentOpen()"
              />
            </button>

            @if (isRecentOpen()) {
              <ul class="ts-tools-group-items ts-tree-sub-menu" role="list">
                @for (rec of recentTools(); track rec.slug) {
                  <li role="listitem">
                    <a 
                      [href]="getToolUrl(rec.slug)" 
                      class="ts-tool-item" 
                      [class.active]="rec.slug === currentSlug()"
                      [attr.aria-current]="rec.slug === currentSlug() ? 'page' : null"
                      [attr.aria-label]="i18n.resolveToolName(rec)"
                      [style.--row-accent]="getToolAccent(rec)"
                      [style.--row-accent-soft]="getToolAccentSoft(rec)"
                      (click)="onToolSelect()"
                      (pointerenter)="setHoveredItem('rec:' + rec.slug)"
                      (pointerleave)="clearHoveredItem('rec:' + rec.slug)"
                      (focusin)="setFocusedItem('rec:' + rec.slug)"
                      (focusout)="clearFocusedItem('rec:' + rec.slug)"
                    >
                      <ts-tool-tile
                        [toolId]="rec.slug"
                        [icon]="rec.icon"
                        [name]="i18n.resolveToolName(rec)"
                        [size]="20"
                        [flat]="true"
                        [active]="isItemLogoActive('rec:' + rec.slug)"
                      />
                      <span class="ts-tool-name">{{ i18n.resolveToolName(rec, true) }}</span>
                    </a>
                  </li>
                }
              </ul>
            }
          </div>
        }

        <!-- Section Label: Categories -->
        @if (!isRail()) {
          <div class="ts-categories-label">{{ i18n.t('shell.sidebar.categoriesHeading') }}</div>
        }

        <!-- Category Tree: nav > ul > li (category) > button + ul (sub menu) > li > a (tool) -->
        <ul class="ts-tree-root-list" role="list">
          @for (group of groupedCategories(); track group.category; let gIdx = $index) {
            <li class="ts-tool-group" role="listitem">
              @if (!isRail()) {
                <button 
                  type="button" 
                  class="ts-group-header-btn"
                  (pointerenter)="setHoveredItem('cat:' + group.category)"
                  (pointerleave)="clearHoveredItem('cat:' + group.category)"
                  (focusin)="setFocusedItem('cat:' + group.category)"
                  (focusout)="clearFocusedItem('cat:' + group.category)"
                  (click)="toggleCategory(group.category)"
                  [attr.aria-expanded]="isCategoryOpen(group.category)"
                  [attr.aria-controls]="'ts-sub-' + group.category"
                >
                  <div class="ts-group-header-left">
                    <ts-animated-icon
                      [name]="categoryIcon(group.category)"
                      [size]="19"
                      class="ts-cat-icon"
                      [active]="isItemLogoActive('cat:' + group.category)"
                    />
                    <span class="ts-group-title">{{ i18n.resolveCategory(group.category) }}</span>
                  </div>
                  <ts-icon 
                    name="chevron-right" 
                    [size]="14" 
                    class="ts-chevron-icon"
                    [class.is-expanded]="isCategoryOpen(group.category)"
                    [class.is-collapsed]="!isCategoryOpen(group.category)"
                  />
                </button>
              }
              
              @if (isRail()) {
                <ul class="ts-tools-group-items" role="list">
                  @for (tool of group.railTools; track tool.slug) {
                    <li role="listitem">
                      <a 
                        [href]="getToolUrl(tool.slug)" 
                        class="ts-tool-item" 
                        [class.active]="tool.slug === currentSlug()"
                        [attr.aria-current]="tool.slug === currentSlug() ? 'page' : null"
                        [tsTooltip]="i18n.resolveCategory(group.category) + ' / ' + i18n.resolveToolName(tool)"
                        tooltipPosition="right"
                        [attr.aria-label]="i18n.resolveToolName(tool)"
                        [style.--row-accent]="getToolAccent(tool)"
                        [style.--row-accent-soft]="getToolAccentSoft(tool)"
                        (click)="onToolSelect()"
                        (pointerenter)="setHoveredItem('rail:' + tool.slug)"
                        (pointerleave)="clearHoveredItem('rail:' + tool.slug)"
                        (focusin)="setFocusedItem('rail:' + tool.slug)"
                        (focusout)="clearFocusedItem('rail:' + tool.slug)"
                      >
                        <ts-tool-tile
                          [toolId]="tool.slug"
                          [icon]="tool.icon"
                          [name]="i18n.resolveToolName(tool)"
                          [size]="20"
                          [flat]="true"
                          [active]="isItemLogoActive('rail:' + tool.slug)"
                        />
                      </a>
                    </li>
                  }
                </ul>
              } @else {
                <div 
                  class="ts-tree-expandable-wrapper"
                  [id]="'ts-sub-' + group.category"
                  [class.is-open]="isCategoryOpen(group.category)"
                >
                  <div class="ts-tree-expandable-inner">
                    <ul 
                      class="ts-tools-group-items ts-tree-sub-menu" 
                      [class.has-active]="groupHasActive(group.tools)"
                      role="list"
                    >
                      @for (tool of group.tools.slice(0, 5); track tool.slug) {
                        <li role="listitem">
                          <a 
                            [href]="getToolUrl(tool.slug)" 
                            class="ts-tool-item" 
                            [class.active]="isToolActive(tool.slug)"
                            [attr.aria-current]="isToolActive(tool.slug) ? 'page' : null"
                            [attr.aria-label]="i18n.resolveToolName(tool)"
                            [style.--row-accent]="getToolAccent(tool)"
                            [style.--row-accent-soft]="getToolAccentSoft(tool)"
                            (click)="onToolSelect()"
                            (pointerenter)="setHoveredItem('cat:' + tool.slug)"
                            (pointerleave)="clearHoveredItem('cat:' + tool.slug)"
                            (focusin)="setFocusedItem('cat:' + tool.slug)"
                            (focusout)="clearFocusedItem('cat:' + tool.slug)"
                          >
                            @if (treeMarker() === 'dot') {
                              <span class="ts-hollow-dot" aria-hidden="true"></span>
                            } @else {
                              <ts-tool-tile
                                [toolId]="tool.slug"
                                [icon]="tool.icon"
                                [name]="i18n.resolveToolName(tool)"
                                [size]="20"
                                [flat]="true"
                                [active]="isItemLogoActive('cat:' + tool.slug)"
                              />
                            }
                            <span class="ts-tool-name">{{ i18n.resolveToolName(tool, true) }}</span>
                            @if (isToolActive(tool.slug)) {
                              <span class="ts-active-dot" aria-hidden="true"></span>
                            }
                          </a>

                          @if (!isRail() && tool.subItems && tool.subItems.length > 0 && tool.slug === currentSlug()) {
                            <ul class="ts-tool-sub-items" role="list">
                              @for (sub of tool.subItems; track sub.id) {
                                <li role="listitem">
                                  <a
                                    [href]="getToolUrl(tool.slug) + sub.path"
                                    class="ts-sub-item"
                                    [class.active]="isCurrentSubPath(sub.path)"
                                    [attr.aria-current]="isCurrentSubPath(sub.path) ? 'page' : null"
                                    [style.--row-accent]="getToolAccent(tool)"
                                    [style.--row-accent-soft]="getToolAccentSoft(tool)"
                                    (click)="onToolSelect()"
                                    (pointerenter)="setHoveredItem('sub:' + tool.slug + sub.path)"
                                    (pointerleave)="clearHoveredItem('sub:' + tool.slug + sub.path)"
                                    (focusin)="setFocusedItem('sub:' + tool.slug + sub.path)"
                                    (focusout)="clearFocusedItem('sub:' + tool.slug + sub.path)"
                                  >
                                    <span class="ts-sub-line" aria-hidden="true"></span>
                                    @if (sub.icon) {
                                      <ts-tool-tile
                                        [toolId]="tool.slug + sub.path"
                                        [icon]="sub.icon"
                                        [name]="i18n.resolveToolName({ slug: tool.slug + sub.path, name: sub.label })"
                                        [size]="15"
                                        [flat]="true"
                                        [active]="isItemLogoActive('sub:' + tool.slug + sub.path)"
                                        class="ts-sub-icon"
                                      />
                                    }
                                    <span class="ts-sub-name">{{ i18n.resolveToolName({ slug: tool.slug + sub.path, name: sub.label }) }}</span>
                                    @if (isCurrentSubPath(sub.path)) {
                                      <span class="ts-active-dot" aria-hidden="true"></span>
                                    }
                                  </a>
                                </li>
                              }
                            </ul>
                          }
                        </li>
                      }
                      @if (group.tools.length > 5) {
                        <li role="listitem">
                          <a 
                            [href]="hubUrl + '?tab=' + encodeCategory(group.category)" 
                            class="ts-tool-item ts-view-all-item"
                            (click)="onToolSelect()"
                          >
                            <span class="ts-view-all-text">{{ i18n.t('shell.sidebar.viewAll') }}</span>
                          </a>
                        </li>
                      }
                    </ul>
                  </div>
                </div>
              }

              @if (isRail() && gIdx < groupedCategories().length - 1) {
                <div class="ts-rail-separator" role="separator"></div>
              }
            </li>
          }
        </ul>
      }
    </nav>
  `,
  styles: [`
    :host {
      display: block;
      background: transparent;
    }

    .ts-tool-list-container {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 0;
      background: transparent;
    }

    .ts-special-section {
      display: flex;
      flex-direction: column;
      margin-bottom: 6px;
    }

    .ts-special-header-btn {
      margin-bottom: 2px;
    }

    .ts-special-cat-icon {
      flex-shrink: 0;
    }

    .ts-star-icon {
      color: #F59E0B;
    }

    .ts-clock-icon {
      color: #3B82F6;
    }

    .ts-count-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 600;
      background: var(--ts-surface-inset, rgba(255, 255, 255, 0.08));
      color: var(--text-3, #71717A);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.08));
      margin-inline-start: 6px;
    }

    .ts-categories-label {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-3, #6B7280);
      padding: 16px 10px 6px;
      text-transform: none;
      letter-spacing: normal;
      user-select: none;
    }

    .ts-tree-root-list {
      display: flex;
      flex-direction: column;
      gap: 16px;
      list-style: none;
      padding: 0;
      margin: 0;
      background: transparent;
    }

    .ts-tool-group {
      display: flex;
      flex-direction: column;
      list-style: none;
      padding: 0;
      margin: 0;
      background: transparent;
    }

    .ts-rail-separator {
      height: 1px;
      background: var(--ts-tree-line, rgba(15, 23, 42, 0.08));
      margin: 8px auto;
      width: 28px;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .ts-rail-separator {
      background: var(--ts-tree-line, rgba(255, 255, 255, 0.08));
    }

    /* Category header button: 36px, radius 10px, thin stroke muted icon, 14px 500 --text-2 */
    .ts-group-header-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      height: 36px;
      padding: 0 10px;
      background: transparent;
      border: none;
      outline: none;
      color: var(--text-2, #52525B);
      cursor: pointer;
      border-radius: 10px;
      user-select: none;
      transition: background-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  transform var(--ts-dur-press, 150ms) var(--ts-ease);
    }

    @media (hover: hover) {
      .ts-group-header-btn:hover {
        background: var(--ts-row-hover, rgba(15, 23, 42, 0.05));
        color: var(--text, #09090B);
      }
      .ts-group-header-btn:hover .ts-cat-icon,
      .ts-group-header-btn:hover .ts-special-cat-icon {
        color: var(--accent, #2563EB);
      }
      .ts-group-header-btn:hover .ts-chevron-icon {
        opacity: 1;
      }
    }

    .ts-group-header-btn:active {
      transform: scale(0.98);
    }

    .ts-group-header-btn:focus-visible {
      outline: 2px solid var(--accent-strong) !important;
      outline-offset: 1px;
    }

    .ts-group-header-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .ts-cat-icon {
      width: 20px;
      height: 20px;
      flex-shrink: 0;
      color: var(--text-3, #8E8E93);
      transition: color var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    .ts-group-title {
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 14px;
      font-weight: 500;
      line-height: 20px;
      color: var(--text-2, #52525B);
    }

    :host-context([data-theme="dark"]) .ts-group-title {
      color: var(--text-2, #B3B3B8);
    }

    /* Chevron at right end (14px, rotates 90deg when open) */
    .ts-chevron-icon {
      color: var(--text-3, #8E8E93);
      width: 14px;
      height: 14px;
      flex-shrink: 0;
      opacity: 0;
      transition: transform 200ms var(--ts-ease-out, cubic-bezier(0.22, 1, 0.36, 1)),
                  opacity 150ms var(--ts-ease);
    }

    .ts-chevron-icon.is-expanded {
      transform: rotate(90deg);
      opacity: 0.7;
    }

    .ts-chevron-icon.is-collapsed {
      opacity: 0.7;
    }

    .ts-group-header-btn:focus-visible .ts-chevron-icon {
      opacity: 1;
    }

    /* Group expand/collapse: grid-template-rows 0fr to 1fr in 220ms */
    .ts-tree-expandable-wrapper {
      display: grid;
      grid-template-rows: 0fr;
      transition: grid-template-rows 220ms var(--ts-ease-out);
      overflow: hidden;
    }

    .ts-tree-expandable-wrapper.is-open {
      grid-template-rows: 1fr;
    }

    .ts-tree-expandable-inner {
      min-height: 0;
      overflow: hidden;
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-tree-expandable-wrapper {
        transition: none !important;
      }
      .ts-chevron-icon {
        transition: none !important;
      }
    }

    .ts-tools-group-items {
      display: flex;
      flex-direction: column;
      gap: 2px;
      list-style: none;
      padding: 0;
      margin: 0;
    }

    /* Guide Line: 1px hairline gray centered under category icon (center of 10px pad + 20px icon = 20px).
       8px gap between category row and its first tool.
       Child rows start 10px to the right of the line and indent 24px from category text.
    */
    .ts-tree-sub-menu {
      margin-top: 8px;
      margin-inline-start: 20px;
      padding-inline-start: 10px;
      border-inline-start: 1px solid var(--ts-tree-line, rgba(15, 23, 42, 0.08));
      position: relative;
    }

    .ts-tree-sub-menu.has-active {
      border-inline-start-color: var(--accent-border);
    }

    .ts-tree-sub-menu > li {
      list-style: none;
      padding: 0;
      margin: 0;
    }

    /* Tool item row: 36px, radius 10px, padding 0 10px, icon 20px, gap 12px, text 14.5px/20px 400 --text-2 */
    .ts-tool-item {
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
      position: relative;
      cursor: pointer;
      user-select: none;
      box-sizing: border-box;
      transition: background-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  transform var(--ts-dur-press, 150ms) var(--ts-ease);
    }

    @media (hover: hover) {
      .ts-tool-item:hover {
        background: var(--tool-accent-soft, var(--row-accent-soft, rgba(37, 99, 235, 0.08)));
        color: var(--tool-accent, var(--row-accent, #2563EB)) !important;
        text-decoration: none !important;
      }
      .ts-tool-item:hover .ts-tool-name {
        color: var(--tool-accent, var(--row-accent, #2563EB)) !important;
        text-decoration: none !important;
      }
      .ts-tool-item:hover ts-tool-tile {
        color: var(--tool-accent, var(--row-accent, #2563EB)) !important;
      }
      .ts-tool-item:hover .ts-hollow-dot {
        border-color: var(--tool-accent, var(--row-accent, #2563EB)) !important;
      }
    }

    .ts-tool-item:active {
      transform: scale(0.98);
    }

    .ts-tool-item.active {
      background: var(--tool-accent-soft, var(--row-accent-soft, var(--accent-soft, rgba(37, 99, 235, 0.08))));
      color: var(--text, #09090B);
      font-weight: 500;
    }

    .ts-tool-item.active ts-tool-tile {
      color: var(--tool-accent, var(--row-accent, #2563EB));
    }

    .ts-tool-item.active .ts-hollow-dot {
      border-color: var(--tool-accent, var(--row-accent, #2563EB));
    }

    :host-context([data-theme="dark"]) .ts-tool-item {
      color: var(--text-2, #B3B3B8);
    }

    :host-context([data-theme="dark"]) .ts-tool-item:hover {
      background: var(--tool-accent-soft, var(--row-accent-soft, rgba(59, 130, 246, 0.14)));
      color: var(--tool-accent, var(--row-accent, #60A5FA)) !important;
    }

    :host-context([data-theme="dark"]) .ts-tool-item:hover .ts-tool-name {
      color: var(--tool-accent, var(--row-accent, #60A5FA)) !important;
      text-decoration: none !important;
    }

    :host-context([data-theme="dark"]) .ts-tool-item:hover ts-tool-tile {
      color: var(--tool-accent, var(--row-accent, #60A5FA)) !important;
    }

    :host-context([data-theme="dark"]) .ts-tool-item.active {
      background: var(--tool-accent-soft, var(--row-accent-soft, rgba(59, 130, 246, 0.14)));
      color: var(--text, #FCFCFC);
    }

    .ts-tool-item:focus-visible {
      outline: 2px solid var(--row-accent, var(--accent-strong)) !important;
      outline-offset: 1px;
    }

    /* Long name right fade mask (no ellipsis) */
    .ts-tool-name {
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 14.5px;
      line-height: 20px;
      font-weight: 400;
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent);
      -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent);
    }

    .ts-tool-item.active .ts-tool-name {
      font-weight: 500;
    }

    /* 6px accent dot at right end */
    .ts-active-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--row-accent, var(--accent));
      flex-shrink: 0;
    }

    /* Marker dot option: 6px hollow circle, 1.5px border, muted */
    .ts-hollow-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      border: 1.5px solid var(--text-3, #8E8E93);
      box-sizing: border-box;
      margin: 0 7px;
      flex-shrink: 0;
      transition: border-color 150ms var(--ts-ease);
    }

    /* View all link */
    .ts-view-all-item {
      color: var(--text-3, #6B7280);
      font-size: 13.5px;
      font-weight: 400;
    }

    .ts-view-all-text {
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      font-size: 13.5px;
      color: var(--text-3, #6B7280);
    }

    /* Collapsed Rail styling */
    .ts-tool-list-container.is-rail .ts-tool-item {
      justify-content: center;
      padding: 0;
      width: 40px;
      height: 40px;
      margin: 0 auto;
      border-radius: 10px;
    }

    /* Sub-items styling */
    .ts-tool-sub-items {
      display: flex;
      flex-direction: column;
      list-style: none;
      padding: 3px 0 3px 26px;
      margin: 0;
      gap: 2px;
      position: relative;
    }

    .ts-sub-item {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 30px;
      padding: 0 10px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 400;
      color: var(--text-2, #6B7280);
      text-decoration: none;
      transition: all 150ms var(--ts-ease, cubic-bezier(0.16, 1, 0.3, 1));
      position: relative;
    }

    .ts-sub-item:hover {
      background: var(--tool-accent-soft, var(--row-accent-soft, rgba(37, 99, 235, 0.08)));
      color: var(--tool-accent, var(--row-accent, #2563EB)) !important;
      text-decoration: none !important;
    }

    .ts-sub-item:hover .ts-sub-name,
    .ts-sub-item:hover .ts-sub-icon {
      color: var(--tool-accent, var(--row-accent, #2563EB)) !important;
      text-decoration: none !important;
    }

    .ts-sub-item.active {
      background: var(--tool-accent-soft, var(--row-accent-soft, var(--accent-soft, rgba(37, 99, 235, 0.08))));
      color: var(--tool-accent, var(--row-accent, #2563EB));
      font-weight: 500;
    }

    :host-context([data-theme="dark"]) .ts-sub-item {
      color: var(--text-3, #9CA3AF);
    }

    :host-context([data-theme="dark"]) .ts-sub-item:hover {
      background: var(--tool-accent-soft, var(--row-accent-soft, rgba(59, 130, 246, 0.14)));
      color: var(--tool-accent, var(--row-accent, #60A5FA)) !important;
    }

    :host-context([data-theme="dark"]) .ts-sub-item:hover .ts-sub-name,
    :host-context([data-theme="dark"]) .ts-sub-item:hover .ts-sub-icon {
      color: var(--tool-accent, var(--row-accent, #60A5FA)) !important;
      text-decoration: none !important;
    }

    :host-context([data-theme="dark"]) .ts-sub-item.active {
      background: var(--tool-accent-soft, var(--row-accent-soft, rgba(59, 130, 246, 0.14)));
      color: var(--tool-accent, var(--row-accent, #60A5FA));
    }

    .ts-sub-line {
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--border, rgba(0, 0, 0, 0.2));
      flex-shrink: 0;
    }

    .ts-sub-item.active .ts-sub-line {
      background: var(--row-accent, var(--accent));
    }

    .ts-sub-icon {
      flex-shrink: 0;
      opacity: 0.8;
    }

    .ts-sub-name {
      flex: 1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .ts-search-results-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .ts-search-results-header {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-3, #71717A);
      padding: 4px 10px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
  `]
})
export class TsToolListComponent implements OnInit {
  private readonly sidebarService = inject(ToolSidebarService, { optional: true });
  private readonly themeService = inject(ToolThemeService);
  readonly i18n = inject(ToolI18nService);

  readonly tools = input<ToolRegistryItem[]>([]);
  readonly currentSlug = input<string>('');
  readonly isRail = input<boolean>(false);
  readonly searchQuery = input<string>('');

  readonly getToolUrl = getToolUrl;
  readonly hubUrl = getToolsHubUrl();

  readonly hoveredItemKey = signal<string | null>(null);
  readonly focusedItemKey = signal<string | null>(null);

  setHoveredItem(key: string): void {
    this.hoveredItemKey.set(key);
  }

  clearHoveredItem(key: string): void {
    if (this.hoveredItemKey() === key) {
      this.hoveredItemKey.set(null);
    }
  }

  setFocusedItem(key: string): void {
    this.focusedItemKey.set(key);
  }

  clearFocusedItem(key: string): void {
    if (this.focusedItemKey() === key) {
      this.focusedItemKey.set(null);
    }
  }

  isItemLogoActive(key: string): boolean {
    return this.hoveredItemKey() === key || this.focusedItemKey() === key;
  }

  getToolAccent(_tool: ToolRegistryItem): string {
    return this.themeService.effectiveTheme() === 'dark' ? '#60A5FA' : '#2563EB';
  }

  getToolAccentSoft(_tool: ToolRegistryItem): string {
    return this.themeService.effectiveTheme() === 'dark'
      ? 'rgba(59, 130, 246, 0.14)'
      : 'rgba(37, 99, 235, 0.08)';
  }

  isToolActive(toolSlug: string): boolean {
    if (this.currentSlug() !== toolSlug) return false;
    if (typeof window === 'undefined') return true;
    const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
    return path === '' || path === '/' || path === `/${toolSlug.toLowerCase()}` || path === `/tools/${toolSlug.toLowerCase()}`;
  }

  isCurrentSubPath(path: string): boolean {
    if (typeof window === 'undefined') return false;
    const current = window.location.pathname.toLowerCase().replace(/\/$/, '');
    const target = path.toLowerCase().replace(/\/$/, '');
    if (current === target || current.endsWith(target)) return true;
    const cleanTarget = target.replace(/^\//, '');
    return cleanTarget.length > 2 && current.includes(cleanTarget);
  }

  onToolSelect(): void {
    this.sidebarService?.closeMobileDrawer();
  }

  readonly treeMarker = signal<'icon' | 'dot'>('icon');

  readonly favoriteSlugs = signal<string[]>([]);
  readonly recentSlugs = signal<string[]>([]);
  readonly isFavoritesOpen = signal<boolean>(true);
  readonly isRecentOpen = signal<boolean>(true);

  toggleFavoritesOpen(): void {
    this.isFavoritesOpen.update(v => !v);
  }

  toggleRecentOpen(): void {
    this.isRecentOpen.update(v => !v);
  }

  readonly favoriteTools = computed<ToolRegistryItem[]>(() => {
    const slugs = new Set(this.favoriteSlugs());
    return this.tools().filter(t => slugs.has(t.slug));
  });

  readonly recentTools = computed<ToolRegistryItem[]>(() => {
    const current = this.currentSlug();
    const map = new Map(this.tools().map(t => [t.slug, t]));
    return this.recentSlugs()
      .filter(s => s !== current)
      .map(s => map.get(s))
      .filter((t): t is ToolRegistryItem => !!t)
      .slice(0, 4);
  });

  private loadFavorites(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(FAVORITES_KEY);
        if (raw) {
          this.favoriteSlugs.set(JSON.parse(raw));
        }
      }
    } catch {}
  }

  private loadAndTrackRecents(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(RECENT_KEY);
        let list: string[] = raw ? JSON.parse(raw) : [];
        const current = this.currentSlug();
        if (current) {
          list = [current, ...list.filter(s => s !== current)].slice(0, 8);
          window.localStorage.setItem(RECENT_KEY, JSON.stringify(list));
        }
        this.recentSlugs.set(list);
      }
    } catch {}
  }

  categoryIcon(category: string): string {
    const norm = (category || '').trim().toLowerCase();
    if (norm === 'utilities') return 'boxes';
    if (norm === 'developer') return 'terminal';
    if (norm === 'formatters') return 'code';
    if (norm === 'security') return 'shield-check';
    if (norm === 'media') return 'image';
    if (norm === 'images') return 'crop';
    if (norm === 'design') return 'palette';
    if (norm === 'diagnostics') return 'gauge';
    if (norm === 'converters') return 'refresh-cw';
    if (norm === 'documents') return 'file-text';
    if (norm === 'calculators') return 'sliders-horizontal';
    if (norm === 'ai') return 'sparkles';
    if (norm === 'links/web' || norm === 'links' || norm === 'web') return 'link';
    return 'activity';
  }

  encodeCategory(category: string): string {
    return encodeURIComponent(category.toLowerCase());
  }

  groupHasActive(tools: ToolRegistryItem[]): boolean {
    const slug = this.currentSlug();
    return tools.some(t => t.slug === slug);
  }

  // Collapsed categories state (current category open by default)
  readonly collapsedCategories = signal<Set<string>>(new Set());

  ngOnInit(): void {
    // Check dev-mode marker query: ?tree=icon|dot
    if (isDevMode() && typeof window !== 'undefined' && window.location) {
      try {
        const params = new URLSearchParams(window.location.search);
        const marker = params.get('tree');
        if (marker === 'dot' || marker === 'icon') {
          this.treeMarker.set(marker);
        }
      } catch { }
    }

    const currentTool = this.tools().find(t => t.slug === this.currentSlug());
    const currentCat = currentTool?.category || 'Utilities';

    // Start with all open by default, and ensure active tool's category is explicitly open
    this.collapsedCategories.update(set => {
      const next = new Set(set);
      next.delete(currentCat);
      return next;
    });

    this.loadFavorites();
    this.loadAndTrackRecents();

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === FAVORITES_KEY) {
          this.loadFavorites();
        }
      });
    }
  }

  toggleCategory(category: string): void {
    this.collapsedCategories.update(set => {
      const next = new Set(set);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  }

  isCategoryOpen(category: string): boolean {
    return !this.collapsedCategories().has(category);
  }

  readonly filteredTools = computed(() => {
    const q = this.searchQuery().toLowerCase().trim();
    if (!q) return this.tools();
    return this.tools().filter(t => {
      const localName = this.i18n.resolveToolName(t, true).toLowerCase();
      const fullLocalName = this.i18n.resolveToolName(t).toLowerCase();
      const localCat = this.i18n.resolveCategory(t.category).toLowerCase();
      const localDesc = this.i18n.resolveToolText(t.slug, 'shortDescription', t.shortDescription || '').toLowerCase();
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.shortDescription && t.shortDescription.toLowerCase().includes(q)) ||
        localName.includes(q) ||
        fullLocalName.includes(q) ||
        localCat.includes(q) ||
        localDesc.includes(q)
      );
    });
  });

  readonly groupedCategories = computed(() => {
    const tools = this.filteredTools();
    const order = ['Utilities', 'Developer', 'Formatters', 'Security', 'Media', 'Calculators', 'AI'];

    const map = new Map<string, ToolRegistryItem[]>();
    for (const tool of tools) {
      const cat = tool.category || 'Utilities';
      if (!map.has(cat)) {
        map.set(cat, []);
      }
      map.get(cat)!.push(tool);
    }

    const categories: { category: string; tools: ToolRegistryItem[]; railTools: ToolRegistryItem[] }[] = [];
    for (const cat of order) {
      if (map.has(cat) && map.get(cat)!.length > 0) {
        const items = map.get(cat)!;
        categories.push({ category: cat, tools: items, railTools: items.slice(0, 5) });
        map.delete(cat);
      }
    }

    for (const [cat, items] of map.entries()) {
      if (items.length > 0) {
        categories.push({ category: cat, tools: items, railTools: items.slice(0, 5) });
      }
    }

    return categories;
  });
}

