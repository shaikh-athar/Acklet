// client/apps/tool-docs/src/app/pages/tools-management/tool-section-editor.component.ts

import { Component, Input, Output, EventEmitter, HostListener, OnDestroy, ChangeDetectorRef, ElementRef, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { ToolAlternativeItem, ToolDocSection, ToolDocSectionType, ToolScreenshotItem } from '../../models/tool-doc.model';
import { ToolItem } from '../../models/content-management.model';
import { DocBlock, DocBlockType } from '../../models/doc.model';
import {
  formatToolPricingLabel,
  getSectionTemplateMeta,
  getSectionTypeLabel,
  LIMITATION_CATEGORY_EXAMPLES,
  parseLimitationCategories,
  PRICING_TAG_OPTIONS
} from '../../utils/tool-doc-templates.util';
import { SNIPPET_LANGUAGE_OPTIONS } from '../../utils/syntax-highlight.util';
import {
  extractHostLabel,
  isLikelyDirectImageUrl,
  isLocalhostWebUrl,
  isSupportedVideoUrl,
  isValidHttpOrMediaUrl
} from '../../utils/tool-doc-quality.util';
import { runAccordionToggle, runAnimatedDelete, runFlipReorder } from '../../utils/docs-reorder-animation.util';
import { ToolManagementService } from '../../services/tool-management.service';
import { DocService } from '../../services/doc.service';
import { DocsToastService, formatDocsErrorMessage } from '../../services/docs-toast.service';
import { DocsTooltipComponent } from '../../components/docs-tooltip/docs-tooltip.component';
import { TdbSelectComponent, TdbSelectOption } from '../../components/tdb-select/tdb-select.component';
import { TdbComboboxComponent } from '../../components/tdb-combobox/tdb-combobox.component';
import {
  TdbLucideIconComponent,
  TdbLucideIconName,
  TOOL_FEATURE_ICON_OPTIONS,
  resolveToolFeatureIcon
} from '../../components/tdb-lucide-icon/tdb-lucide-icon.component';

@Component({
  selector: 'app-tool-section-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, DocsTooltipComponent, TdbLucideIconComponent, TdbSelectComponent, TdbComboboxComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="tdb-section-card"
      [class.tdb-section-card--collapsed]="!!section.collapsed"
      [attr.data-section-id]="section.id"
      (beforeinput)="onCardBeforeInput($event)"
    >
      <!-- Section Header Bar -->
      <header class="tdb-section-card__header">
        <div class="tdb-section-card__left">
          <span
            class="tdb-drag-handle"
            tabindex="0"
            role="button"
            aria-label="Drag to reorder section"
            (pointerdown)="onDragHandlePointerDown($event)"
            (keydown)="onDragHandleKeyDown($event)"
          >
            <tdb-icon name="grip" [size]="15" />
            <docs-tooltip text="Drag to reorder section" />
          </span>
          <button
            type="button"
            class="docs-icon-button tdb-collapse-btn"
            (click)="toggleCollapse()"
            [attr.aria-expanded]="!section.collapsed"
            [attr.aria-label]="section.collapsed ? 'Expand section' : 'Collapse section'"
          >
            <tdb-icon
              name="chevron-down"
              [size]="15"
              [class.tdb-chevron--rotated]="section.collapsed"
            />
            <docs-tooltip [text]="section.collapsed ? 'Expand section' : 'Collapse section'" />
          </button>
          <span class="tdb-section-type-icon" aria-hidden="true">
            <tdb-icon [name]="sectionIcon()" [size]="14" />
          </span>
          <input
            type="text"
            class="tdb-section-title-input"
            [(ngModel)]="section.title"
            (ngModelChange)="emitChange()"
            placeholder="Section heading"
            aria-label="Section heading"
          />
        </div>

        <div class="tdb-section-card__controls">
          @if (showTypeTag()) {
            <span class="docs-badge docs-badge--topic tdb-section-badge">{{ typeLabel() }}</span>
          }
          <button
            type="button"
            class="docs-icon-button"
            (click)="moveUp.emit()"
            [disabled]="index === 0"
            aria-label="Move section up"
          >
            <tdb-icon name="chevron-up" [size]="15" />
            <docs-tooltip text="Move up" />
          </button>
          <button
            type="button"
            class="docs-icon-button"
            (click)="moveDown.emit()"
            [disabled]="index === total - 1"
            aria-label="Move section down"
          >
            <tdb-icon name="chevron-down" [size]="15" />
            <docs-tooltip text="Move down" />
          </button>
          <button
            type="button"
            class="docs-icon-button"
            (click)="duplicate.emit()"
            aria-label="Duplicate section"
          >
            <tdb-icon name="copy" [size]="14" />
            <docs-tooltip text="Duplicate section" />
          </button>
          <button
            type="button"
            class="docs-icon-button docs-action-btn--danger"
            (click)="remove.emit()"
            aria-label="Remove section"
          >
            <tdb-icon name="trash" [size]="14" />
            <docs-tooltip text="Delete section" />
          </button>
        </div>
      </header>

      <!-- Collapsible Section Body -->
      @if (!section.collapsed) {
        <div class="tdb-section-card__body">
          @if (guidance()) {
            <div class="tdb-section-intro-divider">
              <p class="tdb-guidance">
                <tdb-icon name="info" [size]="13" />
                <span>{{ guidance() }}</span>
              </p>
            </div>
          } @else {
            <div class="tdb-section-intro-rule" aria-hidden="true"></div>
          }

          <div class="tdb-field-group">
            <label class="tdb-field-label">Section intro</label>
            <input
              type="text"
              class="tdb-ghost-input"
              [(ngModel)]="section.subtitle"
              (ngModelChange)="emitChange()"
              placeholder="Optional lead line beneath the heading"
              aria-label="Optional section subtitle"
            />
          </div>

          <!-- 1. OVERVIEW -->
          @if (section.type === 'overview') {
            <div class="tdb-field-group">
              <label class="tdb-field-label">What does this tool do?</label>
              <textarea
                class="tdb-field-textarea"
                rows="4"
                [(ngModel)]="section.body"
                (ngModelChange)="emitChange()"
                placeholder="Explain what the product does, the workflow it simplifies, and its primary output..."
              ></textarea>
            </div>

            <div class="tdb-field-group">
              <label class="tdb-field-label">Target audience (optional)</label>
              <input
                type="text"
                class="tdb-field-input"
                [(ngModel)]="section.audience"
                (ngModelChange)="emitChange()"
                placeholder="e.g. Frontend engineers, QA analysts, and makers"
              />
            </div>

            <div class="tdb-subcard tdb-media-panel">
              <div class="tdb-subcard__head">
                <label class="tdb-field-label">Overview visual or clip (optional)</label>
                <div class="tdb-subcard__actions">
                  @if (canUploadMedia()) {
                    <label class="tdb-upload-chip">
                      <input type="file" accept="image/*,video/mp4,video/webm" class="tdb-visually-hidden" (change)="onUploadOverviewMedia($event)" />
                      <tdb-icon [name]="section.overviewMediaUrl ? (section.overviewMediaType === 'video' ? 'video' : 'image-sparkles') : 'upload'" [size]="13" />
                      <span>{{ uploadingMedia() ? 'Uploading…' : (section.overviewMediaUrl ? 'Replace Media' : 'Upload Media') }}</span>
                      <docs-tooltip text="Upload showcase image or demo clip" />
                    </label>
                  }
                  @if (section.overviewMediaUrl?.trim()) {
                    <button
                      type="button"
                      class="tdb-action-icon-btn tdb-action-icon-btn--danger"
                      (click)="clearOverviewMedia()"
                      aria-label="Remove overview visual"
                    >
                      <tdb-icon name="trash" [size]="13" />
                      <docs-tooltip text="Remove visual" />
                    </button>
                  }
                </div>
              </div>

              @if (section.overviewMediaUrl?.trim() && isSafeUrl(section.overviewMediaUrl)) {
                <div
                  class="tdb-media-attach"
                  [class.tdb-media-attach--video]="section.overviewMediaType === 'video' || (section.overviewMediaType !== 'image' && (isDirectVideoPreviewable(section.overviewMediaUrl) || !!youtubeThumbUrl(section.overviewMediaUrl)))"
                >
                  @if (section.overviewMediaType === 'video' || (section.overviewMediaType !== 'image' && isDirectVideoPreviewable(section.overviewMediaUrl))) {
                    <div class="tdb-video-stage">
                      <video
                        controls
                        preload="metadata"
                        class="tdb-video-stage__player"
                        [src]="section.overviewMediaUrl"
                      ></video>
                    </div>
                  } @else if (section.overviewMediaType !== 'image' && youtubeThumbUrl(section.overviewMediaUrl); as ytThumb) {
                    @if (inlineVideoPlaying()[section.id + '-overview'] && getVideoEmbed(section.overviewMediaUrl); as ovEmbed) {
                      <div class="tdb-video-stage">
                        <iframe
                          [src]="ovEmbed.safeUrl"
                          class="tdb-video-stage__iframe"
                          [title]="section.title || 'Overview video preview'"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowfullscreen
                        ></iframe>
                      </div>
                    } @else {
                      <button
                        type="button"
                        class="tdb-video-stage tdb-video-stage--playable"
                        (click)="playInlineVideo(section.id + '-overview')"
                        aria-label="Play overview video preview"
                      >
                        <img [src]="ytThumb" alt="Video preview thumbnail" class="tdb-video-yt-img" />
                        <span class="tdb-video-play-chip" aria-hidden="true"><tdb-icon name="play" [size]="14" /></span>
                      </button>
                    }
                  } @else {
                    <div class="tdb-shot-preview-box">
                      @if (!isBrokenImage(section.id + '-overview')) {
                        <button
                          type="button"
                          class="tdb-thumb-preview-btn"
                          (click)="openImagePreview(section.overviewMediaUrl, section.overviewMediaAlt || 'Overview visual', section.overviewMediaCaption)"
                          aria-label="Preview overview visual"
                        >
                          <img
                            [src]="section.overviewMediaUrl"
                            [alt]="section.overviewMediaAlt || 'Overview visual'"
                            class="tdb-shot-thumb"
                            (error)="markBrokenImage(section.id + '-overview')"
                          />
                          <span class="tdb-thumb-preview-btn__overlay" aria-hidden="true">
                            <tdb-icon name="maximize-2" [size]="14" />
                          </span>
                        </button>
                      } @else if (canUploadMedia()) {
                        <label class="tdb-shot-placeholder tdb-shot-placeholder--error tdb-shot-placeholder--clickable" title="Click to upload replacement visual">
                          <input type="file" accept="image/*,video/mp4,video/webm" class="tdb-visually-hidden" (change)="onUploadOverviewMedia($event)" />
                          <tdb-icon name="upload" [size]="15" />
                          <span>Upload</span>
                        </label>
                      } @else {
                        <div class="tdb-shot-placeholder">
                          <tdb-icon name="image" [size]="16" />
                          <span>Unavailable</span>
                        </div>
                      }
                    </div>
                  }
                  <div class="tdb-media-attach__meta">
                    <div class="tdb-media-badge-row">
                      <span class="tdb-media-badge">
                        <tdb-icon [name]="section.overviewMediaType === 'video' ? 'video' : 'image'" [size]="13" />
                        <span>{{ section.overviewMediaType === 'video' ? 'Uploaded video' : 'Uploaded image' }}</span>
                      </span>
                      <div class="tdb-pill-group">
                        @if (section.overviewMediaType === 'video' || (section.overviewMediaType !== 'image' && (isDirectVideoPreviewable(section.overviewMediaUrl) || !!youtubeThumbUrl(section.overviewMediaUrl)))) {
                          <button type="button" class="tdb-subtle-btn" (click)="openVideoPreview(section.overviewMediaUrl, section.title || 'Overview clip', section.overviewMediaCaption)">
                            <tdb-icon name="eye" [size]="12" />
                            <span>Preview</span>
                          </button>
                        } @else if (!isBrokenImage(section.id + '-overview')) {
                          <button type="button" class="tdb-subtle-btn" (click)="openImagePreview(section.overviewMediaUrl, section.overviewMediaAlt || 'Overview visual', section.overviewMediaCaption)">
                            <tdb-icon name="eye" [size]="12" />
                            <span>Preview</span>
                          </button>
                        }
                        @if (isInternalMediaPath(section.overviewMediaUrl)) {
                          <button type="button" class="tdb-subtle-btn" (click)="emitWillMutate(); section.overviewMediaUrl = ''; section.overviewMediaType = undefined; resetBrokenImage(section.id + '-overview'); emitChange()">
                            Use external URL
                          </button>
                        }
                      </div>
                    </div>
                    @if (!isInternalMediaPath(section.overviewMediaUrl)) {
                      <input
                        type="text"
                        inputmode="url"
                        class="tdb-field-input tdb-input--sm"
                        [(ngModel)]="section.overviewMediaUrl"
                        (ngModelChange)="resetBrokenImage(section.id + '-overview'); emitChange()"
                        placeholder="https://..."
                      />
                    }
                  </div>
                </div>

                <div class="tdb-two-col">
                  <div class="tdb-field-group">
                    <label class="tdb-field-label">Visual description (alt text)</label>
                    <input
                      type="text"
                      class="tdb-field-input tdb-input--sm"
                      [(ngModel)]="section.overviewMediaAlt"
                      (ngModelChange)="emitChange()"
                      placeholder="Describe what appears in the visual"
                    />
                  </div>
                  <div class="tdb-field-group">
                    <label class="tdb-field-label">Caption (optional)</label>
                    <input
                      type="text"
                      class="tdb-field-input tdb-input--sm"
                      [(ngModel)]="section.overviewMediaCaption"
                      (ngModelChange)="emitChange()"
                      placeholder="Short caption shown beneath visual"
                    />
                  </div>
                </div>
              } @else {
                @if (canUploadMedia()) {
                  <label class="tdb-upload-drop-tile">
                    <input type="file" accept="image/*,video/mp4,video/webm" class="tdb-visually-hidden" (change)="onUploadOverviewMedia($event)" />
                    <tdb-icon name="upload" [size]="15" />
                    <span>{{ uploadingMedia() ? 'Uploading media…' : 'Click to upload an overview image or demo clip' }}</span>
                  </label>
                }
                <input
                  type="text"
                  inputmode="url"
                  class="tdb-field-input"
                  [(ngModel)]="section.overviewMediaUrl"
                  (ngModelChange)="resetBrokenImage(section.id + '-overview'); emitChange()"
                  placeholder="Paste an external image or clip URL (https://...), or click above to upload"
                />
              }
            </div>
          }

          <!-- 2. KEY FEATURES -->
          @else if (section.type === 'features') {
            <div class="tdb-inline-bar tdb-layout-bar">
              <span class="tdb-layout-bar__label">Layout</span>
              <div class="tdb-pill-group">
                @if ((section.features?.length || 0) >= 2) {
                  <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.features!))">
                    {{ areAllSubItemsOpen(subItemIds(section.features!)) ? 'Compact all' : 'Expand all' }} ({{ section.features!.length }})
                  </button>
                }
                <div class="tdb-segmented" role="group" aria-label="Feature card layout">
                  <button
                    type="button"
                    class="tdb-cat-pill"
                    [class.tdb-cat-pill--active]="(section.featureLayout || 'grid') === 'grid'"
                    (click)="emitWillMutate(); section.featureLayout = 'grid'; emitChange()"
                  >
                    <tdb-icon name="layout-grid" [size]="13" />
                    <span>Feature Grid</span>
                    <docs-tooltip text="2-column scannable cards" />
                  </button>
                  <button
                    type="button"
                    class="tdb-cat-pill"
                    [class.tdb-cat-pill--active]="section.featureLayout === 'list'"
                    (click)="emitWillMutate(); section.featureLayout = 'list'; emitChange()"
                  >
                    <tdb-icon name="list" [size]="13" />
                    <span>Feature List</span>
                    <docs-tooltip text="Full-width detailed rows" />
                  </button>
                </div>
              </div>
            </div>

            <div class="tdb-item-stack">
              @for (feat of (section.features || []); track feat.id; let fi = $index) {
                @let open = isSubItemOpen(feat.id, fi, !(feat.title.trim() || feat.description.trim()), section.features?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button
                      type="button"
                      class="tdb-subcard__summary"
                      (click)="toggleSubItem(feat.id, open)"
                      [attr.aria-expanded]="open"
                    >
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <span class="tdb-subcard__icon-badge" aria-hidden="true">
                          <tdb-icon [name]="resolveFeatureIcon(feat.icon)" [size]="14" />
                        </span>
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ feat.title.trim() || ('Feature ' + (fi + 1)) }}</strong>
                          </div>
                          @if (feat.description.trim()) {
                            <p class="tdb-subcard__excerpt">{{ feat.description }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Feature {{ fi + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button
                        type="button"
                        class="tdb-action-icon-btn"
                        (click)="moveArrayItem(section.features!, fi, -1, $event)"
                        [disabled]="fi === 0"
                        aria-label="Move feature up"
                      >
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button
                        type="button"
                        class="tdb-action-icon-btn"
                        (click)="moveArrayItem(section.features!, fi, 1, $event)"
                        [disabled]="fi === (section.features?.length || 0) - 1"
                        aria-label="Move feature down"
                      >
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button
                        type="button"
                        class="tdb-action-icon-btn tdb-action-icon-btn--danger"
                        (click)="removeArrayItem(section.features!, fi, $event)"
                        aria-label="Remove feature"
                      >
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove feature" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-icon-picker-wrap">
                        <span class="tdb-subcard__label">Feature icon</span>
                        <div class="tdb-icon-strip" role="group" aria-label="Feature preview icon">
                          @for (ic of iconOptions; track ic.id) {
                            <button
                              type="button"
                              class="tdb-mini-icon-btn"
                              [class.tdb-mini-icon-btn--active]="(feat.icon || 'sparkles') === ic.id"
                              (click)="emitWillMutate(); feat.icon = ic.id; emitChange()"
                              [attr.aria-label]="'Icon: ' + ic.label"
                            >
                              <tdb-icon [name]="ic.iconName" [size]="14" />
                            </button>
                          }
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Feature title</label>
                        <input
                          type="text"
                          class="tdb-field-input tdb-field-input--title"
                          [(ngModel)]="feat.title"
                          (ngModelChange)="emitChange()"
                          placeholder="e.g. Offline JSON Validation"
                        />
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Description</label>
                        <textarea
                          class="tdb-field-textarea"
                          rows="2"
                          [(ngModel)]="feat.description"
                          (ngModelChange)="emitChange()"
                          placeholder="Explain what makes this feature useful to your users."
                        ></textarea>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addFeature()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Feature</span>
            </button>
          }

          <!-- 3. USE CASES -->
          @else if (section.type === 'use_cases') {
            @if ((section.useCases?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.useCases!.length }} use cases</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.useCases!))">
                  {{ areAllSubItemsOpen(subItemIds(section.useCases!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (uc of (section.useCases || []); track uc.id; let ui = $index) {
                @let open = isSubItemOpen(uc.id, ui, !(uc.title.trim() || uc.description.trim()), section.useCases?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button
                      type="button"
                      class="tdb-subcard__summary"
                      (click)="toggleSubItem(uc.id, open)"
                      [attr.aria-expanded]="open"
                    >
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        @if (uc.imageUrl?.trim() && isSafeUrl(uc.imageUrl) && !isBrokenImage(uc.id)) {
                          <img [src]="uc.imageUrl" [alt]="uc.title || 'Scenario visual'" class="tdb-subcard__thumb" (error)="markBrokenImage(uc.id)" />
                        }
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ uc.title.trim() || ('Use Case ' + (ui + 1)) }}</strong>
                            @if (uc.audience?.trim()) {
                              <span class="tdb-subcard__pill">{{ uc.audience }}</span>
                            }
                          </div>
                          @if (uc.description.trim()) {
                            <p class="tdb-subcard__excerpt">{{ uc.description }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Use Case {{ ui + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button
                        type="button"
                        class="tdb-action-icon-btn"
                        (click)="moveArrayItem(section.useCases!, ui, -1, $event)"
                        [disabled]="ui === 0"
                        aria-label="Move use case up"
                      >
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button
                        type="button"
                        class="tdb-action-icon-btn"
                        (click)="moveArrayItem(section.useCases!, ui, 1, $event)"
                        [disabled]="ui === (section.useCases?.length || 0) - 1"
                        aria-label="Move use case down"
                      >
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button
                        type="button"
                        class="tdb-action-icon-btn tdb-action-icon-btn--danger"
                        (click)="removeArrayItem(section.useCases!, ui, $event)"
                        aria-label="Remove use case"
                      >
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove use case" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-two-col tdb-two-col--title-priority">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Scenario title</label>
                          <input
                            type="text"
                            class="tdb-field-input tdb-field-input--title"
                            [(ngModel)]="uc.title"
                            (ngModelChange)="emitChange()"
                            placeholder="e.g. Debugging API payloads"
                          />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Team or role (optional)</label>
                          <input
                            type="text"
                            class="tdb-field-input"
                            [(ngModel)]="uc.audience"
                            (ngModelChange)="emitChange()"
                            placeholder="e.g. Backend Teams"
                          />
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Workflow description</label>
                        <textarea
                          class="tdb-field-textarea"
                          rows="2"
                          [(ngModel)]="uc.description"
                          (ngModelChange)="emitChange()"
                          placeholder="Explain how a user applies this tool in this situation."
                        ></textarea>
                      </div>
                      <div class="tdb-subcard__extras">
                        <div class="tdb-two-col">
                          <div class="tdb-field-group">
                            <label class="tdb-field-label">Scenario visual (optional)</label>
                            @if (uc.imageUrl?.trim() && isInternalMediaPath(uc.imageUrl)) {
                              <div class="tdb-media-attach tdb-media-attach--compact">
                                @if (!isBrokenImage(uc.id)) {
                                  <button
                                    type="button"
                                    class="tdb-thumb-preview-btn"
                                    (click)="openImagePreview(uc.imageUrl, uc.title || 'Scenario visual')"
                                    aria-label="Preview scenario visual"
                                  >
                                    <img [src]="uc.imageUrl" [alt]="uc.title || 'Scenario visual'" class="tdb-shot-thumb tdb-shot-thumb--sm" (error)="markBrokenImage(uc.id)" />
                                    <span class="tdb-thumb-preview-btn__overlay" aria-hidden="true">
                                      <tdb-icon name="maximize-2" [size]="12" />
                                    </span>
                                  </button>
                                } @else if (canUploadMedia()) {
                                  <label class="tdb-shot-placeholder tdb-shot-placeholder--sm tdb-shot-placeholder--clickable" title="Click to upload scenario visual">
                                    <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadUseCaseImage(uc, $event)" />
                                    <tdb-icon name="upload" [size]="13" />
                                  </label>
                                }
                                <div class="tdb-media-attach__meta">
                                  <div class="tdb-media-badge-row">
                                    <span class="tdb-media-badge">
                                      <tdb-icon name="image" [size]="13" />
                                      <span>Uploaded image</span>
                                    </span>
                                    <div class="tdb-pill-group">
                                      @if (!isBrokenImage(uc.id)) {
                                        <button type="button" class="tdb-action-icon-btn" (click)="openImagePreview(uc.imageUrl, uc.title || 'Scenario visual')" aria-label="Preview visual">
                                          <tdb-icon name="eye" [size]="13" />
                                          <docs-tooltip text="Preview visual" />
                                        </button>
                                      }
                                      @if (canUploadMedia()) {
                                        <label class="tdb-upload-chip tdb-upload-chip--sm">
                                          <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadUseCaseImage(uc, $event)" />
                                          <tdb-icon name="image-sparkles" [size]="12" />
                                          <span>Replace</span>
                                        </label>
                                      }
                                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="emitWillMutate(); uc.imageUrl = ''; resetBrokenImage(uc.id); emitChange()" aria-label="Remove visual">
                                        <tdb-icon name="trash" [size]="13" />
                                        <docs-tooltip text="Remove visual" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            } @else {
                              <div class="tdb-input-with-action">
                                @if (canUploadMedia()) {
                                  <label class="tdb-shot-placeholder tdb-shot-placeholder--sm tdb-shot-placeholder--clickable" title="Click to upload scenario image">
                                    <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadUseCaseImage(uc, $event)" />
                                    <tdb-icon name="image" [size]="14" />
                                  </label>
                                }
                                <input
                                  type="text"
                                  inputmode="url"
                                  class="tdb-field-input tdb-input--sm"
                                  [(ngModel)]="uc.imageUrl"
                                  (ngModelChange)="resetBrokenImage(uc.id); emitChange()"
                                  placeholder="Image URL (https://...)"
                                />
                                @if (uc.imageUrl?.trim() && isSafeUrl(uc.imageUrl)) {
                                  <button type="button" class="tdb-action-icon-btn" (click)="openImagePreview(uc.imageUrl, uc.title || 'Scenario visual')" aria-label="Preview visual">
                                    <tdb-icon name="eye" [size]="13" />
                                    <docs-tooltip text="Preview visual" />
                                  </button>
                                }
                                @if (canUploadMedia()) {
                                  <label class="tdb-upload-chip tdb-upload-chip--sm">
                                    <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadUseCaseImage(uc, $event)" />
                                    <tdb-icon name="image" [size]="12" />
                                    <span>Attach</span>
                                    <docs-tooltip text="Upload workflow screenshot" />
                                  </label>
                                }
                              </div>
                            }
                          </div>
                          <div class="tdb-field-group">
                            <label class="tdb-field-label">Example / resource link (optional)</label>
                            <input
                              type="text"
                              inputmode="url"
                              class="tdb-field-input tdb-input--sm"
                              [(ngModel)]="uc.resourceUrl"
                              (ngModelChange)="emitChange()"
                              placeholder="https://..."
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addUseCase()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Use Case</span>
            </button>
          }

          <!-- 4. SCREENSHOTS & GALLERY -->
          @else if (section.type === 'screenshots') {
            <div class="tdb-inline-bar tdb-layout-bar">
              <span class="tdb-layout-bar__label">Gallery Layout</span>
              <div class="tdb-pill-group">
                @if ((section.screenshots?.length || 0) >= 2) {
                  <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.screenshots!))">
                    {{ areAllSubItemsOpen(subItemIds(section.screenshots!)) ? 'Compact all' : 'Expand all' }} ({{ section.screenshots!.length }})
                  </button>
                }
                <div class="tdb-segmented" role="group" aria-label="Gallery layout">
                  <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="(section.galleryLayout || 'grid') === 'grid'" (click)="emitWillMutate(); section.galleryLayout = 'grid'; emitChange()">
                    Grid
                    <docs-tooltip text="Multi-column gallery" />
                  </button>
                  <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="section.galleryLayout === 'strip'" (click)="emitWillMutate(); section.galleryLayout = 'strip'; emitChange()">
                    Strip
                    <docs-tooltip text="Horizontal scrollable strip" />
                  </button>
                  <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="section.galleryLayout === 'stack'" (click)="emitWillMutate(); section.galleryLayout = 'stack'; emitChange()">
                    Stacked
                    <docs-tooltip text="Full-width vertical gallery" />
                  </button>
                </div>
              </div>
            </div>

            <div class="tdb-item-stack">
              @for (shot of (section.screenshots || []); track shot.id; let si = $index) {
                @let open = isSubItemOpen(shot.id, si, !shot.url.trim(), section.screenshots?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open" [class.tdb-shot-row]="open">
                  @if (!open) {
                    <div class="tdb-subcard__head">
                      <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(shot.id, open)" [attr.aria-expanded]="open">
                        <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron tdb-chevron--rotated" />
                        @if (shotDisplayImageUrl(shot); as compactSrc) {
                          @if (!isBrokenImage(shot.id)) {
                            <img [src]="compactSrc" [alt]="shot.alt || shot.siteTitle || 'Screenshot'" class="tdb-subcard__thumb" (error)="onShotImageError(shot)" />
                          }
                        } @else if (shot.sourceKind === 'webpage') {
                          <span class="tdb-subcard__icon-badge" aria-hidden="true">
                            <tdb-icon name="globe" [size]="14" />
                          </span>
                        }
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ shot.alt.trim() || shot.siteTitle || (shot.sourceKind === 'webpage' ? extractHostLabel(shot.url) : ('Image ' + (si + 1))) }}</strong>
                            @if (shot.sourceKind === 'webpage') {
                              <span class="tdb-subcard__pill">{{ extractHostLabel(shot.url) }}</span>
                            }
                          </div>
                          @if (shot.caption?.trim()) {
                            <p class="tdb-subcard__excerpt">{{ shot.caption }}</p>
                          }
                        </div>
                      </button>
                      <div class="tdb-subcard__actions">
                        @if (shot.url?.trim() && isSafeUrl(shot.url)) {
                          <button type="button" class="tdb-action-icon-btn" (click)="openScreenshotPreview(shot, si)" aria-label="Preview image">
                            <tdb-icon name="eye" [size]="14" />
                            <docs-tooltip text="Preview" />
                          </button>
                        }
                        <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.screenshots!, si, -1, $event)" [disabled]="si === 0" aria-label="Move image up">
                          <tdb-icon name="chevron-up" [size]="14" />
                          <docs-tooltip text="Move up" />
                        </button>
                        <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.screenshots!, si, 1, $event)" [disabled]="si === (section.screenshots?.length || 0) - 1" aria-label="Move image down">
                          <tdb-icon name="chevron-down" [size]="14" />
                          <docs-tooltip text="Move down" />
                        </button>
                        <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.screenshots!, si, $event)" aria-label="Remove image">
                          <tdb-icon name="trash" [size]="13" />
                          <docs-tooltip text="Remove image" />
                        </button>
                      </div>
                    </div>
                  } @else {
                    <div class="tdb-shot-preview-box">
                      @if (shotDisplayImageUrl(shot); as imgSrc) {
                        @if (!isBrokenImage(shot.id)) {
                          <button
                            type="button"
                            class="tdb-thumb-preview-btn"
                            (click)="openScreenshotPreview(shot, si)"
                            aria-label="Open full preview"
                          >
                            <img
                              [src]="imgSrc"
                              [alt]="shot.alt || shot.siteTitle || 'Screenshot preview'"
                              class="tdb-shot-thumb"
                              (error)="onShotImageError(shot)"
                            />
                            <span class="tdb-thumb-preview-btn__overlay" aria-hidden="true">
                              <tdb-icon name="maximize-2" [size]="14" />
                            </span>
                          </button>
                        } @else if (shot.sourceKind === 'webpage') {
                          <button type="button" class="tdb-shot-webcard" (click)="openScreenshotPreview(shot, si)">
                            <tdb-icon name="globe" [size]="17" />
                            <span>{{ extractHostLabel(shot.url) }}</span>
                          </button>
                        } @else if (canUploadMedia()) {
                          <label class="tdb-shot-placeholder tdb-shot-placeholder--error tdb-shot-placeholder--clickable" title="Click to upload replacement image">
                            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="tdb-visually-hidden" (change)="onReplaceScreenshot(shot, $event)" />
                            <tdb-icon name="upload" [size]="16" />
                            <span>Upload</span>
                          </label>
                        } @else {
                          <div class="tdb-shot-placeholder tdb-shot-placeholder--error">
                            <tdb-icon name="image" [size]="16" />
                            <span>Cannot load</span>
                          </div>
                        }
                      } @else if (shot.url?.trim() && isSafeUrl(shot.url) && shot.sourceKind === 'webpage') {
                        @if (isLocalhostWebUrl(shot.url) && safeWebIframeUrl(shot.url); as localFrameSrc) {
                          <button type="button" class="tdb-thumb-preview-btn" (click)="openScreenshotPreview(shot, si)" aria-label="Preview webpage">
                            <div class="tdb-shot-iframe-wrap" aria-hidden="true">
                              <iframe
                                [src]="localFrameSrc"
                                sandbox="allow-scripts allow-same-origin allow-forms"
                                loading="lazy"
                                tabindex="-1"
                                class="tdb-shot-iframe"
                                title="Local webpage preview"
                              ></iframe>
                            </div>
                          </button>
                        } @else {
                          <button type="button" class="tdb-shot-webcard" (click)="openScreenshotPreview(shot, si)">
                            <tdb-icon name="globe" [size]="17" />
                            <span>{{ isResolvingUrl(shot.id) ? 'Loading…' : extractHostLabel(shot.url) }}</span>
                          </button>
                        }
                      } @else if (canUploadMedia()) {
                        <label class="tdb-shot-placeholder tdb-shot-placeholder--clickable" title="Click to upload screenshot">
                          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="tdb-visually-hidden" (change)="onReplaceScreenshot(shot, $event)" />
                          <tdb-icon name="upload" [size]="16" />
                          <span>Upload</span>
                        </label>
                      } @else {
                        <div class="tdb-shot-placeholder">
                          <tdb-icon name="image" [size]="18" />
                          <span>Preview</span>
                        </div>
                      }
                    </div>
                    <div class="tdb-shot-fields">
                      <div class="tdb-subcard__head">
                        <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(shot.id, open)" [attr.aria-expanded]="open">
                          <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" />
                          <span class="tdb-subcard__label">Image {{ si + 1 }}</span>
                        </button>
                        <div class="tdb-subcard__actions">
                          @if (shot.url?.trim() && isSafeUrl(shot.url)) {
                            <button type="button" class="tdb-action-icon-btn" (click)="openScreenshotPreview(shot, si)" aria-label="Preview screenshot">
                              <tdb-icon name="eye" [size]="14" />
                              <docs-tooltip text="Preview" />
                            </button>
                          }
                          @if (canUploadMedia()) {
                            <label class="tdb-upload-chip">
                              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="tdb-visually-hidden" (change)="onReplaceScreenshot(shot, $event)" />
                              <tdb-icon name="image-sparkles" [size]="13" />
                              <span>Replace</span>
                              <docs-tooltip text="Upload replacement image" />
                            </label>
                          }
                          <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.screenshots!, si, -1, $event)" [disabled]="si === 0" aria-label="Move image up">
                            <tdb-icon name="chevron-up" [size]="14" />
                            <docs-tooltip text="Move up" />
                          </button>
                          <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.screenshots!, si, 1, $event)" [disabled]="si === (section.screenshots?.length || 0) - 1" aria-label="Move image down">
                            <tdb-icon name="chevron-down" [size]="14" />
                            <docs-tooltip text="Move down" />
                          </button>
                          <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.screenshots!, si, $event)" aria-label="Remove image">
                            <tdb-icon name="trash" [size]="13" />
                            <docs-tooltip text="Remove image" />
                          </button>
                        </div>
                      </div>

                      @if (shot.url?.trim() && isInternalMediaPath(shot.url)) {
                        <div class="tdb-media-badge-row">
                          <span class="tdb-media-badge">
                            <tdb-icon name="image" [size]="13" />
                            <span>Uploaded image</span>
                          </span>
                          <button
                            type="button"
                            class="tdb-subtle-btn"
                            (click)="switchShotToExternalUrl(shot)"
                          >
                            Use external URL
                          </button>
                        </div>
                      } @else {
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Image or Website URL</label>
                          <input
                            type="text"
                            inputmode="url"
                            class="tdb-field-input"
                            [(ngModel)]="shot.url"
                            (ngModelChange)="onShotUrlChanged(shot); emitChange()"
                            placeholder="Paste image link or webpage URL (e.g. https://... or http://localhost:4200/)"
                          />
                          @if (shot.url?.trim() && !isSafeUrl(shot.url)) {
                            <p class="tdb-field-error">Enter a valid http:// or https:// URL.</p>
                          } @else if (shot.sourceKind === 'webpage' && shot.previewUrl) {
                            <p class="tdb-field-hint">
                              Showing website preview image{{ shot.siteTitle ? ' for ' + shot.siteTitle : '' }}.
                            </p>
                          } @else if (shot.sourceKind === 'webpage' && isLocalhostWebUrl(shot.url)) {
                            <p class="tdb-field-hint">
                              Showing live local app preview for {{ extractHostLabel(shot.url) }}.
                            </p>
                          }
                        </div>
                      }

                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Alt text (for screen readers) *</label>
                          <input
                            type="text"
                            class="tdb-field-input"
                            [(ngModel)]="shot.alt"
                            (ngModelChange)="emitChange()"
                            placeholder="Describe what appears on screen"
                          />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Caption (optional)</label>
                          <input
                            type="text"
                            class="tdb-field-input"
                            [(ngModel)]="shot.caption"
                            (ngModelChange)="emitChange()"
                            placeholder="Optional caption (shown below)"
                          />
                        </div>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <div class="tdb-gallery-footer">
              @if (canUploadMedia()) {
                <label class="tdb-add-item-btn tdb-gallery-footer__primary">
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" multiple class="tdb-visually-hidden" (change)="onUploadScreenshots($event)" />
                  <tdb-icon name="upload" [size]="14" />
                  <span>{{ uploadingMedia() ? 'Uploading…' : 'Upload Images' }}</span>
                  <docs-tooltip text="Upload one or more screenshots" />
                </label>
              }
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addScreenshot()">
                <tdb-icon name="link" [size]="13" />
                <span>Add URL</span>
                <docs-tooltip text="Add screenshot from external link" />
              </button>
            </div>
          }

          <!-- 5. VIDEO DEMO -->
          @else if (section.type === 'video_demo') {
            <!-- Zone A: Primary Video Source & Live Mini Preview -->
            <div class="tdb-subcard tdb-media-panel">
              <div class="tdb-subcard__head">
                <div class="tdb-subcard__summary-row">
                  <label class="tdb-field-label">Video Source</label>
                  @if (section.videoUrl?.trim() && isValidVideoUrl(section.videoUrl)) {
                    <span class="tdb-subcard__pill">{{ videoSourceBadgeLabel(section.videoUrl) }}</span>
                  }
                </div>
                <div class="tdb-subcard__actions">
                  @if (canUploadMedia()) {
                    <label class="tdb-upload-chip">
                      <input type="file" accept="video/mp4,video/webm,video/quicktime" class="tdb-visually-hidden" (change)="onUploadVideo($event)" />
                      <tdb-icon name="video" [size]="13" />
                      <span>{{ uploadingMedia() ? 'Uploading…' : (section.videoUrl ? 'Replace Video' : 'Upload Video') }}</span>
                      <docs-tooltip text="Upload MP4 or WebM file" />
                    </label>
                  }
                  @if (section.videoUrl?.trim()) {
                    <button
                      type="button"
                      class="tdb-action-icon-btn tdb-action-icon-btn--danger"
                      (click)="emitWillMutate(); section.videoUrl = ''; emitChange()"
                      aria-label="Remove video"
                    >
                      <tdb-icon name="trash" [size]="13" />
                      <docs-tooltip text="Remove video" />
                    </button>
                  }
                </div>
              </div>

              @if (section.videoUrl?.trim() && isSafeUrl(section.videoUrl)) {
                <div class="tdb-media-attach tdb-media-attach--video">
                  @if (isDirectVideoPreviewable(section.videoUrl) || isInternalMediaPath(section.videoUrl)) {
                    <div class="tdb-video-stage">
                      <video
                        controls
                        preload="metadata"
                        class="tdb-video-stage__player"
                        [src]="section.videoUrl"
                        [poster]="section.videoPosterUrl?.trim() ? section.videoPosterUrl : null"
                      ></video>
                    </div>
                  } @else if (inlineVideoPlaying()[section.id] && getVideoEmbed(section.videoUrl); as vidEmbed) {
                    <div class="tdb-video-stage">
                      <iframe
                        [src]="vidEmbed.safeUrl"
                        class="tdb-video-stage__iframe"
                        [title]="section.videoTitle || 'Video walkthrough preview'"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowfullscreen
                      ></iframe>
                    </div>
                  } @else if (youtubeThumbUrl(section.videoUrl); as ytThumb) {
                    <button
                      type="button"
                      class="tdb-video-stage tdb-video-stage--playable"
                      (click)="playInlineVideo(section.id)"
                      aria-label="Play YouTube video"
                    >
                      <img [src]="ytThumb" [alt]="section.videoTitle || 'YouTube walkthrough thumbnail'" class="tdb-video-yt-img" />
                      <span class="tdb-video-play-chip" aria-hidden="true">
                        <tdb-icon name="play" [size]="14" />
                      </span>
                    </button>
                  } @else if (getVideoEmbed(section.videoUrl)) {
                    <button
                      type="button"
                      class="tdb-video-stage tdb-video-stage--placeholder tdb-video-stage--playable"
                      (click)="playInlineVideo(section.id)"
                      aria-label="Play video preview"
                    >
                      <tdb-icon name="play" [size]="20" />
                      <span>Click to play {{ videoSourceBadgeLabel(section.videoUrl) }}</span>
                    </button>
                  } @else {
                    <div class="tdb-video-stage tdb-video-stage--placeholder">
                      <tdb-icon name="video" [size]="20" />
                      <span>{{ videoSourceBadgeLabel(section.videoUrl) }}</span>
                    </div>
                  }

                  <div class="tdb-media-attach__meta">
                    <div class="tdb-media-badge-row">
                      <span class="tdb-media-badge">
                        <tdb-icon name="video" [size]="13" />
                        <span>{{ isInternalMediaPath(section.videoUrl) ? (section.videoTitle?.trim() || 'Uploaded video attached') : videoSourceBadgeLabel(section.videoUrl) }}</span>
                      </span>
                      <div class="tdb-pill-group">
                        @if (isValidVideoUrl(section.videoUrl) || isInternalMediaPath(section.videoUrl)) {
                          <button type="button" class="tdb-subtle-btn" (click)="openVideoPreview(section.videoUrl, section.videoTitle || 'Video Demo', section.videoDescription, section.videoPosterUrl)">
                            <tdb-icon name="eye" [size]="12" />
                            <span>Preview</span>
                          </button>
                        }
                        @if (isInternalMediaPath(section.videoUrl)) {
                          <button type="button" class="tdb-subtle-btn" (click)="emitWillMutate(); section.videoUrl = ''; emitChange()">Switch to external URL</button>
                        }
                      </div>
                    </div>
                    @if (!isInternalMediaPath(section.videoUrl)) {
                      <input
                        type="text"
                        inputmode="url"
                        class="tdb-field-input tdb-input--sm"
                        [(ngModel)]="section.videoUrl"
                        (ngModelChange)="emitChange()"
                        placeholder="https://www.youtube.com/watch?v=... or https://vimeo.com/..."
                      />
                      @if (!isValidVideoUrl(section.videoUrl)) {
                        <p class="tdb-field-error">Enter a valid YouTube, Vimeo, or direct MP4/WebM link so readers can play the demo.</p>
                      }
                    } @else {
                      <p class="tdb-field-hint">Readers can play this uploaded video directly inside the documentation page.</p>
                    }
                  </div>
                </div>
              } @else {
                @if (canUploadMedia()) {
                  <label class="tdb-upload-drop-tile">
                    <input type="file" accept="video/mp4,video/webm,video/quicktime" class="tdb-visually-hidden" (change)="onUploadVideo($event)" />
                    <tdb-icon name="video" [size]="15" />
                    <span>{{ uploadingMedia() ? 'Uploading video…' : 'Click to upload an MP4 or WebM demo video' }}</span>
                  </label>
                }
                <div class="tdb-field-group">
                  <label class="tdb-field-label">Video URL (YouTube, Vimeo, or direct MP4/WebM)</label>
                  <input
                    type="text"
                    inputmode="url"
                    class="tdb-field-input"
                    [(ngModel)]="section.videoUrl"
                    (ngModelChange)="emitChange()"
                    placeholder="Paste YouTube, Vimeo, or MP4 link (https://...), or upload a file above"
                  />
                  @if (section.videoUrl?.trim() && !isValidVideoUrl(section.videoUrl)) {
                    <p class="tdb-field-error">Enter a valid YouTube, Vimeo, or direct MP4/WebM link so readers can play the demo.</p>
                  }
                </div>
              }
            </div>

            <!-- Zone B: Walkthrough Metadata -->
            <div class="tdb-two-col">
              <div class="tdb-field-group">
                <label class="tdb-field-label">Video title (optional)</label>
                <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="section.videoTitle" (ngModelChange)="emitChange()" placeholder="e.g. 90-second product walkthrough" />
              </div>
              <div class="tdb-field-group">
                <label class="tdb-field-label">Walkthrough summary (optional)</label>
                <input type="text" class="tdb-field-input" [(ngModel)]="section.videoDescription" (ngModelChange)="emitChange()" placeholder="Short takeaway for viewers before clicking play" />
              </div>
            </div>

            <!-- Zone C: Self-Contained Poster / Thumbnail Slot -->
            <div class="tdb-subcard tdb-media-panel">
              <div class="tdb-subcard__head">
                <label class="tdb-field-label">Poster cover frame (optional)</label>
                <div class="tdb-subcard__actions">
                  @if (canUploadMedia()) {
                    <label class="tdb-upload-chip">
                      <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadVideoPoster($event)" />
                      <tdb-icon [name]="section.videoPosterUrl ? 'image-sparkles' : 'image'" [size]="13" />
                      <span>{{ section.videoPosterUrl ? 'Replace Poster' : 'Upload Poster' }}</span>
                      <docs-tooltip text="Upload thumbnail cover image shown before video playback" />
                    </label>
                  }
                  @if (section.videoPosterUrl?.trim()) {
                    <button
                      type="button"
                      class="tdb-action-icon-btn tdb-action-icon-btn--danger"
                      (click)="emitWillMutate(); section.videoPosterUrl = ''; resetBrokenImage(section.id + '-poster'); emitChange()"
                      aria-label="Remove poster image"
                    >
                      <tdb-icon name="trash" [size]="13" />
                      <docs-tooltip text="Remove poster" />
                    </button>
                  }
                </div>
              </div>

              <div class="tdb-media-attach tdb-media-attach--compact">
                @if (section.videoPosterUrl?.trim() && isSafeUrl(section.videoPosterUrl) && !isBrokenImage(section.id + '-poster')) {
                  <button
                    type="button"
                    class="tdb-thumb-preview-btn"
                    (click)="openImagePreview(section.videoPosterUrl, section.videoTitle ? section.videoTitle + ' poster' : 'Video poster thumbnail')"
                    aria-label="Preview poster thumbnail"
                  >
                    <img
                      [src]="section.videoPosterUrl"
                      alt="Video poster thumbnail"
                      class="tdb-shot-thumb tdb-shot-thumb--sm"
                      (error)="markBrokenImage(section.id + '-poster')"
                    />
                    <span class="tdb-thumb-preview-btn__overlay" aria-hidden="true">
                      <tdb-icon name="maximize-2" [size]="12" />
                    </span>
                  </button>
                } @else if (canUploadMedia()) {
                  <label class="tdb-shot-placeholder tdb-shot-placeholder--video tdb-shot-placeholder--clickable" title="Click to upload poster image">
                    <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadVideoPoster($event)" />
                    <tdb-icon name="upload" [size]="14" />
                    <span>Poster</span>
                  </label>
                } @else {
                  <div class="tdb-shot-placeholder tdb-shot-placeholder--video">
                    <tdb-icon name="image" [size]="15" />
                    <span>Poster</span>
                  </div>
                }

                <div class="tdb-media-attach__meta">
                  @if (section.videoPosterUrl?.trim() && isInternalMediaPath(section.videoPosterUrl)) {
                    <div class="tdb-media-badge-row">
                      <span class="tdb-media-badge">
                        <tdb-icon name="image" [size]="13" />
                        <span>Custom poster cover attached</span>
                      </span>
                      <div class="tdb-pill-group">
                        @if (!isBrokenImage(section.id + '-poster')) {
                          <button type="button" class="tdb-subtle-btn" (click)="openImagePreview(section.videoPosterUrl, 'Video poster thumbnail')">
                            <tdb-icon name="eye" [size]="12" />
                            <span>Preview</span>
                          </button>
                        }
                        <button type="button" class="tdb-subtle-btn" (click)="emitWillMutate(); section.videoPosterUrl = ''; resetBrokenImage(section.id + '-poster'); emitChange()">Use image URL</button>
                      </div>
                    </div>
                  } @else {
                    <div class="tdb-input-with-action">
                      <input
                        type="text"
                        inputmode="url"
                        class="tdb-field-input tdb-input--sm"
                        [(ngModel)]="section.videoPosterUrl"
                        (ngModelChange)="resetBrokenImage(section.id + '-poster'); emitChange()"
                        placeholder="Paste poster thumbnail image URL (https://...) or click Poster"
                      />
                      @if (section.videoPosterUrl?.trim() && isSafeUrl(section.videoPosterUrl) && !isBrokenImage(section.id + '-poster')) {
                        <button type="button" class="tdb-subtle-btn" (click)="openImagePreview(section.videoPosterUrl, 'Video poster thumbnail')">
                          <tdb-icon name="eye" [size]="12" />
                          <span>Preview</span>
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>
            </div>
          }

          <!-- 6. GETTING STARTED -->
          @else if (section.type === 'getting_started') {
            @if ((section.steps?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.steps!.length }} steps</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.steps!))">
                  {{ areAllSubItemsOpen(subItemIds(section.steps!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (step of (section.steps || []); track step.id; let sti = $index) {
                @let open = isSubItemOpen(step.id, sti, !(step.title.trim() || step.description.trim() || step.code?.trim()), section.steps?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(step.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <span class="tdb-subcard__step-num">{{ sti + 1 }}</span>
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ step.title.trim() || ('Step ' + (sti + 1)) }}</strong>
                            @if (step.code?.trim()) {
                              <span class="tdb-subcard__pill tdb-mono">{{ step.codeLanguage || 'code' }}</span>
                            }
                          </div>
                          @if (step.description.trim()) {
                            <p class="tdb-subcard__excerpt">{{ step.description }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Step {{ sti + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      @if (open && canUploadMedia()) {
                        <label class="tdb-upload-chip">
                          <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadStepImage(step, $event)" />
                          <tdb-icon [name]="step.imageUrl ? 'image-sparkles' : 'image'" [size]="13" />
                          <span>{{ step.imageUrl ? 'Replace Visual' : 'Add Screenshot' }}</span>
                          <docs-tooltip text="Attach screenshot for this step" />
                        </label>
                      }
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.steps!, sti, -1, $event)" [disabled]="sti === 0" aria-label="Move step up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.steps!, sti, 1, $event)" [disabled]="sti === (section.steps?.length || 0) - 1" aria-label="Move step down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.steps!, sti, $event)" aria-label="Remove step">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove step" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Step title</label>
                        <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="step.title" (ngModelChange)="emitChange()" placeholder="e.g. Install the CLI package" />
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Instructions</label>
                        <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="step.description" (ngModelChange)="emitChange()" placeholder="Clear instructions for this step..."></textarea>
                      </div>
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Snippet language (optional)</label>
                          <tdb-combobox
                            [options]="snippetLanguageOptions"
                            [value]="step.codeLanguage || ''"
                            (willMutate)="emitWillMutate()"
                            (valueChange)="step.codeLanguage = $event; emitChange()"
                            [mono]="true"
                            placeholder="Select or type language (e.g. bash, ts, python)"
                            ariaLabel="Snippet language"
                          />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Command or code snippet (optional)</label>
                          <input type="text" class="tdb-field-input tdb-mono" [(ngModel)]="step.code" (ngModelChange)="emitChange()" placeholder="npm install ..." />
                        </div>
                      </div>
                      @if (step.imageUrl?.trim()) {
                        <div class="tdb-media-attach">
                          @if (!isBrokenImage(step.id + '-step')) {
                            <button
                              type="button"
                              class="tdb-thumb-preview-btn"
                              (click)="openImagePreview(step.imageUrl, step.imageAlt || step.title || 'Step screenshot')"
                              aria-label="Preview step screenshot"
                            >
                              <img [src]="step.imageUrl" [alt]="step.imageAlt || 'Step screenshot'" class="tdb-shot-thumb tdb-shot-thumb--sm" (error)="markBrokenImage(step.id + '-step')" />
                              <span class="tdb-thumb-preview-btn__overlay" aria-hidden="true">
                                <tdb-icon name="maximize-2" [size]="12" />
                              </span>
                            </button>
                          } @else if (canUploadMedia()) {
                            <label class="tdb-shot-placeholder tdb-shot-placeholder--sm tdb-shot-placeholder--clickable" title="Click to upload step screenshot">
                              <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadStepImage(step, $event)" />
                              <tdb-icon name="upload" [size]="13" />
                            </label>
                          }
                          <div class="tdb-media-attach__meta">
                            <div class="tdb-media-badge-row">
                              <span class="tdb-media-badge">
                                <tdb-icon name="image" [size]="13" />
                                <span>Step screenshot attached</span>
                              </span>
                              <div class="tdb-pill-group">
                                @if (!isBrokenImage(step.id + '-step')) {
                                  <button type="button" class="tdb-subtle-btn" (click)="openImagePreview(step.imageUrl, step.imageAlt || step.title || 'Step screenshot')">
                                    <tdb-icon name="eye" [size]="12" />
                                    <span>Preview</span>
                                  </button>
                                }
                                <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="emitWillMutate(); step.imageUrl = ''; emitChange()" aria-label="Remove step screenshot">
                                  <tdb-icon name="trash" [size]="13" />
                                  <docs-tooltip text="Remove visual" />
                                </button>
                              </div>
                            </div>
                            <input type="text" class="tdb-field-input tdb-input--sm" [(ngModel)]="step.imageAlt" (ngModelChange)="emitChange()" placeholder="Step visual alt description" />
                          </div>
                        </div>
                      } @else if (canUploadMedia()) {
                        <label class="tdb-upload-drop-tile">
                          <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadStepImage(step, $event)" />
                          <tdb-icon name="image" [size]="14" />
                          <span>Click to attach a step screenshot (optional)</span>
                        </label>
                      }
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addStep()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Step</span>
            </button>
          }

          <!-- 7. ADVANTAGES -->
          @else if (section.type === 'advantages') {
            <div class="tdb-subcard tdb-grouped-list">
              <div class="tdb-item-stack tdb-item-stack--hairline">
                @for (bullet of (section.bullets || []); track $index; let bi = $index) {
                  <div class="tdb-row-inline tdb-row-inline--list">
                    <span class="tdb-row-index">{{ bi + 1 }}.</span>
                    <input
                      type="text"
                      class="tdb-field-input"
                      [value]="section.bullets![bi]"
                      (input)="section.bullets![bi] = $any($event.target).value; emitChange()"
                      placeholder="Benefit (e.g. Zero server uploads — runs completely in local browser memory)"
                    />
                    <div class="tdb-subcard__actions">
                      <button
                        type="button"
                        class="tdb-action-icon-btn"
                        (click)="moveArrayItem(section.bullets!, bi, -1, $event, true)"
                        [disabled]="bi === 0"
                        aria-label="Move advantage up"
                      >
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button
                        type="button"
                        class="tdb-action-icon-btn"
                        (click)="moveArrayItem(section.bullets!, bi, 1, $event, true)"
                        [disabled]="bi === (section.bullets?.length || 0) - 1"
                        aria-label="Move advantage down"
                      >
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button
                        type="button"
                        class="tdb-action-icon-btn tdb-action-icon-btn--danger"
                        (click)="removeArrayItem(section.bullets!, bi, $event, true)"
                        aria-label="Remove advantage"
                      >
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove advantage" />
                      </button>
                    </div>
                  </div>
                }
              </div>
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addBullet()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Advantage</span>
            </button>
          }

          <!-- 8. LIMITATIONS -->
          @else if (section.type === 'limitations') {
            @if ((section.limitations?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.limitations!.length }} limitations</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.limitations!))">
                  {{ areAllSubItemsOpen(subItemIds(section.limitations!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (lim of (section.limitations || []); track lim.id; let li = $index) {
                @let open = isSubItemOpen(lim.id, li, !(lim.title.trim() || lim.explanation.trim()), section.limitations?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(lim.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ lim.title.trim() || ('Limitation ' + (li + 1)) }}</strong>
                            @for (cat of getLimitationCategories(lim); track cat) {
                              <span class="tdb-subcard__pill">{{ cat }}</span>
                            }
                          </div>
                          @if (lim.explanation.trim()) {
                            <p class="tdb-subcard__excerpt">{{ lim.explanation }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Limitation {{ li + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.limitations!, li, -1, $event)" [disabled]="li === 0" aria-label="Move up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.limitations!, li, 1, $event)" [disabled]="li === (section.limitations?.length || 0) - 1" aria-label="Move down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.limitations!, li, $event)" aria-label="Remove limitation">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove limitation" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Limitation headline</label>
                        <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="lim.title" (ngModelChange)="emitChange()" placeholder="e.g. Browser file size cap" />
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Categories (optional)</label>
                        <div class="tdb-cat-picker">
                          <div class="tdb-tag-input-box" (click)="catSearchInput.focus()">
                            <tdb-icon name="search" [size]="13" class="tdb-tag-search-icon" />
                            @for (selectedCat of getLimitationCategories(lim); track selectedCat) {
                              <span
                                class="tdb-tag-chip"
                                [class.tdb-cat-badge--entering]="lastAddedCatTag() === lim.id + ':' + selectedCat"
                              >
                                <span>{{ selectedCat }}</span>
                                <button
                                  type="button"
                                  class="tdb-tag-chip__remove"
                                  (click)="removeLimitationCategory(lim, selectedCat, $event)"
                                  [attr.aria-label]="'Remove category ' + selectedCat"
                                >
                                  <tdb-icon name="x" [size]="11" />
                                </button>
                              </span>
                            }
                            <input
                              #catSearchInput
                              type="text"
                              class="tdb-tag-input-box__input"
                              [ngModel]="getLimitationCategoryQuery(lim.id)"
                              (ngModelChange)="setLimitationCategoryQuery(lim.id, $event)"
                              (keydown)="onLimitationCategoryKeyDown(lim, $event)"
                              [placeholder]="getLimitationCategories(lim).length ? 'Add another category...' : 'Search or type a category, press Enter...'"
                              aria-label="Filter or add limitation categories"
                            />
                            @if (getLimitationCategoryQuery(lim.id).trim()) {
                              <button
                                type="button"
                                class="tdb-tag-clear-btn"
                                (click)="setLimitationCategoryQuery(lim.id, ''); $event.stopPropagation()"
                                aria-label="Clear search"
                              >
                                <tdb-icon name="x" [size]="12" />
                              </button>
                            }
                          </div>
                          @let limQuery = getLimitationCategoryQuery(lim.id);
                          <div class="tdb-cat-suggestions" role="group" aria-label="Limitation category suggestions">
                            @if (isCustomLimitationCategory(limQuery) && !hasLimitationCategory(lim, limQuery)) {
                              <button
                                type="button"
                                class="tdb-cat-suggestion-badge tdb-cat-suggestion-badge--custom"
                                (click)="addLimitationCategory(lim, limQuery, true)"
                              >
                                <tdb-icon name="plus" [size]="11" />
                                <span>Add "{{ limQuery.trim() }}"</span>
                              </button>
                            }
                            @for (catOpt of filteredLimitationCategories(limQuery); track catOpt) {
                              @let isPicked = hasLimitationCategory(lim, catOpt);
                              <button
                                type="button"
                                class="tdb-cat-suggestion-badge"
                                [class.tdb-cat-suggestion-badge--active]="isPicked"
                                [attr.aria-pressed]="isPicked"
                                (click)="toggleLimitationCategory(lim, catOpt)"
                              >
                                @if (isPicked) {
                                  <tdb-icon name="check" [size]="11" />
                                }
                                <span>{{ catOpt }}</span>
                              </button>
                            }
                          </div>
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Explanation</label>
                        <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="lim.explanation" (ngModelChange)="emitChange()" placeholder="Explain the restriction or missing capability clearly."></textarea>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addLimitation()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Limitation</span>
            </button>
          }

          <!-- 9. PRICING -->
          @else if (section.type === 'pricing') {
            @if ((section.plans?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.plans!.length }} pricing plans</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.plans!))">
                  {{ areAllSubItemsOpen(subItemIds(section.plans!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (plan of (section.plans || []); track plan.id; let pi = $index) {
                @let open = isSubItemOpen(plan.id, pi, !(plan.name.trim() || plan.description?.trim()), section.plans?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    @if (!open) {
                      <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(plan.id, open)" [attr.aria-expanded]="open">
                        <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron tdb-chevron--rotated" />
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ plan.name.trim() || ('Plan ' + (pi + 1)) }}</strong>
                            <span class="tdb-subcard__pill">{{ planPriceSummary(plan) }}</span>
                            @if (plan.recommended) {
                              <span class="tdb-subcard__pill tdb-subcard__pill--accent">Recommended</span>
                            }
                          </div>
                          @if (plan.description?.trim()) {
                            <p class="tdb-subcard__excerpt">{{ plan.description }}</p>
                          }
                        </div>
                      </button>
                    } @else {
                      <div class="tdb-subcard__summary-row">
                        <button type="button" class="tdb-action-icon-btn" (click)="toggleSubItem(plan.id, open)" aria-label="Collapse plan">
                          <tdb-icon name="chevron-down" [size]="14" />
                        </button>
                        <label class="tdb-checkbox-label">
                          <input type="checkbox" [ngModel]="plan.recommended" (ngModelChange)="emitWillMutate(); plan.recommended = $event; emitChange()" />
                          <span>Highlight as recommended plan</span>
                        </label>
                      </div>
                    }
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.plans!, pi, -1, $event)" [disabled]="pi === 0" aria-label="Move plan up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.plans!, pi, 1, $event)" [disabled]="pi === (section.plans?.length || 0) - 1" aria-label="Move plan down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.plans!, pi, $event)" aria-label="Remove plan">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove plan" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-two-col tdb-two-col--title-priority">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Plan name</label>
                          <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="plan.name" (ngModelChange)="emitChange()" placeholder="e.g. Starter, Team, Enterprise" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Pricing model</label>
                          <div class="tdb-segmented">
                            <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="plan.pricingMode === 'free'" (click)="emitWillMutate(); plan.pricingMode = 'free'; emitChange()">Free</button>
                            <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="plan.pricingMode === 'amount'" (click)="emitWillMutate(); plan.pricingMode = 'amount'; emitChange()">Price</button>
                            <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="plan.pricingMode === 'contact'" (click)="emitWillMutate(); plan.pricingMode = 'contact'; emitChange()">Contact</button>
                            <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="plan.pricingMode === 'unspecified'" (click)="emitWillMutate(); plan.pricingMode = 'unspecified'; emitChange()">Unknown</button>
                          </div>
                        </div>
                      </div>
                      @if (plan.pricingMode === 'amount') {
                        <div class="tdb-two-col">
                          <div class="tdb-field-group">
                            <label class="tdb-field-label">Price</label>
                            <input type="text" class="tdb-field-input" [(ngModel)]="plan.priceLabel" (ngModelChange)="emitChange()" placeholder="e.g. $19" />
                          </div>
                          <div class="tdb-field-group">
                            <label class="tdb-field-label">Billing cycle</label>
                            <input type="text" class="tdb-field-input" [(ngModel)]="plan.billingPeriod" (ngModelChange)="emitChange()" placeholder="e.g. month, year, one-time" />
                          </div>
                        </div>
                      }
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Plan summary</label>
                        <input type="text" class="tdb-field-input" [(ngModel)]="plan.description" (ngModelChange)="emitChange()" placeholder="Short summary of who this plan suits" />
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Included features (one per line)</label>
                        <textarea
                          class="tdb-field-textarea"
                          rows="2"
                          [ngModel]="(plan.features || []).join('\n')"
                          (ngModelChange)="plan.features = splitLines($event); emitChange()"
                          placeholder="e.g. Unlimited exports&#10;Priority support"
                        ></textarea>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addPlan()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Pricing Plan</span>
            </button>
          }

          <!-- 10. PROS & CONS -->
          @else if (section.type === 'pros_cons') {
            <div class="tdb-two-col">
              <div class="tdb-subcard">
                <span class="tdb-subcard__label">Strengths (Pros)</span>
                <div class="tdb-item-stack">
                  @for (pro of (section.pros || []); track $index; let pri = $index) {
                    <div class="tdb-row-inline">
                      <input type="text" class="tdb-field-input" [value]="section.pros![pri]" (input)="section.pros![pri] = $any($event.target).value; emitChange()" placeholder="Add a strength..." />
                      <div class="tdb-subcard__actions">
                        <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.pros!, pri, -1, $event, true)" [disabled]="pri === 0" aria-label="Move pro up">
                          <tdb-icon name="chevron-up" [size]="13" />
                          <docs-tooltip text="Move up" />
                        </button>
                        <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.pros!, pri, 1, $event, true)" [disabled]="pri === (section.pros?.length || 0) - 1" aria-label="Move pro down">
                          <tdb-icon name="chevron-down" [size]="13" />
                          <docs-tooltip text="Move down" />
                        </button>
                        <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.pros!, pri, $event, true)" aria-label="Remove pro">
                          <tdb-icon name="x" [size]="13" />
                          <docs-tooltip text="Remove" />
                        </button>
                      </div>
                    </div>
                  }
                </div>
                <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="emitWillMutate(); (section.pros = section.pros || []).push(''); emitChange()">
                  <tdb-icon name="plus" [size]="13" />
                  <span>Add Pro</span>
                </button>
              </div>

              <div class="tdb-subcard">
                <span class="tdb-subcard__label">Trade-offs (Cons)</span>
                <div class="tdb-item-stack">
                  @for (con of (section.cons || []); track $index; let ci = $index) {
                    <div class="tdb-row-inline">
                      <input type="text" class="tdb-field-input" [value]="section.cons![ci]" (input)="section.cons![ci] = $any($event.target).value; emitChange()" placeholder="Add a trade-off..." />
                      <div class="tdb-subcard__actions">
                        <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.cons!, ci, -1, $event, true)" [disabled]="ci === 0" aria-label="Move con up">
                          <tdb-icon name="chevron-up" [size]="13" />
                          <docs-tooltip text="Move up" />
                        </button>
                        <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.cons!, ci, 1, $event, true)" [disabled]="ci === (section.cons?.length || 0) - 1" aria-label="Move con down">
                          <tdb-icon name="chevron-down" [size]="13" />
                          <docs-tooltip text="Move down" />
                        </button>
                        <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.cons!, ci, $event, true)" aria-label="Remove con">
                          <tdb-icon name="x" [size]="13" />
                          <docs-tooltip text="Remove" />
                        </button>
                      </div>
                    </div>
                  }
                </div>
                <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="emitWillMutate(); (section.cons = section.cons || []).push(''); emitChange()">
                  <tdb-icon name="plus" [size]="13" />
                  <span>Add Con</span>
                </button>
              </div>
            </div>
          }

          <!-- 11. ALTERNATIVES -->
          @else if (section.type === 'alternatives') {
            @if ((section.alternatives?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.alternatives!.length }} alternatives</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.alternatives!))">
                  {{ areAllSubItemsOpen(subItemIds(section.alternatives!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (alt of (section.alternatives || []); track alt.id; let ai = $index) {
                @let open = isSubItemOpen(alt.id, ai, !(alt.name.trim() || alt.description.trim()), section.alternatives?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open" [class.tdb-subcard--entering]="lastAddedAltId() === alt.id">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(alt.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (alt.logoUrl?.trim() && isSafeUrl(alt.logoUrl) && !isBrokenImage(alt.id + '-logo')) {
                        <img
                          [src]="alt.logoUrl"
                          [alt]="(alt.name || 'Alternative') + ' logo'"
                          class="tdb-alt-logo-thumb"
                          (error)="markBrokenImage(alt.id + '-logo')"
                        />
                      } @else if (alt.isCatalogTool || alt.toolSlug || !open) {
                        <span class="tdb-alt-logo-thumb tdb-alt-logo-thumb--monogram" aria-hidden="true">
                          {{ (alt.name.trim() || 'A').charAt(0).toUpperCase() }}
                        </span>
                      }
                      @if (!open) {
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ alt.name.trim() || ('Alternative ' + (ai + 1)) }}</strong>
                            @if (alt.isCatalogTool || alt.toolSlug) {
                              <span class="tdb-subcard__pill tdb-subcard__pill--accent">Acklet Tool</span>
                            }
                            @if (alt.categoryName?.trim()) {
                              <span class="tdb-subcard__pill">{{ alt.categoryName }}</span>
                            }
                            @if (alt.pricingLabel?.trim()) {
                              <span class="tdb-subcard__pill">{{ alt.pricingLabel }}</span>
                            }
                          </div>
                          @if (alt.description.trim() || alt.tagline?.trim()) {
                            <p class="tdb-subcard__excerpt">{{ alt.description || alt.tagline }}</p>
                          }
                        </div>
                      } @else {
                        <div class="tdb-subcard__summary-top">
                          <span class="tdb-subcard__label">{{ alt.name.trim() || ('Alternative ' + (ai + 1)) }}</span>
                          @if (alt.isCatalogTool || alt.toolSlug) {
                            <span class="tdb-subcard__pill tdb-subcard__pill--accent">Acklet Tool</span>
                          }
                        </div>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.alternatives!, ai, -1, $event)" [disabled]="ai === 0" aria-label="Move alternative up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.alternatives!, ai, 1, $event)" [disabled]="ai === (section.alternatives?.length || 0) - 1" aria-label="Move alternative down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.alternatives!, ai, $event)" aria-label="Remove alternative">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove alternative" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      @if (alt.isCatalogTool || alt.toolSlug) {
                        <div class="tdb-alt-catalog-banner">
                          <div class="tdb-alt-catalog-banner__info">
                            <tdb-icon name="sparkles" [size]="13" />
                            <span>Linked from Acklet Tools Collection</span>
                            @if (alt.toolSlug) {
                              <code>/tools/{{ alt.toolSlug }}</code>
                            }
                          </div>
                          <button type="button" class="tdb-link-btn" (click)="unlinkCatalogAlternative(alt)">
                            Unlink
                          </button>
                        </div>
                      }

                      <div class="tdb-subcard tdb-media-panel tdb-alt-logo-panel">
                        <div class="tdb-subcard__head">
                          <label class="tdb-field-label">Product logo (optional)</label>
                          <div class="tdb-subcard__actions">
                            @if (canUploadMedia()) {
                              <label class="tdb-upload-chip">
                                <input
                                  type="file"
                                  accept="image/*"
                                  class="tdb-visually-hidden"
                                  (change)="onUploadAlternativeLogo(alt, $event)"
                                />
                                <tdb-icon [name]="alt.logoUrl?.trim() ? 'image-sparkles' : 'upload'" [size]="13" />
                                <span>{{ alt.logoUrl?.trim() ? 'Replace Logo' : 'Upload Logo' }}</span>
                                <docs-tooltip text="Upload alternative tool logo" />
                              </label>
                            }
                            @if (alt.logoUrl?.trim()) {
                              <button
                                type="button"
                                class="tdb-action-icon-btn tdb-action-icon-btn--danger"
                                (click)="clearAlternativeLogo(alt)"
                                aria-label="Clear product logo"
                              >
                                <tdb-icon name="trash" [size]="13" />
                                <docs-tooltip text="Clear logo" />
                              </button>
                            }
                          </div>
                        </div>

                        <div class="tdb-media-attach tdb-media-attach--compact">
                          @if (alt.logoUrl?.trim() && isSafeUrl(alt.logoUrl) && !isBrokenImage(alt.id + '-logo')) {
                            <button
                              type="button"
                              class="tdb-thumb-preview-btn"
                              (click)="openImagePreview(alt.logoUrl!, (alt.name || 'Alternative') + ' logo')"
                              aria-label="Preview product logo"
                            >
                              <img
                                [src]="alt.logoUrl"
                                [alt]="(alt.name || 'Alternative') + ' logo'"
                                class="tdb-shot-thumb tdb-alt-logo-slot"
                                (error)="markBrokenImage(alt.id + '-logo')"
                              />
                              <span class="tdb-thumb-preview-btn__overlay" aria-hidden="true">
                                <tdb-icon name="maximize-2" [size]="12" />
                              </span>
                            </button>
                          } @else if (canUploadMedia()) {
                            <label class="tdb-shot-placeholder tdb-shot-placeholder--sm tdb-shot-placeholder--clickable tdb-alt-logo-slot" title="Click to upload product logo">
                              <input
                                type="file"
                                accept="image/*"
                                class="tdb-visually-hidden"
                                (change)="onUploadAlternativeLogo(alt, $event)"
                              />
                              <tdb-icon name="image" [size]="15" />
                            </label>
                          } @else {
                            <div class="tdb-shot-placeholder tdb-shot-placeholder--sm tdb-alt-logo-slot">
                              <tdb-icon name="image" [size]="15" />
                            </div>
                          }

                          <div class="tdb-media-attach__meta">
                            @if (alt.logoUrl?.trim() && isInternalMediaPath(alt.logoUrl)) {
                              <div class="tdb-media-badge-row">
                                <span class="tdb-media-badge">
                                  <tdb-icon name="image" [size]="13" />
                                  <span>Uploaded logo attached</span>
                                </span>
                                <div class="tdb-pill-group">
                                  @if (!isBrokenImage(alt.id + '-logo')) {
                                    <button type="button" class="tdb-subtle-btn" (click)="openImagePreview(alt.logoUrl!, (alt.name || 'Alternative') + ' logo')">
                                      <tdb-icon name="eye" [size]="12" />
                                      <span>Preview</span>
                                    </button>
                                  }
                                  <button type="button" class="tdb-subtle-btn" (click)="clearAlternativeLogo(alt)">Use external URL</button>
                                </div>
                              </div>
                            } @else {
                              <input
                                type="text"
                                inputmode="url"
                                class="tdb-field-input"
                                [(ngModel)]="alt.logoUrl"
                                (ngModelChange)="resetBrokenImage(alt.id + '-logo'); emitChange()"
                                placeholder="Paste logo image URL (https://...) or upload above"
                              />
                            }
                          </div>
                        </div>
                      </div>

                      <div class="tdb-two-col tdb-two-col--title-priority">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Product name</label>
                          <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="alt.name" (ngModelChange)="emitChange()" placeholder="e.g. Insomnia or Acklet tool" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Pricing tag (optional)</label>
                          <tdb-combobox
                            [options]="pricingTagOptions"
                            [value]="alt.pricingLabel || ''"
                            (willMutate)="emitWillMutate()"
                            (valueChange)="alt.pricingLabel = $event; emitChange()"
                            placeholder="Select or type (e.g. Free, Freemium, Premium)..."
                            ariaLabel="Pricing tag"
                            [allowCustom]="true"
                          />
                        </div>
                      </div>
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Website or Acklet link (optional)</label>
                          <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="alt.url" (ngModelChange)="emitChange()" placeholder="https://... or /tools/..." />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Category tag (optional)</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="alt.categoryName" (ngModelChange)="emitChange()" placeholder="e.g. Developer Tools, Formatters" />
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Comparison summary</label>
                        <input type="text" class="tdb-field-input" [(ngModel)]="alt.description" (ngModelChange)="emitChange()" placeholder="Explain how it differs from or complements this tool..." />
                      </div>
                    </div>
                  }
                </div>
              }
            </div>

            <div class="tdb-alt-toolbar">
              <div class="tdb-alt-toolbar__row">
                <div class="docs-search-input-box tdb-alt-toolbar__search">
                  <span class="docs-search-input-box__icon">
                    <tdb-icon name="search" [size]="14" />
                  </span>
                  <input
                    type="text"
                    class="docs-search-input-box__input"
                    [ngModel]="altSearchQuery()"
                    (ngModelChange)="onAltSearchChange($event)"
                    (focus)="onAltSearchFocus()"
                    (keydown.escape)="closeAltSuggestions()"
                    placeholder="Search Acklet tools collection to add..."
                    aria-label="Search Acklet tools collection for alternatives"
                  />
                  @if (altSearchQuery().trim()) {
                    <button
                      type="button"
                      class="tdb-search-clear"
                      (click)="clearAltSearch(); $event.stopPropagation()"
                      aria-label="Clear tool search"
                    >
                      <tdb-icon name="x" [size]="12" />
                    </button>
                  }
                </div>
                <button
                  type="button"
                  class="tdb-add-item-btn tdb-alt-toolbar__add-btn"
                  (click)="addAlternative()"
                >
                  <tdb-icon name="plus" [size]="14" />
                  <span>Add Alternative</span>
                </button>
              </div>

              @if (altSuggestionsOpen() || altSuggestionsClosing()) {
                <div
                  class="tdb-alt-suggestions"
                  [class.tdb-alt-suggestions--closing]="altSuggestionsClosing()"
                  role="listbox"
                  aria-label="Tools from Acklet collection"
                >
                  <div class="tdb-alt-suggestions__head">
                    <span>Acklet Tools Collection</span>
                    @if (altSearchLoading()) {
                      <span class="tdb-alt-suggestions__status">Searching...</span>
                    }
                  </div>
                  @let catalogMatches = filteredCatalogAlternativeTools();
                  @if (catalogMatches.length === 0 && !altSearchLoading()) {
                    <div class="tdb-alt-suggestions__empty">
                      <span>No matching tools in your Acklet collection.</span>
                      @if (altSearchQuery().trim()) {
                        <button type="button" class="tdb-link-btn" (click)="addCustomAlternativeFromQuery()">
                          + Add "{{ altSearchQuery().trim() }}" as custom alternative
                        </button>
                      }
                    </div>
                  } @else {
                    <div class="tdb-alt-suggestions__list">
                      @for (tool of catalogMatches; track tool.id) {
                        @let alreadyAdded = hasAlternativeTool(tool);
                        <button
                          type="button"
                          class="tdb-alt-suggestion-row"
                          [class.tdb-alt-suggestion-row--added]="alreadyAdded"
                          [disabled]="alreadyAdded"
                          (click)="selectCatalogAlternative(tool)"
                        >
                          @if (tool.logoUrl && isSafeUrl(tool.logoUrl) && !isBrokenImage('cat-' + tool.id)) {
                            <img
                              [src]="tool.logoUrl"
                              [alt]="tool.name + ' logo'"
                              class="tdb-alt-logo-thumb tdb-alt-logo-thumb--sm"
                              (error)="markBrokenImage('cat-' + tool.id)"
                            />
                          } @else {
                            <span class="tdb-alt-logo-thumb tdb-alt-logo-thumb--sm tdb-alt-logo-thumb--monogram" aria-hidden="true">
                              {{ (tool.name || 'T').charAt(0).toUpperCase() }}
                            </span>
                          }
                          <div class="tdb-alt-suggestion-row__copy">
                            <div class="tdb-alt-suggestion-row__top">
                              <strong>{{ tool.name }}</strong>
                              <span class="tdb-subcard__pill tdb-subcard__pill--accent">Acklet Tool</span>
                              @if (tool.categoryName || tool.category?.name) {
                                <span class="tdb-subcard__pill">{{ tool.categoryName || tool.category?.name }}</span>
                              }
                              @if (tool.pricingType || tool.isOpenSource) {
                                <span class="tdb-subcard__pill">{{ formatCatalogPricing(tool.pricingType, tool.isOpenSource) }}</span>
                              }
                            </div>
                            @if (tool.tagline || tool.description) {
                              <p class="tdb-subcard__excerpt tdb-subcard__excerpt--inline">{{ tool.tagline || tool.description }}</p>
                            }
                          </div>
                          <span class="tdb-alt-suggestion-row__cta">
                            @if (alreadyAdded) {
                              <tdb-icon name="check" [size]="12" />
                              <span>Added</span>
                            } @else {
                              <tdb-icon name="plus" [size]="12" />
                              <span>Select</span>
                            }
                          </span>
                        </button>
                      }
                    </div>
                    @if (altSearchQuery().trim()) {
                      <button type="button" class="tdb-alt-suggestions__custom" (click)="addCustomAlternativeFromQuery()">
                        <tdb-icon name="plus" [size]="13" />
                        <span>Add custom tool "{{ altSearchQuery().trim() }}"</span>
                      </button>
                    }
                  }
                </div>
              }
            </div>
          }

          <!-- 12. COMPARISON TABLE -->
          @else if (section.type === 'comparison_table') {
            <div class="tdb-inline-bar">
              <span class="tdb-field-label">Columns (Tools / Plans)</span>
              <div class="tdb-pill-group">
                @if ((section.comparisonRows?.length || 0) >= 2) {
                  <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.comparisonRows!))">
                    {{ areAllSubItemsOpen(subItemIds(section.comparisonRows!)) ? 'Compact rows' : 'Expand rows' }} ({{ section.comparisonRows!.length }})
                  </button>
                }
                <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addComparisonColumn()">
                  <tdb-icon name="plus" [size]="13" />
                  <span>Add Column</span>
                </button>
              </div>
            </div>
            <div class="tdb-pill-group">
              @for (col of (section.comparisonColumns || []); track $index; let ci = $index) {
                <div class="tdb-col-chip">
                  <input
                    type="text"
                    class="tdb-field-input tdb-input--sm"
                    [ngModel]="section.comparisonColumns![ci]"
                    (ngModelChange)="section.comparisonColumns![ci] = $event; emitChange()"
                    placeholder="Column name"
                  />
                  @if ((section.comparisonColumns?.length || 0) > 1) {
                    <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeComparisonColumn(ci, $event)" aria-label="Remove column">
                      <tdb-icon name="x" [size]="13" />
                      <docs-tooltip text="Remove column" />
                    </button>
                  }
                </div>
              }
            </div>

            <div class="tdb-item-stack">
              @for (row of (section.comparisonRows || []); track row.id; let ri = $index) {
                @let open = isSubItemOpen(row.id, ri, !(row.attribute.trim() || row.values.some(v => v.trim())), section.comparisonRows?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    @if (!open) {
                      <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(row.id, open)" [attr.aria-expanded]="open">
                        <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron tdb-chevron--rotated" />
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ row.attribute.trim() || ('Attribute ' + (ri + 1)) }}</strong>
                          </div>
                          @if (comparisonRowSummary(row); as rowSummary) {
                            <p class="tdb-subcard__excerpt">{{ rowSummary }}</p>
                          }
                        </div>
                      </button>
                    } @else {
                      <div class="tdb-subcard__summary-row">
                        <button type="button" class="tdb-action-icon-btn" (click)="toggleSubItem(row.id, open)" aria-label="Collapse row">
                          <tdb-icon name="chevron-down" [size]="14" />
                        </button>
                        <input
                          type="text"
                          class="tdb-field-input tdb-field-input--title"
                          [(ngModel)]="row.attribute"
                          (ngModelChange)="emitChange()"
                          placeholder="Comparison attribute (e.g. Offline support, Max upload)"
                        />
                      </div>
                    }
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.comparisonRows!, ri, -1, $event)" [disabled]="ri === 0" aria-label="Move row up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.comparisonRows!, ri, 1, $event)" [disabled]="ri === (section.comparisonRows?.length || 0) - 1" aria-label="Move row down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.comparisonRows!, ri, $event)" aria-label="Remove comparison row">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove row" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-two-col">
                      @for (col of (section.comparisonColumns || []); track $index; let ci = $index) {
                        <input
                          type="text"
                          class="tdb-field-input tdb-input--sm"
                          [ngModel]="row.values[ci]"
                          (ngModelChange)="row.values[ci] = $event; emitChange()"
                          [placeholder]="(col || 'Column') + ' value (blank = Not specified)'"
                        />
                      }
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addComparisonRow()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Comparison Row</span>
            </button>
          }

          <!-- 13. FAQ -->
          @else if (section.type === 'faq') {
            @if ((section.faqs?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.faqs!.length }} questions</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.faqs!))">
                  {{ areAllSubItemsOpen(subItemIds(section.faqs!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (item of (section.faqs || []); track item.id; let fqi = $index) {
                @let open = isSubItemOpen(item.id, fqi, !(item.question.trim() || item.answer.trim()), section.faqs?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(item.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <span class="tdb-subcard__step-num">Q{{ fqi + 1 }}</span>
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ item.question.trim() || ('Question ' + (fqi + 1)) }}</strong>
                          </div>
                          @if (item.answer.trim()) {
                            <p class="tdb-subcard__excerpt">{{ item.answer }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Question {{ fqi + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.faqs!, fqi, -1, $event)" [disabled]="fqi === 0" aria-label="Move question up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.faqs!, fqi, 1, $event)" [disabled]="fqi === (section.faqs?.length || 0) - 1" aria-label="Move question down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.faqs!, fqi, $event)" aria-label="Remove question">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove question" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Question</label>
                        <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="item.question" (ngModelChange)="emitChange()" placeholder="e.g. Does this store my uploaded files?" />
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Answer</label>
                        <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="item.answer" (ngModelChange)="emitChange()" placeholder="Clear, helpful answer..."></textarea>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addFaq()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add FAQ Item</span>
            </button>
          }

          <!-- 14. CALL TO ACTION -->
          @else if (section.type === 'cta') {
            <div class="tdb-field-group">
              <label class="tdb-field-label">Banner Headline</label>
              <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="section.ctaHeadline" (ngModelChange)="emitChange()" placeholder="e.g. Ready to inspect payloads faster?" />
            </div>
            <div class="tdb-field-group">
              <label class="tdb-field-label">Supporting Text</label>
              <input type="text" class="tdb-field-input" [(ngModel)]="section.ctaDescription" (ngModelChange)="emitChange()" placeholder="Add a short encouraging line above the action buttons." />
            </div>
            <div class="tdb-subcard">
              <div class="tdb-inline-bar">
                <span class="tdb-subcard__label">Primary Action Button</span>
                <div class="tdb-pill-group">
                  @if (launchUrl) {
                    <button type="button" class="tdb-link-btn" (click)="emitWillMutate(); section.ctaPrimaryLabel = 'Launch Tool'; section.ctaPrimaryUrl = launchUrl; emitChange()">Use Launch URL</button>
                  }
                  @if (websiteUrl) {
                    <button type="button" class="tdb-link-btn" (click)="emitWillMutate(); section.ctaPrimaryLabel = 'Visit Official Website'; section.ctaPrimaryUrl = websiteUrl; emitChange()">Use Website URL</button>
                  }
                </div>
              </div>
              <div class="tdb-two-col">
                <div class="tdb-field-group">
                  <label class="tdb-field-label">Button label</label>
                  <input type="text" class="tdb-field-input" [(ngModel)]="section.ctaPrimaryLabel" (ngModelChange)="emitChange()" placeholder="e.g. Visit Official Website" />
                </div>
                <div class="tdb-field-group">
                  <label class="tdb-field-label">Destination URL</label>
                  <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="section.ctaPrimaryUrl" (ngModelChange)="emitChange()" placeholder="https://..." />
                </div>
              </div>
              @if (section.ctaPrimaryUrl?.trim() && !isSafeUrl(section.ctaPrimaryUrl)) {
                <p class="tdb-field-error">Primary button URL must start with http:// or https://.</p>
              }
              <div class="tdb-field-group">
                <label class="tdb-field-label">Button style</label>
                <div class="tdb-segmented">
                  <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="(section.ctaPrimaryStyle || 'primary') === 'primary'" (click)="emitWillMutate(); section.ctaPrimaryStyle = 'primary'; emitChange()">Primary</button>
                  <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="section.ctaPrimaryStyle === 'secondary'" (click)="emitWillMutate(); section.ctaPrimaryStyle = 'secondary'; emitChange()">Secondary</button>
                  <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="section.ctaPrimaryStyle === 'outline'" (click)="emitWillMutate(); section.ctaPrimaryStyle = 'outline'; emitChange()">Outline</button>
                </div>
              </div>
            </div>
            <div class="tdb-subcard">
              <span class="tdb-subcard__label">Secondary Action Button (optional)</span>
              <div class="tdb-two-col">
                <div class="tdb-field-group">
                  <label class="tdb-field-label">Button label</label>
                  <input type="text" class="tdb-field-input" [(ngModel)]="section.ctaSecondaryLabel" (ngModelChange)="emitChange()" placeholder="e.g. Read API Reference" />
                </div>
                <div class="tdb-field-group">
                  <label class="tdb-field-label">Destination URL</label>
                  <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="section.ctaSecondaryUrl" (ngModelChange)="emitChange()" placeholder="https://..." />
                </div>
              </div>
            </div>
          }

          <!-- 15. CUSTOM RICH CONTENT BLOCKS -->
          @else if (section.type === 'custom') {
            @if ((section.blocks?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.blocks!.length }} blocks</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.blocks!))">
                  {{ areAllSubItemsOpen(subItemIds(section.blocks!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (blk of (section.blocks || []); track blk.id; let bi = $index) {
                @let open = isSubItemOpen(blk.id, bi, !(blk.text?.trim() || blk.url?.trim() || blk.caption?.trim()), section.blocks?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(blk.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      <span class="docs-badge docs-badge--draft">{{ blk.type }}</span>
                      @if (!open) {
                        <span class="tdb-subcard__excerpt tdb-subcard__excerpt--inline">{{ customBlockSummary(blk) }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      @if (open && (blk.type === 'image' || blk.type === 'diagram') && canUploadMedia()) {
                        <label class="tdb-upload-chip">
                          <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadCustomBlockMedia(blk, 'image', $event)" />
                          <tdb-icon [name]="blk.url ? 'image-sparkles' : 'upload'" [size]="13" />
                          <span>{{ blk.url ? 'Replace Image' : 'Upload Image' }}</span>
                          <docs-tooltip text="Upload image file" />
                        </label>
                      } @else if (open && blk.type === 'video' && canUploadMedia()) {
                        <label class="tdb-upload-chip">
                          <input type="file" accept="video/mp4,video/webm" class="tdb-visually-hidden" (change)="onUploadCustomBlockMedia(blk, 'video', $event)" />
                          <tdb-icon name="video" [size]="12" />
                          <span>{{ blk.url ? 'Replace Video' : 'Upload Video' }}</span>
                          <docs-tooltip text="Upload MP4 or WebM file" />
                        </label>
                      }
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.blocks!, bi, -1, $event)" [disabled]="bi === 0" aria-label="Move block up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.blocks!, bi, 1, $event)" [disabled]="bi === (section.blocks?.length || 0) - 1" aria-label="Move block down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.blocks!, bi, $event)" aria-label="Remove block">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove block" />
                      </button>
                    </div>
                  </div>

                  @if (open) {
                    @if (blk.type === 'paragraph' || blk.type === 'heading1' || blk.type === 'heading2' || blk.type === 'quote' || blk.type === 'callout') {
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Content</label>
                        <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="blk.text" (ngModelChange)="emitChange()" placeholder="Enter text content..."></textarea>
                      </div>
                    } @else if (blk.type === 'code') {
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Language</label>
                        <tdb-combobox
                          [options]="snippetLanguageOptions"
                          [value]="blk.codeLanguage || ''"
                          (willMutate)="emitWillMutate()"
                          (valueChange)="blk.codeLanguage = $event; emitChange()"
                          [compact]="true"
                          [mono]="true"
                          placeholder="Select or type language (e.g. json, ts, bash)"
                          ariaLabel="Code block language"
                        />
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Code snippet</label>
                        <textarea class="tdb-field-textarea tdb-mono" rows="4" [(ngModel)]="blk.text" (ngModelChange)="emitChange()" placeholder="Paste or type code snippet..."></textarea>
                      </div>
                    } @else if (blk.type === 'image' || blk.type === 'diagram') {
                      @if (blk.url?.trim() && isInternalMediaPath(blk.url)) {
                        <div class="tdb-media-attach">
                          @if (!isBrokenImage(blk.id)) {
                            <button
                              type="button"
                              class="tdb-thumb-preview-btn"
                              (click)="openImagePreview(blk.url, blk.alt || (blk.type === 'diagram' ? 'Diagram preview' : 'Image preview'), blk.caption)"
                              aria-label="Preview image"
                            >
                              <img [src]="blk.url" [alt]="blk.alt || 'Attached image'" class="tdb-shot-thumb tdb-shot-thumb--sm" (error)="markBrokenImage(blk.id)" />
                              <span class="tdb-thumb-preview-btn__overlay" aria-hidden="true">
                                <tdb-icon name="maximize-2" [size]="12" />
                              </span>
                            </button>
                          } @else if (canUploadMedia()) {
                            <label class="tdb-shot-placeholder tdb-shot-placeholder--sm tdb-shot-placeholder--clickable" title="Click to upload image">
                              <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadCustomBlockMedia(blk, 'image', $event)" />
                              <tdb-icon name="upload" [size]="13" />
                            </label>
                          }
                          <div class="tdb-media-attach__meta">
                            <div class="tdb-media-badge-row">
                              <span class="tdb-media-badge">
                                <tdb-icon name="image" [size]="13" />
                                <span>{{ blk.type === 'diagram' ? 'Diagram attached' : 'Image attached' }}</span>
                              </span>
                              <div class="tdb-pill-group">
                                @if (!isBrokenImage(blk.id)) {
                                  <button type="button" class="tdb-subtle-btn" (click)="openImagePreview(blk.url, blk.alt || 'Image preview', blk.caption)">
                                    <tdb-icon name="eye" [size]="12" />
                                    <span>Preview</span>
                                  </button>
                                }
                                <button type="button" class="tdb-subtle-btn" (click)="emitWillMutate(); blk.url = ''; emitChange()">Use external URL</button>
                              </div>
                            </div>
                          </div>
                        </div>
                      } @else {
                        @if (canUploadMedia() && !blk.url?.trim()) {
                          <label class="tdb-upload-drop-tile">
                            <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadCustomBlockMedia(blk, 'image', $event)" />
                            <tdb-icon name="upload" [size]="14" />
                            <span>{{ blk.type === 'diagram' ? 'Click to upload diagram image' : 'Click to upload image' }}</span>
                          </label>
                        }
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">{{ blk.type === 'diagram' ? 'Diagram image URL' : 'Image URL' }}</label>
                          <div class="tdb-input-with-action">
                            <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="blk.url" (ngModelChange)="resetBrokenImage(blk.id); emitChange()" placeholder="Paste image link (https://...) or upload above" />
                            @if (blk.url?.trim() && isSafeUrl(blk.url)) {
                              <button type="button" class="tdb-subtle-btn" (click)="openImagePreview(blk.url, blk.alt || 'Image preview', blk.caption)">
                                <tdb-icon name="eye" [size]="12" />
                                <span>Preview</span>
                              </button>
                            }
                          </div>
                        </div>
                      }
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Alt text (accessibility) *</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="blk.alt" (ngModelChange)="emitChange()" placeholder="Describe what appears" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Caption (optional)</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="blk.caption" (ngModelChange)="emitChange()" placeholder="Shown beneath visual" />
                        </div>
                      </div>
                    } @else if (blk.type === 'video') {
                      @if (blk.url?.trim() && isInternalMediaPath(blk.url)) {
                        <div class="tdb-media-attach tdb-media-attach--video">
                          <div class="tdb-video-stage">
                            <video controls preload="metadata" class="tdb-video-stage__player" [src]="blk.url"></video>
                          </div>
                          <div class="tdb-media-attach__meta">
                            <div class="tdb-media-badge-row">
                              <span class="tdb-media-badge">
                                <tdb-icon name="video" [size]="13" />
                                <span>Uploaded video attached</span>
                              </span>
                              <div class="tdb-pill-group">
                                <button type="button" class="tdb-subtle-btn" (click)="openVideoPreview(blk.url, 'Video preview', blk.caption)">
                                  <tdb-icon name="eye" [size]="12" />
                                  <span>Preview</span>
                                </button>
                                <button type="button" class="tdb-subtle-btn" (click)="emitWillMutate(); blk.url = ''; emitChange()">Use external URL</button>
                              </div>
                            </div>
                          </div>
                        </div>
                      } @else {
                        @if (canUploadMedia() && !blk.url?.trim()) {
                          <label class="tdb-upload-drop-tile">
                            <input type="file" accept="video/mp4,video/webm" class="tdb-visually-hidden" (change)="onUploadCustomBlockMedia(blk, 'video', $event)" />
                            <tdb-icon name="video" [size]="14" />
                            <span>Click to upload MP4 or WebM video</span>
                          </label>
                        }
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Video URL (YouTube, Vimeo, or MP4)</label>
                          <div class="tdb-input-with-action">
                            <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="blk.url" (ngModelChange)="onCustomVideoUrlChange(blk); emitChange()" placeholder="YouTube, Vimeo, or MP4 URL (or upload above)" />
                            @if (blk.url?.trim() && isValidVideoUrl(blk.url)) {
                              <button type="button" class="tdb-subtle-btn" (click)="openVideoPreview(blk.url, 'Video preview', blk.caption)">
                                <tdb-icon name="play" [size]="12" />
                                <span>Play Preview</span>
                              </button>
                            }
                          </div>
                        </div>
                      }
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Caption (optional)</label>
                        <input type="text" class="tdb-field-input" [(ngModel)]="blk.caption" (ngModelChange)="emitChange()" placeholder="Short caption beneath video" />
                      </div>
                    } @else if (blk.type === 'link_card' || blk.type === 'button_cta') {
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Label</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="blk.linkTitle" (ngModelChange)="blk.text = $event; emitChange()" placeholder="Link or button text" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Destination URL</label>
                          <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="blk.url" (ngModelChange)="emitChange()" placeholder="https://..." />
                        </div>
                      </div>
                    } @else if (blk.type === 'presentation' || blk.type === 'embed') {
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Embed URL</label>
                        <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="blk.url" (ngModelChange)="emitChange()" placeholder="Presentation or embed URL (https://...)" />
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Title or caption (optional)</label>
                        <input type="text" class="tdb-field-input" [(ngModel)]="blk.caption" (ngModelChange)="emitChange()" placeholder="Short description" />
                      </div>
                    } @else if (blk.type === 'table') {
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Table cells (separate columns with |)</label>
                        <textarea
                          class="tdb-field-textarea tdb-mono"
                          rows="3"
                          [ngModel]="formatTableCsv(blk)"
                          (ngModelChange)="updateTableFromCsv(blk, $event); emitChange()"
                          placeholder="Column 1 | Column 2&#10;Value A | Value B"
                        ></textarea>
                      </div>
                    }
                  }
                </div>
              }
            </div>

            <div class="tdb-pill-group">
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('paragraph')"><tdb-icon name="plus" [size]="12" /><span>Text</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('heading2')"><tdb-icon name="plus" [size]="12" /><span>Subheading</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('code')"><tdb-icon name="code" [size]="12" /><span>Code</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('image')"><tdb-icon name="image" [size]="12" /><span>Image</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('video')"><tdb-icon name="video" [size]="12" /><span>Video</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('callout')"><tdb-icon name="info" [size]="12" /><span>Callout</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('table')"><tdb-icon name="layout-grid" [size]="12" /><span>Table</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('diagram')"><tdb-icon name="layers" [size]="12" /><span>Diagram</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('link_card')"><tdb-icon name="link" [size]="12" /><span>Link Card</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('button_cta')"><tdb-icon name="arrow-up-right" [size]="12" /><span>Button</span></button>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addCustomBlock('presentation')"><tdb-icon name="paperclip" [size]="12" /><span>Slides Embed</span></button>
            </div>
          }

          <!-- 16. SYSTEM REQUIREMENTS & COMPATIBILITY -->
          @else if (section.type === 'requirements') {
            @if ((section.requirements?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.requirements!.length }} requirements</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.requirements!))">
                  {{ areAllSubItemsOpen(subItemIds(section.requirements!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (req of (section.requirements || []); track req.id; let rqi = $index) {
                @let open = isSubItemOpen(req.id, rqi, !(req.label.trim() || req.value.trim()), section.requirements?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(req.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ req.label.trim() || ('Requirement ' + (rqi + 1)) }}</strong>
                            <span class="tdb-subcard__pill">{{ requirementLevelLabel(req.level) }}</span>
                          </div>
                          @if (req.value.trim()) {
                            <p class="tdb-subcard__excerpt">{{ req.value }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Requirement {{ rqi + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.requirements!, rqi, -1, $event)" [disabled]="rqi === 0" aria-label="Move requirement up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.requirements!, rqi, 1, $event)" [disabled]="rqi === (section.requirements?.length || 0) - 1" aria-label="Move requirement down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.requirements!, rqi, $event)" aria-label="Remove requirement">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove requirement" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Environment or spec</label>
                          <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="req.label" (ngModelChange)="emitChange()" placeholder="e.g. Browser, Node.js runtime, Memory" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Level</label>
                          <div class="tdb-segmented tdb-segmented--full">
                            <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="!req.level || req.level === 'required'" (click)="emitWillMutate(); req.level = 'required'; emitChange()">Required</button>
                            <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="req.level === 'recommended'" (click)="emitWillMutate(); req.level = 'recommended'; emitChange()">Recommended</button>
                            <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="req.level === 'optional'" (click)="emitWillMutate(); req.level = 'optional'; emitChange()">Optional</button>
                          </div>
                        </div>
                      </div>
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Minimum or supported value</label>
                          <input type="text" class="tdb-field-input tdb-mono" [(ngModel)]="req.value" (ngModelChange)="emitChange()" placeholder="e.g. Chrome 115+, Node 20 LTS, 4 GB RAM" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Compatibility note (optional)</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="req.note" (ngModelChange)="emitChange()" placeholder="e.g. Works offline after initial load" />
                        </div>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addRequirement()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Requirement</span>
            </button>
          }

          <!-- 17. INTEGRATIONS & ECOSYSTEM -->
          @else if (section.type === 'integrations') {
            @if ((section.integrations?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.integrations!.length }} integrations</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.integrations!))">
                  {{ areAllSubItemsOpen(subItemIds(section.integrations!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (intg of (section.integrations || []); track intg.id; let ii = $index) {
                @let open = isSubItemOpen(intg.id, ii, !(intg.name.trim() || intg.description?.trim()), section.integrations?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(intg.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ intg.name.trim() || ('Integration ' + (ii + 1)) }}</strong>
                            <span class="tdb-subcard__pill">{{ integrationKindLabel(intg.kind) }}</span>
                          </div>
                          @if (intg.description?.trim()) {
                            <p class="tdb-subcard__excerpt">{{ intg.description }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Integration {{ ii + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.integrations!, ii, -1, $event)" [disabled]="ii === 0" aria-label="Move integration up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.integrations!, ii, 1, $event)" [disabled]="ii === (section.integrations?.length || 0) - 1" aria-label="Move integration down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.integrations!, ii, $event)" aria-label="Remove integration">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove integration" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Platform, service, or format</label>
                          <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="intg.name" (ngModelChange)="emitChange()" placeholder="e.g. GitHub Actions, REST API, CSV / JSON" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Connection type</label>
                          <tdb-select
                            [options]="connectionTypeOptions"
                            [value]="intg.kind || 'native'"
                            (valueChange)="emitWillMutate(); intg.kind = $any($event); emitChange()"
                            ariaLabel="Connection type"
                          />
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">How it works with this tool</label>
                        <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="intg.description" (ngModelChange)="emitChange()" placeholder="Describe what syncs, triggers, or exports cleanly..."></textarea>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Setup or API docs URL (optional)</label>
                        <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="intg.url" (ngModelChange)="emitChange()" placeholder="https://..." />
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addIntegration()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Integration</span>
            </button>
          }

          <!-- 18. SHORTCUTS & QUICK COMMANDS -->
          @else if (section.type === 'shortcuts') {
            @if ((section.shortcuts?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.shortcuts!.length }} shortcuts</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.shortcuts!))">
                  {{ areAllSubItemsOpen(subItemIds(section.shortcuts!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (sc of (section.shortcuts || []); track sc.id; let sci = $index) {
                @let open = isSubItemOpen(sc.id, sci, !(sc.keys.trim() || sc.action.trim()), section.shortcuts?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(sc.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title tdb-mono">{{ sc.keys.trim() || ('Shortcut ' + (sci + 1)) }}</strong>
                            @if (sc.context?.trim()) {
                              <span class="tdb-subcard__pill">{{ sc.context }}</span>
                            }
                          </div>
                          @if (sc.action.trim()) {
                            <p class="tdb-subcard__excerpt">{{ sc.action }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Shortcut {{ sci + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.shortcuts!, sci, -1, $event)" [disabled]="sci === 0" aria-label="Move shortcut up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.shortcuts!, sci, 1, $event)" [disabled]="sci === (section.shortcuts?.length || 0) - 1" aria-label="Move shortcut down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.shortcuts!, sci, $event)" aria-label="Remove shortcut">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove shortcut" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Keys or quick command</label>
                          <input type="text" class="tdb-field-input tdb-mono" [(ngModel)]="sc.keys" (ngModelChange)="emitChange()" placeholder="e.g. Ctrl + K, Cmd + Enter, --watch" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Context / scope (optional)</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="sc.context" (ngModelChange)="emitChange()" placeholder="e.g. Global, Editor, CLI" />
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Action performed</label>
                        <input type="text" class="tdb-field-input" [(ngModel)]="sc.action" (ngModelChange)="emitChange()" placeholder="e.g. Open command palette and jump to any section" />
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addShortcut()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Shortcut</span>
            </button>
          }

          <!-- 19. TROUBLESHOOTING & COMMON FIXES -->
          @else if (section.type === 'troubleshooting') {
            @if ((section.troubleshooting?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.troubleshooting!.length }} issues</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.troubleshooting!))">
                  {{ areAllSubItemsOpen(subItemIds(section.troubleshooting!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (tb of (section.troubleshooting || []); track tb.id; let tbi = $index) {
                @let open = isSubItemOpen(tb.id, tbi, !(tb.issue.trim() || tb.solution.trim()), section.troubleshooting?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(tb.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ tb.issue.trim() || ('Issue ' + (tbi + 1)) }}</strong>
                            @if (tb.code?.trim()) {
                              <span class="tdb-subcard__pill">Has snippet</span>
                            }
                          </div>
                          @if (tb.solution.trim()) {
                            <p class="tdb-subcard__excerpt">{{ tb.solution }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Issue {{ tbi + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.troubleshooting!, tbi, -1, $event)" [disabled]="tbi === 0" aria-label="Move issue up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.troubleshooting!, tbi, 1, $event)" [disabled]="tbi === (section.troubleshooting?.length || 0) - 1" aria-label="Move issue down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.troubleshooting!, tbi, $event)" aria-label="Remove issue">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove issue" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Error or symptom</label>
                          <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="tb.issue" (ngModelChange)="emitChange()" placeholder="e.g. Export times out on files over 50 MB" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Likely cause (optional)</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="tb.cause" (ngModelChange)="emitChange()" placeholder="e.g. Main-thread memory limit reached" />
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Recommended fix</label>
                        <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="tb.solution" (ngModelChange)="emitChange()" placeholder="Explain step-by-step how to resolve or work around it..."></textarea>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Fix command or setting (optional)</label>
                        <input type="text" class="tdb-field-input tdb-mono" [(ngModel)]="tb.code" (ngModelChange)="emitChange()" placeholder="e.g. tool --stream --chunk-size=1024" />
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addTroubleshooting()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Troubleshooting Item</span>
            </button>
          }

          <!-- 20. SECURITY & DATA PRIVACY -->
          @else if (section.type === 'security') {
            @if ((section.securityItems?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.securityItems!.length }} guarantees</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.securityItems!))">
                  {{ areAllSubItemsOpen(subItemIds(section.securityItems!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (secItem of (section.securityItems || []); track secItem.id; let sii = $index) {
                @let open = isSubItemOpen(secItem.id, sii, !(secItem.title.trim() || secItem.detail.trim()), section.securityItems?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(secItem.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title">{{ secItem.title.trim() || ('Control ' + (sii + 1)) }}</strong>
                            @if (secItem.badge?.trim()) {
                              <span class="tdb-subcard__pill">{{ secItem.badge }}</span>
                            }
                          </div>
                          @if (secItem.detail.trim()) {
                            <p class="tdb-subcard__excerpt">{{ secItem.detail }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Control {{ sii + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.securityItems!, sii, -1, $event)" [disabled]="sii === 0" aria-label="Move security control up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.securityItems!, sii, 1, $event)" [disabled]="sii === (section.securityItems?.length || 0) - 1" aria-label="Move security control down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.securityItems!, sii, $event)" aria-label="Remove security control">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove control" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-two-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Security or privacy control</label>
                          <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="secItem.title" (ngModelChange)="emitChange()" placeholder="e.g. Data Processing, Payload Retention" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Status badge (optional)</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="secItem.badge" (ngModelChange)="emitChange()" placeholder="e.g. 100% Client-Side, AES-256, SOC 2" />
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">How data is protected</label>
                        <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="secItem.detail" (ngModelChange)="emitChange()" placeholder="Explain encryption, storage location, retention, or telemetry behavior..."></textarea>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Policy or audit link (optional)</label>
                        <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="secItem.url" (ngModelChange)="emitChange()" placeholder="https://..." />
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addSecurityItem()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Security Control</span>
            </button>
          }

          <!-- 21. CHANGELOG & RELEASES -->
          @else if (section.type === 'changelog') {
            @if ((section.releases?.length || 0) >= 2) {
              <div class="tdb-section-count-bar">
                <span class="tdb-subcard__label">{{ section.releases!.length }} releases</span>
                <button type="button" class="tdb-link-btn" (click)="toggleAllSubItems(subItemIds(section.releases!))">
                  {{ areAllSubItemsOpen(subItemIds(section.releases!)) ? 'Compact all' : 'Expand all' }}
                </button>
              </div>
            }
            <div class="tdb-item-stack">
              @for (rel of (section.releases || []); track rel.id; let rli = $index) {
                @let open = isSubItemOpen(rel.id, rli, !(rel.version.trim() || rel.summary?.trim() || rel.highlights.some(h => h.trim())), section.releases?.length || 1);
                <div class="tdb-subcard" [class.tdb-subcard--compact]="!open">
                  <div class="tdb-subcard__head">
                    <button type="button" class="tdb-subcard__summary" (click)="toggleSubItem(rel.id, open)" [attr.aria-expanded]="open">
                      <tdb-icon name="chevron-down" [size]="14" class="tdb-subcard__chevron" [class.tdb-chevron--rotated]="!open" />
                      @if (!open) {
                        <div class="tdb-subcard__summary-copy">
                          <div class="tdb-subcard__summary-top">
                            <strong class="tdb-subcard__summary-title tdb-mono">{{ rel.version.trim() || ('Release ' + (rli + 1)) }}</strong>
                            <span class="tdb-subcard__pill">{{ releaseKindLabel(rel.kind) }}</span>
                            @if (rel.date?.trim()) {
                              <span class="tdb-subcard__pill">{{ rel.date }}</span>
                            }
                          </div>
                          @if (rel.summary?.trim()) {
                            <p class="tdb-subcard__excerpt">{{ rel.summary }}</p>
                          }
                        </div>
                      } @else {
                        <span class="tdb-subcard__label">Release {{ rli + 1 }}</span>
                      }
                    </button>
                    <div class="tdb-subcard__actions">
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.releases!, rli, -1, $event)" [disabled]="rli === 0" aria-label="Move release up">
                        <tdb-icon name="chevron-up" [size]="14" />
                        <docs-tooltip text="Move up" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn" (click)="moveArrayItem(section.releases!, rli, 1, $event)" [disabled]="rli === (section.releases?.length || 0) - 1" aria-label="Move release down">
                        <tdb-icon name="chevron-down" [size]="14" />
                        <docs-tooltip text="Move down" />
                      </button>
                      <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="removeArrayItem(section.releases!, rli, $event)" aria-label="Remove release">
                        <tdb-icon name="trash" [size]="13" />
                        <docs-tooltip text="Remove release" />
                      </button>
                    </div>
                  </div>
                  @if (open) {
                    <div class="tdb-subcard__body">
                      <div class="tdb-three-col">
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Version</label>
                          <input type="text" class="tdb-field-input tdb-mono tdb-field-input--title" [(ngModel)]="rel.version" (ngModelChange)="emitChange()" placeholder="e.g. v2.4.0" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Release date (optional)</label>
                          <input type="text" class="tdb-field-input" [(ngModel)]="rel.date" (ngModelChange)="emitChange()" placeholder="e.g. Nov 2026" />
                        </div>
                        <div class="tdb-field-group">
                          <label class="tdb-field-label">Release type</label>
                          <tdb-select
                            [options]="releaseKindOptions"
                            [value]="rel.kind || 'feature'"
                            (valueChange)="emitWillMutate(); rel.kind = $any($event); emitChange()"
                            ariaLabel="Release type"
                          />
                        </div>
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Release summary (optional)</label>
                        <input type="text" class="tdb-field-input" [(ngModel)]="rel.summary" (ngModelChange)="emitChange()" placeholder="One-line summary of the release" />
                      </div>
                      <div class="tdb-field-group">
                        <label class="tdb-field-label">Highlights (one per line)</label>
                        <textarea
                          class="tdb-field-textarea"
                          rows="3"
                          [ngModel]="rel.highlights.join('\n')"
                          (ngModelChange)="rel.highlights = splitLines($event); emitChange()"
                          placeholder="Added streaming export for large datasets&#10;Fixed keyboard focus trap in modal dialogs"
                        ></textarea>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addRelease()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Release</span>
            </button>
          }
        </div>
      }
    </div>

    @if (activeMediaPreview(); as preview) {
      <div
        class="tdb-preview-backdrop"
        (click)="closeMediaPreview()"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="preview.title"
      >
        <div class="tdb-preview-dialog" (click)="$event.stopPropagation()">
          <header class="tdb-preview-dialog__header">
            <h3 class="tdb-preview-dialog__title">{{ preview.title }}</h3>
            <div class="tdb-preview-dialog__actions">
              @if (preview.url && !isInternalMediaPath(preview.url)) {
                <a [href]="preview.url" target="_blank" rel="noopener noreferrer" class="tdb-subtle-btn">
                  <span>Open link</span>
                  <tdb-icon name="arrow-up-right" [size]="12" />
                </a>
              }
              <button type="button" class="docs-icon-button" (click)="closeMediaPreview()" aria-label="Close preview">
                <tdb-icon name="x" [size]="15" />
              </button>
            </div>
          </header>
          <div class="tdb-preview-dialog__stage">
            @if (preview.kind === 'image') {
              <img [src]="preview.url" [alt]="preview.title" class="tdb-preview-dialog__img" />
            } @else if (preview.kind === 'video') {
              <video
                controls
                autoplay
                preload="metadata"
                class="tdb-preview-dialog__video"
                [src]="preview.url"
                [poster]="preview.posterUrl || null"
              ></video>
            } @else if (preview.safeUrl) {
              <iframe
                [src]="preview.safeUrl"
                class="tdb-preview-dialog__iframe"
                [title]="preview.title"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowfullscreen
              ></iframe>
            }
          </div>
          @if (preview.caption?.trim()) {
            <p class="tdb-preview-dialog__caption">{{ preview.caption }}</p>
          }
        </div>
      </div>
    }
  `
})
export class ToolSectionEditorComponent implements OnDestroy {
  @Input({ required: true }) section!: ToolDocSection;
  @Input() index = 0;
  @Input() total = 1;
  @Input() toolSlug = '';
  @Input() isExistingTool = false;
  @Input() docId = '';
  @Input() ensureDocReady?: () => Promise<string | null>;
  @Input() websiteUrl = '';
  @Input() launchUrl = '';

  @Output() changed = new EventEmitter<void>();
  @Output() willMutate = new EventEmitter<void>();
  @Output() willMutateTyping = new EventEmitter<HTMLElement | null>();
  @Output() moveUp = new EventEmitter<void>();
  @Output() moveDown = new EventEmitter<void>();
  @Output() duplicate = new EventEmitter<void>();
  @Output() remove = new EventEmitter<void>();
  @Output() dragHandlePointerDown = new EventEmitter<PointerEvent>();
  @Output() dragHandleKeyDown = new EventEmitter<KeyboardEvent>();

  private readonly toolService = inject(ToolManagementService);
  private readonly docService = inject(DocService);
  private readonly toast = inject(DocsToastService);
  private readonly sanitizer = inject(DomSanitizer, { optional: true });
  private readonly cdr = inject(ChangeDetectorRef, { optional: true });
  private readonly hostEl: ElementRef<HTMLElement> | null = inject(ElementRef, { optional: true });

  readonly connectionTypeOptions: TdbSelectOption[] = [
    { value: 'native', label: 'Native Integration' },
    { value: 'api', label: 'REST / GraphQL API' },
    { value: 'webhook', label: 'Webhook / Events' },
    { value: 'plugin', label: 'Plugin / Extension' },
    { value: 'format', label: 'Import / Export Format' }
  ];

  readonly releaseKindOptions: TdbSelectOption[] = [
    { value: 'feature', label: 'Feature Release' },
    { value: 'major', label: 'Major Release' },
    { value: 'fix', label: 'Bug Fix & Polish' },
    { value: 'breaking', label: 'Breaking Change' }
  ];
  readonly snippetLanguageOptions = SNIPPET_LANGUAGE_OPTIONS;
  readonly pricingTagOptions = PRICING_TAG_OPTIONS;
  readonly limitationCategoryExamples = LIMITATION_CATEGORY_EXAMPLES;
  readonly uploadingMedia = signal<boolean>(false);
  readonly brokenImageMap = signal<Record<string, boolean>>({});
  readonly resolvingUrlMap = signal<Record<string, boolean>>({});
  readonly subItemExpanded = signal<Record<string, boolean>>({});
  readonly limitationQueryMap = signal<Record<string, string>>({});
  readonly inlineVideoPlaying = signal<Record<string, boolean>>({});
  readonly altSearchQuery = signal<string>('');
  readonly altSuggestionsOpen = signal<boolean>(false);
  readonly altSuggestionsClosing = signal<boolean>(false);
  readonly altSearchLoading = signal<boolean>(false);
  readonly catalogToolSuggestions = signal<ToolItem[]>([]);
  readonly lastAddedAltId = signal<string | null>(null);
  readonly lastAddedCatTag = signal<string | null>(null);
  readonly activeMediaPreview = signal<{
    kind: 'image' | 'video' | 'iframe' | 'webpage';
    url: string;
    safeUrl?: SafeResourceUrl | null;
    posterUrl?: string;
    title: string;
    caption?: string;
  } | null>(null);
  private urlResolveTimers: Record<string, ReturnType<typeof setTimeout>> = {};
  private altSearchTimer?: ReturnType<typeof setTimeout>;
  private altCloseTimer?: ReturnType<typeof setTimeout>;
  private catalogToolsLoaded = false;
  private iframeSafeCache = new Map<string, SafeResourceUrl>();

  @HostListener('document:keydown.escape')
  onEscapePreview(): void {
    if (this.activeMediaPreview()) {
      this.closeMediaPreview();
    } else if (this.altSuggestionsOpen()) {
      this.closeAltSuggestionsAnimated();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.altSuggestionsOpen()) return;
    const toolbar = this.hostEl?.nativeElement?.querySelector('.tdb-alt-toolbar');
    if (toolbar && event.target instanceof Node && !toolbar.contains(event.target)) {
      this.closeAltSuggestionsAnimated();
    }
  }

  getLimitationCategories(lim: NonNullable<ToolDocSection['limitations']>[number]): string[] {
    return parseLimitationCategories(lim.category, lim.categories);
  }

  hasLimitationCategory(
    lim: NonNullable<ToolDocSection['limitations']>[number],
    cat: string
  ): boolean {
    const clean = cat.trim().toLowerCase();
    if (!clean) return false;
    return this.getLimitationCategories(lim).some(c => c.toLowerCase() === clean);
  }

  getLimitationCategoryQuery(limId: string): string {
    return this.limitationQueryMap()[limId] || '';
  }

  setLimitationCategoryQuery(limId: string, query: string): void {
    this.limitationQueryMap.update(prev => ({ ...prev, [limId]: query }));
  }

  filteredLimitationCategories(query?: string): string[] {
    const q = (query || '').trim().toLowerCase();
    if (!q) return [...this.limitationCategoryExamples];
    const prefix: string[] = [];
    const contains: string[] = [];
    for (const cat of this.limitationCategoryExamples) {
      const lower = cat.toLowerCase();
      if (lower.startsWith(q)) prefix.push(cat);
      else if (lower.includes(q)) contains.push(cat);
    }
    return [...prefix, ...contains];
  }

  isCustomLimitationCategory(query?: string): boolean {
    const q = (query || '').trim();
    if (!q) return false;
    const lower = q.toLowerCase();
    return !this.limitationCategoryExamples.some(c => c.toLowerCase() === lower);
  }

  private setLimitationCategoriesList(
    lim: NonNullable<ToolDocSection['limitations']>[number],
    list: string[]
  ): void {
    const normalized = parseLimitationCategories(undefined, list);
    lim.categories = normalized;
    lim.category = normalized.join(', ');
  }

  addLimitationCategory(
    lim: NonNullable<ToolDocSection['limitations']>[number],
    cat: string,
    clearQuery = false
  ): void {
    const clean = cat.trim();
    if (!clean) return;
    if (!this.hasLimitationCategory(lim, clean)) {
      this.emitWillMutate();
      this.setLimitationCategoriesList(lim, [...this.getLimitationCategories(lim), clean]);
      this.emitChange();
      // Animate the new badge
      const tagKey = `${lim.id}:${clean}`;
      this.lastAddedCatTag.set(tagKey);
      setTimeout(() => { if (this.lastAddedCatTag() === tagKey) this.lastAddedCatTag.set(null); }, 300);
    }
    // Always clear the query when adding (whether from suggestion click or keydown)
    this.setLimitationCategoryQuery(lim.id, '');
  }

  removeLimitationCategory(
    lim: NonNullable<ToolDocSection['limitations']>[number],
    cat: string,
    event?: Event
  ): void {
    event?.stopPropagation();
    const target = cat.trim().toLowerCase();
    const current = this.getLimitationCategories(lim);
    const next = current.filter(c => c.toLowerCase() !== target);
    if (next.length === current.length) return;
    this.emitWillMutate();
    this.setLimitationCategoriesList(lim, next);
    this.emitChange();
  }

  toggleLimitationCategory(
    lim: NonNullable<ToolDocSection['limitations']>[number],
    cat: string
  ): void {
    if (this.hasLimitationCategory(lim, cat)) {
      this.removeLimitationCategory(lim, cat);
    } else {
      // Clear query and add with entering animation
      this.setLimitationCategoryQuery(lim.id, '');
      this.addLimitationCategory(lim, cat, false);
    }
  }

  onLimitationCategoryKeyDown(
    lim: NonNullable<ToolDocSection['limitations']>[number],
    event: KeyboardEvent
  ): void {
    const query = this.getLimitationCategoryQuery(lim.id).trim();
    if ((event.key === 'Enter' || event.key === ',') && query) {
      event.preventDefault();
      event.stopPropagation();
      const filtered = this.filteredLimitationCategories(query);
      const exactExample = filtered.find(c => c.toLowerCase() === query.toLowerCase());
      const valueToAdd = exactExample || (this.isCustomLimitationCategory(query) ? query : filtered[0] || query);
      this.addLimitationCategory(lim, valueToAdd, true);
    } else if (event.key === 'Backspace' && !this.getLimitationCategoryQuery(lim.id)) {
      const current = this.getLimitationCategories(lim);
      if (current.length > 0) {
        event.preventDefault();
        this.removeLimitationCategory(lim, current[current.length - 1]);
      }
    }
  }

  getVideoEmbed(url?: string): { kind: 'iframe' | 'video'; safeUrl: SafeResourceUrl } | null {
    const clean = (url || '').trim();
    if (!clean || !this.isSafeUrl(clean) || !this.sanitizer) return null;

    const yt = clean.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/);
    if (yt) {
      const embedUrl = `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0`;
      const cached = this.iframeSafeCache.get(embedUrl);
      if (cached) return { kind: 'iframe', safeUrl: cached };
      const safe = this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl);
      this.iframeSafeCache.set(embedUrl, safe);
      return { kind: 'iframe', safeUrl: safe };
    }

    const vimeo = clean.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeo) {
      const embedUrl = `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1&dnt=1`;
      const cached = this.iframeSafeCache.get(embedUrl);
      if (cached) return { kind: 'iframe', safeUrl: cached };
      const safe = this.sanitizer.bypassSecurityTrustResourceUrl(embedUrl);
      this.iframeSafeCache.set(embedUrl, safe);
      return { kind: 'iframe', safeUrl: safe };
    }

    return {
      kind: 'video',
      safeUrl: this.sanitizer.bypassSecurityTrustResourceUrl(clean)
    };
  }

  playInlineVideo(key: string): void {
    this.inlineVideoPlaying.update(prev => ({ ...prev, [key]: true }));
  }

  openImagePreview(url?: string, title = 'Image Preview', caption?: string): void {
    const clean = (url || '').trim();
    if (!clean || !this.isSafeUrl(clean)) return;
    this.activeMediaPreview.set({ kind: 'image', url: clean, title, caption });
  }

  openVideoPreview(url?: string, title = 'Video Preview', caption?: string, posterUrl?: string): void {
    const clean = (url || '').trim();
    if (!clean || !this.isSafeUrl(clean)) return;
    const embed = this.getVideoEmbed(clean);
    if (embed?.kind === 'iframe') {
      this.activeMediaPreview.set({ kind: 'iframe', url: clean, safeUrl: embed.safeUrl, title, caption });
    } else {
      this.activeMediaPreview.set({ kind: 'video', url: clean, posterUrl, title, caption });
    }
  }

  openScreenshotPreview(shot: ToolScreenshotItem, idx = 0): void {
    const imgUrl = this.shotDisplayImageUrl(shot);
    const title = shot.alt?.trim() || shot.siteTitle || `Image ${idx + 1}`;
    if (imgUrl && !this.isBrokenImage(shot.id)) {
      this.openImagePreview(imgUrl, title, shot.caption);
      return;
    }
    const raw = (shot.url || '').trim();
    if (raw && this.isSafeUrl(raw)) {
      const safeUrl = this.safeWebIframeUrl(raw);
      if (safeUrl) {
        this.activeMediaPreview.set({ kind: 'webpage', url: raw, safeUrl, title, caption: shot.caption });
      }
    }
  }

  closeMediaPreview(): void {
    this.activeMediaPreview.set(null);
  }

  private freezeSubItemStates<T>(arr: T[]): void {
    const map = this.subItemExpanded();
    let changed = false;
    const next = { ...map };
    arr.forEach((item, i) => {
      if (item && typeof item === 'object' && 'id' in item && typeof (item as { id?: unknown }).id === 'string') {
        const id = (item as { id: string }).id;
        if (!(id in next)) {
          next[id] = i === 0 || arr.length <= 1;
          changed = true;
        }
      }
    });
    if (changed) {
      this.subItemExpanded.set(next);
    }
  }

  resolveFeatureIcon(icon?: string): TdbLucideIconName {
    return resolveToolFeatureIcon(icon);
  }

  isSubItemOpen(id: string, index: number, isEmpty = false, total = 1): boolean {
    const map = this.subItemExpanded();
    if (id in map) return map[id];
    if (isEmpty || index === 0 || total <= 1) return true;
    return false;
  }

  private querySectionElements(selector: string): HTMLElement[] {
    return Array.from(
      this.hostEl?.nativeElement?.querySelectorAll<HTMLElement>(selector) ?? []
    );
  }

  toggleSubItem(id: string, currentlyOpen: boolean): void {
    runAccordionToggle(this.querySectionElements('.tdb-section-card__body .tdb-subcard'), () => {
      this.subItemExpanded.update(prev => ({ ...prev, [id]: !currentlyOpen }));
      this.cdr?.detectChanges();
    });
  }

  private openSubItem(id: string): void {
    this.subItemExpanded.update(prev => ({ ...prev, [id]: true }));
  }

  subItemIds(items: Array<{ id: string }>): string[] {
    return items.map(i => i.id);
  }

  areAllSubItemsOpen(ids: string[]): boolean {
    if (ids.length === 0) return true;
    const map = this.subItemExpanded();
    return ids.every((id, idx) => (id in map ? map[id] : idx === 0));
  }

  toggleAllSubItems(ids: string[]): void {
    const nextOpen = !this.areAllSubItemsOpen(ids);
    runAccordionToggle(
      this.querySectionElements('.tdb-section-card__body .tdb-subcard'),
      () => {
        this.subItemExpanded.update(prev => {
          const next = { ...prev };
          for (const id of ids) {
            next[id] = nextOpen;
          }
          return next;
        });
        this.cdr?.detectChanges();
      },
      { staggerMs: 22 }
    );
  }

  planPriceSummary(plan: NonNullable<ToolDocSection['plans']>[number]): string {
    if (plan.pricingMode === 'free') return 'Free';
    if (plan.pricingMode === 'contact') return 'Contact';
    if (plan.pricingMode === 'amount') {
      const price = plan.priceLabel?.trim() || '$0';
      return plan.billingPeriod?.trim() ? `${price} / ${plan.billingPeriod.trim()}` : price;
    }
    return 'Pricing';
  }

  comparisonRowSummary(row: NonNullable<ToolDocSection['comparisonRows']>[number]): string {
    const cols = this.section.comparisonColumns || [];
    const parts = row.values
      .map((v, i) => ((v || '').trim() ? `${cols[i] || `Col ${i + 1}`}: ${v.trim()}` : ''))
      .filter(Boolean);
    return parts.join(' · ');
  }

  customBlockSummary(blk: DocBlock): string {
    const text = (blk.text || blk.linkTitle || blk.caption || blk.url || '').trim();
    if (!text) return 'Empty block';
    return text.replace(/\s+/g, ' ');
  }

  videoSourceBadgeLabel(url?: string): string {
    const clean = (url || '').trim();
    if (!clean) return 'No source';
    if (this.isInternalMediaPath(clean)) return 'Uploaded Video';
    if (/(youtu\.be|youtube\.com)/i.test(clean)) return 'YouTube';
    if (/vimeo\.com/i.test(clean)) return 'Vimeo';
    return 'Direct Video';
  }

  youtubeThumbUrl(url?: string): string | null {
    const clean = (url || '').trim();
    const yt = clean.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/);
    return yt ? `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg` : null;
  }

  isDirectVideoPreviewable(url?: string): boolean {
    const clean = (url || '').trim();
    if (!clean) return false;
    if (/^data:video\//i.test(clean)) return true;
    return /\.(mp4|webm|ogg|mov|m4v)(\?.*|#.*)?$/i.test(clean);
  }

  ngOnDestroy(): void {
    for (const key of Object.keys(this.urlResolveTimers)) {
      clearTimeout(this.urlResolveTimers[key]);
    }
    this.urlResolveTimers = {};
    if (this.altSearchTimer) {
      clearTimeout(this.altSearchTimer);
      this.altSearchTimer = undefined;
    }
  }

  onDragHandlePointerDown(event: PointerEvent): void {
    this.dragHandlePointerDown.emit(event);
  }

  onDragHandleKeyDown(event: KeyboardEvent): void {
    this.dragHandleKeyDown.emit(event);
  }

  readonly iconOptions = TOOL_FEATURE_ICON_OPTIONS;

  canUploadMedia(): boolean {
    return Boolean((this.toolSlug && this.isExistingTool) || this.docId || this.ensureDocReady);
  }

  isInternalMediaPath(url?: string): boolean {
    const clean = (url || '').trim();
    return clean.startsWith('/') || clean.startsWith('blob:') || clean.startsWith('data:');
  }

  mediaSummaryLabel(url?: string, alt?: string, fallback = 'Media attached'): string {
    if (alt && alt.trim()) return alt.trim();
    if (this.isInternalMediaPath(url)) return fallback;
    try {
      const host = new URL((url || '').trim()).hostname.replace(/^www\./, '');
      return host || fallback;
    } catch {
      return fallback;
    }
  }

  isBrokenImage(key: string): boolean {
    return Boolean(this.brokenImageMap()[key]);
  }

  markBrokenImage(key: string): void {
    this.brokenImageMap.update(prev => ({ ...prev, [key]: true }));
  }

  resetBrokenImage(key: string): void {
    if (!this.brokenImageMap()[key]) return;
    this.brokenImageMap.update(prev => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  }

  shotDisplayImageUrl(shot: ToolScreenshotItem): string | null {
    if (shot.previewUrl?.trim() && this.isSafeUrl(shot.previewUrl)) {
      return shot.previewUrl.trim();
    }
    if (shot.url?.trim() && this.isSafeUrl(shot.url) && shot.sourceKind !== 'webpage') {
      return shot.url.trim();
    }
    return null;
  }

  isLocalhostWebUrl(url?: string): boolean {
    return isLocalhostWebUrl(url);
  }

  extractHostLabel(url?: string): string {
    return extractHostLabel(url);
  }

  isResolvingUrl(id: string): boolean {
    return Boolean(this.resolvingUrlMap()[id]);
  }

  safeWebIframeUrl(raw?: string): SafeResourceUrl | null {
    const clean = (raw || '').trim();
    if (!clean || !this.isSafeUrl(clean) || !/^https?:\/\//i.test(clean) || !this.sanitizer) {
      return null;
    }
    const cached = this.iframeSafeCache.get(clean);
    if (cached) return cached;
    const safe = this.sanitizer.bypassSecurityTrustResourceUrl(clean);
    this.iframeSafeCache.set(clean, safe);
    return safe;
  }

  onShotUrlChanged(shot: ToolScreenshotItem): void {
    this.resetBrokenImage(shot.id);
    shot.previewUrl = undefined;
    shot.sourceKind = undefined;
    shot.siteTitle = undefined;

    if (this.urlResolveTimers[shot.id]) {
      clearTimeout(this.urlResolveTimers[shot.id]);
      delete this.urlResolveTimers[shot.id];
    }

    const clean = (shot.url || '').trim();
    if (!clean || !this.isSafeUrl(clean)) return;

    if (this.isInternalMediaPath(clean) || isLikelyDirectImageUrl(clean)) {
      shot.sourceKind = 'image';
      return;
    }

    if (isLocalhostWebUrl(clean)) {
      shot.sourceKind = 'webpage';
      shot.siteTitle = extractHostLabel(clean);
      if (!shot.alt?.trim()) {
        shot.alt = `Live preview of ${shot.siteTitle}`;
      }
      return;
    }

    // Wait briefly while typing before resolving public site OpenGraph preview image
    this.urlResolveTimers[shot.id] = setTimeout(() => {
      this.resolvePublicWebpagePreview(shot);
    }, 350);
  }

  onShotImageError(shot: ToolScreenshotItem): void {
    if (shot.previewUrl) {
      // Preview image itself failed to load -> show crisp webpage card instead
      shot.previewUrl = undefined;
      shot.sourceKind = 'webpage';
      this.markBrokenImage(shot.id);
      this.emitChange();
      return;
    }

    const clean = (shot.url || '').trim();
    if (!clean || this.isInternalMediaPath(clean) || !/^https?:\/\//i.test(clean)) {
      this.markBrokenImage(shot.id);
      return;
    }

    if (isLocalhostWebUrl(clean)) {
      shot.sourceKind = 'webpage';
      shot.siteTitle = extractHostLabel(clean);
      this.emitChange();
      return;
    }

    if (shot.sourceKind !== 'webpage') {
      shot.sourceKind = 'webpage';
      this.resolvePublicWebpagePreview(shot);
    } else {
      this.markBrokenImage(shot.id);
    }
  }

  private resolvePublicWebpagePreview(shot: ToolScreenshotItem): void {
    const clean = (shot.url || '').trim();
    if (!clean || !this.isSafeUrl(clean) || isLocalhostWebUrl(clean)) return;

    this.resolvingUrlMap.update(prev => ({ ...prev, [shot.id]: true }));
    this.docService.resolveUrlPreview(clean).subscribe({
      next: res => {
        this.resolvingUrlMap.update(prev => ({ ...prev, [shot.id]: false }));
        if ((shot.url || '').trim() !== clean) return;

        if (res.directImage) {
          shot.sourceKind = 'image';
          this.resetBrokenImage(shot.id);
        } else {
          shot.sourceKind = 'webpage';
          shot.siteTitle = res.title || extractHostLabel(clean);
          if (res.previewImageUrl && this.isSafeUrl(res.previewImageUrl)) {
            shot.previewUrl = res.previewImageUrl;
            this.resetBrokenImage(shot.id);
          }
          if (!shot.alt?.trim() && shot.siteTitle) {
            shot.alt = shot.siteTitle;
          }
        }
        this.emitChange();
      },
      error: () => {
        this.resolvingUrlMap.update(prev => ({ ...prev, [shot.id]: false }));
        if ((shot.url || '').trim() !== clean) return;
        shot.sourceKind = 'webpage';
        shot.siteTitle = extractHostLabel(clean);
        this.emitChange();
      }
    });
  }

  typeLabel(): string {
    return getSectionTypeLabel(this.section.type);
  }

  sectionIcon(): TdbLucideIconName {
    switch (this.section.type) {
      case 'overview': return 'info';
      case 'features': return 'sparkles';
      case 'use_cases': return 'compass';
      case 'screenshots': return 'image';
      case 'video_demo': return 'video';
      case 'getting_started': return 'terminal';
      case 'requirements': return 'cpu';
      case 'integrations': return 'plug';
      case 'shortcuts': return 'keyboard';
      case 'troubleshooting': return 'wrench';
      case 'advantages': return 'trending-up';
      case 'limitations': return 'shield';
      case 'security': return 'lock';
      case 'pricing': return 'landmark';
      case 'pros_cons': return 'handshake';
      case 'alternatives': return 'network';
      case 'comparison_table': return 'layout-dashboard';
      case 'faq': return 'check-circle';
      case 'cta': return 'rocket';
      case 'changelog': return 'history';
      case 'custom': return 'layers';
      default: return 'layers';
    }
  }

  showTypeTag(): boolean {
    return (this.section.title || '').trim().toLowerCase() !== this.typeLabel().trim().toLowerCase();
  }

  private static readonly SYNTAX_GUIDANCE_TYPES = new Set<ToolDocSectionType>([
    'requirements',
    'shortcuts',
    'troubleshooting',
    'pricing',
    'comparison_table',
  ]);

  guidance(): string {
    if (!ToolSectionEditorComponent.SYNTAX_GUIDANCE_TYPES.has(this.section.type)) {
      return '';
    }
    return getSectionTemplateMeta(this.section.type)?.guidance || '';
  }

  toggleCollapse(): void {
    runAccordionToggle(this.querySectionElements('.tdb-section-card'), () => {
      this.emitWillMutate();
      this.section.collapsed = !this.section.collapsed;
      this.emitChange();
      this.cdr?.detectChanges();
    });
  }

  emitWillMutate(): void {
    this.willMutate.emit();
  }

  onCardBeforeInput(event: Event): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target instanceof HTMLInputElement) {
      if (target.type === 'file' || target.type === 'checkbox' || target.type === 'radio') return;
    } else if (!(target instanceof HTMLTextAreaElement) && !target.isContentEditable) {
      return;
    }
    this.willMutateTyping.emit(target);
  }

  emitChange(): void {
    this.changed.emit();
  }

  isSafeUrl(url?: string): boolean {
    return isValidHttpOrMediaUrl(url);
  }

  isValidVideoUrl(url?: string): boolean {
    return isSupportedVideoUrl(url);
  }

  private uid(): string {
    return typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 10);
  }

  moveArrayItem<T>(arr: T[], idx: number, dir: -1 | 1, event?: Event, trackByIndex = false): void {
    const target = idx + dir;
    if (target < 0 || target >= arr.length) return;
    if (!trackByIndex) {
      this.freezeSubItemStates(arr);
    }
    const itemEl = (event?.currentTarget as HTMLElement | null)?.closest('.tdb-subcard, .tdb-row-inline') as HTMLElement | null;
    const container = itemEl?.parentElement ?? null;
    runFlipReorder(
      container,
      ':scope > .tdb-subcard, :scope > .tdb-row-inline',
      () => {
        this.emitWillMutate();
        const item = arr[idx];
        arr.splice(idx, 1);
        arr.splice(target, 0, item);
        this.emitChange();
        this.cdr?.detectChanges();
      },
      trackByIndex ? { indexSwap: { from: idx, to: target } } : { movedElement: itemEl }
    );
  }

  removeArrayItem<T>(arr: T[], idx: number, event?: Event, trackByIndex = false): void {
    if (idx < 0 || idx >= arr.length) return;
    const itemEl = (event?.currentTarget as HTMLElement | null)?.closest('.tdb-subcard, .tdb-row-inline') as HTMLElement | null;
    const container = itemEl?.parentElement ?? null;
    runAnimatedDelete(
      container,
      itemEl,
      ':scope > .tdb-subcard, :scope > .tdb-row-inline',
      () => {
        this.emitWillMutate();
        arr.splice(idx, 1);
        this.emitChange();
        this.cdr?.detectChanges();
      },
      trackByIndex ? { deletedIndex: idx } : {}
    );
  }

  private async uploadResourceFile(file: File, kind: 'IMAGE' | 'VIDEO'): Promise<string | null> {
    const maxBytes = kind === 'VIDEO' ? 100 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      this.toast.error(
        'File too large',
        kind === 'VIDEO' ? 'Video file must be under 100 MB.' : 'Image file must be under 10 MB.'
      );
      return null;
    }

    this.uploadingMedia.set(true);
    try {
      if (this.toolSlug && this.isExistingTool) {
        const res = await firstValueFrom(this.toolService.uploadToolMedia(this.toolSlug, file, kind));
        return res.data?.url || null;
      }

      let activeDocId = this.docId;
      if (!activeDocId && this.ensureDocReady) {
        activeDocId = (await this.ensureDocReady()) || '';
      }
      if (!activeDocId) {
        this.toast.error('Upload unavailable', 'Save the draft once before uploading files.');
        return null;
      }

      const uploaded =
        kind === 'VIDEO'
          ? await firstValueFrom(this.docService.uploadVideo(activeDocId, file))
          : await firstValueFrom(this.docService.uploadImage(activeDocId, file));
      return uploaded.url || null;
    } catch (err: unknown) {
      const msg = formatDocsErrorMessage(err, `Could not upload ${file.name}`);
      this.toast.error('Upload failed', msg);
      return null;
    } finally {
      this.uploadingMedia.set(false);
    }
  }

  addFeature(): void {
    this.emitWillMutate();
    this.section.features = this.section.features || [];
    const id = this.uid();
    this.section.features.push({ id, title: '', description: '', icon: 'sparkles' });
    this.openSubItem(id);
    this.emitChange();
  }

  addUseCase(): void {
    this.emitWillMutate();
    this.section.useCases = this.section.useCases || [];
    const id = this.uid();
    this.section.useCases.push({ id, title: '', audience: '', description: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  async onUploadUseCaseImage(uc: NonNullable<ToolDocSection['useCases']>[number], event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = await this.uploadResourceFile(file, 'IMAGE');
    if (url) {
      this.emitWillMutate();
      uc.imageUrl = url;
      this.resetBrokenImage(uc.id);
      this.emitChange();
      this.toast.success('Visual attached', file.name);
    }
  }

  async onUploadOverviewMedia(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const url = await this.uploadResourceFile(file, isVideo ? 'VIDEO' : 'IMAGE');
    if (url) {
      this.emitWillMutate();
      this.section.overviewMediaUrl = url;
      this.section.overviewMediaType = isVideo ? 'video' : 'image';
      if (!this.section.overviewMediaAlt) {
        this.section.overviewMediaAlt = file.name.replace(/\.[^/.]+$/, '');
      }
      this.resetBrokenImage(this.section.id + '-overview');
      this.emitChange();
      this.toast.success('Media attached', file.name);
    }
  }

  clearOverviewMedia(): void {
    this.emitWillMutate();
    this.section.overviewMediaUrl = '';
    this.section.overviewMediaType = undefined;
    this.section.overviewMediaAlt = '';
    this.section.overviewMediaCaption = '';
    this.resetBrokenImage(this.section.id + '-overview');
    this.emitChange();
  }

  addScreenshot(): void {
    this.emitWillMutate();
    this.section.screenshots = this.section.screenshots || [];
    const id = this.uid();
    this.section.screenshots.push({ id, url: '', alt: '', caption: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  switchShotToExternalUrl(shot: NonNullable<ToolDocSection['screenshots']>[number]): void {
    this.emitWillMutate();
    shot.url = '';
    this.resetBrokenImage(shot.id);
    this.emitChange();
  }

  async onUploadScreenshots(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length) return;
    this.section.screenshots = this.section.screenshots || [];
    for (const file of files) {
      const url = await this.uploadResourceFile(file, 'IMAGE');
      if (url) {
        this.emitWillMutate();
        const id = this.uid();
        this.section.screenshots.push({
          id,
          url,
          alt: file.name.replace(/\.[^/.]+$/, ''),
          caption: ''
        });
        this.openSubItem(id);
        this.emitChange();
      }
    }
  }

  async onReplaceScreenshot(shot: NonNullable<ToolDocSection['screenshots']>[number], event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = await this.uploadResourceFile(file, 'IMAGE');
    if (url) {
      this.emitWillMutate();
      shot.url = url;
      if (!shot.alt) shot.alt = file.name.replace(/\.[^/.]+$/, '');
      this.resetBrokenImage(shot.id);
      this.emitChange();
      this.toast.success('Screenshot updated', file.name);
    }
  }

  async onUploadVideo(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = await this.uploadResourceFile(file, 'VIDEO');
    if (url) {
      this.emitWillMutate();
      this.section.videoUrl = url;
      this.emitChange();
      this.toast.success('Video uploaded', file.name);
    }
  }

  async onUploadVideoPoster(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = await this.uploadResourceFile(file, 'IMAGE');
    if (url) {
      this.emitWillMutate();
      this.section.videoPosterUrl = url;
      this.emitChange();
      this.toast.success('Poster thumbnail set', file.name);
    }
  }

  async onUploadStepImage(step: NonNullable<ToolDocSection['steps']>[number], event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = await this.uploadResourceFile(file, 'IMAGE');
    if (url) {
      this.emitWillMutate();
      step.imageUrl = url;
      if (!step.imageAlt) step.imageAlt = file.name.replace(/\.[^/.]+$/, '');
      this.resetBrokenImage(step.id + '-step');
      this.emitChange();
      this.toast.success('Step screenshot attached', file.name);
    }
  }

  async onUploadCustomBlockMedia(blk: DocBlock, kind: 'image' | 'video', event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = await this.uploadResourceFile(file, kind === 'video' ? 'VIDEO' : 'IMAGE');
    if (url) {
      this.emitWillMutate();
      blk.url = url;
      if (kind === 'video') blk.embedType = 'upload';
      if (!blk.alt) blk.alt = file.name.replace(/\.[^/.]+$/, '');
      this.resetBrokenImage(blk.id);
      this.emitChange();
      this.toast.success('File uploaded', file.name);
    }
  }

  onCustomVideoUrlChange(blk: DocBlock): void {
    const url = blk.url || '';
    if (/youtube\.com|youtu\.be/i.test(url)) blk.embedType = 'youtube';
    else if (/vimeo\.com/i.test(url)) blk.embedType = 'vimeo';
    else blk.embedType = 'upload';
  }

  addStep(): void {
    this.emitWillMutate();
    this.section.steps = this.section.steps || [];
    const id = this.uid();
    this.section.steps.push({ id, title: '', description: '', code: '', codeLanguage: 'bash' });
    this.openSubItem(id);
    this.emitChange();
  }

  addBullet(): void {
    this.emitWillMutate();
    this.section.bullets = this.section.bullets || [];
    this.section.bullets.push('');
    this.emitChange();
  }

  addLimitation(): void {
    this.emitWillMutate();
    this.section.limitations = this.section.limitations || [];
    const id = this.uid();
    this.section.limitations.push({ id, title: '', category: '', explanation: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  addPlan(): void {
    this.emitWillMutate();
    this.section.plans = this.section.plans || [];
    const id = this.uid();
    this.section.plans.push({
      id,
      name: '',
      pricingMode: 'free',
      priceLabel: '',
      billingPeriod: '',
      description: '',
      features: [''],
      recommended: false
    });
    this.openSubItem(id);
    this.emitChange();
  }

  splitLines(val: string): string[] {
    return val.split('\n');
  }

  private openAltSuggestions(): void {
    if (this.altCloseTimer) {
      clearTimeout(this.altCloseTimer);
      this.altCloseTimer = undefined;
    }
    this.altSuggestionsClosing.set(false);
    this.altSuggestionsOpen.set(true);
  }

  onAltSearchFocus(): void {
    this.openAltSuggestions();
    if (!this.catalogToolsLoaded) {
      this.loadCatalogTools('');
    }
  }

  onAltSearchChange(query: string): void {
    this.altSearchQuery.set(query);
    this.openAltSuggestions();
    if (this.altSearchTimer) {
      clearTimeout(this.altSearchTimer);
    }
    this.altSearchTimer = setTimeout(() => {
      this.loadCatalogTools(query.trim());
    }, 180);
  }

  closeAltSuggestions(): void {
    this.closeAltSuggestionsAnimated();
  }

  closeAltSuggestionsAnimated(): void {
    if (!this.altSuggestionsOpen() || this.altSuggestionsClosing()) return;
    this.altSuggestionsClosing.set(true);
    if (this.altCloseTimer) {
      clearTimeout(this.altCloseTimer);
    }
    this.altCloseTimer = setTimeout(() => {
      this.altCloseTimer = undefined;
      this.altSuggestionsOpen.set(false);
      this.altSuggestionsClosing.set(false);
    }, 165);
  }

  clearAltSearch(): void {
    this.altSearchQuery.set('');
    this.loadCatalogTools('');
  }

  private loadCatalogTools(query: string): void {
    const searchFn = this.toolService?.searchCatalogTools;
    if (typeof searchFn !== 'function') {
      this.catalogToolsLoaded = true;
      return;
    }
    this.altSearchLoading.set(true);
    searchFn.call(this.toolService, query).subscribe({
      next: (res) => {
        this.altSearchLoading.set(false);
        this.catalogToolsLoaded = true;
        this.catalogToolSuggestions.set(res?.data?.content || []);
      },
      error: () => {
        this.altSearchLoading.set(false);
        this.catalogToolsLoaded = true;
      }
    });
  }

  filteredCatalogAlternativeTools(): ToolItem[] {
    const q = this.altSearchQuery().trim().toLowerCase();
    const pool = [...this.catalogToolSuggestions(), ...(this.toolService?.tools?.() || [])];
    const seen = new Set<string>();
    const result: ToolItem[] = [];
    const currentSlug = (this.toolSlug || '').trim().toLowerCase();

    for (const tool of pool) {
      if (!tool || !tool.name) continue;
      const slugKey = (tool.slug || '').trim().toLowerCase();
      if (currentSlug && slugKey === currentSlug) continue;
      const dedupeKey = tool.id || slugKey || tool.name.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      if (q) {
        const hay = `${tool.name} ${tool.slug || ''} ${tool.categoryName || tool.category?.name || ''} ${tool.tagline || ''} ${tool.description || ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      result.push(tool);
      if (result.length >= 12) break;
    }

    return result;
  }

  hasAlternativeTool(tool: ToolItem): boolean {
    const list = this.section.alternatives || [];
    const toolName = (tool.name || '').trim().toLowerCase();
    const toolSlug = (tool.slug || '').trim().toLowerCase();
    return list.some(alt =>
      (alt.toolId && tool.id && alt.toolId === tool.id) ||
      (alt.toolSlug && toolSlug && alt.toolSlug.trim().toLowerCase() === toolSlug) ||
      (toolName && (alt.name || '').trim().toLowerCase() === toolName)
    );
  }

  resolveCatalogToolUrl(tool: ToolItem): string {
    if (tool.launchUrl?.trim() && this.isSafeUrl(tool.launchUrl)) return tool.launchUrl.trim();
    if (tool.websiteUrl?.trim() && this.isSafeUrl(tool.websiteUrl)) return tool.websiteUrl.trim();
    if (tool.slug?.trim()) return `/tools/${tool.slug.trim()}`;
    return '';
  }

  formatCatalogPricing(pricingType?: string, isOpenSource?: boolean): string {
    return formatToolPricingLabel(pricingType, isOpenSource);
  }

  selectCatalogAlternative(tool: ToolItem): void {
    if (this.hasAlternativeTool(tool)) return;
    this.emitWillMutate();
    const existing = (this.section.alternatives || []).filter(
      a => a.name.trim() || a.description.trim() || a.url?.trim() || a.logoUrl?.trim()
    );
    const id = this.uid();
    existing.unshift({
      id,
      name: tool.name,
      description: (tool.tagline || tool.description || '').trim(),
      url: this.resolveCatalogToolUrl(tool),
      pricingLabel: this.formatCatalogPricing(tool.pricingType, tool.isOpenSource),
      logoUrl: (tool.logoUrl || '').trim(),
      toolId: tool.id,
      toolSlug: tool.slug,
      categoryName: tool.categoryName || tool.category?.name || '',
      tagline: (tool.tagline || '').trim(),
      isCatalogTool: true
    });
    this.section.alternatives = existing;
    this.openSubItem(id);
    this.lastAddedAltId.set(id);
    setTimeout(() => { if (this.lastAddedAltId() === id) this.lastAddedAltId.set(null); }, 350);
    this.altSearchQuery.set('');
    this.closeAltSuggestionsAnimated();
    this.emitChange();
    this.toast.success('Added from tools collection', tool.name);
  }

  addCustomAlternativeFromQuery(): void {
    const query = this.altSearchQuery().trim();
    this.addAlternative(query);
    this.altSearchQuery.set('');
    this.closeAltSuggestionsAnimated();
  }

  addAlternative(prefillName = ''): void {
    this.emitWillMutate();
    this.section.alternatives = this.section.alternatives || [];
    const id = this.uid();
    this.section.alternatives.unshift({
      id,
      name: prefillName.trim(),
      description: '',
      url: '',
      pricingLabel: '',
      logoUrl: ''
    });
    this.openSubItem(id);
    this.lastAddedAltId.set(id);
    setTimeout(() => { if (this.lastAddedAltId() === id) this.lastAddedAltId.set(null); }, 350);
    this.emitChange();
  }

  unlinkCatalogAlternative(alt: ToolAlternativeItem): void {
    this.emitWillMutate();
    alt.isCatalogTool = false;
    alt.toolId = undefined;
    alt.toolSlug = undefined;
    this.emitChange();
  }

  async onUploadAlternativeLogo(alt: ToolAlternativeItem, event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = await this.uploadResourceFile(file, 'IMAGE');
    if (url) {
      this.emitWillMutate();
      alt.logoUrl = url;
      this.resetBrokenImage(alt.id + '-logo');
      this.emitChange();
      this.toast.success('Logo uploaded', file.name);
    }
  }

  clearAlternativeLogo(alt: ToolAlternativeItem): void {
    this.emitWillMutate();
    alt.logoUrl = '';
    this.resetBrokenImage(alt.id + '-logo');
    this.emitChange();
  }

  addComparisonColumn(): void {
    this.emitWillMutate();
    this.section.comparisonColumns = this.section.comparisonColumns || [];
    this.section.comparisonColumns.push(`Option ${this.section.comparisonColumns.length + 1}`);
    for (const row of this.section.comparisonRows || []) {
      row.values.push('');
    }
    this.emitChange();
  }

  removeComparisonColumn(colIdx: number, event?: Event): void {
    if (!this.section.comparisonColumns || this.section.comparisonColumns.length <= 1) return;
    const chipEl = (event?.currentTarget as HTMLElement | null)?.closest('.tdb-col-chip') as HTMLElement | null;
    const container = chipEl?.parentElement ?? null;
    runAnimatedDelete(
      container,
      chipEl,
      ':scope > .tdb-col-chip',
      () => {
        this.emitWillMutate();
        this.section.comparisonColumns!.splice(colIdx, 1);
        for (const row of this.section.comparisonRows || []) {
          row.values.splice(colIdx, 1);
        }
        this.emitChange();
      },
      { deletedIndex: colIdx }
    );
  }

  addComparisonRow(): void {
    this.emitWillMutate();
    const colCount = Math.max(1, (this.section.comparisonColumns || []).length);
    this.section.comparisonRows = this.section.comparisonRows || [];
    const id = this.uid();
    this.section.comparisonRows.push({ id, attribute: '', values: new Array(colCount).fill('') });
    this.openSubItem(id);
    this.emitChange();
  }

  addFaq(): void {
    this.emitWillMutate();
    this.section.faqs = this.section.faqs || [];
    const id = this.uid();
    this.section.faqs.push({ id, question: '', answer: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  addRequirement(): void {
    this.emitWillMutate();
    this.section.requirements = this.section.requirements || [];
    const id = this.uid();
    this.section.requirements.push({ id, label: '', value: '', level: 'required', note: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  addIntegration(): void {
    this.emitWillMutate();
    this.section.integrations = this.section.integrations || [];
    const id = this.uid();
    this.section.integrations.push({ id, name: '', kind: 'native', description: '', url: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  addShortcut(): void {
    this.emitWillMutate();
    this.section.shortcuts = this.section.shortcuts || [];
    const id = this.uid();
    this.section.shortcuts.push({ id, keys: '', action: '', context: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  addTroubleshooting(): void {
    this.emitWillMutate();
    this.section.troubleshooting = this.section.troubleshooting || [];
    const id = this.uid();
    this.section.troubleshooting.push({ id, issue: '', cause: '', solution: '', code: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  addSecurityItem(): void {
    this.emitWillMutate();
    this.section.securityItems = this.section.securityItems || [];
    const id = this.uid();
    this.section.securityItems.push({ id, title: '', badge: '', detail: '', url: '' });
    this.openSubItem(id);
    this.emitChange();
  }

  addRelease(): void {
    this.emitWillMutate();
    this.section.releases = this.section.releases || [];
    const id = this.uid();
    this.section.releases.push({ id, version: '', date: '', kind: 'feature', summary: '', highlights: [''] });
    this.openSubItem(id);
    this.emitChange();
  }

  requirementLevelLabel(level?: string): string {
    switch (level) {
      case 'recommended': return 'Recommended';
      case 'optional': return 'Optional';
      default: return 'Required';
    }
  }

  integrationKindLabel(kind?: string): string {
    switch (kind) {
      case 'api': return 'API';
      case 'webhook': return 'Webhook';
      case 'plugin': return 'Plugin';
      case 'format': return 'Format';
      default: return 'Native';
    }
  }

  releaseKindLabel(kind?: string): string {
    switch (kind) {
      case 'major': return 'Major';
      case 'fix': return 'Fix';
      case 'breaking': return 'Breaking';
      default: return 'Feature';
    }
  }

  addCustomBlock(type: DocBlockType): void {
    this.emitWillMutate();
    this.section.blocks = this.section.blocks || [];
    const id = this.uid();
    const block: DocBlock = { id, type, text: '' };
    if (type === 'code') block.codeLanguage = 'auto';
    if (type === 'callout') block.calloutType = 'info';
    if (type === 'table') {
      block.tableData = { headerRow: true, rows: [['Criteria', 'Details'], ['', '']], alignments: ['left', 'left'] };
    }
    if (type === 'button_cta') block.buttonStyle = 'primary';
    this.section.blocks.push(block);
    this.openSubItem(id);
    this.emitChange();
  }

  formatTableCsv(blk: DocBlock): string {
    return (blk.tableData?.rows || []).map(r => r.join(' | ')).join('\n');
  }

  updateTableFromCsv(blk: DocBlock, raw: string): void {
    const rows = raw
      .split('\n')
      .map(line => line.split('|').map(cell => cell.trim()));
    blk.tableData = {
      headerRow: true,
      rows: rows.length > 0 ? rows : [['', '']],
      alignments: new Array(Math.max(1, rows[0]?.length || 2)).fill('left')
    };
  }
}
