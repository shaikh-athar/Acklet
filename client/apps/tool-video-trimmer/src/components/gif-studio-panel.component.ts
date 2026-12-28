import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  HlmButtonImports,
  TsIconComponent,
  TsTooltipDirective,
  createAnimatedDisclosure,
} from '@acklet/tool-shell';
import { clamp, formatTime } from '../lib/format';
import { isDecodedUrlUnsupported } from '../lib/gif-frame-decoder';
import {
  BUNDLED_GIF_STICKERS,
  GIF_FILTER_OPTIONS,
  GIF_FONT_OPTIONS,
  GIF_REACTION_PRESETS,
  GIF_STICKER_CATEGORIES,
  GIF_TEXT_ANIMATIONS,
  GIF_VIBE_OPTIONS,
  buildCssFilterPreview,
  buildCssVibePreview,
  drawGroovyWaveFromSource,
  getBundledSticker,
  getLoopAdjustmentNotice,
  getStickerAssetUrl,
  resolveActiveFilters,
  type BundledSticker,
} from '../lib/gif-studio';
import {
  GIPHY_UNAVAILABLE_MSG,
  GiphyProxyError,
  GiphyService,
  type GiphyMediaItem,
  type GiphyProviderTab,
  type GiphySubCategory,
} from '../services/giphy.service';
import type {
  CropAspect,
  GifDirection,
  GifFilterId,
  GifFontFamily,
  GifLayerItem,
  GifPanelId,
  GifReactionPresetId,
  GifStickerCategory,
  GifTextAlign,
  GifTextAnimation,
  GifVibeId,
} from '../lib/presets';
import type { GifConfig } from '../services/video-trimmer-state.service';

const COLOR_SWATCHES = ['#FFFFFF', '#111827', '#FACC15', '#EF4444', '#3B82F6', '#10B981'] as const;

const CROP_PRESET_CHIPS: readonly { id: string; value: CropAspect; label: string }[] = [
  { id: 'orig', value: 'original', label: 'Original' },
  { id: 'land', value: '16:9', label: 'Landscape' },
  { id: 'sq', value: '1:1', label: 'Square' },
  { id: 'port', value: '9:16', label: 'Portrait' },
  { id: 'cust', value: 'custom', label: 'Custom' },
];

@Component({
  selector: 'app-vt-gif-studio-panel',
  standalone: true,
  imports: [TsIconComponent, TsTooltipDirective, HlmButtonImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (activePanel(); as panel) {
      <section
        class="vt-studio-panel"
        [class.is-stickers-panel]="panel === 'stickers'"
        [attr.aria-label]="panelTitle() + ' controls'"
      >
        <div class="vt-studio-panel-head" [class.is-stickers-head]="panel === 'stickers'">
          <div class="vt-studio-panel-title-wrap">
            <h3 class="vt-studio-panel-title">{{ panelTitle() }}</h3>
            @if (panel === 'crop') {
              <span class="vt-studio-panel-hint">Drag on the preview to crop</span>
            }
          </div>
          @if (panel === 'stickers') {
            <div class="vt-provider-row vt-provider-row--inline" role="tablist" aria-label="Emoji, Sticker and GIF providers">
              <button
                type="button"
                role="tab"
                class="vt-provider-btn"
                [class.is-active]="providerTab() === 'bundled'"
                [attr.aria-selected]="providerTab() === 'bundled'"
                (click)="selectProviderTab('bundled')"
              >
                Bundled
              </button>
              <button
                type="button"
                role="tab"
                class="vt-provider-btn"
                [class.is-active]="providerTab() === 'emoji'"
                [attr.aria-selected]="providerTab() === 'emoji'"
                (click)="selectProviderTab('emoji')"
              >
                Emoji
              </button>
              <button
                type="button"
                role="tab"
                class="vt-provider-btn"
                [class.is-active]="providerTab() === 'gifs'"
                [attr.aria-selected]="providerTab() === 'gifs'"
                (click)="selectProviderTab('gifs')"
              >
                GIFs
              </button>
              <button
                type="button"
                role="tab"
                class="vt-provider-btn"
                [class.is-active]="providerTab() === 'stickers'"
                [attr.aria-selected]="providerTab() === 'stickers'"
                (click)="selectProviderTab('stickers')"
              >
                Stickers
              </button>
            </div>
          }
          @if (panel === 'stickers') {
            <div class="vt-search-wrap vt-search-wrap--head">
              <ts-icon name="search" [size]="13" />
              @if (providerTab() === 'bundled') {
                <input
                  type="text"
                  placeholder="Search bundled emoji & stickers…"
                  [value]="stickerQuery()"
                  (input)="stickerQuery.set($any($event.target).value)"
                  class="vt-search-input borderless-input no-focus-ring"
                  aria-label="Search bundled emoji & stickers"
                />
              } @else {
                <input
                  type="text"
                  maxlength="60"
                  [placeholder]="
                    providerTab() === 'gifs'
                      ? 'Search GIPHY GIFs…'
                      : providerTab() === 'emoji'
                        ? 'Search GIPHY emoji…'
                        : 'Search GIPHY stickers…'
                  "
                  [value]="giphyQuery()"
                  (input)="onGiphySearchInput($any($event.target).value)"
                  class="vt-search-input borderless-input no-focus-ring"
                  aria-label="Search GIPHY"
                />
                @if (giphyLoading() || giphyLoadingMore()) {
                  <ts-icon name="loader-circle" [size]="13" class="vt-spin-icon" />
                }
                <div class="vt-search-inline-badges" role="group" aria-label="GIPHY filters">
                  <button
                    type="button"
                    class="vt-chip-btn vt-inline-chip-btn"
                    [class.is-active]="giphySubCategory() === 'trending'"
                    (click)="selectGiphySubCategory('trending')"
                  >
                    Trending
                  </button>
                  <button
                    type="button"
                    class="vt-chip-btn vt-inline-chip-btn"
                    [class.is-active]="giphySubCategory() === 'favorites'"
                    (click)="selectGiphySubCategory('favorites')"
                  >
                    Favorites ({{ favorites().length }})
                  </button>
                </div>
              }
            </div>
          }
        </div>

        @switch (panel) {
          @case ('text') {
            <div class="vt-panel-body">
              <div class="vt-field-block">
                <span class="vt-style-label">Reaction presets</span>
                <div class="vt-chip-row" role="group" aria-label="Reaction presets">
                  @for (rx of reactionPresets; track rx.id) {
                    <button
                      type="button"
                      class="vt-chip-btn"
                      [class.is-active]="selectedCaption()?.presetId === rx.id"
                      [disabled]="disabled()"
                      (click)="reactionPresetClick.emit(rx.id)"
                    >
                      {{ rx.label }}
                    </button>
                  }
                </div>
              </div>

              @if (selectedCaption(); as selCap) {
                <div class="vt-field-block">
                  <label for="vt-edit-caption-input" class="vt-style-label">Edit selected caption</label>
                  <input
                    id="vt-edit-caption-input"
                    type="text"
                    maxlength="80"
                    [disabled]="disabled()"
                    [value]="selCap.text || ''"
                    (input)="onEditSelectedCaptionText($any($event.target).value)"
                    class="vt-studio-input"
                    aria-label="Edit selected caption"
                  />
                </div>
              }

              <div class="vt-text-add-row">
                <input
                  type="text"
                  maxlength="80"
                  placeholder="Write caption text…"
                  [disabled]="disabled()"
                  [value]="captionDraft()"
                  (input)="captionDraft.set($any($event.target).value)"
                  (keydown.enter)="onAddCaption()"
                  class="vt-studio-input"
                  aria-label="Caption text"
                />
                <button
                  type="button"
                  hlmBtn
                  variant="default"
                  size="sm"
                  [disabled]="disabled() || !captionDraft().trim()"
                  (click)="onAddCaption()"
                >
                  Add
                </button>

                <div #stylePopoverWrap class="vt-style-popover-wrap">
                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    size="sm"
                    [class.is-active]="styleDisclosure.open()"
                    [attr.aria-expanded]="styleDisclosure.open()"
                    (click)="toggleStylePopover($event)"
                  >
                    <ts-icon name="sliders-horizontal" [size]="13" />
                    <span>Style</span>
                  </button>

                  @if (styleDisclosure.rendered()) {
                    <div
                      class="vt-style-popover"
                      [class.is-closing]="styleDisclosure.closing()"
                      role="dialog"
                      aria-label="Caption style"
                      (click)="$event.stopPropagation()"
                    >
                      <div class="vt-popover-field">
                        <div class="vt-popover-row">
                          <span class="vt-style-label">Font size</span>
                          <span class="vt-style-val">{{ activeFontSize() }} px</span>
                        </div>
                        <input
                          type="range"
                          min="16"
                          max="56"
                          step="2"
                          [disabled]="disabled()"
                          [value]="activeFontSize()"
                          [style.--slider-progress.%]="((activeFontSize() - 16) / 40) * 100"
                          (input)="onFontSizeInput($event)"
                          class="vt-studio-slider vt-studio-slider--full"
                          aria-label="Caption font size"
                        />
                      </div>

                      <div class="vt-popover-field">
                        <span class="vt-style-label">Colour</span>
                        <div class="vt-swatch-row">
                          @for (hex of swatches; track hex) {
                            <button
                              type="button"
                              class="vt-swatch-btn"
                              [class.is-active]="activeColor().toUpperCase() === hex"
                              [style.background]="hex"
                              [attr.aria-label]="'Colour ' + hex"
                              (click)="onColorChange(hex)"
                            ></button>
                          }
                          <label class="vt-color-picker-wrap" [tsTooltip]="'Custom colour'">
                            <input
                              type="color"
                              [value]="activeColor()"
                              (input)="onColorChange($any($event.target).value)"
                              aria-label="Custom caption colour"
                            />
                          </label>
                        </div>
                      </div>

                      <div class="vt-popover-field">
                        <span class="vt-style-label">Font</span>
                        <div class="vt-chip-row" role="group" aria-label="Caption font">
                          @for (fnt of fontOptions; track fnt.id) {
                            <button
                              type="button"
                              class="vt-chip-btn"
                              [class.is-active]="activeFontFamily() === fnt.id"
                              (click)="onFontFamilyChange(fnt.id)"
                            >
                              {{ fnt.label }}
                            </button>
                          }
                        </div>
                      </div>

                      <div class="vt-popover-row">
                        <span class="vt-style-label">Alignment</span>
                        <div class="vt-align-group" role="group" aria-label="Caption alignment">
                          @for (al of ['left', 'center', 'right']; track al) {
                            <button
                              type="button"
                              class="vt-icon-seg-btn"
                              [class.is-active]="activeAlign() === al"
                              [attr.aria-label]="'Align ' + al"
                              (click)="onAlignChange($any(al))"
                            >
                              <ts-icon [name]="'align-' + al" [size]="14" />
                            </button>
                          }
                        </div>
                      </div>

                      <label class="vt-popover-row vt-popover-toggle-row">
                        <span class="vt-style-label">Background</span>
                        <input
                          type="checkbox"
                          role="switch"
                          aria-label="Toggle caption background"
                          [checked]="activeBgEnabled()"
                          (change)="onBgToggle($any($event.target).checked)"
                          class="vt-studio-switch"
                        />
                      </label>
                    </div>
                  }
                </div>
              </div>

              <div class="vt-field-block">
                <span class="vt-style-label">Text animation</span>
                <div class="vt-chip-row" role="group" aria-label="Text animation">
                  @for (anim of textAnimations; track anim.id) {
                    <button
                      type="button"
                      class="vt-chip-btn"
                      [class.is-active]="activeTextAnimation() === anim.id"
                      [disabled]="disabled()"
                      (click)="onTextAnimationChange(anim.id)"
                    >
                      {{ anim.label }}
                    </button>
                  }
                </div>
              </div>

              @if (captionLayers().length > 0) {
                <div class="vt-caption-list">
                  @for (cap of captionLayers(); track cap.id) {
                    <div
                      class="vt-list-row"
                      [class.is-selected]="selectedLayerId() === cap.id"
                      (click)="layerSelect.emit(cap.id)"
                    >
                      <span class="vt-list-name">{{ cap.text || cap.name }}</span>
                      <span class="vt-list-time">{{ format(cap.startTime) }} – {{ format(cap.endTime) }}</span>
                      <button
                        type="button"
                        class="vt-list-del"
                        aria-label="Delete caption"
                        (click)="$event.stopPropagation(); layerRemove.emit(cap.id)"
                      >
                        <ts-icon name="trash-2" [size]="13" />
                      </button>
                    </div>
                  }
                </div>
              }
            </div>
          }

          @case ('stickers') {
            <div class="vt-panel-body">
              @if (pendingGiphyConsent()) {
                <div class="vt-consent-card" role="dialog" aria-label="GIPHY search consent">
                  <p class="vt-consent-msg">
                    Searching sends your search text to GIPHY. Your video is never uploaded.
                  </p>
                  <div class="vt-consent-actions">
                    <button
                      type="button"
                      hlmBtn
                      variant="outline"
                      size="xs"
                      (click)="cancelGiphyConsent()"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      hlmBtn
                      variant="default"
                      size="xs"
                      (click)="acceptGiphyConsent()"
                    >
                      Continue
                    </button>
                  </div>
                </div>
              }

              @if (providerTab() === 'bundled') {
                <div class="vt-chip-row" role="group" aria-label="Bundled sticker categories">
                  @for (cat of stickerCategories; track cat.id) {
                    <button
                      type="button"
                      class="vt-chip-btn"
                      [class.is-active]="!stickerQuery().trim() && activeStickerCategory() === cat.id"
                      (click)="selectStickerCategory(cat.id)"
                    >
                      {{ cat.label }}
                    </button>
                  }
                </div>

                <div class="vt-sticker-scroll-wrap">
                  <div class="vt-sticker-grid">
                    @for (st of visibleStickers(); track st.id) {
                      <button
                        type="button"
                        class="vt-sticker-tile"
                        [title]="st.name"
                        [attr.aria-label]="'Add ' + st.name + ' sticker'"
                        [disabled]="disabled()"
                        (click)="onAddSticker(st)"
                      >
                        <img [src]="stickerUrl(st)" [alt]="st.name" class="vt-sticker-img" />
                        <span class="vt-sticker-label">{{ st.name }}</span>
                      </button>
                    } @empty {
                      <p class="vt-empty-note">No bundled stickers match "{{ stickerQuery() }}".</p>
                    }
                  </div>
                </div>
              } @else {
                @if (giphyError(); as errMsg) {
                  <div class="vt-giphy-error" role="status">
                    <span>{{ errMsg }}</span>
                    <button type="button" class="vt-reset-chip-btn" (click)="selectProviderTab('bundled')">
                      Bundled
                    </button>
                  </div>
                }

                <div class="vt-sticker-scroll-wrap" (scroll)="onGiphyGridScroll($event)">
                  <div class="vt-sticker-grid vt-giphy-grid">
                  @if (giphySubCategory() === 'favorites') {
                    @for (item of filteredFavorites(); track item.id) {
                      <div class="vt-giphy-card" [class.is-disabled]="isUnsupportedGiphy(item)">
                        <button
                          type="button"
                          class="vt-giphy-pick-btn"
                          [disabled]="disabled() || isUnsupportedGiphy(item)"
                          [title]="isUnsupportedGiphy(item) ? 'Unsupported format in this browser' : (item.title || 'Add from GIPHY')"
                          (click)="onAddGiphyLayer(item)"
                        >
                          @if (!isImageLoaded(item.previewUrl)) {
                            <span class="vt-tile-loader" aria-hidden="true">
                              <ts-icon name="loader-circle" [size]="16" class="vt-spin-icon" />
                            </span>
                          }
                          <img
                            [src]="item.previewUrl"
                            [alt]="item.title || 'GIPHY asset'"
                            loading="lazy"
                            (load)="markImageLoaded(item.previewUrl)"
                            (error)="markImageLoaded(item.previewUrl)"
                            class="vt-giphy-img"
                            [class.is-loaded]="isImageLoaded(item.previewUrl)"
                          />
                        </button>
                        <button
                          type="button"
                          class="vt-fav-btn is-fav"
                          aria-label="Remove favorite"
                          (click)="toggleFavorite.emit(item)"
                        >
                          <ts-icon name="heart" [size]="12" />
                        </button>
                      </div>
                    } @empty {
                      <p class="vt-empty-note">Tap the heart on any GIPHY GIF or sticker to save it for this session.</p>
                    }
                  } @else {
                    @if (giphyLoading() && giphyItems().length === 0) {
                      <div class="vt-giphy-loading-state" role="status">
                        <ts-icon name="loader-circle" [size]="18" class="vt-spin-icon" />
                        <span>Loading {{ providerTab() === 'gifs' ? 'GIFs' : 'stickers' }}…</span>
                      </div>
                      @for (s of skeletonPlaceholders; track s) {
                        <div class="vt-skeleton-tile" aria-hidden="true"></div>
                      }
                    } @else {
                      @for (item of giphyItems(); track item.id) {
                        <div class="vt-giphy-card" [class.is-disabled]="isUnsupportedGiphy(item)">
                          <button
                            type="button"
                            class="vt-giphy-pick-btn"
                            [disabled]="disabled() || isUnsupportedGiphy(item)"
                            [title]="isUnsupportedGiphy(item) ? 'Unsupported format in this browser' : (item.title || 'Add from GIPHY')"
                            (click)="onAddGiphyLayer(item)"
                          >
                            @if (!isImageLoaded(item.previewUrl)) {
                              <span class="vt-tile-loader" aria-hidden="true">
                                <ts-icon name="loader-circle" [size]="16" class="vt-spin-icon" />
                              </span>
                            }
                            <img
                              [src]="item.previewUrl"
                              [alt]="item.title || 'GIPHY asset'"
                              loading="lazy"
                              (load)="markImageLoaded(item.previewUrl)"
                              (error)="markImageLoaded(item.previewUrl)"
                              class="vt-giphy-img"
                              [class.is-loaded]="isImageLoaded(item.previewUrl)"
                            />
                          </button>
                          <button
                            type="button"
                            class="vt-fav-btn"
                            [class.is-fav]="isFav(item.id)"
                            [attr.aria-label]="isFav(item.id) ? 'Remove favorite' : 'Add favorite'"
                            (click)="toggleFavorite.emit(item)"
                          >
                            <ts-icon name="heart" [size]="12" />
                          </button>
                        </div>
                      } @empty {
                        @if (!giphyError()) {
                          <p class="vt-empty-note">
                            {{ giphyQuery().trim() ? "No results for '" + giphyQuery().trim() + "'. Try a different word." : 'No trending items available right now.' }}
                          </p>
                        }
                      }
                      @if (giphyLoadingMore()) {
                        @for (s of [1, 2, 3]; track s) {
                          <div class="vt-skeleton-tile vt-skeleton-tile--spin" aria-hidden="true">
                            <ts-icon name="loader-circle" [size]="16" class="vt-spin-icon" />
                          </div>
                        }
                      }
                    }
                  }
                  </div>
                </div>
              }
            </div>
          }

          @case ('filters') {
            <div class="vt-panel-body">
              <div class="vt-filter-grid" role="group" aria-label="GIF filters">
                @for (opt of filterOptions; track opt.id) {
                  <button
                    type="button"
                    class="vt-filter-card"
                    [class.is-active]="isFilterSelected(opt.id)"
                    [disabled]="disabled()"
                    (click)="onSelectFilter(opt.id)"
                  >
                    <div
                      class="vt-filter-thumb-wrap"
                      [class.is-rumble-thumb]="opt.id === 'rumble'"
                      [class.is-rainbow-thumb]="opt.id === 'rainbow'"
                      [class.is-vhs-thumb]="opt.id === 'vhs'"
                    >
                      @if (opt.id === 'groovy') {
                        <canvas
                          #groovyThumbCanvas
                          width="120"
                          height="75"
                          class="vt-filter-thumb-img"
                          [style.filter]="filterPreviewCss('groovy')"
                        ></canvas>
                      } @else if (previewFrameUrl()) {
                        <img
                          [src]="previewFrameUrl()!"
                          [alt]="opt.label"
                          class="vt-filter-thumb-img"
                          [style.filter]="filterPreviewCss(opt.id)"
                        />
                      } @else {
                        <div class="vt-filter-thumb-fallback" [style.filter]="filterPreviewCss(opt.id)"></div>
                      }
                      @if (opt.id === 'vhs') {
                        <span class="vt-vhs-thumb-scanlines" aria-hidden="true"></span>
                      }
                    </div>
                    <span class="vt-filter-name">{{ opt.label }}</span>
                  </button>
                }
              </div>

              <div class="vt-intensity-row">
                <label for="vt-filter-intensity" class="vt-style-label">
                  Intensity · {{ config().filterIntensity }}%
                </label>
                <input
                  id="vt-filter-intensity"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  [disabled]="disabled() || activeFilters().length === 0"
                  [value]="config().filterIntensity"
                  [style.--slider-progress.%]="config().filterIntensity"
                  (input)="onIntensityInput($event)"
                  class="vt-studio-slider"
                />
              </div>
              @if (filterLoopNotice(); as fNotice) {
                <p class="vt-loop-notice" role="status">{{ fNotice }}</p>
              }
            </div>
          }

          @case ('vibe') {
            <div class="vt-panel-body">
              <div class="vt-filter-grid" role="group" aria-label="GIF vibes">
                @for (v of vibeOptions; track v.id) {
                  <button
                    type="button"
                    class="vt-filter-card"
                    [class.is-active]="config().vibe === v.id"
                    [disabled]="disabled()"
                    [title]="v.description"
                    (click)="onSelectVibe(v.id)"
                  >
                    <div
                      class="vt-filter-thumb-wrap"
                      [class.is-glitch-thumb]="v.id === 'glitch'"
                      [class.is-neon-thumb]="v.id === 'neon'"
                      [class.is-dreamy-thumb]="v.id === 'dreamy'"
                      [class.is-retro-thumb]="v.id === 'retro'"
                    >
                      @if (previewFrameUrl()) {
                        <img
                          [src]="previewFrameUrl()!"
                          [alt]="v.label"
                          class="vt-filter-thumb-img"
                          [style.filter]="vibePreviewCss(v.id)"
                        />
                      } @else {
                        <div class="vt-filter-thumb-fallback" [style.filter]="vibePreviewCss(v.id)"></div>
                      }
                      @if (v.id === 'retro') {
                        <span class="vt-retro-thumb-vignette" aria-hidden="true"></span>
                      }
                    </div>
                    <span class="vt-filter-name">{{ v.label }}</span>
                  </button>
                }
              </div>

              <div class="vt-intensity-row">
                <label for="vt-vibe-intensity" class="vt-style-label">
                  Intensity · {{ config().vibeIntensity }}%
                </label>
                <input
                  id="vt-vibe-intensity"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  [disabled]="disabled() || config().vibe === 'none'"
                  [value]="config().vibeIntensity"
                  [style.--slider-progress.%]="config().vibeIntensity"
                  (input)="onVibeIntensityInput($event)"
                  class="vt-studio-slider"
                />
              </div>
              @if (vibeLoopNotice(); as vNotice) {
                <p class="vt-loop-notice" role="status">{{ vNotice }}</p>
              }
            </div>
          }

          @case ('loop') {
            <div class="vt-panel-body">
              <div class="vt-field-block">
                <span class="vt-style-label">Loop type</span>
                <div class="vt-seg-row" role="group" aria-label="Loop type">
                  @for (dir of loopTypeOptions; track dir.id) {
                    <button
                      type="button"
                      class="vt-seg-btn"
                      [class.is-active]="config().direction === dir.id"
                      [disabled]="disabled()"
                      (click)="onSelectLoopType(dir.id)"
                    >
                      {{ dir.label }}
                    </button>
                  }
                </div>
              </div>
              <label class="vt-loop-check-row" [class.is-disabled]="disabled()">
                <input
                  type="checkbox"
                  [checked]="config().playOnce"
                  [disabled]="disabled()"
                  (change)="onPlayOnceChange($event)"
                  class="vt-checkbox-input"
                />
                <span>Play once</span>
              </label>
            </div>
          }

          @case ('crop') {
            <div class="vt-panel-body">
              <div class="vt-crop-toolbar">
                <div class="vt-chip-row" role="group" aria-label="Crop aspect ratios">
                  @for (chip of cropChips; track chip.id) {
                    <button
                      type="button"
                      class="vt-chip-btn"
                      [class.is-active]="config().crop === chip.value"
                      [disabled]="disabled()"
                      (click)="onSelectCrop(chip.value)"
                    >
                      {{ chip.label }}
                    </button>
                  }
                </div>

                @if (config().crop !== 'original' || config().cropRect) {
                  <button
                    type="button"
                    class="vt-reset-chip-btn"
                    (click)="resetCropRequested.emit()"
                  >
                    Reset crop
                  </button>
                }
              </div>

              @if (config().crop === 'custom') {
                <div class="vt-custom-crop-row">
                  <label class="vt-custom-dim">
                    <span>Width (px)</span>
                    <input
                      type="number"
                      min="64"
                      [max]="maxDimW()"
                      [value]="config().customCropWidth"
                      (input)="onCustomWidthInput($event)"
                      class="vt-studio-input vt-dim-input"
                    />
                  </label>
                  <span class="vt-lock-pill" title="Aspect ratio locked">
                    <ts-icon name="lock" [size]="12" />
                    Locked
                  </span>
                  <label class="vt-custom-dim">
                    <span>Height (px)</span>
                    <input
                      type="number"
                      min="64"
                      [max]="maxDimH()"
                      [value]="config().customCropHeight"
                      (input)="onCustomHeightInput($event)"
                      class="vt-studio-input vt-dim-input"
                    />
                  </label>
                </div>
              }
            </div>
          }

          @case ('layers') {
            <div class="vt-panel-body">
              @if (config().layers.length === 0) {
                <p class="vt-empty-note">Add a caption or sticker to see and reorder layers.</p>
              } @else {
                <div class="vt-layers-list">
                  @for (layer of config().layers; track layer.id; let i = $index) {
                    <div
                      class="vt-layer-row"
                      [class.is-selected]="selectedLayerId() === layer.id"
                      [class.is-drop-target]="dragOverIndex() === i"
                      draggable="true"
                      (dragstart)="onLayerDragStart(i, $event)"
                      (dragover)="onLayerDragOver(i, $event)"
                      (drop)="onLayerDrop(i, $event)"
                      (dragend)="dragIndex.set(null); dragOverIndex.set(null)"
                      (click)="layerSelect.emit(layer.id)"
                    >
                      <span class="vt-grip" title="Drag to reorder">
                        <ts-icon name="grip-vertical" [size]="14" />
                      </span>
                      <span class="vt-layer-thumb">
                        @if (layer.kind === 'sticker' && layerStickerUrl(layer); as stUrl) {
                          <img [src]="stUrl" [alt]="layer.name" class="vt-layer-thumb-img" />
                        } @else {
                          <span class="vt-layer-thumb-text" [style.color]="layer.color || '#FFFFFF'">Aa</span>
                        }
                      </span>
                      <div class="vt-layer-main">
                        <div class="vt-layer-top">
                          <span class="vt-list-name">{{ layer.name }}</span>
                          <span class="vt-list-time">{{ format(layer.startTime) }} – {{ format(layer.endTime) }}</span>
                        </div>
                        <div class="vt-layer-dur-track" aria-hidden="true">
                          <span
                            class="vt-layer-dur-fill"
                            [class.is-caption]="layer.kind === 'caption'"
                            [style.left.%]="layerBarLeft(layer)"
                            [style.width.%]="layerBarWidth(layer)"
                          ></span>
                        </div>
                      </div>
                      <button
                        type="button"
                        class="vt-list-del"
                        aria-label="Delete layer"
                        (click)="$event.stopPropagation(); layerRemove.emit(layer.id)"
                      >
                        <ts-icon name="trash-2" [size]="13" />
                      </button>
                    </div>
                  }
                </div>
              }
            </div>
          }
        }
        @if (panel === 'stickers' && providerTab() !== 'bundled') {
          <span class="vt-giphy-attribution vt-giphy-attribution--fixed">Powered by GIPHY</span>
        }
      </section>
    }
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-height: 0;
        width: 100%;
      }

      .vt-studio-panel {
        position: relative;
        flex: 0 0 auto;
        min-height: 0;
        border: 0;
        border-radius: 0;
        background: transparent;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
      }

      .vt-studio-panel.is-stickers-panel {
        flex: 1 1 0%;
        height: 100%;
        min-height: 0;
        overflow: hidden;
      }

      .vt-studio-panel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
        flex-wrap: wrap;
      }

      .vt-studio-panel-title-wrap {
        display: flex;
        align-items: baseline;
        gap: var(--ts-space-8, 8px);
        min-width: 0;
      }

      .vt-studio-panel-title {
        margin: 0;
        font-size: 13px;
        font-weight: 700;
        color: var(--text);
      }

      .vt-studio-panel-hint {
        font-size: 11px;
        color: var(--text-3);
      }

      .vt-studio-close-btn {
        display: grid;
        place-items: center;
        width: 24px;
        height: 24px;
        border: 1px solid var(--border-subtle);
        border-radius: 6px;
        background: var(--surface);
        color: var(--text-2);
        cursor: pointer;
      }

      .vt-studio-close-btn:hover {
        color: var(--text);
        border-color: var(--border-strong);
      }

      .vt-panel-body {
        display: flex;
        flex-direction: column;
        flex: 0 0 auto;
        min-height: 0;
        gap: var(--ts-space-8, 8px);
      }

      .vt-studio-panel.is-stickers-panel .vt-panel-body {
        flex: 1 1 0%;
        min-height: 0;
      }

      .vt-text-add-row {
        display: flex;
        gap: var(--ts-space-8, 8px);
        align-items: center;
      }

      .vt-studio-input {
        flex: 1;
        min-width: 0;
        height: 32px;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text);
        padding: 0 10px;
        font-size: 12.5px;
      }

      .vt-studio-input:focus {
        outline: none;
        border-color: var(--accent);
        box-shadow: 0 0 0 3px var(--accent-soft);
      }

      .vt-style-popover-wrap {
        position: relative;
        flex-shrink: 0;
      }

      .vt-style-popover {
        position: absolute;
        right: 0;
        top: calc(100% + 6px);
        bottom: auto;
        width: 248px;
        max-height: min(360px, 65vh);
        overflow-y: auto;
        padding: 12px;
        border-radius: 12px;
        border: 1px solid var(--border-strong);
        background: var(--surface, #ffffff);
        box-shadow: 0 12px 28px rgba(15, 23, 42, 0.22);
        z-index: 40;
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-12, 12px);
        transform-origin: top right;
        animation: vtPopIn 160ms ease forwards;
      }

      .vt-field-block {
        display: flex;
        flex-direction: column;
        gap: 5px;
      }

      .vt-seg-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 4px;
        padding: 3px;
        border-radius: 10px;
        border: 1px solid var(--border-subtle);
        background: var(--bg-surface-subtle);
      }

      .vt-seg-btn {
        height: 30px;
        border-radius: 7px;
        border: 0;
        background: transparent;
        color: var(--text-2);
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        transition: all 140ms ease;
      }

      .vt-seg-btn:hover:not(:disabled) {
        color: var(--text);
      }

      .vt-seg-btn.is-active {
        background: var(--surface);
        color: var(--text);
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
      }

      .vt-loop-check-row {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 12.5px;
        font-weight: 500;
        color: var(--text);
        cursor: pointer;
        user-select: none;
        padding: 2px 0;
      }

      .vt-loop-check-row.is-disabled {
        opacity: 0.55;
        cursor: not-allowed;
      }

      .vt-checkbox-input {
        width: 15px;
        height: 15px;
        accent-color: var(--accent);
        cursor: inherit;
      }

      .vt-loop-notice {
        margin: 0;
        padding: 6px 8px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        color: var(--text-2);
        font-size: 11px;
        line-height: 1.35;
      }

      .vt-style-popover.is-closing {
        animation: vtPopOut 150ms ease forwards;
      }

      @keyframes vtPopIn {
        from { opacity: 0; transform: translateY(-4px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }

      @keyframes vtPopOut {
        from { opacity: 1; transform: translateY(0) scale(1); }
        to { opacity: 0; transform: translateY(-4px) scale(0.97); }
      }

      .vt-popover-field {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .vt-popover-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
      }

      .vt-popover-toggle-row {
        cursor: pointer;
      }

      .vt-style-label {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--text-2);
        white-space: nowrap;
      }

      .vt-style-val {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--text);
        font-variant-numeric: tabular-nums;
      }

      .vt-studio-slider {
        --slider-progress: 50%;
        -webkit-appearance: none;
        appearance: none;
        width: 96px;
        height: 18px;
        background: transparent;
        cursor: pointer;
      }

      .vt-studio-slider--full {
        width: 100%;
      }

      .vt-studio-slider::-webkit-slider-runnable-track {
        height: 4px;
        border-radius: 999px;
        background: linear-gradient(
          to right,
          var(--accent, #2563EB) var(--slider-progress),
          var(--border-strong) var(--slider-progress)
        );
      }

      .vt-studio-slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 13px;
        height: 13px;
        margin-top: -4.5px;
        border-radius: 50%;
        border: 2px solid var(--surface);
        background: var(--accent, #2563EB);
      }

      .vt-swatch-row {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
      }

      .vt-swatch-btn {
        width: 20px;
        height: 20px;
        border-radius: 999px;
        border: 1.5px solid var(--border-strong);
        padding: 0;
        cursor: pointer;
      }

      .vt-swatch-btn.is-active {
        box-shadow: 0 0 0 2px var(--surface), 0 0 0 3.5px var(--accent);
      }

      .vt-color-picker-wrap {
        position: relative;
        width: 20px;
        height: 20px;
        border-radius: 999px;
        overflow: hidden;
        border: 1.5px solid var(--border-strong);
        background: conic-gradient(
          from 0deg,
          #ef4444,
          #f59e0b,
          #eab308,
          #10b981,
          #3b82f6,
          #8b5cf6,
          #ec4899,
          #ef4444
        );
        cursor: pointer;
        display: inline-flex;
      }

      .vt-color-picker-wrap input {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        border: 0;
        padding: 0;
        opacity: 0;
        cursor: pointer;
      }

      .vt-align-group {
        display: inline-flex;
        border: 1px solid var(--border-strong);
        border-radius: 8px;
        overflow: hidden;
        background: var(--surface);
      }

      .vt-icon-seg-btn {
        width: 28px;
        height: 26px;
        border: 0;
        background: transparent;
        color: var(--text-2);
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .vt-icon-seg-btn.is-active {
        background: var(--accent-soft);
        color: var(--accent);
      }

      .vt-studio-switch {
        position: relative;
        width: 34px;
        height: 19px;
        appearance: none;
        -webkit-appearance: none;
        border-radius: 999px;
        border: 1px solid var(--border-strong);
        background: var(--bg-surface-strong);
        cursor: pointer;
      }

      .vt-studio-switch::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 13px;
        height: 13px;
        border-radius: 50%;
        background: #ffffff;
        transition: transform 140ms ease;
      }

      .vt-studio-switch:checked {
        background: var(--accent);
        border-color: var(--accent);
      }

      .vt-studio-switch:checked::after {
        transform: translateX(15px);
      }

      .vt-caption-list,
      .vt-layers-list {
        display: flex;
        flex-direction: column;
        gap: var(--ts-space-8, 8px);
        max-height: 136px;
        overflow-y: auto;
      }

      .vt-list-row,
      .vt-layer-row {
        display: flex;
        align-items: center;
        gap: var(--ts-space-8, 8px);
        padding: 6px 8px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        cursor: pointer;
      }

      .vt-list-row.is-selected,
      .vt-layer-row.is-selected {
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      .vt-layer-row.is-drop-target {
        border-top: 2px solid var(--accent);
      }

      .vt-list-name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 12px;
        font-weight: 600;
        color: var(--text);
      }

      .vt-list-time {
        font-size: 11px;
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }

      .vt-list-del {
        width: 22px;
        height: 22px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--text-3);
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .vt-list-del:hover {
        color: var(--error, #ef4444);
        background: var(--bg-surface-subtle);
      }

      .vt-sticker-top-bar {
        display: flex;
        flex-wrap: wrap;
        gap: var(--ts-space-8, 8px);
        align-items: center;
      }

      .vt-search-wrap {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 0 6px 0 9px;
        height: 30px;
        border-radius: 9px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text-3);
        flex: 1 1 180px;
        min-width: 0;
      }

      .vt-search-wrap:focus-within {
        border-color: var(--tool-accent, var(--accent));
        box-shadow: 0 0 0 3px var(--tool-accent-soft, var(--accent-soft));
      }

      .vt-search-wrap--head {
        flex: 1 0 100%;
        min-width: 0;
      }

      .vt-search-input,
      .vt-search-input:focus,
      .vt-search-input:focus-visible {
        flex: 1;
        min-width: 56px;
        border: 0 !important;
        box-shadow: none !important;
        background: transparent !important;
        color: var(--text);
        font-size: 12px;
        padding: 0;
        outline: none !important;
      }

      .vt-search-inline-badges {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .vt-inline-chip-btn {
        height: 22px !important;
        padding: 0 8px !important;
        font-size: 11px !important;
        white-space: nowrap;
      }

      .vt-spin-icon {
        display: inline-flex;
        color: var(--accent);
        animation: vtSpin 0.85s linear infinite;
        flex-shrink: 0;
      }

      @keyframes vtSpin {
        to {
          transform: rotate(360deg);
        }
      }

      .vt-chip-row {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }

      .vt-chip-btn {
        height: 26px;
        padding: 0 10px;
        border-radius: 999px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text-2);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        transition: all 120ms ease;
      }

      .vt-chip-btn.is-active {
        border-color: var(--accent);
        background: var(--accent-soft);
        color: var(--accent);
      }

      .vt-reset-chip-btn {
        height: 26px;
        padding: 0 10px;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text-2);
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-sticker-scroll-wrap {
        flex: 1 1 0%;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        padding-right: 4px;
        scrollbar-width: thin;
        scrollbar-color: var(--border-strong) transparent;
      }

      .vt-sticker-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        grid-auto-rows: max-content;
        align-content: start;
        gap: 6px;
        width: 100%;
        height: auto;
        flex: none;
      }

      .vt-sticker-tile {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        padding: 6px 4px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        cursor: pointer;
      }

      .vt-sticker-tile:hover {
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      .vt-sticker-img {
        width: 34px;
        height: 34px;
        object-fit: contain;
      }

      .vt-sticker-label {
        font-size: 10px;
        font-weight: 500;
        color: var(--text-2);
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .vt-filter-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 6px;
      }

      .vt-filter-card {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        padding: 4px;
        border-radius: 8px;
        border: 1.5px solid var(--border-subtle);
        background: var(--surface);
        cursor: pointer;
      }

      .vt-filter-card.is-active {
        border-color: var(--accent);
        background: var(--accent-soft);
      }

      .vt-filter-thumb-wrap {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 10;
        border-radius: 5px;
        overflow: hidden;
        background: #0f172a;
      }

      .vt-filter-thumb-img,
      .vt-filter-thumb-fallback {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      .vt-filter-thumb-fallback {
        background: linear-gradient(135deg, #2563eb, #10b981, #f59e0b);
      }

      .vt-filter-thumb-wrap.is-rainbow-thumb .vt-filter-thumb-img,
      .vt-filter-thumb-wrap.is-rainbow-thumb .vt-filter-thumb-fallback {
        animation: vtThumbRainbow 2.2s linear infinite;
      }

      .vt-filter-thumb-wrap.is-rumble-thumb .vt-filter-thumb-img,
      .vt-filter-thumb-wrap.is-rumble-thumb .vt-filter-thumb-fallback {
        animation: vtThumbRumble 0.35s linear infinite;
      }

      .vt-filter-thumb-wrap.is-vhs-thumb .vt-filter-thumb-img,
      .vt-filter-thumb-wrap.is-vhs-thumb .vt-filter-thumb-fallback {
        animation: vtThumbVhs 0.9s steps(2, end) infinite;
      }

      .vt-filter-thumb-wrap.is-glitch-thumb .vt-filter-thumb-img,
      .vt-filter-thumb-wrap.is-glitch-thumb .vt-filter-thumb-fallback {
        animation: vtThumbGlitch 0.8s steps(2, end) infinite;
      }

      .vt-filter-thumb-wrap.is-retro-thumb .vt-filter-thumb-img,
      .vt-filter-thumb-wrap.is-retro-thumb .vt-filter-thumb-fallback {
        filter: sepia(80%) contrast(112%);
      }

      .vt-retro-thumb-vignette {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: radial-gradient(circle, transparent 48%, rgba(15, 10, 5, 0.65) 100%);
      }

      .vt-vhs-thumb-scanlines {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: repeating-linear-gradient(
          to bottom,
          transparent 0 2px,
          rgba(0, 0, 0, 0.36) 2px 3px
        );
        animation: vtThumbScan 0.4s linear infinite;
      }

      @keyframes vtThumbVhs {
        0% {
          filter: contrast(114%) saturate(82%) drop-shadow(2px 0 0 rgba(255, 0, 80, 0.5)) drop-shadow(-2px 0 0 rgba(0, 220, 255, 0.5));
        }
        50% {
          filter: contrast(114%) saturate(82%) drop-shadow(1px 0 0 rgba(255, 0, 80, 0.3)) drop-shadow(-1px 0 0 rgba(0, 220, 255, 0.3));
        }
      }

      @keyframes vtThumbGlitch {
        0%, 100% { transform: translateX(0); filter: drop-shadow(2px 0 0 #ff0055) drop-shadow(-2px 0 0 #00e5ff); }
        40% { transform: translateX(-2px); filter: drop-shadow(3px 0 0 #ff0055) drop-shadow(-3px 0 0 #00e5ff); }
        70% { transform: translateX(2px); filter: drop-shadow(1px 0 0 #ff0055) drop-shadow(-1px 0 0 #00e5ff); }
      }

      @keyframes vtThumbScan {
        from { background-position-y: 0; }
        to { background-position-y: 4px; }
      }

      @keyframes vtThumbRainbow {
        0% { filter: hue-rotate(0deg) saturate(155%); }
        100% { filter: hue-rotate(360deg) saturate(155%); }
      }

      @keyframes vtThumbRumble {
        0% { transform: translate(0, 0) scale(1.08); }
        25% { transform: translate(2px, -2px) scale(1.08); }
        50% { transform: translate(-2px, 1px) scale(1.08); }
        75% { transform: translate(1px, 2px) scale(1.08); }
        100% { transform: translate(0, 0) scale(1.08); }
      }

      .vt-filter-name {
        font-size: 10.5px;
        font-weight: 600;
        color: var(--text-2);
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: 100%;
      }

      .vt-intensity-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
      }

      .vt-intensity-row .vt-studio-slider {
        flex: 1;
        width: auto;
      }

      .vt-crop-toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--ts-space-8, 8px);
      }

      .vt-custom-crop-row {
        display: flex;
        align-items: flex-end;
        gap: var(--ts-space-8, 8px);
      }

      .vt-custom-dim {
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 11px;
        font-weight: 600;
        color: var(--text-2);
        flex: 1;
      }

      .vt-dim-input {
        height: 30px;
        font-variant-numeric: tabular-nums;
      }

      .vt-lock-pill {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 30px;
        padding: 0 8px;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        color: var(--text-2);
        font-size: 11px;
        font-weight: 600;
      }

      .vt-grip {
        color: var(--text-3);
        cursor: grab;
        display: grid;
        place-items: center;
      }

      .vt-layer-thumb {
        width: 24px;
        height: 24px;
        border-radius: 6px;
        border: 1px solid var(--border-subtle);
        background: #0f172a;
        display: grid;
        place-items: center;
        flex-shrink: 0;
        overflow: hidden;
      }

      .vt-layer-thumb-img {
        width: 20px;
        height: 20px;
        object-fit: contain;
      }

      .vt-layer-thumb-text {
        font-size: 11px;
        font-weight: 800;
      }

      .vt-layer-main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }

      .vt-layer-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }

      .vt-layer-dur-track {
        position: relative;
        height: 4px;
        border-radius: 999px;
        background: var(--bg-surface-strong);
        overflow: hidden;
      }

      .vt-layer-dur-fill {
        position: absolute;
        top: 0;
        bottom: 0;
        border-radius: 999px;
        background: #f59e0b;
      }

      .vt-layer-dur-fill.is-caption {
        background: #10b981;
      }

      .vt-empty-note {
        margin: 4px 0;
        font-size: 12px;
        color: var(--text-3);
        text-align: center;
        grid-column: 1 / -1;
      }

      .vt-provider-row {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 3px;
        padding: 2px;
        border-radius: 9px;
        background: var(--surface);
        border: 1px solid var(--border-subtle);
      }

      .vt-consent-card {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 9px 10px;
        border-radius: 9px;
        border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border-strong));
        background: var(--bg-surface-subtle);
      }

      .vt-consent-msg {
        margin: 0;
        font-size: 11.5px;
        line-height: 1.4;
        color: var(--text);
      }

      .vt-consent-actions {
        display: flex;
        justify-content: flex-end;
        gap: 6px;
      }

      .vt-provider-row--inline {
        margin-left: auto;
        flex-shrink: 0;
        min-width: 0;
      }

      .vt-provider-row--inline .vt-provider-btn {
        font-size: 11px;
        padding: 3px 7px;
      }

      .vt-provider-btn {
        border: 0;
        background: transparent;
        color: var(--text-2);
        font-size: 11.5px;
        font-weight: 600;
        padding: 3px 8px;
        border-radius: 7px;
        cursor: pointer;
        transition: all 140ms ease;
      }

      .vt-provider-btn.is-active {
        background: var(--accent-soft);
        color: var(--accent);
      }

      .vt-giphy-grid {
        padding-bottom: 28px;
      }

      @media (max-width: 960px) {
        .vt-sticker-scroll-wrap {
          flex: 0 0 auto;
          max-height: 280px;
        }
      }

      .vt-giphy-loading-state {
        grid-column: 1 / -1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 8px 0 4px;
        font-size: 12px;
        font-weight: 600;
        color: var(--text-2);
      }

      .vt-tile-loader {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        pointer-events: none;
      }

      .vt-skeleton-tile--spin {
        display: grid;
        place-items: center;
      }

      .vt-giphy-card {
        position: relative;
        border-radius: 8px;
        border: 1px solid var(--border-subtle);
        background: var(--surface);
        overflow: hidden;
        aspect-ratio: 1 / 1;
      }

      .vt-giphy-card.is-disabled {
        opacity: 0.45;
      }

      .vt-giphy-pick-btn {
        width: 100%;
        height: 100%;
        padding: 0;
        border: 0;
        background: transparent;
        cursor: pointer;
        display: block;
      }

      .vt-giphy-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
        opacity: 0;
        transition: opacity 150ms ease;
      }

      .vt-giphy-img.is-loaded {
        opacity: 1;
      }

      .vt-fav-btn {
        position: absolute;
        top: 4px;
        right: 4px;
        width: 22px;
        height: 22px;
        border-radius: 999px;
        border: 1px solid rgba(255, 255, 255, 0.2);
        background: rgba(15, 23, 42, 0.68);
        color: #e2e8f0;
        display: grid;
        place-items: center;
        cursor: pointer;
      }

      .vt-fav-btn.is-fav {
        color: #f43f5e;
        background: rgba(255, 255, 255, 0.92);
      }

      .vt-skeleton-tile {
        aspect-ratio: 1 / 1;
        border-radius: 8px;
        background: linear-gradient(
          90deg,
          var(--bg-surface-strong) 25%,
          var(--surface) 50%,
          var(--bg-surface-strong) 75%
        );
        background-size: 200% 100%;
        animation: vtSkeletonShimmer 1.2s infinite;
      }

      @keyframes vtSkeletonShimmer {
        0% { background-position: 200% 0; }
        100% { background-position: -200% 0; }
      }

      .vt-giphy-error {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        font-size: 12px;
        color: var(--text-2);
      }

      .vt-giphy-attribution {
        font-size: 10px;
        font-weight: 600;
        color: var(--text-3);
        letter-spacing: 0.02em;
      }

      .vt-giphy-attribution--fixed {
        position: absolute;
        right: 10px;
        bottom: 8px;
        z-index: 5;
        pointer-events: none;
        padding: 2px 8px;
        border-radius: 999px;
        border: 1px solid var(--border-subtle);
        background: color-mix(in srgb, var(--surface) 88%, transparent);
        backdrop-filter: blur(6px);
      }

      @media (max-width: 640px) {
        .vt-filter-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
      }
    `,
  ],
})
export class GifStudioPanelComponent implements OnDestroy {
  readonly activePanel = input<GifPanelId | null>(null);
  readonly config = input.required<GifConfig>();
  readonly selectedLayerId = input<string | null>(null);
  readonly duration = input<number>(0);
  readonly trimStart = input<number>(0);
  readonly trimEnd = input<number>(0);
  readonly currentTime = input<number>(0);
  readonly sourceWidth = input<number>(0);
  readonly sourceHeight = input<number>(0);
  readonly previewFrameUrl = input<string | null>(null);
  readonly disabled = input<boolean>(false);
  readonly consentGranted = input<boolean>(false);
  readonly favorites = input<readonly GiphyMediaItem[]>([]);

  readonly closePanel = output<void>();
  readonly layerAdd = output<GifLayerItem>();
  readonly layerUpdate = output<{ id: string; patch: Partial<GifLayerItem> }>();
  readonly layerRemove = output<string>();
  readonly layerSelect = output<string | null>();
  readonly layerReorder = output<{ fromIndex: number; toIndex: number }>();
  readonly configChange = output<Partial<GifConfig>>();
  readonly resetCropRequested = output<void>();
  readonly grantConsent = output<void>();
  readonly toggleFavorite = output<GiphyMediaItem>();
  readonly reactionPresetClick = output<GifReactionPresetId>();

  private readonly giphyService = inject(GiphyService, { optional: true });

  @ViewChild('stylePopoverWrap') stylePopoverWrap?: ElementRef<HTMLElement>;
  @ViewChild('groovyThumbCanvas') groovyThumbCanvas?: ElementRef<HTMLCanvasElement>;

  readonly styleDisclosure = createAnimatedDisclosure(170);

  readonly swatches = COLOR_SWATCHES;
  readonly stickerCategories = GIF_STICKER_CATEGORIES;
  readonly filterOptions = GIF_FILTER_OPTIONS;
  readonly vibeOptions = GIF_VIBE_OPTIONS;
  readonly textAnimations = GIF_TEXT_ANIMATIONS;
  readonly fontOptions = GIF_FONT_OPTIONS;
  readonly reactionPresets = GIF_REACTION_PRESETS;
  readonly cropChips = CROP_PRESET_CHIPS;
  readonly loopTypeOptions: readonly { id: GifDirection; label: string }[] = [
    { id: 'forward', label: 'Normal' },
    { id: 'reverse', label: 'Reverse' },
  ];
  readonly skeletonPlaceholders = [1, 2, 3, 4, 5, 6];

  readonly providerTab = signal<GiphyProviderTab>('gifs');
  readonly giphySubCategory = signal<GiphySubCategory>('trending');
  readonly giphyQuery = signal<string>('');
  readonly giphyItems = signal<GiphyMediaItem[]>([]);
  readonly giphyLoading = signal<boolean>(false);
  readonly giphyLoadingMore = signal<boolean>(false);
  readonly giphyHasMore = signal<boolean>(false);
  readonly giphyOffset = signal<number>(0);
  readonly giphyError = signal<string | null>(null);
  readonly loadedImageUrls = signal<ReadonlySet<string>>(new Set());
  readonly pendingGiphyConsent = signal<boolean>(false);

  readonly filteredFavorites = computed(() => {
    const q = this.giphyQuery().trim().toLowerCase();
    const list = this.favorites();
    if (!q) return list;
    return list.filter((item) => item.title.toLowerCase().includes(q));
  });

  readonly captionDraft = signal<string>('');
  readonly defaultFontSize = signal<number>(28);
  readonly defaultFontFamily = signal<GifFontFamily>('sans');
  readonly defaultColor = signal<string>('#FFFFFF');
  readonly defaultAlign = signal<GifTextAlign>('center');
  readonly defaultBgEnabled = signal<boolean>(true);
  readonly defaultTextAnimation = signal<GifTextAnimation>('none');

  readonly stickerQuery = signal<string>('');
  readonly activeStickerCategory = signal<GifStickerCategory>('trending');
  readonly dragIndex = signal<number | null>(null);
  readonly dragOverIndex = signal<number | null>(null);

  private groovyTimer: ReturnType<typeof setInterval> | null = null;
  private groovyImg: HTMLImageElement | null = null;
  private groovyFrameLoadedUrl: string | null = null;
  private giphyDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private giphyAbortController: AbortController | null = null;

  readonly panelTitle = computed(() => {
    switch (this.activePanel()) {
      case 'text':
        return 'Text';
      case 'stickers':
        return 'GIF & Emoji';
      case 'filters':
        return 'Filters';
      case 'vibe':
        return 'Vibe';
      case 'loop':
        return 'Loop';
      case 'crop':
        return 'Crop';
      case 'layers':
        return 'Layers';
      default:
        return '';
    }
  });

  readonly clipSpanSeconds = computed(() => {
    const lo = this.trimStart();
    const hi = this.trimEnd() || this.duration();
    return Math.max(0, hi - lo);
  });

  readonly activeFilters = computed<readonly GifFilterId[]>(() =>
    resolveActiveFilters(
      this.config().filters.length > 0 ? this.config().filters : this.config().filter
    )
  );

  readonly filterLoopNotice = computed(() =>
    getLoopAdjustmentNotice(
      this.activeFilters(),
      this.config().filterIntensity,
      'none',
      0,
      this.clipSpanSeconds()
    )
  );

  readonly vibeLoopNotice = computed(() =>
    getLoopAdjustmentNotice(
      'none',
      0,
      this.config().vibe,
      this.config().vibeIntensity,
      this.clipSpanSeconds()
    )
  );

  readonly captionLayers = computed(() =>
    this.config().layers.filter((l) => l.kind === 'caption')
  );

  readonly selectedCaption = computed(() => {
    const id = this.selectedLayerId();
    if (!id) return null;
    const found = this.config().layers.find((l) => l.id === id && l.kind === 'caption');
    return found ?? null;
  });

  readonly activeFontSize = computed(
    () => this.selectedCaption()?.fontSize ?? this.defaultFontSize()
  );
  readonly activeFontFamily = computed<GifFontFamily>(
    () => this.selectedCaption()?.fontFamily ?? this.defaultFontFamily()
  );
  readonly activeColor = computed(
    () => this.selectedCaption()?.color ?? this.defaultColor()
  );
  readonly activeAlign = computed<GifTextAlign>(
    () => this.selectedCaption()?.align ?? this.defaultAlign()
  );
  readonly activeBgEnabled = computed(
    () => this.selectedCaption()?.bgEnabled ?? this.defaultBgEnabled()
  );
  readonly activeTextAnimation = computed<GifTextAnimation>(
    () => this.selectedCaption()?.animation ?? this.defaultTextAnimation()
  );

  readonly visibleStickers = computed(() => {
    const q = this.stickerQuery().trim().toLowerCase();
    if (q) {
      return BUNDLED_GIF_STICKERS.filter(
        (s) => s.name.toLowerCase().includes(q) || s.tags.some((t) => t.includes(q))
      );
    }
    const cat = this.activeStickerCategory();
    return BUNDLED_GIF_STICKERS.filter((s) => s.category === cat);
  });

  readonly maxDimW = computed(() => Math.max(720, this.sourceWidth() || 1920));
  readonly maxDimH = computed(() => Math.max(720, this.sourceHeight() || 1080));

  private prevActivePanel: GifPanelId | null = null;

  constructor() {
    effect(() => {
      const panel = this.activePanel();
      const prev = this.prevActivePanel;
      this.prevActivePanel = panel;

      if (panel !== 'text' && this.styleDisclosure.open()) {
        this.styleDisclosure.close();
      }
      if (panel === 'stickers' && prev !== 'stickers') {
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        untracked(() => this.selectProviderTab(offline ? 'bundled' : 'gifs'));
      }
      if (panel === 'filters') {
        this.startGroovyThumbnailAnimation();
      } else {
        this.stopGroovyThumbnailAnimation();
      }
    });
  }

  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: Event): void {
    if (!this.styleDisclosure.open()) return;
    const target = event.target as Node | null;
    if (target && !this.stylePopoverWrap?.nativeElement.contains(target)) {
      this.styleDisclosure.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.styleDisclosure.open()) {
      this.styleDisclosure.close();
    }
  }

  ngOnDestroy(): void {
    this.styleDisclosure.destroy();
    this.stopGroovyThumbnailAnimation();
    if (this.giphyDebounceTimer) {
      clearTimeout(this.giphyDebounceTimer);
      this.giphyDebounceTimer = null;
    }
    if (this.giphyAbortController) {
      this.giphyAbortController.abort();
      this.giphyAbortController = null;
    }
  }

  selectProviderTab(tab: GiphyProviderTab): void {
    this.pendingGiphyConsent.set(false);
    if (tab === 'bundled') {
      this.providerTab.set('bundled');
      this.giphyError.set(null);
      return;
    }
    this.providerTab.set(tab);
    this.giphySubCategory.set('trending');
    if (this.giphyQuery().trim() && !this.consentGranted()) {
      this.pendingGiphyConsent.set(true);
      return;
    }
    void this.loadGiphyPage(true);
  }

  selectGiphySubCategory(sub: GiphySubCategory): void {
    this.pendingGiphyConsent.set(false);
    this.giphySubCategory.set(sub);
    this.giphyQuery.set('');
    if (sub === 'trending') {
      void this.loadGiphyPage(true);
    }
  }

  onGiphySearchInput(raw: string): void {
    this.giphyQuery.set(raw);
    if (this.giphySubCategory() !== 'trending') {
      this.giphySubCategory.set('trending');
    }
    if (this.giphyDebounceTimer) clearTimeout(this.giphyDebounceTimer);
    this.giphyDebounceTimer = setTimeout(() => {
      this.giphyDebounceTimer = null;
      if (raw.trim() && !this.consentGranted()) {
        this.pendingGiphyConsent.set(true);
        return;
      }
      void this.loadGiphyPage(true);
    }, 300);
  }

  acceptGiphyConsent(): void {
    this.pendingGiphyConsent.set(false);
    this.grantConsent.emit();
    void this.loadGiphyPage(true);
  }

  cancelGiphyConsent(): void {
    this.pendingGiphyConsent.set(false);
    this.giphyQuery.set('');
    this.selectProviderTab('bundled');
  }

  onGiphyGridScroll(event: Event): void {
    if (this.giphySubCategory() !== 'trending') return;
    if (!this.giphyHasMore() || this.giphyLoading() || this.giphyLoadingMore()) return;
    const el = event.target as HTMLElement | null;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
      void this.loadGiphyPage(false);
    }
  }

  isFav(id: string): boolean {
    return this.favorites().some((item) => item.id === id);
  }

  isUnsupportedGiphy(item: GiphyMediaItem): boolean {
    return isDecodedUrlUnsupported(item.animatedUrl);
  }

  isImageLoaded(url: string): boolean {
    return this.loadedImageUrls().has(url);
  }

  markImageLoaded(url: string): void {
    this.loadedImageUrls.update((prev) => {
      if (prev.has(url)) return prev;
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  }

  onAddGiphyLayer(item: GiphyMediaItem): void {
    const range = this.resolveClipAnchoredRange();
    const vidAspect = (this.sourceWidth() || 16) / Math.max(1, this.sourceHeight() || 9);
    const itemAspect = (item.width || 1) / Math.max(1, item.height || 1);
    const w = 0.28;
    const h = clamp((w * vidAspect) / itemAspect, 0.14, 0.48);
    const layer: GifLayerItem = {
      id: `giphy-${item.id}-${Date.now()}`,
      kind: 'sticker',
      provider: 'giphy',
      externalId: item.id,
      externalPreviewUrl: item.previewUrl,
      externalAnimatedUrl: item.animatedUrl,
      attribution: item.attribution || 'Powered by GIPHY',
      name: item.title || 'GIPHY',
      x: clamp(0.5 - w / 2, 0.05, 0.72),
      y: clamp(0.5 - h / 2, 0.05, 0.78),
      w,
      h,
      rotationDeg: 0,
      startTime: range.startTime,
      endTime: range.endTime,
    };
    this.layerAdd.emit(layer);
  }

  private async loadGiphyPage(reset: boolean): Promise<void> {
    const tab = this.providerTab();
    if (tab === 'bundled' || !this.giphyService) return;

    if (this.giphyAbortController) {
      this.giphyAbortController.abort();
    }
    const controller = new AbortController();
    this.giphyAbortController = controller;

    const nextOffset = reset ? 0 : this.giphyOffset();
    if (reset) {
      this.giphyLoading.set(true);
      this.giphyError.set(null);
      this.giphyItems.set([]);
    } else {
      this.giphyLoadingMore.set(true);
    }

    try {
      const res = await this.giphyService.fetchMedia({
        kind: tab,
        query: this.giphyQuery(),
        limit: 24,
        offset: nextOffset,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      this.giphyItems.update((prev) => (reset ? res.items : [...prev, ...res.items]));
      this.giphyOffset.set(nextOffset + res.items.length);
      this.giphyHasMore.set(res.hasMore);
      this.giphyError.set(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg =
        err instanceof GiphyProxyError ? err.message : GIPHY_UNAVAILABLE_MSG;
      this.giphyError.set(msg);
      if (reset) {
        this.giphyItems.set([]);
      }
      this.giphyHasMore.set(false);
    } finally {
      if (!controller.signal.aborted) {
        this.giphyLoading.set(false);
        this.giphyLoadingMore.set(false);
      }
    }
  }

  toggleStylePopover(event: Event): void {
    event.stopPropagation();
    this.styleDisclosure.toggle();
  }

  format(sec: number): string {
    return formatTime(sec);
  }

  stickerUrl(st: BundledSticker): string {
    return getStickerAssetUrl(st);
  }

  layerStickerUrl(layer: GifLayerItem): string | null {
    if (layer.externalPreviewUrl) return layer.externalPreviewUrl;
    const st = getBundledSticker(layer.stickerId);
    return st ? getStickerAssetUrl(st) : null;
  }

  filterPreviewCss(filter: GifFilterId): string {
    if (filter === 'bw') {
      return buildCssFilterPreview('bw', this.isFilterSelected('bw') ? this.config().filterIntensity : 100, 0);
    }
    if (filter === 'groovy') {
      return buildCssFilterPreview('groovy', this.isFilterSelected('groovy') ? this.config().filterIntensity : 100, 0);
    }
    return 'none';
  }

  isFilterSelected(filter: GifFilterId): boolean {
    const active = this.activeFilters();
    if (filter === 'none') {
      return active.length === 0;
    }
    return active[0] === filter;
  }

  vibePreviewCss(vibe: GifVibeId): string {
    return buildCssVibePreview(vibe, this.config().vibe === vibe ? this.config().vibeIntensity : 85);
  }

  selectStickerCategory(cat: GifStickerCategory): void {
    this.stickerQuery.set('');
    this.activeStickerCategory.set(cat);
  }

  private startGroovyThumbnailAnimation(): void {
    if (this.groovyTimer || typeof window === 'undefined') return;
    let phase = 0;
    const draw = () => {
      const canvas = this.groovyThumbCanvas?.nativeElement;
      const frameUrl = this.previewFrameUrl();
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (frameUrl && this.groovyFrameLoadedUrl !== frameUrl) {
        this.groovyFrameLoadedUrl = frameUrl;
        const img = new Image();
        img.onload = () => {
          this.groovyImg = img;
          draw();
        };
        img.src = frameUrl;
      }

      const intensity = this.isFilterSelected('groovy') ? this.config().filterIntensity : 100;
      if (this.groovyImg && this.groovyImg.complete && this.groovyImg.naturalWidth > 0) {
        drawGroovyWaveFromSource(
          ctx,
          this.groovyImg,
          this.groovyImg.naturalWidth,
          this.groovyImg.naturalHeight,
          canvas.width,
          canvas.height,
          intensity,
          phase
        );
      } else {
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      phase += 0.25;
    };
    setTimeout(draw, 0);
    this.groovyTimer = setInterval(draw, 80);
  }

  private stopGroovyThumbnailAnimation(): void {
    if (this.groovyTimer) {
      clearInterval(this.groovyTimer);
      this.groovyTimer = null;
    }
  }

  private resolveClipAnchoredRange(): { startTime: number; endTime: number } {
    const dur = Math.max(0.2, this.duration() || 3);
    const lo = clamp(this.trimStart(), 0, dur);
    const hi = clamp(this.trimEnd() || dur, Math.min(dur, lo + 0.2), dur);
    const now = clamp(this.currentTime(), lo, hi);
    const s = now >= hi - 0.25 ? lo : now;
    return {
      startTime: Number(s.toFixed(2)),
      endTime: Number(hi.toFixed(2)),
    };
  }

  onAddCaption(): void {
    const text = this.captionDraft().trim();
    if (!text) return;
    const range = this.resolveClipAnchoredRange();
    const layer: GifLayerItem = {
      id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'caption',
      name: text.length > 22 ? `${text.slice(0, 22)}…` : text,
      text,
      color: this.defaultColor(),
      fontSize: this.defaultFontSize(),
      fontFamily: this.defaultFontFamily(),
      align: this.defaultAlign(),
      bgEnabled: this.defaultBgEnabled(),
      animation: this.defaultTextAnimation(),
      x: 0.14,
      y: 0.72,
      w: 0.72,
      h: 0.16,
      rotationDeg: 0,
      startTime: range.startTime,
      endTime: range.endTime,
    };
    this.captionDraft.set('');
    this.layerAdd.emit(layer);
  }

  onAddSticker(sticker: BundledSticker): void {
    const range = this.resolveClipAnchoredRange();
    const sw = this.sourceWidth() || 16;
    const sh = this.sourceHeight() || 9;
    const aspect = sw / Math.max(1, sh);
    const w = 0.22;
    const h = clamp(w * aspect, 0.14, 0.42);
    const layer: GifLayerItem = {
      id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'sticker',
      name: sticker.name,
      stickerId: sticker.id,
      x: clamp(0.5 - w / 2, 0.05, 0.78),
      y: clamp(0.5 - h / 2, 0.05, 0.78),
      w,
      h,
      rotationDeg: 0,
      startTime: range.startTime,
      endTime: range.endTime,
    };
    this.layerAdd.emit(layer);
  }

  onFontSizeInput(event: Event): void {
    const size = clamp(Math.round(Number((event.target as HTMLInputElement).value) || 28), 16, 56);
    this.defaultFontSize.set(size);
    const sel = this.selectedCaption();
    if (sel) this.layerUpdate.emit({ id: sel.id, patch: { fontSize: size } });
  }

  onColorChange(color: string): void {
    this.defaultColor.set(color);
    const sel = this.selectedCaption();
    if (sel) this.layerUpdate.emit({ id: sel.id, patch: { color } });
  }

  onAlignChange(align: GifTextAlign): void {
    this.defaultAlign.set(align);
    const sel = this.selectedCaption();
    if (sel) this.layerUpdate.emit({ id: sel.id, patch: { align } });
  }

  onEditSelectedCaptionText(text: string): void {
    const sel = this.selectedCaption();
    if (!sel) return;
    this.layerUpdate.emit({
      id: sel.id,
      patch: {
        text,
        name: text.trim() ? (text.trim().length > 22 ? `${text.trim().slice(0, 22)}…` : text.trim()) : 'Caption',
      },
    });
  }

  onFontFamilyChange(fontFamily: GifFontFamily): void {
    this.defaultFontFamily.set(fontFamily);
    const sel = this.selectedCaption();
    if (sel) this.layerUpdate.emit({ id: sel.id, patch: { fontFamily } });
  }

  onTextAnimationChange(animation: GifTextAnimation): void {
    this.defaultTextAnimation.set(animation);
    const sel = this.selectedCaption();
    if (sel) this.layerUpdate.emit({ id: sel.id, patch: { animation } });
  }

  onBgToggle(bgEnabled: boolean): void {
    this.defaultBgEnabled.set(bgEnabled);
    const sel = this.selectedCaption();
    if (sel) this.layerUpdate.emit({ id: sel.id, patch: { bgEnabled } });
  }

  onSelectFilter(filter: GifFilterId): void {
    this.configChange.emit({
      filter,
      filters: filter === 'none' ? [] : [filter],
    });
  }

  onSelectLoopType(direction: GifDirection): void {
    this.configChange.emit({ direction });
  }

  onPlayOnceChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.configChange.emit({
      playOnce: checked,
      loopMode: checked ? '1' : 'infinite',
    });
  }

  onIntensityInput(event: Event): void {
    const val = clamp(Math.round(Number((event.target as HTMLInputElement).value) || 0), 0, 100);
    this.configChange.emit({ filterIntensity: val });
  }

  onSelectVibe(vibe: GifVibeId): void {
    this.configChange.emit({ vibe });
  }

  onVibeIntensityInput(event: Event): void {
    const val = clamp(Math.round(Number((event.target as HTMLInputElement).value) || 0), 0, 100);
    this.configChange.emit({ vibeIntensity: val });
  }

  onSelectCrop(crop: CropAspect): void {
    if (crop === 'custom') {
      const baseW = this.sourceWidth() > 0 ? this.sourceWidth() : 480;
      const baseH = this.sourceHeight() > 0 ? this.sourceHeight() : 480;
      const ratio = this.config().customCropWidth / Math.max(1, this.config().customCropHeight || 1);
      const safeW = this.config().customCropWidth > 64 ? this.config().customCropWidth : baseW;
      const safeH = this.config().customCropHeight > 64 ? this.config().customCropHeight : Math.round(safeW / (baseW / baseH || ratio));
      this.configChange.emit({
        crop: 'custom',
        customCropWidth: safeW,
        customCropHeight: safeH,
        customCropAspectLocked: true,
      });
      return;
    }
    this.configChange.emit({ crop, cropRect: null });
  }

  onCustomWidthInput(event: Event): void {
    const nextW = clamp(Math.round(Number((event.target as HTMLInputElement).value) || 64), 64, this.maxDimW());
    const curW = Math.max(64, this.config().customCropWidth || 480);
    const curH = Math.max(64, this.config().customCropHeight || 480);
    const ratio = curW / curH;
    const nextH = clamp(Math.round(nextW / ratio), 64, this.maxDimH());
    this.configChange.emit({
      crop: 'custom',
      customCropWidth: nextW,
      customCropHeight: nextH,
      cropRect: null,
    });
  }

  onCustomHeightInput(event: Event): void {
    const nextH = clamp(Math.round(Number((event.target as HTMLInputElement).value) || 64), 64, this.maxDimH());
    const curW = Math.max(64, this.config().customCropWidth || 480);
    const curH = Math.max(64, this.config().customCropHeight || 480);
    const ratio = curW / curH;
    const nextW = clamp(Math.round(nextH * ratio), 64, this.maxDimW());
    this.configChange.emit({
      crop: 'custom',
      customCropWidth: nextW,
      customCropHeight: nextH,
      cropRect: null,
    });
  }

  layerBarLeft(layer: GifLayerItem): number {
    const dur = Math.max(0.1, this.duration() || 1);
    return clamp((Math.min(layer.startTime, layer.endTime) / dur) * 100, 0, 100);
  }

  layerBarWidth(layer: GifLayerItem): number {
    const dur = Math.max(0.1, this.duration() || 1);
    const lo = Math.min(layer.startTime, layer.endTime);
    const hi = Math.max(layer.startTime, layer.endTime);
    return clamp(((hi - lo) / dur) * 100, 4, 100 - this.layerBarLeft(layer));
  }

  onLayerDragStart(index: number, event: DragEvent): void {
    this.dragIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onLayerDragOver(index: number, event: DragEvent): void {
    event.preventDefault();
    this.dragOverIndex.set(index);
  }

  onLayerDrop(toIndex: number, event: DragEvent): void {
    event.preventDefault();
    const fromIndex = this.dragIndex();
    this.dragIndex.set(null);
    this.dragOverIndex.set(null);
    if (fromIndex !== null && fromIndex !== toIndex) {
      this.layerReorder.emit({ fromIndex, toIndex });
    }
  }
}
