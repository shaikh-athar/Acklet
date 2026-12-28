// apps/tool-photo-metadata/src/components/metadata-review/metadata-review.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal,
  computed,
  effect,
  viewChild,
  viewChildren,
  ElementRef,
  AfterViewInit,
  OnDestroy,
  NgZone,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TsIconComponent, HlmBadge, HlmInput } from '@acklet/tool-shell';
import {
  METADATA_GROUPS_ORDER,
  MetadataGroup,
  MetadataTag,
} from '../../engine/metadata.models';
import { formatByteSize } from '../../engine/binary-reader.util';
import { PhotoMetadataItem } from '../../services/photo-metadata-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
export type ReviewTab = 'overview' | 'raw';

interface GroupSection {
  group: MetadataGroup;
  icon: string;
  tags: MetadataTag[];
}

const GROUP_ICONS: Record<MetadataGroup, string> = {
  Location: 'map-pin',
  'Camera & Device': 'camera',
  'Date & Time': 'calendar',
  Exposure: 'sliders',
  'Image Info': 'image',
  Software: 'code',
  Other: 'list',
};

@Component({
  selector: 'app-metadata-review',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent, HlmBadge, HlmInput, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (item(); as photo) {
      <section class="pm-inspector-card" [attr.aria-label]="'photo-metadata.metadataReview.photoMetadataDetailsAria' | transloco">
        <!-- Unified Card Header: Photo Identity + Animated Segmented View Switcher -->
        <header class="pm-card-header">
          <div class="pm-photo-identity">
            <div class="pm-photo-thumb-wrap">
              @if (photo.previewUrl && !failedPreviewIds().has(photo.id)) {
                <img [src]="photo.previewUrl" [alt]="photo.fileName" class="pm-photo-thumb" (error)="markPreviewFailed(photo.id)" />
              } @else {
                <ts-icon name="image" [size]="22" />
              }
            </div>

            <div class="pm-photo-meta-col">
              <div class="pm-photo-title-row">
                <h3 class="pm-photo-name" [title]="photo.fileName">{{ photo.fileName }}</h3>
                <span hlmBadge variant="secondary" class="pm-fmt-badge">
                  {{ photo.parsed.formatLabel || (photo.parsed.format | uppercase) }}
                </span>

                @if (photo.parsed.gps) {
                  <span class="pm-status-pill is-warn">
                    <ts-icon name="map-pin" [size]="12" />
                    <span>{{ 'photo-metadata.metadataReview.locationFound' | transloco }}</span>
                  </span>
                } @else if (!photo.parsed.hasHiddenMetadata) {
                  <span class="pm-status-pill is-clean">
                    <ts-icon name="shield-check" [size]="12" />
                    <span>{{ 'photo-metadata.photoMetadata.noHiddenData' | transloco }}</span>
                  </span>
                } @else {
                  <span class="pm-status-pill is-info">
                    <ts-icon name="eye" [size]="12" />
                    <span>{{ hiddenTagCount() }} hidden {{ hiddenTagCount() === 1 ? 'field' : 'fields' }}</span>
                  </span>
                }
              </div>

              <div class="pm-photo-specs">
                @if (photo.parsed.width > 0 && photo.parsed.height > 0) {
                  <span>{{ 'photo-metadata.metadataReview.px' | transloco : { v0: (photo.parsed.width), v1: (photo.parsed.height) } }}</span>
                  <span aria-hidden="true">·</span>
                }
                <span>{{ formatBytes(photo.fileSize) }}</span>
                @if (photo.parsed.hasColorProfile) {
                  <span aria-hidden="true">·</span>
                  <span>{{ photo.parsed.colorProfileName || 'ICC color profile' }}</span>
                }
                @if (photo.parsed.hasThumbnail) {
                  <span aria-hidden="true">·</span>
                  <span>{{ 'photo-metadata.metadataReview.embeddedThumbnail' | transloco }}</span>
                }
              </div>
            </div>

            @if (showRemoveButton()) {
              <button
                type="button"
                class="pm-remove-photo-btn"
                (click)="removeRequested.emit(photo.id)"
                [attr.title]="'photo-metadata.metadataReview.removeThisPhotoTitle' | transloco"
                [attr.aria-label]="'photo-metadata.metadataReview.removeThisPhotoTitle' | transloco"
              >
                <ts-icon name="x" [size]="15" />
              </button>
            }
          </div>

          <!-- Animated Sliding Segmented Tabs inside Card Header -->
          <div
            #tabNav
            class="pm-segmented-tabs"
            role="tablist"
            [attr.aria-label]="'photo-metadata.metadataReview.metadataViewsAria' | transloco"
            (keydown)="onTabKeydown($event)"
          >
            <div
              class="pm-tab-pill-indicator"
              [class.is-ready]="indicatorReady()"
              [style.width.px]="indicatorWidth()"
              [style.transform]="'translateX(' + indicatorLeft() + 'px)'"
              aria-hidden="true"
            ></div>

            <button
              #tabButtons
              type="button"
              id="pm-tab-overview"
              role="tab"
              class="pm-seg-tab-btn"
              [class.is-active]="activeTab() === 'overview'"
              [attr.aria-selected]="activeTab() === 'overview'"
              [tabIndex]="activeTab() === 'overview' ? 0 : -1"
              (click)="selectTab('overview')"
            >
              <ts-icon name="eye" [size]="14" />
              <span>{{ 'photo-metadata.metadataReview.overview' | transloco }}</span>
            </button>

            <button
              #tabButtons
              type="button"
              id="pm-tab-raw"
              role="tab"
              class="pm-seg-tab-btn"
              [class.is-active]="activeTab() === 'raw'"
              [attr.aria-selected]="activeTab() === 'raw'"
              [tabIndex]="activeTab() === 'raw' ? 0 : -1"
              (click)="selectTab('raw')"
            >
              <ts-icon name="list" [size]="14" />
              <span>{{ 'photo-metadata.metadataReview.allTagsRaw' | transloco }}</span>
              <span class="pm-tab-count">{{ photo.parsed.tags.length }}</span>
            </button>
          </div>
        </header>

        <!-- Card Body (re-keys gently on photo switch via CSS animation) -->
        <div class="pm-card-body">
          <!-- Prominent Location Warning Banner (when GPS exists) -->
          @if (photo.parsed.gps; as gps) {
            <div class="pm-location-alert" role="alert">
              <div class="pm-location-alert-icon">
                <ts-icon name="alert-triangle" [size]="18" />
              </div>
              <div class="pm-location-alert-body">
                <div class="pm-location-alert-head">
                  <strong>{{ 'photo-metadata.metadataReview.locationDataFoundInThisPhoto' | transloco }}</strong>
                  <span class="pm-location-sub">
                    {{ 'photo-metadata.metadataReview.embeddedGpsCoordinatesRevealWhereThis' | transloco }}
                  </span>
                </div>

                <div class="pm-gps-coords-row">
                  <div class="pm-gps-coord">
                    <span class="pm-gps-label">{{ 'photo-metadata.metadataReview.latitude' | transloco }}</span>
                    <span class="pm-gps-val font-mono">{{ gps.latitude.toFixed(6) }}° ({{ gps.latitudeDms }})</span>
                  </div>
                  <div class="pm-gps-coord">
                    <span class="pm-gps-label">{{ 'photo-metadata.metadataReview.longitude' | transloco }}</span>
                    <span class="pm-gps-val font-mono">{{ gps.longitude.toFixed(6) }}° ({{ gps.longitudeDms }})</span>
                  </div>
                  @if (gps.altitude !== undefined) {
                    <div class="pm-gps-coord">
                      <span class="pm-gps-label">{{ 'photo-metadata.metadataReview.altitude' | transloco }}</span>
                      <span class="pm-gps-val font-mono">{{ gps.altitude }} m</span>
                    </div>
                  }
                </div>

                <div class="pm-location-actions">
                  <a
                    [href]="gps.openStreetMapUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="pm-osm-link"
                  >
                    <ts-icon name="map-pin" [size]="14" />
                    <span>{{ 'photo-metadata.metadataReview.openInOpenstreetmap' | transloco }}</span>
                    <ts-icon name="external-link" [size]="13" />
                  </a>
                </div>
              </div>
            </div>
          }

          <!-- TAB PANEL 1: Plain-Language Overview -->
          @if (activeTab() === 'overview') {
            <div
              role="tabpanel"
              aria-labelledby="pm-tab-overview"
              class="pm-tab-panel pm-tab-anim"
            >
              @if (!photo.parsed.hasHiddenMetadata) {
                <div class="pm-no-meta-state">
                  <div class="pm-no-meta-icon">
                    <ts-icon name="shield-check" [size]="28" />
                  </div>
                  <h4 class="pm-no-meta-title">{{ 'photo-metadata.metadataReview.noHiddenDataFound' | transloco }}</h4>
                  <p class="pm-no-meta-desc">
                    This {{ photo.parsed.formatLabel || (photo.parsed.format | uppercase) }} image doesn't carry hidden camera, date, location, XMP, IPTC, or comment metadata.
                  </p>
                  <div class="pm-clean-facts-row">
                    @if (photo.parsed.width > 0 && photo.parsed.height > 0) {
                      <span class="pm-fact-pill">{{ 'photo-metadata.metadataReview.px' | transloco : { v0: (photo.parsed.width), v1: (photo.parsed.height) } }}</span>
                    }
                    <span class="pm-fact-pill">{{ formatBytes(photo.fileSize) }}</span>
                    @if (photo.parsed.hasColorProfile) {
                      <span class="pm-fact-pill">Color profile: {{ photo.parsed.colorProfileName || 'Embedded ICC' }}</span>
                    }
                  </div>
                </div>
              } @else {
                <div class="pm-groups-grid">
                  @for (section of groupedSections(); track section.group) {
                    <article class="pm-group-box" [class.is-full-span]="section.group === 'Other' || section.group === 'Location'">
                      <header class="pm-group-header">
                        <div class="pm-group-title-wrap">
                          <ts-icon [name]="section.icon" [size]="14" class="pm-group-icon" />
                          <h4 class="pm-group-title">{{ section.group }}</h4>
                        </div>
                        <span class="pm-group-count">{{ section.tags.length }}</span>
                      </header>

                      @if (section.group === 'Other' && section.tags.length > 5) {
                        <div class="pm-other-toolbar">
                          <div class="pm-search-inline">
                            <ts-icon name="search" [size]="13" class="pm-search-ico" />
                            <input
                              type="search"
                              class="pm-other-filter-input"
                              [placeholder]="'photo-metadata.metadataReview.filterOtherFieldsPlaceholder' | transloco"
                              [ngModel]="otherFilter()"
                              (ngModelChange)="otherFilter.set($event)"
                              [attr.aria-label]="'photo-metadata.metadataReview.filterOtherMetadataFieldsAria' | transloco"
                            />
                          </div>
                          <button
                            type="button"
                            class="pm-link-btn"
                            (click)="selectTab('raw')"
                          >
                            {{ 'photo-metadata.metadataReview.searchFullTable' | transloco }}
                          </button>
                        </div>
                      }

                      <dl class="pm-kv-list">
                        @for (tag of baseTagsForSection(section); track tag.id) {
                          <div class="pm-kv-row">
                            <dt class="pm-kv-label">{{ tag.label }}</dt>
                            <dd class="pm-kv-value" [title]="tag.value">{{ tag.value }}</dd>
                          </div>
                        }
                      </dl>

                      @if (extraTagsForSection(section).length > 0) {
                        <div
                          class="pm-group-accordion"
                          [class.is-open]="isGroupExpanded(section.group)"
                          [attr.aria-hidden]="!isGroupExpanded(section.group)"
                        >
                          <div class="pm-group-accordion-inner">
                            <dl class="pm-kv-list pm-kv-extra">
                              @for (tag of extraTagsForSection(section); track tag.id) {
                                <div class="pm-kv-row">
                                  <dt class="pm-kv-label">{{ tag.label }}</dt>
                                  <dd class="pm-kv-value" [title]="tag.value">{{ tag.value }}</dd>
                                </div>
                              }
                            </dl>
                          </div>
                        </div>

                        <button
                          type="button"
                          class="pm-group-toggle-btn"
                          [attr.aria-expanded]="isGroupExpanded(section.group)"
                          (click)="toggleGroupExpand(section.group)"
                        >
                          <span>
                            {{ isGroupExpanded(section.group) ? 'Show less' : 'Show ' + extraTagsForSection(section).length + ' more' }}
                          </span>
                          <ts-icon
                            name="chevron-down"
                            [size]="13"
                            class="pm-group-chevron"
                            [class.is-rotated]="isGroupExpanded(section.group)"
                          />
                        </button>
                      }
                    </article>
                  }
                </div>
              }
            </div>
          }

          <!-- TAB PANEL 2: Searchable Full Raw Technical Table -->
          @if (activeTab() === 'raw') {
            <div
              role="tabpanel"
              aria-labelledby="pm-tab-raw"
              class="pm-tab-panel pm-tab-anim"
            >
              <div class="pm-raw-toolbar">
                <div class="pm-raw-search-wrap">
                  <ts-icon name="search" [size]="14" class="pm-raw-search-icon" />
                  <input
                    hlmInput
                    type="search"
                    class="pm-raw-search-input"
                    [placeholder]="'photo-metadata.metadataReview.searchTagNameHexIdSource' | transloco"
                    [ngModel]="rawQuery()"
                    (ngModelChange)="rawQuery.set($event)"
                    [attr.aria-label]="'photo-metadata.metadataReview.searchAllMetadataTagsAria' | transloco"
                  />
                  @if (rawQuery()) {
                    <button
                      type="button"
                      class="pm-raw-clear-btn"
                      (click)="rawQuery.set('')"
                      [attr.aria-label]="'photo-metadata.metadataReview.clearSearchAria' | transloco"
                    >
                      <ts-icon name="x" [size]="14" />
                    </button>
                  }
                </div>

                <div class="pm-segments-strip" [attr.aria-label]="'photo-metadata.metadataReview.fileSegmentsAndChunksAria' | transloco">
                  @for (seg of photo.parsed.segments; track $index) {
                    <span
                      class="pm-seg-pill"
                      [class.is-meta]="seg.category === 'metadata'"
                      [class.is-color]="seg.category === 'color-profile'"
                    >
                      {{ seg.name }} · {{ formatBytes(seg.sizeBytes) }}
                    </span>
                  }
                </div>
              </div>

              @if (filteredRawTags().length === 0) {
                <div class="pm-raw-empty">
                  <ts-icon name="shield-check" [size]="22" class="pm-raw-empty-icon" />
                  @if (photo.parsed.tags.length === 0) {
                    <strong>{{ 'photo-metadata.metadataReview.noHiddenMetadataTagsFound' | transloco }}</strong>
                    <span>{{ 'photo-metadata.metadataReview.onlyStandardImageFrameSegmentsAre' | transloco : { v0: (photo.parsed.segments.length) } }}</span>
                  } @else {
                    <strong>{{ 'photo-metadata.metadataReview.noTagsMatch' | transloco : { v0: (rawQuery()) } }}</strong>
                    <span>{{ 'photo-metadata.metadataReview.tryClearingTheSearchQueryTo' | transloco : { v0: (photo.parsed.tags.length) } }}</span>
                  }
                </div>
              } @else {
                <div class="pm-table-wrapper" tabindex="0" role="region" [attr.aria-label]="'photo-metadata.metadataReview.allMetadataTagsAria' | transloco">
                  <table class="pm-tags-table">
                    <thead>
                      <tr>
                        <th scope="col">{{ 'photo-metadata.metadataReview.field' | transloco }}</th>
                        <th scope="col">{{ 'photo-metadata.metadataReview.technicalTag' | transloco }}</th>
                        <th scope="col">{{ 'photo-metadata.metadataReview.group' | transloco }}</th>
                        <th scope="col">{{ 'photo-metadata.metadataReview.source' | transloco }}</th>
                        <th scope="col">{{ 'photo-metadata.metadataReview.value' | transloco }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (tag of filteredRawTags(); track tag.id) {
                        <tr>
                          <th scope="row">{{ tag.label }}</th>
                          <td class="font-mono pm-mono-cell">{{ tag.tagId }}</td>
                          <td>{{ tag.group }}</td>
                          <td>{{ tag.source }}</td>
                          <td class="pm-val-cell">{{ tag.value }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .pm-inspector-card {
      border-radius: 18px;
      background: var(--ts-surface-card);
      border: 1px solid var(--border-subtle);
      box-shadow: var(--shadow-sm);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      transition: border-color 200ms ease, box-shadow 200ms ease;
    }

    /* Card Header */
    .pm-card-header {
      padding: 16px 20px;
      border-bottom: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 14px;
      background: var(--ts-surface-card);
    }

    .pm-photo-identity {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1;
    }

    .pm-photo-thumb-wrap {
      width: 48px;
      height: 48px;
      border-radius: 10px;
      overflow: hidden;
      background: var(--ts-surface-subtle);
      border: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: var(--text-muted);
    }

    .pm-photo-thumb {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .pm-photo-meta-col {
      min-width: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .pm-photo-title-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 7px;
    }

    .pm-photo-name {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 340px;
    }

    .pm-fmt-badge {
      font-family: var(--ts-font-mono);
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--chip-bg);
      border: 1px solid var(--chip-border);
      color: var(--chip-text);
    }

    .pm-status-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      font-weight: 600;
      padding: 2px 9px;
      border-radius: 999px;
    }

    .pm-status-pill.is-warn {
      background: var(--warn-bg);
      border: 1px solid var(--warn-border);
      color: var(--warn-text);
    }

    .pm-status-pill.is-clean {
      background: var(--chip-bg);
      border: 1px solid var(--border-subtle);
      color: var(--text-secondary);
    }

    .pm-status-pill.is-info {
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.22));
      color: var(--pm-accent-text, #1D4ED8);
    }

    .pm-photo-specs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      color: var(--text-secondary);
    }

    .pm-remove-photo-btn {
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: 1px solid var(--border-subtle);
      background: transparent;
      color: var(--text-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 150ms ease, color 150ms ease, border-color 150ms ease;
    }

    .pm-remove-photo-btn:hover {
      background: rgba(239, 68, 68, 0.09);
      border-color: rgba(239, 68, 68, 0.35);
      color: #DC2626;
    }

    /* Animated Segmented Tabs with Sliding Pill Indicator */
    .pm-segmented-tabs {
      position: relative;
      display: inline-flex;
      align-items: center;
      padding: 3px;
      border-radius: 11px;
      background: var(--ts-surface-base);
      border: 1px solid var(--border-subtle);
      gap: 3px;
      flex-shrink: 0;
      isolation: isolate;
    }

    .pm-tab-pill-indicator {
      position: absolute;
      top: 3px;
      left: 0;
      height: calc(100% - 6px);
      border-radius: 8px;
      background: var(--ts-surface-card);
      box-shadow: var(--shadow-sm);
      z-index: 1;
      pointer-events: none;
      opacity: 0;
      transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  width 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  opacity 150ms ease;
    }

    .pm-tab-pill-indicator.is-ready {
      opacity: 1;
    }

    .pm-seg-tab-btn {
      position: relative;
      z-index: 2;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 32px;
      padding: 0 12px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      font-family: var(--ts-font-sans);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: color 160ms ease;
    }

    .pm-seg-tab-btn:hover:not(.is-active) {
      color: var(--text-primary) !important;
    }

    .pm-seg-tab-btn.is-active {
      color: var(--text-primary) !important;
    }

    .pm-seg-tab-btn:focus-visible {
      outline: 2px solid var(--accent, #2563EB);
      outline-offset: -2px;
    }

    .pm-tab-count {
      font-size: 11px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--chip-bg);
      color: var(--text-secondary);
      transition: background-color 200ms ease, color 200ms ease;
    }

    .pm-seg-tab-btn.is-active .pm-tab-count {
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
      color: var(--pm-accent-text, #1D4ED8);
    }

    /* Card Body & Tab Switch Transition */
    .pm-card-body {
      padding: 18px 20px 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .pm-tab-anim {
      animation: pmTabSlideIn 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    @keyframes pmTabSlideIn {
      from {
        opacity: 0;
        transform: translateY(6px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    /* Location Alert */
    .pm-location-alert {
      display: flex;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 14px;
      background: var(--warn-bg);
      border: 1px solid var(--warn-border);
      color: var(--warn-text);
    }

    .pm-location-alert-icon {
      flex-shrink: 0;
      padding-top: 2px;
    }

    .pm-location-alert-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .pm-location-alert-head {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pm-location-alert-head strong {
      font-size: 14px;
      font-weight: 700;
    }

    .pm-location-sub {
      font-size: 13px;
      opacity: 0.92;
    }

    .pm-gps-coords-row {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 24px;
    }

    .pm-gps-coord {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pm-gps-label {
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .pm-gps-val {
      font-size: 13px;
      font-weight: 600;
    }

    .pm-location-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .pm-osm-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 9px;
      background: var(--ts-surface-card);
      border: 1px solid var(--warn-border);
      color: var(--text-primary);
      font-size: 12.5px;
      font-weight: 600;
      text-decoration: none;
      transition: background-color 150ms ease, transform 150ms ease;
    }

    .pm-osm-link:hover {
      background: var(--bg-hover);
      transform: translateY(-1px);
    }

    /* No hidden metadata state inside card */
    .pm-no-meta-state {
      padding: 40px 20px;
      border-radius: 14px;
      background: var(--ts-surface-subtle);
      border: 1px dashed var(--border-subtle);
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    .pm-no-meta-icon {
      width: 52px;
      height: 52px;
      border-radius: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.22));
      color: var(--pm-accent-text, #1D4ED8);
    }

    .pm-no-meta-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .pm-no-meta-desc {
      margin: 0;
      max-width: 440px;
      font-size: 13.5px;
      line-height: 1.5;
      color: var(--text-secondary);
    }

    .pm-clean-facts-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
      margin-top: 6px;
    }

    .pm-fact-pill {
      font-size: 12px;
      font-weight: 500;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--ts-surface-card);
      border: 1px solid var(--border-subtle);
      color: var(--text-secondary);
    }

    /* 7 Groups Grid */
    .pm-groups-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(270px, 1fr));
      gap: 12px;
      align-items: start;
    }

    .pm-group-box {
      border-radius: 14px;
      background: var(--ts-surface-subtle);
      border: 1px solid var(--border-subtle);
      padding: 14px 15px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: border-color 180ms ease;
    }

    .pm-group-box:hover {
      border-color: var(--border-default);
    }

    .pm-group-box.is-full-span {
      grid-column: 1 / -1;
    }

    .pm-group-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--border-subtle);
    }

    .pm-group-title-wrap {
      display: flex;
      align-items: center;
      gap: 7px;
    }

    .pm-group-icon {
      color: var(--pm-accent-text, #1D4ED8);
    }

    .pm-group-title {
      margin: 0;
      font-size: 13px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .pm-group-count {
      font-size: 11px;
      font-weight: 600;
      padding: 1px 7px;
      border-radius: 999px;
      background: var(--ts-surface-card);
      border: 1px solid var(--border-subtle);
      color: var(--text-secondary);
    }

    .pm-other-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .pm-search-inline {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 10px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid var(--input-border);
      background: var(--input-bg);
      flex: 1;
      min-width: 180px;
    }

    .pm-search-ico {
      color: var(--text-muted);
    }

    .pm-other-filter-input {
      border: none;
      background: transparent;
      color: var(--input-text);
      font-size: 13px;
      width: 100%;
      outline: none;
    }

    .pm-link-btn {
      background: transparent;
      border: none;
      color: var(--pm-accent-text, #1D4ED8);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 6px;
      border-radius: 6px;
    }

    .pm-link-btn:hover {
      background: var(--bg-hover);
    }

    .pm-kv-list {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .pm-kv-extra {
      padding-top: 8px;
    }

    .pm-kv-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      font-size: 13px;
      line-height: 1.4;
    }

    .pm-kv-label {
      color: var(--text-secondary);
      flex-shrink: 0;
    }

    .pm-kv-value {
      margin: 0;
      color: var(--text-primary);
      font-weight: 600;
      text-align: right;
      word-break: break-word;
    }

    /* Smooth Accordion for Extra Fields in Group Tile */
    .pm-group-accordion {
      display: grid;
      grid-template-rows: 0fr;
      opacity: 0;
      transition: grid-template-rows 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  opacity 200ms ease;
    }

    .pm-group-accordion.is-open {
      grid-template-rows: 1fr;
      opacity: 1;
    }

    .pm-group-accordion-inner {
      overflow: hidden;
    }

    .pm-group-toggle-btn {
      margin-top: 2px;
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--ts-surface-card);
      color: var(--pm-accent-text, #1D4ED8);
      font-family: var(--ts-font-sans);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 150ms ease, border-color 150ms ease;
    }

    .pm-group-toggle-btn:hover {
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.25));
    }

    .pm-group-chevron {
      transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pm-group-chevron.is-rotated {
      transform: rotate(180deg);
    }

    /* Raw Searchable Table */
    .pm-raw-toolbar {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 12px;
    }

    .pm-raw-search-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }

    .pm-raw-search-icon {
      position: absolute;
      left: 12px;
      color: var(--text-muted);
      pointer-events: none;
    }

    .pm-raw-search-input {
      width: 100%;
      height: 38px;
      padding: 0 36px;
      border-radius: 10px;
      border: 1px solid var(--input-border);
      background: var(--ts-surface-subtle);
      color: var(--input-text);
      font-size: 13px;
      transition: border-color 150ms ease, background-color 150ms ease;
    }

    .pm-raw-search-input:focus {
      border-color: var(--accent, #2563EB);
      background: var(--input-bg);
    }

    .pm-raw-clear-btn {
      position: absolute;
      right: 8px;
      width: 26px;
      height: 26px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: none;
      background: transparent;
      color: var(--text-muted);
      border-radius: 6px;
      cursor: pointer;
    }

    .pm-raw-clear-btn:hover {
      background: var(--bg-hover);
      color: var(--text-primary);
    }

    .pm-segments-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .pm-seg-pill {
      font-family: var(--ts-font-mono);
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 999px;
      background: var(--ts-surface-subtle);
      border: 1px solid var(--border-subtle);
      color: var(--text-secondary);
    }

    .pm-seg-pill.is-meta {
      background: var(--warn-bg);
      border-color: var(--warn-border);
      color: var(--warn-text);
    }

    .pm-seg-pill.is-color {
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.25));
      color: var(--pm-accent-text, #1D4ED8);
    }

    .pm-raw-empty {
      padding: 36px 20px;
      text-align: center;
      border-radius: 14px;
      border: 1px dashed var(--border-subtle);
      background: var(--ts-surface-subtle);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }

    .pm-raw-empty-icon {
      color: var(--pm-accent-text, #1D4ED8);
      margin-bottom: 4px;
    }

    .pm-raw-empty strong {
      font-size: 14px;
      font-weight: 700;
      color: var(--text-primary);
    }

    .pm-raw-empty span {
      font-size: 13px;
      color: var(--text-secondary);
    }

    /* Responsive Table */
    .pm-table-wrapper {
      overflow: auto;
      max-inline-size: 100%;
      max-block-size: min(460px, 60vh);
      border-radius: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--ts-surface-card);
      container-type: inline-size;
    }

    .pm-tags-table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      font-size: 13px;
      text-align: left;
    }

    .pm-tags-table thead {
      position: sticky;
      inset-block-start: 0;
      z-index: 2;
      background: var(--ts-surface-subtle);
    }

    .pm-tags-table th,
    .pm-tags-table td {
      padding: 10px 12px;
      border-bottom: 1px solid var(--border-subtle);
      vertical-align: top;
    }

    .pm-tags-table thead th {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-secondary);
      white-space: nowrap;
    }

    .pm-tags-table tbody tr {
      transition: background-color 140ms ease;
    }

    .pm-tags-table tbody tr:hover {
      background: var(--ts-surface-subtle);
    }

    .pm-tags-table tbody th {
      font-weight: 600;
      color: var(--text-primary);
    }

    .pm-tags-table tbody td {
      color: var(--text-secondary);
    }

    .pm-mono-cell {
      font-size: 12px;
      white-space: nowrap;
    }

    .pm-val-cell {
      color: var(--text-primary) !important;
      word-break: break-word;
      max-width: 280px;
    }

    @container (width < 580px) {
      .pm-tags-table,
      .pm-tags-table thead,
      .pm-tags-table tbody,
      .pm-tags-table tr,
      .pm-tags-table th,
      .pm-tags-table td {
        display: block;
      }

      .pm-tags-table thead {
        display: none;
      }

      .pm-tags-table tr {
        padding: 10px 12px;
        border-bottom: 1px solid var(--border-subtle);
      }

      .pm-tags-table th,
      .pm-tags-table td {
        border-bottom: none;
        padding: 3px 0;
        max-width: 100%;
      }

      .pm-tags-table td:nth-child(2)::before {
        content: "Tag: ";
        font-weight: 600;
        color: var(--text-muted);
      }
      .pm-tags-table td:nth-child(3)::before {
        content: "Group: ";
        font-weight: 600;
        color: var(--text-muted);
      }
      .pm-tags-table td:nth-child(4)::before {
        content: "Source: ";
        font-weight: 600;
        color: var(--text-muted);
      }
      .pm-tags-table td:nth-child(5)::before {
        content: "Value: ";
        font-weight: 600;
        color: var(--text-muted);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .pm-tab-pill-indicator,
      .pm-tab-anim,
      .pm-group-accordion,
      .pm-group-chevron,
      .pm-seg-tab-btn,
      .pm-osm-link {
        animation: none !important;
        transition: none !important;
      }
    }
  `],
})
export class MetadataReviewComponent implements AfterViewInit, OnDestroy {
  private readonly zone = inject(NgZone);

  readonly item = input<PhotoMetadataItem | null>(null);
  readonly initialTab = input<ReviewTab>('overview');
  readonly showRemoveButton = input<boolean>(false);
  readonly removeRequested = output<string>();

  readonly tabNav = viewChild<ElementRef<HTMLElement>>('tabNav');
  readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButtons');

  readonly activeTab = signal<ReviewTab>('overview');
  readonly rawQuery = signal<string>('');
  readonly otherFilter = signal<string>('');
  readonly expandedGroups = signal<Set<MetadataGroup>>(new Set());
  readonly COLLAPSED_GROUP_LIMIT = 4;

  readonly indicatorLeft = signal<number>(3);
  readonly indicatorWidth = signal<number>(0);
  readonly indicatorReady = signal<boolean>(false);
  readonly failedPreviewIds = signal<Set<string>>(new Set());

  markPreviewFailed(id: string): void {
    this.failedPreviewIds.update((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }

  private resizeObserver?: ResizeObserver;

  constructor() {
    effect(() => {
      this.activeTab.set(this.initialTab());
      setTimeout(() => this.updateTabIndicator(), 0);
    });
    effect(() => {
      this.item()?.id;
      this.otherFilter.set('');
      this.expandedGroups.set(new Set());
      setTimeout(() => this.updateTabIndicator(), 10);
    });
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.updateTabIndicator(), 20);
    const nav = this.tabNav()?.nativeElement;
    if (typeof window !== 'undefined' && 'ResizeObserver' in window && nav) {
      this.resizeObserver = new ResizeObserver(() => {
        this.zone.run(() => this.updateTabIndicator());
      });
      this.resizeObserver.observe(nav);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  selectTab(tab: ReviewTab): void {
    if (this.activeTab() === tab) return;
    this.activeTab.set(tab);
    setTimeout(() => this.updateTabIndicator(), 0);
  }

  private updateTabIndicator(): void {
    const nav = this.tabNav()?.nativeElement;
    const buttons = this.tabButtons();
    if (!nav || !buttons || buttons.length === 0) return;

    const idx = this.activeTab() === 'overview' ? 0 : 1;
    const btn = buttons[idx]?.nativeElement;
    if (!btn) return;

    const navRect = nav.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (btnRect.width === 0) return;

    this.indicatorLeft.set(btnRect.left - navRect.left);
    this.indicatorWidth.set(btnRect.width);
    this.indicatorReady.set(true);
  }

  readonly hiddenTagCount = computed(() => {
    const photo = this.item();
    if (!photo) return 0;
    return photo.parsed.tags.filter((t) => t.isHiddenMetadata).length;
  });

  readonly groupedSections = computed<GroupSection[]>(() => {
    const photo = this.item();
    if (!photo) return [];

    const byGroup = new Map<MetadataGroup, MetadataTag[]>();
    for (const g of METADATA_GROUPS_ORDER) {
      byGroup.set(g, []);
    }

    for (const tag of photo.parsed.tags) {
      const list = byGroup.get(tag.group) ?? [];
      list.push(tag);
      byGroup.set(tag.group, list);
    }

    if (photo.parsed.hasHiddenMetadata && photo.parsed.width > 0 && photo.parsed.height > 0) {
      const imgList = byGroup.get('Image Info')!;
      imgList.unshift({
        id: 'FRAME:Dimensions',
        tagId: 'Frame',
        label: 'Dimensions',
        value: `${photo.parsed.width} × ${photo.parsed.height} px`,
        group: 'Image Info',
        source: 'JPEG Segment',
        isHiddenMetadata: false,
      });
    }

    return METADATA_GROUPS_ORDER.filter((g) => (byGroup.get(g)?.length ?? 0) > 0).map(
      (group) => ({
        group,
        icon: GROUP_ICONS[group],
        tags: byGroup.get(group)!,
      })
    );
  });

  readonly filteredRawTags = computed<MetadataTag[]>(() => {
    const photo = this.item();
    if (!photo) return [];
    const q = this.rawQuery().trim().toLowerCase();
    if (!q) return photo.parsed.tags;
    return photo.parsed.tags.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.tagId.toLowerCase().includes(q) ||
        t.value.toLowerCase().includes(q) ||
        t.group.toLowerCase().includes(q) ||
        t.source.toLowerCase().includes(q)
    );
  });

  allFilteredTagsForSection(section: GroupSection): MetadataTag[] {
    if (section.group !== 'Other') return section.tags;
    const q = this.otherFilter().trim().toLowerCase();
    if (!q) return section.tags;
    return section.tags.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.value.toLowerCase().includes(q) ||
        t.tagId.toLowerCase().includes(q)
    );
  }

  baseTagsForSection(section: GroupSection): MetadataTag[] {
    const all = this.allFilteredTagsForSection(section);
    if (section.group === 'Other' && this.otherFilter().trim().length > 0) {
      return all;
    }
    return all.slice(0, this.COLLAPSED_GROUP_LIMIT);
  }

  extraTagsForSection(section: GroupSection): MetadataTag[] {
    const all = this.allFilteredTagsForSection(section);
    if (section.group === 'Other' && this.otherFilter().trim().length > 0) {
      return [];
    }
    if (all.length <= this.COLLAPSED_GROUP_LIMIT) return [];
    return all.slice(this.COLLAPSED_GROUP_LIMIT);
  }

  isGroupExpanded(group: MetadataGroup): boolean {
    return this.expandedGroups().has(group);
  }

  toggleGroupExpand(group: MetadataGroup): void {
    this.expandedGroups.update((prev) => {
      const next = new Set(prev);
      if (next.has(group)) {
        next.delete(group);
      } else {
        next.add(group);
      }
      return next;
    });
  }

  onTabKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      this.selectTab(this.activeTab() === 'overview' ? 'raw' : 'overview');
    }
  }

  formatBytes(bytes: number): string {
    return formatByteSize(bytes);
  }
}
