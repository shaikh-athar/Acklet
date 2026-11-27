// client/apps/tool-docs/src/app/pages/tools-management/tool-section-editor.component.ts

import { Component, Input, Output, EventEmitter, OnDestroy, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import { ToolDocSection, ToolScreenshotItem } from '../../models/tool-doc.model';
import { DocBlock, DocBlockType } from '../../models/doc.model';
import { getSectionTemplateMeta, getSectionTypeLabel } from '../../utils/tool-doc-templates.util';
import {
  extractHostLabel,
  isLikelyDirectImageUrl,
  isLocalhostWebUrl,
  isSupportedVideoUrl,
  isValidHttpOrMediaUrl
} from '../../utils/tool-doc-quality.util';
import { runAnimatedDelete, runFlipReorder } from '../../utils/docs-reorder-animation.util';
import { ToolManagementService } from '../../services/tool-management.service';
import { DocService } from '../../services/doc.service';
import { DocsToastService } from '../../services/docs-toast.service';
import { DocsTooltipComponent } from '../../components/docs-tooltip/docs-tooltip.component';
import { TdbLucideIconComponent, TOOL_FEATURE_ICON_OPTIONS } from '../../components/tdb-lucide-icon/tdb-lucide-icon.component';

@Component({
  selector: 'app-tool-section-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, DocsTooltipComponent, TdbLucideIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="tdb-section-card"
      [class.tdb-section-card--collapsed]="!!section.collapsed"
      [attr.data-section-id]="section.id"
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
            <p class="tdb-guidance">
              <tdb-icon name="info" [size]="13" />
              <span>{{ guidance() }}</span>
            </p>
          }

          <div class="tdb-field-group">
            <label class="tdb-field-label">Section intro (optional)</label>
            <input
              type="text"
              class="tdb-ghost-input"
              [(ngModel)]="section.subtitle"
              (ngModelChange)="emitChange()"
              placeholder="Short lead line shown beneath heading (leave blank to omit)"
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
                      <tdb-icon name="upload" [size]="12" />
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
                <div class="tdb-media-attach">
                  @if (section.overviewMediaType === 'video') {
                    <div class="tdb-shot-placeholder tdb-shot-placeholder--video">
                      <tdb-icon name="video" [size]="18" />
                    </div>
                  } @else {
                    <div class="tdb-shot-preview-box">
                      @if (!isBrokenImage(section.id + '-overview')) {
                        <img
                          [src]="section.overviewMediaUrl"
                          [alt]="section.overviewMediaAlt || 'Overview visual'"
                          class="tdb-shot-thumb"
                          (error)="markBrokenImage(section.id + '-overview')"
                        />
                      } @else {
                        <div class="tdb-shot-placeholder">
                          <tdb-icon name="image" [size]="16" />
                          <span>Unavailable</span>
                        </div>
                      }
                    </div>
                  }
                  <div class="tdb-media-attach__meta">
                    <span class="tdb-media-badge">
                      <tdb-icon [name]="section.overviewMediaType === 'video' ? 'video' : 'image'" [size]="13" />
                      <span>{{ mediaSummaryLabel(section.overviewMediaUrl, section.overviewMediaAlt, section.overviewMediaType === 'video' ? 'Video clip attached' : 'Visual attached') }}</span>
                    </span>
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
                <input
                  type="text"
                  inputmode="url"
                  class="tdb-field-input"
                  [(ngModel)]="section.overviewMediaUrl"
                  (ngModelChange)="resetBrokenImage(section.id + '-overview'); emitChange()"
                  placeholder="Paste an external image or clip URL (https://...), or upload above"
                />
              }
            </div>
          }

          <!-- 2. KEY FEATURES -->
          @else if (section.type === 'features') {
            <div class="tdb-inline-bar tdb-layout-bar">
              <span class="tdb-layout-bar__label">Layout</span>
              <div class="tdb-segmented" role="group" aria-label="Feature card layout">
                <button
                  type="button"
                  class="tdb-cat-pill"
                  [class.tdb-cat-pill--active]="(section.featureLayout || 'grid') === 'grid'"
                  (click)="section.featureLayout = 'grid'; emitChange()"
                >
                  <tdb-icon name="layout-grid" [size]="13" />
                  <span>Feature Grid</span>
                  <docs-tooltip text="2-column scannable cards" />
                </button>
                <button
                  type="button"
                  class="tdb-cat-pill"
                  [class.tdb-cat-pill--active]="section.featureLayout === 'list'"
                  (click)="section.featureLayout = 'list'; emitChange()"
                >
                  <tdb-icon name="list" [size]="13" />
                  <span>Feature List</span>
                  <docs-tooltip text="Full-width detailed rows" />
                </button>
              </div>
            </div>

            <div class="tdb-item-stack">
              @for (feat of (section.features || []); track feat.id; let fi = $index) {
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <div class="tdb-icon-picker-wrap">
                      <span class="tdb-subcard__label">Preview icon <span class="tdb-icon-hint">(shown next to feature in Preview)</span></span>
                      <div class="tdb-icon-strip" role="group" aria-label="Feature preview icon">
                        @for (ic of iconOptions; track ic.id) {
                          <button
                            type="button"
                            class="tdb-mini-icon-btn"
                            [class.tdb-mini-icon-btn--active]="(feat.icon || 'sparkles') === ic.id"
                            (click)="feat.icon = ic.id; emitChange()"
                            [attr.aria-label]="'Icon: ' + ic.label"
                          >
                            <tdb-icon [name]="ic.iconName" [size]="14" />
                            <docs-tooltip [text]="ic.label" />
                          </button>
                        }
                      </div>
                    </div>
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
            <button type="button" class="tdb-add-item-btn" (click)="addFeature()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Feature</span>
            </button>
          }

          <!-- 3. USE CASES -->
          @else if (section.type === 'use_cases') {
            <div class="tdb-item-stack">
              @for (uc of (section.useCases || []); track uc.id; let ui = $index) {
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <span class="tdb-subcard__label">Use Case {{ ui + 1 }}</span>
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
                  <div class="tdb-two-col">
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
                  <div class="tdb-two-col">
                    <div class="tdb-field-group">
                      <div class="tdb-inline-bar">
                        <label class="tdb-field-label">Scenario visual (optional)</label>
                        <div class="tdb-pill-group">
                          @if (canUploadMedia()) {
                            <label class="tdb-upload-chip">
                              <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadUseCaseImage(uc, $event)" />
                              <tdb-icon name="image" [size]="12" />
                              <span>{{ uc.imageUrl ? 'Replace' : 'Attach Image' }}</span>
                              <docs-tooltip text="Upload workflow screenshot" />
                            </label>
                          }
                          @if (uc.imageUrl?.trim()) {
                            <button type="button" class="tdb-action-icon-btn tdb-action-icon-btn--danger" (click)="uc.imageUrl = ''; resetBrokenImage(uc.id); emitChange()" aria-label="Remove visual">
                              <tdb-icon name="x" [size]="12" />
                              <docs-tooltip text="Remove visual" />
                            </button>
                          }
                        </div>
                      </div>
                      @if (uc.imageUrl?.trim() && isInternalMediaPath(uc.imageUrl)) {
                        <div class="tdb-media-attach tdb-media-attach--compact">
                          @if (!isBrokenImage(uc.id)) {
                            <img [src]="uc.imageUrl" [alt]="uc.title || 'Scenario visual'" class="tdb-shot-thumb tdb-shot-thumb--sm" (error)="markBrokenImage(uc.id)" />
                          }
                          <span class="tdb-media-badge">
                            <tdb-icon name="image" [size]="13" />
                            <span>Visual attached</span>
                          </span>
                        </div>
                      } @else {
                        <input
                          type="text"
                          inputmode="url"
                          class="tdb-field-input tdb-input--sm"
                          [(ngModel)]="uc.imageUrl"
                          (ngModelChange)="resetBrokenImage(uc.id); emitChange()"
                          placeholder="External visual URL (https://...) or attach"
                        />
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
              <div class="tdb-segmented" role="group" aria-label="Gallery layout">
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="(section.galleryLayout || 'grid') === 'grid'" (click)="section.galleryLayout = 'grid'; emitChange()">
                  Grid
                  <docs-tooltip text="Multi-column gallery" />
                </button>
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="section.galleryLayout === 'strip'" (click)="section.galleryLayout = 'strip'; emitChange()">
                  Strip
                  <docs-tooltip text="Horizontal scrollable strip" />
                </button>
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="section.galleryLayout === 'stack'" (click)="section.galleryLayout = 'stack'; emitChange()">
                  Stacked
                  <docs-tooltip text="Full-width vertical gallery" />
                </button>
              </div>
            </div>

            <div class="tdb-item-stack">
              @for (shot of (section.screenshots || []); track shot.id; let si = $index) {
                <div class="tdb-subcard tdb-shot-row">
                  <div class="tdb-shot-preview-box">
                    @if (shotDisplayImageUrl(shot); as imgSrc) {
                      @if (!isBrokenImage(shot.id)) {
                        <img
                          [src]="imgSrc"
                          [alt]="shot.alt || shot.siteTitle || 'Screenshot preview'"
                          class="tdb-shot-thumb"
                          (error)="onShotImageError(shot)"
                        />
                      } @else if (shot.sourceKind === 'webpage') {
                        <div class="tdb-shot-webcard">
                          <tdb-icon name="globe" [size]="17" />
                          <span>{{ extractHostLabel(shot.url) }}</span>
                        </div>
                      } @else {
                        <div class="tdb-shot-placeholder tdb-shot-placeholder--error">
                          <tdb-icon name="image" [size]="16" />
                          <span>Cannot load</span>
                        </div>
                      }
                    } @else if (shot.url?.trim() && isSafeUrl(shot.url) && shot.sourceKind === 'webpage') {
                      @if (isLocalhostWebUrl(shot.url) && safeWebIframeUrl(shot.url); as localFrameSrc) {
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
                      } @else {
                        <div class="tdb-shot-webcard">
                          <tdb-icon name="globe" [size]="17" />
                          <span>{{ isResolvingUrl(shot.id) ? 'Loading…' : extractHostLabel(shot.url) }}</span>
                        </div>
                      }
                    } @else {
                      <div class="tdb-shot-placeholder">
                        <tdb-icon name="image" [size]="18" />
                        <span>Preview</span>
                      </div>
                    }
                  </div>
                  <div class="tdb-shot-fields">
                    <div class="tdb-subcard__head">
                      <span class="tdb-subcard__label">Image {{ si + 1 }}</span>
                      <div class="tdb-subcard__actions">
                        @if (canUploadMedia()) {
                          <label class="tdb-upload-chip">
                            <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="tdb-visually-hidden" (change)="onReplaceScreenshot(shot, $event)" />
                            <tdb-icon name="upload" [size]="12" />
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
                          <span>{{ shot.alt?.trim() || 'Uploaded screenshot' }}</span>
                        </span>
                        <button
                          type="button"
                          class="tdb-link-btn"
                          (click)="switchShotToExternalUrl(shot)"
                        >
                          Use external URL instead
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
                          placeholder="Optional caption shown below screenshot"
                        />
                      </div>
                    </div>
                  </div>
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
            <div class="tdb-subcard">
              <div class="tdb-inline-bar">
                <label class="tdb-field-label">Video Source (YouTube, Vimeo, or MP4/WebM)</label>
                <div class="tdb-pill-group">
                  @if (canUploadMedia()) {
                    <label class="tdb-upload-chip">
                      <input type="file" accept="video/mp4,video/webm,video/quicktime" class="tdb-visually-hidden" (change)="onUploadVideo($event)" />
                      <tdb-icon name="video" [size]="12" />
                      <span>{{ uploadingMedia() ? 'Uploading…' : (section.videoUrl ? 'Replace Video' : 'Upload Video') }}</span>
                      <docs-tooltip text="Upload MP4 or WebM file" />
                    </label>
                    <label class="tdb-upload-chip">
                      <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadVideoPoster($event)" />
                      <tdb-icon name="image" [size]="12" />
                      <span>{{ section.videoPosterUrl ? 'Replace Poster' : 'Poster Frame' }}</span>
                      <docs-tooltip text="Upload thumbnail cover image" />
                    </label>
                  }
                </div>
              </div>

              @if (section.videoUrl?.trim() && isInternalMediaPath(section.videoUrl)) {
                <div class="tdb-media-badge-row">
                  <span class="tdb-media-badge">
                    <tdb-icon name="video" [size]="13" />
                    <span>Uploaded video attached</span>
                  </span>
                  <button type="button" class="tdb-link-btn" (click)="section.videoUrl = ''; emitChange()">Use external link instead</button>
                </div>
              } @else {
                <input
                  type="text"
                  inputmode="url"
                  class="tdb-field-input"
                  [(ngModel)]="section.videoUrl"
                  (ngModelChange)="emitChange()"
                  placeholder="https://www.youtube.com/watch?v=... or https://vimeo.com/..."
                />
                @if (section.videoUrl?.trim() && !isValidVideoUrl(section.videoUrl)) {
                  <p class="tdb-field-error">Enter a valid YouTube, Vimeo, or direct MP4/WebM link so readers can play the demo.</p>
                }
              }

              <div class="tdb-two-col">
                <div class="tdb-field-group">
                  <label class="tdb-field-label">Video title (optional)</label>
                  <input type="text" class="tdb-field-input" [(ngModel)]="section.videoTitle" (ngModelChange)="emitChange()" placeholder="e.g. 90-second product walkthrough" />
                </div>
                <div class="tdb-field-group">
                  <label class="tdb-field-label">Walkthrough summary (optional)</label>
                  <input type="text" class="tdb-field-input" [(ngModel)]="section.videoDescription" (ngModelChange)="emitChange()" placeholder="What viewers will learn" />
                </div>
              </div>

              @if (section.videoPosterUrl?.trim() && isInternalMediaPath(section.videoPosterUrl)) {
                <div class="tdb-media-badge-row">
                  <span class="tdb-media-badge">
                    <tdb-icon name="image" [size]="13" />
                    <span>Poster thumbnail attached</span>
                  </span>
                  <button type="button" class="tdb-link-btn" (click)="section.videoPosterUrl = ''; emitChange()">Remove poster</button>
                </div>
              } @else {
                <input
                  type="text"
                  inputmode="url"
                  class="tdb-field-input tdb-input--sm"
                  [(ngModel)]="section.videoPosterUrl"
                  (ngModelChange)="emitChange()"
                  placeholder="Optional poster thumbnail URL (https://...)"
                />
              }
            </div>
          }

          <!-- 6. GETTING STARTED -->
          @else if (section.type === 'getting_started') {
            <div class="tdb-item-stack">
              @for (step of (section.steps || []); track step.id; let sti = $index) {
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <span class="tdb-subcard__label">Step {{ sti + 1 }}</span>
                    <div class="tdb-subcard__actions">
                      @if (canUploadMedia()) {
                        <label class="tdb-upload-chip">
                          <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadStepImage(step, $event)" />
                          <tdb-icon name="image" [size]="12" />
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
                      <input type="text" class="tdb-field-input" [(ngModel)]="step.codeLanguage" (ngModelChange)="emitChange()" placeholder="e.g. bash, json, typescript" />
                    </div>
                    <div class="tdb-field-group">
                      <label class="tdb-field-label">Command or code snippet (optional)</label>
                      <input type="text" class="tdb-field-input tdb-mono" [(ngModel)]="step.code" (ngModelChange)="emitChange()" placeholder="npm install ..." />
                    </div>
                  </div>
                  @if (step.imageUrl?.trim()) {
                    <div class="tdb-media-attach">
                      @if (!isBrokenImage(step.id + '-step')) {
                        <img [src]="step.imageUrl" [alt]="step.imageAlt || 'Step screenshot'" class="tdb-shot-thumb tdb-shot-thumb--sm" (error)="markBrokenImage(step.id + '-step')" />
                      }
                      <div class="tdb-media-attach__meta">
                        <div class="tdb-media-badge-row">
                          <span class="tdb-media-badge">
                            <tdb-icon name="image" [size]="13" />
                            <span>Step screenshot attached</span>
                          </span>
                          <button type="button" class="tdb-link-btn" (click)="step.imageUrl = ''; emitChange()">Remove</button>
                        </div>
                        <input type="text" class="tdb-field-input tdb-input--sm" [(ngModel)]="step.imageAlt" (ngModelChange)="emitChange()" placeholder="Step visual alt description" />
                      </div>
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
            <div class="tdb-item-stack">
              @for (bullet of (section.bullets || []); track $index; let bi = $index) {
                <div class="tdb-subcard tdb-row-inline">
                  <input
                    type="text"
                    class="tdb-field-input"
                    [ngModel]="section.bullets![bi]"
                    (ngModelChange)="section.bullets![bi] = $event; emitChange()"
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
            <button type="button" class="tdb-add-item-btn" (click)="addBullet()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Advantage</span>
            </button>
          }

          <!-- 8. LIMITATIONS -->
          @else if (section.type === 'limitations') {
            <div class="tdb-item-stack">
              @for (lim of (section.limitations || []); track lim.id; let li = $index) {
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <span class="tdb-subcard__label">Limitation {{ li + 1 }}</span>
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
                  <div class="tdb-two-col">
                    <div class="tdb-field-group">
                      <label class="tdb-field-label">Limitation headline</label>
                      <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="lim.title" (ngModelChange)="emitChange()" placeholder="e.g. Browser file size cap" />
                    </div>
                    <div class="tdb-field-group">
                      <label class="tdb-field-label">Category (optional)</label>
                      <input type="text" class="tdb-field-input" [(ngModel)]="lim.category" (ngModelChange)="emitChange()" placeholder="e.g. Performance, Auth" />
                    </div>
                  </div>
                  <div class="tdb-field-group">
                    <label class="tdb-field-label">Explanation</label>
                    <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="lim.explanation" (ngModelChange)="emitChange()" placeholder="Explain the restriction or missing capability clearly."></textarea>
                  </div>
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
            <div class="tdb-item-stack">
              @for (plan of (section.plans || []); track plan.id; let pi = $index) {
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <label class="tdb-checkbox-label">
                      <input type="checkbox" [(ngModel)]="plan.recommended" (ngModelChange)="emitChange()" />
                      <span>Highlight as recommended plan</span>
                    </label>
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
                  <div class="tdb-two-col">
                    <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="plan.name" (ngModelChange)="emitChange()" placeholder="Plan name (e.g. Starter, Team, Enterprise)" />
                    <div class="tdb-segmented">
                      <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="plan.pricingMode === 'free'" (click)="plan.pricingMode = 'free'; emitChange()">Free</button>
                      <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="plan.pricingMode === 'amount'" (click)="plan.pricingMode = 'amount'; emitChange()">Price</button>
                      <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="plan.pricingMode === 'contact'" (click)="plan.pricingMode = 'contact'; emitChange()">Contact</button>
                      <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="plan.pricingMode === 'unspecified'" (click)="plan.pricingMode = 'unspecified'; emitChange()">Unknown</button>
                    </div>
                  </div>
                  @if (plan.pricingMode === 'amount') {
                    <div class="tdb-two-col">
                      <input type="text" class="tdb-field-input" [(ngModel)]="plan.priceLabel" (ngModelChange)="emitChange()" placeholder="Price (e.g. $19)" />
                      <input type="text" class="tdb-field-input" [(ngModel)]="plan.billingPeriod" (ngModelChange)="emitChange()" placeholder="Billing period (e.g. month, year, one-time)" />
                    </div>
                  }
                  <input type="text" class="tdb-field-input" [(ngModel)]="plan.description" (ngModelChange)="emitChange()" placeholder="Short summary of who this plan suits" />
                  <textarea
                    class="tdb-field-textarea"
                    rows="2"
                    [ngModel]="(plan.features || []).join('\n')"
                    (ngModelChange)="plan.features = splitLines($event); emitChange()"
                    placeholder="Included features (one per line)..."
                  ></textarea>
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
                      <input type="text" class="tdb-field-input" [ngModel]="section.pros![pri]" (ngModelChange)="section.pros![pri] = $event; emitChange()" placeholder="Add a strength..." />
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
                <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="(section.pros = section.pros || []).push(''); emitChange()">
                  <tdb-icon name="plus" [size]="13" />
                  <span>Add Pro</span>
                </button>
              </div>

              <div class="tdb-subcard">
                <span class="tdb-subcard__label">Trade-offs (Cons)</span>
                <div class="tdb-item-stack">
                  @for (con of (section.cons || []); track $index; let ci = $index) {
                    <div class="tdb-row-inline">
                      <input type="text" class="tdb-field-input" [ngModel]="section.cons![ci]" (ngModelChange)="section.cons![ci] = $event; emitChange()" placeholder="Add a trade-off..." />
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
                <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="(section.cons = section.cons || []).push(''); emitChange()">
                  <tdb-icon name="plus" [size]="13" />
                  <span>Add Con</span>
                </button>
              </div>
            </div>
          }

          <!-- 11. ALTERNATIVES -->
          @else if (section.type === 'alternatives') {
            <div class="tdb-item-stack">
              @for (alt of (section.alternatives || []); track alt.id; let ai = $index) {
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <span class="tdb-subcard__label">Alternative {{ ai + 1 }}</span>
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
                  <div class="tdb-two-col">
                    <input type="text" class="tdb-field-input tdb-field-input--title" [(ngModel)]="alt.name" (ngModelChange)="emitChange()" placeholder="Tool name (e.g. Insomnia)" />
                    <input type="text" class="tdb-field-input" [(ngModel)]="alt.pricingLabel" (ngModelChange)="emitChange()" placeholder="Optional pricing badge (e.g. Open Source)" />
                  </div>
                  <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="alt.url" (ngModelChange)="emitChange()" placeholder="Optional URL (https://...)" />
                  <input type="text" class="tdb-field-input" [(ngModel)]="alt.description" (ngModelChange)="emitChange()" placeholder="How it compares to your tool..." />
                </div>
              }
            </div>
            <button type="button" class="tdb-add-item-btn" (click)="addAlternative()">
              <tdb-icon name="plus" [size]="14" />
              <span>Add Alternative</span>
            </button>
          }

          <!-- 12. COMPARISON TABLE -->
          @else if (section.type === 'comparison_table') {
            <div class="tdb-inline-bar">
              <span class="tdb-field-label">Columns (Tools / Plans)</span>
              <button type="button" class="tdb-add-item-btn tdb-add-item-btn--compact" (click)="addComparisonColumn()">
                <tdb-icon name="plus" [size]="13" />
                <span>Add Column</span>
              </button>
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
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <input
                      type="text"
                      class="tdb-field-input tdb-field-input--title"
                      [(ngModel)]="row.attribute"
                      (ngModelChange)="emitChange()"
                      placeholder="Comparison attribute (e.g. Offline support, Max upload)"
                    />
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
            <div class="tdb-item-stack">
              @for (item of (section.faqs || []); track item.id; let fqi = $index) {
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <span class="tdb-subcard__label">Question {{ fqi + 1 }}</span>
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
                    <button type="button" class="tdb-link-btn" (click)="section.ctaPrimaryLabel = 'Launch Tool'; section.ctaPrimaryUrl = launchUrl; emitChange()">Use Launch URL</button>
                  }
                  @if (websiteUrl) {
                    <button type="button" class="tdb-link-btn" (click)="section.ctaPrimaryLabel = 'Visit Official Website'; section.ctaPrimaryUrl = websiteUrl; emitChange()">Use Website URL</button>
                  }
                </div>
              </div>
              <div class="tdb-two-col">
                <input type="text" class="tdb-field-input" [(ngModel)]="section.ctaPrimaryLabel" (ngModelChange)="emitChange()" placeholder="Button label (e.g. Visit Official Website)" />
                <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="section.ctaPrimaryUrl" (ngModelChange)="emitChange()" placeholder="https://..." />
              </div>
              @if (section.ctaPrimaryUrl?.trim() && !isSafeUrl(section.ctaPrimaryUrl)) {
                <p class="tdb-field-error">Primary button URL must start with http:// or https://.</p>
              }
              <div class="tdb-segmented">
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="(section.ctaPrimaryStyle || 'primary') === 'primary'" (click)="section.ctaPrimaryStyle = 'primary'; emitChange()">Primary</button>
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="section.ctaPrimaryStyle === 'secondary'" (click)="section.ctaPrimaryStyle = 'secondary'; emitChange()">Secondary</button>
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="section.ctaPrimaryStyle === 'outline'" (click)="section.ctaPrimaryStyle = 'outline'; emitChange()">Outline</button>
              </div>
            </div>
            <div class="tdb-two-col">
              <input type="text" class="tdb-field-input" [(ngModel)]="section.ctaSecondaryLabel" (ngModelChange)="emitChange()" placeholder="Optional secondary button label" />
              <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="section.ctaSecondaryUrl" (ngModelChange)="emitChange()" placeholder="Optional secondary URL" />
            </div>
          }

          <!-- 15. CUSTOM RICH CONTENT BLOCKS -->
          @else if (section.type === 'custom') {
            <div class="tdb-item-stack">
              @for (blk of (section.blocks || []); track blk.id; let bi = $index) {
                <div class="tdb-subcard">
                  <div class="tdb-subcard__head">
                    <span class="docs-badge docs-badge--draft">{{ blk.type }}</span>
                    <div class="tdb-subcard__actions">
                      @if ((blk.type === 'image' || blk.type === 'diagram') && canUploadMedia()) {
                        <label class="tdb-upload-chip">
                          <input type="file" accept="image/*" class="tdb-visually-hidden" (change)="onUploadCustomBlockMedia(blk, 'image', $event)" />
                          <tdb-icon name="upload" [size]="12" />
                          <span>{{ blk.url ? 'Replace Image' : 'Upload Image' }}</span>
                          <docs-tooltip text="Upload image file" />
                        </label>
                      } @else if (blk.type === 'video' && canUploadMedia()) {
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

                  @if (blk.type === 'paragraph' || blk.type === 'heading1' || blk.type === 'heading2' || blk.type === 'quote' || blk.type === 'callout') {
                    <textarea class="tdb-field-textarea" rows="2" [(ngModel)]="blk.text" (ngModelChange)="emitChange()" placeholder="Enter text content..."></textarea>
                  } @else if (blk.type === 'code') {
                    <input type="text" class="tdb-field-input tdb-input--sm" [(ngModel)]="blk.codeLanguage" (ngModelChange)="emitChange()" placeholder="Language (auto, json, typescript, bash, python...)" />
                    <textarea class="tdb-field-textarea tdb-mono" rows="4" [(ngModel)]="blk.text" (ngModelChange)="emitChange()" placeholder="Paste or type code snippet..."></textarea>
                  } @else if (blk.type === 'image' || blk.type === 'diagram') {
                    @if (blk.url?.trim() && isInternalMediaPath(blk.url)) {
                      <div class="tdb-media-attach">
                        @if (!isBrokenImage(blk.id)) {
                          <img [src]="blk.url" [alt]="blk.alt || 'Attached image'" class="tdb-shot-thumb tdb-shot-thumb--sm" (error)="markBrokenImage(blk.id)" />
                        }
                        <div class="tdb-media-attach__meta">
                          <div class="tdb-media-badge-row">
                            <span class="tdb-media-badge">
                              <tdb-icon name="image" [size]="13" />
                              <span>{{ blk.type === 'diagram' ? 'Diagram attached' : 'Image attached' }}</span>
                            </span>
                            <button type="button" class="tdb-link-btn" (click)="blk.url = ''; emitChange()">Use external URL instead</button>
                          </div>
                        </div>
                      </div>
                    } @else {
                      <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="blk.url" (ngModelChange)="resetBrokenImage(blk.id); emitChange()" placeholder="Image / diagram URL or upload above" />
                    }
                    <div class="tdb-two-col">
                      <input type="text" class="tdb-field-input" [(ngModel)]="blk.alt" (ngModelChange)="emitChange()" placeholder="Accessible alt text *" />
                      <input type="text" class="tdb-field-input" [(ngModel)]="blk.caption" (ngModelChange)="emitChange()" placeholder="Caption (optional)" />
                    </div>
                  } @else if (blk.type === 'video') {
                    @if (blk.url?.trim() && isInternalMediaPath(blk.url)) {
                      <div class="tdb-media-badge-row">
                        <span class="tdb-media-badge">
                          <tdb-icon name="video" [size]="13" />
                          <span>Uploaded video attached</span>
                        </span>
                        <button type="button" class="tdb-link-btn" (click)="blk.url = ''; emitChange()">Use external link instead</button>
                      </div>
                    } @else {
                      <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="blk.url" (ngModelChange)="onCustomVideoUrlChange(blk); emitChange()" placeholder="YouTube, Vimeo, or MP4 URL (or upload above)" />
                    }
                    <input type="text" class="tdb-field-input" [(ngModel)]="blk.caption" (ngModelChange)="emitChange()" placeholder="Caption (optional)" />
                  } @else if (blk.type === 'link_card' || blk.type === 'button_cta') {
                    <div class="tdb-two-col">
                      <input type="text" class="tdb-field-input" [(ngModel)]="blk.linkTitle" (ngModelChange)="blk.text = $event; emitChange()" placeholder="Link or button label" />
                      <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="blk.url" (ngModelChange)="emitChange()" placeholder="Destination URL (https://...)" />
                    </div>
                  } @else if (blk.type === 'presentation' || blk.type === 'embed') {
                    <input type="text" inputmode="url" class="tdb-field-input" [(ngModel)]="blk.url" (ngModelChange)="emitChange()" placeholder="Presentation or embed URL (https://...)" />
                    <input type="text" class="tdb-field-input" [(ngModel)]="blk.caption" (ngModelChange)="emitChange()" placeholder="Title or caption" />
                  } @else if (blk.type === 'table') {
                    <textarea
                      class="tdb-field-textarea tdb-mono"
                      rows="3"
                      [ngModel]="formatTableCsv(blk)"
                      (ngModelChange)="updateTableFromCsv(blk, $event); emitChange()"
                      placeholder="Column 1 | Column 2&#10;Value A | Value B"
                    ></textarea>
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
        </div>
      }
    </div>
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
  readonly uploadingMedia = signal<boolean>(false);
  readonly brokenImageMap = signal<Record<string, boolean>>({});
  readonly resolvingUrlMap = signal<Record<string, boolean>>({});
  private urlResolveTimers: Record<string, ReturnType<typeof setTimeout>> = {};
  private iframeSafeCache = new Map<string, SafeResourceUrl>();

  ngOnDestroy(): void {
    for (const key of Object.keys(this.urlResolveTimers)) {
      clearTimeout(this.urlResolveTimers[key]);
    }
    this.urlResolveTimers = {};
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

  showTypeTag(): boolean {
    return (this.section.title || '').trim().toLowerCase() !== this.typeLabel().trim().toLowerCase();
  }

  guidance(): string {
    return getSectionTemplateMeta(this.section.type)?.guidance || '';
  }

  toggleCollapse(): void {
    this.section.collapsed = !this.section.collapsed;
    this.emitChange();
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
    const itemEl = (event?.currentTarget as HTMLElement | null)?.closest('.tdb-subcard, .tdb-row-inline') as HTMLElement | null;
    const container = itemEl?.parentElement ?? null;
    runFlipReorder(
      container,
      ':scope > .tdb-subcard, :scope > .tdb-row-inline',
      () => {
        const item = arr[idx];
        arr.splice(idx, 1);
        arr.splice(target, 0, item);
        this.emitChange();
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
        arr.splice(idx, 1);
        this.emitChange();
      },
      trackByIndex ? { deletedIndex: idx } : {}
    );
  }

  private async uploadResourceFile(file: File, kind: 'IMAGE' | 'VIDEO'): Promise<string | null> {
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
      const msg = (err as { error?: { message?: string } })?.error?.message || `Could not upload ${file.name}`;
      this.toast.error('Upload failed', msg);
      return null;
    } finally {
      this.uploadingMedia.set(false);
    }
  }

  addFeature(): void {
    this.section.features = this.section.features || [];
    this.section.features.push({ id: this.uid(), title: '', description: '', icon: 'sparkles' });
    this.emitChange();
  }

  addUseCase(): void {
    this.section.useCases = this.section.useCases || [];
    this.section.useCases.push({ id: this.uid(), title: '', audience: '', description: '' });
    this.emitChange();
  }

  async onUploadUseCaseImage(uc: NonNullable<ToolDocSection['useCases']>[number], event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = await this.uploadResourceFile(file, 'IMAGE');
    if (url) {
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
    this.section.overviewMediaUrl = '';
    this.section.overviewMediaAlt = '';
    this.section.overviewMediaCaption = '';
    this.resetBrokenImage(this.section.id + '-overview');
    this.emitChange();
  }

  addScreenshot(): void {
    this.section.screenshots = this.section.screenshots || [];
    this.section.screenshots.push({ id: this.uid(), url: '', alt: '', caption: '' });
    this.emitChange();
  }

  switchShotToExternalUrl(shot: NonNullable<ToolDocSection['screenshots']>[number]): void {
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
        this.section.screenshots.push({
          id: this.uid(),
          url,
          alt: file.name.replace(/\.[^/.]+$/, ''),
          caption: ''
        });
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
    this.section.steps = this.section.steps || [];
    this.section.steps.push({ id: this.uid(), title: '', description: '', code: '', codeLanguage: 'bash' });
    this.emitChange();
  }

  addBullet(): void {
    this.section.bullets = this.section.bullets || [];
    this.section.bullets.push('');
    this.emitChange();
  }

  addLimitation(): void {
    this.section.limitations = this.section.limitations || [];
    this.section.limitations.push({ id: this.uid(), title: '', category: '', explanation: '' });
    this.emitChange();
  }

  addPlan(): void {
    this.section.plans = this.section.plans || [];
    this.section.plans.push({
      id: this.uid(),
      name: '',
      pricingMode: 'free',
      priceLabel: '',
      billingPeriod: '',
      description: '',
      features: [''],
      recommended: false
    });
    this.emitChange();
  }

  splitLines(val: string): string[] {
    return val.split('\n');
  }

  addAlternative(): void {
    this.section.alternatives = this.section.alternatives || [];
    this.section.alternatives.push({ id: this.uid(), name: '', description: '', url: '', pricingLabel: '' });
    this.emitChange();
  }

  addComparisonColumn(): void {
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
    const colCount = Math.max(1, (this.section.comparisonColumns || []).length);
    this.section.comparisonRows = this.section.comparisonRows || [];
    this.section.comparisonRows.push({ id: this.uid(), attribute: '', values: new Array(colCount).fill('') });
    this.emitChange();
  }

  addFaq(): void {
    this.section.faqs = this.section.faqs || [];
    this.section.faqs.push({ id: this.uid(), question: '', answer: '' });
    this.emitChange();
  }

  addCustomBlock(type: DocBlockType): void {
    this.section.blocks = this.section.blocks || [];
    const block: DocBlock = { id: this.uid(), type, text: '' };
    if (type === 'code') block.codeLanguage = 'auto';
    if (type === 'callout') block.calloutType = 'info';
    if (type === 'table') {
      block.tableData = { headerRow: true, rows: [['Criteria', 'Details'], ['', '']], alignments: ['left', 'left'] };
    }
    if (type === 'button_cta') block.buttonStyle = 'primary';
    this.section.blocks.push(block);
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
