// apps/tool-pdf/src/components/merge-panel.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  TsIconComponent,
  TsFileDropzoneComponent,
  TsProgressBarComponent,
  ToastService,
  TsResultCardComponent,
  HlmButton
} from '@acklet/tool-shell';
import { downloadBlob, formatBytes, getFileFingerprint } from '@acklet/shared';
import {
  PDF_MAX_FILE_SIZE_BYTES,
  PDF_MAX_FILE_SIZE_MB,
  PDF_MAX_MERGE_FILES,
  PDF_MAX_PAGES,
  PdfOperationError,
  inspectPdfFile
} from '../core/pdf-common';
import { MergePdfResult, mergePdfs } from '../core/merge';
import { renderFirstPageThumbnail, renderPdfThumbnails } from '../core/pdf-thumbnails';
import { unlockPdfWithPassword } from '../core/pdf-crypto';
import { PdfUnlockPromptComponent } from './pdf-unlock-prompt.component';

import { TranslocoPipe } from '@jsverse/transloco';
interface MergeQueueItem {
  id: string;
  fingerprint: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
  thumbnailUrl: string | null;
  excludedPages: number[];
  pageRotations: Record<number, number>;
  pageThumbnails: Record<number, string>;
}

interface PendingLockedPdf {
  fingerprint: string;
  name: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

@Component({
  selector: 'app-pdf-merge-panel',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    TsIconComponent,
    TsFileDropzoneComponent,
    TsProgressBarComponent,
    TsResultCardComponent,
    PdfUnlockPromptComponent,
    HlmButton, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pdf-op-container">
      @if (pendingLocked(); as locked) {
        <app-pdf-unlock-prompt
          [filename]="locked.name"
          [isUnlocking]="isUnlocking()"
          (unlock)="unlockPending($event)"
          (cancel)="pendingLocked.set(null)"
        />
      }

      @if (items().length === 0) {
        <div class="pdf-upload-stage">
          <ts-file-dropzone
            icon="merge"
            heading="pdf.mergePanel.heading"
            subtext="pdf.mergePanel.subtext"
            [buttonLabel]="'pdf.compressPanel.selectPdfs' | transloco"
            [multiple]="true"
            [limitsText]="'pdf.mergePanel.limitsTotalPages' | transloco : { maxFiles: maxFiles, maxFileMb: maxFileMb, maxPages: maxPages }"
            [disabled]="isReadingFiles() || isProcessing()"
            (filesSelected)="onFilesSelected($event)"
          />
          @if (isReadingFiles()) {
            <ts-progress-bar [indeterminate]="true" [label]="'pdf.mergePanel.readingPdfFiles' | transloco" />
          }
          @if (undoStack().length > 0) {
            <button type="button" class="pdf-undo-restore-btn" (click)="undo()">
              <ts-icon name="undo" [size]="15" />
              <span>{{ 'pdf.compressPanel.undoLastChange' | transloco }}</span>
            </button>
          }
        </div>
      } @else {
        <div class="pdf-workspace-grid">
          <!-- Left: File List with Thumbnails, Page Edit & Drag Reorder -->
          <section
            class="pdf-stage-card"
            [attr.aria-label]="'pdf.mergePanel.pdfFilesToMergeAria' | transloco"
            (dragover)="onStageDragOver($event)"
            (drop)="onStageDrop($event)"
          >
            <header class="pdf-stage-header">
              <div class="pdf-stage-title-wrap">
                <h2 class="pdf-stage-title">{{ 'pdf.mergePanel.filesToMerge' | transloco }}</h2>
                <span class="pdf-count-pill font-mono">{{ items().length }} / {{ maxFiles }}</span>
              </div>
              <div class="pdf-stage-actions">
                @if (undoStack().length > 0) {
                  <button
                    type="button"
                    class="pdf-ghost-btn"
                    [disabled]="isProcessing()"
                    (click)="undo()"
                  >
                    <ts-icon name="undo" [size]="15" />
                    <span>{{ 'pdf.compressPanel.undo' | transloco }}</span>
                  </button>
                }
                <button
                  type="button"
                  class="pdf-ghost-btn"
                  [disabled]="isProcessing() || items().length >= maxFiles"
                  (click)="addDropzone.openPicker()"
                >
                  <ts-icon name="plus" [size]="15" />
                  <span>{{ 'pdf.compressPanel.addPdfs' | transloco }}</span>
                </button>
                <button
                  type="button"
                  class="pdf-ghost-btn is-danger"
                  [disabled]="isProcessing()"
                  (click)="clearAll()"
                >
                  <ts-icon name="trash-2" [size]="15" />
                  <span>{{ 'common.actions.clear' | transloco }}</span>
                </button>
              </div>
            </header>

            <div class="pdf-hidden-picker">
              <ts-file-dropzone
                #addDropzone
                [multiple]="true"
                [compact]="true"
                heading="pdf.mergePanel.addMorePdfs"
                subtext=""
                [buttonLabel]="'pdf.compressPanel.addPdfs' | transloco"
                [disabled]="isProcessing() || items().length >= maxFiles"
                (filesSelected)="onFilesSelected($event)"
              />
            </div>

            <ul class="pdf-merge-list" role="list">
              @for (item of items(); track item.id; let idx = $index; let last = $last) {
                @let activeCount = item.pageCount - item.excludedPages.length;
                @let isExpanded = expandedItemId() === item.id;
                <li
                  class="pdf-merge-item"
                  [class.is-dragging]="draggedIndex() === idx"
                  [class.is-drop-before]="dragOverIndex() === idx && draggedIndex() !== null && draggedIndex()! > idx"
                  [class.is-drop-after]="dragOverIndex() === idx && draggedIndex() !== null && draggedIndex()! < idx"
                  [draggable]="!isProcessing() && !isExpanded"
                  (dragstart)="onRowDragStart($event, idx)"
                  (dragover)="onRowDragOver($event, idx)"
                  (dragleave)="onRowDragLeave(idx)"
                  (drop)="onRowDrop($event, idx)"
                  (dragend)="onRowDragEnd()"
                >
                  <div class="pdf-merge-row">
                    <span class="pdf-drag-handle" aria-hidden="true">
                      <ts-icon name="grip-vertical" [size]="16" />
                    </span>

                    <span class="pdf-order-num font-mono">{{ idx + 1 }}</span>

                    <div class="pdf-thumb-box" aria-hidden="true">
                      @if (item.thumbnailUrl) {
                        <img [src]="item.thumbnailUrl" [alt]="item.name" class="pdf-thumb-img" />
                      } @else {
                        <ts-icon name="pdf" [size]="20" />
                      }
                    </div>

                    <div class="pdf-file-meta">
                      <span class="pdf-file-name">{{ item.name }}</span>
                      <span class="pdf-file-sub font-mono">
                        {{ formatBytes(item.sizeBytes) }} · {{ activeCount }}@if (item.excludedPages.length > 0) {/{{ item.pageCount }}} {{ activeCount === 1 ? 'page' : 'pages' }}
                      </span>
                    </div>

                    <div class="pdf-row-controls">
                      <button
                        type="button"
                        class="pdf-pages-toggle"
                        [class.is-active]="isExpanded"
                        [disabled]="isProcessing()"
                        (click)="togglePagesEditor(item)"
                        [attr.aria-expanded]="isExpanded"
                      >
                        <span>{{ 'pdf.mergePanel.pages' | transloco }}</span>
                        <ts-icon [name]="isExpanded ? 'chevron-up' : 'chevron-down'" [size]="14" />
                      </button>
                      <button
                        type="button"
                        class="pdf-icon-btn"
                        [disabled]="idx === 0 || isProcessing()"
                        (click)="moveItem(idx, idx - 1)"
                        [attr.aria-label]="'Move ' + item.name + ' up'"
                      >
                        <ts-icon name="arrow-up" [size]="15" />
                      </button>
                      <button
                        type="button"
                        class="pdf-icon-btn"
                        [disabled]="last || isProcessing()"
                        (click)="moveItem(idx, idx + 1)"
                        [attr.aria-label]="'Move ' + item.name + ' down'"
                      >
                        <ts-icon name="arrow-down" [size]="15" />
                      </button>
                      <button
                        type="button"
                        class="pdf-icon-btn is-danger"
                        [disabled]="isProcessing()"
                        (click)="removeItem(item.id)"
                        [attr.aria-label]="'Remove ' + item.name"
                      >
                        <ts-icon name="trash-2" [size]="15" />
                      </button>
                    </div>
                  </div>

                  @if (isExpanded) {
                    <div class="pdf-inline-pages-grid" role="list" [attr.aria-label]="'pdf.mergePanel.editPagesAria' | transloco">
                      @for (pNum of getActivePageNumbers(item); track pNum) {
                        @let angle = item.pageRotations[pNum] || 0;
                        @let thumb = item.pageThumbnails[pNum];
                        <div class="pdf-mini-page-tile" role="listitem">
                          <div class="pdf-mini-thumb">
                            @if (thumb) {
                              <img
                                [src]="thumb"
                                [alt]="'Page ' + pNum"
                                class="pdf-mini-img"
                                [style.transform]="'rotate(' + angle + 'deg)'"
                              />
                            } @else {
                              <span class="pdf-mini-placeholder font-mono">{{ pNum }}</span>
                            }
                          </div>
                          <div class="pdf-mini-footer">
                            <span class="pdf-mini-label font-mono">p.{{ pNum }}</span>
                            <div class="pdf-mini-actions">
                              <button
                                type="button"
                                class="pdf-mini-btn"
                                [disabled]="isProcessing()"
                                (click)="rotatePage(item.id, pNum)"
                                [attr.aria-label]="'Rotate page ' + pNum"
                              >
                                <ts-icon name="rotate-cw" [size]="12" />
                              </button>
                              <button
                                type="button"
                                class="pdf-mini-btn is-danger"
                                [disabled]="isProcessing() || activeCount <= 1"
                                (click)="deletePage(item.id, pNum)"
                                [attr.aria-label]="'Delete page ' + pNum"
                              >
                                <ts-icon name="trash-2" [size]="12" />
                              </button>
                            </div>
                          </div>
                        </div>
                      }
                    </div>
                  }
                </li>
              }
            </ul>

            @if (isReadingFiles()) {
              <ts-progress-bar [indeterminate]="true" label="Validating PDFs..." />
            }
          </section>

          <!-- Right: Options + Action + Result -->
          <aside class="pdf-options-card" [attr.aria-label]="'pdf.mergePanel.mergeOptionsAria' | transloco">
            <div class="pdf-options-header">
              <h3 class="pdf-options-title">{{ 'pdf.mergePanel.mergeOptionsAria' | transloco }}</h3>
            </div>

            <div class="pdf-summary-stats font-mono">
              <div class="pdf-stat-row">
                <span class="pdf-stat-label">{{ 'pdf.mergePanel.files' | transloco }}</span>
                <span class="pdf-stat-value">{{ items().length }}</span>
              </div>
              <div class="pdf-stat-row">
                <span class="pdf-stat-label">{{ 'pdf.mergePanel.totalPages' | transloco }}</span>
                <span class="pdf-stat-value" [class.is-over]="totalPages() > maxPages">
                  {{ totalPages() }} / {{ maxPages }}
                </span>
              </div>
            </div>

            <button
              type="button"
              class="pdf-advanced-toggle"
              [attr.aria-expanded]="showAdvanced()"
              (click)="showAdvanced.set(!showAdvanced())"
            >
              <span>{{ 'pdf.compressPanel.advanced' | transloco }}</span>
              <ts-icon [name]="showAdvanced() ? 'chevron-up' : 'chevron-down'" [size]="15" />
            </button>

            @if (showAdvanced()) {
              <div class="pdf-advanced-stack">
                <div class="pdf-field">
                  <label class="pdf-field-label" for="mergeOutputName">{{ 'pdf.mergePanel.outputFilename' | transloco }}</label>
                  <input
                    id="mergeOutputName"
                    type="text"
                    class="pdf-text-input"
                    [ngModel]="outputFilename()"
                    (ngModelChange)="outputFilename.set($event)"
                    placeholder="merged.pdf"
                    [disabled]="isProcessing()"
                  />
                </div>

                <label class="pdf-checkbox-row">
                  <input
                    type="checkbox"
                    [ngModel]="preserveMetadata()"
                    (ngModelChange)="preserveMetadata.set($event)"
                    [disabled]="isProcessing()"
                  />
                  <span>{{ 'pdf.compressPanel.keepDocumentMetadata' | transloco }}</span>
                </label>

                <div class="pdf-field">
                  <label class="pdf-field-label" for="mergePassword">{{ 'pdf.compressPanel.protectOutputOptional' | transloco }}</label>
                  <input
                    id="mergePassword"
                    type="password"
                    class="pdf-text-input"
                    [ngModel]="outputPassword()"
                    (ngModelChange)="outputPassword.set($event)"
                    [placeholder]="'pdf.compressPanel.optionalPasswordPlaceholder' | transloco"
                    autocomplete="new-password"
                    [disabled]="isProcessing()"
                  />
                </div>
              </div>
            }

            @if (isProcessing()) {
              <ts-progress-bar [value]="progressPercent()" [label]="progressLabel()" />
            }

            <button
              type="button"
              hlmBtn class="pdf-primary-cta"
              [disabled]="!canMerge()"
              (click)="runMerge()"
            >
              <ts-icon name="merge" [size]="16" />
              <span>{{ isProcessing() ? 'Merging...' : 'Merge PDFs' }}</span>
            </button>

            @if (items().length < 2) {
              <p class="pdf-inline-hint">{{ 'pdf.mergePanel.add1MorePdfToMerge' | transloco }}</p>
            }

            @if (result(); as res) {
              <ts-result-card
                [title]="'pdf.mergePanel.mergedPdfReadyTitle' | transloco"
                [subtitle]="res.filename + ' · ' + res.pageCount + ' pages · ' + formatBytes(res.sizeBytes)"
                downloadLabel="Download merged PDF"
                secondaryLabel="Start over"
                (download)="downloadResult()"
                (secondaryAction)="clearAll()"
              />
            }
          </aside>
        </div>
      }

      <div class="sr-only" aria-live="polite" aria-atomic="true">{{ liveAnnouncement() }}</div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .pdf-op-container {
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: 100%;
    }

    .pdf-upload-stage {
      max-width: 600px;
      width: 100%;
      margin: 24px auto;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }

    .pdf-undo-restore-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 36px;
      padding: 0 14px;
      border-radius: var(--ts-radius-sm, 8px);
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .pdf-workspace-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 360px;
      gap: 24px;
      align-items: start;
      width: 100%;
    }

    .pdf-stage-card,
    .pdf-options-card {
      background: var(--ts-surface-raised, var(--shell-card));
      border: 1px solid var(--border);
      border-radius: var(--ts-radius-card, 20px);
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }

    .pdf-stage-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .pdf-stage-title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .pdf-stage-title,
    .pdf-options-title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--text);
    }

    .pdf-count-pill {
      padding: 2px 8px;
      border-radius: 9999px;
      font-size: 12px;
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text-2);
      border: 1px solid var(--border);
    }

    .pdf-stage-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .pdf-ghost-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 36px;
      padding: 0 12px;
      border-radius: var(--ts-radius-sm, 8px);
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .pdf-ghost-btn:hover:not(:disabled) {
      background: var(--surface-hover);
    }

    .pdf-ghost-btn.is-danger:hover:not(:disabled) {
      color: var(--danger);
      border-color: var(--danger-border);
      background: var(--danger-soft);
    }

    .pdf-ghost-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .pdf-hidden-picker {
      display: none;
    }

    .pdf-merge-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .pdf-merge-item {
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      transition: border-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  background-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  transform var(--ts-dur-fast, 150ms) var(--ts-ease),
                  box-shadow var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    .pdf-merge-item.is-dragging {
      opacity: 0.55;
      transform: scale(0.99);
      border-style: dashed;
      border-color: var(--tool-accent, var(--accent));
      cursor: grabbing;
    }

    .pdf-merge-item.is-drop-before {
      box-shadow: 0 -3px 0 0 var(--tool-accent, var(--accent));
      border-top-color: var(--tool-accent, var(--accent));
      background: var(--tool-accent-soft, var(--accent-soft));
    }

    .pdf-merge-item.is-drop-after {
      box-shadow: 0 3px 0 0 var(--tool-accent, var(--accent));
      border-bottom-color: var(--tool-accent, var(--accent));
      background: var(--tool-accent-soft, var(--accent-soft));
    }

    .pdf-merge-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
    }

    .pdf-drag-handle {
      display: inline-flex;
      color: var(--text-muted);
      cursor: grab;
      touch-action: none;
      -webkit-user-select: none;
      user-select: none;
      flex-shrink: 0;
    }

    .pdf-order-num {
      width: 22px;
      height: 22px;
      border-radius: 6px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 600;
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text-2);
      flex-shrink: 0;
    }

    .pdf-thumb-box {
      width: 40px;
      height: 52px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--tool-accent, var(--accent));
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      flex-shrink: 0;
    }

    .pdf-thumb-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .pdf-file-meta {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pdf-file-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .pdf-file-sub {
      font-size: 12px;
      color: var(--text-2);
    }

    .pdf-row-controls {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .pdf-pages-toggle {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 30px;
      padding: 0 10px;
      border-radius: var(--ts-radius-sm, 8px);
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text-2);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .pdf-pages-toggle.is-active {
      border-color: var(--tool-accent, var(--accent));
      color: var(--tool-accent, var(--accent));
    }

    .pdf-icon-btn {
      width: 32px;
      height: 32px;
      border-radius: var(--ts-radius-sm, 8px);
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .pdf-icon-btn:hover:not(:disabled) {
      background: var(--surface-hover);
      color: var(--text);
    }

    .pdf-icon-btn.is-danger:hover:not(:disabled) {
      background: var(--danger-soft);
      color: var(--danger);
    }

    .pdf-icon-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .pdf-inline-pages-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
      gap: 8px;
      padding: 12px;
      border-top: 1px solid var(--border);
      max-height: 260px;
      overflow-y: auto;
    }

    .pdf-mini-page-tile {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 6px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--shell-card));
    }

    .pdf-mini-thumb {
      width: 100%;
      aspect-ratio: 3 / 4;
      border-radius: 4px;
      background: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    .pdf-mini-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      transition: transform 150ms ease;
    }

    .pdf-mini-placeholder {
      font-size: 13px;
      font-weight: 600;
      color: #52525B;
    }

    .pdf-mini-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }

    .pdf-mini-label {
      font-size: 11px;
      color: var(--text-2);
    }

    .pdf-mini-actions {
      display: flex;
      align-items: center;
      gap: 2px;
    }

    .pdf-mini-btn {
      width: 22px;
      height: 22px;
      border-radius: 4px;
      border: none;
      background: transparent;
      color: var(--text-2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .pdf-mini-btn:hover:not(:disabled) {
      background: var(--surface-hover);
      color: var(--text);
    }

    .pdf-mini-btn.is-danger:hover:not(:disabled) {
      background: var(--danger-soft);
      color: var(--danger);
    }

    .pdf-mini-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .pdf-summary-stats {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--ts-surface-inset, var(--surface-2));
      border: 1px solid var(--border);
      font-size: 13px;
    }

    .pdf-stat-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .pdf-stat-label {
      color: var(--text-2);
    }

    .pdf-stat-value {
      color: var(--text);
      font-weight: 600;
    }

    .pdf-stat-value.is-over {
      color: var(--danger);
    }

    .pdf-advanced-toggle {
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: 8px 0;
      border: none;
      background: transparent;
      color: var(--text-2);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .pdf-advanced-stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .pdf-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .pdf-field-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-2);
    }

    .pdf-text-input {
      height: 40px;
      padding: 0 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border-strong, var(--border));
      background: var(--ts-surface-inset, var(--surface-input));
      color: var(--text);
      font-size: 14px;
      width: 100%;
    }

    .pdf-checkbox-row {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13.5px;
      color: var(--text);
      cursor: pointer;
    }

    .pdf-checkbox-row input {
      accent-color: var(--tool-accent, var(--accent));
      width: 16px;
      height: 16px;
    }

    .pdf-primary-cta {
      width: 100%;
      height: 44px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--tool-accent, var(--accent));
      color: var(--tool-accent-ink, var(--accent-ink));
      border: none;
      font-size: 14.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .pdf-primary-cta:hover:not(:disabled) {
      background: var(--tool-accent-hover, var(--accent-hover));
    }

    .pdf-primary-cta:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .pdf-inline-hint {
      margin: 0;
      font-size: 12.5px;
      color: var(--text-muted);
      text-align: center;
    }

    .pdf-ghost-btn:focus-visible,
    .pdf-pages-toggle:focus-visible,
    .pdf-icon-btn:focus-visible,
    .pdf-mini-btn:focus-visible,
    .pdf-advanced-toggle:focus-visible,
    .pdf-text-input:focus-visible,
    .pdf-primary-cta:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent));
      outline-offset: 2px;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    @media (max-width: 900px) {
      .pdf-workspace-grid {
        grid-template-columns: 1fr;
      }

      .pdf-merge-row {
        flex-wrap: wrap;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .pdf-merge-item,
      .pdf-mini-img {
        transition: none;
      }
    }
  `]
})
export class PdfMergePanelComponent implements OnDestroy {
  readonly maxFiles = PDF_MAX_MERGE_FILES;
  readonly maxFileMb = PDF_MAX_FILE_SIZE_MB;
  readonly maxPages = PDF_MAX_PAGES;
  readonly formatBytes = formatBytes;

  readonly items = signal<MergeQueueItem[]>([]);
  readonly undoStack = signal<MergeQueueItem[][]>([]);
  readonly expandedItemId = signal<string | null>(null);
  readonly pendingLocked = signal<PendingLockedPdf | null>(null);
  readonly isUnlocking = signal<boolean>(false);

  readonly isReadingFiles = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progressPercent = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly errorMessage = signal<string | null>(null);
  readonly result = signal<MergePdfResult | null>(null);
  readonly showAdvanced = signal<boolean>(false);
  readonly outputFilename = signal<string>('merged.pdf');
  readonly preserveMetadata = signal<boolean>(true);
  readonly outputPassword = signal<string>('');
  readonly draggedIndex = signal<number | null>(null);
  readonly dragOverIndex = signal<number | null>(null);
  readonly liveAnnouncement = signal<string>('');

  private readonly toast = inject(ToastService, { optional: true });
  private thumbAbortController: AbortController | null = null;

  constructor() {
    let prevErr: string | null = null;
    effect(() => {
      const msg = this.errorMessage();
      if (msg && msg !== prevErr) {
        untracked(() => this.toast?.error(msg));
      }
      prevErr = msg;
    });
  }

  readonly totalPages = computed(() =>
    this.items().reduce((sum, it) => sum + (it.pageCount - it.excludedPages.length), 0)
  );

  readonly canMerge = computed(
    () =>
      this.items().length >= 2 &&
      this.totalPages() <= PDF_MAX_PAGES &&
      !this.isProcessing() &&
      !this.isReadingFiles()
  );

  ngOnDestroy(): void {
    this.thumbAbortController?.abort();
    this.items.set([]);
    this.undoStack.set([]);
    this.result.set(null);
  }

  private pushUndoSnapshot(): void {
    const snap = this.items().map((it) => ({
      ...it,
      excludedPages: [...it.excludedPages],
      pageRotations: { ...it.pageRotations },
      pageThumbnails: { ...it.pageThumbnails }
    }));
    this.undoStack.update((stack) => [...stack.slice(-14), snap]);
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0 || this.isProcessing()) return;
    const prev = stack[stack.length - 1];
    this.undoStack.set(stack.slice(0, -1));
    this.items.set(prev);
    this.result.set(null);
    this.errorMessage.set(null);
    this.liveAnnouncement.set('Undid last change');
  }

  getActivePageNumbers(item: MergeQueueItem): number[] {
    const excluded = new Set(item.excludedPages);
    const out: number[] = [];
    for (let p = 1; p <= item.pageCount; p++) {
      if (!excluded.has(p)) out.push(p);
    }
    return out;
  }

  async togglePagesEditor(item: MergeQueueItem): Promise<void> {
    if (this.expandedItemId() === item.id) {
      this.expandedItemId.set(null);
      return;
    }
    this.expandedItemId.set(item.id);
    const pages = Array.from({ length: Math.min(item.pageCount, 30) }, (_, i) => i + 1);
    const missing = pages.filter((p) => !item.pageThumbnails[p]);
    if (missing.length > 0) {
      const rendered = await renderPdfThumbnails(item.bytes, { pageNumbers: missing, targetWidth: 110 });
      this.items.update((list) =>
        list.map((entry) =>
          entry.id === item.id
            ? { ...entry, pageThumbnails: { ...entry.pageThumbnails, ...Object.fromEntries(rendered) } }
            : entry
        )
      );
    }
  }

  rotatePage(itemId: string, pageNum: number): void {
    this.pushUndoSnapshot();
    this.items.update((list) =>
      list.map((entry) => {
        if (entry.id !== itemId) return entry;
        const curr = entry.pageRotations[pageNum] || 0;
        return {
          ...entry,
          pageRotations: { ...entry.pageRotations, [pageNum]: (curr + 90) % 360 }
        };
      })
    );
    this.result.set(null);
  }

  deletePage(itemId: string, pageNum: number): void {
    const target = this.items().find((i) => i.id === itemId);
    if (!target || target.pageCount - target.excludedPages.length <= 1) return;
    this.pushUndoSnapshot();
    this.items.update((list) =>
      list.map((entry) =>
        entry.id === itemId
          ? { ...entry, excludedPages: [...entry.excludedPages, pageNum] }
          : entry
      )
    );
    this.result.set(null);
  }

  async onFilesSelected(files: File[]): Promise<void> {
    if (!files.length) return;
    this.errorMessage.set(null);
    this.result.set(null);
    this.isReadingFiles.set(true);

    const errors: string[] = [];
    const current = [...this.items()];
    const existingFingerprints = new Set(current.map((i) => i.fingerprint));
    const newlyAdded: MergeQueueItem[] = [];

    try {
      for (const file of files) {
        if (current.length >= PDF_MAX_MERGE_FILES) {
          errors.push(`Maximum ${PDF_MAX_MERGE_FILES} files allowed.`);
          break;
        }
        const fp = getFileFingerprint(file);
        if (existingFingerprints.has(fp)) continue;

        try {
          const inspected = await inspectPdfFile(file, PDF_MAX_PAGES, PDF_MAX_FILE_SIZE_BYTES);
          existingFingerprints.add(fp);
          const item: MergeQueueItem = {
            id: `${fp}_${Math.random().toString(36).slice(2, 8)}`,
            fingerprint: fp,
            name: inspected.name,
            sizeBytes: inspected.sizeBytes,
            pageCount: inspected.pageCount,
            bytes: inspected.bytes,
            thumbnailUrl: null,
            excludedPages: [],
            pageRotations: {},
            pageThumbnails: {}
          };
          current.push(item);
          newlyAdded.push(item);
        } catch (err) {
          if (err instanceof PdfOperationError && err.code === 'ENCRYPTED_PDF') {
            const bytes = new Uint8Array(await file.arrayBuffer());
            this.pendingLocked.set({
              fingerprint: fp,
              name: file.name,
              sizeBytes: file.size,
              bytes
            });
          } else {
            errors.push(err instanceof Error ? err.message : `Could not read "${file.name}".`);
          }
        }
      }

      if (newlyAdded.length > 0) {
        this.pushUndoSnapshot();
      }
      this.items.set(current);
      if (errors.length > 0) {
        this.errorMessage.set(errors[0]);
      } else {
        const total = current.reduce((s, i) => s + (i.pageCount - i.excludedPages.length), 0);
        if (total > PDF_MAX_PAGES) {
          this.errorMessage.set(`Combined page count (${total}) exceeds the ${PDF_MAX_PAGES}-page limit.`);
        }
      }

      if (newlyAdded.length > 0) {
        void this.populateThumbnails(newlyAdded);
      }
    } finally {
      this.isReadingFiles.set(false);
    }
  }

  async unlockPending(password: string): Promise<void> {
    const locked = this.pendingLocked();
    if (!locked) return;
    this.isUnlocking.set(true);
    this.errorMessage.set(null);

    try {
      const unlocked = await unlockPdfWithPassword(locked.bytes, password, locked.name);
      this.pushUndoSnapshot();
      const item: MergeQueueItem = {
        id: `${locked.fingerprint}_${Math.random().toString(36).slice(2, 8)}`,
        fingerprint: locked.fingerprint,
        name: locked.name,
        sizeBytes: unlocked.bytes.byteLength,
        pageCount: unlocked.pageCount,
        bytes: unlocked.bytes,
        thumbnailUrl: null,
        excludedPages: [],
        pageRotations: {},
        pageThumbnails: {}
      };
      this.items.update((list) => [...list, item]);
      this.pendingLocked.set(null);
      void this.populateThumbnails([item]);
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Unable to unlock PDF.');
    } finally {
      this.isUnlocking.set(false);
    }
  }

  private async populateThumbnails(newItems: MergeQueueItem[]): Promise<void> {
    const controller = new AbortController();
    this.thumbAbortController = controller;

    for (const item of newItems) {
      if (controller.signal.aborted) break;
      const thumbUrl = await renderFirstPageThumbnail(item.bytes, 96, controller.signal);
      if (thumbUrl && !controller.signal.aborted) {
        this.items.update((list) =>
          list.map((entry) =>
            entry.id === item.id ? { ...entry, thumbnailUrl: thumbUrl } : entry
          )
        );
      }
    }
  }

  moveItem(fromIndex: number, toIndex: number): void {
    const list = [...this.items()];
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return;
    }
    this.pushUndoSnapshot();
    const [moved] = list.splice(fromIndex, 1);
    list.splice(toIndex, 0, moved);
    this.items.set(list);
    this.result.set(null);
    this.liveAnnouncement.set(`Moved ${moved.name} to position ${toIndex + 1} of ${list.length}`);
  }

  removeItem(id: string): void {
    this.pushUndoSnapshot();
    const updated = this.items().filter((i) => i.id !== id);
    this.items.set(updated);
    if (this.expandedItemId() === id) {
      this.expandedItemId.set(null);
    }
    this.result.set(null);
    this.errorMessage.set(null);
  }

  clearAll(): void {
    this.thumbAbortController?.abort();
    this.thumbAbortController = null;
    if (this.items().length > 0) {
      this.pushUndoSnapshot();
    }
    this.items.set([]);
    this.expandedItemId.set(null);
    this.result.set(null);
    this.errorMessage.set(null);
    this.progressPercent.set(0);
    this.progressLabel.set('');
  }

  onRowDragStart(event: DragEvent, idx: number): void {
    this.draggedIndex.set(idx);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(idx));
    }
  }

  onRowDragOver(event: DragEvent, idx: number): void {
    if (this.draggedIndex() === null) return;
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = 'move';
    }
    this.dragOverIndex.set(idx);
  }

  onRowDragLeave(idx: number): void {
    if (this.dragOverIndex() === idx) {
      this.dragOverIndex.set(null);
    }
  }

  onRowDrop(event: DragEvent, targetIdx: number): void {
    event.preventDefault();
    const fromIdx = this.draggedIndex();
    this.draggedIndex.set(null);
    this.dragOverIndex.set(null);
    if (fromIdx !== null && fromIdx !== targetIdx) {
      this.moveItem(fromIdx, targetIdx);
    }
  }

  onRowDragEnd(): void {
    this.draggedIndex.set(null);
    this.dragOverIndex.set(null);
  }

  onStageDragOver(event: DragEvent): void {
    if (this.draggedIndex() !== null || this.isProcessing()) return;
    if (event.dataTransfer?.types && Array.from(event.dataTransfer.types).includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  onStageDrop(event: DragEvent): void {
    if (this.draggedIndex() !== null || this.isProcessing()) return;
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      void this.onFilesSelected(Array.from(event.dataTransfer.files));
    }
  }

  async runMerge(): Promise<void> {
    if (!this.canMerge()) return;
    this.errorMessage.set(null);
    this.result.set(null);
    this.isProcessing.set(true);
    this.progressPercent.set(0);
    this.progressLabel.set('Starting merge...');

    try {
      const merged = await mergePdfs(
        this.items().map((it) => ({
          name: it.name,
          bytes: it.bytes,
          excludedPages: it.excludedPages,
          pageRotations: it.pageRotations
        })),
        {
          outputFilename: this.outputFilename(),
          maxPages: PDF_MAX_PAGES,
          preserveMetadata: this.preserveMetadata(),
          outputPassword: this.outputPassword().trim() || undefined,
          onProgress: (pct, label) => {
            this.progressPercent.set(pct);
            this.progressLabel.set(label);
          }
        }
      );
      this.result.set(merged);
      this.liveAnnouncement.set(`Merged PDF ready: ${merged.pageCount} pages`);
    } catch (err) {
      const msg = err instanceof PdfOperationError
        ? err.message
        : 'Failed to merge PDFs. Please verify all files are valid.';
      this.errorMessage.set(msg);
    } finally {
      this.isProcessing.set(false);
    }
  }

  downloadResult(): void {
    const res = this.result();
    if (res) {
      downloadBlob(res.blob, res.filename);
    }
  }
}
