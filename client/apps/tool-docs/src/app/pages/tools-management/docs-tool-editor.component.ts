// client/apps/tool-docs/src/app/pages/tools-management/docs-tool-editor.component.ts

import {
  Component,
  inject,
  OnInit,
  OnDestroy,
  signal,
  computed,
  HostListener,
  ElementRef,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { ToolManagementService } from '../../services/tool-management.service';
import { DocsToastService, formatDocsErrorMessage } from '../../services/docs-toast.service';
import { ComponentCanDeactivate } from '../../guards/pending-changes.guard';
import {
  CreateToolPayload,
  SaveToolDocumentationPayload,
  ToolItem,
  ToolPricingType
} from '../../models/content-management.model';
import {
  PreviewViewportMode,
  ToolDocSection,
  ToolTemplateDefinition
} from '../../models/tool-doc.model';
import {
  TOOL_PLATFORM_OPTIONS,
  TOOL_SECTION_TEMPLATES,
  getSectionTemplateMeta
} from '../../utils/tool-doc-templates.util';
import { buildToolQualityChecklist, isValidHttpOrMediaUrl } from '../../utils/tool-doc-quality.util';
import { animateVerticalScroll, measureScrollVisibility } from '../../utils/docs-scroll.util';
import { runAnimatedDelete, runFlipReorder, startLivePointerDrag, syncSlidingPillIndicator } from '../../utils/docs-reorder-animation.util';
import { ToolDocRendererComponent } from '../../components/tool-doc-renderer/tool-doc-renderer.component';
import { DocsTooltipComponent } from '../../components/docs-tooltip/docs-tooltip.component';
import { ToolTemplateLibraryComponent } from './tool-template-library.component';
import { ToolSectionEditorComponent } from './tool-section-editor.component';

interface BuilderSnapshot {
  name: string;
  tagline: string;
  description: string;
  categorySlug: string;
  developer: string;
  pricingType: string;
  isOpenSource: boolean;
  websiteUrl: string;
  launchUrl: string;
  documentationUrl: string;
  githubUrl: string;
  logoUrl: string;
  coverUrl: string;
  platforms: string[];
  seoTitle: string;
  seoDescription: string;
  docSections: ToolDocSection[];
}

@Component({
  selector: 'app-docs-tool-editor',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    ToolDocRendererComponent,
    ToolTemplateLibraryComponent,
    ToolSectionEditorComponent,
    DocsTooltipComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tdb-shell" (click)="closeCategoryMenu()">
      <!-- ── Sticky Top Builder Bar ────────────────────────────────────── -->
      <header class="tdb-topbar">
        <div class="tdb-topbar__start">
          <a routerLink="/tools-admin" class="docs-editor__back-link docs-tooltip-below" aria-label="Return to Tools">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m15 18-6-6 6-6" />
            </svg>
            <span>Tools</span>
            <docs-tooltip text="Return to Tools" />
          </a>
          <span class="docs-editor__divider">/</span>
          <span class="tdb-topbar__name">{{ name || 'New Tool' }}</span>
          <span
            class="docs-badge"
            [ngClass]="toolStatus() === 'ACTIVE' ? 'docs-badge--published' : 'docs-badge--draft'"
          >
            {{ statusBadgeLabel() }}
          </span>
        </div>

        <!-- 3 Clear Workspace Areas -->
        <nav class="tdb-area-tabs" role="tablist" aria-label="Tool documentation areas">
          <span class="tdb-area-tabs__indicator" aria-hidden="true"></span>
          <button
            type="button"
            role="tab"
            class="tdb-area-tabs__btn"
            [class.tdb-area-tabs__btn--active]="activeArea() === 'info'"
            [attr.aria-selected]="activeArea() === 'info'"
            (click)="setArea('info')"
          >
            Tool Info
          </button>
          <button
            type="button"
            role="tab"
            class="tdb-area-tabs__btn"
            [class.tdb-area-tabs__btn--active]="activeArea() === 'builder'"
            [attr.aria-selected]="activeArea() === 'builder'"
            (click)="setArea('builder')"
          >
            Builder ({{ docSections().length }})
          </button>
          <button
            type="button"
            role="tab"
            class="tdb-area-tabs__btn"
            [class.tdb-area-tabs__btn--active]="activeArea() === 'preview'"
            [attr.aria-selected]="activeArea() === 'preview'"
            (click)="setArea('preview')"
          >
            Preview
          </button>
        </nav>

        <!-- Actions: Undo/Redo, Save Status, Checklist, Save Draft, Publish -->
        <div class="tdb-topbar__actions">
          <div class="tdb-history-btns">
            <button
              type="button"
              class="docs-icon-button docs-tooltip-below"
              (click)="undo()"
              [disabled]="undoStack.length === 0"
              aria-label="Undo"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M3 7v6h6" />
                <path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" />
              </svg>
              <docs-tooltip text="Undo (Ctrl+Z)" />
            </button>
            <button
              type="button"
              class="docs-icon-button docs-tooltip-below"
              (click)="redo()"
              [disabled]="redoStack.length === 0"
              aria-label="Redo"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 7v6h-6" />
                <path d="M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3L21 13" />
              </svg>
              <docs-tooltip text="Redo (Ctrl+Y)" />
            </button>
          </div>

          <div class="tdb-save-pill" aria-live="polite">
            @if (saveState() === 'saving') {
              <span class="docs-editor__status-text docs-editor__status-text--saving">Saving…</span>
            } @else if (saveState() === 'error') {
              <button type="button" class="docs-editor__retry-btn" (click)="saveDraft()">Save failed · Retry</button>
            } @else if (saveState() === 'dirty') {
              <span class="docs-editor__status-text docs-editor__status-text--dirty">Unsaved</span>
            } @else {
              <span class="docs-editor__status-text docs-editor__status-text--saved">✓ Saved</span>
            }
          </div>

          <button
            type="button"
            class="docs-button docs-button--secondary docs-button--sm"
            (click)="checklistOpen.set(true)"
            aria-label="Quality checklist"
          >
            <span>Quality</span>
            @if (qualityIssueCount() > 0) {
              <span class="tdb-count-pill">{{ qualityIssueCount() }}</span>
            }
          </button>

          <button
            type="button"
            class="docs-button docs-button--secondary docs-button--sm"
            (click)="saveDraft()"
            [disabled]="saveState() === 'saving'"
          >
            Save Draft
          </button>

          <button
            type="button"
            class="docs-button docs-button--primary docs-button--sm"
            (click)="openPublishModal()"
            [disabled]="publishing()"
          >
            {{ toolStatus() === 'ACTIVE' ? 'Update Published' : 'Publish Tool' }}
          </button>
        </div>
      </header>

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- AREA A: TOOL INFORMATION                                          -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @if (isInitialLoading()) {
        <main class="tdb-info-workspace tdb-workspace-skeleton" aria-busy="true" aria-label="Loading tool documentation">
          <div class="docs-skeleton--card">
            <div class="docs-skeleton docs-skeleton__line docs-skeleton__line--lg"></div>
            <div class="docs-skeleton docs-skeleton__line"></div>
            <div class="docs-skeleton docs-skeleton__line docs-skeleton__line--sm"></div>
          </div>
          <div class="docs-skeleton--card">
            <div class="docs-skeleton docs-skeleton__line docs-skeleton__line--lg"></div>
            <div class="docs-skeleton docs-skeleton__line"></div>
            <div class="docs-skeleton docs-skeleton__line"></div>
          </div>
        </main>
      } @else if (loadError()) {
        <main class="tdb-info-workspace">
          <div class="docs-load-error" role="alert">
            <h1 class="docs-load-error__title">Could not load tool documentation</h1>
            <p class="docs-load-error__desc">{{ loadError() }}</p>
            <div class="docs-load-error__actions">
              <button type="button" class="docs-button docs-button--primary docs-button--sm" (click)="retryLoadTool()">
                Retry
              </button>
              <a routerLink="/tools-admin" class="docs-button docs-button--secondary docs-button--sm">
                Back to Tools
              </a>
            </div>
          </div>
        </main>
      } @else if (activeArea() === 'info') {
        <main class="tdb-info-workspace">
          <section class="tdb-panel">
            <header class="tdb-panel__header">
              <h1 class="tdb-panel__title">Tool Information</h1>
            </header>

            <div class="tdb-form-grid">
              <div class="docs-form-group">
                <label class="docs-form-label" for="tdb-name">Tool Name *</label>
                <input
                  id="tdb-name"
                  type="text"
                  class="docs-input"
                  [(ngModel)]="name"
                  (ngModelChange)="onNameChange($event)"
                  placeholder="e.g. DataLens, Postman, Figma"
                  required
                />
              </div>

              <div class="docs-form-group">
                <label class="docs-form-label" for="tdb-slug">Documentation URL Slug *</label>
                <input
                  id="tdb-slug"
                  type="text"
                  class="docs-input"
                  [(ngModel)]="slug"
                  (ngModelChange)="onSlugChange($event)"
                  [disabled]="isExisting()"
                  placeholder="datalens"
                  required
                />
                @if (isExisting() && slug.trim()) {
                  <span class="tdb-field-hint">Public path: /t/{{ slug }}</span>
                } @else if (!isExisting() && slug.trim()) {
                  <span class="tdb-field-hint" [class.tdb-field-error]="slugAvailable() === false">
                    @if (slugAvailable() === false) {
                      Slug "/t/{{ slug }}" is already taken. Choose another unique slug.
                    } @else if (slugAvailable() === true) {
                      Available · Public path: /t/{{ slug }}
                    }
                  </span>
                }
              </div>

              <div class="docs-form-group">
                <label class="docs-form-label" for="tdb-developer">Developer / Company</label>
                <input
                  id="tdb-developer"
                  type="text"
                  class="docs-input"
                  [(ngModel)]="developer"
                  (ngModelChange)="markDirty()"
                  placeholder="e.g. Acklet Labs or Linear Inc."
                />
              </div>

              <!-- Styled Category Picker (no native <select>) -->
              <div class="docs-form-group">
                <label class="docs-form-label">Category *</label>
                <div class="tdb-dropdown" (click)="$event.stopPropagation()">
                  <button
                    type="button"
                    class="tdb-dropdown__trigger"
                    (click)="categoryMenuOpen.set(!categoryMenuOpen())"
                    aria-haspopup="listbox"
                    [attr.aria-expanded]="categoryMenuOpen()"
                  >
                    <span>{{ selectedCategoryName() }}</span>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                  @if (categoryMenuOpen()) {
                    <div class="tdb-dropdown__menu" role="listbox">
                      @for (cat of toolService.categories(); track cat.id) {
                        <button
                          type="button"
                          role="option"
                          class="tdb-dropdown__option"
                          [class.tdb-dropdown__option--selected]="categorySlug === cat.slug"
                          (click)="selectCategory(cat.slug)"
                        >
                          <span>{{ cat.name }}</span>
                          @if (categorySlug === cat.slug) {
                            <span>✓</span>
                          }
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>
            </div>

            <div class="docs-form-group">
              <label class="docs-form-label" for="tdb-tagline">One-Line Tagline</label>
              <input
                id="tdb-tagline"
                type="text"
                class="docs-input"
                [(ngModel)]="tagline"
                (ngModelChange)="markDirty()"
                placeholder="e.g. Fast JSON formatter and schema validator"
              />
            </div>

            <div class="docs-form-group">
              <label class="docs-form-label" for="tdb-desc">Short Description</label>
              <textarea
                id="tdb-desc"
                class="docs-textarea"
                rows="3"
                [(ngModel)]="description"
                (ngModelChange)="markDirty()"
                placeholder="Brief overview for directory cards and the page intro..."
              ></textarea>
            </div>
          </section>

          <!-- Pricing Model & Supported Platforms -->
          <section class="tdb-panel">
            <h2 class="tdb-panel__sub">Pricing & Platforms</h2>
            <div class="docs-form-group">
              <span class="docs-form-label">Pricing Model</span>
              <div class="tdb-pill-group">
                @for (pm of pricingOptions; track pm.value) {
                  <button
                    type="button"
                    class="tdb-cat-pill"
                    [class.tdb-cat-pill--active]="pricingType === pm.value"
                    (click)="setPricingType(pm.value)"
                  >
                    {{ pm.label }}
                  </button>
                }
              </div>
              <label class="tdb-checkbox-label">
                <input type="checkbox" [(ngModel)]="isOpenSource" (ngModelChange)="markDirty()" />
                <span>Open source project</span>
              </label>
            </div>

            <div class="docs-form-group">
              <span class="docs-form-label">Supported Platforms</span>
              <div class="tdb-pill-group">
                @for (plat of platformOptions; track plat) {
                  <button
                    type="button"
                    class="tdb-cat-pill"
                    [class.tdb-cat-pill--active]="platforms.includes(plat)"
                    (click)="togglePlatform(plat)"
                  >
                    {{ plat }}
                  </button>
                }
              </div>
            </div>
          </section>

          <!-- Brand Visuals (Logo & Cover Upload or URL) -->
          <section class="tdb-panel">
            <h2 class="tdb-panel__sub">Logo & Cover Image</h2>
            <div class="tdb-form-grid">
              <div class="docs-form-group">
                <div class="tdb-inline-bar">
                  <label class="docs-form-label" for="tdb-logo">Logo URL</label>
                  @if (isExisting() && slug) {
                    <label class="tdb-link-btn tdb-upload-btn" [class.tdb-upload-btn--busy]="uploadingAsset() === 'logo'">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        class="tdb-visually-hidden"
                        [disabled]="uploadingAsset() === 'logo'"
                        (change)="uploadAsset($event, 'logo')"
                      />
                      <span>{{ uploadingAsset() === 'logo' ? 'Uploading…' : 'Upload Logo' }}</span>
                    </label>
                  } @else {
                    <span class="tdb-upload-hint">Save draft to upload</span>
                  }
                </div>
                <input id="tdb-logo" type="text" inputmode="url" class="docs-input" [(ngModel)]="logoUrl" (ngModelChange)="markDirty()" placeholder="https://.../logo.png" />
                @if (logoUrl.trim() && isSafeUrl(logoUrl)) {
                  <div class="tdb-brand-preview">
                    <img [src]="logoUrl.trim()" alt="Tool logo preview" class="tdb-brand-preview__logo" />
                    <button type="button" class="tdb-link-btn" (click)="clearBrandAsset('logo')">Remove</button>
                  </div>
                }
              </div>

              <div class="docs-form-group">
                <div class="tdb-inline-bar">
                  <label class="docs-form-label" for="tdb-cover">Cover Banner URL</label>
                  @if (isExisting() && slug) {
                    <label class="tdb-link-btn tdb-upload-btn" [class.tdb-upload-btn--busy]="uploadingAsset() === 'cover'">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        class="tdb-visually-hidden"
                        [disabled]="uploadingAsset() === 'cover'"
                        (change)="uploadAsset($event, 'cover')"
                      />
                      <span>{{ uploadingAsset() === 'cover' ? 'Uploading…' : 'Upload Cover' }}</span>
                    </label>
                  } @else {
                    <span class="tdb-upload-hint">Save draft to upload</span>
                  }
                </div>
                <input id="tdb-cover" type="text" inputmode="url" class="docs-input" [(ngModel)]="coverUrl" (ngModelChange)="markDirty()" placeholder="https://.../cover.png" />
                @if (coverUrl.trim() && isSafeUrl(coverUrl)) {
                  <div class="tdb-brand-preview">
                    <img [src]="coverUrl.trim()" alt="Cover banner preview" class="tdb-brand-preview__cover" />
                    <button type="button" class="tdb-link-btn" (click)="clearBrandAsset('cover')">Remove</button>
                  </div>
                }
              </div>
            </div>
          </section>

          <!-- Product Links -->
          <section class="tdb-panel">
            <h2 class="tdb-panel__sub">Product Links</h2>
            <div class="tdb-form-grid">
              <div class="docs-form-group">
                <label class="docs-form-label" for="tdb-launch">Launch URL</label>
                <input id="tdb-launch" type="text" inputmode="url" class="docs-input" [(ngModel)]="launchUrl" (ngModelChange)="markDirty()" placeholder="https://app.example.com" />
                @if (launchUrl.trim() && !isSafeUrl(launchUrl)) {
                  <span class="tdb-field-error">Enter a valid http:// or https:// URL.</span>
                }
              </div>

              <div class="docs-form-group">
                <label class="docs-form-label" for="tdb-website">Official Website</label>
                <input id="tdb-website" type="text" inputmode="url" class="docs-input" [(ngModel)]="websiteUrl" (ngModelChange)="markDirty()" placeholder="https://example.com" />
                @if (websiteUrl.trim() && !isSafeUrl(websiteUrl)) {
                  <span class="tdb-field-error">Enter a valid http:// or https:// URL.</span>
                }
              </div>

              <div class="docs-form-group">
                <label class="docs-form-label" for="tdb-docs-url">Reference Docs</label>
                <input id="tdb-docs-url" type="text" inputmode="url" class="docs-input" [(ngModel)]="documentationUrl" (ngModelChange)="markDirty()" placeholder="https://docs.example.com" />
              </div>

              <div class="docs-form-group">
                <label class="docs-form-label" for="tdb-github">GitHub Repository</label>
                <input id="tdb-github" type="text" inputmode="url" class="docs-input" [(ngModel)]="githubUrl" (ngModelChange)="markDirty()" placeholder="https://github.com/org/repo" />
              </div>
            </div>
          </section>

          <!-- SEO Appearance -->
          <section class="tdb-panel">
            <h2 class="tdb-panel__sub">Search & Sharing (SEO)</h2>
            <div class="docs-form-group">
              <div class="tdb-inline-bar">
                <label class="docs-form-label" for="tdb-seo-title">SEO Title</label>
                <span class="tdb-char-counter">{{ seoTitle.length }}/70</span>
              </div>
              <input id="tdb-seo-title" type="text" maxlength="255" class="docs-input" [(ngModel)]="seoTitle" (ngModelChange)="markDirty()" placeholder="Tool Name — Acklet Docs" />
            </div>
            <div class="docs-form-group">
              <div class="tdb-inline-bar">
                <label class="docs-form-label" for="tdb-seo-desc">SEO Meta Description</label>
                <span class="tdb-char-counter">{{ seoDescription.length }}/160</span>
              </div>
              <textarea id="tdb-seo-desc" class="docs-textarea" maxlength="500" rows="2" [(ngModel)]="seoDescription" (ngModelChange)="markDirty()" placeholder="Search snippet describing this tool..."></textarea>
            </div>

            <div class="tdb-step-footer">
              <button type="button" class="docs-button docs-button--primary docs-button--md" (click)="setArea('builder')">
                Continue to Builder →
              </button>
            </div>
          </section>
        </main>
      }

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- AREA B: MODULAR DOCUMENTATION BUILDER                             -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @else if (activeArea() === 'builder') {
        <main class="tdb-builder-layout" [class.tdb-builder-layout--split]="splitPreviewEnabled()">
          <!-- Left: Modular Section Canvas -->
          <section class="tdb-builder-canvas">
            <div class="tdb-builder-toolbar">
              <div>
                <h1 class="tdb-panel__title">Documentation Builder</h1>
              </div>
              <div class="tdb-pill-group">
                <button
                  type="button"
                  class="docs-button docs-button--secondary docs-button--sm"
                  (click)="splitPreviewEnabled.set(!splitPreviewEnabled())"
                >
                  {{ splitPreviewEnabled() ? 'Hide Preview' : 'Split Preview' }}
                </button>
                <button
                  type="button"
                  class="docs-button docs-button--primary docs-button--sm"
                  (click)="templateLibraryOpen.set(true)"
                >
                  + Add Section
                </button>
              </div>
            </div>

            @if (docSections().length === 0) {
              <!-- Helpful First-Time Empty State -->
              <div class="tdb-empty-builder">
                <h2 class="tdb-empty-builder__title">Start building your tool documentation</h2>
                <p class="tdb-empty-builder__desc">
                  Add a starter section below or browse all templates.
                </p>
                <div class="tdb-empty-builder__quick">
                  @for (tpl of quickStartTemplates; track tpl.id) {
                    <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="addTemplate(tpl)">
                      + {{ tpl.shortLabel }}
                    </button>
                  }
                </div>
                <button type="button" class="docs-button docs-button--primary docs-button--md" (click)="templateLibraryOpen.set(true)">
                  Browse All Section Templates
                </button>
              </div>
            } @else {
              <div class="tdb-sections-list">
                @for (sec of docSections(); track sec.id; let idx = $index) {
                  <div
                    class="tdb-section-dropzone"
                    [attr.data-section-id]="sec.id"
                    [class.tdb-section-dropzone--over]="dragOverIndex() === idx"
                    (dragover)="onDragOver(idx, $event)"
                    (drop)="onDrop(idx, $event)"
                    (dragend)="draggedIndex.set(null); dragOverIndex.set(null)"
                  >
                    <app-tool-section-editor
                      [section]="sec"
                      [index]="idx"
                      [total]="docSections().length"
                      [toolSlug]="slug"
                      [isExistingTool]="isExisting()"
                      [websiteUrl]="websiteUrl"
                      [launchUrl]="launchUrl"
                      (willMutate)="pushUndoSnapshot()"
                      (willMutateTyping)="scheduleTypingSnapshot($event)"
                      (changed)="onSectionsMutated()"
                      (moveUp)="moveSection(idx, -1)"
                      (moveDown)="moveSection(idx, 1)"
                      (duplicate)="duplicateSection(idx)"
                      (remove)="removeSection(idx)"
                      (dragHandlePointerDown)="onSectionHandlePointerDown(sec.id, $event)"
                      (dragHandleKeyDown)="onSectionHandleKeyDown(sec.id, $event)"
                    />
                  </div>
                }
              </div>

              <div class="tdb-add-bottom">
                <button type="button" class="docs-button docs-button--secondary docs-button--md" (click)="templateLibraryOpen.set(true)">
                  + Add Another Section
                </button>
              </div>
            }
          </section>

          <!-- Optional Right Pane: Real-Time Split Preview -->
          @if (splitPreviewEnabled()) {
            <aside class="tdb-split-preview" aria-label="Real-time documentation preview">
              <div class="tdb-split-preview__bar">
                <span class="docs-form-label">Live Preview</span>
                <button type="button" class="tdb-link-btn" (click)="openInSeparateTab()">Open in New Tab ↗</button>
              </div>
              <div class="tdb-split-preview__frame">
                <app-tool-doc-renderer
                  [tool]="livePreviewTool()"
                  [sections]="docSections()"
                  [viewportMode]="'desktop'"
                  [showDraftBanner]="true"
                />
              </div>
            </aside>
          }
        </main>
      }

      <!-- ══════════════════════════════════════════════════════════════════ -->
      <!-- AREA C: DEDICATED RESPONSIVE LIVE PREVIEW                         -->
      <!-- ══════════════════════════════════════════════════════════════════ -->
      @else if (activeArea() === 'preview') {
        <main
          class="tdb-preview-workspace"
          [class.tdb-preview-workspace--full]="previewViewport() === 'full'"
          (scroll)="syncPreviewScrollButtons($event)"
        >
          <div class="tdb-preview-controls">
            <div class="tdb-pill-group tdb-preview-pills" role="group" aria-label="Preview device viewport">
              <span class="tdb-cat-slider" aria-hidden="true"></span>
              <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="previewViewport() === 'desktop'" (click)="setPreviewViewport('desktop')">Desktop</button>
              <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="previewViewport() === 'tablet'" (click)="setPreviewViewport('tablet')">Tablet (768px)</button>
              <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="previewViewport() === 'mobile'" (click)="setPreviewViewport('mobile')">Mobile (390px)</button>
              <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="previewViewport() === 'full'" (click)="setPreviewViewport('full')">Full-Page</button>
            </div>

            <div class="tdb-pill-group">
              <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="openInSeparateTab()">
                Open in New Tab ↗
              </button>
              <button type="button" class="docs-button docs-button--primary docs-button--sm" (click)="setArea('builder')">
                ← Back to Builder
              </button>
            </div>
          </div>

          <div
            class="tdb-preview-stage"
            [class.tdb-preview-stage--tablet]="previewViewport() === 'tablet'"
            [class.tdb-preview-stage--mobile]="previewViewport() === 'mobile'"
            [class.tdb-preview-stage--full]="previewViewport() === 'full'"
          >
            <app-tool-doc-renderer
              [tool]="livePreviewTool()"
              [sections]="docSections()"
              [viewportMode]="previewViewport()"
              [showDraftBanner]="true"
              [bannerMessage]="toolStatus() === 'ACTIVE' ? 'Live Draft Preview — public route serves the last published snapshot until you update.' : 'Draft Preview — unpublished content stays private and is hidden from public routes.'"
            />
          </div>

          <!-- Glassy Floating Scroll-Top & Scroll-Bottom Dock in Preview Tab -->
          @if (!templateLibraryOpen() && !checklistOpen() && (renderPreviewScrollTopBtn() || renderPreviewScrollBottomBtn())) {
            <div
              class="docs-editor__plus-dock"
              (mousedown)="$event.preventDefault(); $event.stopPropagation()"
              (click)="$event.stopPropagation()"
            >
              @if (renderPreviewScrollTopBtn()) {
                <button
                  type="button"
                  class="docs-editor__scroll-top-btn"
                  [class.docs-editor__scroll-top-btn--closing]="isPreviewScrollTopClosing()"
                  (animationend)="onPreviewScrollBtnAnimEnd('top', $event)"
                  (click)="scrollPreviewToTop()"
                  aria-label="Scroll to top"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m5 9 7-7 7 7" />
                    <path d="M12 16V2" />
                    <circle cx="12" cy="21" r="1" />
                  </svg>
                  <docs-tooltip text="Scroll to top" />
                </button>
              }
              @if (renderPreviewScrollBottomBtn()) {
                <button
                  type="button"
                  class="docs-editor__scroll-bottom-btn"
                  [class.docs-editor__scroll-bottom-btn--closing]="isPreviewScrollBottomClosing()"
                  (animationend)="onPreviewScrollBtnAnimEnd('bottom', $event)"
                  (click)="scrollPreviewToBottom()"
                  aria-label="Scroll to bottom"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 2v14" />
                    <path d="m19 9-7 7-7-7" />
                    <circle cx="12" cy="21" r="1" />
                  </svg>
                  <docs-tooltip text="Scroll to bottom" />
                </button>
              }
            </div>
          }
        </main>
      }

      <!-- ── Section Templates Library Modal ───────────────────────────── -->
      <app-tool-template-library
        [open]="templateLibraryOpen()"
        (closed)="templateLibraryOpen.set(false)"
        (templateSelected)="onTemplateSelected($event)"
      />

      <!-- ── Quality Checklist & Publish Modal ─────────────────────────── -->
      @if (checklistOpen()) {
        <div class="docs-dialog" (click)="checklistOpen.set(false)" role="dialog" aria-modal="true" aria-label="Documentation quality checklist">
          <div class="docs-dialog__backdrop"></div>
          <div class="tdb-checklist-modal" (click)="$event.stopPropagation()">
            <header class="tdb-library-modal__header">
              <div>
                <h2 class="tdb-library-modal__title">Quality Check</h2>
                <p class="tdb-library-modal__subtitle">
                  Optional sections never block publishing.
                </p>
              </div>
              <button type="button" class="docs-icon-button" (click)="checklistOpen.set(false)" aria-label="Close checklist">✕</button>
            </header>

            <ul class="tdb-checklist">
              @for (item of qualityChecklist(); track item.id) {
                <li class="tdb-checklist__item" [attr.data-status]="item.status">
                  <span class="tdb-checklist__dot" aria-hidden="true">
                    {{ item.status === 'pass' ? '✓' : item.status === 'error' ? '!' : '•' }}
                  </span>
                  <div class="tdb-checklist__body">
                    <strong>{{ item.label }}</strong>
                    <p>{{ item.message }}</p>
                  </div>
                  @if (item.status !== 'pass') {
                    <button type="button" class="tdb-link-btn" (click)="jumpToIssue(item.area, item.sectionId)">Fix</button>
                  }
                </li>
              }
            </ul>

            <footer class="tdb-checklist-footer">
              @if (toolStatus() === 'ACTIVE' && isExisting()) {
                <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="unpublishCurrentTool()" [disabled]="publishing()">
                  Unpublish to Draft
                </button>
              }
              <div class="tdb-pill-group">
                <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="checklistOpen.set(false)">
                  Keep Editing
                </button>
                <button
                  type="button"
                  class="docs-button docs-button--primary docs-button--sm"
                  (click)="confirmPublish()"
                  [disabled]="hasBlockingErrors() || publishing()"
                >
                  {{ publishing() ? 'Publishing...' : (toolStatus() === 'ACTIVE' ? 'Update & Publish' : 'Publish Documentation') }}
                </button>
              </div>
            </footer>
          </div>
        </div>
      }
    </div>
  `
})
export class DocsToolEditorComponent implements OnInit, OnDestroy, ComponentCanDeactivate {
  readonly toolService = inject(ToolManagementService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly toast = inject(DocsToastService);
  private readonly hostEl = inject(ElementRef<HTMLElement>, { optional: true });

  readonly isExisting = signal<boolean>(false);
  readonly isInitialLoading = signal<boolean>(false);
  readonly loadError = signal<string | null>(null);
  readonly uploadingAsset = signal<'logo' | 'cover' | null>(null);
  readonly toolStatus = signal<string>('DRAFT');
  readonly docVersion = signal<number>(1);
  readonly hasUnpublishedChanges = signal<boolean>(false);
  readonly saveState = signal<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  readonly publishing = signal<boolean>(false);

  readonly activeArea = signal<'info' | 'builder' | 'preview'>('info');
  readonly splitPreviewEnabled = signal<boolean>(true);
  readonly previewViewport = signal<PreviewViewportMode>('desktop');
  readonly templateLibraryOpen = signal<boolean>(false);
  readonly checklistOpen = signal<boolean>(false);
  readonly categoryMenuOpen = signal<boolean>(false);
  readonly slugAvailable = signal<boolean | null>(null);

  readonly draggedIndex = signal<number | null>(null);
  readonly dragOverIndex = signal<number | null>(null);

  readonly platformOptions = TOOL_PLATFORM_OPTIONS;
  readonly pricingOptions: Array<{ value: ToolPricingType; label: string }> = [
    { value: 'FREE', label: 'Free' },
    { value: 'FREEMIUM', label: 'Freemium' },
    { value: 'PAID', label: 'Paid' },
    { value: 'SUBSCRIPTION', label: 'Subscription' },
    { value: 'OPEN_SOURCE', label: 'Open Source' },
    { value: 'CONTACT', label: 'Contact for pricing' }
  ];
  readonly quickStartTemplates = TOOL_SECTION_TEMPLATES.slice(0, 5);

  // Core Tool Information fields
  name = '';
  slug = '';
  tagline = '';
  description = '';
  categorySlug = '';
  developer = '';
  pricingType = 'FREE';
  isOpenSource = false;
  websiteUrl = '';
  launchUrl = '';
  documentationUrl = '';
  githubUrl = '';
  logoUrl = '';
  coverUrl = '';
  platforms: string[] = [];
  seoTitle = '';
  seoDescription = '';

  readonly docSections = signal<ToolDocSection[]>([]);
  readonly liveRenderVersion = signal<number>(0);

  undoStack: BuilderSnapshot[] = [];
  redoStack: BuilderSnapshot[] = [];
  private slugSub?: Subscription;
  private autosaveSub?: Subscription;
  private slugSubject = new Subject<string>();
  private autosaveSubject = new Subject<void>();
  private typingHistoryTimer: ReturnType<typeof setTimeout> | null = null;
  private typingHistoryTarget: EventTarget | null = null;

  readonly livePreviewTool = computed<Partial<ToolItem>>(() => {
    this.liveRenderVersion();
    const cat = this.toolService.categories().find(c => c.slug === this.categorySlug);
    return {
      name: this.name,
      slug: this.slug,
      tagline: this.tagline,
      description: this.description,
      categorySlug: this.categorySlug,
      categoryName: cat?.name || this.categorySlug,
      developer: this.developer,
      pricingType: this.pricingType,
      isOpenSource: this.isOpenSource,
      websiteUrl: this.websiteUrl,
      launchUrl: this.launchUrl,
      documentationUrl: this.documentationUrl,
      githubUrl: this.githubUrl,
      logoUrl: this.logoUrl,
      coverUrl: this.coverUrl,
      platforms: [...this.platforms],
      seoTitle: this.seoTitle,
      seoDescription: this.seoDescription,
      status: this.toolStatus() as ToolItem['status'],
      hasUnpublishedChanges: this.hasUnpublishedChanges()
    };
  });

  readonly qualityChecklist = computed(() => {
    this.liveRenderVersion();
    return buildToolQualityChecklist({
      name: this.name,
      slug: this.slug,
      tagline: this.tagline,
      description: this.description,
      websiteUrl: this.websiteUrl,
      launchUrl: this.launchUrl,
      githubUrl: this.githubUrl,
      documentationUrl: this.documentationUrl,
      logoUrl: this.logoUrl,
      coverUrl: this.coverUrl,
      seoTitle: this.seoTitle,
      seoDescription: this.seoDescription,
      slugAvailable: this.isExisting() ? true : this.slugAvailable(),
      docSections: this.docSections()
    });
  });

  readonly qualityIssueCount = computed(
    () => this.qualityChecklist().filter(item => item.status !== 'pass').length
  );

  readonly hasBlockingErrors = computed(
    () => this.qualityChecklist().some(item => item.status === 'error')
  );

  ngOnInit(): void {
    this.toolService.loadCategories().subscribe({
      next: res => {
        if (!this.categorySlug && res.data?.length) {
          this.categorySlug = res.data[0].slug;
        }
      }
    });

    this.slugSub = this.slugSubject.pipe(debounceTime(350)).subscribe(s => {
      if (this.isExisting() || !s.trim()) {
        this.slugAvailable.set(null);
        return;
      }
      this.toolService.checkSlugAvailability(s).subscribe({
        next: res => this.slugAvailable.set(Boolean(res.data?.available)),
        error: () => this.slugAvailable.set(null)
      });
    });

    this.autosaveSub = this.autosaveSubject.pipe(debounceTime(1200)).subscribe(() => {
      if (this.isExisting() && this.saveState() === 'dirty' && this.name.trim()) {
        this.persistExistingTool(true);
      }
    });

    const paramSlug = this.route.snapshot.paramMap.get('slug');
    if (paramSlug && paramSlug !== 'new') {
      this.isExisting.set(true);
      this.slug = paramSlug;
      this.loadToolData(paramSlug);
      this.activeArea.set('builder');
    }
    this.syncTabIndicators(true);
  }

  private syncTabIndicators(immediate = false): void {
    const root = this.hostEl?.nativeElement;
    if (!root || typeof document === 'undefined') return;
    syncSlidingPillIndicator(
      root.querySelector('.tdb-area-tabs') as HTMLElement | null,
      '.tdb-area-tabs__btn--active',
      '.tdb-area-tabs__indicator',
      immediate
    );
    syncSlidingPillIndicator(
      root.querySelector('.tdb-preview-pills') as HTMLElement | null,
      '.tdb-cat-pill--active',
      '.tdb-cat-slider',
      immediate
    );
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.syncTabIndicators(true);
  }

  readonly renderPreviewScrollTopBtn = signal<boolean>(false);
  readonly isPreviewScrollTopClosing = signal<boolean>(false);
  readonly renderPreviewScrollBottomBtn = signal<boolean>(false);
  readonly isPreviewScrollBottomClosing = signal<boolean>(false);
  private previewTopTimer: ReturnType<typeof setTimeout> | null = null;
  private previewBottomTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy(): void {
    this.slugSub?.unsubscribe();
    this.autosaveSub?.unsubscribe();
    if (this.typingHistoryTimer) clearTimeout(this.typingHistoryTimer);
    if (this.previewTopTimer) clearTimeout(this.previewTopTimer);
    if (this.previewBottomTimer) clearTimeout(this.previewBottomTimer);
  }

  @HostListener('window:scroll')
  onWindowScrollPreview(): void {
    if (this.activeArea() === 'preview') {
      this.syncPreviewScrollButtons();
    }
  }

  private getPreviewScrollTarget(event?: Event): HTMLElement | Window | null {
    if (event?.target && (typeof HTMLElement === 'undefined' || event.target instanceof HTMLElement)) {
      return event.target as HTMLElement;
    }
    if (this.previewViewport() === 'full' && typeof document !== 'undefined') {
      const fullWorkspace = document.querySelector('.tdb-preview-workspace--full') as HTMLElement | null;
      if (fullWorkspace) return fullWorkspace;
    }
    return typeof window !== 'undefined' ? window : null;
  }

  private setPreviewScrollVisibility(which: 'top' | 'bottom', show: boolean): void {
    const renderSig = which === 'top' ? this.renderPreviewScrollTopBtn : this.renderPreviewScrollBottomBtn;
    const closingSig = which === 'top' ? this.isPreviewScrollTopClosing : this.isPreviewScrollBottomClosing;
    const clearTimer = () => {
      if (which === 'top' && this.previewTopTimer) {
        clearTimeout(this.previewTopTimer);
        this.previewTopTimer = null;
      } else if (which === 'bottom' && this.previewBottomTimer) {
        clearTimeout(this.previewBottomTimer);
        this.previewBottomTimer = null;
      }
    };

    if (show) {
      clearTimer();
      closingSig.set(false);
      renderSig.set(true);
      return;
    }

    if (!renderSig() || closingSig()) return;
    closingSig.set(true);
    clearTimer();
    const timer = setTimeout(() => {
      renderSig.set(false);
      closingSig.set(false);
      clearTimer();
    }, 240);
    if (which === 'top') this.previewTopTimer = timer;
    else this.previewBottomTimer = timer;
  }

  onPreviewScrollBtnAnimEnd(which: 'top' | 'bottom', event: AnimationEvent): void {
    if (event.animationName === 'docsScrollTopExit' || event.animationName === 'docsFadeOut') {
      if (which === 'top') {
        if (this.previewTopTimer) clearTimeout(this.previewTopTimer);
        this.previewTopTimer = null;
        this.renderPreviewScrollTopBtn.set(false);
        this.isPreviewScrollTopClosing.set(false);
      } else {
        if (this.previewBottomTimer) clearTimeout(this.previewBottomTimer);
        this.previewBottomTimer = null;
        this.renderPreviewScrollBottomBtn.set(false);
        this.isPreviewScrollBottomClosing.set(false);
      }
    }
  }

  syncPreviewScrollButtons(event?: Event): void {
    if (this.activeArea() !== 'preview') {
      this.setPreviewScrollVisibility('top', false);
      this.setPreviewScrollVisibility('bottom', false);
      return;
    }
    const target = this.getPreviewScrollTarget(event);
    const { canScrollTop, canScrollBottom } = measureScrollVisibility(target, 160);
    this.setPreviewScrollVisibility('top', canScrollTop);
    this.setPreviewScrollVisibility('bottom', canScrollBottom);
  }

  scrollPreviewToTop(): void {
    const target = this.getPreviewScrollTarget();
    animateVerticalScroll(target, 0, 380);
    const { maxScroll } = measureScrollVisibility(target, 160);
    if (maxScroll > 160) {
      this.setPreviewScrollVisibility('bottom', true);
    }
    this.setPreviewScrollVisibility('top', false);
  }

  scrollPreviewToBottom(): void {
    const target = this.getPreviewScrollTarget();
    const { maxScroll } = measureScrollVisibility(target, 160);
    animateVerticalScroll(target, maxScroll, 380);
    if (maxScroll > 160) {
      this.setPreviewScrollVisibility('top', true);
    }
    this.setPreviewScrollVisibility('bottom', false);
  }

  setPreviewViewport(vp: PreviewViewportMode): void {
    this.previewViewport.set(vp);
    this.syncTabIndicators(false);
    setTimeout(() => this.syncPreviewScrollButtons(), 60);
  }

  canDeactivate(): boolean {
    if (this.saveState() === 'dirty' || this.saveState() === 'saving') {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        return window.confirm('You have unsaved documentation changes. Leave without saving?');
      }
    }
    return true;
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.saveState() === 'dirty' || this.saveState() === 'saving') {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  @HostListener('document:keydown', ['$event'])
  onKeyboardShortcut(event: KeyboardEvent): void {
    const isMod = event.ctrlKey || event.metaKey;
    if (!isMod) return;
    const key = event.key.toLowerCase();
    if (key === 's') {
      event.preventDefault();
      this.saveDraft();
    } else if (key === 'z' && !event.shiftKey && !this.isTextInputFocused(event)) {
      event.preventDefault();
      this.undo();
    } else if ((key === 'y' || (key === 'z' && event.shiftKey)) && !this.isTextInputFocused(event)) {
      event.preventDefault();
      this.redo();
    }
  }

  private isTextInputFocused(event: KeyboardEvent): boolean {
    const tag = (event.target as HTMLElement | null)?.tagName?.toLowerCase();
    return tag === 'input' || tag === 'textarea';
  }

  retryLoadTool(): void {
    if (this.slug) {
      this.loadToolData(this.slug);
    }
  }

  loadToolData(slug: string): void {
    this.isInitialLoading.set(true);
    this.loadError.set(null);

    this.toolService.getMyToolBySlug(slug).subscribe({
      next: res => {
        this.isInitialLoading.set(false);
        if (!res.data) {
          this.loadError.set('Tool documentation could not be found.');
          return;
        }
        this.applyLoadedTool(res.data);
        this.saveState.set('saved');
      },
      error: err => {
        this.isInitialLoading.set(false);
        const msg = formatDocsErrorMessage(err, 'Could not load tool documentation.');
        this.loadError.set(msg);
        this.toast.error('Failed to load tool', msg);
      }
    });
  }

  private applyLoadedTool(t: ToolItem): void {
    this.name = t.name || '';
    this.slug = t.slug || '';
    this.tagline = t.tagline || '';
    this.description = t.description || '';
    this.categorySlug = t.categorySlug || t.category?.slug || this.categorySlug;
    this.developer = t.developer || '';
    this.pricingType = t.pricingType || 'FREE';
    this.isOpenSource = Boolean(t.isOpenSource);
    this.websiteUrl = t.websiteUrl || '';
    this.launchUrl = t.launchUrl || '';
    this.documentationUrl = t.documentationUrl || '';
    this.githubUrl = t.githubUrl || '';
    this.logoUrl = t.logoUrl || '';
    this.coverUrl = t.coverUrl || '';
    this.platforms = Array.isArray(t.platforms) ? [...t.platforms] : [];
    this.seoTitle = t.seoTitle || '';
    this.seoDescription = t.seoDescription || '';
    this.docSections.set(Array.isArray(t.docSections) ? structuredClone(t.docSections) : []);
    this.docVersion.set(t.docVersion ?? 1);
    this.toolStatus.set(t.status || 'DRAFT');
    this.hasUnpublishedChanges.set(Boolean(t.hasUnpublishedChanges));
    this.bumpRenderVersion();
  }

  statusBadgeLabel(): string {
    if (!this.isExisting()) return 'New Draft';
    if (this.toolStatus() === 'ACTIVE') {
      return this.hasUnpublishedChanges() ? 'Published · Draft Edits' : 'Published';
    }
    return this.toolStatus();
  }

  setArea(area: 'info' | 'builder' | 'preview'): void {
    this.activeArea.set(area);
    this.bumpRenderVersion();
    this.syncTabIndicators(false);
    setTimeout(() => this.syncPreviewScrollButtons(), 60);
  }

  selectedCategoryName(): string {
    const match = this.toolService.categories().find(c => c.slug === this.categorySlug);
    return match?.name || 'Select category';
  }

  selectCategory(slug: string): void {
    this.pushUndoSnapshot();
    this.categorySlug = slug;
    this.categoryMenuOpen.set(false);
    this.markDirty();
  }

  closeCategoryMenu(): void {
    this.categoryMenuOpen.set(false);
  }

  setPricingType(pricing: ToolPricingType): void {
    this.pushUndoSnapshot();
    this.pricingType = pricing;
    if (pricing === 'OPEN_SOURCE') this.isOpenSource = true;
    this.markDirty();
  }

  togglePlatform(platform: string): void {
    this.pushUndoSnapshot();
    if (this.platforms.includes(platform)) {
      this.platforms = this.platforms.filter(p => p !== platform);
    } else {
      this.platforms = [...this.platforms, platform];
    }
    this.markDirty();
  }

  onNameChange(val: string): void {
    if (!this.isExisting()) {
      this.slug = val.toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
      this.slugSubject.next(this.slug);
    }
    this.markDirty();
  }

  onSlugChange(val: string): void {
    this.slugSubject.next(val);
    this.markDirty();
  }

  isSafeUrl(url?: string): boolean {
    return isValidHttpOrMediaUrl(url);
  }

  clearBrandAsset(kind: 'logo' | 'cover'): void {
    this.pushUndoSnapshot();
    if (kind === 'logo') this.logoUrl = '';
    else this.coverUrl = '';
    this.markDirty();
  }

  uploadAsset(event: Event, kind: 'logo' | 'cover'): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.isExisting() || !this.slug) return;
    this.uploadingAsset.set(kind);
    this.toolService.uploadToolMedia(this.slug, file, 'IMAGE').subscribe({
      next: res => {
        this.uploadingAsset.set(null);
        if (res.data?.url) {
          this.pushUndoSnapshot();
          if (kind === 'logo') this.logoUrl = res.data.url;
          else this.coverUrl = res.data.url;
          this.markDirty();
          this.toast.success('Image uploaded', file.name);
        }
      },
      error: err => {
        this.uploadingAsset.set(null);
        this.toast.error('Upload failed', formatDocsErrorMessage(err, `Could not upload ${file.name}`));
      }
    });
    input.value = '';
  }

  // ── Section Management ──────────────────────────────────────────────────────

  private uid(): string {
    return typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2, 11);
  }

  onTemplateSelected(tpl: ToolTemplateDefinition): void {
    this.templateLibraryOpen.set(false);
    this.addTemplate(tpl);
  }

  addTemplate(tpl: ToolTemplateDefinition): void {
    this.pushUndoSnapshot();
    const section = tpl.build(() => this.uid());
    this.docSections.update(list => [...list, section]);
    this.markDirty();
  }

  onSectionsMutated(): void {
    this.scheduleTypingSnapshot();
    this.markDirty();
  }

  private getSectionsContainer(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    const root = this.hostEl?.nativeElement;
    return (root?.querySelector('.tdb-sections-list') ?? document.querySelector('.tdb-sections-list')) as HTMLElement | null;
  }

  moveSection(index: number, delta: -1 | 1): void {
    const target = index + delta;
    const list = this.docSections();
    if (target < 0 || target >= list.length) return;
    const movedId = list[index].id;
    const container = this.getSectionsContainer();
    runFlipReorder(
      container,
      '.tdb-section-dropzone',
      () => {
        this.pushUndoSnapshot();
        const copy = [...this.docSections()];
        const [moved] = copy.splice(index, 1);
        copy.splice(target, 0, moved);
        this.docSections.set(copy);
        this.markDirty();
      },
      { movedSelector: `[data-section-id="${movedId}"]` }
    );
  }

  duplicateSection(index: number): void {
    const list = this.docSections();
    const src = list[index];
    if (!src) return;
    this.pushUndoSnapshot();
    const clone: ToolDocSection = structuredClone(src);
    clone.id = this.uid();
    clone.title = `${src.title} (Copy)`;
    const copy = [...list];
    copy.splice(index + 1, 0, clone);
    this.docSections.set(copy);
    this.markDirty();
  }

  removeSection(index: number): void {
    const list = this.docSections();
    const sec = list[index];
    if (!sec) return;
    const container = this.getSectionsContainer();
    const targetEl = container?.querySelector(`[data-section-id="${sec.id}"]`) as HTMLElement | null;
    runAnimatedDelete(container, targetEl, '.tdb-section-dropzone', () => {
      this.pushUndoSnapshot();
      this.docSections.update(cur => cur.filter((_, i) => i !== index));
      this.markDirty();
      if (typeof this.toast.showWithAction === 'function') {
        this.toast.showWithAction(
          'Section removed',
          { label: 'Undo', run: () => this.undo() },
          5000,
          'info',
        );
      }
    });
  }

  onSectionHandlePointerDown(sectionId: string, event: PointerEvent): void {
    const container = this.getSectionsContainer();
    const draggedEl = container?.querySelector(`[data-section-id="${sectionId}"]`) as HTMLElement | null;
    if (!container || !draggedEl) return;

    startLivePointerDrag({
      event,
      container,
      itemSelector: '.tdb-section-dropzone',
      draggedEl,
      getIndex: () => this.docSections().findIndex(s => s.id === sectionId),
      onBeforeFirstMove: () => this.pushUndoSnapshot(),
      onMove: (fromIndex, toIndex) => {
        const copy = [...this.docSections()];
        const [moved] = copy.splice(fromIndex, 1);
        if (!moved) return;
        copy.splice(toIndex, 0, moved);
        this.docSections.set(copy);
        this.markDirty();
      }
    });
  }

  onSectionHandleKeyDown(sectionId: string, event: KeyboardEvent): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    const idx = this.docSections().findIndex(s => s.id === sectionId);
    if (idx < 0) return;
    event.preventDefault();
    this.moveSection(idx, event.key === 'ArrowUp' ? -1 : 1);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const handle = this.getSectionsContainer()?.querySelector(`[data-section-id="${sectionId}"] .tdb-drag-handle`) as HTMLElement | null;
        handle?.focus();
      });
    }
  }

  onDragStart(index: number, event: DragEvent): void {
    this.draggedIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onDragOver(index: number, event: DragEvent): void {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    if (this.draggedIndex() !== null && this.draggedIndex() !== index) {
      this.dragOverIndex.set(index);
    }
  }

  onDrop(targetIndex: number, event: DragEvent): void {
    event.preventDefault();
    const fromIndex = this.draggedIndex();
    this.draggedIndex.set(null);
    this.dragOverIndex.set(null);
    if (fromIndex === null || fromIndex === targetIndex) return;
    const movedId = this.docSections()[fromIndex]?.id;
    const container = this.getSectionsContainer();
    runFlipReorder(
      container,
      '.tdb-section-dropzone',
      () => {
        this.pushUndoSnapshot();
        const copy = [...this.docSections()];
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(targetIndex, 0, moved);
        this.docSections.set(copy);
        this.markDirty();
      },
      movedId ? { movedSelector: `[data-section-id="${movedId}"]` } : {}
    );
  }

  // ── Undo / Redo ─────────────────────────────────────────────────────────────

  private captureSnapshot(): BuilderSnapshot {
    return {
      name: this.name,
      tagline: this.tagline,
      description: this.description,
      categorySlug: this.categorySlug,
      developer: this.developer,
      pricingType: this.pricingType,
      isOpenSource: this.isOpenSource,
      websiteUrl: this.websiteUrl,
      launchUrl: this.launchUrl,
      documentationUrl: this.documentationUrl,
      githubUrl: this.githubUrl,
      logoUrl: this.logoUrl,
      coverUrl: this.coverUrl,
      platforms: [...this.platforms],
      seoTitle: this.seoTitle,
      seoDescription: this.seoDescription,
      docSections: structuredClone(this.docSections())
    };
  }

  private restoreSnapshot(snap: BuilderSnapshot): void {
    this.name = snap.name;
    this.tagline = snap.tagline;
    this.description = snap.description;
    this.categorySlug = snap.categorySlug;
    this.developer = snap.developer;
    this.pricingType = snap.pricingType;
    this.isOpenSource = snap.isOpenSource;
    this.websiteUrl = snap.websiteUrl;
    this.launchUrl = snap.launchUrl;
    this.documentationUrl = snap.documentationUrl;
    this.githubUrl = snap.githubUrl;
    this.logoUrl = snap.logoUrl;
    this.coverUrl = snap.coverUrl;
    this.platforms = [...snap.platforms];
    this.seoTitle = snap.seoTitle;
    this.seoDescription = snap.seoDescription;
    this.docSections.set(structuredClone(snap.docSections));
    this.markDirty();
  }

  pushUndoSnapshot(): void {
    if (this.typingHistoryTimer) {
      clearTimeout(this.typingHistoryTimer);
      this.typingHistoryTimer = null;
    }
    this.typingHistoryTarget = null;
    this.undoStack.push(this.captureSnapshot());
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
  }

  scheduleTypingSnapshot(target: EventTarget | null = null): void {
    if (target && target !== this.typingHistoryTarget) {
      this.typingHistoryTarget = target;
      if (this.typingHistoryTimer) {
        clearTimeout(this.typingHistoryTimer);
        this.typingHistoryTimer = null;
      }
    }
    if (!this.typingHistoryTimer) {
      this.undoStack.push(this.captureSnapshot());
      if (this.undoStack.length > 50) this.undoStack.shift();
      this.redoStack = [];
    } else {
      clearTimeout(this.typingHistoryTimer);
    }
    this.typingHistoryTimer = setTimeout(() => {
      this.typingHistoryTimer = null;
      this.typingHistoryTarget = null;
    }, 650);
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.captureSnapshot());
    this.restoreSnapshot(prev);
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.captureSnapshot());
    this.restoreSnapshot(next);
  }

  // ── Persistence, Autosave, Quality & Publish ────────────────────────────────

  markDirty(): void {
    this.saveState.set('dirty');
    this.bumpRenderVersion();
    this.autosaveSubject.next();
  }

  private bumpRenderVersion(): void {
    this.liveRenderVersion.update(v => v + 1);
    this.syncTabIndicators(false);
  }

  saveDraft(onComplete?: (saved: boolean) => void): void {
    if (!this.name.trim()) {
      this.toast.error('Validation Error', 'Tool name is required');
      this.activeArea.set('info');
      onComplete?.(false);
      return;
    }

    if (this.isExisting()) {
      this.persistExistingTool(false, onComplete);
      return;
    }

    this.saveState.set('saving');
    const payload: CreateToolPayload = {
      name: this.name.trim(),
      slug: this.slug.trim() || undefined,
      tagline: this.tagline.trim(),
      description: this.description.trim(),
      categorySlug: this.categorySlug || this.toolService.categories()[0]?.slug || 'developer-tools',
      developer: this.developer.trim(),
      websiteUrl: this.websiteUrl.trim(),
      launchUrl: this.launchUrl.trim(),
      documentationUrl: this.documentationUrl.trim(),
      githubUrl: this.githubUrl.trim(),
      logoUrl: this.logoUrl.trim(),
      coverUrl: this.coverUrl.trim(),
      pricingType: this.pricingType,
      isOpenSource: this.isOpenSource,
      platforms: [...this.platforms],
      seoTitle: this.seoTitle.trim(),
      seoDescription: this.seoDescription.trim(),
      docSections: this.docSections()
    };

    this.toolService.createTool(payload).subscribe({
      next: res => {
        this.saveState.set('saved');
        if (res.data?.slug) {
          this.isExisting.set(true);
          this.slug = res.data.slug;
          this.docVersion.set(res.data.docVersion ?? 1);
          this.toolStatus.set(res.data.status || 'DRAFT');
          this.router.navigate(['/tools-admin', res.data.slug], { replaceUrl: true });
        }
        this.toast.success('Draft Created', 'Your tool draft is saved.');
        onComplete?.(true);
      },
      error: err => {
        this.saveState.set('error');
        this.toast.error('Creation Failed', err?.error?.message || 'Unable to save draft');
        onComplete?.(false);
      }
    });
  }

  private persistExistingTool(silent: boolean, onComplete?: (saved: boolean) => void): void {
    this.saveState.set('saving');
    const payload: SaveToolDocumentationPayload = {
      name: this.name.trim(),
      tagline: this.tagline.trim(),
      description: this.description.trim(),
      categorySlug: this.categorySlug,
      developer: this.developer.trim(),
      websiteUrl: this.websiteUrl.trim(),
      launchUrl: this.launchUrl.trim(),
      documentationUrl: this.documentationUrl.trim(),
      githubUrl: this.githubUrl.trim(),
      logoUrl: this.logoUrl.trim(),
      coverUrl: this.coverUrl.trim(),
      pricingType: this.pricingType,
      isOpenSource: this.isOpenSource,
      platforms: [...this.platforms],
      seoTitle: this.seoTitle.trim(),
      seoDescription: this.seoDescription.trim(),
      docSections: this.docSections(),
      docVersion: this.docVersion()
    };

    this.toolService.saveToolDocumentation(this.slug, payload).subscribe({
      next: res => {
        if (res.data) {
          this.docVersion.set(res.data.docVersion ?? this.docVersion() + 1);
          this.hasUnpublishedChanges.set(Boolean(res.data.hasUnpublishedChanges));
        }
        this.saveState.set('saved');
        if (!silent) {
          this.toast.success('Draft Saved', 'Documentation saved cleanly.');
        }
        onComplete?.(true);
      },
      error: err => {
        this.saveState.set('error');
        if (err.status === 409) {
          this.toast.error('Save Conflict', 'A newer draft exists on the server. Reloading latest version.');
          this.loadToolData(this.slug);
        } else if (!silent) {
          this.toast.error('Save Failed', err?.error?.message || 'Could not save draft');
        }
        onComplete?.(false);
      }
    });
  }

  openPublishModal(): void {
    this.checklistOpen.set(true);
  }

  confirmPublish(): void {
    if (this.hasBlockingErrors()) {
      this.toast.error('Fix required items', 'Resolve highlighted errors before publishing.');
      return;
    }

    this.publishing.set(true);
    this.saveDraft(saved => {
      if (!saved || !this.slug) {
        this.publishing.set(false);
        return;
      }
      this.toolService.publishTool(this.slug).subscribe({
        next: res => {
          this.publishing.set(false);
          this.checklistOpen.set(false);
          if (res.data) {
            this.toolStatus.set(res.data.status || 'ACTIVE');
            this.hasUnpublishedChanges.set(false);
          } else {
            this.toolStatus.set('ACTIVE');
          }
          this.toast.success('Tool Published', `${this.name} documentation is now live at /t/${this.slug}`);
        },
        error: err => {
          this.publishing.set(false);
          this.toast.error('Publish Failed', err?.error?.message || 'Unable to publish tool');
        }
      });
    });
  }

  unpublishCurrentTool(): void {
    if (!this.isExisting() || !this.slug) return;
    this.publishing.set(true);
    this.toolService.unpublishTool(this.slug).subscribe({
      next: res => {
        this.publishing.set(false);
        this.checklistOpen.set(false);
        this.toolStatus.set(res.data?.status || 'DRAFT');
        this.toast.success('Tool Unpublished', 'Moved back to private Draft. Public route is disabled.');
      },
      error: err => {
        this.publishing.set(false);
        this.toast.error('Unpublish Failed', err?.error?.message);
      }
    });
  }

  openInSeparateTab(): void {
    if (!this.slug.trim()) {
      this.toast.error('Save slug first', 'Enter a tool name and slug before opening preview.');
      this.activeArea.set('info');
      return;
    }
    const now = new Date().toISOString();
    const previewTool = this.livePreviewTool() as Partial<ToolItem>;
    const snapshot: ToolItem = {
      ...previewTool,
      id: previewTool.id || 'preview',
      name: previewTool.name || this.name || 'Preview Tool',
      slug: previewTool.slug || this.slug,
      pricingType: previewTool.pricingType || this.pricingType || 'FREE',
      isOpenSource: Boolean(previewTool.isOpenSource),
      status: (previewTool.status || this.toolStatus() || 'DRAFT') as ToolItem['status'],
      createdAt: previewTool.createdAt || now,
      updatedAt: previewTool.updatedAt || now,
      docSections: structuredClone(this.docSections())
    };
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      try {
        localStorage.setItem(`tool-docs:preview:${this.slug}`, JSON.stringify(snapshot));
      } catch {
        // Fallback smoothly to authenticated API fetch in new tab
      }
    }
    if (typeof window !== 'undefined') {
      window.open(`/t/${encodeURIComponent(this.slug)}/preview`, '_blank', 'noopener');
    }
  }

  jumpToIssue(area?: 'info' | 'sections' | 'seo', sectionId?: string): void {
    this.checklistOpen.set(false);
    if (area === 'sections') {
      this.setArea('builder');
      if (sectionId && typeof document !== 'undefined') {
        setTimeout(() => {
          document.querySelector(`[data-section-id="${sectionId}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      }
    } else {
      this.setArea('info');
    }
  }
}
