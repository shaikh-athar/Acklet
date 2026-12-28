// apps/tool-pdf/src/components/pdf-page-editor.component.ts
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HlmButtonImports, HlmInputImports, TsIconComponent, TsTooltipDirective } from '@acklet/tool-shell';
import { PDF_WORKSPACE_SHARED_STYLES } from '../pages/pdf-workspace.styles';
import {
  PdfPagePlanEntry,
  PdfPageRotationDelta,
  applyPageToggleSelection,
  createDefaultPagePlan,
  formatPageNumbersToRange,
  getPagePlanEditSummary,
  isEntryExcludedByBlankFilter,
  isEntryInactiveInOutput,
  normalizeRotationDelta,
  parseRangeToSelectedSet
} from '../core/pdf-common';
import { PdfThumbnailSession } from '../core/pdf-thumbnails';
import { PdfPointerDragSession } from '../core/pdf-drag-reorder';

import { TranslocoPipe } from '@jsverse/transloco';
/**
 * In-place PDF Page Editor (used inside Merge & Split Input Workspaces).
 * Non-destructive: stores { sourcePageIndex, rotation, deleted } plan without mutating original bytes.
 */
@Component({
  selector: 'app-pdf-page-editor',
  standalone: true,
  imports: [CommonModule, HlmButtonImports, HlmInputImports, TsIconComponent, TsTooltipDirective, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      #editorSection
      [class]="inlineRangeMode() ? 'page-inline-range-shell' : (organizeMode() || rotateOnlyMode()) ? 'page-organize-shell' : 'pdf-workspace-card page-editor-card'"
      role="region"
      [attr.aria-label]="inlineRangeMode() ? 'Click thumbnails to select pages' : organizeMode() ? 'Organize PDF pages' : rotateOnlyMode() ? 'Rotate individual PDF pages' : 'Edit pages for ' + fileName()"
    >
      @if (!inlineRangeMode() && !organizeMode() && !rotateOnlyMode()) {
        <header class="workspace-header">
          <div class="page-editor-header-left">
            <button
              type="button"
              hlmBtn variant="ghost"
              size="sm"
              (click)="back.emit()"
              [tsTooltip]="'pdf.pdfPageEditor.returnToWorkspace' | transloco"
            >
              <ts-icon name="arrow-left" [size]="15" />
              <span>{{ 'common.actions.back' | transloco }}</span>
            </button>

            <div class="workspace-title-group">
              <div class="file-row-title-row">
                <h2 class="workspace-title page-editor-title" [title]="fileName()">{{ fileName() }}</h2>
                @if (!pickerMode() && hasEdits()) {
                  <span class="seq-syntax-tag">{{ 'pdf.pdfPageEditor.edited' | transloco }}</span>
                }
              </div>
              <span class="workspace-meta-line">
                @if (pickerMode()) {
                  Pick pages to include in output
                } @else {
                  {{ activeCount() }} of {{ pageCount() }} {{ pageCount() === 1 ? 'page' : 'pages' }} active@if (editSummary().detailLabel) { &middot; {{ editSummary().detailLabel }} }
                }
              </span>
            </div>
          </div>

          <div class="page-editor-header-hints">
            @if (!pickerMode()) {
              <span class="pdf-hint-chip">{{ 'pdf.pdfPageEditor.dragHandleToReorder' | transloco }}</span>
            }
            <span class="pdf-hint-chip">{{ 'pdf.pdfPageEditor.clickOrShiftClickToSelect' | transloco }}</span>
          </div>
        </header>

        <!-- Item 2: Two-way synced range bar + single crisp selection count -->
        <div class="page-selection-panel">
          <div class="page-selection-meta-row">
            <label class="control-label" [attr.for]="rangeInputId">{{ 'pdf.pdfPageEditor.selectedPages' | transloco }}</label>
            <div class="page-selection-meta-right">
              <span class="seq-file-badge" aria-live="polite">
                <span>{{ selectionCountText() }}</span>
              </span>
              @if (selectedPages().size > 0) {
                <button
                  type="button"
                  hlmBtn variant="ghost"
                  size="xs"
                  (click)="clearSelection()"
                >
                  {{ 'common.actions.clear' | transloco }}
                </button>
              }
            </div>
          </div>
          <input
            [id]="rangeInputId"
            hlmInput type="text"
            [value]="rangeInputText()"
            (input)="onRangeTextInput($any($event.target).value)"
            [placeholder]="'pdf.pdfPageEditor.clickThumbnailsBelowOrTypeRanges' | transloco"
            [attr.aria-label]="'pdf.pdfPageEditor.selectedPageRangeAria' | transloco"
          />
        </div>
      } @else if (inlineRangeMode()) {
        <div class="inline-range-status-row">
          <div class="page-editor-header-hints">
            <span class="pdf-hint-chip">{{ 'pdf.pdfPageEditor.clickOrShiftClickThumbnails' | transloco }}</span>
            <span class="pdf-hint-chip">{{ 'pdf.pdfPageEditor.tabSpace' | transloco }}</span>
          </div>
          <span class="seq-file-badge" aria-live="polite">
            <span>{{ selectionCountText() }}</span>
          </span>
        </div>
      }

      @if (!inlineRangeMode() && !pickerMode() && !rotateOnlyMode() && (activeCount() <= 1 || lastPageNotice())) {
        <p class="field-error-text" role="status">
          {{ lastPageNotice() || 'At least 1 page must remain.' }}
        </p>
      }

      <div
        #gridContainer
        class="page-editor-grid"
        [class.is-inline-compact]="inlineRangeMode()"
        [class.is-organize-grid]="organizeMode()"
        role="list"
        [attr.aria-label]="'pdf.pdfPageEditor.pdfPagesGridAria' | transloco"
      >
        @for (entry of visibleEntries(); track entry.sourcePageIndex; let i = $index) {
          @let activePos = activePositionMap().get(entry.sourcePageIndex) ?? null;
          @let isBlankExcluded = !entry.deleted && isBlankFiltered(entry);
          @let isInactive = entry.deleted || isBlankExcluded;
          @let isSelected = activePos !== null && selectedPages().has(activePos);
          <div
            class="page-editor-card-item"
            role="listitem"
            [attr.data-page-src]="entry.sourcePageIndex"
            [attr.data-editor-idx]="i"
            [class.is-deleted]="entry.deleted"
            [class.is-blank-excluded]="isBlankExcluded"
            [class.is-selected]="isSelected"
            [class.is-dragging]="draggingIndex() === i && pointerDraggingIndex() === null"
            [class.is-drag-placeholder]="pointerDraggingIndex() === i"
            [class.is-just-dropped]="recentlyDroppedSourcePage() === entry.sourcePageIndex"
            [class.is-drag-target]="dragOverIndex() === i && draggingIndex() !== i"
            (dragover)="onCardDragOver($event, i)"
            (drop)="onCardDrop($event, i)"
          >
            <div
              class="page-card-top-row"
              [class.is-grab-zone]="!pickerMode() && !inlineRangeMode() && !rotateOnlyMode() && !isInactive"
              (pointerdown)="onCardPointerDown($event, i)"
            >
              @if (organizeMode()) {
                @if (entry.deleted) {
                  <span class="page-card-deleted-label">{{ 'pdf.pdfPageEditor.originalPageMiddotDeleted' | transloco : { v0: (entry.sourcePageIndex) } }}</span>
                } @else {
                  <span class="file-index-badge" [attr.aria-label]="'Position ' + activePos">{{ activePos }}</span>
                  <span class="page-card-orig-label">{{ 'pdf.pdfPageEditor.originalPage' | transloco : { v0: (entry.sourcePageIndex) } }}</span>
                }
              } @else {
                @if (entry.deleted) {
                  <span class="page-card-deleted-label">{{ 'pdf.pdfPageEditor.origMiddotDeleted' | transloco : { v0: (entry.sourcePageIndex) } }}</span>
                } @else if (isBlankExcluded) {
                  <span class="page-card-blank-label">{{ 'pdf.pdfPageEditor.orig' | transloco : { v0: (entry.sourcePageIndex) } }}</span>
                  <span class="page-blank-badge">{{ 'pdf.pdfPageEditor.blank' | transloco }}</span>
                } @else {
                  <span class="file-index-badge" [attr.aria-label]="'Edited page ' + activePos">{{ activePos }}</span>
                }
              }

              @if (entry.rotation !== 0 && !isInactive) {
                <span class="page-rotation-badge">{{ 'pdf.pdfPageEditor.deg' | transloco : { v0: (entry.rotation) } }}</span>
              }
            </div>

            <button
              type="button"
              class="page-card-thumb-frame"
              [class.is-selectable]="!isInactive && !organizeMode() && !rotateOnlyMode()"
              [disabled]="isInactive"
              [attr.tabindex]="isInactive || organizeMode() || rotateOnlyMode() ? -1 : 0"
              [attr.aria-pressed]="organizeMode() || rotateOnlyMode() ? null : isSelected"
              [attr.aria-label]="entry.deleted ? 'Deleted original page ' + entry.sourcePageIndex : isBlankExcluded ? 'Blank page ' + entry.sourcePageIndex : (organizeMode() || rotateOnlyMode()) ? 'Original page ' + entry.sourcePageIndex : 'Select page ' + activePos"
              (click)="!organizeMode() && !rotateOnlyMode() && onThumbClick($event, activePos)"
              (keydown)="!organizeMode() && !rotateOnlyMode() && onThumbKeydown($event, activePos)"
            >
              @if (thumbUrls().get(entry.sourcePageIndex); as thumbUrl) {
                <img
                  [src]="thumbUrl"
                  [alt]="'Page ' + entry.sourcePageIndex"
                  class="page-card-thumb-img"
                  [style.transform]="'rotate(' + entry.rotation + 'deg)'"
                  draggable="false"
                />
              } @else {
                <div class="page-card-thumb-placeholder">
                  <span>Page {{ activePos ?? entry.sourcePageIndex }}</span>
                </div>
              }
            </button>

            @if (!pickerMode() && !inlineRangeMode()) {
              <div class="page-card-actions-bar">
                @if (entry.deleted) {
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="xs"
                    (click)="undoDelete(i)"
                  >
                    <ts-icon name="rotate-ccw" [size]="13" />
                    <span>{{ 'pdf.compressPanel.undo' | transloco }}</span>
                  </button>
                } @else if (isBlankExcluded) {
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="xs"
                    [tsTooltip]="'pdf.pdfPageEditor.keepThisBlankPageInOutput' | transloco"
                    (click)="restoreBlankPage(i)"
                  >
                    <ts-icon name="rotate-ccw" [size]="13" />
                    <span>{{ 'pdf.pdfPageEditor.restore' | transloco }}</span>
                  </button>
                } @else {
                  @if (!rotateOnlyMode()) {
                    <button
                      type="button"
                      class="drag-handle-btn page-card-drag-handle"
                      (pointerdown)="onCardPointerDown($event, i)"
                      (touchstart)="onTouchDragStart($event, i)"
                      (touchmove)="onTouchDragMove($event)"
                      (touchend)="onTouchDragEnd()"
                      [attr.aria-label]="'Drag original page ' + entry.sourcePageIndex + ' to reorder'"
                      [tsTooltip]="'pdf.pdfPageEditor.dragToReorder' | transloco"
                    >
                      <ts-icon name="grip-vertical" [size]="14" />
                    </button>
                  }

                  @if (organizeMode()) {
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="icon-sm"
                      class="page-touch-move-btn"
                      [disabled]="i === 0"
                      (click)="moveEarlier(i)"
                      [attr.aria-label]="'Move original page ' + entry.sourcePageIndex + ' up'"
                      [tsTooltip]="'pdf.pdfPageEditor.moveEarlier' | transloco"
                    >
                      <ts-icon name="arrow-up" [size]="14" />
                    </button>

                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="icon-sm"
                      class="page-touch-move-btn"
                      [disabled]="i === visibleEntries().length - 1"
                      (click)="moveLater(i)"
                      [attr.aria-label]="'Move original page ' + entry.sourcePageIndex + ' down'"
                      [tsTooltip]="'pdf.pdfPageEditor.moveLater' | transloco"
                    >
                      <ts-icon name="arrow-down" [size]="14" />
                    </button>
                  }

                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="icon-sm"
                    (click)="rotateLeft(i)"
                    [attr.aria-label]="'Rotate page ' + entry.sourcePageIndex + ' left'"
                    [tsTooltip]="'pdf.pdfPageEditor.rotateLeft90' | transloco"
                  >
                    <ts-icon name="rotate-ccw" [size]="14" />
                  </button>

                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="icon-sm"
                    (click)="rotateRight(i)"
                    [attr.aria-label]="'Rotate page ' + entry.sourcePageIndex + ' right'"
                    [tsTooltip]="'pdf.pdfPageEditor.rotateRight90' | transloco"
                  >
                    <ts-icon name="rotate-cw" [size]="14" />
                  </button>

                  @if (!rotateOnlyMode()) {
                    <button
                      type="button"
                      hlmBtn variant="ghost"
                      size="icon-sm"
                      class="pdf-danger-outline-btn is-icon-only"
                      [disabled]="activeCount() <= 1"
                      (click)="deletePage(i)"
                      [attr.aria-label]="'Delete page ' + entry.sourcePageIndex"
                      [tsTooltip]="activeCount() <= 1 ? 'At least 1 page must remain' : 'Delete page'"
                    >
                      <ts-icon name="trash-2" [size]="14" />
                    </button>
                  }
                }
              </div>
            }
          </div>
        }
      </div>

      @if (!inlineRangeMode() && !organizeMode() && !rotateOnlyMode()) {
        <footer class="workspace-footer-actions">
          @if (pickerMode()) {
            <button
              type="button"
              hlmBtn variant="ghost"
              size="sm"
              (click)="back.emit()"
            >
              <span>{{ 'common.actions.cancel' | transloco }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="default"
              [disabled]="selectedPages().size === 0"
              (click)="confirmPickedRange()"
            >
              <ts-icon name="check" [size]="16" />
              <span>{{ 'pdf.pdfPageEditor.confirmSelection' | transloco }}</span>
            </button>
          } @else {
            <button
              type="button"
              hlmBtn variant="ghost"
              size="sm"
              class="pdf-danger-outline-btn"
              [disabled]="!hasEdits()"
              (click)="resetEdits()"
            >
              <ts-icon name="rotate-ccw" [size]="14" />
              <span>{{ 'pdf.pdfPageEditor.resetEdits' | transloco }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="default"
              (click)="done.emit()"
            >
              <ts-icon name="check" [size]="16" />
              <span>{{ 'common.status.done' | transloco }}</span>
            </button>
          }
        </footer>
      }
    </section>
  `,
  styles: [PDF_WORKSPACE_SHARED_STYLES, `
    .page-editor-card {
      max-width: 920px;
    }

    .page-editor-header-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1;
    }

    .page-editor-header-hints {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .page-editor-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      max-width: 420px;
    }

    .page-selection-panel {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 12px 14px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 24%, transparent);
      border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
    }

    :host-context([data-theme="dark"]) .page-selection-panel,
    [data-theme="dark"] .page-selection-panel {
      background: color-mix(in srgb, var(--ts-glass, #1C2029) 32%, transparent);
      border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.1));
    }

    .page-selection-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .page-selection-meta-right {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .page-editor-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(146px, 1fr));
      gap: 12px;
      max-height: min(46dvh, 420px);
      overflow-y: auto;
      padding: 4px 2px;
    }

    .page-editor-grid.is-inline-compact {
      grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
      max-height: 290px;
      gap: 8px;
    }

    .page-organize-shell {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
    }

    .page-editor-grid.is-organize-grid {
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      max-height: none;
      overflow-y: visible;
      gap: 12px;
      padding: 2px;
    }

    .page-card-orig-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-3, #64748B);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
      min-width: 0;
    }

    :host-context([data-theme="dark"]) .page-card-orig-label,
    [data-theme="dark"] .page-card-orig-label {
      color: #94A3B8;
    }

    .page-touch-move-btn {
      display: none;
    }

    @media (hover: none), (pointer: coarse) {
      .page-touch-move-btn {
        display: inline-flex !important;
      }

      .page-editor-grid.is-organize-grid .page-card-actions-bar {
        flex-wrap: wrap;
        justify-content: center;
        gap: 6px;
      }

      .page-editor-grid.is-organize-grid .page-card-actions-bar button {
        min-width: 44px;
        min-height: 44px;
      }
    }

    @media (max-width: 1023px) and (min-width: 640px) {
      .page-editor-grid.is-organize-grid {
        grid-template-columns: repeat(3, minmax(140px, 1fr));
      }
    }

    @media (min-width: 860px) and (max-width: 1023px) {
      .page-editor-grid.is-organize-grid {
        grid-template-columns: repeat(4, minmax(140px, 1fr));
      }
    }

    @media (min-width: 1024px) {
      .page-editor-grid.is-organize-grid {
        grid-template-columns: repeat(auto-fill, minmax(148px, 1fr));
      }
    }

    .page-inline-range-shell {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 24%, transparent);
      border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
    }

    :host-context([data-theme="dark"]) .page-inline-range-shell,
    [data-theme="dark"] .page-inline-range-shell {
      background: color-mix(in srgb, var(--ts-glass, #1C2029) 32%, transparent);
      border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.1));
    }

    .inline-range-status-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .page-editor-card-item {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 30%, transparent);
      border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.1));
      transition: border-color 140ms ease, opacity 140ms ease, background-color 140ms ease;
    }

    :host-context([data-theme="dark"]) .page-editor-card-item,
    [data-theme="dark"] .page-editor-card-item {
      background: color-mix(in srgb, var(--ts-glass, #1C2029) 38%, transparent);
      border-color: var(--ts-glass-border, rgba(255, 255, 255, 0.12));
    }

    .page-editor-card-item.is-dragging {
      opacity: 0.5;
    }

    .page-editor-card-item.is-drag-target {
      border-color: var(--tool-accent, #2563EB);
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.1));
    }

    .page-editor-card-item.is-selected {
      border: 2px solid var(--tool-accent, #2563EB);
      box-shadow: 0 0 0 3px var(--tool-accent-soft, rgba(37, 99, 235, 0.14));
      background: color-mix(in srgb, var(--tool-accent-soft, rgba(37, 99, 235, 0.12)) 55%, transparent);
    }

    .page-selection-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .page-selection-input-col {
      flex: 1 1 220px;
      min-width: 0;
    }

    .page-editor-card-item.is-deleted,
    .page-editor-card-item.is-blank-excluded {
      opacity: 0.56;
      border-style: dashed;
    }

    .page-card-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      min-height: 24px;
    }

    .page-card-top-row.is-grab-zone {
      cursor: grab;
      touch-action: none;
    }

    .page-card-top-row.is-grab-zone:active {
      cursor: grabbing;
    }

    .page-card-deleted-label {
      font-size: 11.5px;
      font-weight: 600;
      text-decoration: line-through;
      color: var(--text-3, #64748B);
    }

    .page-card-blank-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-3, #64748B);
    }

    .page-blank-badge {
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: var(--ts-glass, rgba(15, 23, 42, 0.06));
      color: var(--text-2, #475569);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.14));
    }

    :host-context([data-theme="dark"]) .page-blank-badge,
    [data-theme="dark"] .page-blank-badge {
      color: #CBD5E1;
      border-color: rgba(255, 255, 255, 0.16);
    }

    .page-rotation-badge {
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.12));
      color: var(--tool-accent, #2563EB);
      border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.25));
    }

    .page-card-thumb-frame {
      width: 100%;
      aspect-ratio: 3 / 4;
      border-radius: 8px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.1));
      background: #FFFFFF;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }

    .page-card-thumb-frame.is-selectable {
      cursor: pointer;
    }

    .page-card-thumb-frame.is-selectable:focus:not(:focus-visible) {
      outline: none;
    }

    .page-card-thumb-frame.is-selectable:focus-visible {
      outline: 2px solid var(--tool-accent, #2563EB);
      outline-offset: 2px;
    }

    :host-context([data-theme="dark"]) .page-card-thumb-frame,
    [data-theme="dark"] .page-card-thumb-frame {
      background: #0F1012;
      border-color: rgba(255, 255, 255, 0.12);
    }

    .page-card-thumb-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      transition: transform 160ms ease;
      display: block;
    }

    .page-editor-card-item.is-deleted .page-card-thumb-img {
      filter: grayscale(1);
      opacity: 0.45;
    }

    .page-card-thumb-placeholder {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-3, #64748B);
    }

    .page-card-actions-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }

    .page-card-drag-handle {
      width: 24px;
      height: 30px;
    }

    @media (max-width: 640px) {
      .page-editor-grid {
        grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
      }

      .page-editor-grid.is-organize-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }

      .page-editor-grid.is-organize-grid .page-card-actions-bar {
        flex-wrap: wrap;
        justify-content: center;
        gap: 6px;
      }

      .page-editor-grid.is-organize-grid .page-card-actions-bar button {
        min-width: 44px;
        min-height: 44px;
      }

      .page-touch-move-btn {
        display: inline-flex !important;
      }

      .page-editor-title {
        max-width: 180px;
      }
    }
  `]
})
export class PdfPageEditorComponent implements OnChanges, AfterViewInit, OnDestroy {
  readonly fileId = input<string>('');
  readonly fileName = input<string>('document.pdf');
  readonly bytes = input<Uint8Array>(new Uint8Array());
  readonly pageCount = input<number>(0);
  readonly pagePlan = input<PdfPagePlanEntry[]>([]);
  readonly thumbnailCache = input<Map<number, string> | undefined>(undefined);
  readonly pickerMode = input<boolean>(false);
  readonly inlineRangeMode = input<boolean>(false);
  readonly organizeMode = input<boolean>(false);
  readonly rotateOnlyMode = input<boolean>(false);
  readonly initialRangeText = input<string>('');
  readonly removeBlankPagesEnabled = input<boolean>(false);
  readonly rangeInputId = `page-sel-${Math.random().toString(36).slice(2, 8)}`;

  readonly planChange = output<PdfPagePlanEntry[]>();
  readonly rangeConfirm = output<string>();
  readonly rangeTextChange = output<string>();
  readonly back = output<void>();
  readonly done = output<void>();

  readonly editorSection = viewChild<ElementRef<HTMLElement>>('editorSection');
  readonly gridContainer = viewChild<ElementRef<HTMLElement>>('gridContainer');

  readonly entries = signal<PdfPagePlanEntry[]>([]);
  readonly selectedPages = signal<Set<number>>(new Set());
  readonly rangeInputText = signal<string>('');
  readonly thumbUrls = signal<Map<number, string>>(new Map());
  readonly draggingIndex = signal<number | null>(null);
  readonly pointerDraggingIndex = signal<number | null>(null);
  readonly dragOverIndex = signal<number | null>(null);
  readonly recentlyDroppedSourcePage = signal<number | null>(null);
  readonly lastPageNotice = signal<string | null>(null);

  private readonly cdr = inject(ChangeDetectorRef, { optional: true });
  private selectionAnchorPage: number | null = null;
  private touchDragIndex: number | null = null;
  private thumbSession: PdfThumbnailSession | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private readonly pointerDragSession = new PdfPointerDragSession();
  private dropSettleTimer: ReturnType<typeof setTimeout> | null = null;

  readonly visibleEntries = computed(() => {
    const excludeBlank = this.removeBlankPagesEnabled();
    return (this.pickerMode() || this.inlineRangeMode())
      ? this.entries().filter(e => !isEntryInactiveInOutput(e, excludeBlank))
      : this.entries();
  });

  readonly selectionCountText = computed(() => {
    const count = this.selectedPages().size;
    return `${count} ${count === 1 ? 'page' : 'pages'} selected`;
  });

  readonly activeCount = computed(() => {
    const excludeBlank = this.removeBlankPagesEnabled();
    return this.entries().filter(e => !isEntryInactiveInOutput(e, excludeBlank)).length;
  });

  readonly activePositionMap = computed(() => {
    const excludeBlank = this.removeBlankPagesEnabled();
    const map = new Map<number, number>();
    let order = 1;
    for (const entry of this.entries()) {
      if (!isEntryInactiveInOutput(entry, excludeBlank)) {
        map.set(entry.sourcePageIndex, order++);
      }
    }
    return map;
  });

  readonly editSummary = computed(() =>
    getPagePlanEditSummary(
      this.pageCount() || this.entries().length,
      this.entries(),
      this.removeBlankPagesEnabled()
    )
  );

  readonly hasEdits = computed(() => this.editSummary().edited);

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['fileId'] || changes['bytes'] || changes['pageCount']) {
      this.initThumbSession();
    }

    if (changes['pagePlan'] || changes['pageCount'] || changes['fileId']) {
      const incoming = this.pagePlan();
      const total = this.pageCount();
      if (incoming && incoming.length > 0) {
        this.entries.set(incoming.map(e => ({ ...e })));
      } else {
        this.entries.set(createDefaultPagePlan(total));
      }
      this.lastPageNotice.set(null);
      queueMicrotask(() => this.observeVisibleCards());
    }

    if (changes['initialRangeText'] || changes['pickerMode'] || changes['fileId']) {
      const initial = this.initialRangeText() || '';
      if (initial !== this.rangeInputText() || changes['fileId'] || changes['pickerMode']) {
        this.rangeInputText.set(initial);
        this.selectedPages.set(parseRangeToSelectedSet(initial, this.activeCount() || this.pageCount()));
        if (changes['fileId'] || changes['pickerMode']) {
          this.selectionAnchorPage = null;
        }
      }
    }
  }

  ngAfterViewInit(): void {
    this.initThumbSession();
    this.observeVisibleCards();
  }

  ngOnDestroy(): void {
    if (this.dropSettleTimer) {
      clearTimeout(this.dropSettleTimer);
      this.dropSettleTimer = null;
    }
    this.pointerDragSession.destroy();
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.thumbSession?.destroy();
    this.thumbSession = null;
  }

  rotateLeft(index: number): void {
    this.rotateBy(index, -90);
  }

  rotateRight(index: number): void {
    this.rotateBy(index, 90);
  }

  private rotateBy(index: number, delta: number): void {
    const list = this.entries();
    const target = list[index];
    if (!target || target.deleted) return;
    const nextAngle: PdfPageRotationDelta = normalizeRotationDelta(target.rotation + delta);
    const updated = list.map((item, idx) =>
      idx === index ? { ...item, rotation: nextAngle } : item
    );
    this.commitEntries(updated);
  }

  deletePage(index: number): void {
    if (this.activeCount() <= 1) {
      this.lastPageNotice.set('At least 1 page must remain.');
      return;
    }
    const list = this.entries();
    if (!list[index] || list[index].deleted) return;
    this.lastPageNotice.set(null);
    const updated = list.map((item, idx) =>
      idx === index ? { ...item, deleted: true } : item
    );
    this.commitEntries(updated);
  }

  undoDelete(index: number): void {
    const list = this.entries();
    if (!list[index] || !list[index].deleted) return;
    this.lastPageNotice.set(null);
    const updated = list.map((item, idx) =>
      idx === index ? { ...item, deleted: false } : item
    );
    this.commitEntries(updated);
  }

  restoreBlankPage(index: number): void {
    const list = this.entries();
    if (!list[index]) return;
    this.lastPageNotice.set(null);
    const updated = list.map((item, idx) =>
      idx === index ? { ...item, keepBlankOverride: true } : item
    );
    this.commitEntries(updated);
  }

  isBlankFiltered(entry: PdfPagePlanEntry): boolean {
    return isEntryExcludedByBlankFilter(entry, this.removeBlankPagesEnabled());
  }

  reorderPage(fromIndex: number, toIndex: number): void {
    const list = this.entries();
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    const updated = [...list];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    this.commitEntries(updated);
  }

  moveEarlier(index: number): void {
    if (index <= 0) return;
    this.reorderPage(index, index - 1);
  }

  moveLater(index: number): void {
    if (index < 0 || index >= this.entries().length - 1) return;
    this.reorderPage(index, index + 1);
  }

  reverseOrder(): void {
    const list = this.entries();
    if (list.length <= 1) return;
    this.commitEntries([...list].reverse());
  }

  rotateAll(delta: number = 90): void {
    const list = this.entries();
    if (list.length === 0) return;
    const updated = list.map(entry =>
      entry.deleted
        ? entry
        : { ...entry, rotation: normalizeRotationDelta(entry.rotation + delta) }
    );
    this.commitEntries(updated);
  }

  resetEdits(): void {
    this.lastPageNotice.set(null);
    const total = this.pageCount() || this.entries().length;
    const reset = createDefaultPagePlan(total);
    this.commitEntries(reset);
  }

  private commitEntries(updated: PdfPagePlanEntry[]): void {
    this.entries.set(updated);
    this.planChange.emit(updated.map(e => ({ ...e })));
  }

  // ── Item 2: Click-to-Select, Shift+Click Range & Space Keyboard Toggle ──
  onThumbClick(event: MouseEvent | { shiftKey?: boolean }, editedPageNumber: number | null): void {
    if (editedPageNumber === null) return;
    this.togglePageSelection(editedPageNumber, Boolean(event.shiftKey));
  }

  onThumbKeydown(event: KeyboardEvent, editedPageNumber: number | null): void {
    if (editedPageNumber === null) return;
    if (event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      this.togglePageSelection(editedPageNumber, event.shiftKey);
    }
  }

  togglePageSelection(editedPageNumber: number, shiftKey = false): void {
    const maxPage = this.activeCount() || this.entries().length;
    const nextState = applyPageToggleSelection(
      this.selectedPages(),
      editedPageNumber,
      shiftKey,
      this.selectionAnchorPage,
      maxPage
    );
    this.selectionAnchorPage = nextState.nextAnchor;
    this.selectedPages.set(nextState.selected);
    const formatted = formatPageNumbersToRange(nextState.selected);
    this.rangeInputText.set(formatted);
    this.rangeTextChange.emit(formatted);
  }

  onRangeTextInput(rawText: string): void {
    this.rangeInputText.set(rawText);
    const maxPage = this.activeCount() || this.entries().length;
    this.selectedPages.set(parseRangeToSelectedSet(rawText, maxPage));
    this.selectionAnchorPage = null;
    this.rangeTextChange.emit(rawText);
  }

  clearSelection(): void {
    this.selectedPages.set(new Set());
    this.rangeInputText.set('');
    this.selectionAnchorPage = null;
    this.rangeTextChange.emit('');
  }

  confirmPickedRange(): void {
    const formatted = formatPageNumbersToRange(this.selectedPages()) || this.rangeInputText().trim();
    this.rangeConfirm.emit(formatted);
  }

  // ── Tactile Pointer + FLIP + Drop-Settle Drag Reordering ──
  onCardPointerDown(event: PointerEvent, index: number): void {
    if (this.pickerMode() || this.inlineRangeMode() || this.rotateOnlyMode()) return;
    const entry = this.entries()[index];
    if (!entry || entry.deleted || this.isBlankFiltered(entry)) return;
    if (this.entries().length <= 1) return;

    const grid = this.gridContainer()?.nativeElement;
    const host = this.editorSection()?.nativeElement ?? grid;
    this.pointerDragSession.start({
      event,
      index,
      container: grid,
      overlayHost: host,
      itemSelector: '.page-editor-card-item',
      keyAttribute: 'data-page-src',
      scrollContainer: grid,
      tiltDegrees: 1.5,
      touchHoldDelayMs: this.organizeMode() ? 150 : 0,
      onMove: (fromIdx, toIdx) => {
        this.reorderPage(fromIdx, toIdx);
        this.cdr?.detectChanges();
      },
      onActiveIndexChange: activeIdx => {
        this.pointerDraggingIndex.set(activeIdx);
        this.draggingIndex.set(activeIdx);
        this.dragOverIndex.set(activeIdx);
      },
      onSettled: key => {
        const srcNum = key ? Number.parseInt(key, 10) : Number.NaN;
        if (Number.isFinite(srcNum)) {
          this.triggerCardDropSettle(srcNum);
        }
      }
    });
  }

  private triggerCardDropSettle(sourcePageIndex: number): void {
    if (this.dropSettleTimer) {
      clearTimeout(this.dropSettleTimer);
    }
    this.recentlyDroppedSourcePage.set(null);
    queueMicrotask(() => {
      this.recentlyDroppedSourcePage.set(sourcePageIndex);
    });
    this.dropSettleTimer = setTimeout(() => {
      this.recentlyDroppedSourcePage.set(null);
      this.dropSettleTimer = null;
    }, 380);
  }

  // ── Drag & Touch Reordering (Keyboard/Fallback & Unit Test Hooks) ──
  onCardDragStart(event: DragEvent, index: number): void {
    this.draggingIndex.set(index);
    this.dragOverIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onCardDragOver(event: DragEvent, index: number): void {
    if (this.draggingIndex() === null) return;
    event.preventDefault();
    if (this.dragOverIndex() !== index) {
      this.dragOverIndex.set(index);
    }
  }

  onCardDrop(event: DragEvent, targetIndex: number): void {
    event.preventDefault();
    const fromIndex = this.draggingIndex();
    const movedSrc = fromIndex !== null ? this.entries()[fromIndex]?.sourcePageIndex ?? null : null;
    this.onCardDragEnd();
    if (fromIndex !== null && fromIndex !== targetIndex) {
      this.reorderPage(fromIndex, targetIndex);
      if (movedSrc !== null) {
        this.triggerCardDropSettle(movedSrc);
      }
    }
  }

  onCardDragEnd(): void {
    this.draggingIndex.set(null);
    this.pointerDraggingIndex.set(null);
    this.dragOverIndex.set(null);
  }

  onTouchDragStart(_event: TouchEvent, index: number): void {
    this.touchDragIndex = index;
    this.draggingIndex.set(index);
    this.dragOverIndex.set(index);
  }

  onTouchDragMove(event: TouchEvent): void {
    if (this.touchDragIndex === null || typeof document === 'undefined') return;
    const touch = event.touches[0];
    if (!touch) return;
    event.preventDefault();

    const el = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement | null;
    const cardEl = el?.closest?.('[data-editor-idx]') as HTMLElement | null;
    if (cardEl) {
      const attr = cardEl.getAttribute('data-editor-idx');
      const targetIndex = attr ? Number.parseInt(attr, 10) : -1;
      if (targetIndex >= 0 && targetIndex < this.entries().length && targetIndex !== this.touchDragIndex) {
        this.reorderPage(this.touchDragIndex, targetIndex);
        this.touchDragIndex = targetIndex;
        this.draggingIndex.set(targetIndex);
        this.dragOverIndex.set(targetIndex);
      }
    }
  }

  onTouchDragEnd(): void {
    this.touchDragIndex = null;
    this.onCardDragEnd();
  }

  // ── Lazy Cached Thumbnail Rendering via IntersectionObserver ──
  private initThumbSession(): void {
    const rawBytes = this.bytes();
    if (!rawBytes || rawBytes.byteLength === 0) return;

    this.thumbSession?.destroy();
    const cache = this.thumbnailCache() ?? new Map<number, string>();
    this.thumbSession = new PdfThumbnailSession(rawBytes, cache, 168);
    if (cache.size > 0) {
      this.thumbUrls.set(new Map(cache));
    } else {
      this.thumbUrls.set(new Map());
    }
  }

  private observeVisibleCards(): void {
    const container = this.gridContainer()?.nativeElement;
    if (!container) return;

    this.intersectionObserver?.disconnect();
    if (typeof IntersectionObserver === 'undefined') {
      // Fallback: render first batch synchronously/lazily without blocking
      const firstBatch = this.entries().slice(0, 12);
      for (const entry of firstBatch) {
        void this.ensurePageThumbRendered(entry.sourcePageIndex);
      }
      return;
    }

    this.intersectionObserver = new IntersectionObserver(
      (observerEntries) => {
        for (const item of observerEntries) {
          if (!item.isIntersecting) continue;
          const pageAttr = (item.target as HTMLElement).getAttribute('data-page-src');
          const pageNum = pageAttr ? Number.parseInt(pageAttr, 10) : 0;
          if (pageNum > 0) {
            this.intersectionObserver?.unobserve(item.target);
            void this.ensurePageThumbRendered(pageNum);
          }
        }
      },
      { root: container, rootMargin: '140px' }
    );

    const cards = container.querySelectorAll('[data-page-src]');
    cards.forEach(card => this.intersectionObserver?.observe(card));
  }

  private async ensurePageThumbRendered(pageNumber: number): Promise<void> {
    if (!this.thumbSession) return;
    const cached = this.thumbSession.getCached(pageNumber);
    if (cached) {
      if (!this.thumbUrls().has(pageNumber)) {
        this.thumbUrls.update(m => {
          const next = new Map(m);
          next.set(pageNumber, cached);
          return next;
        });
      }
      return;
    }

    const url = await this.thumbSession.renderPage(pageNumber);
    if (url) {
      this.thumbUrls.update(m => {
        const next = new Map(m);
        next.set(pageNumber, url);
        return next;
      });
    }
  }
}
