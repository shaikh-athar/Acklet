// packages/tool-shell/src/hub/hub-home.component.ts
import {
  Component,
  signal,
  computed,
  OnInit,
  OnDestroy,
  HostListener,
  ElementRef,
  viewChild,
  inject,
  NgZone,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  getAllTools,
  POPULAR_WORKFLOWS,
  type PopularWorkflowChain,
  ToolRegistryItem,
} from '@acklet/tool-registry';
import { getToolUrl, matchOperationSearch, OperationSearchDecision, tKey } from '@acklet/shared';
import { getCategoryAccent, resolveToolIconEntry } from '@acklet/icons';
import { TsIconComponent } from '../components/icon/ts-icon.component';
import { TsPillTabsComponent, PillTabItem } from '../components/primitive/ts-pill-tabs.component';
import { TsEmptyStateComponent } from '../components/primitive/ts-empty-state.component';
import { TsToolTileComponent } from '../components/primitive/ts-tool-tile.component';
import { TsHeaderUtilityBarComponent } from '../components/topbar/ts-header-utility-bar.component';
import { ToolCapsuleService } from '../services/tool-capsule.service';
import { EcosystemNavigationService } from '../services/ecosystem-navigation.service';
import { ToolThemeService } from '../services/tool-theme.service';
import { ToolI18nService } from '../services/tool-i18n.service';
import { HlmItemImports } from '../helm/item';
import { HlmBadgeImports } from '../helm/badge';
import { HlmKbdImports } from '../helm/kbd';
import { HlmSkeletonImports } from '../helm/skeleton';
import { HlmInputGroupImports } from '../helm/input-group';

const FAVORITES_KEY = 'acklet.tools.favorites';
const RECENT_KEY = 'acklet.tools.recent';
const STUDIO_PARENT_SLUGS = new Set(['color-studio', 'device-studio']);

const COMPACT_HUB_DESCRIPTIONS: Readonly<Record<string, string>> = {
  clipboard: 'tools.clipboard.hubDescription',
  'qr-generator': 'tools.qr-generator.hubDescription',
  'barcode-generator': 'tools.barcode-generator.hubDescription',
  datalens: 'tools.datalens.hubDescription',
  'color-studio': 'tools.color-studio.hubDescription',
  'device-studio': 'tools.device-studio.hubDescription',
  'temp-email': 'tools.temp-email.hubDescription',
  'file-converter': 'tools.file-converter.hubDescription',
  'url-shortener': 'tools.url-shortener.hubDescription',
  'timezone-converter': 'tools.timezone-converter.hubDescription',
  'background-remover': 'tools.background-remover.hubDescription',
  'watermark-remover': 'tools.watermark-remover.hubDescription',
  'image-converter': 'tools.image-converter.hubDescription',
  'image-compressor': 'tools.image-compressor.hubDescription',
  'passport-photo': 'tools.passport-photo.hubDescription',
  'pdf-merge': 'tools.pdf-merge.hubDescription',
  'pdf-split': 'tools.pdf-split.hubDescription',
  'photo-metadata': 'tools.photo-metadata.hubDescription',
  'pdf-compress': 'tools.pdf-compress.hubDescription',
  'pdf-organize': 'tools.pdf-organize.hubDescription',
  'pdf-crop': 'tools.pdf-crop.hubDescription',
  'audio-trimmer': 'tools.audio-trimmer.hubDescription',
  'audio-converter': 'tools.audio-converter.hubDescription',
  'translate-files': 'tools.translate-files.hubDescription',
};

const STUDIO_SUBTOOL_DESCRIPTIONS: Readonly<Record<string, string>> = {
  'color-studio/color-picker': 'tools.color-studio/color-picker.shortDescription',
  'color-studio/image-extractor': 'tools.color-studio/image-extractor.shortDescription',
  'color-studio/gradient-generator': 'tools.color-studio/gradient-generator.shortDescription',
  'color-studio/contrast-checker': 'tools.color-studio/contrast-checker.shortDescription',
  'color-studio/palette-generator': 'tools.color-studio/palette-generator.shortDescription',
  'color-studio/vision-simulator': 'tools.color-studio/vision-simulator.shortDescription',
  'device-studio/webcam': 'tools.device-studio/webcam.shortDescription',
  'device-studio/microphone': 'tools.device-studio/microphone.shortDescription',
  'device-studio/speaker': 'tools.device-studio/speaker.shortDescription',
  'device-studio/speed': 'tools.device-studio/speed.shortDescription',
  'device-studio/ip': 'tools.device-studio/ip.shortDescription',
  'device-studio/screen': 'tools.device-studio/screen.shortDescription',
};

function expandStudioSubTools(parent: ToolRegistryItem): ToolRegistryItem[] {
  const baseOrder = parent.slug === 'color-studio' ? 4 : 4.8;
  return (parent.subItems ?? []).map((sub, idx) => {
    const slug = `${parent.slug}${sub.path}`;
    const shortDescription = STUDIO_SUBTOOL_DESCRIPTIONS[slug] ?? parent.shortDescription;
    return {
      ...parent,
      id: `${parent.id}-${sub.id}`,
      name: sub.label,
      slug,
      shortDescription,
      description: shortDescription,
      icon: sub.icon ?? parent.icon,
      order: Number((baseOrder + (idx + 1) * 0.01).toFixed(2)),
      subItems: undefined,
      seo: {
        title: `tools.${slug}.name`,
        description: shortDescription,
        keywords: [tKey(sub.label).toLowerCase(), tKey(parent.name).toLowerCase(), parent.category.toLowerCase()],
      },
    };
  });
}

@Component({
  selector: 'hub-home',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TsIconComponent,
    TsPillTabsComponent,
    TsEmptyStateComponent,
    TsToolTileComponent,
    TsHeaderUtilityBarComponent,
    HlmItemImports,
    HlmBadgeImports,
    HlmKbdImports,
    HlmSkeletonImports,
    HlmInputGroupImports
  ],
  template: `
    <div class="hub-page-root" [class.is-navigating]="isNavigating()">
      <!-- Screen reader announcement -->
      <div class="sr-only" aria-live="polite" aria-atomic="true">
        {{ ariaLiveAnnouncement() }}
      </div>

      <!-- ══════════════════════════════════════════════════════ -->
      <!-- A) FIXED TOP AREA (Sticky Header)                      -->
      <!-- ══════════════════════════════════════════════════════ -->
      <header class="hub-header-sticky">
        <div class="hub-header-inner">
          <!-- 1. Page Title & 2. Subtitle + Quick Theme Toggle -->
          <div class="hub-header-top-row">
            <div class="hub-titles">
              <h1 class="hub-heading">{{ t('shell.hub.heading', 'Tools') }}</h1>
              <p class="hub-subheading">
                {{ t('shell.hub.subheading', 'Simple, private tools for everyday work. No sign-up.') }}
              </p>
            </div>
            <div class="hub-header-actions">
              <ts-header-utility-bar />
            </div>
          </div>

          <!-- Search Bar with Kbd Hint -->
          <div class="hub-search-box">
            <div hlmInputGroup class="hub-input-group">
              <div hlmInputGroupAddon align="inline-start" class="hub-search-start-addon">
                <ts-icon name="search" [size]="16" class="hub-search-icon" />
              </div>

              <input
                #searchInput
                hlmInputGroupInput
                type="text"
                [placeholder]="t('shell.hub.searchPlaceholder', 'Search tools')"
                [ngModel]="searchQuery()"
                (ngModelChange)="onSearchInput($event)"
                (keydown.enter)="onSearchSubmit($event)"
                [attr.aria-label]="t('shell.hub.searchAria', 'Search tools and operations')"
                class="hub-search-input no-focus-ring"
              />

              <div hlmInputGroupAddon align="inline-end" class="hub-search-end-addon">
                @if (searchQuery()) {
                  <button
                    type="button"
                    class="hub-clear-btn"
                    (click)="clearSearch()"
                    [attr.aria-label]="t('shell.hub.clearSearch', 'Clear search')"
                  >
                    <ts-icon name="x" [size]="14" />
                  </button>
                } @else {
                  <kbd hlmKbd class="hub-kbd-hint hide-mobile">/</kbd>
                }
              </div>
            </div>
          </div>

          @if (debouncedQuery().trim() && operationDecision().matches.length > 0) {
            <div class="hub-op-suggestions" role="region" [attr.aria-label]="t('shell.hub.matchingOperationsAria', 'Matching operations')">
              <span class="hub-op-suggest-label">
                {{ operationDecision().outcome === 'disambiguate' ? t('shell.hub.chooseMatchingTask', 'Choose matching task:') : t('shell.hub.directTask', 'Direct task:') }}
              </span>
              <div class="hub-op-chips">
                @for (item of operationDecision().matches; track item.operation.id) {
                  <a
                    class="hub-op-chip"
                    [href]="item.url"
                    [title]="item.operation.title"
                  >
                    <ts-icon name="arrow-right" [size]="12" />
                    <span>{{ item.operation.h1 }}</span>
                  </a>
                }
              </div>
            </div>
          }

          <!-- 4. One Tab Row Only (Segmented Pill Tabs) + Small Result Count with Fade Swap -->
          <div class="hub-tabs-row">
            <div class="hub-tabs-track">
              <ts-pill-tabs
                [tabs]="tabsList()"
                [activeTabId]="activeTab()"
                [ariaLabel]="t('shell.hub.filterToolsAria', 'Filter tools')"
                (tabChange)="selectTab($event)"
              />
            </div>
            <div class="hub-result-count" aria-hidden="true">
              <span class="hub-count-num">
                {{ formatNumber(displayedTools().length) }}
              </span>
              <span>{{ pluralWord(displayedTools().length, 'shell.hub.toolCountWord', 'tool', 'tools') }}</span>
            </div>
          </div>
        </div>
      </header>

      <!-- ══════════════════════════════════════════════════════ -->
      <!-- B) SCROLLABLE AREA: Flat Container-Queried Grid (Max 2) -->
      <!-- ══════════════════════════════════════════════════════ -->
      <section class="hub-content-scrollable" #gridContainer>
        <div class="hub-content-inner">
        @if (activeTab() === 'all' && !debouncedQuery().trim() && !isLoading()) {
          <section
            class="hub-workflows-strip"
            role="region"
            [attr.aria-label]="t('shell.hub.popularWorkflows', 'Popular workflows')"
          >
            <div class="hub-workflows-header">
              <span class="hub-workflows-label">
                {{ t('shell.hub.popularWorkflows', 'Popular workflows') }}
              </span>
            </div>
            <div class="hub-workflows-track">
              @for (wf of popularWorkflows; track wf.id) {
                <div class="hub-workflow-card">
                  <span class="hub-workflow-title">{{ wf.title }}</span>
                  <div class="hub-workflow-steps">
                    @for (step of wf.steps; track step.slug; let last = $last) {
                      <a
                        [href]="getToolHref(step.slug)"
                        class="hub-workflow-chip"
                        (click)="onWorkflowStepClick($event, step.slug)"
                      >
                        <span>{{ step.label }}</span>
                      </a>
                      @if (!last) {
                        <ts-icon name="chevron-right" [size]="12" class="hub-workflow-sep" />
                      }
                    }
                  </div>
                </div>
              }
            </div>
          </section>
        }

        @if (isLoading()) {
          <!-- Skeleton Loading State (Only on first initial load) -->
          <div class="hub-tools-grid" aria-busy="true">
            @for (sk of [1, 2, 3, 4, 5, 6]; track sk) {
              <div class="hub-skeleton-item">
                <div hlmSkeleton class="hub-skeleton-media"></div>
                <div class="hub-skeleton-content">
                  <div hlmSkeleton class="hub-skeleton-title"></div>
                  <div hlmSkeleton class="hub-skeleton-desc"></div>
                </div>
              </div>
            }
          </div>
        } @else if (displayedTools().length === 0) {
          <!-- Empty States -->
          <div class="hub-empty-state-wrapper">
            @if (activeTab() === 'favorites') {
              <ts-empty-state
                icon="star"
                [title]="t('shell.hub.emptyFavTitle', 'No favorites yet')"
                [description]="t('shell.hub.emptyFavDesc', 'Tap the star on any tool to save it here for quick access.')"
              />
            } @else if (activeTab() === 'recent') {
              <ts-empty-state
                icon="history"
                [title]="t('shell.hub.emptyRecentTitle', 'No recent tools')"
                [description]="t('shell.hub.emptyRecentDesc', 'Tools you open will show here.')"
              />
            } @else {
              <ts-empty-state
                icon="search"
                [title]="t('shell.hub.emptySearchTitle', 'No tools found')"
                [description]="getEmptySearchDescription()"
                [actionLabel]="t('shell.hub.clearSearch', 'Clear search')"
                (action)="clearAllFilters()"
              />
            }
          </div>
        } @else {
          <!-- Flat 1-or-2 Column Grid of Spartan Item Rows with FLIP & Spotlight -->
          <div 
            class="hub-tools-grid"
            role="list"
            [attr.data-tab-token]="activeTab()"
          >
            @for (tool of displayedTools(); track tool.slug; let idx = $index) {
              <a
                hlm-item
                variant="outline"
                [href]="getToolHref(tool.slug)"
                class="hub-tool-row-link group"
                role="listitem"
                [class.is-favorite]="isFavorite(tool.slug)"
                [attr.data-slug]="tool.slug"
                [attr.data-index]="idx"
                [class.is-entering]="enteringSlugs().has(tool.slug)"
                [class.is-leaving]="leavingSlugs().has(tool.slug)"
                [style.--stagger-delay.ms]="idx < 8 ? idx * 30 : 240"
                [style.--row-accent]="getToolAccent(tool).base"
                [style.--row-accent-strong]="getToolAccent(tool).strong"
                [style.--row-accent-soft]="getToolAccent(tool).soft"
                [style.--row-accent-border]="getToolAccent(tool).border"
                [style.--row-accent-glow]="getToolAccent(tool).glow"
                [style.--row-tile-bg]="getToolAccent(tool).solidBg"
                [style.--row-tile-hover]="getToolAccent(tool).solidHover"
                [style.--row-tile-ink]="getToolAccent(tool).solidInk"
                [style.--accent]="getToolAccent(tool).base"
                [style.--accent-strong]="getToolAccent(tool).strong"
                [style.--accent-soft]="getToolAccent(tool).soft"
                [style.--accent-border]="getToolAccent(tool).border"
                [style.--accent-glow]="getToolAccent(tool).glow"
                (click)="onToolClick($event, tool)"
                (keydown)="onRowKeyDown($event, idx)"
                (pointerenter)="onToolHover(tool)"
                (pointerleave)="hoveredToolSlug.set(null)"
                (focusin)="onToolFocus(tool)"
                (focusout)="onRowFocusOut($event, tool.slug)"
              >
                <!-- Component Card Header: Icon Tile + Right Actions -->
                <div class="hub-card-header-row">
                  <hlm-item-media>
                    <ts-tool-tile
                      [toolId]="tool.slug"
                      [icon]="tool.icon"
                      [name]="getToolName(tool)"
                      [category]="tool.category"
                      [size]="46"
                      [active]="hoveredToolSlug() === tool.slug || focusedToolSlug() === tool.slug"
                      class="hub-row-icon-tile"
                    />
                  </hlm-item-media>

                  <!-- Top-Right Actions: Favorite Star Button + Open Arrow Icon -->
                  <hlm-item-actions>
                    <button
                      type="button"
                      class="hub-star-btn"
                      [class.is-favorite]="isFavorite(tool.slug)"
                      (click)="toggleFavorite($event, tool.slug)"
                      [attr.aria-label]="isFavorite(tool.slug) ? t('shell.hub.removeFavoriteAria', 'Remove ' + getToolName(tool) + ' from favorites', { name: getToolName(tool) }) : t('shell.hub.addFavoriteAria', 'Add ' + getToolName(tool) + ' to favorites', { name: getToolName(tool) })"
                      [title]="t('shell.hub.toggleFavoriteTitle', 'Toggle favorite')"
                    >
                      <svg
                        class="hub-star-icon"
                        viewBox="0 0 24 24"
                        width="16"
                        height="16"
                        aria-hidden="true"
                      >
                        <polygon
                          points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
                          stroke-width="2"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                        />
                      </svg>
                    </button>

                    <div class="hub-open-arrow" aria-hidden="true">
                      <ts-icon name="arrow-up-right" [size]="16" />
                    </div>
                  </hlm-item-actions>
                </div>

                <!-- Component Card Body: Full-Width Title + Clean 1-2 Line Description -->
                <hlm-item-content>
                  <div class="hub-row-title-line">
                    <span hlmItemTitle class="hub-tool-name" [innerHTML]="highlightMatch(getToolName(tool))"></span>
                  </div>
                  <p hlmItemDescription class="hub-tool-desc" [innerHTML]="highlightMatch(getToolShortDescription(tool))"></p>
                </hlm-item-content>
              </a>
            }
          </div>
        }
        </div>
      </section>
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      color: var(--text, #18181B);
      font-family: var(--font-body, "Scoutie Sans", sans-serif);
      position: relative;
      background-color: transparent;
      min-height: 0;
      overflow: hidden;

      /* ══ Theme Tokens ══════════════════════════════════ */
      --bg-base: var(--page-bg, #F8FAFC);
      --grid-line: rgba(0, 0, 0, 0.06);
    }

    /* Dark Mode Theming (using existing dark theme selectors) */
    :host-context([data-theme="dark"]),
    [data-theme="dark"] :host,
    :host([data-theme="dark"]) {
      background-color: transparent;
      --bg-base: var(--page-bg, #090D16);
      --grid-line: rgba(255, 255, 255, 0.07);
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .hub-page-root {
      width: 100%;
      height: 100%;
      min-height: 0;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 0px;
      overflow: hidden;
      box-sizing: border-box;
      transition: opacity 200ms ease-out;
      position: relative;
      isolation: isolate;
    }

    .hub-page-root.is-navigating {
      opacity: 0.65;
      pointer-events: none;
    }

    /* ══════════════════════════════════════════════════════════ */
    /* A) FIXED TOP AREA (Non-scrolling transparent header)      */
    /* ══════════════════════════════════════════════════════════ */
    .hub-header-sticky {
      position: relative;
      z-index: 2;
      flex-shrink: 0;
      width: 100%;
      background: transparent;
      padding: 0;
      margin: 0;
      border: none;
      border-radius: 0;
      backdrop-filter: none;
      -webkit-backdrop-filter: none;
    }

    :host-context([data-theme="dark"]) .hub-header-sticky {
      background: transparent;
    }

    .hub-header-inner {
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: 100%;
      max-width: 1200px;
      margin: 0 auto;
      padding: 24px 24px 2px;
      box-sizing: border-box;
    }

    .hub-header-top-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      width: 100%;
    }

    .hub-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
      padding-top: 4px;
    }

    .hub-titles {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .hub-heading {
      font-family: var(--font-heading, "Scoutie Sans", sans-serif);
      font-size: clamp(24px, 2rem, 30px);
      font-weight: 800;
      color: var(--text, #09090B);
      letter-spacing: -0.025em;
      margin: 0;
      line-height: 1.15;
    }

    :host-context([data-theme="dark"]) .hub-heading {
      color: var(--text, #FCFCFC);
    }

    .hub-subheading {
      font-size: clamp(13px, 14px, 15px);
      color: var(--text-muted, #71717A);
      margin: 0;
      line-height: 1.45;
    }

    :host-context([data-theme="dark"]) .hub-subheading {
      color: var(--text-muted, #A1A1AA);
    }

    /* Search Input Pill */
    .hub-search-box {
      width: 100%;
      position: relative;
    }

    .hub-input-group {
      width: 100%;
      height: 44px;
      background: rgba(241, 245, 255, 0.86);
      border: 1px solid rgba(59, 130, 246, 0.16);
      border-radius: var(--ts-radius-full, 9999px);
      box-shadow: none;
      display: flex;
      align-items: center;
      position: relative;
      transition: background-color 150ms ease, border-color 150ms ease;
    }

    :host-context([data-theme="dark"]) .hub-input-group {
      background: rgba(19, 27, 45, 0.78);
      border-color: rgba(96, 165, 250, 0.18);
    }

    .hub-input-group:focus-within {
      outline: none !important;
      background: #FFFFFF;
      border-color: rgba(37, 99, 235, 0.42);
    }

    :host-context([data-theme="dark"]) .hub-input-group:focus-within {
      background: rgba(24, 34, 56, 0.94);
      border-color: rgba(96, 165, 250, 0.44);
    }

    .hub-search-input {
      width: 100%;
      height: 100%;
      padding-left: 42px;
      padding-right: 48px;
      font-size: 14.5px;
      font-family: inherit;
      color: var(--text, #18181B);
      background: transparent;
      border: none !important;
      outline: none !important;
      box-shadow: none !important;
    }

    :host-context([data-theme="dark"]) .hub-search-input {
      color: var(--text, #FCFCFC);
    }

    .hub-search-input::placeholder {
      color: var(--text-muted, #71717A);
      opacity: 0.9;
    }

    .hub-search-start-addon {
      position: absolute;
      left: 14px;
      top: 50%;
      transform: translateY(-50%);
      pointer-events: none;
      display: flex;
      align-items: center;
      justify-content: center;
      color: var(--text-muted, #71717A);
    }

    .hub-search-end-addon {
      position: absolute;
      right: 12px;
      top: 50%;
      transform: translateY(-50%);
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .hub-clear-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: var(--ts-radius-full, 9999px);
      background: transparent;
      border: none;
      color: var(--text-muted, #71717A);
      cursor: pointer;
      transition: all 150ms ease;
    }

    .hub-clear-btn:hover {
      color: var(--text, #18181B);
      background: rgba(0, 0, 0, 0.06);
    }

    :host-context([data-theme="dark"]) .hub-clear-btn:hover {
      color: #FFFFFF;
      background: rgba(255, 255, 255, 0.1);
    }

    .hub-kbd-hint {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-family: var(--ts-font-mono, monospace);
      font-size: 11px;
      font-weight: 600;
      color: var(--text-muted, #71717A);
      background: var(--surface, #E4E4E7);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      border-radius: 4px;
      padding: 1px 6px;
      line-height: 1.3;
    }

    :host-context([data-theme="dark"]) .hub-kbd-hint {
      background: #27272A;
      border-color: rgba(255, 255, 255, 0.1);
      color: var(--text-muted, #A1A1AA);
    }

    .hub-op-suggestions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-top: 2px;
    }

    .hub-op-suggest-label {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-muted, #71717A);
    }

    .hub-op-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .hub-op-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
      text-decoration: none;
      color: var(--text, #18181B);
      background: var(--surface, #FFFFFF);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.08));
      transition: border-color 140ms ease, background-color 140ms ease;
    }

    .hub-op-chip:hover {
      background: var(--surface-hover, #F4F4F5);
      border-color: var(--border-strong, rgba(0, 0, 0, 0.18));
    }

    :host-context([data-theme="dark"]) .hub-op-chip {
      color: var(--text, #FCFCFC);
      background: var(--surface, #18181B);
      border-color: var(--border, rgba(255, 255, 255, 0.1));
    }

    :host-context([data-theme="dark"]) .hub-op-chip:hover {
      background: rgba(255, 255, 255, 0.08);
      border-color: rgba(255, 255, 255, 0.2);
    }

    /* Tabs Row */
    .hub-tabs-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      width: 100%;
    }

    .hub-tabs-track {
      flex: 1;
      min-width: 0;
      overflow-x: auto;
    }

    .hub-result-count {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 13px;
      font-weight: 500;
      color: var(--text-muted, #71717A);
      white-space: nowrap;
      padding-right: 4px;
    }

    .hub-count-num {
      display: inline-block;
      animation: countSwapFade 180ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    @keyframes countSwapFade {
      0% {
        opacity: 0;
        transform: translateY(-3px);
      }
      100% {
        opacity: 1;
        transform: translateY(0);
      }
    }

    /* ══════════════════════════════════════════════════════════ */
    /* B) SCROLLABLE CONTAINER-QUERIED GRID (1 -> 2 -> 3 Columns) */
    /* ══════════════════════════════════════════════════════════ */
    .hub-content-scrollable {
      width: 100%;
      flex: 1 1 0%;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 36px 0 44px;
      margin: 0;
      box-sizing: border-box;
      scrollbar-gutter: stable both-edges;
      scrollbar-width: thin;
      scrollbar-color: var(--ts-scrollbar-thumb, rgba(148, 163, 184, 0.35)) transparent;
      -webkit-overflow-scrolling: touch;
      -webkit-mask-image: linear-gradient(
        to bottom,
        transparent 0px,
        rgba(0, 0, 0, 0.32) 14px,
        rgba(0, 0, 0, 0.78) 26px,
        #000 38px,
        #000 calc(100% - 30px),
        rgba(0, 0, 0, 0.4) calc(100% - 12px),
        transparent 100%
      );
      mask-image: linear-gradient(
        to bottom,
        transparent 0px,
        rgba(0, 0, 0, 0.32) 14px,
        rgba(0, 0, 0, 0.78) 26px,
        #000 38px,
        #000 calc(100% - 30px),
        rgba(0, 0, 0, 0.4) calc(100% - 12px),
        transparent 100%
      );
    }

    .hub-content-inner {
      width: 100%;
      max-width: 1200px;
      margin: 0 auto;
      padding: 0 24px;
      box-sizing: border-box;
      container-type: inline-size;
      container-name: hub-grid-wrapper;
    }

    /* Popular workflows strip (config-driven) */
    .hub-workflows-strip {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 18px;
    }

    .hub-workflows-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .hub-workflows-label {
      font-size: 11.5px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-3, #6B7280);
    }

    .hub-workflows-track {
      display: flex;
      gap: 12px;
      overflow-x: auto;
      scrollbar-width: thin;
      padding-bottom: 4px;
    }

    .hub-workflow-card {
      flex: 0 0 auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--surface, #FFFFFF);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.08));
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    }

    :host-context([data-theme="dark"]) .hub-workflow-card {
      background: #14171D;
      border-color: rgba(255, 255, 255, 0.09);
    }

    .hub-workflow-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2, #4B5563);
    }

    :host-context([data-theme="dark"]) .hub-workflow-title {
      color: #D4D4D8;
    }

    .hub-workflow-steps {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
    }

    .hub-workflow-chip {
      display: inline-flex;
      align-items: center;
      padding: 4px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      text-decoration: none;
      background: var(--ts-surface-2, rgba(37, 99, 235, 0.08));
      color: var(--text, #18181B);
      border: 1px solid transparent;
      transition: border-color 120ms ease, color 120ms ease, background 120ms ease;
    }

    .hub-workflow-chip:hover,
    .hub-workflow-chip:focus-visible {
      border-color: var(--accent, #2563EB);
      color: var(--accent, #2563EB);
      outline: none;
    }

    :host-context([data-theme="dark"]) .hub-workflow-chip {
      background: rgba(255, 255, 255, 0.07);
      color: #F4F4F5;
    }

    :host-context([data-theme="dark"]) .hub-workflow-chip:hover,
    :host-context([data-theme="dark"]) .hub-workflow-chip:focus-visible {
      border-color: #60A5FA;
      color: #60A5FA;
    }

    .hub-workflow-sep {
      color: var(--text-3, #9CA3AF);
      flex-shrink: 0;
    }

    .hub-tools-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 16px;
      width: 100%;
      position: relative;
      padding-top: 0;
    }

    @container hub-grid-wrapper (min-width: 600px) {
      .hub-tools-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 18px;
      }
    }

    @container hub-grid-wrapper (min-width: 920px) {
      .hub-tools-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 20px;
      }
    }

    /* Spacious Component Card Layout & Clean Neutral Surfaces */
    .hub-tool-row-link {
      text-decoration: none;
      display: flex !important;
      flex-direction: column !important;
      align-items: stretch !important;
      justify-content: flex-start !important;
      min-height: 162px;
      height: 100%;
      gap: 14px;
      padding: 20px !important;
      border-radius: 16px;
      background: var(--surface, #FFFFFF);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.08));
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.03);
      color: var(--text, #18181B);
      cursor: pointer;
      position: relative;
      user-select: none;
      outline: none;
      box-sizing: border-box;
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 200ms cubic-bezier(0.22, 1, 0.36, 1),
                  border-color 180ms ease;
      will-change: transform, opacity;
    }

    :host-context([data-theme="dark"]) .hub-tool-row-link {
      background: var(--surface, #161920);
      border-color: var(--border, rgba(255, 255, 255, 0.08));
      color: var(--text, #FCFCFC);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.2);
    }

    /* FLIP Entering & Leaving states */
    .hub-tool-row-link.is-entering {
      animation: rowFadeSlideIn 220ms cubic-bezier(0.16, 1, 0.3, 1) backwards;
      animation-delay: var(--stagger-delay, 0ms);
    }

    .hub-tool-row-link.is-leaving {
      animation: rowFadeScaleOut 160ms cubic-bezier(0.4, 0, 1, 1) forwards;
      pointer-events: none;
    }

    /* Hover state: brighten tile cleanly without shadows or dimming */
    @media (hover: hover) {
      .hub-tool-row-link:hover {
        transform: translateY(-4px);
        background: #FFFFFF !important;
        border-color: var(--border, rgba(15, 23, 42, 0.1)) !important;
        box-shadow: none !important;
        filter: brightness(1.03);
      }

      :host-context([data-theme="dark"]) .hub-tool-row-link:hover {
        transform: translateY(-4px);
        background: #1F2838 !important;
        border-color: var(--border, rgba(255, 255, 255, 0.14)) !important;
        box-shadow: none !important;
        filter: brightness(1.06);
      }

      .hub-tool-row-link:hover .hub-row-icon-tile > :first-child {
        background: var(--row-tile-bg, #1D4ED8) !important;
        border-color: transparent !important;
        color: #FFFFFF !important;
        box-shadow: none !important;
        filter: brightness(1.12);
        transform: translateY(-1px) scale(1.03);
        transition: filter 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1) !important;
      }

      .hub-tool-row-link:hover .hub-star-btn {
        opacity: 1;
      }

      .hub-tool-row-link:hover .hub-open-arrow {
        color: var(--text, #18181B);
        opacity: 1;
        transform: translate(2px, -2px);
      }

      :host-context([data-theme="dark"]) .hub-tool-row-link:hover .hub-open-arrow {
        color: #FCFCFC;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .hub-tool-row-link:hover,
      .hub-tool-row-link:hover .hub-row-icon-tile > :first-child {
        transform: none !important;
        box-shadow: none !important;
      }
    }

    /* Press Effect (Both Touch & Pointer devices) */
    .hub-tool-row-link:active {
      transform: translateY(-1px) scale(0.99);
      transition: transform 140ms ease-out;
    }

    /* Keyboard focus-visible ring: subtle neutral outline (no blue border) */
    .hub-tool-row-link:focus:not(:focus-visible) {
      outline: none;
    }

    .hub-tool-row-link:focus-visible {
      outline: 2px solid rgba(15, 23, 42, 0.24) !important;
      outline-offset: 2px;
      z-index: 2;
    }

    :host-context([data-theme="dark"]) .hub-tool-row-link:focus-visible {
      outline-color: rgba(255, 255, 255, 0.3) !important;
    }

    @media (prefers-reduced-motion: reduce) {
      .hub-tool-row-link {
        transition: none !important;
      }
    }

    .hub-card-header-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
    }

    /* Spartan hlm-item slot layout rules */
    .hub-tool-row-link hlm-item-media,
    .hub-tool-row-link [data-slot="item-media"] {
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      position: relative;
      z-index: 2;
    }

    .hub-tool-row-link hlm-item-content,
    .hub-tool-row-link [data-slot="item-content"] {
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      flex: 1 1 auto;
      gap: 6px;
      min-width: 0;
      width: 100%;
      max-width: 100%;
      overflow: hidden;
      position: relative;
      z-index: 2;
    }

    .hub-tool-row-link hlm-item-actions,
    .hub-tool-row-link [data-slot="item-actions"] {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
      margin-left: auto;
      position: relative;
      z-index: 3;
    }

    .hub-row-title-line {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      max-width: 100%;
      position: relative;
      z-index: 2;
    }

    .hub-tool-name {
      font-family: var(--font-heading, "Scoutie Sans", sans-serif);
      font-size: 15px;
      font-weight: 700;
      color: var(--text, #18181B);
      letter-spacing: -0.015em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
      max-width: 100%;
      line-height: 1.25;
    }

    :host-context([data-theme="dark"]) .hub-tool-name {
      color: var(--text, #FCFCFC);
    }

    .hub-tool-desc {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      font-size: 13px;
      color: var(--text-muted, #71717A);
      line-height: 1.42;
      white-space: normal;
      overflow: hidden;
      min-width: 0;
      max-width: 100%;
      margin: 3px 0 0;
      position: relative;
      z-index: 2;
    }

    :host-context([data-theme="dark"]) .hub-tool-desc {
      color: var(--text-muted, #A1A1AA);
    }

    .hub-tool-badge {
      font-size: 10.5px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 9999px;
      background: var(--surface-hover, #F4F4F5);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.06));
      color: var(--text-muted, #71717A);
      line-height: 1.2;
    }

    [data-theme="dark"] .hub-tool-badge {
      background: #27272A;
      border-color: rgba(255, 255, 255, 0.08);
      color: #A1A1AA;
    }

    /* Actions: Star & Arrow */
    .hub-star-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: var(--ts-radius-full, 9999px);
      background: transparent;
      border: none;
      color: var(--text-muted, #71717A);
      opacity: 0.8;
      cursor: pointer;
      outline: none;
      position: relative;
      z-index: 3;
      flex-shrink: 0;
      transition: all 150ms ease;
    }

    .hub-star-btn:hover {
      color: var(--text, #18181B);
      opacity: 1;
      background: rgba(0, 0, 0, 0.05);
    }

    :host-context([data-theme="dark"]) .hub-star-btn {
      color: var(--text-muted, #A1A1AA);
    }

    :host-context([data-theme="dark"]) .hub-star-btn:hover {
      color: #FFFFFF;
      opacity: 1;
      background: rgba(255, 255, 255, 0.07);
    }

    .hub-star-btn:active {
      transform: scale(0.9);
    }

    .hub-star-btn.is-favorite {
      background: transparent !important;
      border: none !important;
      opacity: 1 !important;
      color: var(--ts-accent, #2563EB) !important;
      animation: starPop 280ms cubic-bezier(0.175, 0.885, 0.32, 1.275);
    }

    :host-context([data-theme="dark"]) .hub-star-btn.is-favorite {
      color: var(--ts-accent, #3B82F6) !important;
    }

    .hub-star-btn.is-favorite:hover {
      background: rgba(37, 99, 235, 0.08) !important;
    }

    :host-context([data-theme="dark"]) .hub-star-btn.is-favorite:hover {
      background: rgba(59, 130, 246, 0.14) !important;
    }

    .hub-star-btn .hub-star-icon polygon {
      fill: none;
      stroke: currentColor;
    }

    .hub-star-btn.is-favorite .hub-star-icon polygon {
      fill: var(--ts-accent, #2563EB) !important;
      stroke: var(--ts-accent, #2563EB) !important;
    }

    :host-context([data-theme="dark"]) .hub-star-btn.is-favorite .hub-star-icon polygon {
      fill: var(--ts-accent, #3B82F6) !important;
      stroke: var(--ts-accent, #3B82F6) !important;
    }

    .hub-open-arrow {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      color: var(--text-muted, #71717A);
      opacity: 0.75;
      position: relative;
      z-index: 2;
      flex-shrink: 0;
      transition: color 220ms ease, transform 220ms ease, opacity 220ms ease;
    }

    :host-context([data-theme="dark"]) .hub-open-arrow {
      color: var(--text-muted, #A1A1AA);
      opacity: 0.8;
    }

    /* Soft Search Match Highlight */
    :host ::ng-deep .search-highlight {
      background: rgba(234, 179, 8, 0.25);
      color: inherit;
      border-radius: 2px;
      padding: 0 1px;
      font-weight: inherit;
    }

    :host-context([data-theme="dark"]) :host ::ng-deep .search-highlight {
      background: rgba(234, 179, 8, 0.35);
    }

    /* Skeleton Loading Rows */
    .hub-skeleton-item {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 14px 16px;
      border-radius: 14px;
      background: var(--surface, #FFFFFF);
      border: 1px solid var(--border, rgba(0, 0, 0, 0.06));
    }

    :host-context([data-theme="dark"]) .hub-skeleton-item {
      background: var(--surface, #141414);
      border-color: var(--border, rgba(255, 255, 255, 0.06));
    }

    .hub-skeleton-media {
      width: 42px;
      height: 42px;
      border-radius: 10px;
    }

    .hub-skeleton-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .hub-skeleton-title {
      width: 35%;
      height: 16px;
      border-radius: 4px;
    }

    .hub-skeleton-desc {
      width: 75%;
      height: 12px;
      border-radius: 4px;
    }

    .hub-empty-state-wrapper {
      padding: 48px 0;
      width: 100%;
      display: flex;
      justify-content: center;
    }

    /* Keyframe Animations */
    @keyframes rowFadeSlideIn {
      0% {
        opacity: 0;
        transform: translateY(8px);
      }
      100% {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes rowFadeScaleOut {
      0% {
        opacity: 1;
        transform: scale(1);
      }
      100% {
        opacity: 0;
        transform: scale(0.96);
      }
    }

    @keyframes starPop {
      0% {
        transform: scale(0.8);
      }
      50% {
        transform: scale(1.3);
      }
      100% {
        transform: scale(1);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .hub-tool-row-link,
      .hub-star-btn.is-favorite,
      .hub-page-root,
      .hub-open-arrow,
      .hub-count-num {
        animation: none !important;
        transition: opacity 100ms linear !important;
        transform: none !important;
      }
    }

    @media (max-width: 640px) {
      .hide-mobile {
        display: none !important;
      }
      .hub-header-inner {
        padding: 16px 16px 2px;
      }
      .hub-content-inner {
        padding: 0 16px;
      }
    }
  `]
})
export class HubHomeComponent implements OnInit, OnDestroy {
  private readonly zone: NgZone;
  private readonly el: ElementRef<HTMLElement>;
  private readonly themeService = inject(ToolThemeService, { optional: true });
  private readonly capsuleService = inject(ToolCapsuleService, { optional: true });
  private readonly ecoNav = inject(EcosystemNavigationService, { optional: true });
  readonly i18n = inject(ToolI18nService, { optional: true });
  readonly popularWorkflows: readonly PopularWorkflowChain[] = POPULAR_WORKFLOWS;

  t(key: string, fallback: string, params?: Record<string, string | number>): string {
    return this.i18n ? this.i18n.t(key, params) : fallback;
  }

  getEmptySearchDescription(): string {
    const q = this.searchQuery().trim();
    return q
      ? this.t('shell.hub.emptySearchQueryDesc', `No tools match "${q}". Try another search keyword.`, { query: q })
      : this.t('shell.hub.emptyCategoryDesc', 'No tools available in this category.');
  }

  formatNumber(n: number): string {
    return this.i18n ? this.i18n.formatNumber(n) : String(n);
  }

  pluralWord(count: number, prefix: string, oneFallback: string, otherFallback: string): string {
    if (this.i18n) {
      return this.i18n.plural(count, prefix);
    }
    return count === 1 ? oneFallback : otherFallback;
  }

  getToolName(tool: ToolRegistryItem): string {
    return this.i18n ? this.i18n.resolveToolName(tool) : tool.name;
  }

  getToolAccent(tool: ToolRegistryItem) {
    let mode: 'dark' | 'light' = 'light';
    if (this.themeService) {
      mode = this.themeService.effectiveTheme() === 'dark' ? 'dark' : 'light';
    } else if (typeof document !== 'undefined') {
      mode = (document.documentElement.getAttribute('data-theme') === 'dark' ||
              document.body?.getAttribute('data-theme') === 'dark') ? 'dark' : 'light';
    }
    return getCategoryAccent(tool.slug || tool.category, mode);
  }

  constructor(zone?: NgZone, el?: ElementRef<HTMLElement>) {
    try {
      this.zone = zone ?? inject(NgZone, { optional: true }) ?? ({
        runOutsideAngular: (fn: Function) => fn(),
        run: (fn: Function) => fn()
      } as unknown as NgZone);
    } catch {
      this.zone = {
        runOutsideAngular: (fn: Function) => fn(),
        run: (fn: Function) => fn()
      } as unknown as NgZone;
    }

    try {
      this.el = el ?? inject(ElementRef<HTMLElement>, { optional: true }) ?? new ElementRef(null as unknown as HTMLElement);
    } catch {
      this.el = new ElementRef(null as unknown as HTMLElement);
    }
  }

  private readonly activeRegistryTools = computed<ToolRegistryItem[]>(() =>
    getAllTools().filter(t => t.status === 'live' || t.status === 'beta')
  );

  readonly studioSuiteTools = computed<ToolRegistryItem[]>(() =>
    this.activeRegistryTools().filter(t => STUDIO_PARENT_SLUGS.has(t.slug))
  );

  readonly studioSubTools = computed<ToolRegistryItem[]>(() =>
    this.studioSuiteTools().flatMap(studio => expandStudioSubTools(studio))
  );

  readonly studioTabTools = computed<ToolRegistryItem[]>(() =>
    this.studioSuiteTools().map(s => ({ ...s, subItems: undefined }))
  );

  // Individual hub cards only (all standalone tools + separated studio tools, no parent studio chip-cards)
  readonly allLiveTools = computed<ToolRegistryItem[]>(() => {
    const standalone = this.activeRegistryTools()
      .filter(t => !STUDIO_PARENT_SLUGS.has(t.slug))
      .map(t => ({ ...t, subItems: undefined }));
    return [...standalone, ...this.studioSubTools()].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  });

  readonly allSearchableTools = computed<ToolRegistryItem[]>(() => [
    ...this.allLiveTools(),
    ...this.studioSuiteTools(),
  ]);
  readonly liveTools = computed(() => this.allLiveTools());
  readonly filteredTools = computed(() => this.displayedTools());
  readonly selectedCategory = computed(() => this.activeTab() === 'all' ? 'ALL' : this.activeTab());
  readonly categoryGroups = computed(() => {
    const all = this.allLiveTools();
    const map = new Map<string, ToolRegistryItem[]>();
    for (const tool of all) {
      const list = map.get(tool.category) || [];
      list.push(tool);
      map.set(tool.category, list);
    }
    return Array.from(map.entries()).map(([category, tools]) => ({ category, tools }));
  });

  onSearchChange(query: string): void {
    this.searchQuery.set(query);
    this.debouncedQuery.set(query);
  }

  selectCategory(category: string): void {
    this.selectTab(category.toLowerCase());
  }

  readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  readonly gridContainer = viewChild<ElementRef<HTMLElement>>('gridContainer');

  // Query & Tab state
  readonly searchQuery = signal<string>('');
  readonly operationDecision = computed<OperationSearchDecision>(() =>
    matchOperationSearch(this.debouncedQuery(), { maxDisambiguate: 5 }),
  );
  readonly debouncedQuery = signal<string>('');
  readonly activeTab = signal<string>('all');
  readonly searchVersion = signal<number>(0);
  readonly isLoading = signal<boolean>(false);
  readonly isNavigating = signal<boolean>(false);
  readonly ariaLiveAnnouncement = signal<string>('');

  // FLIP animation sets
  readonly enteringSlugs = signal<Set<string>>(new Set());
  readonly leavingSlugs = signal<Set<string>>(new Set());

  // Storage & hover/focus icon animation states
  readonly favoriteSlugs = signal<string[]>([]);
  readonly recentSlugs = signal<string[]>([]);
  readonly hoveredToolSlug = signal<string | null>(null);
  readonly focusedToolSlug = signal<string | null>(null);

  private debounceTimer?: any;
  private failsafeTimer?: any;
  private previousPositions = new Map<string, DOMRect>();

  // Tab definitions: All | Utilities | Developer | Diagnostics | Design | Security | Studios | Favorites | Recent
  readonly tabsList = computed<PillTabItem[]>(() => {
    this.i18n?.locale();
    return [
      { id: 'all', label: this.t('shell.categories.all', 'All') },
      { id: 'utilities', label: this.t('shell.categories.utilities', 'Utilities') },
      { id: 'developer', label: this.t('shell.categories.developer', 'Developer') },
      { id: 'diagnostics', label: this.t('shell.categories.diagnostics', 'Diagnostics') },
      { id: 'design', label: this.t('shell.categories.design', 'Design') },
      { id: 'security', label: this.t('shell.categories.security', 'Security') },
      { id: 'studios', label: this.t('shell.categories.studios', 'Studios') },
      { id: 'favorites', label: this.t('shell.categories.favorites', 'Favorites'), count: this.favoriteSlugs().length },
      { id: 'recent', label: this.t('shell.categories.recent', 'Recent'), count: this.recentSlugs().length },
    ];
  });

  // Filtered Tools computation
  readonly displayedTools = computed<ToolRegistryItem[]>(() => {
    const q = this.debouncedQuery().toLowerCase().trim();
    const tab = this.activeTab().toLowerCase();
    const all = this.allLiveTools();
    const lookupPool = this.allSearchableTools();

    let list: ToolRegistryItem[] = [];

    if (tab === 'all') {
      list = all;
    } else if (tab === 'studios') {
      list = this.studioTabTools();
    } else if (tab === 'favorites') {
      const favSet = new Set(this.favoriteSlugs());
      list = lookupPool.filter(t => favSet.has(t.slug));
    } else if (tab === 'recent') {
      const recentList = this.recentSlugs();
      const toolMap = new Map(lookupPool.map(t => [t.slug, t]));
      list = recentList.map(slug => toolMap.get(slug)).filter((t): t is ToolRegistryItem => !!t);
    } else {
      list = all.filter(t => (resolveToolIconEntry(t.slug)?.category ?? t.category).toLowerCase() === tab);
    }

    if (!q) {
      return list;
    }

    return list.filter(tool => {
      const localName = this.getToolName(tool).toLowerCase();
      const localDesc = this.getToolShortDescription(tool).toLowerCase();
      const localCat = (this.i18n ? this.i18n.resolveCategory(tool.category) : tool.category).toLowerCase();
      return (
        tKey(tool.name).toLowerCase().includes(q) ||
        tKey(tool.shortDescription).toLowerCase().includes(q) ||
        tool.category.toLowerCase().includes(q) ||
        localName.includes(q) ||
        localDesc.includes(q) ||
        localCat.includes(q) ||
        tool.seo?.keywords?.some(k => k.toLowerCase().includes(q))
      );
    });
  });

  ngOnInit(): void {
    this.loadFavoritesFromStorage();
    this.loadRecentsFromStorage();

    if (typeof window !== 'undefined') {
      this.syncStateFromUrl();
      window.addEventListener('popstate', this.onPopState);
      window.addEventListener('pageshow', this.onPageShow);
    }
  }

  ngOnDestroy(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    if (this.failsafeTimer) clearTimeout(this.failsafeTimer);

    if (typeof window !== 'undefined') {
      window.removeEventListener('popstate', this.onPopState);
      window.removeEventListener('pageshow', this.onPageShow);
    }
  }

  private onPopState = (): void => {
    this.zone.run(() => {
      this.syncStateFromUrl();
      this.executeFlipTransition();
    });
  };

  private onPageShow = (_event: PageTransitionEvent): void => {
    this.zone.run(() => {
      this.isNavigating.set(false);
      this.enteringSlugs.set(new Set());
      this.leavingSlugs.set(new Set());
      this.resetFailsafe();
    });
  };

  private syncStateFromUrl(): void {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const q = params.get('q') || '';
    const tab = params.get('tab') || 'all';

    this.searchQuery.set(q);
    this.debouncedQuery.set(q);
    this.activeTab.set(tab.toLowerCase());
  }

  onRowFocusOut(event: FocusEvent, slug: string): void {
    const el = event.currentTarget as HTMLElement | null;
    const next = event.relatedTarget as Node | null;
    if (el && next && el.contains(next)) return;
    if (this.focusedToolSlug() === slug) {
      this.focusedToolSlug.set(null);
    }
  }

  getToolShortDescription(tool: ToolRegistryItem): string {
    const fallback = COMPACT_HUB_DESCRIPTIONS[tool.slug] ?? tool.shortDescription;
    return this.i18n ? this.i18n.resolveToolText(tool.slug, 'hubDescription', fallback) : fallback;
  }

  // Keyboard Navigation: '/' to focus search, 'Escape' to clear
  @HostListener('window:keydown', ['$event'])
  handleGlobalKeyboard(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const isEditing =
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

    if (event.key === '/' && !isEditing) {
      event.preventDefault();
      this.searchInput()?.nativeElement.focus();
    } else if (event.key === 'Escape' && isEditing && this.searchQuery()) {
      event.preventDefault();
      this.clearSearch();
    }
  }

  onRowKeyDown(event: KeyboardEvent, index: number): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const nextRow = document.querySelector(`[data-index="${index + 1}"]`) as HTMLElement;
      nextRow?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prevRow = document.querySelector(`[data-index="${index - 1}"]`) as HTMLElement;
      prevRow?.focus();
    }
  }

  onSearchInput(val: string): void {
    this.searchQuery.set(val);

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      this.captureFLIPPositions();
      this.debouncedQuery.set(val);
      this.searchVersion.update((v) => v + 1);
      this.updateUrlParams();
      this.announceResults();
      this.executeFlipTransition();
    }, 150);
  }

  onSearchSubmit(event: Event): void {
    event.preventDefault();
    const decision = matchOperationSearch(this.searchQuery(), { maxDisambiguate: 5 });
    if (decision.outcome === 'operation' || decision.outcome === 'tool') {
      if (typeof window !== 'undefined') {
        window.location.assign(decision.url);
      }
      return;
    }
    this.debouncedQuery.set(this.searchQuery());
    this.updateUrlParams();
    this.announceResults();
  }

  clearSearch(): void {
    this.captureFLIPPositions();
    this.searchQuery.set('');
    this.debouncedQuery.set('');
    this.searchVersion.update((v) => v + 1);
    this.updateUrlParams();
    this.announceResults();
    this.searchInput()?.nativeElement.focus();
    this.executeFlipTransition();
  }

  selectTab(tabId: string): void {
    if (this.activeTab() === tabId) return;
    this.captureFLIPPositions();
    this.activeTab.set(tabId);
    this.updateUrlParams();
    this.announceResults();
    this.executeFlipTransition();
  }

  clearAllFilters(): void {
    this.captureFLIPPositions();
    this.searchQuery.set('');
    this.debouncedQuery.set('');
    this.activeTab.set('all');
    this.updateUrlParams();
    this.announceResults();
    this.executeFlipTransition();
  }

  getToolHref(slug: string): string {
    return getToolUrl(slug);
  }

  onToolHover(tool: ToolRegistryItem): void {
    this.hoveredToolSlug.set(tool.slug);
    this.capsuleService?.prefetchUrl(getToolUrl(tool.slug));
  }

  onToolFocus(tool: ToolRegistryItem): void {
    this.focusedToolSlug.set(tool.slug);
    this.capsuleService?.prefetchUrl(getToolUrl(tool.slug));
  }

  onToolClick(event: MouseEvent, tool: ToolRegistryItem): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1) {
      this.recordRecent(tool.slug);
      return;
    }

    event.preventDefault();
    this.recordRecent(tool.slug);
    this.isNavigating.set(true);

    const isDark = this.themeService
      ? this.themeService.effectiveTheme() === 'dark'
      : (typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark');
    const rowEl = (event.currentTarget as HTMLElement) || (event.target as HTMLElement).closest('.hub-tool-row-link') as HTMLElement;

    if (rowEl && this.capsuleService) {
      this.capsuleService.playHubExpand(rowEl, isDark, (hashParam: string) => {
        if (this.ecoNav?.hasSpaHost()) {
          this.ecoNav.navigateToTool(tool.slug);
          return;
        }
        const baseUrl = getToolUrl(tool.slug);
        const finalUrl = hashParam ? `${baseUrl}#${hashParam}` : baseUrl;
        window.location.assign(finalUrl);
      });
    } else if (this.ecoNav?.hasSpaHost()) {
      this.ecoNav.navigateToTool(tool.slug);
    } else if (typeof window !== 'undefined') {
      window.location.assign(getToolUrl(tool.slug));
    }
  }

  onWorkflowStepClick(event: MouseEvent, slug: string): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1) {
      this.recordRecent(slug);
      return;
    }
    event.preventDefault();
    this.recordRecent(slug);
    if (this.ecoNav?.hasSpaHost()) {
      this.ecoNav.navigateToTool(slug);
    } else if (typeof window !== 'undefined') {
      window.location.assign(getToolUrl(slug));
    }
  }

  isFavorite(slug: string): boolean {
    return this.favoriteSlugs().includes(slug);
  }

  toggleFavorite(event: MouseEvent, slug: string): void {
    event.stopPropagation();
    event.preventDefault();

    const current = this.favoriteSlugs();
    const isFav = current.includes(slug);
    const updated = isFav
      ? current.filter(s => s !== slug)
      : [...current, slug];

    this.favoriteSlugs.set(updated);
    this.saveFavoritesToStorage(updated);
  }

  private recordRecent(slug: string): void {
    const current = this.recentSlugs().filter(s => s !== slug);
    const updated = [slug, ...current].slice(0, 8);
    this.recentSlugs.set(updated);
    this.saveRecentsToStorage(updated);
  }

  private loadFavoritesFromStorage(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(FAVORITES_KEY);
        if (raw) {
          this.favoriteSlugs.set(JSON.parse(raw));
        }
      }
    } catch {
      // Storage unavailable / quota exceeded
    }
  }

  private saveFavoritesToStorage(favorites: string[]): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
      }
    } catch {
      // Storage unavailable
    }
  }

  private loadRecentsFromStorage(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(RECENT_KEY);
        if (raw) {
          this.recentSlugs.set(JSON.parse(raw));
        }
      }
    } catch {
      // Storage unavailable
    }
  }

  private saveRecentsToStorage(recents: string[]): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(recents));
      }
    } catch {
      // Storage unavailable
    }
  }

  highlightMatch(text: string): string {
    const q = this.debouncedQuery().trim();
    if (!q || !text) return this.escapeHtml(text);

    const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escapedQ})`, 'gi');
    return this.escapeHtml(text).replace(regex, '<mark class="search-highlight">$1</mark>');
  }

  private escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  private announceResults(): void {
    const count = this.displayedTools().length;
    const tabName = this.activeTab();
    const query = this.debouncedQuery().trim();

    if (query) {
      this.ariaLiveAnnouncement.set(`${count} tools found for "${query}" in ${tabName}`);
    } else {
      this.ariaLiveAnnouncement.set(`${count} tools in ${tabName}`);
    }
  }

  private updateUrlParams(): void {
    if (typeof window === 'undefined') return;

    const url = new URL(window.location.href);
    const q = this.debouncedQuery().trim();
    const tab = this.activeTab();

    if (q) url.searchParams.set('q', q);
    else url.searchParams.delete('q');

    if (tab && tab !== 'all') url.searchParams.set('tab', tab);
    else url.searchParams.delete('tab');

    window.history.pushState({}, '', url.toString());
  }

  // ── FLIP (First, Last, Invert, Play) Animation Pipeline ───────
  private captureFLIPPositions(): void {
    if (typeof window === 'undefined' || !this.el?.nativeElement) return;
    const root = this.el.nativeElement;
    const rows = Array.from(root.querySelectorAll('.hub-tool-row-link[data-slug]')) as HTMLElement[];
    this.previousPositions.clear();

    rows.forEach((row: HTMLElement) => {
      const slug = row.getAttribute('data-slug');
      if (slug) {
        this.previousPositions.set(slug, row.getBoundingClientRect());
      }
    });
  }

  private executeFlipTransition(): void {
    if (typeof window === 'undefined' || !this.el?.nativeElement) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      this.resetFailsafe();
      return;
    }

    this.startFailsafe();

    requestAnimationFrame(() => {
      if (!this.el?.nativeElement) return;
      const root = this.el.nativeElement;
      const rows = Array.from(root.querySelectorAll('.hub-tool-row-link[data-slug]')) as HTMLElement[];
      const entering = new Set<string>();

      rows.forEach((row: HTMLElement) => {
        const slug = row.getAttribute('data-slug');
        if (!slug) return;

        const first = this.previousPositions.get(slug);
        const last = row.getBoundingClientRect();

        if (first) {
          const deltaX = first.left - last.left;
          const deltaY = first.top - last.top;

          if (Math.abs(deltaX) > 0.5 || Math.abs(deltaY) > 0.5) {
            row.style.transform = `translate(${deltaX}px, ${deltaY}px)`;
            row.style.transition = 'none';

            requestAnimationFrame(() => {
              row.style.transition = 'transform 260ms cubic-bezier(0.16, 1, 0.3, 1)';
              row.style.transform = 'translate(0, 0)';

              const onEnd = () => {
                row.style.removeProperty('transform');
                row.style.removeProperty('transition');
                row.removeEventListener('transitionend', onEnd);
              };
              row.addEventListener('transitionend', onEnd, { once: true });
            });
          }
        } else {
          entering.add(slug);
        }
      });

      this.enteringSlugs.set(entering);

      setTimeout(() => {
        this.enteringSlugs.set(new Set());
        this.resetFailsafe();
      }, 350);
    });
  }

  private startFailsafe(): void {
    if (this.failsafeTimer) clearTimeout(this.failsafeTimer);
    this.failsafeTimer = setTimeout(() => {
      this.resetFailsafe();
    }, 1000);
  }

  private resetFailsafe(): void {
    this.enteringSlugs.set(new Set());
    this.leavingSlugs.set(new Set());
    if (this.failsafeTimer) {
      clearTimeout(this.failsafeTimer);
      this.failsafeTimer = null;
    }
  }
}
