// client/apps/tool-docs/src/app/pages/editor/docs-editor.component.ts

import {
  Component,
  inject,
  OnInit,
  OnDestroy,
  signal,
  computed,
  HostListener,
  ViewChildren,
  QueryList,
  ElementRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, ReplaySubject, Subscription, Observable, of } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import { DocService } from '../../services/doc.service';
import { DocsToastService, formatDocsErrorMessage } from '../../services/docs-toast.service';
import { ComponentCanDeactivate } from '../../guards/pending-changes.guard';
import {
  DocBlock,
  DocBlockType,
  DocBlockFontFamily,
  DocBlockFontOption,
  DOC_BLOCK_FONT_OPTIONS,
  MediaLayout,
  MediaRadius,
  MediaFitMode,
  MediaCropRect,
  CropAspectPreset,
  ChecklistItem,
  TableData,
  BlockTextFormat
} from '../../models/doc.model';
import { getSectionTypeLabel } from '../../utils/tool-doc-templates.util';
import { renderInlineHtml } from '../../utils/inline-format.util';
import {
  CODE_LANGUAGE_OPTIONS,
  CodeHighlightBlockCache,
  createCodeLineHighlightCache,
  detectCodeLanguage,
  getCodeLanguageLabel,
  highlightCodeIncremental,
  isExplicitCodeLanguage,
  normalizeCodeLanguage,
  resolveCodeLanguage,
  validateCodeSyntax
} from '../../utils/syntax-highlight.util';
import {
  DocBlockRendererComponent,
  quantizeRotatedAspectRatio,
  hasActiveCrop,
  getMediaCropFrameStyle,
  getMediaCropImgStyle,
  getMediaRotationFlipTransform
} from '../../components/doc-block-renderer/doc-block-renderer.component';
import { DocsTooltipComponent } from '../../components/docs-tooltip/docs-tooltip.component';
import { ToolTemplateLibraryComponent } from '../tools-management/tool-template-library.component';
import { ToolSectionEditorComponent } from '../tools-management/tool-section-editor.component';
import { PreviewViewportMode, ToolTemplateDefinition } from '../../models/tool-doc.model';
import { animateVerticalScroll, measureScrollVisibility } from '../../utils/docs-scroll.util';
import { runAnimatedDelete, runFlipReorder, startLivePointerDrag } from '../../utils/docs-reorder-animation.util';
import { execCommandCopyFallback, serializeDocBlocksToText, writeTextToClipboard } from '../../utils/docs-clipboard.util';

export const AUTOSAVE_DEBOUNCE_MS = 1500;
export const AUTOSAVE_MAX_INTERVAL_MS = 5000;
export const AUTOSAVE_MIN_INDICATOR_MS = 300;
export const RETRY_BACKOFF_STEPS = [1000, 2000, 4000];

interface ActionPaletteItem {
  id: string;
  icon: string;
  label: string;
  desc: string;
  shortcut?: string;
  action: () => void;
}

@Component({
  selector: 'app-docs-editor',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, DocBlockRendererComponent, DocsTooltipComponent, ToolTemplateLibraryComponent, ToolSectionEditorComponent],
  template: `
    <div
      class="docs-app docs-editor"
      [class.docs-editor--preview]="mode() === 'preview'"
    >
      <!-- ── 56px Top Action Bar (Calm Canvas Topbar) ────────────────────────── -->
      <header class="docs-editor__topbar">
        <div class="docs-editor__topbar-inner">
          <!-- Left: Stories Back Link & Status Badge -->
          <div class="docs-editor__start">
            <a
              routerLink="/stories"
              (click)="onNavigateBack($event)"
              class="docs-editor__back-link docs-tooltip-below"
              aria-label="Return to Stories"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="m15 18-6-6 6-6" />
              </svg>
              <span>Stories</span>
              <docs-tooltip text="Return to Stories" />
            </a>
            <span class="docs-editor__divider">/</span>
            <span
              class="docs-badge"
              [class.docs-badge--published]="docStatus() === 'PUBLISHED'"
              [class.docs-badge--draft]="docStatus() !== 'PUBLISHED'"
            >
              {{ docStatus() === 'PUBLISHED' ? 'Published' : 'Draft' }}
            </span>
          </div>

          <!-- Center: Segmented Edit | Preview Toggle with 500ms sliding indicator -->
          <div class="docs-editor__center">
            <div class="docs-editor-mode-toggle" role="tablist" aria-label="Editor View Mode">
              <div
                class="docs-editor-mode-toggle__slider"
                [class.docs-editor-mode-toggle__slider--preview]="mode() === 'preview'"
              ></div>
              <button
                type="button"
                role="tab"
                class="docs-editor-mode-toggle__btn"
                [class.docs-editor-mode-toggle__btn--active]="mode() === 'edit'"
                [attr.aria-selected]="mode() === 'edit'"
                (click)="setMode('edit')"
              >
                Edit
              </button>
              <button
                type="button"
                role="tab"
                class="docs-editor-mode-toggle__btn"
                [class.docs-editor-mode-toggle__btn--active]="mode() === 'preview'"
                [attr.aria-selected]="mode() === 'preview'"
                (click)="setMode('preview')"
              >
                Preview
              </button>
            </div>
          </div>

          <!-- Right: Save Status, Publish Button & Menu -->
          <div class="docs-editor__actions">
            <!-- Save Status Indicator -->
            <div class="docs-editor__save-status" aria-live="polite">
              @if (saveState() === 'saving') {
                <span class="docs-editor__status-text docs-editor__status-text--saving">Saving…</span>
              } @else if (saveState() === 'error') {
                <button
                  type="button"
                  class="docs-editor__retry-btn"
                  (click)="triggerImmediateSave()"
                  title="Save failed. Click to retry"
                >
                  Save failed · Retry
                </button>
              } @else if (saveState() === 'offline') {
                <span class="docs-editor__status-text docs-editor__status-text--offline" title="Offline · Changes saved to device">
                  Offline · Saved to device
                </span>
              } @else if (saveState() === 'dirty') {
                <span class="docs-editor__status-text docs-editor__status-text--dirty" title="Unsaved changes">Unsaved</span>
              } @else {
                <span class="docs-editor__status-text docs-editor__status-text--saved">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="docs-editor__saved-check" aria-hidden="true">
                    <polyline points="20 6 9 17 4 12"></polyline>
                  </svg>
                  Saved
                </span>
              }
            </div>

            <!-- Publish Button -->
            <button
              type="button"
              class="docs-button docs-button--primary docs-button--sm docs-editor__publish-btn"
              [disabled]="isPreparingPublish() || isInitialLoading()"
              (click)="goToPublish()"
            >
              {{ isPreparingPublish() ? 'Saving…' : 'Publish' }}
            </button>

            <!-- Overflow Action Menu -->
            <div class="docs-editor__menu-wrapper">
              <button
                type="button"
                class="docs-icon-button docs-icon-button--sm docs-icon-button--subtle docs-tooltip-below"
                (click)="toggleMenu($event)"
                aria-label="Story Options"
              >
                <svg width="15" height="15" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="1.5" />
                  <circle cx="19" cy="12" r="1.5" />
                  <circle cx="5" cy="12" r="1.5" />
                </svg>
                <docs-tooltip text="Story Options" />
              </button>

              @if (isMenuOpen()) {
                <div class="docs-menu docs-editor__dropdown" (click)="$event.stopPropagation()">
                  <button type="button" class="docs-menu__item" (click)="openShortcutsModal()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                      <line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                    <span>Shortcuts</span>
                    <span class="docs-menu__shortcut">(Ctrl+/)</span>
                  </button>
                  <button type="button" class="docs-menu__item" (click)="openActionPalette()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                    <span>Command Palette</span>
                    <span class="docs-menu__shortcut">(Ctrl+Shift+K)</span>
                  </button>
                  <div class="docs-menu__divider"></div>
                  <a routerLink="/tools-admin" class="docs-menu__item" (click)="isMenuOpen.set(false)">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <rect width="18" height="18" x="3" y="3" rx="2" />
                      <path d="M3 9h18M9 21V9" />
                    </svg>
                    <span>Tool Documentation Builder</span>
                  </a>
                  <button type="button" class="docs-menu__item" (click)="openSectionLibrary(plusAnchorBlockId())">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <rect width="7" height="7" x="3" y="3" rx="1" />
                      <rect width="7" height="7" x="14" y="3" rx="1" />
                      <rect width="7" height="7" x="3" y="14" rx="1" />
                      <path d="M14 17.5h7M17.5 14v7" />
                    </svg>
                    <span>Insert Section Template…</span>
                  </button>
                  <div class="docs-menu__divider"></div>
                  <button type="button" class="docs-menu__item" (click)="duplicateStory()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </svg>
                    <span>Duplicate Story</span>
                  </button>
                  <div class="docs-menu__divider"></div>
                  <button type="button" class="docs-menu__item docs-menu__item--danger" (click)="promptDelete()">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                    <span>Delete Story</span>
                  </button>
                </div>
              }
            </div>
          </div>
        </div>
      </header>

      <!-- ── Hidden ARIA Live Region for Mode Switches ───────────────────── -->
      <div class="docs-sr-only" aria-live="polite" role="status">
        {{ ariaAnnouncement() }}
      </div>

      <!-- ── Floating 1.5s Neutral Toast Hint ("Editing") ────────────────── -->
      @if (showEditingHint()) {
        <div class="docs-editor__editing-hint">
          <span>Editing</span>
        </div>
      }

      <!-- ── Main Canvas Viewports (Cross-fade between Edit & Preview) ────── -->
      <div class="docs-editor__viewport" [attr.data-font-theme]="fontFamily()">
        <!-- ── Left Outline & Sections Toggle Button (Tree closed by default) -->
        <button
          type="button"
          class="docs-editor__outline-trigger docs-tooltip-right"
          [class.docs-editor__outline-trigger--hidden]="outlineOpen() && !isOutlineClosing()"
          [attr.tabindex]="outlineOpen() && !isOutlineClosing() ? -1 : 0"
          (click)="openOutline()"
          aria-label="Open outline and sections"
          [attr.aria-expanded]="outlineOpen() && !isOutlineClosing()"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 12h-8" />
            <path d="M21 6H8" />
            <path d="M21 18h-8" />
            <path d="M3 6v4c0 1.1.9 2 2 2h3" />
            <path d="M3 10v6c0 1.1.9 2 2 2h3" />
          </svg>
          <docs-tooltip text="Outline & sections" />
        </button>

        <!-- ── Left Document Outline (On-Demand Animated Drawer) ──────────── -->
        @if (outlineOpen()) {
          <aside
            class="docs-editor__outline"
            [class.docs-editor__outline--closing]="isOutlineClosing()"
            (animationend)="onOutlineAnimationEnd($event)"
            aria-label="Document Outline"
          >
            <div class="docs-editor__outline-header">
              <div class="docs-editor__outline-header-left">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="docs-editor__outline-header-icon" aria-hidden="true">
                  <path d="M21 12h-8" />
                  <path d="M21 6H8" />
                  <path d="M21 18h-8" />
                  <path d="M3 6v4c0 1.1.9 2 2 2h3" />
                  <path d="M3 10v6c0 1.1.9 2 2 2h3" />
                </svg>
                <span class="docs-editor__outline-title">Outline</span>
                @if (outlineHeadings().length > 0) {
                  <span class="docs-editor__outline-count">{{ outlineHeadings().length }}</span>
                }
              </div>
              <button
                type="button"
                class="docs-editor__outline-close"
                (click)="closeOutline()"
                aria-label="Close outline"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <button
              type="button"
              class="docs-editor__outline-doc-title"
              [class.docs-editor__outline-doc-title--active]="!activeOutlineId()"
              (click)="scrollOutlineToTop()"
              [title]="title().trim() || 'Untitled Story'"
            >
              {{ title().trim() || 'Untitled Story' }}
            </button>

            <nav class="docs-editor__outline-nav">
              @if (outlineHeadings().length === 0) {
                <p class="docs-editor__outline-empty">Add headings or sections to build a live outline.</p>
              } @else {
                <ul class="docs-editor__outline-tree">
                  @for (h of outlineHeadings(); track h.id; let hi = $index) {
                    @let sectionTypeName = h.type === 'tool_section' ? outlineSectionTypeLabel(h.id) : '';
                    <li
                      class="docs-editor__outline-item"
                      [style.--outline-item-idx]="hi > 12 ? 12 : hi"
                      [class.docs-editor__outline-item--h1]="h.type === 'heading1' || h.type === 'tool_section'"
                      [class.docs-editor__outline-item--h2]="h.type === 'heading2'"
                      [class.docs-editor__outline-item--h3]="h.type === 'heading3'"
                      [class.docs-editor__outline-item--section]="h.type === 'tool_section'"
                      [class.docs-editor__outline-item--active]="activeOutlineId() === h.id"
                    >
                      <button
                        type="button"
                        class="docs-editor__outline-btn"
                        (click)="scrollToBlock(h.id)"
                        [title]="sectionTypeName ? h.text + ' (' + sectionTypeName + ')' : h.text"
                      >
                        <span class="docs-editor__outline-badge">
                          {{ h.type === 'tool_section' ? 'Sec' : (h.type === 'heading1' ? 'H1' : (h.type === 'heading2' ? 'H2' : 'H3')) }}
                        </span>
                        <span class="docs-editor__outline-text">{{ h.text }}</span>
                      </button>
                    </li>
                  }
                </ul>
              }
            </nav>
          </aside>
        }

        <!-- ── PREVIEW MODE (Reader View) ────────────────────────────────── -->
        @if (mode() === 'preview') {
          <div class="docs-editor__preview-canvas" (click)="onPreviewCanvasClick($event)" (scroll)="onCanvasScroll($event)">
            <div class="docs-editor__preview-bar" (click)="$event.stopPropagation()">
              <div class="tdb-pill-group" role="group" aria-label="Preview viewport size">
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="editorPreviewViewport() === 'desktop'" (click)="setEditorPreviewViewport('desktop')">Desktop</button>
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="editorPreviewViewport() === 'tablet'" (click)="setEditorPreviewViewport('tablet')">Tablet (768px)</button>
                <button type="button" class="tdb-cat-pill" [class.tdb-cat-pill--active]="editorPreviewViewport() === 'mobile'" (click)="setEditorPreviewViewport('mobile')">Mobile (390px)</button>
              </div>
              <button type="button" class="docs-button docs-button--secondary docs-button--xs" (click)="setMode('edit')">
                ← Return to Edit
              </button>
            </div>
            <div
              class="docs-editor__canvas-inner"
              [class.docs-editor__preview-frame--tablet]="editorPreviewViewport() === 'tablet'"
              [class.docs-editor__preview-frame--mobile]="editorPreviewViewport() === 'mobile'"
              [attr.data-content-zoom]="zoomPercent()"
            >
              <h1 class="docs-editor__preview-title">{{ title() || 'Untitled Story' }}</h1>
              <app-doc-block-renderer
                [blocks]="blocks()"
                [interactive]="true"
                (blockClick)="onPreviewBlockClick($event)"
              />
            </div>
          </div>
        }

        <!-- ── EDIT MODE (Writing Canvas) ────────────────────────────────── -->
        @if (mode() === 'edit') {
          <div
            class="docs-editor__canvas"
            [class.docs-editor__canvas--drag-active]="dropInsertIndex() !== null"
            (click)="onCanvasBackgroundClick($event)"
            (scroll)="onCanvasScroll($event)"
            (dragenter)="onCanvasDragEnter($event)"
            (dragover)="onCanvasDragOver($event)"
            (dragleave)="onCanvasDragLeave($event)"
            (drop)="onCanvasDrop($event)"
          >
            <div class="docs-editor__canvas-inner" [attr.data-content-zoom]="zoomPercent()">
              @if (isInitialLoading()) {
                <div class="docs-editor__skeleton" aria-busy="true" aria-label="Loading story">
                  <div class="docs-skeleton docs-skeleton__line docs-skeleton__line--title"></div>
                  <div class="docs-skeleton docs-skeleton__line"></div>
                  <div class="docs-skeleton docs-skeleton__line docs-skeleton__line--lg"></div>
                  <div class="docs-skeleton docs-skeleton__line"></div>
                  <div class="docs-skeleton docs-skeleton__line docs-skeleton__line--sm"></div>
                </div>
              } @else if (loadError()) {
                <div class="docs-load-error" role="alert">
                  <h2 class="docs-load-error__title">Could not load story</h2>
                  <p class="docs-load-error__desc">{{ loadError() }}</p>
                  <div class="docs-load-error__actions">
                    <button
                      type="button"
                      class="docs-button docs-button--primary docs-button--sm"
                      (click)="retryLoadDocument()"
                    >
                      Retry
                    </button>
                    <a
                      routerLink="/stories"
                      class="docs-button docs-button--secondary docs-button--sm"
                    >
                      Back to Stories
                    </a>
                  </div>
                </div>
              } @else {
                <!-- Title Block -->
                <div class="docs-editor__title-container">
                  <textarea
                    #titleTextarea
                    class="docs-editor__title-input"
                    rows="1"
                    maxlength="150"
                    [(ngModel)]="title"
                    (ngModelChange)="onTitleChange()"
                    (focus)="onTitleFocus()"
                    (keydown.enter)="onTitleEnter($event)"
                    (keydown)="onTitleKeyDown($event)"
                    placeholder="Title"
                    aria-label="Story Title"
                  ></textarea>
                  @if (title().length >= 120) {
                    <span class="docs-editor__char-counter">{{ title().length }}/150</span>
                  }
                </div>

                <!-- Ordered Block Canvas -->
                <div class="docs-editor__blocks-list" (mouseleave)="hoveredBlockId.set(null)">
                @for (block of blocks(); track block.id; let idx = $index) {
                  <div
                    class="docs-editor-block"
                    [attr.data-block-id]="block.id"
                    [attr.data-block-font]="block.fontFamily && block.fontFamily !== 'default' ? block.fontFamily : null"
                    [class.docs-editor-block--inspector-target]="inspectorTargetBlockId() === block.id"
                    [class.docs-editor-block--focused]="isNonTextBlock(block.type) && focusedBlockId() === block.id"
                    [class.docs-editor-block--working]="focusedBlockId() === block.id"
                    [class.docs-editor-block--hovered]="hoveredBlockId() === block.id"
                    [class.docs-editor-block--entering]="lastInsertedEditorBlockId() === block.id"
                    [class.docs-editor-block--selected]="isBlockSelected(block.id)"
                    [class.docs-editor-block--layout-inset]="isMediaBlockType(block.type) && (!block.layout || block.layout === 'inset')"
                    [class.docs-editor-block--layout-wide]="isMediaBlockType(block.type) && block.layout === 'wide'"
                    [class.docs-editor-block--layout-full]="isMediaBlockType(block.type) && block.layout === 'full'"
                    [class.docs-editor-block--layout-two_up]="isMediaBlockType(block.type) && block.layout === 'two_up'"
                    [class.docs-editor-block--layout-three_up]="isMediaBlockType(block.type) && block.layout === 'three_up'"
                    [class.docs-editor-block--layout-gallery]="isMediaBlockType(block.type) && block.layout === 'gallery'"
                    [attr.tabindex]="isNonTextBlock(block.type) ? 0 : null"
                    (mouseenter)="hoveredBlockId.set(block.id)"
                    (focusin)="onBlockWorkFocusIn(block.id)"
                    (click)="onBlockClick($event, block)"
                    (focus)="onBlockFocus(block.id)"
                    (keydown)="onBlockContainerKeyDown($event, block, idx)"
                  >
                    @if (dropInsertIndex() === idx) {
                      <div class="docs-editor__drop-indicator docs-editor__drop-indicator--top" aria-hidden="true">
                        <span class="docs-editor__drop-dot"></span>
                        <span class="docs-editor__drop-line"></span>
                        <span class="docs-editor__drop-badge">{{ dropHintLabel() }}</span>
                        <span class="docs-editor__drop-line"></span>
                        <span class="docs-editor__drop-dot"></span>
                      </div>
                    }
                    @if (shouldShowBetweenPrompt(idx, 'top')) {
                      <div class="docs-editor__between-slot docs-editor__between-slot--top" (click)="$event.stopPropagation()">
                        <span class="docs-editor__between-line docs-editor__between-line--left" aria-hidden="true"></span>
                        <button
                          type="button"
                          class="docs-editor__between-prompt"
                          (mousedown)="$event.preventDefault(); $event.stopPropagation()"
                          (click)="insertEditorBlockAt(0, $event)"
                          aria-label="Click to add content here"
                        >
                          Click to add content here
                        </button>
                        <span class="docs-editor__between-line docs-editor__between-line--right" aria-hidden="true"></span>
                      </div>
                    }
                    <!-- ── BLOCK TYPE: HEADING 1 ───────────────────────── -->
                    @if (block.type === 'heading1') {
                      <div class="docs-editor__rich-field docs-editor__rich-field--h1">
                        @if (block.formats?.length) {
                          <div
                            class="docs-editor__formatted-layer docs-editor__textarea docs-editor__input docs-editor__input--h1"
                            [innerHTML]="formatBlockInlineHtml(block)"
                            aria-hidden="true"
                          ></div>
                        }
                        <textarea
                          rows="1"
                          class="docs-editor__textarea docs-editor__input docs-editor__input--h1"
                          [class.docs-editor__textarea--rich]="!!block.formats?.length"
                          [class.docs-editor__input--rich]="!!block.formats?.length"
                          [(ngModel)]="block.text"
                          (ngModelChange)="onBlockContentChange()"
                          (focus)="setFocusedBlock(block.id); captureCaret($event, block.id)"
                          (click)="captureCaret($event, block.id)"
                          (input)="captureCaret($event, block.id)"
                          (select)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (mouseup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (keyup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (keydown)="onBlockKeyDown(block.id, idx, $event)"
                          (paste)="onTextBlockPaste($event, block.id, idx)"
                          placeholder="Heading 1"
                        ></textarea>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: HEADING 2 ───────────────────────── -->
                    @else if (block.type === 'heading2') {
                      <div class="docs-editor__rich-field docs-editor__rich-field--h2">
                        @if (block.formats?.length) {
                          <div
                            class="docs-editor__formatted-layer docs-editor__textarea docs-editor__input docs-editor__input--h2"
                            [innerHTML]="formatBlockInlineHtml(block)"
                            aria-hidden="true"
                          ></div>
                        }
                        <textarea
                          rows="1"
                          class="docs-editor__textarea docs-editor__input docs-editor__input--h2"
                          [class.docs-editor__textarea--rich]="!!block.formats?.length"
                          [class.docs-editor__input--rich]="!!block.formats?.length"
                          [(ngModel)]="block.text"
                          (ngModelChange)="onBlockContentChange()"
                          (focus)="setFocusedBlock(block.id); captureCaret($event, block.id)"
                          (click)="captureCaret($event, block.id)"
                          (input)="captureCaret($event, block.id)"
                          (select)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (mouseup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (keyup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (keydown)="onBlockKeyDown(block.id, idx, $event)"
                          (paste)="onTextBlockPaste($event, block.id, idx)"
                          placeholder="Heading 2"
                        ></textarea>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: HEADING 3 ───────────────────────── -->
                    @else if (block.type === 'heading3') {
                      <div class="docs-editor__rich-field docs-editor__rich-field--h3">
                        @if (block.formats?.length) {
                          <div
                            class="docs-editor__formatted-layer docs-editor__textarea docs-editor__input docs-editor__input--h3"
                            [innerHTML]="formatBlockInlineHtml(block)"
                            aria-hidden="true"
                          ></div>
                        }
                        <textarea
                          rows="1"
                          class="docs-editor__textarea docs-editor__input docs-editor__input--h3"
                          [class.docs-editor__textarea--rich]="!!block.formats?.length"
                          [class.docs-editor__input--rich]="!!block.formats?.length"
                          [(ngModel)]="block.text"
                          (ngModelChange)="onBlockContentChange()"
                          (focus)="setFocusedBlock(block.id); captureCaret($event, block.id)"
                          (click)="captureCaret($event, block.id)"
                          (input)="captureCaret($event, block.id)"
                          (select)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (mouseup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (keyup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (keydown)="onBlockKeyDown(block.id, idx, $event)"
                          (paste)="onTextBlockPaste($event, block.id, idx)"
                          placeholder="Heading 3"
                        ></textarea>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: PARAGRAPH ───────────────────────── -->
                    @else if (block.type === 'paragraph') {
                      <div class="docs-editor__rich-field">
                        @if (block.formats?.length) {
                          <div
                            class="docs-editor__formatted-layer docs-editor__textarea docs-editor__textarea--paragraph"
                            [innerHTML]="formatBlockInlineHtml(block)"
                            aria-hidden="true"
                          ></div>
                        }
                        <textarea
                          #blockTextarea
                          class="docs-editor__textarea docs-editor__textarea--paragraph"
                          [class.docs-editor__textarea--rich]="!!block.formats?.length"
                          rows="1"
                          [(ngModel)]="block.text"
                          (ngModelChange)="onParagraphChange(block.id, $event)"
                          (focus)="setFocusedBlock(block.id); captureCaret($event, block.id)"
                          (click)="captureCaret($event, block.id)"
                          (input)="captureCaret($event, block.id)"
                          (select)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (mouseup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (keyup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                          (keydown)="onBlockKeyDown(block.id, idx, $event)"
                          (paste)="onTextBlockPaste($event, block.id, idx)"
                          [placeholder]="getParagraphPlaceholder(block, idx)"
                        ></textarea>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: QUOTE ───────────────────────────── -->
                    @else if (block.type === 'quote') {
                      <div class="docs-editor__quote-wrap">
                        <div class="docs-editor__rich-field">
                          @if (block.formats?.length) {
                            <div
                              class="docs-editor__formatted-layer docs-editor__textarea docs-editor__textarea--quote"
                              [innerHTML]="formatBlockInlineHtml(block)"
                              aria-hidden="true"
                            ></div>
                          }
                          <textarea
                            class="docs-editor__textarea docs-editor__textarea--quote"
                            [class.docs-editor__textarea--rich]="!!block.formats?.length"
                            rows="1"
                            [(ngModel)]="block.text"
                            (ngModelChange)="onBlockContentChange()"
                            (focus)="setFocusedBlock(block.id); captureCaret($event, block.id)"
                            (click)="captureCaret($event, block.id)"
                            (input)="captureCaret($event, block.id)"
                            (select)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                            (mouseup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                            (keyup)="onTextSelect($event, block.id); captureCaret($event, block.id)"
                            (keydown)="onBlockKeyDown(block.id, idx, $event)"
                            (paste)="onTextBlockPaste($event, block.id, idx)"
                            placeholder="Type quote..."
                          ></textarea>
                        </div>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: BULLET LIST ─────────────────────── -->
                    @else if (block.type === 'bullet_list') {
                      <div class="docs-editor__list-wrap">
                        @for (item of block.items || ['']; track $index; let lIdx = $index) {
                          <div
                            class="docs-editor__list-item-row"
                            [attr.data-level]="block.itemLevels?.[lIdx] || 0"
                          >
                            <span class="docs-editor__bullet">•</span>
                            <textarea
                              rows="1"
                              class="docs-editor__textarea docs-editor__list-input"
                              [ngModel]="item"
                              (ngModelChange)="updateListItem(block.id, lIdx, $event)"
                              (focus)="setFocusedBlock(block.id); captureCaret($event, block.id, lIdx)"
                              (click)="captureCaret($event, block.id, lIdx)"
                              (input)="captureCaret($event, block.id, lIdx)"
                              (keyup)="captureCaret($event, block.id, lIdx)"
                              (keydown)="onListKeyDown(block.id, lIdx, $event, 'bullet')"
                              (paste)="onTextBlockPaste($event, block.id, idx, lIdx)"
                              placeholder="List item..."
                            ></textarea>
                          </div>
                        }
                      </div>
                    }

                    <!-- ── BLOCK TYPE: NUMBERED LIST ───────────────────── -->
                    @else if (block.type === 'numbered_list') {
                      <div class="docs-editor__list-wrap">
                        @for (item of block.items || ['']; track $index; let lIdx = $index) {
                          <div
                            class="docs-editor__list-item-row"
                            [attr.data-level]="block.itemLevels?.[lIdx] || 0"
                          >
                            <span class="docs-editor__number">{{ lIdx + 1 }}.</span>
                            <textarea
                              rows="1"
                              class="docs-editor__textarea docs-editor__list-input"
                              [ngModel]="item"
                              (ngModelChange)="updateListItem(block.id, lIdx, $event)"
                              (focus)="setFocusedBlock(block.id); captureCaret($event, block.id, lIdx)"
                              (click)="captureCaret($event, block.id, lIdx)"
                              (input)="captureCaret($event, block.id, lIdx)"
                              (keyup)="captureCaret($event, block.id, lIdx)"
                              (keydown)="onListKeyDown(block.id, lIdx, $event, 'numbered')"
                              (paste)="onTextBlockPaste($event, block.id, idx, lIdx)"
                              placeholder="List item..."
                            ></textarea>
                          </div>
                        }
                      </div>
                    }

                    <!-- ── BLOCK TYPE: CODE ────────────────────────────── -->
                    @else if (block.type === 'code') {
                      <div class="docs-editor__code-box">
                        <div class="docs-editor__code-header">
                          <div class="docs-editor__code-lang-dropdown" (click)="$event.stopPropagation()">
                            <button
                              type="button"
                              class="docs-editor__code-lang-trigger"
                              [class.docs-editor__code-lang-trigger--open]="openCodeLangBlockId() === block.id"
                              [attr.data-code-lang-trigger]="block.id"
                              aria-haspopup="listbox"
                              [attr.aria-expanded]="openCodeLangBlockId() === block.id"
                              aria-label="Select code language"
                              (click)="toggleCodeLanguageMenu(block.id, $event)"
                              (keydown)="onCodeLangTriggerKeyDown(block.id, $event)"
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <polyline points="16 18 22 12 16 6" />
                                <polyline points="8 6 2 12 8 18" />
                              </svg>
                              <span>{{ getCodeTriggerLabel(block) }}</span>
                              <svg class="docs-editor__code-lang-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <polyline points="6 9 12 15 18 9" />
                              </svg>
                              @if (openCodeLangBlockId() !== block.id) {
                                <docs-tooltip text="Change language" />
                              }
                            </button>

                            @if (openCodeLangBlockId() === block.id) {
                              <div
                                class="docs-editor__code-lang-menu"
                                [class.docs-editor__code-lang-menu--upward]="codeLangMenuUpward()"
                                role="listbox"
                                tabindex="-1"
                                [attr.data-code-lang-menu]="block.id"
                                aria-label="Code language options"
                                (keydown)="onCodeLangMenuKeyDown(block.id, $event)"
                              >
                                @for (opt of codeLanguageOptions; track opt.value; let optIdx = $index) {
                                  <button
                                    type="button"
                                    role="option"
                                    class="docs-editor__code-lang-option"
                                    [class.docs-editor__code-lang-option--active]="codeLangActiveIndex() === optIdx"
                                    [class.docs-editor__code-lang-option--selected]="isCodeLanguageOptionSelected(block, opt.value)"
                                    [attr.aria-selected]="isCodeLanguageOptionSelected(block, opt.value)"
                                    (click)="selectCodeLanguage(block.id, opt.value)"
                                  >
                                    <span>{{ opt.label }}</span>
                                    @if (isCodeLanguageOptionSelected(block, opt.value)) {
                                      <svg class="docs-editor__code-lang-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                        <polyline points="20 6 9 17 4 12" />
                                      </svg>
                                    }
                                  </button>
                                }
                              </div>
                            }
                          </div>
                          <div class="docs-editor__code-actions">
                            <button
                              type="button"
                              class="docs-editor__code-action-btn"
                              [class.docs-editor__code-action-btn--active]="isCodeSyntaxCheckEnabled(block)"
                              [class.docs-editor__code-action-btn--error]="hasCodeSyntaxErrors(block)"
                              (click)="toggleCodeSyntaxCheck(block.id, $event)"
                              [attr.aria-label]="isCodeSyntaxCheckEnabled(block) ? 'Ignore syntax errors' : 'Check syntax errors'"
                              [attr.aria-pressed]="isCodeSyntaxCheckEnabled(block)"
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" />
                                <path d="m9 12 2 2 4-4" />
                              </svg>
                              <docs-tooltip [text]="isCodeSyntaxCheckEnabled(block) ? 'Syntax check on' : 'Syntax check off'" />
                            </button>
                            <button
                              type="button"
                              class="docs-editor__code-action-btn"
                              [class.docs-editor__code-action-btn--active]="!!block.codeWrap"
                              (click)="toggleCodeWrap(block.id, $event)"
                              [attr.aria-label]="block.codeWrap ? 'Disable line wrap' : 'Wrap lines'"
                              [attr.aria-pressed]="!!block.codeWrap"
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <line x1="3" y1="6" x2="21" y2="6" />
                                <path d="M3 12h15a3 3 0 1 1 0 6h-4" />
                                <polyline points="16 16 14 18 16 20" />
                                <line x1="3" y1="18" x2="10" y2="18" />
                              </svg>
                              <docs-tooltip [text]="block.codeWrap ? 'Disable line wrap' : 'Wrap lines'" />
                            </button>
                            <button
                              type="button"
                              class="docs-block__code-copy"
                              (click)="copyCode(block.text || '', block.id, $event)"
                              aria-label="Copy code"
                            >
                              @if (copiedBlockId() === block.id) {
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              } @else {
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                </svg>
                              }
                              <docs-tooltip [text]="copiedBlockId() === block.id ? 'Copied' : 'Copy code'" />
                            </button>
                          </div>
                        </div>
                        <div
                          class="docs-editor__code-viewport"
                          [class.docs-editor__code-viewport--wrap]="!!block.codeWrap"
                          (scroll)="onCodeScroll($event, codeHighlight)"
                        >
                          <div class="docs-editor__code-stage">
                            <pre
                              #codeHighlight
                              class="docs-editor__code-highlight"
                              [class.docs-editor__code-highlight--wrap]="!!block.codeWrap"
                              contenteditable="false"
                              aria-hidden="true"
                            ><code [innerHTML]="formatHighlightedCodeHtml(block)"></code></pre>
                            <textarea
                              class="docs-editor__textarea docs-editor__textarea--code"
                              [class.docs-editor__textarea--code-wrap]="!!block.codeWrap"
                              rows="3"
                              spellcheck="false"
                              autocomplete="off"
                              autocorrect="off"
                              autocapitalize="off"
                              [(ngModel)]="block.text"
                              (ngModelChange)="onBlockContentChange()"
                              (input)="onCodeTextInput($event)"
                              (scroll)="onCodeScroll($event, codeHighlight)"
                              (focus)="setFocusedBlock(block.id)"
                              (select)="onTextSelect($event, block.id)"
                              (mouseup)="onTextSelect($event, block.id)"
                              (keyup)="onTextSelect($event, block.id)"
                              (keydown)="onBlockKeyDown(block.id, idx, $event)"
                              placeholder="// Code goes here..."
                            ></textarea>
                          </div>
                        </div>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: DIVIDER ─────────────────────────── -->
                    @else if (block.type === 'divider') {
                      <div
                        class="docs-editor__divider-line"
                        [class.docs-editor__divider-line--selected]="isBlockSelected(block.id)"
                        (click)="selectBlock(block.id, $event); focusBlockElement(block.id)"
                        role="separator"
                        aria-label="Divider"
                      >
                        <hr />
                      </div>
                    }

                    <!-- ── BLOCK TYPE: CALLOUT ─────────────────────────── -->
                    @else if (block.type === 'callout') {
                      <div class="docs-editor__callout-box" [attr.data-callout-type]="block.calloutType || 'info'">
                        <div class="docs-editor__rich-field">
                          @if (block.formats?.length) {
                            <div
                              class="docs-editor__formatted-layer docs-editor__textarea docs-editor__textarea--callout"
                              [innerHTML]="formatBlockInlineHtml(block)"
                              aria-hidden="true"
                            ></div>
                          }
                          <textarea
                            class="docs-editor__textarea docs-editor__textarea--callout"
                            [class.docs-editor__textarea--rich]="!!block.formats?.length"
                            rows="2"
                            [(ngModel)]="block.text"
                            (ngModelChange)="onBlockContentChange()"
                            (focus)="setFocusedBlock(block.id)"
                            (select)="onTextSelect($event, block.id)"
                            (mouseup)="onTextSelect($event, block.id)"
                            (keyup)="onTextSelect($event, block.id)"
                            (keydown)="onBlockKeyDown(block.id, idx, $event)"
                            (paste)="onTextBlockPaste($event, block.id, idx)"
                            placeholder="Informational callout note..."
                          ></textarea>
                        </div>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: CHECKLIST ───────────────────────── -->
                    @else if (block.type === 'checklist') {
                      <div class="docs-editor__checklist-wrap">
                        @for (item of block.checklistItems || [{ id: '1', text: '', checked: false }]; track item.id || $index; let cIdx = $index) {
                          <div class="docs-editor__checklist-item-row" [class.docs-editor__checklist-item-row--checked]="item.checked">
                            <input
                              type="checkbox"
                              class="docs-editor__checklist-checkbox"
                              [(ngModel)]="item.checked"
                              (ngModelChange)="onBlockContentChange()"
                            />
                            <input
                              type="text"
                              class="docs-editor__checklist-input"
                              [(ngModel)]="item.text"
                              (ngModelChange)="onBlockContentChange()"
                              (focus)="setFocusedBlock(block.id)"
                              (keydown)="onChecklistKeyDown(block.id, cIdx, $event)"
                              placeholder="To-do item..."
                            />
                          </div>
                        }
                      </div>
                    }

                    <!-- ── BLOCK TYPE: TABLE ───────────────────────────── -->
                    @else if (block.type === 'table') {
                      <div class="docs-editor__table-box">
                        <div class="docs-editor__table-toolbar">
                          <button type="button" class="docs-editor__table-tool" (click)="insertTableRowBelow(block.id)">+ Row</button>
                          <button type="button" class="docs-editor__table-tool" (click)="insertTableColumnRight(block.id)">+ Col</button>
                          <button type="button" class="docs-editor__table-tool" (click)="toggleTableHeader(block.id)">Header</button>
                          <button type="button" class="docs-editor__table-tool" (click)="cycleTableCellAlignment(block.id)">Align</button>
                          <button type="button" class="docs-editor__table-tool docs-editor__table-tool--danger" (click)="deleteActiveTableRow(block.id)">- Row</button>
                          <button type="button" class="docs-editor__table-tool docs-editor__table-tool--danger" (click)="deleteActiveTableColumn(block.id)">- Col</button>
                        </div>
                        <div class="docs-editor__table-wrapper">
                          <table class="docs-editor__table">
                            <tbody>
                              @for (row of block.tableData?.rows || []; track $index; let rIdx = $index) {
                                <tr [class.docs-editor__table-header-row]="block.tableData?.headerRow && rIdx === 0">
                                  @for (cell of row; track $index; let cIdx = $index) {
                                    <td class="docs-editor__table-cell" [attr.data-align]="block.tableData?.alignments?.[cIdx] || 'left'">
                                      <input
                                        type="text"
                                        class="docs-editor__table-cell-input"
                                        [attr.data-align]="block.tableData?.alignments?.[cIdx] || 'left'"
                                        [(ngModel)]="block.tableData!.rows[rIdx][cIdx]"
                                        (ngModelChange)="onBlockContentChange()"
                                        (focus)="onTableCellFocus(block.id, rIdx, cIdx)"
                                        (keydown)="onTableCellKeyDown($event, block.id, rIdx, cIdx)"
                                        [placeholder]="block.tableData?.headerRow && rIdx === 0 ? 'Header' : 'Cell'"
                                      />
                                    </td>
                                  }
                                </tr>
                              }
                            </tbody>
                          </table>
                        </div>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: TOGGLE ──────────────────────────── -->
                    @else if (block.type === 'toggle') {
                      <div class="docs-editor__toggle-box">
                        <div class="docs-editor__toggle-header">
                          <button type="button" class="docs-editor__toggle-btn" (click)="toggleCollapse(block.id)">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" [class.docs-editor__toggle-icon--open]="block.toggleOpen">
                              <polyline points="9 18 15 12 9 6"/>
                            </svg>
                          </button>
                          <input
                            type="text"
                            class="docs-editor__toggle-title-input"
                            [(ngModel)]="block.toggleTitle"
                            (ngModelChange)="onBlockContentChange()"
                            (focus)="setFocusedBlock(block.id)"
                            placeholder="Toggle header..."
                          />
                        </div>
                        @if (block.toggleOpen) {
                          <div class="docs-editor__toggle-body">
                            <textarea
                              class="docs-editor__textarea docs-editor__textarea--toggle"
                              rows="2"
                              [(ngModel)]="block.text"
                              (ngModelChange)="onBlockContentChange()"
                              (focus)="setFocusedBlock(block.id)"
                              (select)="onTextSelect($event, block.id)"
                              (mouseup)="onTextSelect($event, block.id)"
                              (keyup)="onTextSelect($event, block.id)"
                              placeholder="Collapsed content..."
                            ></textarea>
                          </div>
                        }
                      </div>
                    }

                    <!-- ── BLOCK TYPE: FILE ATTACHMENT ─────────────────── -->
                    @else if (block.type === 'file') {
                      <div class="docs-editor__file-card" (click)="setFocusedBlock(block.id)">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                          <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/>
                          <polyline points="14 2 14 8 20 8"/>
                        </svg>
                        <div class="docs-editor__file-info">
                          <input
                            type="text"
                            class="docs-editor__file-name-input"
                            [(ngModel)]="block.fileName"
                            (ngModelChange)="onBlockContentChange()"
                            placeholder="File name"
                          />
                          @if (block.fileSize) {
                            <span class="docs-editor__file-size">{{ formatFileSize(block.fileSize) }}</span>
                          }
                        </div>
                        <label class="docs-button docs-button--secondary docs-button--xs">
                          Replace
                          <input type="file" (change)="onGenericFileSelected(block.id, $event)" hidden />
                        </label>
                      </div>
                    }

                    <!-- ── BLOCK TYPE: IMAGE ───────────────────────────── -->
                    @else if (block.type === 'image') {
                      <div
                        class="docs-editor__media-box"
                        [attr.data-layout]="block.layout || 'inset'"
                        [class.docs-editor__media-box--inset]="!block.layout || block.layout === 'inset'"
                        [class.docs-editor__media-box--wide]="block.layout === 'wide'"
                        [class.docs-editor__media-box--full]="block.layout === 'full'"
                        [class.docs-editor__media-box--two_up]="block.layout === 'two_up'"
                        [class.docs-editor__media-box--three_up]="block.layout === 'three_up'"
                        [class.docs-editor__media-box--gallery]="block.layout === 'gallery'"
                        [class.docs-editor__media-box--align-left]="block.align === 'left'"
                        [class.docs-editor__media-box--align-center]="!block.align || block.align === 'center'"
                        [class.docs-editor__media-box--align-right]="block.align === 'right'"
                        [class.docs-editor__media-box--radius-sharp]="block.radius === 'sharp'"
                        [class.docs-editor__media-box--radius-soft]="!block.radius || block.radius === 'soft'"
                        [class.docs-editor__media-box--radius-rounded]="block.radius === 'rounded'"
                        [class.docs-editor__media-box--radius-pill]="block.radius === 'pill'"
                        [style.maxWidth.px]="croppingBlockId() === block.id ? null : (block.widthPx || null)"
                      >
                        @if (block.url || uploadingPreviewUrl(block.id)) {
                          @if (croppingBlockId() === block.id && block.url) {
                            <div class="docs-editor__crop-shell" (click)="$event.stopPropagation()">
                              <div class="docs-editor__crop-stage" [attr.data-crop-block]="block.id">
                                <img
                                  [src]="block.url"
                                  [alt]="block.alt || 'Crop preview'"
                                  (load)="onMediaImageLoad(block.id, $event)"
                                  class="docs-editor__crop-stage-img"
                                  draggable="false"
                                />
                                @let c = cropDraftRect();
                                <div
                                  class="docs-editor__crop-box"
                                  [style.left.%]="c.x"
                                  [style.top.%]="c.y"
                                  [style.width.%]="c.width"
                                  [style.height.%]="c.height"
                                  (pointerdown)="startCropDrag('move', $event)"
                                >
                                  <span class="docs-editor__crop-grid" aria-hidden="true"></span>
                                  <span class="docs-editor__crop-handle docs-editor__crop-handle--nw" (pointerdown)="startCropDrag('nw', $event)"></span>
                                  <span class="docs-editor__crop-handle docs-editor__crop-handle--n" (pointerdown)="startCropDrag('n', $event)"></span>
                                  <span class="docs-editor__crop-handle docs-editor__crop-handle--ne" (pointerdown)="startCropDrag('ne', $event)"></span>
                                  <span class="docs-editor__crop-handle docs-editor__crop-handle--e" (pointerdown)="startCropDrag('e', $event)"></span>
                                  <span class="docs-editor__crop-handle docs-editor__crop-handle--se" (pointerdown)="startCropDrag('se', $event)"></span>
                                  <span class="docs-editor__crop-handle docs-editor__crop-handle--s" (pointerdown)="startCropDrag('s', $event)"></span>
                                  <span class="docs-editor__crop-handle docs-editor__crop-handle--sw" (pointerdown)="startCropDrag('sw', $event)"></span>
                                  <span class="docs-editor__crop-handle docs-editor__crop-handle--w" (pointerdown)="startCropDrag('w', $event)"></span>
                                </div>
                              </div>
                              <div class="docs-editor__crop-bar">
                                <div class="docs-editor__crop-presets" role="group" aria-label="Crop aspect ratios">
                                  @for (preset of ['free', '16:9', '4:3', '1:1', '3:4']; track preset) {
                                    <button
                                      type="button"
                                      class="docs-editor__crop-preset-btn"
                                      [class.docs-editor__crop-preset-btn--active]="cropAspectPreset() === preset"
                                      (click)="setCropAspectPreset($any(preset))"
                                    >
                                      {{ preset === 'free' ? 'Free' : preset }}
                                    </button>
                                  }
                                </div>
                                <div class="docs-editor__crop-actions">
                                  <button type="button" class="docs-button docs-button--ghost docs-button--xs" (click)="resetCropDraft()">Reset</button>
                                  <button type="button" class="docs-button docs-button--secondary docs-button--xs" (click)="discardImageCrop()">Discard</button>
                                  <button type="button" class="docs-button docs-button--primary docs-button--xs" (click)="saveImageCrop()">Save</button>
                                </div>
                              </div>
                            </div>
                          } @else {
                            <div class="docs-editor__media-stage" [attr.data-media-stage]="block.id">
                              @if (hasCrop(block)) {
                                <div
                                  class="docs-editor__crop-frame"
                                  [class.docs-editor__media-img--radius-sharp]="block.radius === 'sharp'"
                                  [class.docs-editor__media-img--radius-soft]="!block.radius || block.radius === 'soft'"
                                  [class.docs-editor__media-img--radius-rounded]="block.radius === 'rounded'"
                                  [class.docs-editor__media-img--radius-pill]="block.radius === 'pill'"
                                  [ngStyle]="cropFrameStyle(block)"
                                  [style.transform]="mediaTransform(block)"
                                >
                                  <img
                                    [src]="block.url || uploadingPreviewUrl(block.id)!"
                                    [alt]="block.alt || block.fileName || 'Story visual'"
                                    (load)="onMediaImageLoad(block.id, $event)"
                                    class="docs-editor__crop-img"
                                    [ngStyle]="cropImgStyle(block)"
                                  />
                                </div>
                              } @else {
                                <div
                                  class="docs-editor__media-wrapper"
                                  [class.docs-editor__media-wrapper--quarter]="block.rotation === 90 || block.rotation === 270"
                                  [attr.data-rot-ratio]="(block.rotation === 90 || block.rotation === 270) ? getMediaRotatedAspectRatioBucket(block.id) : null"
                                >
                                  <img
                                    [src]="block.url || uploadingPreviewUrl(block.id)!"
                                    [alt]="block.alt || block.fileName || 'Story visual'"
                                    (load)="onMediaImageLoad(block.id, $event)"
                                    class="docs-editor__media-img"
                                    [class.docs-editor__media-img--rot-90]="block.rotation === 90"
                                    [class.docs-editor__media-img--rot-180]="block.rotation === 180"
                                    [class.docs-editor__media-img--rot-270]="block.rotation === 270"
                                    [class.docs-editor__media-img--radius-sharp]="block.radius === 'sharp'"
                                    [class.docs-editor__media-img--radius-soft]="!block.radius || block.radius === 'soft'"
                                    [class.docs-editor__media-img--radius-rounded]="block.radius === 'rounded'"
                                    [class.docs-editor__media-img--radius-pill]="block.radius === 'pill'"
                                    [style.height.px]="block.heightPx || null"
                                    [style.objectFit]="block.heightPx ? (block.mediaFit || 'cover') : null"
                                    [style.transform]="mediaTransform(block)"
                                  />
                                  @if (!block.url && uploadingPreviewUrl(block.id)) {
                                    <span class="docs-editor__uploading-badge">Uploading image…</span>
                                  }
                                </div>
                              }

                              @if (isBlockSelected(block.id) && block.url) {
                                <span
                                  class="docs-media-handle docs-media-handle--left"
                                  (pointerdown)="startMediaResize(block.id, 'left', $event)"
                                  (dblclick)="resetMediaSize(block.id, 'width'); $event.stopPropagation()"
                                  (click)="$event.stopPropagation()"
                                  aria-label="Resize image width"
                                ></span>
                                <span
                                  class="docs-media-handle docs-media-handle--right"
                                  (pointerdown)="startMediaResize(block.id, 'right', $event)"
                                  (dblclick)="resetMediaSize(block.id, 'width'); $event.stopPropagation()"
                                  (click)="$event.stopPropagation()"
                                  aria-label="Resize image width"
                                ></span>
                                <span
                                  class="docs-media-handle docs-media-handle--bottom"
                                  (pointerdown)="startMediaResize(block.id, 'bottom', $event)"
                                  (dblclick)="resetMediaSize(block.id, 'height'); $event.stopPropagation()"
                                  (click)="$event.stopPropagation()"
                                  aria-label="Resize image height"
                                ></span>
                                <span
                                  class="docs-media-handle docs-media-handle--corner"
                                  (pointerdown)="startMediaResize(block.id, 'corner', $event)"
                                  (dblclick)="resetMediaSize(block.id, 'all'); $event.stopPropagation()"
                                  (click)="$event.stopPropagation()"
                                  aria-label="Resize image width and height"
                                ></span>
                              }
                              @if (resizingMediaId() === block.id && resizingDimensions(); as dims) {
                                <span class="docs-media-size-hud">
                                  {{ dims.width ?? 'Auto' }} × {{ dims.height ?? 'Auto' }} px
                                </span>
                              }
                            </div>
                          }
                          <input
                            type="text"
                            class="docs-editor__caption-input"
                            [(ngModel)]="block.caption"
                            (focus)="setFocusedBlock(block.id)"
                            (ngModelChange)="onBlockContentChange()"
                            placeholder="Type caption for image (optional)"
                          />
                        } @else if (block.images && block.images.length > 0) {
                          <div class="docs-editor__media-grid" [attr.data-grid-count]="block.images.length">
                            @for (img of block.images; track $index) {
                              <img [src]="img.url" [alt]="img.alt || 'Grid visual'" />
                            }
                          </div>
                        } @else {
                          <div class="docs-editor__media-placeholder">
                            <label class="docs-button docs-button--secondary docs-button--sm">
                              Upload Image
                              <input type="file" accept="image/*" (change)="onImageFileSelected(block.id, $event)" hidden />
                            </label>
                          </div>
                        }
                      </div>
                    }

                    <!-- ── BLOCK TYPE: VIDEO / EMBED ────────────────────── -->
                    @else if (block.type === 'video' || block.type === 'embed') {
                      <div
                        class="docs-editor__media-box"
                        [attr.data-layout]="block.layout || 'inset'"
                        [class.docs-editor__media-box--inset]="!block.layout || block.layout === 'inset'"
                        [class.docs-editor__media-box--wide]="block.layout === 'wide'"
                        [class.docs-editor__media-box--full]="block.layout === 'full'"
                        [class.docs-editor__media-box--two_up]="block.layout === 'two_up'"
                        [class.docs-editor__media-box--three_up]="block.layout === 'three_up'"
                        [class.docs-editor__media-box--gallery]="block.layout === 'gallery'"
                        [class.docs-editor__media-box--align-left]="block.align === 'left'"
                        [class.docs-editor__media-box--align-center]="!block.align || block.align === 'center'"
                        [class.docs-editor__media-box--align-right]="block.align === 'right'"
                        [class.docs-editor__media-box--radius-sharp]="block.radius === 'sharp'"
                        [class.docs-editor__media-box--radius-soft]="!block.radius || block.radius === 'soft'"
                        [class.docs-editor__media-box--radius-rounded]="block.radius === 'rounded'"
                        [class.docs-editor__media-box--radius-pill]="block.radius === 'pill'"
                        [style.maxWidth.px]="block.widthPx || null"
                      >
                        @if (block.url || uploadingPreviewUrl(block.id)) {
                          <div class="docs-editor__media-stage" [attr.data-media-stage]="block.id">
                            <div
                              class="docs-editor__video-wrapper"
                              [class.docs-editor__video-wrapper--resizing]="resizingMediaId() === block.id"
                              [class.docs-editor__video-wrapper--custom-height]="!!block.heightPx"
                              [class.docs-editor__media-img--radius-sharp]="block.radius === 'sharp'"
                              [class.docs-editor__media-img--radius-soft]="!block.radius || block.radius === 'soft'"
                              [class.docs-editor__media-img--radius-rounded]="block.radius === 'rounded'"
                              [class.docs-editor__media-img--radius-pill]="block.radius === 'pill'"
                              [style.height.px]="block.heightPx || null"
                            >
                              @if (!block.url && uploadingPreviewUrl(block.id)) {
                                <video
                                  [src]="uploadingPreviewUrl(block.id)!"
                                  controls
                                  class="docs-editor__video-elem"
                                  [style.height.px]="block.heightPx || null"
                                  [style.objectFit]="block.heightPx ? (block.mediaFit || 'contain') : null"
                                ></video>
                                <span class="docs-editor__uploading-badge">Uploading video…</span>
                              } @else if (block.type === 'video' && block.embedType === 'upload') {
                                <video
                                  [src]="block.url"
                                  [poster]="block.posterUrl || null"
                                  controls
                                  class="docs-editor__video-elem"
                                  [style.height.px]="block.heightPx || null"
                                  [style.objectFit]="block.heightPx ? (block.mediaFit || 'contain') : null"
                                ></video>
                              } @else {
                                <iframe
                                  [src]="getVideoEmbedSrc(block)"
                                  frameborder="0"
                                  allowfullscreen
                                  class="docs-editor__video-iframe"
                                  [style.height.px]="block.heightPx || null"
                                ></iframe>
                              }
                            </div>
                            @if (isBlockSelected(block.id) && block.url) {
                              <span
                                class="docs-media-handle docs-media-handle--left"
                                (pointerdown)="startMediaResize(block.id, 'left', $event)"
                                (dblclick)="resetMediaSize(block.id, 'width'); $event.stopPropagation()"
                                (click)="$event.stopPropagation()"
                                aria-label="Resize video width"
                              ></span>
                              <span
                                class="docs-media-handle docs-media-handle--right"
                                (pointerdown)="startMediaResize(block.id, 'right', $event)"
                                (dblclick)="resetMediaSize(block.id, 'width'); $event.stopPropagation()"
                                (click)="$event.stopPropagation()"
                                aria-label="Resize video width"
                              ></span>
                              <span
                                class="docs-media-handle docs-media-handle--bottom"
                                (pointerdown)="startMediaResize(block.id, 'bottom', $event)"
                                (dblclick)="resetMediaSize(block.id, 'height'); $event.stopPropagation()"
                                (click)="$event.stopPropagation()"
                                aria-label="Resize video height"
                              ></span>
                              <span
                                class="docs-media-handle docs-media-handle--corner"
                                (pointerdown)="startMediaResize(block.id, 'corner', $event)"
                                (dblclick)="resetMediaSize(block.id, 'all'); $event.stopPropagation()"
                                (click)="$event.stopPropagation()"
                                aria-label="Resize video width and height"
                              ></span>
                            }
                            @if (resizingMediaId() === block.id && resizingDimensions(); as dims) {
                              <span class="docs-media-size-hud">
                                {{ dims.width ?? 'Auto' }} × {{ dims.height ?? 'Auto' }} px
                              </span>
                            }
                          </div>
                          <input
                            type="text"
                            class="docs-editor__caption-input"
                            [(ngModel)]="block.caption"
                            (focus)="setFocusedBlock(block.id)"
                            (ngModelChange)="onBlockContentChange()"
                            placeholder="Type caption for video (optional)"
                          />
                        } @else {
                          <div class="docs-editor__media-placeholder">
                            <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="openEmbedInput(block.id)">
                              Embed Video
                            </button>
                            <label class="docs-button docs-button--secondary docs-button--sm">
                              Upload Video
                              <input type="file" accept="video/*" (change)="onVideoFileSelected(block.id, $event)" hidden />
                            </label>
                          </div>
                        }
                      </div>
                    }

                    <!-- ── BLOCK TYPE: LINK / RESOURCE CARD ─────────────── -->
                    @else if (block.type === 'link_card') {
                      <div class="docs-editor__link-card" (click)="selectBlock(block.id, $event)">
                        <div class="docs-editor__link-card-body">
                          <input
                            type="text"
                            class="docs-editor__link-card-title-input"
                            [(ngModel)]="block.linkTitle"
                            (click)="$event.stopPropagation()"
                            (focus)="setFocusedBlock(block.id)"
                            (ngModelChange)="onBlockContentChange()"
                            placeholder="Resource title"
                            aria-label="Resource title"
                          />
                          @if (block.linkDescription) {
                            <p class="docs-editor__link-card-desc">{{ block.linkDescription }}</p>
                          }
                          <span class="docs-editor__link-card-url">{{ block.url }}</span>
                        </div>
                        @if (block.posterUrl) {
                          <img [src]="block.posterUrl" [alt]="block.linkTitle || 'Link preview'" class="docs-editor__link-card-thumb" />
                        }
                        @if (block.url) {
                          <a
                            [href]="block.url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="docs-button docs-button--secondary docs-button--xs"
                            (click)="$event.stopPropagation()"
                          >
                            Open ↗
                          </a>
                        }
                      </div>
                    }

                    <!-- ── BLOCK TYPE: MODULAR SECTION (Overview, FAQ, Pros & Cons, Pricing, etc.) ── -->
                    @else if (block.type === 'tool_section' && block.toolSection) {
                      <div class="docs-editor__tool-section-wrap" (click)="$event.stopPropagation()">
                        <app-tool-section-editor
                          [section]="block.toolSection"
                          [index]="idx"
                          [total]="blocks().length"
                          [docId]="docId()"
                          [ensureDocReady]="ensureSectionDocReady"
                          (willMutate)="pushHistorySnapshot()"
                          (willMutateTyping)="onToolSectionTyping($event)"
                          (changed)="onBlockContentChange()"
                          (moveUp)="moveBlockUp(block.id)"
                          (moveDown)="moveBlockDown(block.id)"
                          (duplicate)="duplicateBlock(block.id)"
                          (remove)="deleteBlockWithUndo(block.id)"
                          (dragHandlePointerDown)="onSectionHandlePointerDown(block.id, $event)"
                          (dragHandleKeyDown)="onSectionHandleKeyDown(block.id, $event)"
                        />
                      </div>
                    }

                    @if (shouldShowBetweenPrompt(idx, 'bottom')) {
                      <div class="docs-editor__between-slot docs-editor__between-slot--bottom" (click)="$event.stopPropagation()">
                        <span class="docs-editor__between-line docs-editor__between-line--left" aria-hidden="true"></span>
                        <button
                          type="button"
                          class="docs-editor__between-prompt"
                          (mousedown)="$event.preventDefault(); $event.stopPropagation()"
                          (click)="insertEditorBlockAt(idx + 1, $event)"
                          aria-label="Click to add content here"
                        >
                          Click to add content here
                        </button>
                        <span class="docs-editor__between-line docs-editor__between-line--right" aria-hidden="true"></span>
                      </div>
                    }
                  </div>
                }
                @if (dropInsertIndex() === blocks().length) {
                  <div class="docs-editor__drop-indicator docs-editor__drop-indicator--bottom" aria-hidden="true">
                    <span class="docs-editor__drop-dot"></span>
                    <span class="docs-editor__drop-line"></span>
                    <span class="docs-editor__drop-badge">{{ dropHintLabel() }}</span>
                    <span class="docs-editor__drop-line"></span>
                    <span class="docs-editor__drop-dot"></span>
                  </div>
                }
              </div>

              <!-- Open Tail Writing Surface: click anywhere below sections/blocks to type immediately -->
              <div
                class="docs-editor__canvas-tail"
                (click)="onCanvasTailClick($event)"
              >
                @if (!isTrailingBlockFocusedEmptyParagraph()) {
                  <span class="docs-editor__canvas-tail-hint" aria-hidden="true">
                    Click anywhere to write...
                  </span>
                }
              </div>
              }
            </div>
          </div>

          <!-- Fixed Bottom-Center Sticky Glassy Dock ("+", Quick Tools in Edit Mode & Scroll-Top / Scroll-Bottom in Edit + Preview Modes) -->
          @if (!isModalOpen() && (mode() === 'edit' || renderScrollTopBtn() || renderScrollBottomBtn())) {
            <div
              class="docs-editor__plus-dock"
              (mousedown)="$event.preventDefault(); $event.stopPropagation()"
              (click)="$event.stopPropagation()"
            >
              @if (isPlusVisible(plusAnchorBlockId())) {
                <button
                  type="button"
                  class="docs-editor__plus-btn"
                  [class.docs-editor__plus-btn--visible]="isPlusVisible(plusAnchorBlockId())"
                [class.docs-editor__plus-btn--hidden]="!!activePlusBlockId()"
                [class.docs-editor__plus-btn--active]="!!activePlusBlockId()"
                (click)="togglePlusMenu(plusAnchorBlockId(), $event)"
                (mouseenter)="onPlusMouseEnter(plusAnchorBlockId())"
                (mouseleave)="onPlusMouseLeave()"
                (keydown)="onPlusKeyDown($event, plusAnchorBlockId())"
                aria-label="Insert block"
                [attr.aria-expanded]="!!activePlusBlockId()"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>

              @if (activePlusBlockId(); as targetBlockId) {
                <div
                  class="docs-editor__quick-toolbar"
                  [class.docs-editor__quick-toolbar--closing]="isPlusClosing()"
                  (animationend)="onQuickToolbarAnimationEnd($event)"
                  (keydown)="onQuickToolbarKeyDown($event, targetBlockId)"
                  (click)="$event.stopPropagation()"
                  role="toolbar"
                  aria-label="Insert options"
                >
                  <!-- 1. Close Button (First Item on the Left) -->
                  <button
                    type="button"
                    class="docs-quick-tool__btn docs-quick-tool__btn--close"
                    (click)="closePlusMenuAndFocusBtn(targetBlockId)"
                    aria-label="Close insert menu"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                    <docs-tooltip text="Close menu" />
                  </button>

                  <!-- Text Block Insert (Places cursor in new editor line) -->
                  <button
                    type="button"
                    class="docs-quick-tool__btn"
                    (click)="insertTextBlockFromQuickToolbar(targetBlockId)"
                    aria-label="Add text block"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4 7V4h16v3" />
                      <path d="M9 20h6" />
                      <path d="M12 4v16" />
                    </svg>
                    <docs-tooltip text="Add text" />
                  </button>

                  <!-- Media & Section Inserts (Inserted at cursor position) -->
                  <label
                    class="docs-quick-tool__btn docs-quick-tool__btn--upload"
                    tabindex="0"
                    (keydown.enter)="triggerPromptUpload($event)"
                    (keydown.space)="triggerPromptUpload($event)"
                    aria-label="Add image"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                      <circle cx="9" cy="9" r="2" />
                      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                    </svg>
                    <docs-tooltip text="Add an image" />
                    <input type="file" accept="image/*" (change)="onPlusMediaSelected(targetBlockId, 'image', $event)" hidden />
                  </label>

                  <label
                    class="docs-quick-tool__btn docs-quick-tool__btn--upload"
                    tabindex="0"
                    (keydown.enter)="triggerPromptUpload($event)"
                    (keydown.space)="triggerPromptUpload($event)"
                    aria-label="Add video"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect width="18" height="14" x="3" y="5" rx="2" />
                      <polygon points="10 9 15 12 10 15 10 9" />
                    </svg>
                    <docs-tooltip text="Add a video" />
                    <input type="file" accept="video/*" (change)="onPlusMediaSelected(targetBlockId, 'video', $event)" hidden />
                  </label>

                  <button
                    type="button"
                    class="docs-quick-tool__btn"
                    (click)="openPlusEmbedInput(targetBlockId)"
                    aria-label="Add embed"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <polyline points="8 16 4 12 8 8" />
                      <polyline points="16 8 20 12 16 16" />
                    </svg>
                    <docs-tooltip text="Add an embed" />
                  </button>

                  <button
                    type="button"
                    class="docs-quick-tool__btn"
                    (click)="convertBlockAndClose(targetBlockId, 'code')"
                    aria-label="Add code block"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M8 5a2 2 0 0 0-2 2v3a2 2 0 0 1-2 2 2 2 0 0 1 2 2v3a2 2 0 0 0 2 2" />
                      <path d="M16 5a2 2 0 0 1 2 2v3a2 2 0 0 0 2 2 2 2 0 0 0-2 2v3a2 2 0 0 1-2 2" />
                    </svg>
                    <docs-tooltip text="Add a code block" />
                  </button>

                  <button
                    type="button"
                    class="docs-quick-tool__btn"
                    (click)="openTablePicker(targetBlockId)"
                    aria-label="Add table"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect width="18" height="18" x="3" y="3" rx="2" />
                      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
                    </svg>
                    <docs-tooltip text="Add a table" />
                  </button>

                  <button
                    type="button"
                    class="docs-quick-tool__btn"
                    (click)="convertBlockAndClose(targetBlockId, 'divider')"
                    aria-label="Add divider"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <line x1="4" y1="6" x2="20" y2="6" />
                      <circle cx="8" cy="12" r="1" fill="currentColor" stroke="none" />
                      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
                      <circle cx="16" cy="12" r="1" fill="currentColor" stroke="none" />
                      <line x1="4" y1="18" x2="20" y2="18" />
                    </svg>
                    <docs-tooltip text="Add a new part" />
                  </button>

                  <button
                    type="button"
                    class="docs-quick-tool__btn"
                    (click)="openSectionLibrary(targetBlockId)"
                    aria-label="Add modular section template"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect width="7" height="7" x="3" y="3" rx="1" />
                      <rect width="7" height="7" x="14" y="3" rx="1" />
                      <rect width="7" height="7" x="3" y="14" rx="1" />
                      <path d="M14 17.5h7M17.5 14v7" />
                    </svg>
                    <docs-tooltip text="Sections (Overview, FAQ, Pros & Cons…)" />
                  </button>
                </div>
                }

                @if (!activePlusBlockId()) {
                  <button
                    type="button"
                    class="docs-editor__dock-sections-btn"
                    (click)="openSectionLibrary(plusAnchorBlockId())"
                    aria-label="Add modular section template"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect width="7" height="7" x="3" y="3" rx="1" />
                      <rect width="7" height="7" x="14" y="3" rx="1" />
                      <rect width="7" height="7" x="3" y="14" rx="1" />
                      <path d="M14 17.5h7M17.5 14v7" />
                    </svg>
                    <docs-tooltip text="Add section (Overview, FAQ, Pros & Cons…)" />
                  </button>
                }
              }

              @if (renderScrollTopBtn() || renderScrollBottomBtn()) {
                @if (mode() === 'edit') {
                  <span class="docs-editor__dock-divider" aria-hidden="true"></span>
                }
                @if (renderScrollTopBtn()) {
                  <button
                    type="button"
                    class="docs-editor__scroll-top-btn"
                    [class.docs-editor__scroll-top-btn--closing]="isScrollTopClosing()"
                    (animationend)="onScrollBtnAnimationEnd('top', $event)"
                    (click)="scrollCanvasToTop()"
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
                @if (renderScrollBottomBtn()) {
                  <button
                    type="button"
                    class="docs-editor__scroll-bottom-btn"
                    [class.docs-editor__scroll-bottom-btn--closing]="isScrollBottomClosing()"
                    (animationend)="onScrollBtnAnimationEnd('bottom', $event)"
                    (click)="scrollCanvasToBottom()"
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
              }
            </div>
          }
        }

        <!-- ── Right Inspector Rail (Strictly within navbar-to-zoom viewport band) ── -->
        @if (mode() === 'edit' && activeRightSidebar()) {
          <div class="docs-editor__right-rail">
            <aside
              class="docs-editor__right-sidebar"
            [class.docs-editor__right-sidebar--closing]="isSelectionToolbarClosing()"
            [class.docs-editor__right-sidebar--expanded]="showLinkPrompt() || showFontMenu() || (!!croppingBlockId() && croppingBlockId() === displayElementBlock()?.id)"
            [attr.data-sidebar-edge]="rightSidebarAnchorEdge()"
            (animationend)="onSelectionToolbarAnimationEnd($event)"
            (mousedown)="onRightSidebarMouseDown($event)"
            [attr.aria-label]="activeRightSidebar() === 'selection' ? 'Text Formatting' : 'Element Properties'"
          >
            <div class="docs-right-sidebar__header">
              <button
                type="button"
                class="docs-right-sidebar__target-btn"
                (click)="scrollToInspectorTarget()"
                [title]="'Jump to ' + rightSidebarFullLabel()"
                aria-label="Jump to selected component"
              >
                <span class="docs-right-sidebar__context-badge">
                  {{ rightSidebarShortLabel() }}
                </span>
                <span class="docs-right-sidebar__title">
                  {{ rightSidebarFullLabel() }}
                </span>
              </button>
              <button
                type="button"
                class="docs-right-sidebar__close"
                (click)="closeRightSidebar()"
                aria-label="Close formatting panel"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            @if (activeRightSidebar() === 'selection') {
              <div
                class="docs-selection-toolbar"
                [class.docs-selection-toolbar--closing]="isSelectionToolbarClosing()"
                role="toolbar"
                aria-label="Formatting"
              >
                <div class="docs-right-sidebar__section">
                  <span class="docs-right-sidebar__section-title">Style</span>
                  <div class="docs-right-sidebar__grid">
                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionFormatActive('bold')"
                      (click)="applyFormat('bold')"
                      aria-label="Bold"
                    >
                      <span class="docs-selection-toolbar__glyph docs-selection-toolbar__glyph--bold">B</span>
                      <span class="docs-selection-toolbar__label">Bold</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionFormatActive('italic')"
                      (click)="applyFormat('italic')"
                      aria-label="Italic"
                    >
                      <span class="docs-selection-toolbar__glyph docs-selection-toolbar__glyph--italic">i</span>
                      <span class="docs-selection-toolbar__label">Italic</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionFormatActive('underline')"
                      (click)="applyFormat('underline')"
                      aria-label="Underline"
                    >
                      <span class="docs-selection-toolbar__glyph docs-selection-toolbar__glyph--underline">U</span>
                      <span class="docs-selection-toolbar__label">Underline</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionFormatActive('strikethrough')"
                      (click)="applyFormat('strikethrough')"
                      aria-label="Strikethrough"
                    >
                      <span class="docs-selection-toolbar__glyph docs-selection-toolbar__glyph--strike">S</span>
                      <span class="docs-selection-toolbar__label">Strike</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionFormatActive('code')"
                      (click)="applyFormat('code')"
                      aria-label="Inline code"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
                      <span class="docs-selection-toolbar__label">Code</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionFormatActive('highlight')"
                      (click)="applyFormat('highlight')"
                      aria-label="Highlight"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 11-6 6v3h4l6-6"/><path d="m15 4-5 5a1.5 1.5 0 0 0 0 2.1l3.9 3.9a1.5 1.5 0 0 0 2.1 0l5-5"/></svg>
                      <span class="docs-selection-toolbar__label">Highlight</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionFormatActive('link')"
                      (click)="toggleLinkPrompt()"
                      aria-label="Link"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                      <span class="docs-selection-toolbar__label">Link</span>
                    </button>
                  </div>
                </div>

                @if (showLinkPrompt()) {
                  <div class="docs-right-sidebar__link-box">
                    <input
                      type="text"
                      inputmode="url"
                      class="docs-right-sidebar__link-input"
                      [(ngModel)]="linkUrl"
                      (keydown.enter)="applyLink()"
                      (keydown.escape)="showLinkPrompt.set(false)"
                      placeholder="https:// or mailto:"
                      aria-label="Link URL"
                    />
                    <div class="docs-right-sidebar__link-actions">
                      <button type="button" class="docs-button docs-button--ghost docs-button--xs" (click)="showLinkPrompt.set(false)">Cancel</button>
                      <button type="button" class="docs-button docs-button--primary docs-button--xs" (click)="applyLink()">Apply</button>
                    </div>
                  </div>
                }

                @if (canCustomizeSelectionFont()) {
                  @let activeFontOpt = selectedBlockFontOption();
                  <div class="docs-right-sidebar__section">
                    <span class="docs-right-sidebar__section-title">Font Style</span>
                    <div class="docs-font-dropdown">
                      <button
                        type="button"
                        class="docs-font-dropdown__trigger"
                        [class.docs-font-dropdown__trigger--open]="showFontMenu()"
                        (click)="toggleFontMenu()"
                        aria-haspopup="listbox"
                        [attr.aria-expanded]="showFontMenu()"
                        aria-label="Font style"
                      >
                        <span class="docs-font-dropdown__trigger-main">
                          <span
                            class="docs-font-dropdown__glyph"
                            [style.font-family]="activeFontOpt.sampleCss"
                            aria-hidden="true"
                          >Aa</span>
                          <span class="docs-font-dropdown__label">{{ activeFontOpt.label }}</span>
                        </span>
                        <svg
                          width="14"
                          height="14"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.75"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          class="docs-font-dropdown__chevron"
                          [class.docs-font-dropdown__chevron--open]="showFontMenu()"
                          aria-hidden="true"
                        >
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>

                      @if (showFontMenu() || isFontMenuClosing()) {
                        <div
                          class="docs-font-dropdown__menu"
                          [class.docs-font-dropdown__menu--closing]="isFontMenuClosing()"
                          role="listbox"
                          aria-label="Suggested font styles"
                        >
                          @for (opt of fontStyleOptions; track opt.value) {
                            @let isSelected = activeFontOpt.value === opt.value;
                            <button
                              type="button"
                              role="option"
                              class="docs-font-dropdown__option"
                              [class.docs-font-dropdown__option--selected]="isSelected"
                              [attr.aria-selected]="isSelected"
                              (click)="applySelectedBlockFont(opt.value)"
                            >
                              <span
                                class="docs-font-dropdown__option-preview"
                                [style.font-family]="opt.sampleCss"
                                aria-hidden="true"
                              >Ag</span>
                              <span class="docs-font-dropdown__option-copy">
                                <span
                                  class="docs-font-dropdown__option-name"
                                  [style.font-family]="opt.sampleCss"
                                >{{ opt.label }}</span>
                                <span class="docs-font-dropdown__option-hint">{{ opt.hint }}</span>
                              </span>
                              @if (isSelected) {
                                <svg
                                  width="13"
                                  height="13"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  stroke-width="2.2"
                                  stroke-linecap="round"
                                  stroke-linejoin="round"
                                  class="docs-font-dropdown__option-check"
                                  aria-hidden="true"
                                >
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              }
                            </button>
                          }
                        </div>
                      }
                    </div>
                  </div>
                }

                <div class="docs-right-sidebar__section">
                  <span class="docs-right-sidebar__section-title">Turn into</span>
                  <div class="docs-right-sidebar__grid">
                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionBlockType('paragraph')"
                      (click)="convertSelectedBlock('paragraph')"
                      aria-label="Paragraph"
                    >
                      <span class="docs-selection-toolbar__glyph">¶</span>
                      <span class="docs-selection-toolbar__label">Text</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionBlockType('heading1')"
                      (click)="convertSelectedBlock('heading1')"
                      aria-label="Heading 1"
                    >
                      <span class="docs-selection-toolbar__glyph">H1</span>
                      <span class="docs-selection-toolbar__label">Heading 1</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionBlockType('heading2')"
                      (click)="convertSelectedBlock('heading2')"
                      aria-label="Heading 2"
                    >
                      <span class="docs-selection-toolbar__glyph">H2</span>
                      <span class="docs-selection-toolbar__label">Heading 2</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionBlockType('heading3')"
                      (click)="convertSelectedBlock('heading3')"
                      aria-label="Heading 3"
                    >
                      <span class="docs-selection-toolbar__glyph">H3</span>
                      <span class="docs-selection-toolbar__label">Heading 3</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionBlockType('quote')"
                      (click)="convertSelectedBlock('quote')"
                      aria-label="Quote"
                    >
                      <span class="docs-selection-toolbar__glyph">”</span>
                      <span class="docs-selection-toolbar__label">Quote</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionBlockType('bullet_list')"
                      (click)="convertSelectedBlock('bullet_list')"
                      aria-label="Bullet list"
                    >
                      <span class="docs-selection-toolbar__glyph">•</span>
                      <span class="docs-selection-toolbar__label">Bulleted</span>
                    </button>

                    <button
                      type="button"
                      class="docs-selection-toolbar__btn"
                      [class.docs-selection-toolbar__btn--active]="isSelectionBlockType('numbered_list')"
                      (click)="convertSelectedBlock('numbered_list')"
                      aria-label="Numbered list"
                    >
                      <span class="docs-selection-toolbar__glyph">1.</span>
                      <span class="docs-selection-toolbar__label">Numbered</span>
                    </button>
                  </div>
                </div>
              </div>
            } @else if (displayElementBlock(); as selBlock) {
              <div
                class="docs-selection-toolbar"
                [class.docs-selection-toolbar--closing]="isSelectionToolbarClosing()"
                role="toolbar"
                [attr.aria-label]="selBlock.type + ' properties'"
              >
                @if (selBlock.type === 'image') {
                  <div class="docs-right-sidebar__section">
                    <span class="docs-right-sidebar__section-title">Image</span>
                    <div class="docs-right-sidebar__grid">
                      <label class="docs-selection-toolbar__btn" tabindex="0" aria-label="Replace">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        <span class="docs-selection-toolbar__label">Replace</span>
                        <input type="file" accept="image/*" (change)="onReplaceImageFile(selBlock.id, $event)" hidden />
                      </label>
                      <button
                        type="button"
                        class="docs-selection-toolbar__btn"
                        [class.docs-selection-toolbar__btn--active]="croppingBlockId() === selBlock.id"
                        [disabled]="!selBlock.url"
                        (click)="croppingBlockId() === selBlock.id ? discardImageCrop() : startImageCrop(selBlock.id)"
                        aria-label="Crop image"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>
                        <span class="docs-selection-toolbar__label">Crop</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="openAltTextModal(selBlock.id)" aria-label="Alt text">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>
                        <span class="docs-selection-toolbar__label">Alt text</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="rotateImage(selBlock.id)" aria-label="Rotate">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.85.83 6.72 2.24L21 8"/><polyline points="21 3 21 8 16 8"/></svg>
                        <span class="docs-selection-toolbar__label">Rotate</span>
                      </button>
                      <button
                        type="button"
                        class="docs-selection-toolbar__btn"
                        [class.docs-selection-toolbar__btn--active]="!!selBlock.flipH"
                        (click)="flipImageHorizontal(selBlock.id)"
                        aria-label="Flip horizontal"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h3"/><path d="M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3"/><path d="M12 20v2"/><path d="M12 14v2"/><path d="M12 8v2"/><path d="M12 2v2"/></svg>
                        <span class="docs-selection-toolbar__label">Flip</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="cycleBlockAlign(selBlock.id)" aria-label="Align">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="21" y1="6" x2="3" y2="6"/><line x1="17" y1="12" x2="7" y2="12"/><line x1="19" y1="18" x2="5" y2="18"/></svg>
                        <span class="docs-selection-toolbar__label">Align</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="cycleBlockLayout(selBlock.id)" aria-label="Width">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="14" x="3" y="5" rx="2"/></svg>
                        <span class="docs-selection-toolbar__label">Width</span>
                      </button>
                      <button
                        type="button"
                        class="docs-selection-toolbar__btn"
                        [class.docs-selection-toolbar__btn--active]="!!selBlock.heightPx"
                        (click)="cycleMediaHeight(selBlock.id)"
                        aria-label="Height"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><polyline points="8 7 12 3 16 7"/><polyline points="8 17 12 21 16 17"/></svg>
                        <span class="docs-selection-toolbar__label">{{ selBlock.heightPx ? 'H · ' + selBlock.heightPx : 'Height' }}</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="cycleImageRadius(selBlock.id)" aria-label="Border curve">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12V7a4 4 0 0 1 4-4h5"/><path d="M21 12v5a4 4 0 0 1-4 4h-5"/><path d="M12 3h5a4 4 0 0 1 4 4v5"/><path d="M3 12v5a4 4 0 0 0 4 4h5"/></svg>
                        <span class="docs-selection-toolbar__label">Curve</span>
                      </button>
                      <button
                        type="button"
                        class="docs-selection-toolbar__btn"
                        (click)="cycleMediaFit(selBlock.id)"
                        aria-label="Frame fit"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/></svg>
                        <span class="docs-selection-toolbar__label">{{ (selBlock.mediaFit || 'cover') === 'cover' ? 'Fill' : 'Contain' }}</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="downloadMedia(selBlock)" aria-label="Download">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        <span class="docs-selection-toolbar__label">Download</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="openMediaOriginal(selBlock)" aria-label="Open original">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                        <span class="docs-selection-toolbar__label">Open</span>
                      </button>
                    </div>
                  </div>

                  @if (croppingBlockId() === selBlock.id) {
                    <div class="docs-right-sidebar__section docs-right-sidebar__crop-panel">
                      <span class="docs-right-sidebar__section-title">Crop Frame</span>
                      <div class="docs-editor__crop-presets">
                        @for (preset of ['free', '16:9', '4:3', '1:1', '3:4']; track preset) {
                          <button
                            type="button"
                            class="docs-editor__crop-preset-btn"
                            [class.docs-editor__crop-preset-btn--active]="cropAspectPreset() === preset"
                            (click)="setCropAspectPreset($any(preset))"
                          >
                            {{ preset === 'free' ? 'Free' : preset }}
                          </button>
                        }
                      </div>
                      <div class="docs-right-sidebar__crop-actions">
                        <button type="button" class="docs-button docs-button--ghost docs-button--xs" (click)="resetCropDraft()">Reset</button>
                        <button type="button" class="docs-button docs-button--secondary docs-button--xs" (click)="discardImageCrop()">Discard</button>
                        <button type="button" class="docs-button docs-button--primary docs-button--xs" (click)="saveImageCrop()">Save</button>
                      </div>
                    </div>
                  }
                } @else if (selBlock.type === 'video') {
                  <div class="docs-right-sidebar__section">
                    <span class="docs-right-sidebar__section-title">Video</span>
                    <div class="docs-right-sidebar__grid">
                      <label class="docs-selection-toolbar__btn" tabindex="0" aria-label="Replace">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        <span class="docs-selection-toolbar__label">Replace</span>
                        <input type="file" accept="video/*" (change)="onReplaceVideoFile(selBlock.id, $event)" hidden />
                      </label>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="openPosterModal(selBlock.id)" aria-label="Poster image">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/></svg>
                        <span class="docs-selection-toolbar__label">Poster</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="cycleBlockAlign(selBlock.id)" aria-label="Align">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="21" y1="6" x2="3" y2="6"/><line x1="17" y1="12" x2="7" y2="12"/><line x1="19" y1="18" x2="5" y2="18"/></svg>
                        <span class="docs-selection-toolbar__label">Align</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="cycleImageRadius(selBlock.id)" aria-label="Border curve">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12V7a4 4 0 0 1 4-4h5"/><path d="M21 12v5a4 4 0 0 1-4 4h-5"/><path d="M12 3h5a4 4 0 0 1 4 4v5"/><path d="M3 12v5a4 4 0 0 0 4 4h5"/></svg>
                        <span class="docs-selection-toolbar__label">Curve</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="cycleBlockLayout(selBlock.id)" aria-label="Width">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="14" x="3" y="5" rx="2"/></svg>
                        <span class="docs-selection-toolbar__label">Width</span>
                      </button>
                      <button
                        type="button"
                        class="docs-selection-toolbar__btn"
                        [class.docs-selection-toolbar__btn--active]="!!selBlock.heightPx"
                        (click)="cycleMediaHeight(selBlock.id)"
                        aria-label="Height"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><polyline points="8 7 12 3 16 7"/><polyline points="8 17 12 21 16 17"/></svg>
                        <span class="docs-selection-toolbar__label">{{ selBlock.heightPx ? 'H · ' + selBlock.heightPx : 'Height' }}</span>
                      </button>
                      @if (selBlock.embedType === 'upload') {
                        <button type="button" class="docs-selection-toolbar__btn" (click)="cycleMediaFit(selBlock.id)" aria-label="Frame fit">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="m21 3-7 7"/><path d="m3 21 7-7"/></svg>
                          <span class="docs-selection-toolbar__label">{{ (selBlock.mediaFit || 'contain') === 'cover' ? 'Fill' : 'Contain' }}</span>
                        </button>
                      } @else if (selBlock.embedType === 'youtube' || selBlock.embedType === 'vimeo') {
                        <button type="button" class="docs-selection-toolbar__btn" (click)="openEmbedInput(selBlock.id)" aria-label="Edit video URL">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>
                          <span class="docs-selection-toolbar__label">Edit URL</span>
                        </button>
                      }
                      <button type="button" class="docs-selection-toolbar__btn" (click)="downloadMedia(selBlock)" aria-label="Download">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        <span class="docs-selection-toolbar__label">Download</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="openMediaOriginal(selBlock)" aria-label="Open original">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                        <span class="docs-selection-toolbar__label">Open</span>
                      </button>
                    </div>
                  </div>
                } @else if (selBlock.type === 'file') {
                  <div class="docs-right-sidebar__section">
                    <span class="docs-right-sidebar__section-title">File</span>
                    <div class="docs-right-sidebar__grid">
                      <label class="docs-selection-toolbar__btn" tabindex="0" aria-label="Replace">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
                        <span class="docs-selection-toolbar__label">Replace</span>
                        <input type="file" (change)="onGenericFileSelected(selBlock.id, $event)" hidden />
                      </label>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="downloadMedia(selBlock)" aria-label="Download">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        <span class="docs-selection-toolbar__label">Download</span>
                      </button>
                    </div>
                  </div>
                } @else if (selBlock.type === 'embed') {
                  <div class="docs-right-sidebar__section">
                    <span class="docs-right-sidebar__section-title">Embed</span>
                    <div class="docs-right-sidebar__grid">
                      <button type="button" class="docs-selection-toolbar__btn" (click)="openEmbedInput(selBlock.id)" aria-label="Edit embed">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polygon points="10 8 16 12 10 16 10 8"/></svg>
                        <span class="docs-selection-toolbar__label">Edit URL</span>
                      </button>
                    </div>
                  </div>
                } @else if (selBlock.type === 'table') {
                  <div class="docs-right-sidebar__section">
                    <span class="docs-right-sidebar__section-title">Table</span>
                    <div class="docs-right-sidebar__grid">
                      <button type="button" class="docs-selection-toolbar__btn" (click)="insertTableRowAbove(selBlock.id)" aria-label="Row above">
                        <span class="docs-selection-toolbar__glyph">+R</span>
                        <span class="docs-selection-toolbar__label">Row above</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="insertTableRowBelow(selBlock.id)" aria-label="Row below">
                        <span class="docs-selection-toolbar__glyph">+R</span>
                        <span class="docs-selection-toolbar__label">Row below</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="insertTableColumnLeft(selBlock.id)" aria-label="Column left">
                        <span class="docs-selection-toolbar__glyph">+C</span>
                        <span class="docs-selection-toolbar__label">Col left</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="insertTableColumnRight(selBlock.id)" aria-label="Column right">
                        <span class="docs-selection-toolbar__glyph">+C</span>
                        <span class="docs-selection-toolbar__label">Col right</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="deleteActiveTableRow(selBlock.id)" aria-label="Delete row">
                        <span class="docs-selection-toolbar__glyph">-R</span>
                        <span class="docs-selection-toolbar__label">Del row</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="deleteActiveTableColumn(selBlock.id)" aria-label="Delete column">
                        <span class="docs-selection-toolbar__glyph">-C</span>
                        <span class="docs-selection-toolbar__label">Del col</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="toggleTableHeader(selBlock.id)" aria-label="Header row">
                        <span class="docs-selection-toolbar__glyph">H</span>
                        <span class="docs-selection-toolbar__label">Header</span>
                      </button>
                      <button type="button" class="docs-selection-toolbar__btn" (click)="cycleTableCellAlignment(selBlock.id)" aria-label="Align cells">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="21" y1="6" x2="3" y2="6"/><line x1="17" y1="12" x2="7" y2="12"/><line x1="19" y1="18" x2="5" y2="18"/></svg>
                        <span class="docs-selection-toolbar__label">Align</span>
                      </button>
                    </div>
                  </div>
                }

                <div class="docs-right-sidebar__section">
                  <span class="docs-right-sidebar__section-title">Block</span>
                  <div class="docs-right-sidebar__grid">
                    <button type="button" class="docs-selection-toolbar__btn" (click)="moveBlockUp(selBlock.id)" aria-label="Move up">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>
                      <span class="docs-selection-toolbar__label">Move up</span>
                    </button>
                    <button type="button" class="docs-selection-toolbar__btn" (click)="moveBlockDown(selBlock.id)" aria-label="Move down">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
                      <span class="docs-selection-toolbar__label">Move down</span>
                    </button>
                    <button type="button" class="docs-selection-toolbar__btn" (click)="duplicateBlock(selBlock.id)" aria-label="Duplicate">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                      <span class="docs-selection-toolbar__label">Duplicate</span>
                    </button>
                    <button type="button" class="docs-selection-toolbar__btn" (click)="deleteBlockWithUndo(selBlock.id)" aria-label="Delete block">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
                      <span class="docs-selection-toolbar__label">Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            }
            </aside>
          </div>
        }

        <!-- ── Bottom-Right Content Zoom Controls ── -->
        <div
          class="docs-editor__zoom-bar"
          (mousedown)="$event.stopPropagation()"
          (click)="$event.stopPropagation()"
          role="group"
          aria-label="Content zoom controls"
        >
          <button
            type="button"
            class="docs-zoom-bar__btn"
            (click)="zoomOut()"
            [disabled]="zoomPercent() <= 50"
            aria-label="Zoom out"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <docs-tooltip text="Zoom out" />
          </button>
          <button
            type="button"
            class="docs-zoom-bar__reset"
            (click)="resetZoom()"
            aria-label="Reset zoom to actual size"
          >
            {{ zoomPercent() }}%
            <docs-tooltip text="Actual size (100%)" />
          </button>
          <button
            type="button"
            class="docs-zoom-bar__btn"
            (click)="zoomIn()"
            [disabled]="zoomPercent() >= 200"
            aria-label="Zoom in"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <docs-tooltip text="Zoom in" />
          </button>
        </div>
      </div>

      <!-- ── Fallback Link Prompt Popover (when right sidebar closed) ────── -->
      @if (showLinkPrompt() && !activeRightSidebar()) {
        <div class="docs-editor__link-popover" (mousedown)="$event.stopPropagation()">
          <input
            #linkInputElem
            type="text"
            inputmode="url"
            class="docs-editor__link-input"
            [(ngModel)]="linkUrl"
            (keydown.enter)="applyLink()"
            (keydown.escape)="showLinkPrompt.set(false)"
            placeholder="Paste https:// or mailto: link..."
          />
          <button type="button" class="docs-button docs-button--primary docs-button--xs" (click)="applyLink()">Link</button>
          <button type="button" class="docs-button docs-button--ghost docs-button--xs" (click)="showLinkPrompt.set(false)">✕</button>
        </div>
      }

      <!-- ── Keyboard Shortcuts Modal Dialog ─────────────────────────────── -->
      @if (showShortcutsModal()) {
        <div class="docs-modal__backdrop" (click)="showShortcutsModal.set(false)"></div>
        <div class="docs-shortcuts-dialog docs-modal__box" role="dialog" aria-label="Keyboard Shortcuts">
          <header class="docs-modal__header">
            <h3 class="docs-modal__title">Keyboard Shortcuts</h3>
            <button type="button" class="docs-icon-button docs-icon-button--xs" (click)="showShortcutsModal.set(false)">✕</button>
          </header>
          <div class="docs-modal__body">
            <input
              type="text"
              class="docs-shortcuts__search"
              placeholder="Search shortcuts..."
              [ngModel]="shortcutsSearchQuery()"
              (ngModelChange)="shortcutsSearchQuery.set($event)"
              autofocus
            />
            <div class="docs-shortcuts__list">
              @for (group of filteredShortcutGroups(); track group.category) {
                <div class="docs-shortcuts__group">
                  <h4 class="docs-shortcuts__group-title">{{ group.category }}</h4>
                  @for (sc of group.items; track sc.keys) {
                    <div class="docs-shortcuts__row">
                      <span class="docs-shortcuts__label">{{ sc.label }}</span>
                      <div class="docs-shortcuts__keycaps">
                        <kbd>{{ sc.keys }}</kbd>
                      </div>
                    </div>
                  }
                </div>
              }
            </div>
          </div>
        </div>
      }

      <!-- ── Action Command Palette Modal ─────────────────────────────────── -->
      @if (showActionPalette()) {
        <div class="docs-modal__backdrop" (click)="showActionPalette.set(false)"></div>
        <div class="docs-slash-menu docs-modal__box docs-action-palette" role="dialog" aria-label="Command Palette">
          <div class="docs-action-palette__header">
            <input
              type="text"
              class="docs-input docs-input--sm"
              placeholder="Type a command or search..."
              [ngModel]="actionPaletteQuery()"
              (ngModelChange)="actionPaletteQuery.set($event)"
              (keydown)="onActionPaletteKeyDown($event)"
              autofocus
            />
          </div>
          <div class="docs-action-palette__list">
            @for (cmd of filteredActionPaletteItems(); track cmd.id; let cIdx = $index) {
              <button
                type="button"
                class="docs-slash-menu__item"
                [class.docs-slash-menu__item--active]="actionPaletteIndex() === cIdx"
                (click)="cmd.action()"
                (mouseenter)="actionPaletteIndex.set(cIdx)"
              >
                <span class="docs-slash-menu__icon">
                  @switch (cmd.id) {
                    @case ('publish') {
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>
                    }
                    @case ('toggle-preview') {
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>
                    }
                    @case ('find-replace') {
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                    }
                    @case ('insert-image') {
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
                    }
                    @case ('insert-video') {
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2" ry="2"/></svg>
                    }
                    @case ('insert-code') {
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
                    }
                    @case ('keyboard-shortcuts') {
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="20" height="16" x="2" y="4" rx="2"/><path d="M6 8h.001M10 8h.001M14 8h.001M18 8h.001M8 12h.001M12 12h.001M16 12h.001M7 16h10"/></svg>
                    }
                    @case ('duplicate') {
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                    }
                    @default {
                      <span>{{ cmd.icon }}</span>
                    }
                  }
                </span>
                <div class="docs-slash-menu__info">
                  <p class="docs-slash-menu__title">{{ cmd.label }}</p>
                  <p class="docs-slash-menu__desc">{{ cmd.desc }}</p>
                </div>
                @if (cmd.shortcut) {
                  <span class="docs-slash-menu__keycap">({{ cmd.shortcut }})</span>
                }
              </button>
            }
          </div>
        </div>
      }

      <!-- ── Find & Replace Dialog ────────────────────────────────────────── -->
      @if (showFindModal()) {
        <div class="docs-modal__backdrop" (click)="showFindModal.set(false)"></div>
        <div class="docs-modal__box docs-find-modal" role="dialog" aria-label="Find and Replace">
          <header class="docs-modal__header">
            <h3 class="docs-modal__title">Find & Replace</h3>
            <button type="button" class="docs-icon-button docs-icon-button--xs" (click)="showFindModal.set(false)">✕</button>
          </header>
          <div class="docs-modal__body">
            <div class="docs-form-group">
              <input
                type="text"
                class="docs-input docs-input--sm"
                placeholder="Find in document..."
                [ngModel]="findQuery()"
                (ngModelChange)="findQuery.set($event)"
                (keydown.enter)="findNext()"
                autofocus
              />
            </div>
            <div class="docs-form-group" style="margin-top: 8px;">
              <input
                type="text"
                class="docs-input docs-input--sm"
                placeholder="Replace with..."
                [ngModel]="replaceQuery()"
                (ngModelChange)="replaceQuery.set($event)"
                (keydown.enter)="replaceAll()"
              />
            </div>
          </div>
          <footer class="docs-modal__actions">
            <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="findNext()">Find Next</button>
            <button type="button" class="docs-button docs-button--primary docs-button--sm" (click)="replaceAll()">Replace All</button>
          </footer>
        </div>
      }

      <!-- ── Embed Video Prompt Modal ────────────────────────────────────── -->
      @if (showEmbedModal()) {
        <div class="docs-modal__backdrop" (click)="showEmbedModal.set(false)"></div>
        <div class="docs-modal__box">
          <header class="docs-modal__header">
            <h3 class="docs-modal__title">Embed Video</h3>
            <button type="button" class="docs-icon-button docs-icon-button--xs" (click)="showEmbedModal.set(false)">✕</button>
          </header>
          <div class="docs-modal__body">
            <p class="docs-form-helper">Supported: YouTube or Vimeo links.</p>
            <div class="docs-form-group">
              <input
                type="text"
                inputmode="url"
                class="docs-input"
                [(ngModel)]="embedUrl"
                (keydown.enter)="confirmEmbedVideo()"
                placeholder="https://www.youtube.com/watch?v=..."
              />
            </div>
          </div>
          <footer class="docs-modal__actions">
            <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="showEmbedModal.set(false)">Cancel</button>
            <button type="button" class="docs-button docs-button--primary docs-button--sm" (click)="confirmEmbedVideo()">Embed</button>
          </footer>
        </div>
      }

      <!-- ── Image Alt Text Modal ────────────────────────────────────────── -->
      @if (showAltTextModal()) {
        <div class="docs-modal__backdrop" (click)="showAltTextModal.set(false)"></div>
        <div class="docs-modal__box" role="dialog" aria-label="Edit Image Description">
          <header class="docs-modal__header">
            <h3 class="docs-modal__title">Alt Text</h3>
            <button type="button" class="docs-icon-button docs-icon-button--xs" (click)="showAltTextModal.set(false)">✕</button>
          </header>
          <div class="docs-modal__body">
            <p class="docs-form-helper">Describe this image for screen readers and image fallbacks.</p>
            <div class="docs-form-group">
              <input
                type="text"
                class="docs-input"
                [(ngModel)]="altTextInput"
                (keydown.enter)="saveAltText()"
                placeholder="e.g., Upload flow diagram"
                autofocus
              />
            </div>
          </div>
          <footer class="docs-modal__actions">
            <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="showAltTextModal.set(false)">Cancel</button>
            <button type="button" class="docs-button docs-button--primary docs-button--sm" (click)="saveAltText()">Save</button>
          </footer>
        </div>
      }

      <!-- ── Video Poster Modal ──────────────────────────────────────────── -->
      @if (showPosterModal()) {
        <div class="docs-modal__backdrop" (click)="showPosterModal.set(false)"></div>
        <div class="docs-modal__box" role="dialog" aria-label="Set Poster Frame">
          <header class="docs-modal__header">
            <h3 class="docs-modal__title">Video Poster Image</h3>
            <button type="button" class="docs-icon-button docs-icon-button--xs" (click)="showPosterModal.set(false)">✕</button>
          </header>
          <div class="docs-modal__body">
            <p class="docs-form-helper">Preview thumbnail shown before playback.</p>
            <div class="docs-form-group">
              <input
                type="text"
                inputmode="url"
                class="docs-input"
                [(ngModel)]="posterUrlInput"
                (keydown.enter)="savePosterUrl()"
                placeholder="https://example.com/poster.jpg"
                autofocus
              />
            </div>
          </div>
          <footer class="docs-modal__actions">
            <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="showPosterModal.set(false)">Cancel</button>
            <button type="button" class="docs-button docs-button--primary docs-button--sm" (click)="savePosterUrl()">Save</button>
          </footer>
        </div>
      }

      <!-- ── Table Insert Size Picker Modal ──────────────────────────────── -->
      @if (showTablePickerModal()) {
        <div class="docs-modal__backdrop" (click)="showTablePickerModal.set(false)"></div>
        <div class="docs-modal__box" role="dialog" aria-label="Insert Table">
          <header class="docs-modal__header">
            <h3 class="docs-modal__title">Insert Table</h3>
            <button type="button" class="docs-icon-button docs-icon-button--xs" (click)="showTablePickerModal.set(false)">✕</button>
          </header>
          <div class="docs-modal__body">
            <p class="docs-form-helper">Choose the initial number of rows and columns (up to 12 cols, 50 rows).</p>
            <div class="docs-modal__grid-row">
              <label class="docs-form-label docs-modal__grid-col">
                <span>Rows (1–50):</span>
                <input
                  type="number"
                  min="1"
                  max="50"
                  class="docs-input docs-input--sm"
                  [(ngModel)]="tablePickerRows"
                  (keydown.enter)="confirmTableInsert()"
                />
              </label>
              <label class="docs-form-label docs-modal__grid-col">
                <span>Columns (1–12):</span>
                <input
                  type="number"
                  min="1"
                  max="12"
                  class="docs-input docs-input--sm"
                  [(ngModel)]="tablePickerCols"
                  (keydown.enter)="confirmTableInsert()"
                />
              </label>
            </div>
          </div>
          <footer class="docs-modal__actions">
            <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="showTablePickerModal.set(false)">Cancel</button>
            <button type="button" class="docs-button docs-button--primary docs-button--sm" (click)="confirmTableInsert()">Insert Table</button>
          </footer>
        </div>
      }

      <!-- ── Section Templates Library Modal (Overview, FAQ, Pros & Cons, Pricing…) ── -->
      <app-tool-template-library
        [open]="showTemplateLibrary()"
        (closed)="showTemplateLibrary.set(false)"
        (templateSelected)="onSectionTemplatePicked($event)"
      />

      <!-- ── Delete Story Confirmation Modal ─────────────────────────────── -->
      @if (showDeleteModal()) {
        <div class="docs-modal__backdrop" (click)="showDeleteModal.set(false)"></div>
        <div class="docs-modal__box">
          <header class="docs-modal__header">
            <h3 class="docs-modal__title">Delete Story?</h3>
            <button type="button" class="docs-icon-button docs-icon-button--xs" (click)="showDeleteModal.set(false)">✕</button>
          </header>
          <div class="docs-modal__body">
            <p>Are you sure you want to delete <strong>{{ title() || 'this story' }}</strong>? This action cannot be undone.</p>
          </div>
          <footer class="docs-modal__actions">
            <button type="button" class="docs-button docs-button--secondary docs-button--sm" (click)="showDeleteModal.set(false)">Cancel</button>
            <button type="button" class="docs-button docs-button--danger docs-button--sm" (click)="executeDelete()">Delete</button>
          </footer>
        </div>
      }
    </div>
  `
})
export class DocsEditorComponent implements OnInit, OnDestroy, ComponentCanDeactivate {
  private readonly docService = inject(DocService);
  readonly toast = inject(DocsToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly sanitizer = inject(DomSanitizer, { optional: true });
  private readonly hostEl = inject(ElementRef<HTMLElement>, { optional: true });

  readonly mode = signal<'edit' | 'preview'>('edit');
  readonly docId = signal<string>('');
  readonly title = signal<string>('');
  readonly blocks = signal<DocBlock[]>([]);
  readonly version = signal<number>(1);
  readonly docStatus = signal<string>('DRAFT');
  readonly saveState = signal<'saved' | 'dirty' | 'saving' | 'error' | 'offline'>('saved');
  private autosaveDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private autosaveMaxIntervalTimer: ReturnType<typeof setTimeout> | null = null;
  private firstUnsavedChangeTimestamp: number | null = null;
  private isSaveInFlight = false;
  private hasPendingSaveWhileInFlight = false;
  private retryAttempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private minIndicatorTimer: ReturnType<typeof setTimeout> | null = null;

  readonly isInitialLoading = signal<boolean>(false);
  readonly loadError = signal<string | null>(null);
  readonly isPreparingPublish = signal<boolean>(false);
  readonly isMenuOpen = signal<boolean>(false);
  readonly showDeleteModal = signal<boolean>(false);
  readonly showEmbedModal = signal<boolean>(false);
  readonly embedUrl = signal<string>('');
  private embedTargetBlockId: string | null = null;
  private embedInsertAfter = false;
  private embedCaretSnapshot: { blockId: string; start: number; end: number; listItemIdx?: number } | null = null;

  readonly activePlusBlockId = signal<string | null>(null);
  readonly hoveredPlusBlockId = signal<string | null>(null);
  readonly showPlusTooltip = signal<boolean>(false);
  readonly isPlusClosing = signal<boolean>(false);
  private plusCloseTimer: ReturnType<typeof setTimeout> | null = null;
  readonly lastCaret = signal<{ blockId: string; start: number; end: number; listItemIdx?: number } | null>(null);
  readonly focusedBlockId = signal<string | null>(null);
  readonly hoveredBlockId = signal<string | null>(null);
  readonly lastInsertedEditorBlockId = signal<string | null>(null);
  private lastInsertedEditorBlockTimer: ReturnType<typeof setTimeout> | null = null;
  readonly dropInsertIndex = signal<number | null>(null);
  readonly dropHintLabel = signal<string>('Drop resource here');
  readonly uploadingPreviews = signal<Record<string, string>>({});
  readonly resizingMediaId = signal<string | null>(null);
  readonly resizingDimensions = signal<{ width?: number; height?: number } | null>(null);
  readonly croppingBlockId = signal<string | null>(null);
  readonly cropDraftRect = signal<MediaCropRect>({ x: 0, y: 0, width: 100, height: 100, aspect: 'free' });
  readonly cropAspectPreset = signal<CropAspectPreset>('free');
  private activeMediaPointerCleanup: (() => void) | null = null;
  readonly selectedBlockId = signal<string | null>(null);
  readonly selectedBlockIds = signal<string[]>([]);
  readonly activeTableCell = signal<{ blockId: string; rowIdx: number; colIdx: number } | null>(null);
  readonly copiedBlockId = signal<string | null>(null);

  readonly showAltTextModal = signal<boolean>(false);
  readonly altTextInput = signal<string>('');
  private altTextTargetBlockId: string | null = null;

  readonly showPosterModal = signal<boolean>(false);
  readonly posterUrlInput = signal<string>('');
  private posterTargetBlockId: string | null = null;

  readonly showTablePickerModal = signal<boolean>(false);
  readonly tablePickerRows = signal<number>(3);
  readonly tablePickerCols = signal<number>(3);
  private tablePickerTargetBlockId: string | null = null;
  private tablePickerCaretSnapshot: { blockId: string; start: number; end: number; listItemIdx?: number } | null = null;

  readonly showTemplateLibrary = signal<boolean>(false);
  readonly editorPreviewViewport = signal<PreviewViewportMode>('desktop');
  private sectionLibraryTargetBlockId: string | null = null;
  private sectionLibraryCaretSnapshot: { blockId: string; start: number; end: number; listItemIdx?: number } | null = null;

  private clipboardBlocks: DocBlock[] = [];

  // Undo / Redo history snapshots (100 steps)
  private undoStack: Array<{ title: string; blocks: DocBlock[]; focusedBlockId: string | null }> = [];
  private redoStack: Array<{ title: string; blocks: DocBlock[]; focusedBlockId: string | null }> = [];
  private isPerformingUndoRedo = false;
  private typingBurstActive = false;
  private typingBurstTarget: EventTarget | null = null;
  private typingBurstTimer: ReturnType<typeof setTimeout> | null = null;

  readonly fontFamily = signal<'serif' | 'sans' | 'mono'>((typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function' ? localStorage.getItem('acklet_docs_font') as any : null) || 'serif');
  readonly insertMenuStyle = signal<'standard' | 'radial'>((typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function' ? localStorage.getItem('acklet_docs_insert_style') as any : null) || 'standard');
  pendingUploadQueue: Array<{ file: File; type: 'image' | 'video'; blockId: string }> = [];
  isCreatingDraft = false;
  draftCreatedSubject?: Subject<string>;

  // Modal / overlay open state tracking
  readonly isModalOpen = computed(() =>
    this.showDeleteModal() ||
    this.showEmbedModal() ||
    this.showShortcutsModal() ||
    this.showActionPalette() ||
    (this.showLinkPrompt() && !this.activeRightSidebar()) ||
    this.showAltTextModal() ||
    this.showPosterModal() ||
    this.showTablePickerModal() ||
    this.showTemplateLibrary()
  );

  // Text selection & right inspector sidebar tracking
  readonly hasTextSelection = signal<boolean>(false);
  readonly showLinkPrompt = signal<boolean>(false);
  readonly linkUrl = signal<string>('');
  readonly fontStyleOptions = DOC_BLOCK_FONT_OPTIONS;
  readonly showFontMenu = signal<boolean>(false);
  readonly isFontMenuClosing = signal<boolean>(false);
  private fontMenuCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private selectedRange: { start: number; end: number; blockId: string } | null = null;
  readonly activeSelectionRange = signal<{ start: number; end: number; blockId: string } | null>(null);
  readonly selectionToolbarPos = signal<{ x: number; y: number; placement: 'top' | 'bottom' } | null>(null);
  readonly isSelectionToolbarClosing = signal<boolean>(false);
  readonly activeSelectionToolbar = signal<{ x: number; y: number; placement: 'top' | 'bottom' } | null>(null);
  readonly activeRightSidebar = signal<'selection' | 'element' | null>(null);
  readonly rightSidebarAnchorEdge = signal<'top-down' | 'bottom-up'>('top-down');
  private readonly mediaRotRatioBuckets = signal<Record<string, string>>({});
  private mediaNaturalRatios: Record<string, number> = {};
  readonly inspectorTargetBlockId = computed<string | null>(() => {
    const mode = this.activeRightSidebar();
    if (mode === 'selection') {
      return this.activeSelectionRange()?.blockId || this.focusedBlockId() || null;
    }
    if (mode === 'element') {
      return this.selectedBlockId() || this.selectedBlockIds()[0] || this.lastElementBlockSnapshot()?.id || null;
    }
    return null;
  });
  private readonly lastElementBlockSnapshot = signal<DocBlock | null>(null);
  readonly displayElementBlock = computed(() => {
    const id = this.selectedBlockId() || this.selectedBlockIds()[0];
    if (id) {
      const blk = this.blocks().find(b => b.id === id);
      if (blk && this.isNonTextBlock(blk.type)) return blk;
    }
    return this.lastElementBlockSnapshot();
  });

  onMediaImageLoad(blockId: string, event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    this.mediaNaturalRatios[blockId] = img.naturalWidth / img.naturalHeight;
    const bucket = quantizeRotatedAspectRatio(img.naturalWidth, img.naturalHeight);
    if (this.mediaRotRatioBuckets()[blockId] === bucket) return;
    this.mediaRotRatioBuckets.update(prev => ({ ...prev, [blockId]: bucket }));
  }

  hasCrop(block: DocBlock): boolean {
    return hasActiveCrop(block.cropRect);
  }

  cropFrameStyle(block: DocBlock): Record<string, string | null> {
    return getMediaCropFrameStyle(block);
  }

  cropImgStyle(block: DocBlock): Record<string, string | null> {
    return getMediaCropImgStyle(block);
  }

  mediaTransform(block: DocBlock): string | null {
    return getMediaRotationFlipTransform(block);
  }

  getMediaRotatedAspectRatioBucket(blockId: string): string {
    return this.mediaRotRatioBuckets()[blockId] || '1';
  }

  readonly isCanvasScrolledDown = signal<boolean>(false);
  readonly renderScrollTopBtn = signal<boolean>(false);
  readonly isScrollTopClosing = signal<boolean>(false);
  readonly renderScrollBottomBtn = signal<boolean>(false);
  readonly isScrollBottomClosing = signal<boolean>(false);
  private scrollTopCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private scrollBottomCloseTimer: ReturnType<typeof setTimeout> | null = null;

  private clearScrollCloseTimers(): void {
    if (this.scrollTopCloseTimer) {
      clearTimeout(this.scrollTopCloseTimer);
      this.scrollTopCloseTimer = null;
    }
    if (this.scrollBottomCloseTimer) {
      clearTimeout(this.scrollBottomCloseTimer);
      this.scrollBottomCloseTimer = null;
    }
  }

  private setScrollBtnVisibility(which: 'top' | 'bottom', show: boolean): void {
    const renderSig = which === 'top' ? this.renderScrollTopBtn : this.renderScrollBottomBtn;
    const closingSig = which === 'top' ? this.isScrollTopClosing : this.isScrollBottomClosing;
    const clearTimer = () => {
      if (which === 'top' && this.scrollTopCloseTimer) {
        clearTimeout(this.scrollTopCloseTimer);
        this.scrollTopCloseTimer = null;
      } else if (which === 'bottom' && this.scrollBottomCloseTimer) {
        clearTimeout(this.scrollBottomCloseTimer);
        this.scrollBottomCloseTimer = null;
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
    if (which === 'top') this.scrollTopCloseTimer = timer;
    else this.scrollBottomCloseTimer = timer;
  }

  onScrollTopAnimationEnd(event: AnimationEvent): void {
    this.onScrollBtnAnimationEnd('top', event);
  }

  onScrollBtnAnimationEnd(which: 'top' | 'bottom', event: AnimationEvent): void {
    if (event.animationName === 'docsScrollTopExit' || event.animationName === 'docsFadeOut') {
      if (which === 'top') {
        if (this.scrollTopCloseTimer) {
          clearTimeout(this.scrollTopCloseTimer);
          this.scrollTopCloseTimer = null;
        }
        this.renderScrollTopBtn.set(false);
        this.isScrollTopClosing.set(false);
      } else {
        if (this.scrollBottomCloseTimer) {
          clearTimeout(this.scrollBottomCloseTimer);
          this.scrollBottomCloseTimer = null;
        }
        this.renderScrollBottomBtn.set(false);
        this.isScrollBottomClosing.set(false);
      }
    }
  }

  private getActiveScrollCanvas(): HTMLElement | null {
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return null;
    const selector = this.mode() === 'preview' ? '.docs-editor__preview-canvas' : '.docs-editor__canvas';
    return document.querySelector(selector) as HTMLElement | null;
  }

  onCanvasScroll(event?: Event): void {
    const canvas = (event?.target as HTMLElement | null) || this.getActiveScrollCanvas();
    const { canScrollTop, canScrollBottom } = measureScrollVisibility(canvas, 160);

    this.isCanvasScrolledDown.set(canScrollTop);
    this.setScrollBtnVisibility('top', canScrollTop);
    this.setScrollBtnVisibility('bottom', canScrollBottom);

    if (this.activeRightSidebar()) {
      this.updateRightSidebarEdge();
    }
    if (this.outlineOpen() && !this.isOutlineClosing()) {
      this.syncActiveOutlineFromScroll(canvas);
    }
  }

  private animateCanvasScrollTo(canvas: HTMLElement, targetTop: number): void {
    animateVerticalScroll(canvas, targetTop, 380);
  }

  scrollCanvasToTop(): void {
    const canvas = this.getActiveScrollCanvas();
    if (canvas) {
      this.animateCanvasScrollTo(canvas, 0);
      const maxScroll = Math.max(0, (canvas.scrollHeight || 0) - (canvas.clientHeight || 0));
      if (maxScroll > 160) {
        this.setScrollBtnVisibility('bottom', true);
      }
    }
    this.isCanvasScrolledDown.set(false);
    this.setScrollBtnVisibility('top', false);
    setTimeout(() => this.updateRightSidebarEdge(), 120);
  }

  scrollCanvasToBottom(): void {
    const canvas = this.getActiveScrollCanvas();
    if (canvas) {
      const targetTop = Math.max(0, (canvas.scrollHeight || 0) - (canvas.clientHeight || 0));
      this.animateCanvasScrollTo(canvas, targetTop);
      if (targetTop > 160) {
        this.isCanvasScrolledDown.set(true);
        this.setScrollBtnVisibility('top', true);
      }
    }
    this.setScrollBtnVisibility('bottom', false);
    setTimeout(() => this.updateRightSidebarEdge(), 120);
  }

  scrollToInspectorTarget(): void {
    const targetId = this.inspectorTargetBlockId();
    if (!targetId || typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
    const el = document.querySelector(`[data-block-id="${targetId}"]`) as HTMLElement | null;
    if (!el) return;
    el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    const blk = this.blocks().find(b => b.id === targetId);
    if (blk && !this.isNonTextBlock(blk.type)) {
      this.focusFirstInputInBlock(targetId);
    } else {
      el.focus?.();
    }
    setTimeout(() => this.updateRightSidebarEdge(), 120);
  }

  updateRightSidebarEdge(): void {
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
    const targetId = this.inspectorTargetBlockId();
    if (!targetId) {
      this.rightSidebarAnchorEdge.set('top-down');
      return;
    }
    const viewportEl = document.querySelector('.docs-editor__viewport');
    const targetEl = document.querySelector(`[data-block-id="${targetId}"]`);
    if (!viewportEl || !targetEl) {
      this.rightSidebarAnchorEdge.set('top-down');
      return;
    }
    const vRect = viewportEl.getBoundingClientRect();
    const tRect = targetEl.getBoundingClientRect();
    if (vRect.height <= 0) {
      this.rightSidebarAnchorEdge.set('top-down');
      return;
    }
    if (tRect.top < vRect.top + 12) {
      this.rightSidebarAnchorEdge.set('top-down');
      return;
    }
    const sidebarEl = document.querySelector('.docs-editor__right-sidebar');
    const sidebarHeight = Math.min(sidebarEl?.getBoundingClientRect?.().height || 340, Math.max(180, vRect.height - 84));
    const nearBottom = tRect.top + sidebarHeight > vRect.bottom - 60;
    this.rightSidebarAnchorEdge.set(nearBottom ? 'bottom-up' : 'top-down');
  }
  private selectionToolbarCloseTimer: ReturnType<typeof setTimeout> | null = null;
  readonly showSelectionToolbar = computed(() => this.hasTextSelection() && !this.isSelectionToolbarClosing());

  // Content-only zoom (applies to writing/reading content, not popups or sidebars)
  readonly contentZoom = signal<number>(1);
  readonly zoomPercent = computed(() => Math.round(this.contentZoom() * 100));

  zoomIn(): void {
    this.contentZoom.update(z => Math.min(2, Math.round((z + 0.1) * 10) / 10));
  }

  zoomOut(): void {
    this.contentZoom.update(z => Math.max(0.5, Math.round((z - 0.1) * 10) / 10));
  }

  resetZoom(): void {
    this.contentZoom.set(1);
  }

  readonly rightSidebarShortLabel = computed<string>(() => {
    const mode = this.activeRightSidebar();
    if (mode === 'selection') {
      const blkId = this.selectedRange?.blockId || this.focusedBlockId();
      const blk = blkId ? this.blocks().find(b => b.id === blkId) : undefined;
      switch (blk?.type) {
        case 'heading1': return 'H1';
        case 'heading2': return 'H2';
        case 'heading3': return 'H3';
        case 'quote': return 'Quote';
        case 'callout': return 'Callout';
        default: return 'Text';
      }
    }
    const sel = this.displayElementBlock();
    if (!sel) return 'Block';
    if (sel.type === 'image') {
      return this.extractMediaLabel(sel) || 'Image';
    }
    if (sel.type === 'file') {
      return sel.fileName?.trim() || 'File';
    }
    switch (sel.type) {
      case 'video': return 'Video';
      case 'embed': return 'Embed';
      case 'link_card': return 'Resource Link';
      case 'table': return 'Table';
      case 'divider': return 'Divider';
      default: return sel.type;
    }
  });

  readonly rightSidebarFullLabel = computed<string>(() => {
    const mode = this.activeRightSidebar();
    if (mode === 'selection') {
      const blkId = this.selectedRange?.blockId || this.focusedBlockId();
      const blk = blkId ? this.blocks().find(b => b.id === blkId) : undefined;
      switch (blk?.type) {
        case 'heading1': return 'Heading 1 · Style';
        case 'heading2': return 'Heading 2 · Style';
        case 'heading3': return 'Heading 3 · Style';
        case 'quote': return 'Quote · Style';
        case 'callout': return 'Callout · Style';
        default: return 'Text · Formatting';
      }
    }
    const sel = this.displayElementBlock();
    if (!sel) return 'Element';
    if (sel.type === 'image') {
      const name = this.extractMediaLabel(sel);
      return name ? `Image · ${name}` : 'Image';
    }
    if (sel.type === 'file') {
      return sel.fileName?.trim() ? `File · ${sel.fileName.trim()}` : 'File Attachment';
    }
    if (sel.type === 'table') {
      const rows = sel.tableData?.rows?.length || 0;
      const cols = sel.tableData?.rows?.[0]?.length || 0;
      return rows && cols ? `Table · ${rows}×${cols}` : 'Table';
    }
    switch (sel.type) {
      case 'video': return 'Video';
      case 'embed': return 'Embed';
      case 'link_card': return sel.linkTitle?.trim() ? `Link · ${sel.linkTitle.trim()}` : 'Resource Link';
      case 'divider': return 'Divider';
      default: return sel.type;
    }
  });

  private extractMediaLabel(block: DocBlock): string {
    if (block.fileName?.trim()) return block.fileName.trim();
    if (block.alt?.trim()) return block.alt.trim();
    if (block.caption?.trim()) return block.caption.trim();
    if (block.url && !block.url.startsWith('data:') && !block.url.startsWith('blob:')) {
      const seg = block.url.split('/').pop()?.split('?')[0]?.trim();
      if (seg && seg.length <= 40) return seg;
    }
    return '';
  }

  formatBlockInlineHtml(block: DocBlock): SafeHtml {
    const rawText = block.text || '';
    const html = renderInlineHtml(rawText, block.formats);
    const synced = rawText.endsWith('\n') ? `${html}\u200b` : html;
    return this.sanitizer ? this.sanitizer.bypassSecurityTrustHtml(synced) : (synced as unknown as SafeHtml);
  }

  // Find & Replace
  readonly showFindModal = signal<boolean>(false);
  readonly findQuery = signal<string>('');
  readonly replaceQuery = signal<string>('');

  // Outline (Table of Contents)
  private readonly outlineRevision = signal<number>(0);
  readonly outlineHeadings = computed(() => {
    this.outlineRevision();
    const list = this.blocks();
    const result: Array<{ id: string; type: 'heading1' | 'heading2' | 'heading3' | 'tool_section'; text: string; depth: number }> = [];
    for (const b of list) {
      if (b.type === 'heading1' || b.type === 'heading2' || b.type === 'heading3') {
        const depth = b.type === 'heading1' ? 1 : b.type === 'heading2' ? 2 : 3;
        result.push({ id: b.id, type: b.type, text: b.text || 'Untitled', depth });
      } else if (b.type === 'tool_section' && b.toolSection) {
        const title =
          (b.toolSection.title || '').trim() ||
          getSectionTypeLabel(b.toolSection.type) ||
          'Untitled section';
        result.push({ id: b.id, type: 'tool_section', text: title, depth: 1 });
      }
    }
    return result;
  });
  readonly activeOutlineId = signal<string | null>(null);
  readonly outlineOpen = signal<boolean>(false);
  readonly isOutlineClosing = signal<boolean>(false);
  readonly showMobileOutline = signal<boolean>(false);
  private outlineCloseTimer: ReturnType<typeof setTimeout> | null = null;

  openOutline(): void {
    if (this.outlineCloseTimer) {
      clearTimeout(this.outlineCloseTimer);
      this.outlineCloseTimer = null;
    }
    this.isOutlineClosing.set(false);
    this.outlineOpen.set(true);
    this.syncActiveOutlineFromScroll(this.getActiveScrollCanvas());
  }

  closeOutline(immediate = false): void {
    if (this.outlineCloseTimer) {
      clearTimeout(this.outlineCloseTimer);
      this.outlineCloseTimer = null;
    }
    if (immediate) {
      this.outlineOpen.set(false);
      this.isOutlineClosing.set(false);
      return;
    }
    if (!this.outlineOpen() || this.isOutlineClosing()) return;
    this.isOutlineClosing.set(true);
    this.outlineCloseTimer = setTimeout(() => {
      this.outlineCloseTimer = null;
      this.outlineOpen.set(false);
      this.isOutlineClosing.set(false);
    }, 260);
  }

  onOutlineAnimationEnd(event?: AnimationEvent): void {
    if (event?.target && event?.currentTarget && event.target !== event.currentTarget) {
      return;
    }
    if (this.isOutlineClosing()) {
      if (this.outlineCloseTimer) {
        clearTimeout(this.outlineCloseTimer);
        this.outlineCloseTimer = null;
      }
      this.outlineOpen.set(false);
      this.isOutlineClosing.set(false);
    }
  }

  scrollOutlineToTop(): void {
    this.activeOutlineId.set(null);
    const canvas = this.getActiveScrollCanvas();
    if (canvas) {
      this.animateCanvasScrollTo(canvas, 0);
    }
  }

  outlineSectionTypeLabel(blockId: string): string {
    const blk = this.blocks().find(b => b.id === blockId);
    if (!blk?.toolSection?.type) return '';
    return getSectionTypeLabel(blk.toolSection.type) || '';
  }

  private syncActiveOutlineFromScroll(canvas: HTMLElement | null): void {
    const headings = this.outlineHeadings();
    if (!canvas || headings.length === 0 || typeof document === 'undefined' || typeof document.querySelector !== 'function') {
      return;
    }
    if ((canvas.scrollTop || 0) < 64) {
      this.activeOutlineId.set(null);
      return;
    }
    const canvasTop = canvas.getBoundingClientRect().top;
    let activeId: string | null = null;
    for (const h of headings) {
      const el = document.querySelector(`[data-block-id="${h.id}"]`);
      if (!el) continue;
      const offsetTop = el.getBoundingClientRect().top - canvasTop;
      if (offsetTop <= 140) {
        activeId = h.id;
      } else {
        break;
      }
    }
    this.activeOutlineId.set(activeId);
  }

  private isShiftPointerDown = false;

  isMediaBlockType(type: DocBlockType): boolean {
    return type === 'image' || type === 'video' || type === 'embed';
  }

  triggerPromptUpload(event: Event): void {
    event.preventDefault();
    const target = event.currentTarget as HTMLElement;
    const input = target.querySelector<HTMLInputElement>('input[type="file"]');
    input?.click();
  }

  // Shortcuts Dialog state
  readonly showShortcutsModal = signal<boolean>(false);
  readonly shortcutsSearchQuery = signal<string>('');

  readonly shortcutGroups = [
    {
      category: 'Text Formatting',
      items: [
        { label: 'Bold', keys: 'Ctrl+B' },
        { label: 'Italic', keys: 'Ctrl+I' },
        { label: 'Inline Code', keys: 'Ctrl+E' },
        { label: 'Insert Link', keys: 'Ctrl+K' }
      ]
    },
    {
      category: 'Blocks & Media',
      items: [
        { label: 'Heading 1', keys: 'Ctrl+Alt+1' },
        { label: 'Heading 2', keys: 'Ctrl+Alt+2' },
        { label: 'Heading 3', keys: 'Ctrl+Alt+3' },
        { label: 'Paragraph', keys: 'Ctrl+Alt+0' },
        { label: 'Quote', keys: 'Ctrl+Shift+Q' },
        { label: 'Bulleted List', keys: 'Ctrl+Shift+8' },
        { label: 'Numbered List', keys: 'Ctrl+Shift+7' },
        { label: 'Code Block', keys: 'Ctrl+Shift+C' },
        { label: 'Insert Image', keys: 'Ctrl+Alt+I' },
        { label: 'Insert Video', keys: 'Ctrl+Alt+V' },
        { label: 'Move Block Up / Down', keys: 'Alt+↑ / ↓' },
        { label: 'Duplicate Block', keys: 'Ctrl+Shift+D' }
      ]
    },
    {
      category: 'Navigation & Editor',
      items: [
        { label: 'Toggle Edit / Preview', keys: 'Ctrl+Shift+P' },
        { label: 'Find & Replace', keys: 'Ctrl+F' },
        { label: 'Undo', keys: 'Ctrl+Z' },
        { label: 'Redo', keys: 'Ctrl+Y' },
        { label: 'Command Palette', keys: 'Ctrl+Shift+K' },
        { label: 'Save Draft', keys: 'Ctrl+S' },
        { label: 'Close Popup / Cancel', keys: 'Esc' }
      ]
    }
  ];

  readonly filteredShortcutGroups = computed(() => {
    const q = this.shortcutsSearchQuery().toLowerCase().trim();
    if (!q) return this.shortcutGroups;
    return this.shortcutGroups
      .map(group => ({
        ...group,
        items: group.items.filter(i =>
          i.label.toLowerCase().includes(q) ||
          i.keys.toLowerCase().includes(q)
        )
      }))
      .filter(group => group.items.length > 0);
  });

  // Action Palette state
  readonly showActionPalette = signal<boolean>(false);
  readonly actionPaletteQuery = signal<string>('');
  readonly actionPaletteIndex = signal<number>(0);

  readonly actionPaletteItems: ActionPaletteItem[] = [
    {
      id: 'insert-section-template',
      icon: 'layers',
      label: 'Insert Section Template',
      desc: 'Add Overview, Key Features, FAQ, Pros & Cons, Pricing, or Comparison Table',
      action: () => { this.showActionPalette.set(false); this.openSectionLibrary(this.plusAnchorBlockId()); }
    },
    {
      id: 'publish',
      icon: 'publish',
      label: 'Publish Story',
      desc: 'Configure URL slug, topics and publish to Acklet',
      action: () => { this.showActionPalette.set(false); this.goToPublish(); }
    },
    {
      id: 'toggle-preview',
      icon: 'eye',
      label: 'Toggle Preview',
      desc: 'Switch between Edit canvas and Preview reader view',
      shortcut: 'Ctrl+Shift+P',
      action: () => { this.showActionPalette.set(false); this.setMode(this.mode() === 'edit' ? 'preview' : 'edit'); }
    },
    {
      id: 'find-replace',
      icon: 'search',
      label: 'Find and Replace',
      desc: 'Search document text and replace matches',
      shortcut: 'Ctrl+F',
      action: () => { this.showActionPalette.set(false); this.openFindModal(); }
    },
    {
      id: 'insert-image',
      icon: 'image',
      label: 'Insert Image',
      desc: 'Upload an image from your computer',
      shortcut: 'Ctrl+Alt+I',
      action: () => { this.showActionPalette.set(false); this.triggerImageUpload(); }
    },
    {
      id: 'insert-video',
      icon: 'video',
      label: 'Embed Video',
      desc: 'Embed a video from YouTube or Vimeo',
      shortcut: 'Ctrl+Alt+V',
      action: () => { this.showActionPalette.set(false); this.triggerVideoInsert(); }
    },
    {
      id: 'insert-code',
      icon: 'code',
      label: 'Insert Code Block',
      desc: 'Add a code snippet with syntax highlighting',
      shortcut: 'Ctrl+Shift+C',
      action: () => { this.showActionPalette.set(false); this.insertBlockAtCursor('code'); }
    },
    {
      id: 'keyboard-shortcuts',
      icon: 'keyboard',
      label: 'Keyboard Shortcuts',
      desc: 'View all keyboard shortcuts and navigation commands',
      shortcut: 'Ctrl+/',
      action: () => { this.showActionPalette.set(false); this.openShortcutsModal(); }
    },
    {
      id: 'duplicate',
      icon: 'copy',
      label: 'Duplicate Story',
      desc: 'Create an exact clone of this story draft',
      action: () => { this.showActionPalette.set(false); this.duplicateStory(); }
    }
  ];

  readonly filteredActionPaletteItems = computed(() => {
    const q = this.actionPaletteQuery().toLowerCase().trim();
    if (!q) return this.actionPaletteItems;
    return this.actionPaletteItems.filter(item =>
      item.label.toLowerCase().includes(q) ||
      item.desc.toLowerCase().includes(q)
    );
  });

  // Seamless preview switch hint & accessibility
  readonly showEditingHint = signal<boolean>(false);
  readonly ariaAnnouncement = signal<string>('');
  private hintTimeout: any;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('docId') || this.route.snapshot.paramMap.get('id');
    if (id) {
      this.docId.set(id);
      this.loadDocument(id);
    } else {
      // Immediate draft canvas for /new
      this.title.set('');
      const initialP = this.createEmptyParagraph();
      this.blocks.set([initialP]);
      this.focusedBlockId.set(initialP.id);
      this.saveState.set('saved');
      // Draft creation is deferred until first keystroke in Title or body
    }

    // Mobile keyboard offset visualViewport listener
    if (typeof window !== 'undefined' && window.visualViewport) {
      const handleResize = () => {
        const offset = Math.max(24, (window.innerHeight - (window.visualViewport?.height || window.innerHeight)) + 16);
        document.documentElement.style.setProperty('--mobile-keyboard-offset', `${offset}px`);
      };
      window.visualViewport.addEventListener('resize', handleResize);
      window.visualViewport.addEventListener('scroll', handleResize);
    }

    // Global document selection listener for Format context
    if (typeof document !== 'undefined') {
      document.addEventListener('selectionchange', this.handleDocumentSelectionChange);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    // Online / Offline synchronization listeners
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }
  }

  ngOnDestroy(): void {
    if (this.saveState() === 'dirty') {
      this.flushAutosave();
    }
    this.clearAutosaveDebounceTimer();
    this.clearAutosaveMaxIntervalTimer();
    this.clearRetryTimer();
    this.clearMinIndicatorTimer();
    this.clearTypingBurstTimer();
    if (this.hintTimeout) {
      clearTimeout(this.hintTimeout);
    }
    this.clearPlusCloseTimer();
    this.clearScrollCloseTimers();
    if (this.codeLangTypeaheadTimer) {
      clearTimeout(this.codeLangTypeaheadTimer);
      this.codeLangTypeaheadTimer = null;
    }
    if (this.fontMenuCloseTimer) {
      clearTimeout(this.fontMenuCloseTimer);
      this.fontMenuCloseTimer = null;
    }
    if (this.outlineCloseTimer) {
      clearTimeout(this.outlineCloseTimer);
      this.outlineCloseTimer = null;
    }
    if (this.lastInsertedEditorBlockTimer) {
      clearTimeout(this.lastInsertedEditorBlockTimer);
      this.lastInsertedEditorBlockTimer = null;
    }
    this.activeMediaPointerCleanup?.();
    this.activeMediaPointerCleanup = null;
    this.clearAllUploadingPreviews();
    if (typeof document !== 'undefined') {
      document.removeEventListener('selectionchange', this.handleDocumentSelectionChange);
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
  }

  private handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden' && this.saveState() === 'dirty') {
      this.flushAutosave();
    }
  };

  private handleOnline = (): void => {
    if (this.saveState() === 'offline' || this.hasOfflineBackup(this.docId())) {
      this.syncOfflineChanges();
    }
  };

  private handleOffline = (): void => {
    if (this.saveState() === 'dirty') {
      this.saveOffline();
    }
  };

  @HostListener('window:blur')
  handleWindowBlur(): void {
    if (this.saveState() === 'dirty') {
      this.flushAutosave();
    }
  }

  @HostListener('window:beforeunload')
  handleBeforeUnload(): void {
    if (this.saveState() === 'dirty') {
      this.flushAutosave();
    }
  }

  private handleDocumentSelectionChange = (): void => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const activeEl = document.activeElement;
    const isInput = typeof HTMLInputElement !== 'undefined' && activeEl instanceof HTMLInputElement;
    const isTextarea = typeof HTMLTextAreaElement !== 'undefined' && activeEl instanceof HTMLTextAreaElement;
    if (isInput || isTextarea) {
      if (activeEl.classList?.contains('docs-right-sidebar__link-input')) {
        return;
      }
      const start = activeEl.selectionStart ?? 0;
      const end = activeEl.selectionEnd ?? 0;
      const hasInputSel = start !== end;
      if (hasInputSel) {
        const blockEl = activeEl.closest?.('[data-block-id]');
        const blockId = blockEl?.getAttribute?.('data-block-id') || this.focusedBlockId();
        if (blockId) {
          const range = { start, end, blockId };
          this.selectedRange = range;
          this.activeSelectionRange.set(range);
        }
      }
      this.hasTextSelection.set(hasInputSel);
      if (!hasInputSel && !this.showLinkPrompt() && !this.showFontMenu() && this.activeRightSidebar() === 'selection') {
        this.dismissSelectionToolbar();
      }
      return;
    }
    const sel = window.getSelection();
    const hasSelection = !!sel && sel.toString().trim().length > 0;
    this.hasTextSelection.set(hasSelection);
    if (!hasSelection && !this.showLinkPrompt() && !this.showFontMenu() && this.activeRightSidebar() === 'selection') {
      this.dismissSelectionToolbar();
    }
  };

  canDeactivate(): boolean {
    if (this.saveState() === 'dirty') {
      this.flushAutosave();
    }
    return this.saveState() !== 'saving';
  }

  ensureDraftCreated(): Observable<string> {
    if (this.docId()) {
      return of(this.docId());
    }
    if (this.isCreatingDraft && this.draftCreatedSubject) {
      return this.draftCreatedSubject.asObservable();
    }
    this.isCreatingDraft = true;
    const subject = new ReplaySubject<string>(1);
    this.draftCreatedSubject = subject;

    this.docService.createDocument({ title: this.title() || 'Untitled story' }).subscribe({
      next: (doc) => {
        const id = doc?.id || this.uid();
        this.docId.set(id);
        this.version.set(doc?.version || 1);
        this.isCreatingDraft = false;
        this.draftCreatedSubject = undefined;

        // Smoothly update URL to /write/<id> without page reload
        if (typeof window !== 'undefined' && window.history) {
          window.history.replaceState(null, '', `/write/${id}`);
        }

        subject.next(id);
        subject.complete();

        // Process queued uploads
        this.processPendingUploads(id);

        if (this.hasPendingSaveWhileInFlight) {
          this.hasPendingSaveWhileInFlight = false;
          this.performSave();
        }
      },
      error: (err) => {
        console.error('[DocsEditor] Failed to create draft doc', err);
        this.isCreatingDraft = false;
        this.saveState.set('error');
        this.draftCreatedSubject = undefined;
        subject.error(err);
      }
    });

    return subject.asObservable();
  }

  private processPendingUploads(docId: string): void {
    if (this.pendingUploadQueue.length === 0) return;
    const queue = [...this.pendingUploadQueue];
    this.pendingUploadQueue = [];
    for (const item of queue) {
      if (item.type === 'image') {
        this.executeImageUpload(item.blockId, item.file, docId);
      } else {
        this.executeVideoUpload(item.blockId, item.file, docId);
      }
    }
  }

  setFontFamily(font: 'serif' | 'sans' | 'mono'): void {
    this.fontFamily.set(font);
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem('acklet_docs_font', font);
    }
  }

  toggleInsertMenuStyle(): void {
    const next = this.insertMenuStyle() === 'standard' ? 'radial' : 'standard';
    this.insertMenuStyle.set(next);
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem('acklet_docs_insert_style', next);
    }
  }

  retryLoadDocument(): void {
    const id = this.docId();
    if (id) {
      this.loadDocument(id);
    }
  }

  private loadDocument(id: string): void {
    this.isInitialLoading.set(true);
    this.loadError.set(null);

    this.docService.getDocument(id).subscribe({
      next: (doc) => {
        this.isInitialLoading.set(false);
        this.title.set(doc.title || '');
        this.docStatus.set(doc.status || 'DRAFT');
        this.version.set(doc.version || 1);

        if (doc.blocks && doc.blocks.length > 0) {
          this.blocks.set(
            doc.blocks.map(b => {
              if (b.type === 'code' && b.codeLanguage === 'typescript' && b.codeLanguageManual !== true) {
                const detected = detectCodeLanguage(b.text);
                if (detected !== 'typescript') {
                  return { ...b, codeLanguage: 'auto' };
                }
              }
              return b;
            })
          );
        } else if (doc.sections && doc.sections.length > 0) {
          const converted: DocBlock[] = [];
          for (const s of doc.sections) {
            if (s.heading && s.heading.trim()) {
              converted.push({ id: this.uid(), type: 'heading1', text: s.heading });
            }
            if (s.body && s.body.trim()) {
              converted.push({ id: this.uid(), type: 'paragraph', text: s.body });
            }
          }
          this.blocks.set(converted.length ? converted : [this.createEmptyParagraph()]);
        } else {
          this.blocks.set([this.createEmptyParagraph()]);
        }
        this.ensureTrailingParagraph();
        this.saveState.set('saved');
        setTimeout(() => this.onCanvasScroll(), 60);
      },
      error: (err) => {
        this.isInitialLoading.set(false);
        const msg = formatDocsErrorMessage(err, 'Could not load this story. Check your connection and try again.');
        this.loadError.set(msg);
        this.toast.error('Failed to load story', msg);
      }
    });
  }

  readonly ensureSectionDocReady = (): Promise<string | null> => {
    if (this.docId()) {
      return Promise.resolve(this.docId());
    }
    return new Promise(resolve => {
      this.ensureDraftCreated().subscribe({
        next: id => resolve(id || null),
        error: () => resolve(null)
      });
    });
  };

  setEditorPreviewViewport(vp: 'desktop' | 'tablet' | 'mobile'): void {
    this.editorPreviewViewport.set(vp);
    setTimeout(() => this.onCanvasScroll(), 60);
  }

  setMode(newMode: 'edit' | 'preview'): void {
    if (this.mode() === newMode) return;
    if (newMode === 'preview') {
      this.discardImageCrop();
    }
    this.mode.set(newMode);
    this.closePlusMenuImmediately();
    this.showLinkPrompt.set(false);

    if (newMode === 'edit') {
      this.ariaAnnouncement.set('Switched to edit mode');
      this.triggerEditingHint();
    } else {
      this.ariaAnnouncement.set('Switched to preview mode');
    }
    setTimeout(() => this.onCanvasScroll(), 0);
    setTimeout(() => this.onCanvasScroll(), 100);
  }

  onPreviewCanvasClick(event: MouseEvent): void {
    this.setMode('edit');
  }

  onPreviewBlockClick(event: { blockId: string; offset?: number }): void {
    this.setMode('edit');
    this.focusedBlockId.set(event.blockId);
  }

  private triggerEditingHint(): void {
    this.showEditingHint.set(true);
    if (this.hintTimeout) clearTimeout(this.hintTimeout);
    this.hintTimeout = setTimeout(() => {
      this.showEditingHint.set(false);
    }, 1500);
  }

  onTitleChange(): void {
    this.triggerAutosave();
  }

  onTitleEnter(event: Event): void {
    event.preventDefault();
    if (this.blocks().length === 0) {
      this.blocks.set([this.createEmptyParagraph()]);
    }
    const firstId = this.blocks()[0].id;
    this.focusedBlockId.set(firstId);
    this.focusFirstInputInBlock(firstId);
  }

  onTitleKeyDown(event: KeyboardEvent): void {
    const isTextEditKey =
      (event.key.length === 1 || event.key === 'Enter' || event.key === 'Backspace' || event.key === 'Delete') &&
      !event.ctrlKey && !event.metaKey && !event.altKey;
    if (isTextEditKey) {
      this.ensureTypingSnapshot();
    }
    if (event.key === 'ArrowDown' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const target = event.target as HTMLTextAreaElement | null;
      if (this.isCaretAtVerticalBoundary(target, 'down') && this.blocks().length > 0) {
        event.preventDefault();
        this.moveFocusToAdjacentBlock(-1, 1);
      }
    }
  }

  onBlockContentChange(): void {
    this.outlineRevision.update(n => n + 1);
    this.ensureTrailingParagraph();
    this.triggerAutosave();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => this.onCanvasScroll());
    }
  }

  onTitleFocus(): void {
    this.focusedBlockId.set(null);
    if (this.selectedBlockId() || this.selectedBlockIds().length > 0 || this.activeRightSidebar()) {
      this.closeRightSidebar();
    }
  }

  setFocusedBlock(blockId: string): void {
    this.focusedBlockId.set(blockId);
    const blk = this.blocks().find(b => b.id === blockId);
    if (blk && !this.isNonTextBlock(blk.type)) {
      if (this.selectedBlockId() || this.selectedBlockIds().length > 0) {
        const curSel = this.selectedElementBlockSnapshot();
        if (curSel) {
          this.lastElementBlockSnapshot.set(curSel);
        }
        this.selectedBlockId.set(null);
        this.selectedBlockIds.set([]);
        if (!this.hasTextSelection() && this.activeRightSidebar() === 'element') {
          this.triggerRightSidebarClose(false);
        }
      } else if (this.selectedRange && this.selectedRange.blockId !== blockId) {
        this.dismissSelectionToolbar();
      }
    }
  }

  private selectedElementBlockSnapshot(): DocBlock | null {
    const id = this.selectedBlockId() || this.selectedBlockIds()[0];
    if (!id) return null;
    const blk = this.blocks().find(b => b.id === id);
    return blk && this.isNonTextBlock(blk.type) ? blk : null;
  }

  private isTouchOrMobile(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches ||
      window.innerWidth < 768
    );
  }

  isBlockEmpty(block: DocBlock): boolean {
    if (!block) return true;
    if (block.type === 'paragraph' || block.type === 'heading1' || block.type === 'heading2' || block.type === 'heading3' || block.type === 'quote' || block.type === 'code') {
      return !block.text || !block.text.trim();
    }
    if (block.type === 'bullet_list' || block.type === 'numbered_list') {
      return (!block.text || !block.text.trim()) && (!block.items || block.items.length === 0 || (block.items.length === 1 && !block.items[0]?.trim()));
    }
    return false;
  }

  getParagraphPlaceholder(block: DocBlock, idx: number): string {
    if (idx !== 0) return '';
    const all = this.blocks();
    if (all.length !== 1) return '';
    if (block.text && block.text.trim().length > 0) return '';
    return 'Tell your story...';
  }

  ensureTrailingParagraph(): void {
    if (this.blocks().length === 0) {
      const initialP = this.createEmptyParagraph();
      this.blocks.set([initialP]);
    }
  }

  shouldShowPlusRow(_blockId: string, _idx: number): boolean {
    return false;
  }

  plusAnchorBlockId(): string {
    const caretBlockId = this.lastCaret()?.blockId;
    if (caretBlockId && this.blocks().some(b => b.id === caretBlockId)) {
      return caretBlockId;
    }
    const focused = this.focusedBlockId();
    if (focused && this.blocks().some(b => b.id === focused)) {
      return focused;
    }
    const selected = this.selectedBlockId() || this.selectedBlockIds()[0];
    if (selected && this.blocks().some(b => b.id === selected)) {
      return selected;
    }
    return this.blocks()[this.blocks().length - 1]?.id || 'canvas';
  }

  captureCaret(event: Event, blockId: string, listItemIdx?: number): void {
    const el = event.target as HTMLInputElement | HTMLTextAreaElement | null;
    if (!el) return;
    const val = el.value ?? '';
    const start = el.selectionStart ?? val.length;
    const end = el.selectionEnd ?? start;
    this.lastCaret.set({ blockId, start, end, listItemIdx });
  }

  isPlusVisible(_blockId?: string): boolean {
    if (this.mode() !== 'edit') return false;
    if (this.isModalOpen()) return false;
    return true;
  }

  private clearPlusCloseTimer(): void {
    if (this.plusCloseTimer) {
      clearTimeout(this.plusCloseTimer);
      this.plusCloseTimer = null;
    }
  }

  onPlusMouseEnter(blockId: string): void {
    this.hoveredPlusBlockId.set(blockId);
  }

  onPlusMouseLeave(): void {
    this.hoveredPlusBlockId.set(null);
  }

  onQuickToolbarMouseEnter(): void {
    // Hover does not open or delay close
  }

  onQuickToolbarMouseLeave(): void {
    // Hover does not open or delay close
  }

  openPlusMenu(blockId?: string): void {
    this.clearPlusCloseTimer();
    this.isPlusClosing.set(false);
    this.activePlusBlockId.set(blockId || this.plusAnchorBlockId());
  }

  closePlusMenu(focusBtnId?: string): void {
    if (!this.activePlusBlockId() || this.isPlusClosing()) return;

    if (focusBtnId && focusBtnId !== 'canvas') {
      this.focusedBlockId.set(focusBtnId);
    }
    this.isPlusClosing.set(true);
    this.clearPlusCloseTimer();
    this.plusCloseTimer = setTimeout(() => {
      this.finishPlusMenuClose(focusBtnId);
    }, 540);
  }

  onQuickToolbarAnimationEnd(event: AnimationEvent): void {
    if (event?.target && event?.currentTarget && event.target !== event.currentTarget) {
      return;
    }
    if (this.isPlusClosing()) {
      this.clearPlusCloseTimer();
      this.finishPlusMenuClose();
    }
  }

  private finishPlusMenuClose(focusBtnId?: string): void {
    this.activePlusBlockId.set(null);
    this.isPlusClosing.set(false);
    if (focusBtnId && typeof document !== 'undefined') {
      setTimeout(() => {
        const plusBtn = document.querySelector<HTMLButtonElement>('.docs-editor__plus-dock .docs-editor__plus-btn');
        plusBtn?.focus();
      }, 20);
    }
  }

  closePlusMenuImmediately(): void {
    this.clearPlusCloseTimer();
    this.isPlusClosing.set(false);
    this.activePlusBlockId.set(null);
  }

  closePlusMenuAndFocusBtn(blockId: string): void {
    this.closePlusMenu(blockId);
  }

  private createEmptyBlockOfType(type: DocBlockType): DocBlock {
    return {
      id: this.uid(),
      type,
      text: '',
      items: type === 'bullet_list' || type === 'numbered_list' ? [''] : undefined,
      codeLanguage: type === 'code' ? 'auto' : undefined,
      calloutType: type === 'callout' ? 'info' : undefined,
      layout: this.isMediaBlockType(type) ? 'full' : undefined,
      tableData: type === 'table' ? {
        headerRow: true,
        rows: [['', '', ''], ['', '', ''], ['', '', '']],
        alignments: ['left', 'left', 'left']
      } : undefined
    };
  }

  /**
   * Inserts a block at the exact active text caret (splitting the surrounding text block
   * if the cursor sits in the middle, or replacing an empty paragraph).
   */
  insertComponentAtCaret(
    buildBlock: () => DocBlock,
    anchorBlockId?: string,
    caretSnapshot?: { blockId: string; start: number; end: number; listItemIdx?: number } | null
  ): DocBlock {
    this.pushHistorySnapshot();
    const list = this.blocks();
    const caret = caretSnapshot ?? this.lastCaret();
    const effectiveAnchorId = caret?.blockId || anchorBlockId || this.focusedBlockId() || this.selectedBlockId();
    const anchorIdx = effectiveAnchorId ? list.findIndex(b => b.id === effectiveAnchorId) : (list.length - 1);
    const newBlock = buildBlock();

    if (anchorIdx < 0 || list.length === 0) {
      this.blocks.update(b => [...b, newBlock]);
      return newBlock;
    }

    const anchor = list[anchorIdx];
    const updatedList = [...list];

    if (anchor.type === 'paragraph' && (!anchor.text || !anchor.text.trim())) {
      updatedList.splice(anchorIdx, 1, newBlock);
    } else if (
      anchor.type === 'paragraph' ||
      anchor.type === 'heading1' ||
      anchor.type === 'heading2' ||
      anchor.type === 'heading3' ||
      anchor.type === 'quote' ||
      anchor.type === 'callout'
    ) {
      const raw = anchor.text || '';
      const hasCaretOnAnchor = caret?.blockId === anchor.id;
      const start = hasCaretOnAnchor ? Math.max(0, Math.min(caret!.start, raw.length)) : raw.length;
      const end = hasCaretOnAnchor ? Math.max(start, Math.min(caret!.end, raw.length)) : start;
      const beforeRaw = raw.slice(0, start);
      const afterRaw = raw.slice(end);
      const before = beforeRaw.replace(/\n+$/, '');
      const after = afterRaw.replace(/^\n+/, '');
      const trimmedLead = afterRaw.length - after.length;

      const beforeFormats = anchor.formats
        ?.filter(f => f.start < before.length)
        .map(f => ({ ...f, end: Math.min(f.end, before.length) }));
      const afterShift = end + trimmedLead;
      const afterFormats = anchor.formats
        ?.filter(f => f.end > afterShift)
        .map(f => ({
          ...f,
          start: Math.max(0, f.start - afterShift),
          end: Math.max(0, f.end - afterShift)
        }))
        .filter(f => f.end > f.start);

      const pieces: DocBlock[] = [];
      if (before.length > 0) {
        pieces.push({
          ...anchor,
          text: before,
          formats: beforeFormats && beforeFormats.length > 0 ? beforeFormats : undefined
        });
      }
      pieces.push(newBlock);
      if (after.length > 0) {
        pieces.push({
          id: before.length === 0 ? anchor.id : this.uid(),
          type: anchor.type === 'quote' || anchor.type === 'callout' ? anchor.type : 'paragraph',
          text: after,
          formats: afterFormats && afterFormats.length > 0 ? afterFormats : undefined
        });
      }
      updatedList.splice(anchorIdx, 1, ...pieces);
    } else {
      updatedList.splice(anchorIdx + 1, 0, newBlock);
    }

    this.blocks.set(updatedList);
    return newBlock;
  }

  convertBlockAndClose(blockId: string, type: DocBlockType): void {
    const caret = this.lastCaret();
    const block = this.blocks().find(b => b.id === blockId);

    // Preserve single-line empty-paragraph replacement; split mid-text when caret is captured inside text
    if (block && block.type === 'paragraph' && (!block.text || !block.text.trim()) && type !== 'paragraph') {
      this.convertBlock(blockId, type);
      this.focusedBlockId.set(blockId);
    } else {
      const inserted = this.insertComponentAtCaret(
        () => this.createEmptyBlockOfType(type),
        blockId,
        caret?.blockId === blockId ? caret : null
      );
      if (this.isNonTextBlock(inserted.type)) {
        this.selectBlock(inserted.id);
        this.focusBlockElement(inserted.id);
      } else {
        this.focusedBlockId.set(inserted.id);
        this.focusFirstInputInBlock(inserted.id);
      }
    }
    this.closePlusMenuImmediately();
    this.triggerAutosave();
  }

  private isEmptyParagraphBlock(block: DocBlock | undefined): boolean {
    return !!block && block.type === 'paragraph' && !(block.text || '').trim();
  }

  shouldShowBetweenPrompt(idx: number, position: 'top' | 'bottom'): boolean {
    const list = this.blocks();
    const block = list[idx];
    if (!block) return false;
    if (position === 'top') {
      return idx === 0 && !this.isEmptyParagraphBlock(block);
    }
    if (idx >= list.length - 1) return false;
    if (this.isMediaBlockType(block.type) && (block.layout === 'two_up' || block.layout === 'three_up' || block.layout === 'gallery')) {
      return false;
    }
    return !this.isEmptyParagraphBlock(block) && !this.isEmptyParagraphBlock(list[idx + 1]);
  }

  isTrailingBlockFocusedEmptyParagraph(): boolean {
    const list = this.blocks();
    const last = list[list.length - 1];
    return this.isEmptyParagraphBlock(last) && this.focusedBlockId() === last.id;
  }

  onCanvasTailClick(event?: MouseEvent): void {
    event?.stopPropagation();
    this.closePlusMenuImmediately();
    this.isMenuOpen.set(false);
    this.showLinkPrompt.set(false);
    if (this.activeRightSidebar()) {
      this.closeRightSidebar();
    }
    this.activateTailEditorCursor();
  }

  private activateTailEditorCursor(): void {
    this.selectedBlockId.set(null);
    this.selectedBlockIds.set([]);
    const list = this.blocks();
    const last = list[list.length - 1];

    if (this.isEmptyParagraphBlock(last)) {
      this.focusedBlockId.set(last.id);
      this.lastCaret.set({ blockId: last.id, start: 0, end: 0 });
      this.focusEditableBlockEdge(last.id, 'end');
      return;
    }

    const p = this.createEmptyParagraph();
    this.blocks.update(b => [...b, p]);
    this.focusedBlockId.set(p.id);
    this.lastCaret.set({ blockId: p.id, start: 0, end: 0 });
    this.focusEditableBlockEdge(p.id, 'start');
  }

  private focusHorizontallyAlignedBlock(clientX: number, clientY: number): boolean {
    if (typeof document === 'undefined' || !Number.isFinite(clientY)) return false;

    const titleEl = document.querySelector('.docs-editor__title-container') as HTMLElement | null;
    if (titleEl && typeof titleEl.getBoundingClientRect === 'function') {
      const tRect = titleEl.getBoundingClientRect();
      if (tRect.height > 0 && clientY >= tRect.top && clientY <= tRect.bottom) {
        this.selectedBlockId.set(null);
        this.selectedBlockIds.set([]);
        this.focusTitleAtEnd();
        return true;
      }
    }

    const list = this.blocks();
    const blockEls = Array.from(document.querySelectorAll('.docs-editor-block')) as HTMLElement[];
    for (const el of blockEls) {
      if (typeof el.getBoundingClientRect !== 'function') continue;
      const rect = el.getBoundingClientRect();
      if (rect.height > 0 && clientY >= rect.top && clientY <= rect.bottom) {
        const blockId = el.getAttribute('data-block-id');
        const block = blockId ? list.find(b => b.id === blockId) : undefined;
        if (block && !this.isNonTextBlock(block.type)) {
          const edge: 'start' | 'end' = Number.isFinite(clientX) && clientX < rect.left ? 'start' : 'end';
          const textLen = (block.text || '').length;
          const pos = edge === 'start' ? 0 : textLen;
          this.selectedBlockId.set(null);
          this.selectedBlockIds.set([]);
          this.focusedBlockId.set(block.id);
          this.lastCaret.set({ blockId: block.id, start: pos, end: pos });
          this.focusEditableBlockEdge(block.id, edge);
          return true;
        }
      }
    }
    return false;
  }

  onCanvasBackgroundClick(event: MouseEvent): void {
    this.closePlusMenuImmediately();
    this.isMenuOpen.set(false);
    const target = event.target as HTMLElement | null;
    const inBlockOrSidebar = target?.closest?.('.docs-editor-block') || target?.closest?.('.docs-editor__right-sidebar');
    if (!inBlockOrSidebar && this.activeRightSidebar()) {
      this.closeRightSidebar();
    } else {
      this.showLinkPrompt.set(false);
    }

    if (
      !target ||
      target.closest?.('.docs-editor-block') ||
      target.closest?.('.docs-editor__title-container') ||
      target.closest?.('.docs-editor__right-sidebar') ||
      target.closest?.('.docs-editor__plus-dock') ||
      target.closest?.('.docs-editor__outline-panel') ||
      target.closest?.('.docs-editor__zoom-bar') ||
      target.closest?.('.docs-editor__between-slot')
    ) {
      return;
    }

    if (this.focusHorizontallyAlignedBlock(event.clientX, event.clientY)) {
      return;
    }

    // Anywhere in the empty canvas below sections/blocks acts immediately as an editor
    this.activateTailEditorCursor();
  }

  togglePlusMenu(blockId: string, event?: Event): void {
    if (event) event.stopPropagation();

    if (this.activePlusBlockId() === blockId) {
      this.closePlusMenu();
    } else {
      this.openPlusMenu(blockId);
    }
  }

  onPlusKeyDown(event: KeyboardEvent, blockId: string): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      this.openPlusMenu(blockId);
      setTimeout(() => {
        const toolbar = document.querySelector(
          `.docs-editor-block[data-block-id="${blockId}"] .docs-editor__quick-toolbar`
        );
        if (toolbar) {
          const firstBtn = toolbar.querySelector<HTMLElement>('button, label[tabindex="0"]');
          firstBtn?.focus();
        }
      }, 50);
    }
  }

  onQuickToolbarKeyDown(event: KeyboardEvent, blockId: string): void {
    const toolbar = event.currentTarget as HTMLElement;
    const focusable = toolbar && toolbar.querySelectorAll ? Array.from(
      toolbar.querySelectorAll<HTMLElement>('button, label[tabindex="0"]')
    ) : [];
    const currentIndex = typeof document !== 'undefined' ? focusable.indexOf(document.activeElement as HTMLElement) : -1;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closePlusMenuAndFocusBtn(blockId);
      return;
    }

    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      const nextIdx = (currentIndex + 1) % focusable.length;
      focusable[nextIdx]?.focus();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      const prevIdx = (currentIndex - 1 + focusable.length) % focusable.length;
      focusable[prevIdx]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusable[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      focusable[focusable.length - 1]?.focus();
    }
  }

  triggerFileInput(event: Event): void {
    event.preventDefault();
    const target = event.currentTarget as HTMLElement;
    const input = target.querySelector<HTMLInputElement>('input[type="file"]');
    input?.click();
  }

  onParagraphChange(blockId: string, text: string): void {
    const block = this.blocks().find(b => b.id === blockId);
    if (!block) return;

    // 1. Single-line block prefix markdown conversions only (multi-line pastes are split by onTextBlockPaste)
    if (!text.includes('\n')) {
      if (text.startsWith('# ')) {
        this.pushHistorySnapshot();
        block.type = 'heading1';
        block.text = text.slice(2);
        this.onBlockContentChange();
        return;
      }
      if (text.startsWith('## ')) {
        this.pushHistorySnapshot();
        block.type = 'heading2';
        block.text = text.slice(3);
        this.onBlockContentChange();
        return;
      }
      if (text.startsWith('### ')) {
        this.pushHistorySnapshot();
        block.type = 'heading3';
        block.text = text.slice(4);
        this.onBlockContentChange();
        return;
      }
      if (text.startsWith('> ')) {
        this.pushHistorySnapshot();
        block.type = 'quote';
        block.text = text.slice(2);
        this.onBlockContentChange();
        return;
      }
      if (text.startsWith('- ') || text.startsWith('* ')) {
        this.pushHistorySnapshot();
        block.type = 'bullet_list';
        block.text = '';
        block.items = [text.slice(2)];
        this.onBlockContentChange();
        return;
      }
      if (/^1\.\s/.test(text)) {
        this.pushHistorySnapshot();
        block.type = 'numbered_list';
        block.text = '';
        block.items = [text.replace(/^1\.\s/, '')];
        this.onBlockContentChange();
        return;
      }
      if (text.startsWith('```')) {
        this.pushHistorySnapshot();
        block.type = 'code';
        block.text = text.replace(/^```\w*\s*/, '');
        this.onBlockContentChange();
        return;
      }
    }

    // 2. Inline Markdown conversions without literal markers
    const boldMatch = text.match(/\*\*([^*]+)\*\*/);
    if (boldMatch && boldMatch.index !== undefined) {
      this.pushHistorySnapshot();
      const start = boldMatch.index;
      const inner = boldMatch[1];
      const end = start + inner.length;
      block.text = text.slice(0, start) + inner + text.slice(start + boldMatch[0].length);
      block.formats = block.formats || [];
      block.formats.push({ start, end, type: 'bold' });
      this.onBlockContentChange();
      return;
    }

    const italicMatch = text.match(/\*([^*]+)\*/);
    if (italicMatch && italicMatch.index !== undefined && !text.includes('**')) {
      this.pushHistorySnapshot();
      const start = italicMatch.index;
      const inner = italicMatch[1];
      const end = start + inner.length;
      block.text = text.slice(0, start) + inner + text.slice(start + italicMatch[0].length);
      block.formats = block.formats || [];
      block.formats.push({ start, end, type: 'italic' });
      this.onBlockContentChange();
      return;
    }

    const codeMatch = text.match(/`([^`]+)`/);
    if (codeMatch && codeMatch.index !== undefined) {
      this.pushHistorySnapshot();
      const start = codeMatch.index;
      const inner = codeMatch[1];
      const end = start + inner.length;
      block.text = text.slice(0, start) + inner + text.slice(start + codeMatch[0].length);
      block.formats = block.formats || [];
      block.formats.push({ start, end, type: 'code' });
      this.onBlockContentChange();
      return;
    }

    this.onBlockContentChange();
  }

  private extractInlineFormats(raw: string): { text: string; formats?: BlockTextFormat[] } {
    const formats: BlockTextFormat[] = [];
    let out = '';
    let i = 0;
    const tokenPattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|==[^=\n]+==|\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s\n]+\)|\*[^*\s\n](?:[^*\n]*[^*\s\n])?\*)/g;

    let match: RegExpExecArray | null;
    while ((match = tokenPattern.exec(raw)) !== null) {
      if (match.index > i) {
        out += raw.slice(i, match.index);
      }
      const token = match[0];
      const start = out.length;
      if (token.startsWith('`')) {
        const inner = token.slice(1, -1);
        out += inner;
        formats.push({ start, end: out.length, type: 'code' });
      } else if (token.startsWith('**')) {
        const inner = token.slice(2, -2);
        out += inner;
        formats.push({ start, end: out.length, type: 'bold' });
      } else if (token.startsWith('~~')) {
        const inner = token.slice(2, -2);
        out += inner;
        formats.push({ start, end: out.length, type: 'strikethrough' });
      } else if (token.startsWith('==')) {
        const inner = token.slice(2, -2);
        out += inner;
        formats.push({ start, end: out.length, type: 'highlight' });
      } else if (token.startsWith('[')) {
        const linkMatch = token.match(/^\[([^\]\n]+)\]\(([^)\s\n]+)\)$/);
        if (linkMatch) {
          out += linkMatch[1];
          formats.push({ start, end: out.length, type: 'link', url: linkMatch[2] });
        } else {
          out += token;
        }
      } else if (token.startsWith('*')) {
        const inner = token.slice(1, -1);
        out += inner;
        formats.push({ start, end: out.length, type: 'italic' });
      }
      i = match.index + token.length;
    }

    if (i < raw.length) {
      out += raw.slice(i);
    }

    return formats.length > 0 ? { text: out, formats } : { text: out };
  }

  parsePastedContentToBlocks(rawText: string): DocBlock[] {
    const normalized = rawText.replace(/\r\n?/g, '\n');
    const lines = normalized.split('\n');
    const result: DocBlock[] = [];
    let i = 0;

    const isBlockStarter = (line: string): boolean => {
      return (
        /^\s*```/.test(line) ||
        /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line) ||
        /^#{1,6}\s+/.test(line) ||
        /^>\s?/.test(line) ||
        /^\s*[-*+]\s+/.test(line) ||
        /^\s*\d+[.)]\s+/.test(line)
      );
    };

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }

      const fenceMatch = line.match(/^\s*```(.*)$/);
      if (fenceMatch) {
        const lang = fenceMatch[1].trim() || 'text';
        i++;
        const codeLines: string[] = [];
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length && /^\s*```\s*$/.test(lines[i])) {
          i++;
        }
        result.push({
          id: this.uid(),
          type: 'code',
          codeLanguage: lang,
          text: codeLines.join('\n')
        });
        continue;
      }

      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        result.push({ id: this.uid(), type: 'divider' });
        i++;
        continue;
      }

      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const type: DocBlockType = level === 1 ? 'heading1' : level === 2 ? 'heading2' : 'heading3';
        const parsed = this.extractInlineFormats(headingMatch[2].trimEnd());
        result.push({ id: this.uid(), type, text: parsed.text, formats: parsed.formats });
        i++;
        continue;
      }

      if (/^>\s?/.test(line)) {
        const quoteLines: string[] = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^>\s?/, ''));
          i++;
        }
        const parsed = this.extractInlineFormats(quoteLines.join('\n'));
        result.push({ id: this.uid(), type: 'quote', text: parsed.text, formats: parsed.formats });
        continue;
      }

      const bulletMatch = line.match(/^(\s*)[-*+]\s+(.*)$/);
      if (bulletMatch) {
        const items: string[] = [];
        const itemLevels: number[] = [];
        while (i < lines.length) {
          const m = lines[i].match(/^(\s*)[-*+]\s+(.*)$/);
          if (!m) break;
          items.push(this.extractInlineFormats(m[2]).text);
          itemLevels.push(Math.min(5, Math.floor(m[1].length / 2)));
          i++;
        }
        result.push({ id: this.uid(), type: 'bullet_list', items, itemLevels });
        continue;
      }

      const numberedMatch = line.match(/^(\s*)\d+[.)]\s+(.*)$/);
      if (numberedMatch) {
        const items: string[] = [];
        const itemLevels: number[] = [];
        while (i < lines.length) {
          const m = lines[i].match(/^(\s*)\d+[.)]\s+(.*)$/);
          if (!m) break;
          items.push(this.extractInlineFormats(m[2]).text);
          itemLevels.push(Math.min(5, Math.floor(m[1].length / 2)));
          i++;
        }
        result.push({ id: this.uid(), type: 'numbered_list', items, itemLevels });
        continue;
      }

      const paraLines: string[] = [];
      while (i < lines.length && lines[i].trim() !== '' && !isBlockStarter(lines[i])) {
        paraLines.push(lines[i]);
        i++;
      }
      const parsed = this.extractInlineFormats(paraLines.join('\n'));
      result.push({ id: this.uid(), type: 'paragraph', text: parsed.text, formats: parsed.formats });
    }

    return result;
  }

  onTextBlockPaste(event: ClipboardEvent, blockId: string, blockIndex: number, listItemIdx?: number): void {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    if (clipboard.files && Array.from(clipboard.files).some(f => f.type.startsWith('image/'))) {
      return;
    }

    const rawText = clipboard.getData('text/plain') || '';
    if (!rawText) return;

    const currentBlock = this.blocks().find(b => b.id === blockId);
    if (!currentBlock || currentBlock.type === 'code') return;

    const parsedBlocks = this.parsePastedContentToBlocks(rawText);
    if (parsedBlocks.length === 0) return;

    const isMultiLine = rawText.includes('\n');
    const isDifferentSingleBlock = parsedBlocks.length === 1 && parsedBlocks[0].type !== 'paragraph' && parsedBlocks[0].type !== currentBlock.type;
    if (!isMultiLine && parsedBlocks.length === 1 && !isDifferentSingleBlock) {
      return;
    }

    event.preventDefault();
    this.pushHistorySnapshot();

    const target = event.target as HTMLTextAreaElement | HTMLInputElement | null;
    const isListBlock = (currentBlock.type === 'bullet_list' || currentBlock.type === 'numbered_list') && listItemIdx !== undefined;
    const currentValue = isListBlock
      ? (currentBlock.items?.[listItemIdx!] ?? '')
      : (currentBlock.text ?? '');
    const start = target?.selectionStart ?? currentValue.length;
    const end = target?.selectionEnd ?? start;
    const before = currentValue.slice(0, start);
    const after = currentValue.slice(end);

    const list = this.blocks();
    const safeIdx = blockIndex >= 0 && list[blockIndex]?.id === blockId ? blockIndex : list.findIndex(b => b.id === blockId);
    if (safeIdx < 0) return;

    const updatedList = [...list];
    let replaceCount = 0;
    const toInsert: DocBlock[] = [];

    if (isListBlock) {
      const items = [...(currentBlock.items || [''])];
      const levels = [...(currentBlock.itemLevels || items.map(() => 0))];
      const idxInList = listItemIdx!;
      const hasBeforeItems = idxInList > 0 || before.trim().length > 0;
      const hasAfterItems = idxInList < items.length - 1 || after.trim().length > 0;

      if (hasBeforeItems) {
        const beforeItems = items.slice(0, idxInList + (before.trim().length > 0 ? 1 : 0));
        if (before.trim().length > 0) beforeItems[idxInList] = before;
        const beforeLevels = levels.slice(0, beforeItems.length);
        toInsert.push({ ...currentBlock, items: beforeItems, itemLevels: beforeLevels });
      }

      toInsert.push(...parsedBlocks);

      if (hasAfterItems) {
        const afterStart = after.trim().length > 0 ? idxInList : idxInList + 1;
        const afterItems = items.slice(afterStart);
        if (after.trim().length > 0) afterItems[0] = after.replace(/^\n+/, '');
        const afterLevels = levels.slice(afterStart);
        toInsert.push({
          ...currentBlock,
          id: hasBeforeItems ? this.uid() : currentBlock.id,
          items: afterItems,
          itemLevels: afterLevels
        });
      }
      replaceCount = 1;
    } else {
      const trimmedBefore = before.replace(/\n+$/, '');
      const trimmedAfter = after.replace(/^\n+/, '');

      if (!trimmedBefore && !trimmedAfter) {
        toInsert.push(...parsedBlocks);
        replaceCount = 1;
      } else {
        replaceCount = 1;
        if (trimmedBefore) {
          const keptFormats = currentBlock.formats?.filter(f => f.start < trimmedBefore.length).map(f => ({
            ...f,
            end: Math.min(f.end, trimmedBefore.length)
          }));
          toInsert.push({
            ...currentBlock,
            text: trimmedBefore,
            formats: keptFormats && keptFormats.length > 0 ? keptFormats : undefined
          });
        }
        toInsert.push(...parsedBlocks);
        if (trimmedAfter) {
          toInsert.push({
            id: this.uid(),
            type: !trimmedBefore ? currentBlock.type : 'paragraph',
            text: trimmedAfter
          });
        }
      }
    }

    updatedList.splice(safeIdx, replaceCount, ...toInsert);
    this.blocks.set(updatedList);

    const lastInserted = parsedBlocks[parsedBlocks.length - 1];
    if (lastInserted) {
      if (!this.isNonTextBlock(lastInserted.type)) {
        this.focusedBlockId.set(lastInserted.id);
        this.focusEditableBlockEdge(lastInserted.id, 'end');
      } else {
        this.selectBlock(lastInserted.id);
        this.focusBlockElement(lastInserted.id);
      }
    }

    this.triggerAutosave();
  }

  convertBlock(blockId: string, newType: DocBlockType, recordHistory = true): void {
    if (recordHistory) {
      this.pushHistorySnapshot();
    }
    this.blocks.update(list =>
      list.map(b => {
        if (b.id !== blockId) return b;
        return {
          ...b,
          type: newType,
          items: newType === 'bullet_list' || newType === 'numbered_list' ? (b.items || ['']) : undefined,
          calloutType: newType === 'callout' ? 'info' : undefined,
          codeLanguage: newType === 'code' ? 'auto' : undefined,
          tableData: newType === 'table' ? (b.tableData || {
            headerRow: true,
            rows: [['', '', ''], ['', '', ''], ['', '', '']],
            alignments: ['left', 'left', 'left']
          }) : undefined
        };
      })
    );
    this.closePlusMenuImmediately();
    this.triggerAutosave();
  }

  convertActiveBlock(newType: DocBlockType): void {
    const id = this.focusedBlockId() || (this.blocks()[0]?.id);
    if (id) {
      this.convertBlock(id, newType);
      this.focusedBlockId.set(id);
    }
  }

  turnActiveBlockInto(newType: DocBlockType): void {
    this.convertActiveBlock(newType);
  }

  createEmptyParagraph(): DocBlock {
    return {
      id: this.uid(),
      type: 'paragraph',
      text: ''
    };
  }

  onBlockKeyDown(blockId: string, index: number, event: KeyboardEvent): void {
    const block = this.blocks()[index];
    if (!block) return;

    if (block.type === 'code') {
      const isMod = event.ctrlKey || event.metaKey;
      if (isMod && event.key.toLowerCase() === 'a') {
        event.stopPropagation();
        return;
      }
      if (this.handleCodeBlockKeyDown(block, event)) {
        return;
      }
    }

    // Record pre-typing burst snapshot for printable / Enter edits so Ctrl+Z / Ctrl+Y integrates cleanly
    if ((event.key.length === 1 || event.key === 'Enter') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      this.ensureTypingSnapshot();
    }

    // Markdown shortcut check on space key
    if (event.key === ' ' && block.type === 'paragraph' && block.text) {
      const trimmed = block.text.trim();
      if (trimmed === '#') {
        event.preventDefault();
        block.text = '';
        this.convertBlock(blockId, 'heading1');
        return;
      } else if (trimmed === '##') {
        event.preventDefault();
        block.text = '';
        this.convertBlock(blockId, 'heading2');
        return;
      } else if (trimmed === '>') {
        event.preventDefault();
        block.text = '';
        this.convertBlock(blockId, 'quote');
        return;
      } else if (trimmed === '-' || trimmed === '*') {
        event.preventDefault();
        block.text = '';
        this.convertBlock(blockId, 'bullet_list');
        return;
      } else if (trimmed === '1.') {
        event.preventDefault();
        block.text = '';
        this.convertBlock(blockId, 'numbered_list');
        return;
      } else if (trimmed === '```') {
        event.preventDefault();
        block.text = '';
        this.convertBlock(blockId, 'code');
        return;
      } else if (trimmed === '---') {
        event.preventDefault();
        block.text = '';
        this.convertBlock(blockId, 'divider');
        this.insertBlockAfter(index, this.createEmptyParagraph());
        return;
      }
    }

    // Backspace handling
    if (event.key === 'Backspace') {
      const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
      const isEmpty = this.isBlockEmpty(block);
      const isCaretAtStart = target ? (target.selectionStart === 0 && target.selectionEnd === 0) : false;

      // 1. Backspace on empty block: delete block and focus previous
      if (isEmpty && isCaretAtStart) {
        event.preventDefault();
        if (this.blocks().length > 1) {
          this.pushHistorySnapshot();
          const prevBlock = this.blocks()[index - 1];
          this.blocks.update(list => list.filter(b => b.id !== blockId));
          if (prevBlock) {
            if (!this.isNonTextBlock(prevBlock.type)) {
              this.focusedBlockId.set(prevBlock.id);
              setTimeout(() => {
                this.setCaretPosition(prevBlock.id, (prevBlock.text || '').length);
              }, 0);
            } else {
              this.selectBlock(prevBlock.id);
              this.focusBlockElement(prevBlock.id);
            }
          }
          this.triggerAutosave();
        }
        return;
      }

      // 2. Backspace at start of non-empty block: merge into previous block
      if (isCaretAtStart && index > 0) {
        event.preventDefault();
        const prevBlock = this.blocks()[index - 1];
        if (prevBlock && !this.isNonTextBlock(prevBlock.type)) {
          const currentTextLen = (block.text || '').length;
          if (currentTextLen > 200) {
            this.pushHistorySnapshot();
            this.toast.showWithAction('Block merged', { label: 'Undo', run: () => this.undo() }, 6000, 'info');
          }

          const joinPoint = (prevBlock.text || '').length;
          prevBlock.text = (prevBlock.text || '') + (block.text || '');
          this.blocks.update(list => list.filter(b => b.id !== blockId));
          this.focusedBlockId.set(prevBlock.id);
          setTimeout(() => {
            this.setCaretPosition(prevBlock.id, joinPoint);
          }, 0);
          this.triggerAutosave();
          return;
        } else if (prevBlock && this.isNonTextBlock(prevBlock.type)) {
          this.selectBlock(prevBlock.id);
          this.focusBlockElement(prevBlock.id);
          return;
        }
      }
    }

    // Delete key handling at end of block: pull next block up (standard merge)
    if (event.key === 'Delete') {
      const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
      const textLen = (block.text || '').length;
      const isCaretAtEnd = target ? (target.selectionStart === textLen && target.selectionEnd === textLen) : false;

      if (isCaretAtEnd && index < this.blocks().length - 1) {
        const nextBlock = this.blocks()[index + 1];
        if (nextBlock && !this.isNonTextBlock(nextBlock.type)) {
          event.preventDefault();
          const nextTextLen = (nextBlock.text || '').length;
          if (nextTextLen > 200) {
            this.pushHistorySnapshot();
            this.toast.showWithAction('Block merged', { label: 'Undo', run: () => this.undo() }, 6000, 'info');
          }
          block.text = (block.text || '') + (nextBlock.text || '');
          this.blocks.update(list => list.filter(b => b.id !== nextBlock.id));
          setTimeout(() => {
            this.setCaretPosition(block.id, textLen);
          }, 0);
          this.triggerAutosave();
          return;
        }
      }
    }

    // Arrow down: first priority for text inside block, then move to below component
    if (event.key === 'ArrowDown' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
      if (this.isCaretAtVerticalBoundary(target, 'down') && index < this.blocks().length - 1) {
        event.preventDefault();
        this.moveFocusToAdjacentBlock(index, 1);
        return;
      }
    }

    // Arrow up: first priority for text inside block, then move to above component
    if (event.key === 'ArrowUp' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
      if (this.isCaretAtVerticalBoundary(target, 'up')) {
        event.preventDefault();
        this.moveFocusToAdjacentBlock(index, -1);
        return;
      }
    }
  }

  private isCaretAtVerticalBoundary(
    target: HTMLInputElement | HTMLTextAreaElement | null,
    direction: 'up' | 'down'
  ): boolean {
    if (!target) return false;
    const val = target.value ?? '';
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? start;
    if (start !== end) return false;
    if (val.length === 0) return true;

    const tag = (target.tagName || '').toLowerCase();
    if (tag === 'input') return true;

    if (direction === 'up') {
      if (start === 0) return true;
      if (val.slice(0, start).includes('\n')) return false;
    } else {
      if (end === val.length) return true;
      if (val.slice(end).includes('\n')) return false;
    }

    if (typeof window === 'undefined' || !target.scrollHeight) {
      return direction === 'up' ? start === 0 : end === val.length;
    }
    const lineHeight = parseFloat(window.getComputedStyle(target).lineHeight || '24') || 24;
    const isWrappedMultiLine = target.scrollHeight > lineHeight * 1.6;
    if (isWrappedMultiLine) {
      return direction === 'up' ? start === 0 : end === val.length;
    }
    return true;
  }

  private focusTitleAtEnd(): void {
    this.focusedBlockId.set(null);
    this.selectedBlockId.set(null);
    this.selectedBlockIds.set([]);
    if (this.activeRightSidebar() === 'element') {
      this.triggerRightSidebarClose(false);
    }
    if (typeof document === 'undefined') return;
    const titleEl = document.querySelector('.docs-editor__title-input') as HTMLTextAreaElement | null;
    if (titleEl) {
      titleEl.focus();
      const len = titleEl.value.length;
      try { titleEl.setSelectionRange(len, len); } catch { /* ignore */ }
    }
  }

  private focusEditableBlockEdge(blockId: string, edge: 'start' | 'end'): void {
    if (typeof document === 'undefined') return;
    setTimeout(() => {
      const els = document.querySelectorAll(
        `[data-block-id="${blockId}"] input:not([type="checkbox"]):not([type="file"]):not([type="hidden"]), [data-block-id="${blockId}"] textarea`
      );
      if (els.length === 0) return;
      const target = (edge === 'end' ? els[els.length - 1] : els[0]) as HTMLInputElement | HTMLTextAreaElement;
      target.focus();
      const pos = edge === 'end' ? (target.value?.length ?? 0) : 0;
      try { target.setSelectionRange(pos, pos); } catch { /* ignore */ }
    }, 10);
  }

  private focusIndexedInputInBlock(blockId: string, selector: string, idx: number, edge: 'start' | 'end'): void {
    if (typeof document === 'undefined') return;
    setTimeout(() => {
      const inputs = document.querySelectorAll(`[data-block-id="${blockId}"] ${selector}`);
      const target = inputs[idx] as HTMLInputElement | HTMLTextAreaElement | undefined;
      if (!target) return;
      target.focus();
      const pos = edge === 'end' ? (target.value?.length ?? 0) : 0;
      try { target.setSelectionRange(pos, pos); } catch { /* ignore */ }
    }, 10);
  }

  private moveFocusFromBlock(blockId: string, direction: -1 | 1): void {
    const idx = this.blocks().findIndex(b => b.id === blockId);
    if (idx >= 0) {
      this.moveFocusToAdjacentBlock(idx, direction);
    }
  }

  private moveFocusToAdjacentBlock(fromIndex: number, direction: -1 | 1): void {
    const list = this.blocks();
    const targetIdx = fromIndex + direction;
    if (targetIdx < 0) {
      if (direction === -1) {
        this.focusTitleAtEnd();
      }
      return;
    }
    if (targetIdx >= list.length) return;

    const next = list[targetIdx];
    if (this.isNonTextBlock(next.type)) {
      this.selectBlock(next.id);
      this.focusBlockElement(next.id);
      return;
    }

    if (this.selectedBlockId() || this.selectedBlockIds().length > 0) {
      const curSel = this.selectedElementBlockSnapshot();
      if (curSel) {
        this.lastElementBlockSnapshot.set(curSel);
      }
      this.selectedBlockId.set(null);
      this.selectedBlockIds.set([]);
    }
    if (!this.hasTextSelection() && this.activeRightSidebar() === 'element') {
      this.triggerRightSidebarClose(false);
    }
    this.focusedBlockId.set(next.id);
    this.focusEditableBlockEdge(next.id, direction === -1 ? 'end' : 'start');
  }

  onListKeyDown(blockId: string, itemIdx: number, event: KeyboardEvent, listType: 'bullet' | 'numbered'): void {
    const block = this.blocks().find(b => b.id === blockId);
    if (!block || !block.items) return;

    if (event.key === 'ArrowUp' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const target = event.target as HTMLInputElement | null;
      if (this.isCaretAtVerticalBoundary(target, 'up')) {
        event.preventDefault();
        if (itemIdx > 0) {
          this.focusIndexedInputInBlock(blockId, '.docs-editor__list-input', itemIdx - 1, 'end');
        } else {
          this.moveFocusFromBlock(blockId, -1);
        }
        return;
      }
    }

    if (event.key === 'ArrowDown' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const target = event.target as HTMLInputElement | null;
      if (this.isCaretAtVerticalBoundary(target, 'down')) {
        event.preventDefault();
        if (itemIdx < block.items.length - 1) {
          this.focusIndexedInputInBlock(blockId, '.docs-editor__list-input', itemIdx + 1, 'start');
        } else {
          this.moveFocusFromBlock(blockId, 1);
        }
        return;
      }
    }

    // Tab indents, Shift+Tab outdents list item (up to 6 levels: 0 to 5)
    if (event.key === 'Tab') {
      event.preventDefault();
      const currentLevel = block.itemLevels?.[itemIdx] ?? 0;
      const newLevel = event.shiftKey ? Math.max(0, currentLevel - 1) : Math.min(5, currentLevel + 1);
      if (!block.itemLevels) {
        block.itemLevels = new Array(block.items.length).fill(0);
      }
      block.itemLevels[itemIdx] = newLevel;
      this.triggerAutosave();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      const currentVal = block.items[itemIdx] || '';
      if (currentVal.trim() === '') {
        block.items.splice(itemIdx, 1);
        if (block.itemLevels) {
          block.itemLevels.splice(itemIdx, 1);
        }
        if (block.items.length === 0) {
          this.convertBlock(blockId, 'paragraph');
        } else {
          const blockIdx = this.blocks().findIndex(b => b.id === blockId);
          const newP = this.createEmptyParagraph();
          this.insertBlockAfter(blockIdx, newP);
          this.focusedBlockId.set(newP.id);
        }
      } else {
        const currentLevel = block.itemLevels?.[itemIdx] ?? 0;
        block.items.splice(itemIdx + 1, 0, '');
        if (!block.itemLevels) {
          block.itemLevels = new Array(block.items.length - 1).fill(0);
        }
        block.itemLevels.splice(itemIdx + 1, 0, currentLevel);
      }
      this.triggerAutosave();
    } else if (event.key === 'Backspace' && (!block.items[itemIdx] || block.items[itemIdx].length === 0)) {
      if (block.items.length > 1) {
        event.preventDefault();
        block.items.splice(itemIdx, 1);
        if (block.itemLevels) {
          block.itemLevels.splice(itemIdx, 1);
        }
        this.triggerAutosave();
      } else {
        event.preventDefault();
        this.convertBlock(blockId, 'paragraph');
      }
    }
  }

  updateListItem(blockId: string, itemIdx: number, value: string): void {
    const block = this.blocks().find(b => b.id === blockId);
    if (block && block.items) {
      block.items[itemIdx] = value;
      this.triggerAutosave();
    }
  }

  insertBlockAfter(index: number, newBlock: DocBlock): void {
    this.blocks.update(list => {
      const copy = [...list];
      copy.splice(index + 1, 0, newBlock);
      return copy;
    });
  }

  onBlockWorkFocusIn(blockId: string): void {
    if (this.isShiftPointerDown) return;
    if (this.focusedBlockId() !== blockId) {
      this.focusedBlockId.set(blockId);
    }
  }

  insertEditorBlockAt(insertIndex: number, event?: Event): void {
    event?.stopPropagation();
    const list = this.blocks();
    const clampedIndex = Math.max(0, Math.min(insertIndex, list.length));

    this.pushHistorySnapshot();
    const newBlock = this.createEmptyParagraph();
    this.blocks.update(prev => {
      const copy = [...prev];
      copy.splice(clampedIndex, 0, newBlock);
      return copy;
    });

    if (this.lastInsertedEditorBlockTimer) {
      clearTimeout(this.lastInsertedEditorBlockTimer);
    }
    this.lastInsertedEditorBlockId.set(newBlock.id);
    this.lastInsertedEditorBlockTimer = setTimeout(() => {
      this.lastInsertedEditorBlockTimer = null;
      if (this.lastInsertedEditorBlockId() === newBlock.id) {
        this.lastInsertedEditorBlockId.set(null);
      }
    }, 340);

    this.selectedBlockId.set(null);
    this.selectedBlockIds.set([]);
    this.closePlusMenuImmediately();
    if (this.activeRightSidebar() === 'element') {
      this.triggerRightSidebarClose(true);
    }

    this.focusedBlockId.set(newBlock.id);
    this.lastCaret.set({ blockId: newBlock.id, start: 0, end: 0 });
    this.focusEditableBlockEdge(newBlock.id, 'start');
    this.onBlockContentChange();
  }

  insertTextBlockFromQuickToolbar(anchorBlockId: string): void {
    const list = this.blocks();
    const targetId = anchorBlockId && list.some(b => b.id === anchorBlockId)
      ? anchorBlockId
      : (this.lastCaret()?.blockId || anchorBlockId);
    const anchorIdx = list.findIndex(b => b.id === targetId);
    const insertIdx = anchorIdx >= 0 ? anchorIdx + 1 : list.length;
    this.insertEditorBlockAt(insertIdx);
  }

  private getBlocksContainer(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    const root = this.hostEl?.nativeElement;
    return (root?.querySelector('.docs-editor__blocks-list') ?? document.querySelector('.docs-editor__blocks-list')) as HTMLElement | null;
  }

  onSectionHandlePointerDown(blockId: string, event: PointerEvent): void {
    const container = this.getBlocksContainer();
    const draggedEl = container?.querySelector(`[data-block-id="${blockId}"]`) as HTMLElement | null;
    if (!container || !draggedEl) return;

    startLivePointerDrag({
      event,
      container,
      itemSelector: '.docs-editor-block',
      draggedEl,
      getIndex: () => this.blocks().findIndex(b => b.id === blockId),
      onBeforeFirstMove: () => this.pushHistorySnapshot(),
      onMove: (fromIndex, toIndex) => {
        this.blocks.update(list => {
          const copy = [...list];
          const [moved] = copy.splice(fromIndex, 1);
          if (!moved) return list;
          copy.splice(toIndex, 0, moved);
          return copy;
        });
        this.triggerAutosave();
      }
    });
  }

  onSectionHandleKeyDown(blockId: string, event: KeyboardEvent): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    if (event.key === 'ArrowUp') this.moveBlockUp(blockId);
    else this.moveBlockDown(blockId);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const handle = this.getBlocksContainer()?.querySelector(`[data-block-id="${blockId}"] .tdb-drag-handle`) as HTMLElement | null;
        handle?.focus();
      });
    }
  }

  moveBlock(index: number, direction: -1 | 1): void {
    const targetIdx = index + direction;
    const list = this.blocks();
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const movedId = list[index].id;
    runFlipReorder(
      this.getBlocksContainer(),
      '.docs-editor-block',
      () => {
        this.blocks.update(cur => {
          const copy = [...cur];
          const item = copy.splice(index, 1)[0];
          copy.splice(targetIdx, 0, item);
          return copy;
        });
        this.triggerAutosave();
      },
      { movedSelector: `[data-block-id="${movedId}"]` }
    );
  }

  cycleLayout(blockId: string): void {
    const layouts: MediaLayout[] = ['inset', 'wide', 'full'];
    this.blocks.update(list =>
      list.map(b => {
        if (b.id !== blockId) return b;
        const current = b.layout || 'inset';
        const nextIdx = (layouts.indexOf(current) + 1) % layouts.length;
        return { ...b, layout: layouts[nextIdx] };
      })
    );
    this.triggerAutosave();
  }

  cycleActiveMediaLayout(): void {
    const focusedId = this.focusedBlockId();
    if (focusedId) {
      this.cycleLayout(focusedId);
    }
  }

  copyActiveCodeBlock(): void {
    const focusedId = this.focusedBlockId();
    if (!focusedId) return;
    const block = this.blocks().find(b => b.id === focusedId);
    if (block && block.text) {
      void writeTextToClipboard(block.text).then((ok) => {
        if (ok) this.toast.success('Code copied to clipboard');
      });
    }
  }

  copyCode(code: string, blockId: string, event: MouseEvent): void {
    event.stopPropagation?.();
    if (!code) return;
    const markCopied = () => {
      this.copiedBlockId.set(blockId);
      this.toast.success('Code copied to clipboard');
      setTimeout(() => {
        if (this.copiedBlockId() === blockId) {
          this.copiedBlockId.set(null);
        }
      }, 2000);
    };
    const isInsecureOrigin = typeof window !== 'undefined' && window.isSecureContext === false;
    if (!isInsecureOrigin && typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
      navigator.clipboard.writeText(code).then(markCopied, () => {
        if (execCommandCopyFallback(code)) markCopied();
      });
    } else if (execCommandCopyFallback(code)) {
      markCopied();
    }
  }

  readonly codeLanguageOptions = CODE_LANGUAGE_OPTIONS;
  readonly openCodeLangBlockId = signal<string | null>(null);
  readonly codeLangActiveIndex = signal<number>(0);
  readonly codeLangMenuUpward = signal<boolean>(false);
  private readonly codeHighlightCache: Map<string, CodeHighlightBlockCache> = createCodeLineHighlightCache();
  private codeLangTypeahead = '';
  private codeLangTypeaheadTimer: ReturnType<typeof setTimeout> | null = null;

  getCodeLanguageSelection(block: DocBlock): string {
    return normalizeCodeLanguage(block.codeLanguage);
  }

  getDetectedCodeLanguageLabel(text?: string): string {
    return getCodeLanguageLabel(detectCodeLanguage(text));
  }

  getCodeLanguageLabelValue(lang?: string): string {
    return getCodeLanguageLabel(lang);
  }

  getCodeTriggerLabel(block: DocBlock): string {
    if (!isExplicitCodeLanguage(block.codeLanguage)) {
      const detected = detectCodeLanguage(block.text);
      return detected === 'plaintext' ? 'Auto' : getCodeLanguageLabel(detected);
    }
    return getCodeLanguageLabel(block.codeLanguage);
  }

  isCodeLanguageOptionSelected(block: DocBlock, optionValue: string): boolean {
    if (isExplicitCodeLanguage(block.codeLanguage)) {
      return normalizeCodeLanguage(block.codeLanguage) === optionValue;
    }
    const detected = detectCodeLanguage(block.text);
    return detected && detected !== 'plaintext' ? optionValue === detected : optionValue === 'auto';
  }

  toggleCodeLanguageMenu(blockId: string, event?: MouseEvent): void {
    event?.stopPropagation();
    if (this.openCodeLangBlockId() === blockId) {
      this.closeCodeLanguageMenu(false);
      return;
    }
    const blk = this.blocks().find(b => b.id === blockId);
    const curVal = blk
      ? (isExplicitCodeLanguage(blk.codeLanguage)
          ? normalizeCodeLanguage(blk.codeLanguage)
          : (detectCodeLanguage(blk.text) !== 'plaintext' ? detectCodeLanguage(blk.text) : 'auto'))
      : 'auto';
    const idx = Math.max(0, this.codeLanguageOptions.findIndex(o => o.value === curVal));
    this.codeLangActiveIndex.set(idx);
    this.updateCodeLangMenuPlacement(blockId);
    this.openCodeLangBlockId.set(blockId);

    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      setTimeout(() => {
        const menu = document.querySelector<HTMLElement>(`[data-code-lang-menu="${blockId}"]`);
        menu?.focus?.();
      }, 0);
    }
  }

  closeCodeLanguageMenu(restoreTriggerFocus = false): void {
    const prevId = this.openCodeLangBlockId();
    this.openCodeLangBlockId.set(null);
    this.codeLangMenuUpward.set(false);
    this.codeLangTypeahead = '';
    if (this.codeLangTypeaheadTimer) {
      clearTimeout(this.codeLangTypeaheadTimer);
      this.codeLangTypeaheadTimer = null;
    }
    if (restoreTriggerFocus && prevId && typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      setTimeout(() => {
        const trigger = document.querySelector<HTMLElement>(`[data-code-lang-trigger="${prevId}"]`);
        trigger?.focus?.();
      }, 0);
    }
  }

  private updateCodeLangMenuPlacement(blockId: string): void {
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
    const trigger = document.querySelector(`[data-code-lang-trigger="${blockId}"]`);
    const viewport = document.querySelector('.docs-editor__viewport');
    if (!trigger || !viewport) {
      this.codeLangMenuUpward.set(false);
      return;
    }
    const tRect = trigger.getBoundingClientRect();
    const vRect = viewport.getBoundingClientRect();
    this.codeLangMenuUpward.set(tRect.bottom + 252 > vRect.bottom && tRect.top - 252 >= vRect.top);
  }

  selectCodeLanguage(blockId: string, language: string): void {
    this.onCodeLanguageChange(blockId, language);
    this.closeCodeLanguageMenu(true);
  }

  onCodeLangTriggerKeyDown(blockId: string, event: KeyboardEvent): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      if (this.openCodeLangBlockId() !== blockId) {
        this.toggleCodeLanguageMenu(blockId);
      }
    }
  }

  onCodeLangMenuKeyDown(blockId: string, event: KeyboardEvent): void {
    const len = this.codeLanguageOptions.length;
    if (!len) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.closeCodeLanguageMenu(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      event.stopPropagation();
      this.codeLangActiveIndex.update(i => (i + 1) % len);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      this.codeLangActiveIndex.update(i => (i - 1 + len) % len);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      const opt = this.codeLanguageOptions[this.codeLangActiveIndex()];
      if (opt) {
        this.selectCodeLanguage(blockId, opt.value);
      }
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      this.codeLangTypeahead += event.key.toLowerCase();
      if (this.codeLangTypeaheadTimer) {
        clearTimeout(this.codeLangTypeaheadTimer);
      }
      this.codeLangTypeaheadTimer = setTimeout(() => {
        this.codeLangTypeahead = '';
      }, 600);

      const matchIdx = this.codeLanguageOptions.findIndex(o =>
        o.label.toLowerCase().startsWith(this.codeLangTypeahead) ||
        o.value.toLowerCase().startsWith(this.codeLangTypeahead)
      );
      if (matchIdx >= 0) {
        this.codeLangActiveIndex.set(matchIdx);
      }
    }
  }

  onCodeScroll(event: Event, codeHighlightEl: HTMLElement): void {
    const target = event.target as HTMLElement | null;
    if (!target || !codeHighlightEl) return;
    if (codeHighlightEl.scrollTop !== target.scrollTop) {
      codeHighlightEl.scrollTop = target.scrollTop;
    }
    if (codeHighlightEl.scrollLeft !== target.scrollLeft) {
      codeHighlightEl.scrollLeft = target.scrollLeft;
    }
  }

  onCodeTextInput(event: Event): void {
    const target = event.target as HTMLTextAreaElement | null;
    if (!target || typeof document === 'undefined' || document.activeElement !== target) return;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    if (start === null || end === null) return;
    Promise.resolve().then(() => {
      if (document.activeElement === target && (target.selectionStart !== start || target.selectionEnd !== end)) {
        target.setSelectionRange?.(start, end);
      }
    });
  }

  private updateCodeTextAndCaret(
    block: DocBlock,
    ta: HTMLTextAreaElement | null,
    nextText: string,
    nextStart: number,
    nextEnd: number
  ): void {
    block.text = nextText;
    if (ta) {
      ta.value = nextText;
      ta.setSelectionRange?.(nextStart, nextEnd);
      if (typeof document !== 'undefined' && document.activeElement === ta) {
        Promise.resolve().then(() => {
          if (document.activeElement === ta) {
            ta.setSelectionRange?.(nextStart, nextEnd);
          }
        });
      }
    }
    this.onBlockContentChange();
  }

  private handleCodeBlockKeyDown(block: DocBlock, event: KeyboardEvent): boolean {
    const ta = event.target as HTMLTextAreaElement | null;
    const val = block.text || '';
    const start = ta?.selectionStart ?? val.length;
    const end = ta?.selectionEnd ?? val.length;
    const hasMod = event.ctrlKey || event.metaKey || event.altKey;

    if (event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      this.pushHistorySnapshot();

      if (!event.shiftKey && start === end) {
        this.updateCodeTextAndCaret(block, ta, val.slice(0, start) + '  ' + val.slice(end), start + 2, start + 2);
        return true;
      }

      const blockStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const effectiveEnd = end > start && val[end - 1] === '\n' ? end - 1 : end;
      const lineEndIdx = val.indexOf('\n', effectiveEnd);
      const blockEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
      const lines = val.slice(blockStart, blockEnd).split('\n');

      if (event.shiftKey) {
        let totalRemoved = 0;
        let firstRemoved = 0;
        const outdented = lines.map((line, i) => {
          const removeLen = line.startsWith('  ') ? 2 : (line.startsWith(' ') || line.startsWith('\t') ? 1 : 0);
          if (i === 0) firstRemoved = removeLen;
          totalRemoved += removeLen;
          return line.slice(removeLen);
        });
        if (totalRemoved > 0) {
          const next = val.slice(0, blockStart) + outdented.join('\n') + val.slice(blockEnd);
          const nextStart = Math.max(blockStart, start - firstRemoved);
          const nextEnd = Math.max(nextStart, end - totalRemoved);
          this.updateCodeTextAndCaret(block, ta, next, nextStart, nextEnd);
        }
        return true;
      }

      const indented = lines.map(line => '  ' + line);
      const next = val.slice(0, blockStart) + indented.join('\n') + val.slice(blockEnd);
      const nextStart = start + 2;
      const nextEnd = end + lines.length * 2;
      this.updateCodeTextAndCaret(block, ta, next, nextStart, nextEnd);
      return true;
    }

    if (hasMod) {
      return false;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      this.ensureTypingSnapshot();
      const lineStart = val.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
      const indent = (val.slice(lineStart, start).match(/^[ \t]*/) || [''])[0];
      const beforeChar = val.slice(0, start).trimEnd().slice(-1);
      const nextChar = val[end];
      const isPairSplit =
        (beforeChar === '{' && nextChar === '}') ||
        (beforeChar === '[' && nextChar === ']') ||
        (beforeChar === '(' && nextChar === ')');

      if (isPairSplit) {
        const insert = `\n${indent}  \n${indent}`;
        const next = val.slice(0, start) + insert + val.slice(end);
        const caret = start + 1 + indent.length + 2;
        this.updateCodeTextAndCaret(block, ta, next, caret, caret);
        return true;
      }

      const extraIndent = beforeChar === '{' || beforeChar === '[' || beforeChar === '(' ? '  ' : '';
      const insert = `\n${indent}${extraIndent}`;
      const next = val.slice(0, start) + insert + val.slice(end);
      const caret = start + insert.length;
      this.updateCodeTextAndCaret(block, ta, next, caret, caret);
      return true;
    }

    const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };

    if (event.key === 'Backspace' && start === end && start > 0) {
      const prevChar = val[start - 1];
      const nextChar = val[start];
      if (pairs[prevChar] && pairs[prevChar] === nextChar) {
        event.preventDefault();
        event.stopPropagation();
        this.ensureTypingSnapshot();
        const next = val.slice(0, start - 1) + val.slice(start + 1);
        this.updateCodeTextAndCaret(block, ta, next, start - 1, start - 1);
        return true;
      }
      return false;
    }

    const closeChar = pairs[event.key];
    if (closeChar) {
      if (start !== end) {
        event.preventDefault();
        event.stopPropagation();
        this.ensureTypingSnapshot();
        const next = val.slice(0, start) + event.key + val.slice(start, end) + closeChar + val.slice(end);
        this.updateCodeTextAndCaret(block, ta, next, start + 1, end + 1);
        return true;
      }
      if ((event.key === '"' || event.key === "'") && val[start] === event.key) {
        event.preventDefault();
        event.stopPropagation();
        ta?.setSelectionRange?.(start + 1, start + 1);
        return true;
      }
      const nextChar = val[start];
      const prevChar = start > 0 ? val[start - 1] : '';
      const canPairNext = !nextChar || /[\s)\]},;:]/.test(nextChar);
      const canPairQuote = (event.key !== '"' && event.key !== "'") || (prevChar !== '\\' && !/[A-Za-z0-9_]/.test(prevChar));
      if (canPairNext && canPairQuote) {
        event.preventDefault();
        event.stopPropagation();
        this.ensureTypingSnapshot();
        const next = val.slice(0, start) + event.key + closeChar + val.slice(end);
        this.updateCodeTextAndCaret(block, ta, next, start + 1, start + 1);
        return true;
      }
    }

    if ((event.key === ')' || event.key === ']' || event.key === '}') && start === end && val[start] === event.key) {
      event.preventDefault();
      event.stopPropagation();
      ta?.setSelectionRange?.(start + 1, start + 1);
      return true;
    }

    return false;
  }

  onCodeLanguageChange(blockId: string, language: string): void {
    this.pushHistorySnapshot();
    const normalized = normalizeCodeLanguage(language);
    this.blocks.update(list =>
      list.map(b =>
        b.id === blockId
          ? { ...b, codeLanguage: normalized, codeLanguageManual: normalized !== 'auto' }
          : b
      )
    );
    this.triggerAutosave();
  }

  isCodeSyntaxCheckEnabled(block: DocBlock): boolean {
    return block.codeSyntaxCheck !== false;
  }

  hasCodeSyntaxErrors(block: DocBlock): boolean {
    if (!this.isCodeSyntaxCheckEnabled(block)) return false;
    const resolved = resolveCodeLanguage(block.text, block.codeLanguage);
    return validateCodeSyntax(block.text || '', resolved).length > 0;
  }

  toggleCodeSyntaxCheck(blockId: string, event?: MouseEvent): void {
    event?.stopPropagation();
    this.pushHistorySnapshot();
    this.blocks.update(list =>
      list.map(b => (b.id === blockId ? { ...b, codeSyntaxCheck: b.codeSyntaxCheck === false } : b))
    );
    this.triggerAutosave();
  }

  toggleCodeWrap(blockId: string, event?: MouseEvent): void {
    event?.stopPropagation();
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => (b.id === blockId ? { ...b, codeWrap: !b.codeWrap } : b)));
    this.triggerAutosave();
  }

  formatHighlightedCodeHtml(block: DocBlock): SafeHtml {
    const html = highlightCodeIncremental(
      this.codeHighlightCache,
      block.id,
      block.text || '',
      block.codeLanguage,
      block.codeSyntaxCheck !== false
    );
    return this.sanitizer ? this.sanitizer.bypassSecurityTrustHtml(html) : (html as unknown as SafeHtml);
  }

  getCodeLineNumbers(text?: string): number[] {
    const lineCount = (text || '').split('\n').length;
    return new Array(Math.max(1, lineCount)).fill(0);
  }

  private clearTypingBurstTimer(): void {
    if (this.typingBurstTimer) {
      clearTimeout(this.typingBurstTimer);
      this.typingBurstTimer = null;
    }
  }

  onToolSectionTyping(target: EventTarget | null): void {
    if (target && target !== this.typingBurstTarget) {
      this.typingBurstActive = false;
      this.typingBurstTarget = target;
    }
    this.ensureTypingSnapshot();
  }

  private ensureTypingSnapshot(): void {
    if (this.isPerformingUndoRedo) return;
    if (!this.typingBurstActive) {
      this.pushHistorySnapshot();
      this.typingBurstActive = true;
    }
    this.clearTypingBurstTimer();
    this.typingBurstTimer = setTimeout(() => {
      this.typingBurstActive = false;
      this.typingBurstTarget = null;
      this.typingBurstTimer = null;
    }, 600);
  }

  pushHistorySnapshot(): void {
    if (this.isPerformingUndoRedo) return;
    this.clearTypingBurstTimer();
    this.typingBurstActive = false;
    const snapshot = {
      title: this.title(),
      blocks: JSON.parse(JSON.stringify(this.blocks())),
      focusedBlockId: this.focusedBlockId()
    };
    this.undoStack.push(snapshot);
    if (this.undoStack.length > 100) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  undo(): void {
    if (this.undoStack.length === 0) return;
    this.clearTypingBurstTimer();
    this.typingBurstActive = false;
    const current = {
      title: this.title(),
      blocks: JSON.parse(JSON.stringify(this.blocks())),
      focusedBlockId: this.focusedBlockId()
    };
    this.redoStack.push(current);
    const previous = this.undoStack.pop()!;
    this.isPerformingUndoRedo = true;
    this.title.set(previous.title);
    this.blocks.set(previous.blocks);
    this.dismissSelectionToolbar(true);
    const targetId = previous.focusedBlockId || previous.blocks[0]?.id || null;
    if (targetId) {
      this.focusedBlockId.set(targetId);
      const restoredBlock = previous.blocks.find(b => b.id === targetId);
      if (restoredBlock && !this.isNonTextBlock(restoredBlock.type)) {
        this.focusEditableBlockEdge(targetId, 'end');
      }
    }
    this.isPerformingUndoRedo = false;
    this.triggerAutosave();
  }

  redo(): void {
    if (this.redoStack.length === 0) return;
    this.clearTypingBurstTimer();
    this.typingBurstActive = false;
    const current = {
      title: this.title(),
      blocks: JSON.parse(JSON.stringify(this.blocks())),
      focusedBlockId: this.focusedBlockId()
    };
    this.undoStack.push(current);
    const next = this.redoStack.pop()!;
    this.isPerformingUndoRedo = true;
    this.title.set(next.title);
    this.blocks.set(next.blocks);
    this.dismissSelectionToolbar(true);
    const targetId = next.focusedBlockId || next.blocks[0]?.id || null;
    if (targetId) {
      this.focusedBlockId.set(targetId);
      const restoredBlock = next.blocks.find(b => b.id === targetId);
      if (restoredBlock && !this.isNonTextBlock(restoredBlock.type)) {
        this.focusEditableBlockEdge(targetId, 'end');
      }
    }
    this.isPerformingUndoRedo = false;
    this.triggerAutosave();
  }

  setCaretPosition(blockId: string, offset: number): void {
    if (typeof document === 'undefined') return;
    const blockElem = document.querySelector(`[data-block-id="${blockId}"]`);
    if (!blockElem) return;
    const input = blockElem.querySelector('.docs-editor__input, .docs-editor__textarea, input, textarea') as HTMLInputElement | HTMLTextAreaElement | null;
    if (input) {
      input.focus();
      try {
        input.setSelectionRange(offset, offset);
      } catch {
        // ignore
      }
    }
  }

  deleteBlock(blockId: string): void {
    const block = this.blocks().find(b => b.id === blockId);
    if (!block) return;
    const container = this.getBlocksContainer();
    const targetEl = container?.querySelector(`[data-block-id="${blockId}"]`) as HTMLElement | null;
    runAnimatedDelete(container, targetEl, '.docs-editor-block', () => {
      const hasMedia = block.type === 'image' || block.type === 'video' || block.type === 'file';
      const hasLongText = (block.text || '').length > 200;
      if (hasMedia || hasLongText) {
        this.pushHistorySnapshot();
      }
      this.blocks.update(list => list.filter(b => b.id !== blockId));
      if (this.blocks().length === 0) {
        this.blocks.set([this.createEmptyParagraph()]);
      }
      this.triggerAutosave();
    });
  }

  // Media Uploads
  onImageFileSelected(blockId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];

    if (file.size > 10 * 1024 * 1024) {
      this.toast.error('Image file must be under 10 MB');
      return;
    }

    if (!this.docId()) {
      this.toast.info('Saving your draft first…');
      this.pendingUploadQueue.push({ file, type: 'image', blockId });
      this.ensureDraftCreated().subscribe();
      return;
    }

    this.executeImageUpload(blockId, file, this.docId());
  }

  executeImageUpload(blockId: string, file: File, docId: string): void {
    this.closePlusMenuImmediately();
    this.setUploadingPreview(blockId, file);
    this.docService.uploadImage(docId, file).subscribe({
      next: (res) => {
        this.clearUploadingPreview(blockId);
        this.blocks.update(list =>
          list.map(b => {
            if (b.id !== blockId) return b;
            return {
              ...b,
              type: 'image',
              url: res.url,
              fileName: res.originalFilename || file.name,
              alt: b.alt || '',
              caption: b.caption || '',
              layout: b.layout || 'full',
              radius: b.radius || 'soft'
            };
          })
        );
        this.triggerAutosave();
      },
      error: (err) => {
        this.clearUploadingPreview(blockId);
        this.toast.error('Upload failed', formatDocsErrorMessage(err, 'Failed to upload image'));
      }
    });
  }

  onDockImageSelected(event: Event): void {
    const focusedId = this.focusedBlockId();
    if (!focusedId) return;
    this.onImageFileSelected(focusedId, event);
  }

  onVideoFileSelected(blockId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];

    if (file.size > 100 * 1024 * 1024) {
      this.toast.error('Video file must be under 100 MB');
      return;
    }

    if (!this.docId()) {
      this.toast.info('Saving your draft first…');
      this.pendingUploadQueue.push({ file, type: 'video', blockId });
      this.ensureDraftCreated().subscribe();
      return;
    }

    this.executeVideoUpload(blockId, file, this.docId());
  }

  executeVideoUpload(blockId: string, file: File, docId: string): void {
    this.closePlusMenuImmediately();
    this.setUploadingPreview(blockId, file);
    this.docService.uploadVideo(docId, file).subscribe({
      next: (res) => {
        this.clearUploadingPreview(blockId);
        this.blocks.update(list =>
          list.map(b => {
            if (b.id !== blockId) return b;
            return {
              ...b,
              type: 'video',
              url: res.url,
              fileName: res.originalFilename || file.name,
              caption: b.caption || '',
              layout: b.layout || 'full',
              embedType: 'upload'
            };
          })
        );
        this.triggerAutosave();
      },
      error: (err) => {
        this.clearUploadingPreview(blockId);
        this.toast.error('Upload failed', formatDocsErrorMessage(err, 'Failed to upload video'));
      }
    });
  }

  onDockVideoSelected(event: Event): void {
    const focusedId = this.focusedBlockId();
    if (!focusedId) return;
    this.onVideoFileSelected(focusedId, event);
  }

  triggerImageUpload(): void {
    const newBlock: DocBlock = {
      id: this.uid(),
      type: 'image',
      url: '',
      caption: '',
      alt: '',
      layout: 'full'
    };
    this.blocks.update(list => [...list, newBlock]);
    this.focusedBlockId.set(newBlock.id);
  }

  triggerVideoInsert(): void {
    const newBlock: DocBlock = {
      id: this.uid(),
      type: 'video',
      url: '',
      caption: '',
      layout: 'full'
    };
    this.blocks.update(list => [...list, newBlock]);
    this.focusedBlockId.set(newBlock.id);
    this.openEmbedInput(newBlock.id);
  }

  onPlusMediaSelected(anchorBlockId: string, mediaType: 'image' | 'video', event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files[0]) return;

    const caret = this.lastCaret();
    const inserted = this.insertComponentAtCaret(
      () => this.createEmptyBlockOfType(mediaType),
      anchorBlockId,
      caret
    );
    this.focusedBlockId.set(inserted.id);

    if (mediaType === 'image') {
      this.onImageFileSelected(inserted.id, event);
    } else {
      this.onVideoFileSelected(inserted.id, event);
    }
  }

  openSectionLibrary(anchorBlockId: string): void {
    this.sectionLibraryCaretSnapshot = this.lastCaret();
    this.sectionLibraryTargetBlockId = anchorBlockId;
    this.isMenuOpen.set(false);
    this.closePlusMenuImmediately();
    this.showTemplateLibrary.set(true);
  }

  onSectionTemplatePicked(tpl: ToolTemplateDefinition): void {
    this.showTemplateLibrary.set(false);
    const section = tpl.build(() => this.uid());
    const anchorId = this.sectionLibraryTargetBlockId || this.plusAnchorBlockId();
    this.insertComponentAtCaret(
      () => ({
        id: this.uid(),
        type: 'tool_section',
        toolSection: section
      }),
      anchorId,
      this.sectionLibraryCaretSnapshot
    );
    this.sectionLibraryTargetBlockId = null;
    this.sectionLibraryCaretSnapshot = null;
  }

  openPlusEmbedInput(anchorBlockId: string): void {
    this.embedCaretSnapshot = this.lastCaret();
    const anchor = this.blocks().find(b => b.id === (this.embedCaretSnapshot?.blockId || anchorBlockId));
    const replaceEmptyParagraph = !!(anchor && anchor.type === 'paragraph' && (!anchor.text || !anchor.text.trim()));
    this.openEmbedInput(anchor?.id || anchorBlockId, !replaceEmptyParagraph);
  }

  openEmbedInput(blockId: string, insertAfter = false): void {
    this.embedTargetBlockId = blockId;
    this.embedInsertAfter = insertAfter;
    this.embedUrl.set('');
    this.closePlusMenuImmediately();
    this.showEmbedModal.set(true);
  }

  confirmEmbedVideo(): void {
    const url = this.embedUrl().trim();
    if (!url) return;

    let embedType: 'youtube' | 'vimeo' = 'youtube';
    if (url.includes('vimeo.com')) {
      embedType = 'vimeo';
    } else if (!url.includes('youtube.com') && !url.includes('youtu.be')) {
      this.toast.error('Only YouTube and Vimeo video URLs are supported');
      return;
    }

    if (this.embedTargetBlockId) {
      if (this.embedInsertAfter) {
        const inserted = this.insertComponentAtCaret(
          () => ({
            id: this.uid(),
            type: 'video',
            url,
            embedType,
            layout: 'full',
            caption: ''
          }),
          this.embedTargetBlockId,
          this.embedCaretSnapshot
        );
        this.focusedBlockId.set(inserted.id);
      } else {
        this.blocks.update(list =>
          list.map(b => {
            if (b.id !== this.embedTargetBlockId) return b;
            return {
              ...b,
              type: 'video',
              url: url,
              embedType: embedType,
              layout: 'full',
              caption: ''
            };
          })
        );
      }
      this.triggerAutosave();
    }
    this.embedCaretSnapshot = null;
    this.embedInsertAfter = false;
    this.showEmbedModal.set(false);
  }

  // Shortcuts & Action Palette modal triggers
  openShortcutsModal(): void {
    this.isMenuOpen.set(false);
    this.shortcutsSearchQuery.set('');
    this.showShortcutsModal.set(true);
  }

  openActionPalette(): void {
    this.isMenuOpen.set(false);
    this.actionPaletteQuery.set('');
    this.actionPaletteIndex.set(0);
    this.showActionPalette.set(true);
  }

  onActionPaletteKeyDown(event: KeyboardEvent): void {
    const items = this.filteredActionPaletteItems();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.actionPaletteIndex.update(i => (i + 1) % items.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.actionPaletteIndex.update(i => (i - 1 + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const item = items[this.actionPaletteIndex()];
      if (item) item.action();
    } else if (event.key === 'Escape') {
      this.showActionPalette.set(false);
    }
  }

  insertBlockAtCursor(type: DocBlockType): void {
    let newBlock: DocBlock = {
      id: this.uid(),
      type: type,
      text: '',
      items: type === 'bullet_list' || type === 'numbered_list' ? [''] : undefined,
      codeLanguage: type === 'code' ? 'auto' : undefined,
      calloutType: type === 'callout' ? 'info' : undefined,
      tableData: type === 'table' ? {
        headerRow: true,
        rows: [['', '', ''], ['', '', ''], ['', '', '']],
        alignments: ['left', 'left', 'left']
      } : undefined
    };

    const currentBlocks = this.blocks();
    const focusedId = this.focusedBlockId();
    const targetIdx = focusedId ? currentBlocks.findIndex(b => b.id === focusedId) : -1;

    if (targetIdx >= 0) {
      const current = currentBlocks[targetIdx];
      if (current.type === 'paragraph' && (!current.text || !current.text.trim())) {
        this.blocks.update(list => {
          const copy = [...list];
          copy[targetIdx] = newBlock;
          return copy;
        });
      } else {
        this.blocks.update(list => {
          const copy = [...list];
          copy.splice(targetIdx + 1, 0, newBlock);
          return copy;
        });
      }
    } else {
      this.blocks.update(list => [...list, newBlock]);
    }

    this.focusedBlockId.set(newBlock.id);
    this.triggerAutosave();
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent): void {
    this.isShiftPointerDown = !!event.shiftKey;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    this.isShiftPointerDown = false;
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const blockEl = target.closest?.('.docs-editor-block');
    const sideToolbar = target.closest?.('.docs-editor-block__side-toolbar');
    const rightSidebar = target.closest?.('.docs-editor__right-sidebar');
    const modal = target.closest?.('.docs-modal__box');
    const isOutsideEditorSelection = !blockEl && !sideToolbar && !rightSidebar && !modal;

    if (this.openCodeLangBlockId() && !target.closest?.('.docs-editor__code-lang-dropdown')) {
      this.closeCodeLanguageMenu(false);
    }

    if (isOutsideEditorSelection && (this.selectedBlockId() || this.selectedBlockIds().length > 0)) {
      const curSel = this.selectedElementBlockSnapshot();
      if (curSel) {
        this.lastElementBlockSnapshot.set(curSel);
      }
      this.selectedBlockId.set(null);
      this.selectedBlockIds.set([]);
      if (!this.hasTextSelection() && this.activeRightSidebar() === 'element') {
        this.triggerRightSidebarClose(false);
      }
    }

    if (isOutsideEditorSelection && this.activeRightSidebar() === 'selection') {
      this.dismissSelectionToolbar();
    }
  }

  // Comprehensive keyboard shortcut handler
  @HostListener('window:keydown', ['$event'])
  handleGlobalShortcuts(event: KeyboardEvent): void {
    const isCtrl = event.ctrlKey || event.metaKey;

    // Safety: NEVER intercept core browser shortcuts
    if (isCtrl && ['t', 'w', 'r', 'l'].includes(event.key.toLowerCase())) {
      return;
    }
    if (isCtrl && event.shiftKey && event.key.toLowerCase() === 'i') {
      return;
    }

    // Escape closes any open modal / popup
    if (event.key === 'Escape') {
      if (this.showShortcutsModal()) { this.showShortcutsModal.set(false); return; }
      if (this.showActionPalette()) { this.showActionPalette.set(false); return; }
      if (this.showEmbedModal()) { this.showEmbedModal.set(false); return; }
      if (this.showDeleteModal()) { this.showDeleteModal.set(false); return; }
      if (this.showLinkPrompt()) { this.showLinkPrompt.set(false); return; }
      if (this.showFontMenu()) { this.closeFontMenu(); return; }
      if (this.croppingBlockId()) { this.discardImageCrop(); return; }
      if (this.showAltTextModal()) { this.showAltTextModal.set(false); return; }
      if (this.showPosterModal()) { this.showPosterModal.set(false); return; }
      if (this.showTablePickerModal()) { this.showTablePickerModal.set(false); return; }
      if (this.activePlusBlockId()) { this.closePlusMenuImmediately(); return; }
      if (this.openCodeLangBlockId()) { this.closeCodeLanguageMenu(true); return; }
      if (this.isMenuOpen()) { this.isMenuOpen.set(false); return; }
      if (this.selectedBlockId() || this.selectedBlockIds().length > 0) {
        const selId = this.selectedBlockId() || this.selectedBlockIds()[0];
        const idx = this.blocks().findIndex(b => b.id === selId);
        const curSel = this.selectedElementBlockSnapshot();
        if (curSel) {
          this.lastElementBlockSnapshot.set(curSel);
        }
        this.selectedBlockId.set(null);
        this.selectedBlockIds.set([]);
        this.triggerRightSidebarClose(false);
        this.focusNearestTextBlock(idx >= 0 ? idx : 0);
        return;
      }
      if (this.activeRightSidebar() || this.activeSelectionToolbar()) {
        this.dismissSelectionToolbar();
        return;
      }
      if (this.outlineOpen() && !this.isOutlineClosing()) {
        this.closeOutline();
        return;
      }
      return;
    }

    // Enter confirms active image crop when focus is not inside a text field
    if (event.key === 'Enter' && this.croppingBlockId() && !this.isFocusedInInput()) {
      event.preventDefault();
      this.saveImageCrop();
      return;
    }

    // Delete / Backspace when a non-text block is selected
    if ((event.key === 'Delete' || event.key === 'Backspace') && !this.isFocusedInInput()) {
      if (this.selectedBlockId() || this.selectedBlockIds().length > 0) {
        event.preventDefault();
        this.deleteSelectedBlocks();
        return;
      }
    }

    // Fast operations: Alt+ArrowUp / Alt+ArrowDown move active or selected block
    if (event.altKey && !isCtrl && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      const activeId = this.selectedBlockId() || this.selectedBlockIds()[0] || this.focusedBlockId();
      if (activeId) {
        event.preventDefault();
        if (event.key === 'ArrowUp') {
          this.moveBlockUp(activeId);
        } else {
          this.moveBlockDown(activeId);
        }
        return;
      }
    }

    // Fast operations: Duplicate block via Ctrl+Shift+D / Cmd+Shift+D
    if (isCtrl && event.shiftKey && event.key.toLowerCase() === 'd') {
      const activeId = this.selectedBlockId() || this.selectedBlockIds()[0] || this.focusedBlockId();
      if (activeId) {
        event.preventDefault();
        this.duplicateBlock(activeId);
        return;
      }
    }

    // Ctrl+S: Save Draft
    if (isCtrl && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.triggerImmediateSave();
      return;
    }

    // Ctrl+F: Find & Replace
    if (isCtrl && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      this.openFindModal();
      return;
    }

    // Ctrl+Shift+P: Toggle Edit / Preview
    if (isCtrl && event.shiftKey && event.key.toLowerCase() === 'p') {
      event.preventDefault();
      this.setMode(this.mode() === 'edit' ? 'preview' : 'edit');
      return;
    }

    // Undo: Ctrl+Z / Cmd+Z (or Cmd+Shift+Z for Redo)
    if (isCtrl && !event.altKey && event.key.toLowerCase() === 'z') {
      if (event.shiftKey) {
        if (this.redoStack.length > 0) {
          event.preventDefault();
          this.redo();
        }
      } else if (this.undoStack.length > 0) {
        event.preventDefault();
        this.undo();
      }
      return;
    }

    // Redo: Ctrl+Y / Cmd+Y
    if (isCtrl && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'y') {
      if (this.redoStack.length > 0) {
        event.preventDefault();
        this.redo();
      }
      return;
    }

    // Ctrl+Shift+K: Command Palette
    if (isCtrl && event.shiftKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.openActionPalette();
      return;
    }

    // Ctrl+/ or ?: Keyboard Shortcuts
    if ((isCtrl && event.key === '/') || (event.key === '?' && !this.isFocusedInInput())) {
      event.preventDefault();
      this.openShortcutsModal();
      return;
    }

    // Format shortcuts: Ctrl+B, Ctrl+I, Ctrl+E, Ctrl+K
    if (isCtrl && !event.shiftKey && !event.altKey) {
      const k = event.key.toLowerCase();
      if (k === 'b') {
        event.preventDefault();
        this.applyFormat('bold');
        return;
      } else if (k === 'i') {
        event.preventDefault();
        this.applyFormat('italic');
        return;
      } else if (k === 'e') {
        event.preventDefault();
        this.applyFormat('code');
        return;
      } else if (k === 'k') {
        event.preventDefault();
        this.toggleLinkPrompt();
        return;
      }
    }

    // Block conversion shortcuts: Ctrl+Alt+1..3, Ctrl+Alt+0
    if (isCtrl && event.altKey) {
      if (event.key === '1') {
        event.preventDefault();
        this.convertActiveBlock('heading1');
        return;
      } else if (event.key === '2') {
        event.preventDefault();
        this.convertActiveBlock('heading2');
        return;
      } else if (event.key === '3') {
        event.preventDefault();
        this.convertActiveBlock('heading3');
        return;
      } else if (event.key === '0') {
        event.preventDefault();
        this.convertActiveBlock('paragraph');
        return;
      } else if (event.key.toLowerCase() === 'i') {
        event.preventDefault();
        this.triggerImageUpload();
        return;
      } else if (event.key.toLowerCase() === 'v') {
        event.preventDefault();
        this.triggerVideoInsert();
        return;
      }
    }

    // List & Quote block shortcuts: Ctrl+Shift+7, Ctrl+Shift+8, Ctrl+Shift+Q, Ctrl+Shift+C
    if (isCtrl && event.shiftKey) {
      if (event.key === '7' || event.key === '&') {
        event.preventDefault();
        this.convertActiveBlock('numbered_list');
        return;
      } else if (event.key === '8' || event.key === '*') {
        event.preventDefault();
        this.convertActiveBlock('bullet_list');
        return;
      } else if (event.key.toLowerCase() === 'q') {
        event.preventDefault();
        this.convertActiveBlock('quote');
        return;
      } else if (event.key.toLowerCase() === 'c') {
        event.preventDefault();
        this.convertActiveBlock('code');
        return;
      }
    }

    // Whole-block clipboard keyboard shortcuts when not editing input text or selecting text
    if (isCtrl && !event.shiftKey && !event.altKey && !this.isFocusedInInput() && !this.hasActiveTextSelection(event.target)) {
      const k = event.key.toLowerCase();
      if (k === 'c' && (this.selectedBlockIds().length > 0 || this.selectedBlockId() || this.focusedBlockId())) {
        event.preventDefault();
        this.copySelectedBlocks(true);
        return;
      } else if (k === 'x' && (this.selectedBlockIds().length > 0 || this.selectedBlockId())) {
        event.preventDefault();
        this.cutSelectedBlocks();
        return;
      } else if (k === 'v' && this.clipboardBlocks.length > 0) {
        event.preventDefault();
        this.pasteClipboardBlocks();
        return;
      }
    }
  }

  private isInputElementNode(node: unknown): node is HTMLInputElement | HTMLTextAreaElement {
    return (
      (typeof HTMLInputElement !== 'undefined' && node instanceof HTMLInputElement) ||
      (typeof HTMLTextAreaElement !== 'undefined' && node instanceof HTMLTextAreaElement)
    );
  }

  private hasActiveTextSelection(target?: EventTarget | null): boolean {
    if (this.isInputElementNode(target)) {
      return (target.selectionStart ?? 0) !== (target.selectionEnd ?? 0);
    }
    if (typeof document !== 'undefined') {
      const active = document.activeElement;
      if (this.isInputElementNode(active) && (active.selectionStart ?? 0) !== (active.selectionEnd ?? 0)) {
        return true;
      }
    }
    if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().length > 0) {
        return true;
      }
    }
    return false;
  }

  private isFocusedInInput(): boolean {
    if (typeof document === 'undefined') return false;
    const active = document.activeElement;
    return this.isInputElementNode(active) || Boolean((active as HTMLElement | null)?.isContentEditable);
  }

  triggerAutosave(): void {
    if (this.saveState() !== 'saving') {
      this.saveState.set('dirty');
    }

    const now = Date.now();
    if (this.firstUnsavedChangeTimestamp === null) {
      this.firstUnsavedChangeTimestamp = now;
      this.clearAutosaveMaxIntervalTimer();
      this.autosaveMaxIntervalTimer = setTimeout(() => {
        this.flushAutosave();
      }, AUTOSAVE_MAX_INTERVAL_MS);
    } else if (now - this.firstUnsavedChangeTimestamp >= AUTOSAVE_MAX_INTERVAL_MS) {
      this.flushAutosave();
      return;
    }

    this.clearAutosaveDebounceTimer();
    this.autosaveDebounceTimer = setTimeout(() => {
      this.flushAutosave();
    }, AUTOSAVE_DEBOUNCE_MS);
  }

  triggerImmediateSave(): void {
    this.flushAutosave();
  }

  private flushAutosave(): void {
    this.clearAutosaveDebounceTimer();
    this.clearAutosaveMaxIntervalTimer();
    this.firstUnsavedChangeTimestamp = null;
    this.performSave();
  }

  private clearAutosaveDebounceTimer(): void {
    if (this.autosaveDebounceTimer) {
      clearTimeout(this.autosaveDebounceTimer);
      this.autosaveDebounceTimer = null;
    }
  }

  private clearAutosaveMaxIntervalTimer(): void {
    if (this.autosaveMaxIntervalTimer) {
      clearTimeout(this.autosaveMaxIntervalTimer);
      this.autosaveMaxIntervalTimer = null;
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearMinIndicatorTimer(): void {
    if (this.minIndicatorTimer) {
      clearTimeout(this.minIndicatorTimer);
      this.minIndicatorTimer = null;
    }
  }

  private performSave(): void {
    // If offline: save to local storage and show offline state
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.saveOffline();
      return;
    }

    // If a save is already in-flight, mark pending and do not fire overlapping request
    if (this.isSaveInFlight) {
      this.hasPendingSaveWhileInFlight = true;
      return;
    }

    // If draft docId has not yet been created, ensure draft created first
    if (!this.docId()) {
      if (this.isCreatingDraft) {
        this.hasPendingSaveWhileInFlight = true;
        return;
      }
      this.isSaveInFlight = true;
      this.saveState.set('saving');
      const saveStartTime = Date.now();

      this.ensureDraftCreated().subscribe({
        next: (id) => {
          this.executeSaveBlocks(id, saveStartTime);
        },
        error: (err) => {
          this.handleSaveError(err, saveStartTime);
        }
      });
      return;
    }

    this.isSaveInFlight = true;
    this.saveState.set('saving');
    const saveStartTime = Date.now();
    this.executeSaveBlocks(this.docId(), saveStartTime);
  }

  private executeSaveBlocks(docId: string, saveStartTime: number): void {
    this.docService.saveBlocks(docId, {
      title: this.title(),
      blocks: this.blocks(),
      version: this.version()
    }).subscribe({
      next: (updated) => {
        this.retryAttempt = 0;
        this.clearRetryTimer();
        this.clearOfflineBackup(docId);
        if (updated.version) {
          this.version.set(updated.version);
        } else {
          this.version.update(v => v + 1);
        }

        // Guarantee minimum display duration (300ms) for "Saving…" indicator
        const elapsed = Date.now() - saveStartTime;
        const delay = Math.max(0, AUTOSAVE_MIN_INDICATOR_MS - elapsed);

        this.clearMinIndicatorTimer();
        this.minIndicatorTimer = setTimeout(() => {
          this.isSaveInFlight = false;
          if (this.hasPendingSaveWhileInFlight) {
            this.hasPendingSaveWhileInFlight = false;
            this.performSave();
          } else {
            this.saveState.set('saved');
          }
        }, delay);
      },
      error: (err) => {
        this.handleSaveError(err, saveStartTime);
      }
    });
  }

  private handleSaveError(err: any, saveStartTime: number): void {
    const elapsed = Date.now() - saveStartTime;
    const delay = Math.max(0, AUTOSAVE_MIN_INDICATOR_MS - elapsed);

    this.clearMinIndicatorTimer();
    this.minIndicatorTimer = setTimeout(() => {
      this.isSaveInFlight = false;

      // 409 Conflict check: do not retry automatically!
      if (err?.status === 409) {
        this.hasPendingSaveWhileInFlight = false;
        this.saveState.set('error');
        this.toast.error('Conflict: This story was modified elsewhere. Please refresh.');
        return;
      }

      // Retry up to 3 times with exponential backoff [1s, 2s, 4s]
      if (this.retryAttempt < RETRY_BACKOFF_STEPS.length) {
        const backoffMs = RETRY_BACKOFF_STEPS[this.retryAttempt];
        this.retryAttempt++;
        this.clearRetryTimer();
        this.retryTimer = setTimeout(() => {
          this.performSave();
        }, backoffMs);
      } else {
        this.hasPendingSaveWhileInFlight = false;
        this.retryAttempt = 0;
        this.saveState.set('error');
      }
    }, delay);
  }

  private getOfflineKey(docId?: string): string {
    return `acklet_docs_offline_${docId || 'draft'}`;
  }

  private hasOfflineBackup(docId?: string): boolean {
    if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') return false;
    return !!localStorage.getItem(this.getOfflineKey(docId));
  }

  private saveOffline(): void {
    if (typeof localStorage === 'undefined' || typeof localStorage.setItem !== 'function') return;
    try {
      const payload = JSON.stringify({
        title: this.title(),
        blocks: this.blocks(),
        version: this.version(),
        savedAt: Date.now()
      });
      localStorage.setItem(this.getOfflineKey(this.docId()), payload);
      this.saveState.set('offline');
    } catch {
      // ignore
    }
  }

  private clearOfflineBackup(docId?: string): void {
    if (typeof localStorage === 'undefined' || typeof localStorage.removeItem !== 'function') return;
    try {
      localStorage.removeItem(this.getOfflineKey(docId));
    } catch {
      // ignore
    }
  }

  private syncOfflineChanges(): void {
    this.triggerImmediateSave();
  }

  goToPublish(): void {
    if (this.isPreparingPublish()) return;
    const id = this.docId();

    const saveAndNavigate = (targetId: string) => {
      this.clearAutosaveDebounceTimer();
      this.clearAutosaveMaxIntervalTimer();
      this.saveState.set('saving');
      this.isPreparingPublish.set(true);

      const saveObs = this.docService.saveBlocks(targetId, {
        title: this.title(),
        blocks: this.blocks(),
        version: this.version(),
      });

      if (!saveObs || typeof saveObs.subscribe !== 'function') {
        this.isPreparingPublish.set(false);
        this.saveState.set('saved');
        this.router.navigate(['/write', targetId, 'publish']);
        return;
      }

      saveObs.subscribe({
        next: (updated) => {
          this.isPreparingPublish.set(false);
          this.clearOfflineBackup(targetId);
          if (updated?.version) {
            this.version.set(updated.version);
          } else {
            this.version.update((v) => v + 1);
          }
          this.saveState.set('saved');
          this.router.navigate(['/write', targetId, 'publish']);
        },
        error: (err) => {
          this.isPreparingPublish.set(false);
          this.saveState.set('error');
          this.toast.error(
            'Could not save changes',
            formatDocsErrorMessage(err, 'Save your latest edits before opening Publish.'),
          );
        },
      });
    };

    if (!id) {
      this.isPreparingPublish.set(true);
      this.ensureDraftCreated().subscribe({
        next: (createdId) => saveAndNavigate(createdId),
        error: (err) => {
          this.isPreparingPublish.set(false);
          this.toast.error(
            'Could not create draft',
            formatDocsErrorMessage(err, 'Unable to prepare story for publishing.'),
          );
        },
      });
      return;
    }

    if (this.saveState() === 'dirty' || this.saveState() === 'error') {
      saveAndNavigate(id);
      return;
    }

    this.router.navigate(['/write', id, 'publish']);
  }

  toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.isMenuOpen.set(!this.isMenuOpen());
  }

  duplicateStory(): void {
    this.isMenuOpen.set(false);
    this.docService.duplicateDocument(this.docId()).subscribe({
      next: (copy) => {
        this.toast.success('Story duplicated successfully');
        this.router.navigate(['/write', copy.id]);
      },
      error: () => {
        this.toast.error('Failed to duplicate story');
      }
    });
  }

  promptDelete(): void {
    this.isMenuOpen.set(false);
    this.showDeleteModal.set(true);
  }

  executeDelete(): void {
    this.docService.deleteDocument(this.docId()).subscribe({
      next: () => {
        this.toast.success('Story deleted');
        this.router.navigate(['/stories']);
      },
      error: () => {
        this.toast.error('Failed to delete story');
      }
    });
  }

  onNavigateBack(event: MouseEvent): void {
    // Return to stories
  }

  // ── Text Selection & Right Inspector Sidebar ────────────
  openSelectionToolbar(pos: { x: number; y: number; placement: 'top' | 'bottom' }): void {
    if (this.selectionToolbarCloseTimer) {
      clearTimeout(this.selectionToolbarCloseTimer);
      this.selectionToolbarCloseTimer = null;
    }
    this.hasTextSelection.set(true);
    this.isSelectionToolbarClosing.set(false);
    this.selectionToolbarPos.set(pos);
    this.activeSelectionToolbar.set(pos);
    this.activeRightSidebar.set('selection');
    this.updateRightSidebarEdge();
  }

  private triggerRightSidebarClose(immediate = false): void {
    if (immediate) {
      if (this.selectionToolbarCloseTimer) {
        clearTimeout(this.selectionToolbarCloseTimer);
        this.selectionToolbarCloseTimer = null;
      }
      this.isSelectionToolbarClosing.set(false);
      this.activeSelectionToolbar.set(null);
      this.activeRightSidebar.set(null);
      this.lastElementBlockSnapshot.set(null);
      return;
    }

    if ((this.activeSelectionToolbar() || this.activeRightSidebar()) && !this.isSelectionToolbarClosing()) {
      this.isSelectionToolbarClosing.set(true);
      if (this.selectionToolbarCloseTimer) {
        clearTimeout(this.selectionToolbarCloseTimer);
      }
      this.selectionToolbarCloseTimer = setTimeout(() => {
        this.activeSelectionToolbar.set(null);
        this.activeRightSidebar.set(null);
        this.activeSelectionRange.set(null);
        this.lastElementBlockSnapshot.set(null);
        this.isSelectionToolbarClosing.set(false);
        this.selectionToolbarCloseTimer = null;
      }, 500);
    }
  }

  dismissSelectionToolbar(immediate = false): void {
    this.hasTextSelection.set(false);
    this.selectionToolbarPos.set(null);
    this.selectedRange = null;
    this.activeSelectionRange.set(null);
    this.showLinkPrompt.set(false);
    this.closeFontMenu(true);

    if (this.activeRightSidebar() === 'element' && (this.selectedBlockId() || this.selectedBlockIds().length > 0)) {
      this.activeSelectionToolbar.set(null);
      return;
    }

    if (this.activeSelectionToolbar() || this.activeRightSidebar()) {
      this.triggerRightSidebarClose(immediate);
    }
  }

  closeRightSidebar(immediate = false): void {
    this.discardImageCrop();
    this.hasTextSelection.set(false);
    this.selectionToolbarPos.set(null);
    this.selectedRange = null;
    this.activeSelectionRange.set(null);
    this.showLinkPrompt.set(false);
    this.closeFontMenu(true);

    const curSel = this.selectedElementBlockSnapshot();
    if (curSel) {
      this.lastElementBlockSnapshot.set(curSel);
    }
    this.selectedBlockId.set(null);
    this.selectedBlockIds.set([]);
    this.triggerRightSidebarClose(immediate);
  }

  onRightSidebarMouseDown(event: MouseEvent): void {
    const tag = (event.target as HTMLElement)?.tagName?.toLowerCase();
    if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
      event.preventDefault();
    }
  }

  onSelectionToolbarAnimationEnd(event?: AnimationEvent): void {
    if (event?.target && event?.currentTarget && event.target !== event.currentTarget) {
      return;
    }
    if (this.isSelectionToolbarClosing()) {
      if (this.selectionToolbarCloseTimer) {
        clearTimeout(this.selectionToolbarCloseTimer);
        this.selectionToolbarCloseTimer = null;
      }
      this.activeSelectionToolbar.set(null);
      this.activeRightSidebar.set(null);
      this.lastElementBlockSnapshot.set(null);
      this.isSelectionToolbarClosing.set(false);
    }
  }

  onTextSelect(event: Event, blockId: string): void {
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    if (!target) return;
    const start = target.selectionStart ?? 0;
    const end = target.selectionEnd ?? 0;
    if (start !== end) {
      const range = { start, end, blockId };
      this.selectedRange = range;
      this.activeSelectionRange.set(range);
      this.hasTextSelection.set(true);

      const rect = target.getBoundingClientRect();
      const toolbarWidth = 380;
      const toolbarHeight = 40;
      const placement: 'top' | 'bottom' = rect.top < 64 ? 'bottom' : 'top';
      const winWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const winHeight = typeof window !== 'undefined' ? window.innerHeight : 768;
      const y = placement === 'top'
        ? Math.max(16, rect.top - toolbarHeight - 8)
        : Math.min(winHeight - toolbarHeight - 16, rect.bottom + 8);
      const x = Math.max(16, Math.min(winWidth - toolbarWidth - 16, rect.left + (rect.width / 2) - (toolbarWidth / 2)));
      this.openSelectionToolbar({ x, y, placement });
    } else {
      this.dismissSelectionToolbar();
    }
  }

  isSelectionFormatActive(fmt: BlockTextFormat['type']): boolean {
    const sel = this.activeSelectionRange() || this.selectedRange;
    if (!sel) return false;
    const block = this.blocks().find(b => b.id === sel.blockId);
    if (!block?.formats?.length) return false;
    return block.formats.some(f => f.type === fmt && f.start < sel.end && f.end > sel.start);
  }

  isSelectionBlockType(type: DocBlockType): boolean {
    const sel = this.activeSelectionRange() || this.selectedRange;
    const blockId = sel?.blockId || this.focusedBlockId();
    if (!blockId) return false;
    const block = this.blocks().find(b => b.id === blockId);
    return block?.type === type;
  }

  private resolveSelectionBlockId(): string | null {
    const sel = this.activeSelectionRange() || this.selectedRange;
    return sel?.blockId || this.focusedBlockId() || null;
  }

  canCustomizeSelectionFont(): boolean {
    const blockId = this.resolveSelectionBlockId();
    if (!blockId) return false;
    const block = this.blocks().find(b => b.id === blockId);
    return !!block && block.type !== 'code';
  }

  selectedBlockFont(): DocBlockFontFamily {
    const blockId = this.resolveSelectionBlockId();
    if (!blockId) return 'default';
    const block = this.blocks().find(b => b.id === blockId);
    return block?.fontFamily || 'default';
  }

  selectedBlockFontOption(): DocBlockFontOption {
    const current = this.selectedBlockFont();
    return this.fontStyleOptions.find(o => o.value === current) || this.fontStyleOptions[0];
  }

  toggleFontMenu(): void {
    if (this.showFontMenu()) {
      this.closeFontMenu();
      return;
    }
    if (this.fontMenuCloseTimer) {
      clearTimeout(this.fontMenuCloseTimer);
      this.fontMenuCloseTimer = null;
    }
    this.isFontMenuClosing.set(false);
    this.showFontMenu.set(true);
  }

  closeFontMenu(immediate = false): void {
    if (this.fontMenuCloseTimer) {
      clearTimeout(this.fontMenuCloseTimer);
      this.fontMenuCloseTimer = null;
    }
    if (immediate) {
      this.showFontMenu.set(false);
      this.isFontMenuClosing.set(false);
      return;
    }
    if (!this.showFontMenu() || this.isFontMenuClosing()) return;
    this.isFontMenuClosing.set(true);
    this.fontMenuCloseTimer = setTimeout(() => {
      this.fontMenuCloseTimer = null;
      this.showFontMenu.set(false);
      this.isFontMenuClosing.set(false);
    }, 165);
  }

  applySelectedBlockFont(font: DocBlockFontFamily): void {
    const blockId = this.resolveSelectionBlockId();
    if (!blockId) return;
    const block = this.blocks().find(b => b.id === blockId);
    if (!block || block.type === 'code') return;

    const normalized = font === 'default' ? undefined : font;
    if (block.fontFamily !== normalized) {
      this.pushHistorySnapshot();
      this.blocks.update(list =>
        list.map(b => (b.id === blockId ? { ...b, fontFamily: normalized } : b))
      );
      this.onBlockContentChange();
    }
    this.closeFontMenu();
  }

  applyFormat(fmt: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'code' | 'highlight'): void {
    let sel = this.selectedRange || this.activeSelectionRange();
    if (!sel && typeof document !== 'undefined') {
      const active = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
      const blkId = active?.closest?.('.docs-editor-block')?.getAttribute?.('data-block-id') || this.focusedBlockId();
      if (active && blkId && typeof active.selectionStart === 'number' && typeof active.selectionEnd === 'number' && active.selectionStart !== active.selectionEnd) {
        sel = { blockId: blkId, start: active.selectionStart, end: active.selectionEnd };
      }
    }
    if (!sel) return;
    const { blockId } = sel;
    const block = this.blocks().find(b => b.id === blockId);
    if (!block || !block.text) return;

    const start = Math.max(0, Math.min(sel.start, block.text.length));
    const end = Math.max(start, Math.min(sel.end, block.text.length));
    if (start === end) return;

    this.pushHistorySnapshot();
    const existing = block.formats || [];
    const hasOverlap = existing.some(f => f.type === fmt && f.start < end && f.end > start);
    let nextFormats: BlockTextFormat[];

    if (hasOverlap) {
      // Remove/split overlapping spans of fmt so clicking an active style turns it off cleanly
      nextFormats = [];
      for (const f of existing) {
        if (f.type !== fmt || f.end <= start || f.start >= end) {
          nextFormats.push(f);
        } else {
          if (f.start < start) nextFormats.push({ ...f, end: start });
          if (f.end > end) nextFormats.push({ ...f, start: end });
        }
      }
    } else {
      nextFormats = [...existing, { start, end, type: fmt }];
    }

    this.blocks.update(list =>
      list.map(b => (b.id === blockId ? { ...b, formats: nextFormats } : b))
    );

    this.onBlockContentChange();
    this.dismissSelectionToolbar();
  }

  convertSelectedBlock(type: DocBlockType): void {
    const sel = this.activeSelectionRange() || this.selectedRange;
    const blockId = sel?.blockId || this.focusedBlockId();
    if (!blockId) return;

    const list = this.blocks();
    const idx = list.findIndex(b => b.id === blockId);
    const block = idx >= 0 ? list[idx] : undefined;
    if (!block) return;

    // Split multi-line text blocks at the selected line(s) so surrounding lines keep their own format
    if (
      sel &&
      block.text &&
      (block.type === 'paragraph' ||
        block.type === 'heading1' ||
        block.type === 'heading2' ||
        block.type === 'heading3' ||
        block.type === 'quote' ||
        block.type === 'callout')
    ) {
      const raw = block.text;
      const start = Math.max(0, Math.min(sel.start, raw.length));
      const end = Math.max(start, Math.min(sel.end, raw.length));
      const lineStart = start === 0 ? 0 : raw.lastIndexOf('\n', start - 1) + 1;
      const effEnd = end > start && raw[end - 1] === '\n' ? end - 1 : end;
      const nextNl = raw.indexOf('\n', effEnd);
      const lineEnd = nextNl === -1 ? raw.length : nextNl;

      const beforeRaw = raw.slice(0, lineStart);
      const targetText = raw.slice(lineStart, lineEnd);
      const afterRaw = raw.slice(lineEnd);
      const before = beforeRaw.replace(/\n+$/, '');
      const after = afterRaw.replace(/^\n+/, '');
      const leadTrim = afterRaw.length - after.length;

      if (before.length > 0 || after.length > 0) {
        this.pushHistorySnapshot();

        const sliceFormats = (offset: number, len: number): BlockTextFormat[] | undefined => {
          const sliced = block.formats
            ?.filter(f => f.end > offset && f.start < offset + len)
            .map(f => ({
              ...f,
              start: Math.max(0, f.start - offset),
              end: Math.min(len, f.end - offset)
            }))
            .filter(f => f.end > f.start);
          return sliced && sliced.length > 0 ? sliced : undefined;
        };

        const isListTarget = type === 'bullet_list' || type === 'numbered_list';
        const targetId = before.length === 0 ? block.id : this.uid();
        const convertedBlock: DocBlock = {
          id: targetId,
          type,
          text: isListTarget ? '' : targetText,
          fontFamily: type === 'code' ? undefined : block.fontFamily,
          items: isListTarget ? targetText.split('\n') : undefined,
          itemLevels: isListTarget ? targetText.split('\n').map(() => 0) : undefined,
          calloutType: type === 'callout' ? 'info' : undefined,
          codeLanguage: type === 'code' ? 'auto' : undefined,
          formats: isListTarget ? undefined : sliceFormats(lineStart, targetText.length)
        };

        const replacement: DocBlock[] = [];
        if (before.length > 0) {
          replacement.push({
            ...block,
            text: before,
            formats: sliceFormats(0, before.length)
          });
        }
        replacement.push(convertedBlock);
        if (after.length > 0) {
          replacement.push({
            id: this.uid(),
            type: block.type,
            text: after,
            fontFamily: block.fontFamily,
            formats: sliceFormats(lineEnd + leadTrim, after.length)
          });
        }

        const nextList = [...list];
        nextList.splice(idx, 1, ...replacement);
        this.blocks.set(nextList);
        this.focusedBlockId.set(targetId);
        this.lastCaret.set({ blockId: targetId, start: convertedBlock.text?.length ?? 0, end: convertedBlock.text?.length ?? 0 });
        this.triggerAutosave();
        this.dismissSelectionToolbar();
        if (!isListTarget) {
          this.focusEditableBlockEdge(targetId, 'end');
        }
        return;
      }
    }

    this.convertBlock(blockId, type);
    this.focusedBlockId.set(blockId);
    this.dismissSelectionToolbar();
  }

  toggleLinkPrompt(): void {
    this.showLinkPrompt.set(!this.showLinkPrompt());
  }

  applyLink(): void {
    const url = this.linkUrl().trim();
    if (!url.startsWith('https://') && !url.startsWith('mailto:')) {
      this.toast.error('Links must use https:// or mailto: protocol');
      return;
    }
    if (!this.selectedRange) {
      this.showLinkPrompt.set(false);
      return;
    }

    const block = this.blocks().find(b => b.id === this.selectedRange!.blockId);
    if (!block || !block.text) {
      this.showLinkPrompt.set(false);
      return;
    }

    this.pushHistorySnapshot();
    const { start, end } = this.selectedRange;
    const selected = block.text.substring(start, end) || url;
    const linkMarkdown = `[${selected}](${url})`;

    block.text = block.text.substring(0, start) + linkMarkdown + block.text.substring(end);
    this.linkUrl.set('');
    this.showLinkPrompt.set(false);
    this.dismissSelectionToolbar();
    this.triggerAutosave();
  }

  confirmLink(): void {
    this.applyLink();
  }

  // ── Table Block Operations ──────────────────────────────
  onTableCellFocus(blockId: string, rIdx: number, cIdx: number): void {
    this.setFocusedBlock(blockId);
    this.activeTableCell.set({ blockId, rowIdx: rIdx, colIdx: cIdx });
  }

  insertTableRowAbove(blockId: string): void {
    this.pushHistorySnapshot();
    const active = this.activeTableCell();
    const targetRow = (active && active.blockId === blockId) ? active.rowIdx : 0;
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      const tableData = b.tableData || { rows: [['', '']], headerRow: true };
      const colCount = tableData.rows[0]?.length || 2;
      const newRow = new Array(colCount).fill('');
      const rows = [...tableData.rows];
      rows.splice(targetRow, 0, newRow);
      return {
        ...b,
        tableData: {
          ...tableData,
          rows
        }
      };
    }));
    this.onBlockContentChange();
  }

  insertTableRowBelow(blockId: string): void {
    this.pushHistorySnapshot();
    const active = this.activeTableCell();
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      const tableData = b.tableData || { rows: [['', '']], headerRow: true };
      const colCount = tableData.rows[0]?.length || 2;
      const targetRow = (active && active.blockId === blockId) ? active.rowIdx + 1 : tableData.rows.length;
      const newRow = new Array(colCount).fill('');
      const rows = [...tableData.rows];
      rows.splice(targetRow, 0, newRow);
      return {
        ...b,
        tableData: {
          ...tableData,
          rows
        }
      };
    }));
    this.onBlockContentChange();
  }

  addTableRow(blockId: string): void {
    this.insertTableRowBelow(blockId);
  }

  insertTableColumnLeft(blockId: string): void {
    this.pushHistorySnapshot();
    const active = this.activeTableCell();
    const targetCol = (active && active.blockId === blockId) ? active.colIdx : 0;
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      const tableData = b.tableData || { rows: [['', '']], headerRow: true };
      const rows = tableData.rows.map(row => {
        const copy = [...row];
        copy.splice(targetCol, 0, '');
        return copy;
      });
      const alignments = tableData.alignments ? [...tableData.alignments] : new Array(tableData.rows[0]?.length || 2).fill('left');
      alignments.splice(targetCol, 0, 'left');
      return {
        ...b,
        tableData: {
          ...tableData,
          rows,
          alignments
        }
      };
    }));
    this.onBlockContentChange();
  }

  insertTableColumnRight(blockId: string): void {
    this.pushHistorySnapshot();
    const active = this.activeTableCell();
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      const tableData = b.tableData || { rows: [['', '']], headerRow: true };
      const targetCol = (active && active.blockId === blockId) ? active.colIdx + 1 : (tableData.rows[0]?.length || 1);
      const rows = tableData.rows.map(row => {
        const copy = [...row];
        copy.splice(targetCol, 0, '');
        return copy;
      });
      const alignments = tableData.alignments ? [...tableData.alignments] : new Array(tableData.rows[0]?.length || 2).fill('left');
      alignments.splice(targetCol, 0, 'left');
      return {
        ...b,
        tableData: {
          ...tableData,
          rows,
          alignments
        }
      };
    }));
    this.onBlockContentChange();
  }

  addTableColumn(blockId: string): void {
    this.insertTableColumnRight(blockId);
  }

  deleteActiveTableRow(blockId: string): void {
    this.pushHistorySnapshot();
    const active = this.activeTableCell();
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      const tableData = b.tableData;
      if (!tableData || tableData.rows.length <= 1) return b;
      const targetRow = (active && active.blockId === blockId && active.rowIdx < tableData.rows.length) ? active.rowIdx : tableData.rows.length - 1;
      const rows = tableData.rows.filter((_, idx) => idx !== targetRow);
      return {
        ...b,
        tableData: {
          ...tableData,
          rows
        }
      };
    }));
    this.onBlockContentChange();
  }

  deleteTableRow(blockId: string): void {
    this.deleteActiveTableRow(blockId);
  }

  deleteActiveTableColumn(blockId: string): void {
    this.pushHistorySnapshot();
    const active = this.activeTableCell();
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      const tableData = b.tableData;
      if (!tableData || (tableData.rows[0]?.length || 0) <= 1) return b;
      const targetCol = (active && active.blockId === blockId && active.colIdx < (tableData.rows[0]?.length || 0)) ? active.colIdx : (tableData.rows[0].length - 1);
      const rows = tableData.rows.map(row => row.filter((_, idx) => idx !== targetCol));
      const alignments = tableData.alignments ? tableData.alignments.filter((_, idx) => idx !== targetCol) : undefined;
      return {
        ...b,
        tableData: {
          ...tableData,
          rows,
          alignments
        }
      };
    }));
    this.onBlockContentChange();
  }

  deleteTableColumn(blockId: string): void {
    this.deleteActiveTableColumn(blockId);
  }

  toggleTableHeader(blockId: string): void {
    this.pushHistorySnapshot();
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      const tableData = b.tableData || { rows: [['', '']], headerRow: false };
      return {
        ...b,
        tableData: {
          ...tableData,
          headerRow: !tableData.headerRow
        }
      };
    }));
    this.onBlockContentChange();
  }

  cycleTableCellAlignment(blockId: string): void {
    this.pushHistorySnapshot();
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId || !b.tableData) return b;
      const td = b.tableData;
      const colCount = td.rows[0]?.length || 2;
      const alignments = td.alignments ? [...td.alignments] : new Array(colCount).fill('left');
      const activeCol = this.activeTableCell()?.blockId === blockId ? (this.activeTableCell()?.colIdx ?? 0) : 0;
      const currentAlign = alignments[activeCol] || 'left';
      const nextAlign = currentAlign === 'left' ? 'center' : (currentAlign === 'center' ? 'right' : 'left');
      alignments[activeCol] = nextAlign;
      return {
        ...b,
        tableData: {
          ...td,
          alignments
        }
      };
    }));
    this.onBlockContentChange();
  }

  onTableCellKeyDown(event: KeyboardEvent, blockId: string, rIdx: number, cIdx: number): void {
    if (event.key === 'Tab') {
      event.preventDefault();
      const block = this.blocks().find(b => b.id === blockId);
      if (!block || !block.tableData) return;
      const rows = block.tableData.rows;
      const isShift = event.shiftKey;

      let nextR = rIdx;
      let nextC = isShift ? cIdx - 1 : cIdx + 1;

      if (!isShift && nextC >= rows[rIdx].length) {
        nextC = 0;
        nextR++;
      } else if (isShift && nextC < 0) {
        nextR--;
        if (nextR >= 0) {
          nextC = rows[nextR].length - 1;
        }
      }

      if (nextR >= 0 && nextR < rows.length) {
        setTimeout(() => {
          const cells = document.querySelectorAll(`[data-block-id="${blockId}"] .docs-editor__table-cell-input`);
          const targetIndex = nextR * rows[0].length + nextC;
          (cells[targetIndex] as HTMLElement)?.focus();
        }, 10);
      } else if (!isShift && nextR >= rows.length) {
        this.addTableRow(blockId);
        setTimeout(() => {
          const cells = document.querySelectorAll(`[data-block-id="${blockId}"] .docs-editor__table-cell-input`);
          const targetIndex = nextR * rows[0].length + 0;
          (cells[targetIndex] as HTMLElement)?.focus();
        }, 30);
      }
    }
  }

  // ── Checklist Block Operations ──────────────────────────
  onChecklistKeyDown(blockId: string, cIdx: number, event: KeyboardEvent): void {
    const block = this.blocks().find(b => b.id === blockId);
    if (!block || !block.checklistItems) return;

    if (event.key === 'ArrowUp' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const target = event.target as HTMLInputElement | null;
      if (this.isCaretAtVerticalBoundary(target, 'up')) {
        event.preventDefault();
        if (cIdx > 0) {
          this.focusIndexedInputInBlock(blockId, '.docs-editor__checklist-input', cIdx - 1, 'end');
        } else {
          this.moveFocusFromBlock(blockId, -1);
        }
        return;
      }
    }

    if (event.key === 'ArrowDown' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const target = event.target as HTMLInputElement | null;
      if (this.isCaretAtVerticalBoundary(target, 'down')) {
        event.preventDefault();
        if (cIdx < block.checklistItems.length - 1) {
          this.focusIndexedInputInBlock(blockId, '.docs-editor__checklist-input', cIdx + 1, 'start');
        } else {
          this.moveFocusFromBlock(blockId, 1);
        }
        return;
      }
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      this.pushHistorySnapshot();
      const newItem: ChecklistItem = { id: this.uid(), text: '', checked: false };
      block.checklistItems.splice(cIdx + 1, 0, newItem);
      this.onBlockContentChange();
      setTimeout(() => {
        const inputs = document.querySelectorAll(`[data-block-id="${blockId}"] .docs-editor__checklist-input`);
        (inputs[cIdx + 1] as HTMLElement)?.focus();
      }, 10);
    } else if (event.key === 'Backspace' && (!block.checklistItems[cIdx].text || block.checklistItems[cIdx].text.length === 0)) {
      if (block.checklistItems.length > 1) {
        event.preventDefault();
        this.pushHistorySnapshot();
        block.checklistItems.splice(cIdx, 1);
        this.onBlockContentChange();
        const prevIdx = Math.max(0, cIdx - 1);
        setTimeout(() => {
          const inputs = document.querySelectorAll(`[data-block-id="${blockId}"] .docs-editor__checklist-input`);
          (inputs[prevIdx] as HTMLElement)?.focus();
        }, 10);
      }
    }
  }

  // ── Toggle Block Operations ─────────────────────────────
  toggleCollapse(blockId: string): void {
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      return { ...b, toggleOpen: !b.toggleOpen };
    }));
  }

  // ── Generic File Attachment ─────────────────────────────
  formatFileSize(bytes?: number): string {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  onGenericFileSelected(blockId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    const file = input.files[0];
    this.pushHistorySnapshot();
    this.blocks.update(blocks => blocks.map(b => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        fileName: file.name,
        fileSize: file.size,
        url: URL.createObjectURL(file)
      };
    }));
    this.onBlockContentChange();
  }

  // ── Outline Navigation ──────────────────────────────────
  scrollToBlock(blockId: string): void {
    this.activeOutlineId.set(blockId);
    const targetBlock = this.blocks().find(b => b.id === blockId);
    if (targetBlock?.type === 'tool_section') {
      this.focusedBlockId.set(blockId);
    }
    if (typeof document !== 'undefined') {
      const elem = document.querySelector(`[data-block-id="${blockId}"]`);
      if (elem) {
        elem.scrollIntoView({
          behavior: 'smooth',
          block: targetBlock?.type === 'tool_section' ? 'start' : 'center'
        });
      }
    }
  }

  // ── Find and Replace ────────────────────────────────────
  openFindModal(): void {
    this.showFindModal.set(true);
  }

  closeFindModal(): void {
    this.showFindModal.set(false);
  }

  findNext(): void {
    const q = this.findQuery().trim().toLowerCase();
    if (!q) return;
    const match = this.blocks().find(b => b.text && b.text.toLowerCase().includes(q));
    if (match) {
      this.scrollToBlock(match.id);
      this.setFocusedBlock(match.id);
    }
  }

  replaceAll(): void {
    const findStr = this.findQuery();
    const replaceStr = this.replaceQuery();
    if (!findStr) return;
    this.pushHistorySnapshot();
    let replacedCount = 0;
    this.blocks.update(blocks => blocks.map(b => {
      if (b.text && b.text.includes(findStr)) {
        replacedCount++;
        return { ...b, text: b.text.split(findStr).join(replaceStr) };
      }
      return b;
    }));
    if (replacedCount > 0) {
      this.onBlockContentChange();
      this.toast.success(`Replaced ${replacedCount} occurrence(s)`);
    } else {
      this.toast.info('No occurrences found');
    }
  }

  // ── Block Selection & Multi-Block Keyboard Handling ──────
  isNonTextBlock(type: DocBlockType): boolean {
    return type === 'divider' || type === 'image' || type === 'video' || type === 'table' || type === 'file' || type === 'embed' || type === 'link_card' || type === 'tool_section';
  }

  isBlockSelected(blockId: string): boolean {
    return this.selectedBlockId() === blockId || this.selectedBlockIds().includes(blockId);
  }

  selectBlock(blockId: string, event?: MouseEvent): void {
    if (this.croppingBlockId() && this.croppingBlockId() !== blockId) {
      this.discardImageCrop();
    }
    if (event?.shiftKey) {
      const current = this.selectedBlockIds();
      const next = current.includes(blockId)
        ? (current.length > 1 ? current.filter(id => id !== blockId) : current)
        : [...current, blockId];
      this.selectedBlockIds.set(next);
      this.selectedBlockId.set(next[0] ?? null);
    } else {
      this.selectedBlockId.set(blockId);
      this.selectedBlockIds.set([blockId]);
      this.focusedBlockId.set(null);
    }

    const blk = this.blocks().find(b => b.id === blockId);
    if (blk && this.isNonTextBlock(blk.type) && blk.type !== 'tool_section') {
      if (this.selectionToolbarCloseTimer) {
        clearTimeout(this.selectionToolbarCloseTimer);
        this.selectionToolbarCloseTimer = null;
      }
      this.hasTextSelection.set(false);
      this.selectionToolbarPos.set(null);
      this.activeSelectionToolbar.set(null);
      this.lastElementBlockSnapshot.set(blk);
      this.isSelectionToolbarClosing.set(false);
      this.activeRightSidebar.set('element');
      this.updateRightSidebarEdge();
    }
  }

  onBlockClick(event: MouseEvent, block: DocBlock): void {
    const target = event.target as HTMLElement | null;
    const targetTag = target?.tagName?.toLowerCase();
    const isInteractive = targetTag === 'input' || targetTag === 'textarea' || targetTag === 'button' || targetTag === 'a' || targetTag === 'label';
    if (this.isNonTextBlock(block.type) && !isInteractive) {
      this.selectBlock(block.id, event);
      return;
    }
    if (!this.isNonTextBlock(block.type) && !isInteractive) {
      const container = event.currentTarget as HTMLElement | null;
      const rect = container?.getBoundingClientRect?.();
      const edge: 'start' | 'end' = rect && Number.isFinite(event.clientX) && event.clientX < rect.left + 20 ? 'start' : 'end';
      const pos = edge === 'start' ? 0 : (block.text || '').length;
      this.focusedBlockId.set(block.id);
      this.lastCaret.set({ blockId: block.id, start: pos, end: pos });
      this.focusEditableBlockEdge(block.id, edge);
    }
  }

  onBlockFocus(blockId: string): void {
    if (this.isShiftPointerDown) return;
    const block = this.blocks().find(b => b.id === blockId);
    if (block && this.isNonTextBlock(block.type) && !this.isBlockSelected(blockId)) {
      this.selectBlock(blockId);
    }
  }

  onBlockContainerKeyDown(event: KeyboardEvent, block: DocBlock, index: number): void {
    const targetEl = event.target as HTMLElement | null;
    const targetTag = targetEl?.tagName?.toLowerCase();
    const isInputOrTextarea = targetTag === 'input' || targetTag === 'textarea' || Boolean(targetEl?.isContentEditable);

    // Alt+ArrowUp / Down to move blocks
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      event.stopPropagation?.();
      if (event.key === 'ArrowUp') {
        this.moveBlockUp(block.id);
      } else {
        this.moveBlockDown(block.id);
      }
      return;
    }

    if (isInputOrTextarea && !this.isBlockSelected(block.id)) {
      return;
    }

    // Whole-block clipboard: Ctrl/Cmd + C (preserve native copy whenever text is highlighted or input is active)
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'c') {
      if (isInputOrTextarea || this.hasActiveTextSelection(event.target)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation?.();
      this.copySelectedBlocks(true);
      return;
    }

    // Whole-block clipboard: Ctrl/Cmd + X
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'x') {
      if (isInputOrTextarea || this.hasActiveTextSelection(event.target)) {
        return;
      }
      event.preventDefault();
      event.stopPropagation?.();
      this.cutSelectedBlocks();
      return;
    }

    // Whole-block clipboard: Ctrl/Cmd + V
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'v' && !isInputOrTextarea) {
      if (this.clipboardBlocks.length === 0) return;
      event.preventDefault();
      event.stopPropagation?.();
      this.pasteClipboardBlocks();
      return;
    }

    // Navigation: ArrowDown
    if (event.key === 'ArrowDown' && !isInputOrTextarea) {
      event.preventDefault();
      if (event.shiftKey) {
        const currentIds = this.selectedBlockIds();
        if (index < this.blocks().length - 1) {
          const nextId = this.blocks()[index + 1].id;
          if (!currentIds.includes(nextId)) {
            this.selectedBlockIds.set([...currentIds, nextId]);
          }
        }
        return;
      }

      if (index < this.blocks().length - 1) {
        this.moveFocusToAdjacentBlock(index, 1);
      }
      return;
    }

    // Navigation: ArrowUp
    if (event.key === 'ArrowUp' && !isInputOrTextarea) {
      event.preventDefault();
      if (event.shiftKey) {
        const currentIds = this.selectedBlockIds();
        if (index > 0) {
          const prevId = this.blocks()[index - 1].id;
          if (!currentIds.includes(prevId)) {
            this.selectedBlockIds.set([prevId, ...currentIds]);
          }
        }
        return;
      }

      this.moveFocusToAdjacentBlock(index, -1);
      return;
    }

    // Escape: deselect and return caret to nearest text block
    if (event.key === 'Escape') {
      event.preventDefault();
      const curSel = this.selectedElementBlockSnapshot();
      if (curSel) {
        this.lastElementBlockSnapshot.set(curSel);
      }
      this.selectedBlockId.set(null);
      this.selectedBlockIds.set([]);
      this.triggerRightSidebarClose(false);
      this.focusNearestTextBlock(index);
      return;
    }

    // Enter triggers primary operation
    if (event.key === 'Enter' && !isInputOrTextarea) {
      event.preventDefault();
      this.triggerBlockPrimaryOperation(block);
      return;
    }

    // Backspace / Delete removes selected block(s) with undo support
    if ((event.key === 'Backspace' || event.key === 'Delete') && !isInputOrTextarea) {
      event.preventDefault();
      this.deleteSelectedBlocks();
      return;
    }
  }

  triggerBlockPrimaryOperation(block: DocBlock): void {
    if (block.type === 'image') {
      if (!block.url) {
        const fileInput = document.querySelector(`[data-block-id="${block.id}"] input[type="file"]`) as HTMLInputElement | null;
        fileInput?.click();
      } else {
        this.openAltTextModal(block.id);
      }
    } else if (block.type === 'video') {
      if (!block.url) {
        this.openEmbedInput(block.id);
      } else {
        this.openPosterModal(block.id);
      }
    } else if (block.type === 'table') {
      const firstCell = document.querySelector(`[data-block-id="${block.id}"] .docs-editor__table-cell-input`) as HTMLElement | null;
      firstCell?.focus();
    } else if (block.type === 'divider') {
      const idx = this.blocks().findIndex(b => b.id === block.id);
      const newP = this.createEmptyParagraph();
      this.insertBlockAfter(idx, newP);
      this.selectedBlockId.set(null);
      this.selectedBlockIds.set([]);
      this.focusedBlockId.set(newP.id);
    } else if (block.type === 'file') {
      const fileInput = document.querySelector(`[data-block-id="${block.id}"] input[type="file"]`) as HTMLInputElement | null;
      fileInput?.click();
    }
  }

  focusNearestTextBlock(index: number): void {
    const list = this.blocks();
    if (list.length === 0) return;
    // Search backward (previous block first)
    for (let i = index - 1; i >= 0; i--) {
      if (i < list.length && !this.isNonTextBlock(list[i].type)) {
        this.focusedBlockId.set(list[i].id);
        this.focusFirstInputInBlock(list[i].id);
        return;
      }
    }
    // Search forward (next block second)
    for (let i = index; i < list.length; i++) {
      if (!this.isNonTextBlock(list[i].type)) {
        this.focusedBlockId.set(list[i].id);
        this.focusFirstInputInBlock(list[i].id);
        return;
      }
    }
    const newP = this.createEmptyParagraph();
    this.blocks.update(b => [...b, newP]);
    this.focusedBlockId.set(newP.id);
    this.focusFirstInputInBlock(newP.id);
  }

  focusFirstInputInBlock(blockId: string): void {
    setTimeout(() => {
      const el = document.querySelector(
        `[data-block-id="${blockId}"] input:not([type="checkbox"]):not([type="file"]):not([type="hidden"]), [data-block-id="${blockId}"] textarea`
      ) as HTMLElement | null;
      el?.focus();
    }, 10);
  }

  focusLastInputInBlock(blockId: string): void {
    setTimeout(() => {
      const elements = document.querySelectorAll(
        `[data-block-id="${blockId}"] input:not([type="checkbox"]):not([type="file"]):not([type="hidden"]), [data-block-id="${blockId}"] textarea`
      );
      const el = elements[elements.length - 1] as HTMLElement | null;
      el?.focus();
    }, 10);
  }

  focusBlockElement(blockId: string): void {
    setTimeout(() => {
      const el = document.querySelector(`[data-block-id="${blockId}"]`) as HTMLElement | null;
      el?.focus();
    }, 10);
  }

  deleteSelectedBlocks(): void {
    const idsToDelete = this.selectedBlockIds().length > 0
      ? this.selectedBlockIds()
      : (this.selectedBlockId() ? [this.selectedBlockId()!] : []);

    if (idsToDelete.length === 0) return;
    this.pushHistorySnapshot();
    const firstIdx = this.blocks().findIndex(b => idsToDelete.includes(b.id));
    const curSel = this.selectedElementBlockSnapshot();
    if (curSel) {
      this.lastElementBlockSnapshot.set(curSel);
    }

    if (this.blocks().length <= idsToDelete.length) {
      const p = this.createEmptyParagraph();
      this.blocks.set([p]);
      this.selectedBlockId.set(null);
      this.selectedBlockIds.set([]);
      this.focusedBlockId.set(p.id);
      this.triggerRightSidebarClose(false);
      this.focusFirstInputInBlock(p.id);
      this.triggerAutosave();
      return;
    }

    this.blocks.update(list => list.filter(b => !idsToDelete.includes(b.id)));
    this.selectedBlockId.set(null);
    this.selectedBlockIds.set([]);
    this.triggerRightSidebarClose(false);
    this.focusNearestTextBlock(firstIdx);
    this.triggerAutosave();
  }

  deleteBlockWithUndo(blockId: string): void {
    const container = this.getBlocksContainer();
    const targetEl = container?.querySelector(`[data-block-id="${blockId}"]`) as HTMLElement | null;
    runAnimatedDelete(container, targetEl, '.docs-editor-block', () => {
      this.pushHistorySnapshot();
      const idx = this.blocks().findIndex(b => b.id === blockId);
      const targetBlock = idx >= 0 ? this.blocks()[idx] : null;
      if (targetBlock && this.isNonTextBlock(targetBlock.type) && (this.selectedBlockId() === blockId || this.activeRightSidebar() === 'element')) {
        this.lastElementBlockSnapshot.set(targetBlock);
      }
      if (this.blocks().length <= 1) {
        const p = this.createEmptyParagraph();
        this.blocks.set([p]);
        this.focusedBlockId.set(p.id);
        this.focusFirstInputInBlock(p.id);
      } else {
        this.blocks.update(list => list.filter(b => b.id !== blockId));
        this.focusNearestTextBlock(idx >= 0 ? idx : 0);
      }
      this.selectedBlockId.set(null);
      this.selectedBlockIds.set([]);
      if (this.activeRightSidebar() === 'element') {
        this.triggerRightSidebarClose(false);
      }
      this.triggerAutosave();
    });
  }

  moveBlockUp(blockId: string): void {
    const list = this.blocks();
    const idx = list.findIndex(b => b.id === blockId);
    if (idx <= 0) return;
    runFlipReorder(
      this.getBlocksContainer(),
      '.docs-editor-block',
      () => {
        this.pushHistorySnapshot();
        const copy = [...this.blocks()];
        const curIdx = copy.findIndex(b => b.id === blockId);
        if (curIdx <= 0) return;
        const temp = copy[curIdx];
        copy[curIdx] = copy[curIdx - 1];
        copy[curIdx - 1] = temp;
        this.blocks.set(copy);
        this.triggerAutosave();
        this.focusBlockElement(blockId);
      },
      { movedSelector: `[data-block-id="${blockId}"]` }
    );
  }

  moveBlockDown(blockId: string): void {
    const list = this.blocks();
    const idx = list.findIndex(b => b.id === blockId);
    if (idx < 0 || idx >= list.length - 1) return;
    runFlipReorder(
      this.getBlocksContainer(),
      '.docs-editor-block',
      () => {
        this.pushHistorySnapshot();
        const copy = [...this.blocks()];
        const curIdx = copy.findIndex(b => b.id === blockId);
        if (curIdx < 0 || curIdx >= copy.length - 1) return;
        const temp = copy[curIdx];
        copy[curIdx] = copy[curIdx + 1];
        copy[curIdx + 1] = temp;
        this.blocks.set(copy);
        this.triggerAutosave();
        this.focusBlockElement(blockId);
      },
      { movedSelector: `[data-block-id="${blockId}"]` }
    );
  }

  duplicateBlock(blockId: string): void {
    const list = this.blocks();
    const idx = list.findIndex(b => b.id === blockId);
    if (idx < 0) return;
    this.pushHistorySnapshot();
    const original = list[idx];
    const clone: DocBlock = JSON.parse(JSON.stringify(original));
    clone.id = this.uid();
    const copy = [...list];
    copy.splice(idx + 1, 0, clone);
    this.blocks.set(copy);
    this.triggerAutosave();
    this.selectBlock(clone.id);
    this.focusBlockElement(clone.id);
    this.toast.info('Block duplicated');
  }

  copySelectedBlocks(allowFocusedFallback = false): void {
    const ids = this.selectedBlockIds().length > 0
      ? this.selectedBlockIds()
      : (this.selectedBlockId() ? [this.selectedBlockId()!] : (allowFocusedFallback && this.focusedBlockId() ? [this.focusedBlockId()!] : []));
    if (ids.length === 0) return;
    const selected = this.blocks().filter(b => ids.includes(b.id));
    if (selected.length === 0) return;
    this.clipboardBlocks = selected.map(b => JSON.parse(JSON.stringify(b)));
    const textRepr = serializeDocBlocksToText(selected);
    if (textRepr) {
      void writeTextToClipboard(textRepr);
    }
    this.toast.info(selected.length > 1 ? `${selected.length} blocks copied` : 'Block copied');
  }

  cutSelectedBlocks(): void {
    this.copySelectedBlocks();
    this.deleteSelectedBlocks();
  }

  pasteClipboardBlocks(): void {
    if (this.clipboardBlocks.length === 0) return;
    this.pushHistorySnapshot();
    const targetId = this.selectedBlockId() || this.focusedBlockId();
    const list = this.blocks();
    const targetIdx = targetId ? list.findIndex(b => b.id === targetId) : list.length - 1;

    const newBlocks = this.clipboardBlocks.map(b => {
      const clone: DocBlock = JSON.parse(JSON.stringify(b));
      clone.id = this.uid();
      return clone;
    });

    const copy = [...list];
    copy.splice(targetIdx + 1, 0, ...newBlocks);
    this.blocks.set(copy);
    this.triggerAutosave();
    if (newBlocks.length === 1) {
      this.selectBlock(newBlocks[0].id);
      this.focusBlockElement(newBlocks[0].id);
    }
    this.toast.info(`${newBlocks.length} block(s) pasted`);
  }

  // ── Image Block Specific Operations ──────────────────────
  onReplaceImageFile(blockId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    if (file.size > 10 * 1024 * 1024) {
      this.toast.error('Image file must be under 10 MB');
      return;
    }
    if (!this.docId()) {
      this.toast.info('Saving your draft first…');
      this.pendingUploadQueue.push({ file, type: 'image', blockId });
      this.ensureDraftCreated().subscribe();
      return;
    }
    this.docService.uploadImage(this.docId(), file).subscribe({
      next: (res) => {
        this.pushHistorySnapshot();
        this.blocks.update(list => list.map(b => {
          if (b.id !== blockId) return b;
          return {
            ...b,
            url: res.url,
            fileName: res.originalFilename || file.name
          };
        }));
        this.triggerAutosave();
        this.toast.success('Image replaced');
      },
      error: (err) => {
        this.toast.error('Upload failed', formatDocsErrorMessage(err, 'Failed to replace image'));
      }
    });
  }

  openAltTextModal(blockId: string): void {
    const block = this.blocks().find(b => b.id === blockId);
    this.altTextTargetBlockId = blockId;
    this.altTextInput.set(block?.alt || '');
    this.showAltTextModal.set(true);
  }

  saveAltText(): void {
    if (this.altTextTargetBlockId) {
      const targetId = this.altTextTargetBlockId;
      const newAlt = this.altTextInput().trim();
      this.pushHistorySnapshot();
      this.blocks.update(list => list.map(b => {
        if (b.id !== targetId) return b;
        return { ...b, alt: newAlt };
      }));
      this.triggerAutosave();
      this.toast.success('Alt text updated');
    }
    this.showAltTextModal.set(false);
    this.altTextTargetBlockId = null;
  }

  rotateImage(blockId: string): void {
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => {
      if (b.id !== blockId) return b;
      const current = b.rotation || 0;
      const next = ((current + 90) % 360);
      return { ...b, rotation: next };
    }));
    this.triggerAutosave();
  }

  cycleImageRadius(blockId: string): void {
    const order: MediaRadius[] = ['soft', 'rounded', 'pill', 'sharp'];
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => {
      if (b.id !== blockId) return b;
      const current = b.radius || 'soft';
      const next = order[(order.indexOf(current) + 1) % order.length];
      return { ...b, radius: next };
    }));
    this.triggerAutosave();
  }

  cycleBlockAlign(blockId: string): void {
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => {
      if (b.id !== blockId) return b;
      const current = b.align || 'center';
      const next = current === 'center' ? 'left' : (current === 'left' ? 'right' : 'center');
      return { ...b, align: next };
    }));
    this.triggerAutosave();
  }

  cycleBlockLayout(blockId: string): void {
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => {
      if (b.id !== blockId) return b;
      const current = b.layout || 'inset';
      const next: MediaLayout = current === 'inset' ? 'wide' : (current === 'wide' ? 'full' : 'inset');
      return { ...b, layout: next, widthPx: undefined };
    }));
    this.triggerAutosave();
  }

  flipImageHorizontal(blockId: string): void {
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => (
      b.id === blockId ? { ...b, flipH: !b.flipH } : b
    )));
    this.triggerAutosave();
  }

  cycleMediaFit(blockId: string): void {
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => {
      if (b.id !== blockId) return b;
      const fallback: MediaFitMode = b.type === 'video' ? 'contain' : 'cover';
      const current = b.mediaFit || fallback;
      const next: MediaFitMode = current === 'cover' ? 'contain' : 'cover';
      return { ...b, mediaFit: next };
    }));
    this.triggerAutosave();
  }

  cycleMediaHeight(blockId: string): void {
    const presets: Array<number | undefined> = [undefined, 240, 360, 480, 600];
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => {
      if (b.id !== blockId) return b;
      const cur = b.heightPx;
      const exactIdx = presets.indexOf(cur);
      let next: number | undefined;
      if (exactIdx >= 0) {
        next = presets[(exactIdx + 1) % presets.length];
      } else if (cur && cur > 0) {
        next = presets.find((p): p is number => typeof p === 'number' && p > cur);
      } else {
        next = presets[1];
      }
      return { ...b, heightPx: next };
    }));
    this.triggerAutosave();
  }

  resetMediaSize(blockId: string, scope: 'width' | 'height' | 'all' = 'all'): void {
    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        widthPx: scope === 'width' || scope === 'all' ? undefined : b.widthPx,
        heightPx: scope === 'height' || scope === 'all' ? undefined : b.heightPx
      };
    }));
    this.triggerAutosave();
  }

  startMediaResize(blockId: string, edge: 'left' | 'right' | 'bottom' | 'corner', event: PointerEvent): void {
    const block = this.blocks().find(b => b.id === blockId);
    if (!block || (block.type !== 'image' && block.type !== 'video' && block.type !== 'embed')) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    event.preventDefault();
    event.stopPropagation();
    this.activeMediaPointerCleanup?.();

    const stageEl = (event.currentTarget as HTMLElement | null)?.closest('.docs-editor__media-stage') as HTMLElement | null;
    const listEl = this.getBlocksContainer();
    const startRect = stageEl?.getBoundingClientRect?.();
    const startW = block.widthPx || startRect?.width || 520;
    const startH = block.heightPx || startRect?.height || 300;
    const maxW = Math.max(320, Math.min(listEl?.getBoundingClientRect?.().width || 740, 960));
    const startX = event.clientX;
    const startY = event.clientY;
    const align = block.align || 'center';

    let historyCaptured = false;
    this.resizingMediaId.set(blockId);
    this.resizingDimensions.set({
      width: block.widthPx ?? Math.round(startW),
      height: block.heightPx
    });

    const onMove = (moveEvt: PointerEvent) => {
      const dx = moveEvt.clientX - startX;
      const dy = moveEvt.clientY - startY;
      if (!historyCaptured && (Math.abs(dx) > 1 || Math.abs(dy) > 1)) {
        this.pushHistorySnapshot();
        historyCaptured = true;
      }

      let nextWidth: number | undefined = block.widthPx;
      let nextHeight: number | undefined = block.heightPx;

      if (edge === 'left' || edge === 'right' || edge === 'corner') {
        let deltaW = 0;
        if (edge === 'right' || edge === 'corner') {
          deltaW = align === 'center' && edge === 'right' ? dx * 2 : dx;
        } else {
          deltaW = align === 'center' ? -dx * 2 : -dx;
        }
        nextWidth = Math.round(Math.max(160, Math.min(maxW, startW + deltaW)));
      }

      if (edge === 'bottom' || edge === 'corner') {
        nextHeight = Math.round(Math.max(120, Math.min(1200, startH + dy)));
      }

      this.resizingDimensions.set({
        width: nextWidth ?? Math.round(startW),
        height: nextHeight
      });

      this.blocks.update(list => list.map(b => {
        if (b.id !== blockId) return b;
        return {
          ...b,
          widthPx: nextWidth ?? b.widthPx,
          heightPx: nextHeight ?? b.heightPx
        };
      }));
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      this.resizingMediaId.set(null);
      this.resizingDimensions.set(null);
      if (this.activeMediaPointerCleanup === cleanup) {
        this.activeMediaPointerCleanup = null;
      }
    };

    const onUp = () => {
      cleanup();
      if (historyCaptured) {
        this.triggerAutosave();
      }
    };

    this.activeMediaPointerCleanup = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  }

  // ── Image Crop Operations (Strictly Image Only; Never Video) ──
  startImageCrop(blockId: string): void {
    const block = this.blocks().find(b => b.id === blockId);
    if (!block || block.type !== 'image' || !block.url) return;

    this.selectBlock(blockId);
    const existing = block.cropRect;
    const natRatio = existing?.naturalRatio || this.mediaNaturalRatios[blockId] || 1.5;
    this.cropAspectPreset.set(existing?.aspect || 'free');
    this.cropDraftRect.set(
      existing
        ? { ...existing, naturalRatio: natRatio }
        : { x: 0, y: 0, width: 100, height: 100, naturalRatio: natRatio, aspect: 'free' }
    );
    this.croppingBlockId.set(blockId);
  }

  setCropAspectPreset(preset: CropAspectPreset): void {
    this.cropAspectPreset.set(preset);
    const cur = this.cropDraftRect();
    const ratioMap: Record<Exclude<CropAspectPreset, 'free'>, number> = {
      '16:9': 16 / 9,
      '4:3': 4 / 3,
      '1:1': 1,
      '3:4': 3 / 4
    };
    if (preset === 'free') {
      this.cropDraftRect.set({ ...cur, aspect: 'free' });
      return;
    }

    const blockId = this.croppingBlockId();
    const natRatio = cur.naturalRatio || (blockId ? this.mediaNaturalRatios[blockId] : 0) || 1.5;
    const targetPxRatio = ratioMap[preset];
    // In display coordinates: (natRatio * w%) / h% = targetPxRatio
    let wPct = Math.max(20, Math.min(100, cur.width < 99 ? cur.width : 85));
    let hPct = (natRatio * wPct) / targetPxRatio;
    if (hPct > 100) {
      hPct = 90;
      wPct = Math.min(100, (hPct * targetPxRatio) / natRatio);
    }
    const xPct = Math.max(0, Math.min(100 - wPct, cur.x + (cur.width - wPct) / 2));
    const yPct = Math.max(0, Math.min(100 - hPct, cur.y + (cur.height - hPct) / 2));

    this.cropDraftRect.set({
      x: Math.round(xPct * 100) / 100,
      y: Math.round(yPct * 100) / 100,
      width: Math.round(wPct * 100) / 100,
      height: Math.round(hPct * 100) / 100,
      naturalRatio: natRatio,
      aspect: preset
    });
  }

  resetCropDraft(): void {
    const blockId = this.croppingBlockId();
    const natRatio = this.cropDraftRect().naturalRatio || (blockId ? this.mediaNaturalRatios[blockId] : 0) || 1.5;
    this.cropAspectPreset.set('free');
    this.cropDraftRect.set({ x: 0, y: 0, width: 100, height: 100, naturalRatio: natRatio, aspect: 'free' });
  }

  saveImageCrop(): void {
    const blockId = this.croppingBlockId();
    if (!blockId) return;
    const draft = this.cropDraftRect();
    const isFullReset = draft.x <= 0.2 && draft.y <= 0.2 && draft.width >= 99.8 && draft.height >= 99.8;

    this.pushHistorySnapshot();
    this.blocks.update(list => list.map(b => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        cropRect: isFullReset ? undefined : { ...draft, aspect: this.cropAspectPreset() }
      };
    }));
    this.croppingBlockId.set(null);
    this.triggerAutosave();
    this.toast.success(isFullReset ? 'Image crop reset' : 'Image cropped');
  }

  discardImageCrop(): void {
    if (this.croppingBlockId() !== null) {
      this.croppingBlockId.set(null);
    }
  }

  startCropDrag(mode: 'move' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w', event: PointerEvent): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    event.preventDefault();
    event.stopPropagation();
    this.activeMediaPointerCleanup?.();

    const blockId = this.croppingBlockId();
    const stageEl = (blockId
      ? document.querySelector(`[data-crop-block="${blockId}"]`)
      : (event.currentTarget as HTMLElement | null)?.closest('.docs-editor__crop-stage')) as HTMLElement | null;
    const stageRect = stageEl?.getBoundingClientRect?.();
    const stageW = Math.max(100, stageRect?.width || 400);
    const stageH = Math.max(100, stageRect?.height || 300);

    const startRect = { ...this.cropDraftRect() };
    const startX = event.clientX;
    const startY = event.clientY;
    const minSize = 10;

    const onMove = (moveEvt: PointerEvent) => {
      const dxPct = ((moveEvt.clientX - startX) / stageW) * 100;
      const dyPct = ((moveEvt.clientY - startY) / stageH) * 100;

      if (mode === 'move') {
        const nextX = Math.max(0, Math.min(100 - startRect.width, startRect.x + dxPct));
        const nextY = Math.max(0, Math.min(100 - startRect.height, startRect.y + dyPct));
        this.cropDraftRect.set({
          ...startRect,
          x: Math.round(nextX * 100) / 100,
          y: Math.round(nextY * 100) / 100
        });
        return;
      }

      let left = startRect.x;
      let top = startRect.y;
      let right = startRect.x + startRect.width;
      let bottom = startRect.y + startRect.height;

      if (mode.includes('w')) {
        left = Math.max(0, Math.min(right - minSize, startRect.x + dxPct));
      }
      if (mode.includes('e')) {
        right = Math.min(100, Math.max(left + minSize, startRect.x + startRect.width + dxPct));
      }
      if (mode.includes('n')) {
        top = Math.max(0, Math.min(bottom - minSize, startRect.y + dyPct));
      }
      if (mode.includes('s')) {
        bottom = Math.min(100, Math.max(top + minSize, startRect.y + startRect.height + dyPct));
      }

      let nextW = right - left;
      let nextH = bottom - top;
      const preset = this.cropAspectPreset();
      if (preset !== 'free') {
        const ratioMap: Record<Exclude<CropAspectPreset, 'free'>, number> = {
          '16:9': 16 / 9,
          '4:3': 4 / 3,
          '1:1': 1,
          '3:4': 3 / 4
        };
        const natRatio = startRect.naturalRatio || (blockId ? this.mediaNaturalRatios[blockId] : 0) || 1.5;
        const targetPxRatio = ratioMap[preset];
        nextH = (natRatio * nextW) / targetPxRatio;
        if (top + nextH > 100) {
          nextH = 100 - top;
          nextW = (nextH * targetPxRatio) / natRatio;
        }
        if (left + nextW > 100) {
          nextW = 100 - left;
          nextH = (natRatio * nextW) / targetPxRatio;
        }
      }

      this.cropDraftRect.set({
        ...startRect,
        x: Math.round(left * 100) / 100,
        y: Math.round(top * 100) / 100,
        width: Math.round(Math.max(minSize, nextW) * 100) / 100,
        height: Math.round(Math.max(minSize, nextH) * 100) / 100
      });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      if (this.activeMediaPointerCleanup === cleanup) {
        this.activeMediaPointerCleanup = null;
      }
    };

    this.activeMediaPointerCleanup = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  }

  downloadMedia(block: DocBlock): void {
    if (!block.url) return;
    const a = document.createElement('a');
    a.href = block.url;
    a.download = block.fileName || `${block.type}-${block.id.slice(0, 6)}`;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  openMediaOriginal(block: DocBlock): void {
    if (block.url) {
      window.open(block.url, '_blank', 'noopener,noreferrer');
    }
  }

  // ── Video Block Specific Operations ──────────────────────
  onReplaceVideoFile(blockId: string, event: Event): void {
    const input = event.target as HTMLInputElement;
    if (!input.files || !input.files[0]) return;
    const file = input.files[0];
    if (file.size > 100 * 1024 * 1024) {
      this.toast.error('Video file must be under 100 MB');
      return;
    }
    if (!this.docId()) {
      this.toast.info('Saving your draft first…');
      this.pendingUploadQueue.push({ file, type: 'video', blockId });
      this.ensureDraftCreated().subscribe();
      return;
    }
    this.docService.uploadVideo(this.docId(), file).subscribe({
      next: (res) => {
        this.pushHistorySnapshot();
        this.blocks.update(list => list.map(b => {
          if (b.id !== blockId) return b;
          return {
            ...b,
            url: res.url,
            embedType: 'upload'
          };
        }));
        this.triggerAutosave();
        this.toast.success('Video replaced');
      },
      error: (err) => {
        this.toast.error('Upload failed', formatDocsErrorMessage(err, 'Failed to replace video'));
      }
    });
  }

  openPosterModal(blockId: string): void {
    const block = this.blocks().find(b => b.id === blockId);
    this.posterTargetBlockId = blockId;
    this.posterUrlInput.set(block?.posterUrl || '');
    this.showPosterModal.set(true);
  }

  savePosterUrl(): void {
    if (this.posterTargetBlockId) {
      const targetId = this.posterTargetBlockId;
      const url = this.posterUrlInput().trim();
      this.pushHistorySnapshot();
      this.blocks.update(list => list.map(b => {
        if (b.id !== targetId) return b;
        return { ...b, posterUrl: url };
      }));
      this.triggerAutosave();
      this.toast.success('Poster image updated');
    }
    this.showPosterModal.set(false);
    this.posterTargetBlockId = null;
  }

  // ── Table Size Picker Modal Operations ───────────────────
  openTablePicker(targetBlockId?: string): void {
    this.tablePickerCaretSnapshot = this.lastCaret();
    this.closePlusMenuImmediately();
    this.tablePickerTargetBlockId = this.tablePickerCaretSnapshot?.blockId || targetBlockId || null;
    this.tablePickerRows.set(3);
    this.tablePickerCols.set(3);
    this.showTablePickerModal.set(true);
  }

  confirmTableInsert(): void {
    const rows = Math.max(1, Math.min(50, this.tablePickerRows() || 3));
    const cols = Math.max(1, Math.min(12, this.tablePickerCols() || 3));
    this.showTablePickerModal.set(false);

    const newTableBlock = this.insertComponentAtCaret(
      () => ({
        id: this.uid(),
        type: 'table',
        tableData: {
          headerRow: true,
          rows: Array.from({ length: rows }, () => new Array(cols).fill('')),
          alignments: new Array(cols).fill('left')
        }
      }),
      this.tablePickerTargetBlockId || this.focusedBlockId() || undefined,
      this.tablePickerCaretSnapshot
    );
    this.tablePickerCaretSnapshot = null;

    this.ensureTrailingParagraph();
    this.focusedBlockId.set(newTableBlock.id);
    this.triggerAutosave();

    setTimeout(() => {
      const firstCell = document.querySelector(`[data-block-id="${newTableBlock.id}"] .docs-editor__table-cell-input`) as HTMLElement | null;
      firstCell?.focus();
    }, 20);
  }

  triggerTableInsertPrompt = (): void => {
    this.openTablePicker(this.focusedBlockId() || undefined);
  };

  // ── Clipboard Image Paste ─────────────────────────────────
  @HostListener('paste', ['$event'])
  onCanvasPaste(event: ClipboardEvent): void {
    if (!event.clipboardData || !event.clipboardData.files || event.clipboardData.files.length === 0) {
      return;
    }
    const files = Array.from(event.clipboardData.files);
    const imageFiles = files.filter(f => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    event.preventDefault();
    for (const file of imageFiles) {
      if (file.size > 10 * 1024 * 1024) {
        this.toast.error('Pasted image must be under 10 MB');
        continue;
      }

      const newImgBlock: DocBlock = {
        id: this.uid(),
        type: 'image',
        url: '',
        layout: 'full'
      };

      const focusedId = this.focusedBlockId();
      const currentBlocks = this.blocks();
      const targetIdx = focusedId ? currentBlocks.findIndex(b => b.id === focusedId) : -1;

      this.pushHistorySnapshot();
      if (targetIdx >= 0) {
        const current = currentBlocks[targetIdx];
        if (current.type === 'paragraph' && (!current.text || !current.text.trim())) {
          this.blocks.update(list => {
            const copy = [...list];
            copy[targetIdx] = newImgBlock;
            return copy;
          });
        } else {
          this.blocks.update(list => {
            const copy = [...list];
            copy.splice(targetIdx + 1, 0, newImgBlock);
            return copy;
          });
        }
      } else {
        this.blocks.update(list => [...list, newImgBlock]);
      }

      this.ensureTrailingParagraph();

      if (!this.docId()) {
        this.toast.info('Saving your draft first…');
        this.pendingUploadQueue.push({ file, type: 'image', blockId: newImgBlock.id });
        this.ensureDraftCreated().subscribe();
      } else {
        this.executeImageUpload(newImgBlock.id, file, this.docId());
      }
    }
  }

  // ── External & Resource Drag-and-Drop Support ────────────
  @HostListener('window:dragend')
  onWindowDragEnd(): void {
    this.clearDropIndicator();
  }

  @HostListener('window:drop')
  onWindowDrop(): void {
    this.clearDropIndicator();
  }

  uploadingPreviewUrl(blockId: string): string | null {
    return this.uploadingPreviews()[blockId] ?? null;
  }

  private setUploadingPreview(blockId: string, file: File): void {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
    try {
      const previewUrl = URL.createObjectURL(file);
      this.uploadingPreviews.update(prev => ({ ...prev, [blockId]: previewUrl }));
    } catch {
      /* ignore mock environments */
    }
  }

  private clearUploadingPreview(blockId: string): void {
    const existing = this.uploadingPreviews()[blockId];
    if (!existing) return;
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(existing);
      } catch {
        /* ignore */
      }
    }
    this.uploadingPreviews.update(prev => {
      const copy = { ...prev };
      delete copy[blockId];
      return copy;
    });
  }

  private clearAllUploadingPreviews(): void {
    const current = this.uploadingPreviews();
    for (const url of Object.values(current)) {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
      }
    }
    this.uploadingPreviews.set({});
  }

  getVideoEmbedSrc(block: DocBlock): SafeResourceUrl {
    const raw = (block.url || '').trim();
    let targetUrl = 'about:blank';
    if (block.embedType === 'youtube') {
      const id = block.embedId || raw.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/)?.[1] || '';
      if (id) targetUrl = `https://www.youtube-nocookie.com/embed/${id}?rel=0`;
    } else if (block.embedType === 'vimeo') {
      const id = block.embedId || raw.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1] || '';
      if (id) targetUrl = `https://player.vimeo.com/video/${id}?dnt=1`;
    } else if (/^https?:\/\//i.test(raw)) {
      targetUrl = raw;
    }
    return typeof this.sanitizer?.bypassSecurityTrustResourceUrl === 'function'
      ? this.sanitizer.bypassSecurityTrustResourceUrl(targetUrl)
      : (targetUrl as unknown as SafeResourceUrl);
  }

  onCanvasDragEnter(event: DragEvent): void {
    if (this.mode() !== 'edit') return;
    const dt = event.dataTransfer;
    if (!this.hasDroppablePayload(dt)) return;
    event.preventDefault();
    this.dropHintLabel.set(this.resolveDropHintLabel(dt));
    this.dropInsertIndex.set(this.computeDropInsertIndex(event.clientY));
  }

  onCanvasDragOver(event: DragEvent): void {
    if (this.mode() !== 'edit') return;
    const dt = event.dataTransfer;
    if (!this.hasDroppablePayload(dt)) return;
    event.preventDefault();
    if (dt) {
      dt.dropEffect = 'copy';
    }
    this.dropHintLabel.set(this.resolveDropHintLabel(dt));
    const nextIdx = this.computeDropInsertIndex(event.clientY);
    if (this.dropInsertIndex() !== nextIdx) {
      this.dropInsertIndex.set(nextIdx);
    }
  }

  onCanvasDragLeave(event: DragEvent): void {
    const canvas = event.currentTarget as HTMLElement | null;
    const related = event.relatedTarget as Node | null;
    if (!canvas || !related || !canvas.contains(related)) {
      this.clearDropIndicator();
    }
  }

  async onCanvasDrop(event: DragEvent): Promise<void> {
    if (this.mode() !== 'edit') return;
    const dt = event.dataTransfer;
    if (!this.hasDroppablePayload(dt)) {
      this.clearDropIndicator();
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const insertIndex = this.computeDropInsertIndex(event.clientY);
    this.clearDropIndicator();
    await this.handleDroppedDataTransfer(dt!, insertIndex);
  }

  private clearDropIndicator(): void {
    if (this.dropInsertIndex() !== null) {
      this.dropInsertIndex.set(null);
    }
  }

  hasDroppablePayload(dt: DataTransfer | null | undefined): boolean {
    if (!dt) return false;
    if (dt.files && dt.files.length > 0) return true;
    const types = Array.from(dt.types || []);
    return types.includes('Files') || types.includes('text/uri-list') || types.includes('text/plain') || types.includes('text/html');
  }

  resolveDropHintLabel(dt: DataTransfer | null | undefined): string {
    if (!dt) return 'Drop resource here';
    const items = dt.items ? Array.from(dt.items) : [];
    const fileItems = items.filter(i => i.kind === 'file');
    if (fileItems.length > 0) {
      const allImages = fileItems.every(i => i.type.startsWith('image/'));
      if (allImages) {
        return fileItems.length > 1 ? `Drop ${fileItems.length} images here` : 'Drop image here';
      }
      const allVideos = fileItems.every(i => i.type.startsWith('video/'));
      if (allVideos) {
        return fileItems.length > 1 ? `Drop ${fileItems.length} videos here` : 'Drop video here';
      }
      return fileItems.length > 1 ? `Drop ${fileItems.length} files here` : 'Drop file resource here';
    }
    if (dt.files && dt.files.length > 0) {
      const files = Array.from(dt.files);
      if (files.every(f => this.isImageResourceFile(f))) {
        return files.length > 1 ? `Drop ${files.length} images here` : 'Drop image here';
      }
      if (files.every(f => this.isVideoResourceFile(f))) {
        return files.length > 1 ? `Drop ${files.length} videos here` : 'Drop video here';
      }
      return files.length > 1 ? `Drop ${files.length} files here` : 'Drop file resource here';
    }
    const types = Array.from(dt.types || []);
    if (types.includes('text/uri-list')) return 'Drop link or media here';
    if (types.includes('Files')) return 'Drop file or media here';
    return 'Drop content here';
  }

  computeDropInsertIndex(clientY: number): number {
    const list = this.blocks();
    if (list.length === 0) return 0;

    const container = this.getBlocksContainer();
    const blockEls = container
      ? (Array.from(container.querySelectorAll('.docs-editor-block')) as HTMLElement[])
      : [];

    if (blockEls.length > 0 && Number.isFinite(clientY)) {
      for (let i = 0; i < blockEls.length; i++) {
        const rect = blockEls[i].getBoundingClientRect?.();
        if (!rect || rect.height === 0) continue;
        const midY = rect.top + rect.height / 2;
        if (clientY < midY) {
          return Math.min(i, list.length);
        }
      }
    }

    const last = list[list.length - 1];
    return this.isEmptyParagraphBlock(last) ? list.length - 1 : list.length;
  }

  async handleDroppedDataTransfer(dt: DataTransfer, insertIndex: number): Promise<void> {
    const files = dt.files ? Array.from(dt.files) : [];
    if (files.length > 0) {
      await this.handleDroppedFiles(files, insertIndex);
      return;
    }

    const droppedUrls = this.extractDroppedUrls(dt);
    if (droppedUrls.length > 0) {
      const urlBlocks: DocBlock[] = [];
      for (const url of droppedUrls) {
        urlBlocks.push(this.buildBlockFromDroppedUrl(url));
      }
      this.insertBlocksAtIndex(insertIndex, urlBlocks);
      return;
    }

    const plain = (dt.getData('text/plain') || '').trim();
    if (plain) {
      const parsed = this.parsePastedContentToBlocks(plain);
      const toInsert = parsed.length > 0
        ? parsed
        : [{ id: this.uid(), type: 'paragraph' as const, text: plain }];
      this.insertBlocksAtIndex(insertIndex, toInsert);
    }
  }

  private async handleDroppedFiles(files: File[], insertIndex: number): Promise<void> {
    const createdBlocks: DocBlock[] = [];
    const pendingUploads: Array<{ blockId: string; file: File; kind: 'image' | 'video' }> = [];

    for (const file of files) {
      if (this.isImageResourceFile(file)) {
        if (file.size > 10 * 1024 * 1024) {
          this.toast.error(`${file.name} exceeds the 10 MB image limit`);
          continue;
        }
        const blockId = this.uid();
        createdBlocks.push({
          id: blockId,
          type: 'image',
          url: '',
          fileName: file.name,
          alt: file.name.replace(/\.[^/.]+$/, ''),
          caption: '',
          layout: 'full',
          radius: 'soft'
        });
        this.setUploadingPreview(blockId, file);
        pendingUploads.push({ blockId, file, kind: 'image' });
        continue;
      }

      if (this.isVideoResourceFile(file)) {
        if (file.size > 100 * 1024 * 1024) {
          this.toast.error(`${file.name} exceeds the 100 MB video limit`);
          continue;
        }
        const blockId = this.uid();
        createdBlocks.push({
          id: blockId,
          type: 'video',
          url: '',
          fileName: file.name,
          caption: '',
          layout: 'full',
          embedType: 'upload'
        });
        this.setUploadingPreview(blockId, file);
        pendingUploads.push({ blockId, file, kind: 'video' });
        continue;
      }

      const codeLang = this.resolveDroppedCodeLanguage(file);
      if (codeLang || this.isMarkdownOrTextFile(file)) {
        if (file.size > 2 * 1024 * 1024) {
          this.toast.error(`${file.name} exceeds the 2 MB text preview limit`);
          continue;
        }
        try {
          const textContent = await file.text();
          if (codeLang) {
            createdBlocks.push({
              id: this.uid(),
              type: 'code',
              codeLanguage: codeLang,
              codeLanguageManual: true,
              fileName: file.name,
              text: textContent
            });
          } else {
            const parsed = this.parsePastedContentToBlocks(textContent);
            if (parsed.length > 0) {
              createdBlocks.push(...parsed);
            } else {
              createdBlocks.push({ id: this.uid(), type: 'paragraph', text: textContent });
            }
          }
          continue;
        } catch {
          /* fall through to file attachment card if unreadable as text */
        }
      }

      const objectUrl = (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function')
        ? URL.createObjectURL(file)
        : '';
      createdBlocks.push({
        id: this.uid(),
        type: 'file',
        fileName: file.name,
        fileSize: file.size,
        fileUrl: objectUrl,
        url: objectUrl
      });
    }

    if (createdBlocks.length === 0) return;

    this.insertBlocksAtIndex(insertIndex, createdBlocks);

    if (pendingUploads.length > 0) {
      const currentDocId = this.docId();
      if (!currentDocId) {
        this.toast.info('Saving your draft first…');
        for (const item of pendingUploads) {
          this.pendingUploadQueue.push({ file: item.file, type: item.kind, blockId: item.blockId });
        }
        this.ensureDraftCreated().subscribe();
      } else {
        for (const item of pendingUploads) {
          if (item.kind === 'image') {
            this.executeImageUpload(item.blockId, item.file, currentDocId);
          } else {
            this.executeVideoUpload(item.blockId, item.file, currentDocId);
          }
        }
      }
    }
  }

  private getFileExtension(fileName: string): string {
    const idx = fileName.lastIndexOf('.');
    return idx >= 0 ? fileName.slice(idx + 1).trim().toLowerCase() : '';
  }

  private isImageResourceFile(file: File): boolean {
    if (file.type?.startsWith('image/')) return true;
    const ext = this.getFileExtension(file.name);
    return ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'bmp', 'ico'].includes(ext);
  }

  private isVideoResourceFile(file: File): boolean {
    if (file.type?.startsWith('video/')) return true;
    const ext = this.getFileExtension(file.name);
    return ['mp4', 'webm', 'mov', 'm4v', 'ogg', 'ogv'].includes(ext);
  }

  private isMarkdownOrTextFile(file: File): boolean {
    const ext = this.getFileExtension(file.name);
    if (['md', 'markdown', 'mdx', 'txt', 'log'].includes(ext)) return true;
    return file.type === 'text/plain' || file.type === 'text/markdown';
  }

  private resolveDroppedCodeLanguage(file: File): string | null {
    const ext = this.getFileExtension(file.name);
    const extMap: Record<string, string> = {
      json: 'json',
      json5: 'json5',
      jsonc: 'json5',
      ts: 'typescript',
      tsx: 'tsx',
      js: 'javascript',
      mjs: 'javascript',
      cjs: 'javascript',
      jsx: 'jsx',
      py: 'python',
      java: 'java',
      kt: 'kotlin',
      kts: 'kotlin',
      go: 'go',
      rs: 'rust',
      cpp: 'cpp',
      cc: 'cpp',
      hpp: 'cpp',
      c: 'c',
      h: 'c',
      cs: 'csharp',
      sql: 'sql',
      graphql: 'graphql',
      gql: 'graphql',
      html: 'html',
      htm: 'html',
      xml: 'xml',
      css: 'css',
      scss: 'scss',
      sass: 'scss',
      yaml: 'yaml',
      yml: 'yaml',
      toml: 'toml',
      sh: 'bash',
      bash: 'bash',
      zsh: 'zsh',
      ps1: 'powershell',
      bat: 'cmd',
      cmd: 'cmd',
      php: 'php',
      rb: 'ruby',
      swift: 'swift',
      dart: 'dart',
      csv: 'csv',
      tsv: 'csv'
    };
    return extMap[ext] ?? null;
  }

  private extractDroppedUrls(dt: DataTransfer): string[] {
    const uriList = dt.getData('text/uri-list') || '';
    if (uriList.trim()) {
      const urls = uriList
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(l => l.length > 0 && !l.startsWith('#') && /^https?:\/\//i.test(l));
      if (urls.length > 0) return urls;
    }

    const plain = (dt.getData('text/plain') || '').trim();
    if (!plain) return [];
    const lines = plain.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length > 0 && lines.every(l => /^https?:\/\/\S+$/i.test(l))) {
      return lines;
    }
    return [];
  }

  private buildBlockFromDroppedUrl(url: string): DocBlock {
    const trimmed = url.trim();
    const ytMatch = trimmed.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
    if (ytMatch) {
      return {
        id: this.uid(),
        type: 'video',
        url: trimmed,
        embedType: 'youtube',
        embedId: ytMatch[1],
        layout: 'full',
        caption: ''
      };
    }

    const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeoMatch) {
      return {
        id: this.uid(),
        type: 'video',
        url: trimmed,
        embedType: 'vimeo',
        embedId: vimeoMatch[1],
        layout: 'full',
        caption: ''
      };
    }

    if (/\.(mp4|webm|mov|m4v|ogv?)(\?.*)?$/i.test(trimmed)) {
      return {
        id: this.uid(),
        type: 'video',
        url: trimmed,
        embedType: 'upload',
        layout: 'full',
        caption: ''
      };
    }

    if (/\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)(\?.*)?$/i.test(trimmed) || /^data:image\//i.test(trimmed)) {
      return {
        id: this.uid(),
        type: 'image',
        url: trimmed,
        alt: this.deriveLabelFromUrl(trimmed),
        caption: '',
        layout: 'full',
        radius: 'soft'
      };
    }

    const blockId = this.uid();
    const linkBlock: DocBlock = {
      id: blockId,
      type: 'link_card',
      url: trimmed,
      linkTitle: this.deriveLabelFromUrl(trimmed),
      linkDescription: ''
    };

    if (typeof this.docService.resolveUrlPreview === 'function') {
      this.docService.resolveUrlPreview(trimmed).subscribe({
        next: (preview) => {
          if (!preview || preview.blockedLocal) return;
          if (preview.directImage) {
            linkBlock.type = 'image';
            linkBlock.url = preview.url || trimmed;
            linkBlock.alt = preview.title || linkBlock.linkTitle || '';
            linkBlock.caption = '';
            linkBlock.layout = 'full';
            linkBlock.radius = 'soft';
          } else {
            linkBlock.linkTitle = preview.title?.trim() || linkBlock.linkTitle;
            linkBlock.linkDescription = preview.description?.trim() || linkBlock.linkDescription;
            linkBlock.posterUrl = preview.previewImageUrl || preview.faviconUrl || linkBlock.posterUrl;
          }
          if (this.blocks().some(b => b.id === blockId)) {
            this.blocks.update(list => list.map(b => (b.id === blockId ? { ...linkBlock } : b)));
            this.triggerAutosave();
          }
        },
        error: () => { /* Keep valid fallback link_card */ }
      });
    }

    return linkBlock;
  }

  private deriveLabelFromUrl(url: string): string {
    try {
      const parsed = new URL(url);
      const lastSeg = parsed.pathname.split('/').filter(Boolean).pop();
      return lastSeg ? decodeURIComponent(lastSeg) : parsed.hostname;
    } catch {
      return url;
    }
  }

  insertBlocksAtIndex(insertIndex: number, newBlocks: DocBlock[]): void {
    if (newBlocks.length === 0) return;
    const list = this.blocks();
    const clampedIndex = Math.max(0, Math.min(insertIndex, list.length));

    this.pushHistorySnapshot();
    this.blocks.update(prev => {
      const copy = [...prev];
      copy.splice(clampedIndex, 0, ...newBlocks);
      return copy;
    });
    this.ensureTrailingParagraph();

    const first = newBlocks[0];
    if (this.lastInsertedEditorBlockTimer) {
      clearTimeout(this.lastInsertedEditorBlockTimer);
    }
    this.lastInsertedEditorBlockId.set(first.id);
    this.lastInsertedEditorBlockTimer = setTimeout(() => {
      this.lastInsertedEditorBlockTimer = null;
      if (this.lastInsertedEditorBlockId() === first.id) {
        this.lastInsertedEditorBlockId.set(null);
      }
    }, 340);

    this.selectedBlockId.set(null);
    this.selectedBlockIds.set([]);
    this.closePlusMenuImmediately();
    this.focusedBlockId.set(first.id);
    if (!this.isNonTextBlock(first.type)) {
      const len = (first.text || '').length;
      this.lastCaret.set({ blockId: first.id, start: len, end: len });
      this.focusEditableBlockEdge(first.id, 'end');
    }
    this.onBlockContentChange();
  }

  private uid(): string {
    return 'b_' + Math.random().toString(36).substr(2, 9);
  }
}
