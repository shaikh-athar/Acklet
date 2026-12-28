// apps/tool-pdf/src/components/split-panel.component.ts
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
import {
  downloadBlob,
  formatBytes,
  formatPageSelection,
  getFileFingerprint,
  parsePageRanges
} from '@acklet/shared';
import {
  PDF_MAX_FILE_SIZE_BYTES,
  PDF_MAX_FILE_SIZE_MB,
  PDF_MAX_PAGES,
  PdfOperationError,
  inspectPdfFile
} from '../core/pdf-common';
import {
  BatchSplitPdfResult,
  SplitMode,
  SplitPdfResult,
  splitBatchPdfs,
  splitPdf
} from '../core/split';
import { renderFirstPageThumbnail, renderPdfThumbnails } from '../core/pdf-thumbnails';
import { unlockPdfWithPassword } from '../core/pdf-crypto';
import { PdfUnlockPromptComponent } from './pdf-unlock-prompt.component';

import { TranslocoPipe } from '@jsverse/transloco';
const INITIAL_THUMBNAIL_LIMIT = 48;
const MAX_SPLIT_BATCH_FILES = 20;

interface SplitQueueItem {
  id: string;
  fingerprint: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
  thumbnailUrl: string | null;
  excludedPages: number[];
  pageRotations: Record<number, number>;
}

interface PendingLockedPdf {
  fingerprint: string;
  name: string;
  bytes: Uint8Array;
}

interface SplitResultView {
  isZip: boolean;
  downloadFilename: string;
  downloadBlob: Blob;
  sizeBytes: number;
  title: string;
  subtitle: string;
}

@Component({
  selector: 'app-pdf-split-panel',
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
            icon="scissors"
            heading="pdf.splitPanel.heading"
            subtext="pdf.splitPanel.subtext"
            [buttonLabel]="'pdf.compressPanel.selectPdfs' | transloco"
            [multiple]="true"
            [limitsText]="'pdf.compressPanel.limitsMaxPages' | transloco : { maxFiles: maxFiles, maxFileMb: maxFileMb, maxPages: maxPages }"
            [disabled]="isReadingFile() || isProcessing()"
            (filesSelected)="onFilesSelected($event)"
          />
          @if (isReadingFile()) {
            <ts-progress-bar [indeterminate]="true" [label]="'pdf.compressPanel.readingPdf' | transloco" />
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
          <!-- Left: Single Document Thumbnails OR Batch List -->
          <section class="pdf-stage-card" [attr.aria-label]="'pdf.splitPanel.pdfPagesAria' | transloco">
            @if (singleDoc(); as doc) {
              @let activePages = activePageNumbers();
              <header class="pdf-stage-header">
                <div class="pdf-doc-summary">
                  <div class="pdf-file-badge" aria-hidden="true">
                    <ts-icon name="pdf" [size]="20" />
                  </div>
                  <div class="pdf-file-meta">
                    <span class="pdf-file-name">{{ doc.name }}</span>
                    <span class="pdf-file-sub font-mono">
                      {{ formatBytes(doc.sizeBytes) }} · {{ activePages.length }}@if (doc.excludedPages.length > 0) {/{{ doc.pageCount }}} {{ activePages.length === 1 ? 'page' : 'pages' }}
                    </span>
                  </div>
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
                  @if (mode() === 'range') {
                    <button
                      type="button"
                      class="pdf-ghost-btn"
                      [disabled]="isProcessing()"
                      (click)="selectAllPages()"
                    >
                      {{ 'pdf.splitPanel.selectAll' | transloco }}
                    </button>
                    <button
                      type="button"
                      class="pdf-ghost-btn"
                      [disabled]="isProcessing() || selectedPages().length === 0"
                      (click)="clearPageSelection()"
                    >
                      {{ 'common.actions.clear' | transloco }}
                    </button>
                  }
                  <button
                    type="button"
                    class="pdf-ghost-btn"
                    [disabled]="isProcessing()"
                    (click)="addPicker.openPicker()"
                  >
                    <ts-icon name="plus" [size]="15" />
                    <span>{{ 'pdf.compressPanel.addPdfs' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    class="pdf-ghost-btn is-danger"
                    [disabled]="isProcessing()"
                    (click)="resetAll()"
                  >
                    <ts-icon name="trash-2" [size]="15" />
                    <span>{{ 'pdf.splitPanel.remove' | transloco }}</span>
                  </button>
                </div>
              </header>

              <div class="pdf-pages-grid" role="list" [attr.aria-label]="'pdf.splitPanel.documentPagesAria' | transloco">
                @for (pageNum of visiblePageNumbers(); track pageNum) {
                  @let isSelected = mode() === 'range' && selectedPageSet().has(pageNum);
                  @let chunkNum = mode() === 'every-n' ? getChunkNumberForActive(pageNum) : (mode() === 'each-page' ? getActivePosition(pageNum) : null);
                  @let thumb = thumbnails()[pageNum];
                  @let angle = doc.pageRotations[pageNum] || 0;

                  <div
                    class="pdf-page-tile"
                    [class.is-selectable]="mode() === 'range'"
                    [class.is-selected]="isSelected"
                    role="listitem"
                  >
                    <div
                      class="pdf-page-thumb"
                      [attr.role]="mode() === 'range' ? 'button' : null"
                      [attr.tabindex]="mode() === 'range' ? 0 : null"
                      [attr.aria-pressed]="mode() === 'range' ? isSelected : null"
                      [attr.aria-label]="mode() === 'range' ? ('Select page ' + pageNum) : ('Page ' + pageNum)"
                      (click)="mode() === 'range' && togglePageSelection(pageNum)"
                      (keydown.enter)="mode() === 'range' && togglePageSelection(pageNum)"
                      (keydown.space)="mode() === 'range' && togglePageSelection(pageNum); mode() === 'range' && $event.preventDefault()"
                    >
                      @if (thumb) {
                        <img
                          [src]="thumb"
                          [alt]="'Page ' + pageNum"
                          class="pdf-page-img"
                          [style.transform]="'rotate(' + angle + 'deg)'"
                        />
                      } @else {
                        <span class="pdf-page-placeholder font-mono">{{ pageNum }}</span>
                      }

                      @if (mode() === 'range') {
                        <span class="pdf-page-check" aria-hidden="true">
                          @if (isSelected) {
                            <ts-icon name="check" [size]="12" />
                          }
                        </span>
                      } @else if (chunkNum !== null) {
                        <span class="pdf-chunk-pill font-mono">#{{ chunkNum }}</span>
                      }
                    </div>

                    <div class="pdf-tile-footer">
                      <span class="pdf-page-label font-mono">p.{{ pageNum }}</span>
                      <div class="pdf-tile-actions">
                        <button
                          type="button"
                          class="pdf-tile-btn"
                          [disabled]="isProcessing()"
                          (click)="rotateSinglePage(pageNum)"
                          [attr.aria-label]="'Rotate page ' + pageNum"
                        >
                          <ts-icon name="rotate-cw" [size]="12" />
                        </button>
                        <button
                          type="button"
                          class="pdf-tile-btn is-danger"
                          [disabled]="isProcessing() || activePages.length <= 1"
                          (click)="deleteSinglePage(pageNum)"
                          [attr.aria-label]="'Delete page ' + pageNum"
                        >
                          <ts-icon name="trash-2" [size]="12" />
                        </button>
                      </div>
                    </div>
                  </div>
                }
              </div>

              @if (visibleLimit() < activePages.length) {
                <button
                  type="button"
                  class="pdf-load-more-btn"
                  (click)="showMorePages()"
                >
                  {{ 'pdf.splitPanel.showMorePagesOf' | transloco : { v0: (visibleLimit()), v1: (activePages.length) } }}
                </button>
              }
            } @else {
              <!-- Batch Split File List (2+ PDFs) -->
              <header class="pdf-stage-header">
                <div class="pdf-stage-title-wrap">
                  <h2 class="pdf-stage-title">{{ 'pdf.splitPanel.batchSplitQueue' | transloco }}</h2>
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
                    (click)="addPicker.openPicker()"
                  >
                    <ts-icon name="plus" [size]="15" />
                    <span>{{ 'pdf.compressPanel.addPdfs' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    class="pdf-ghost-btn is-danger"
                    [disabled]="isProcessing()"
                    (click)="resetAll()"
                  >
                    <ts-icon name="trash-2" [size]="15" />
                    <span>{{ 'common.actions.clear' | transloco }}</span>
                  </button>
                </div>
              </header>

              <ul class="pdf-batch-list" role="list">
                @for (doc of items(); track doc.id) {
                  <li class="pdf-batch-row">
                    <div class="pdf-thumb-box" aria-hidden="true">
                      @if (doc.thumbnailUrl) {
                        <img [src]="doc.thumbnailUrl" [alt]="doc.name" class="pdf-thumb-img" />
                      } @else {
                        <ts-icon name="pdf" [size]="20" />
                      }
                    </div>
                    <div class="pdf-file-meta">
                      <span class="pdf-file-name">{{ doc.name }}</span>
                      <span class="pdf-file-sub font-mono">
                        {{ formatBytes(doc.sizeBytes) }} · {{ doc.pageCount }} {{ doc.pageCount === 1 ? 'page' : 'pages' }}
                      </span>
                    </div>
                    <button
                      type="button"
                      class="pdf-icon-btn is-danger"
                      [disabled]="isProcessing()"
                      (click)="removeItem(doc.id)"
                      [attr.aria-label]="'Remove ' + doc.name"
                    >
                      <ts-icon name="trash-2" [size]="15" />
                    </button>
                  </li>
                }
              </ul>
            }

            <div class="pdf-hidden-picker">
              <ts-file-dropzone
                #addPicker
                [multiple]="true"
                [compact]="true"
                heading="pdf.compressPanel.addPdfs"
                subtext=""
                [buttonLabel]="'pdf.compressPanel.addPdfs' | transloco"
                [disabled]="isProcessing()"
                (filesSelected)="onFilesSelected($event)"
              />
            </div>
          </section>

          <!-- Right: Split Options + Action + Result -->
          <aside class="pdf-options-card" [attr.aria-label]="'pdf.splitPanel.splitOptionsAria' | transloco">
            <div class="pdf-options-header">
              <h3 class="pdf-options-title">{{ 'pdf.splitPanel.splitModeAria' | transloco }}</h3>
            </div>

            <div class="pdf-mode-list" role="radiogroup" [attr.aria-label]="'pdf.splitPanel.splitModeAria' | transloco">
              <button
                type="button"
                role="radio"
                class="pdf-mode-btn"
                [class.is-active]="mode() === 'range'"
                [attr.aria-checked]="mode() === 'range'"
                [disabled]="isProcessing()"
                (click)="setMode('range')"
              >
                <span class="pdf-mode-name">{{ 'pdf.splitPanel.extractPageRange' | transloco }}</span>
                <span class="pdf-mode-output font-mono">{{ items().length > 1 ? 'ZIP' : 'PDF' }}</span>
              </button>

              <button
                type="button"
                role="radio"
                class="pdf-mode-btn"
                [class.is-active]="mode() === 'every-n'"
                [attr.aria-checked]="mode() === 'every-n'"
                [disabled]="isProcessing()"
                (click)="setMode('every-n')"
              >
                <span class="pdf-mode-name">{{ 'pdf.splitPanel.splitEveryNPages' | transloco }}</span>
                <span class="pdf-mode-output font-mono">ZIP</span>
              </button>

              <button
                type="button"
                role="radio"
                class="pdf-mode-btn"
                [class.is-active]="mode() === 'each-page'"
                [attr.aria-checked]="mode() === 'each-page'"
                [disabled]="isProcessing()"
                (click)="setMode('each-page')"
              >
                <span class="pdf-mode-name">{{ 'pdf.splitPanel.extractEveryPage' | transloco }}</span>
                <span class="pdf-mode-output font-mono">ZIP</span>
              </button>
            </div>

            @if (mode() === 'range') {
              <div class="pdf-field">
                <div class="pdf-field-row">
                  <label class="pdf-field-label" for="splitRangeInput">
                    {{ 'pdf.splitPanel.pages1' | transloco : { v0: (maxValidPage()) } }}
                  </label>
                  @if (singleDoc()) {
                    <span class="pdf-field-count font-mono">{{ 'pdf.splitPanel.selected' | transloco : { v0: (selectedPages().length) } }}</span>
                  }
                </div>
                <input
                  id="splitRangeInput"
                  type="text"
                  class="pdf-text-input font-mono"
                  [class.is-invalid]="!!rangeError()"
                  [ngModel]="pageRange()"
                  (ngModelChange)="onRangeInput($event)"
                  (blur)="rangeTouched.set(true)"
                  placeholder="1-3, 5, 8-10"
                  [attr.aria-invalid]="rangeError() ? 'true' : 'false'"
                  [attr.aria-describedby]="rangeError() ? 'splitRangeError' : null"
                  [disabled]="isProcessing()"
                />
                @if (rangeError(); as rErr) {
                  <span id="splitRangeError" class="pdf-field-error">{{ rErr }}</span>
                }
              </div>
            }

            @if (mode() === 'every-n') {
              <div class="pdf-field">
                <label class="pdf-field-label" for="splitEveryNInput">
                  {{ 'pdf.splitPanel.pagesPerFile1' | transloco : { v0: (maxEveryN()) } }}
                </label>
                <input
                  id="splitEveryNInput"
                  type="number"
                  min="1"
                  [max]="maxEveryN()"
                  class="pdf-text-input font-mono"
                  [class.is-invalid]="!!everyNError()"
                  [ngModel]="everyN()"
                  (ngModelChange)="onEveryNInput($event)"
                  (blur)="everyNTouched.set(true)"
                  [attr.aria-invalid]="everyNError() ? 'true' : 'false'"
                  [attr.aria-describedby]="everyNError() ? 'splitEveryNError' : null"
                  [disabled]="isProcessing()"
                />
                @if (everyNError(); as nErr) {
                  <span id="splitEveryNError" class="pdf-field-error">{{ nErr }}</span>
                } @else if (singleDoc()) {
                  <span class="pdf-field-meta font-mono">
                    Creates {{ chunkCount() }} {{ chunkCount() === 1 ? 'PDF' : 'PDFs (ZIP)' }}
                  </span>
                }
              </div>
            }

            @if (mode() === 'each-page' && singleDoc()) {
              <div class="pdf-field-meta font-mono">
                Creates {{ activePageNumbers().length }} {{ activePageNumbers().length === 1 ? 'PDF' : 'PDFs (ZIP)' }}
              </div>
            }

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
                  <label class="pdf-field-label" for="splitPassword">{{ 'pdf.compressPanel.protectOutputOptional' | transloco }}</label>
                  <input
                    id="splitPassword"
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
              [disabled]="!canSplit()"
              (click)="runSplit()"
            >
              <ts-icon name="scissors" [size]="16" />
              <span>{{ isProcessing() ? 'Splitting...' : (items().length > 1 ? 'Split all (' + items().length + ')' : 'Split PDF') }}</span>
            </button>

            @if (result(); as res) {
              <ts-result-card
                [title]="res.title"
                [subtitle]="res.subtitle"
                [downloadLabel]="res.isZip ? 'Download ZIP' : 'Download PDF'"
                secondaryLabel="Start over"
                (download)="downloadResult()"
                (secondaryAction)="resetAll()"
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

    .pdf-doc-summary {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1;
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
      height: 34px;
      padding: 0 11px;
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

    .pdf-file-badge {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--tool-accent-soft, var(--accent-soft));
      color: var(--tool-accent, var(--accent));
      border: 1px solid var(--tool-accent-border, var(--accent-border));
      flex-shrink: 0;
    }

    .pdf-file-meta {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pdf-file-name {
      font-size: 14.5px;
      font-weight: 600;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .pdf-file-sub {
      font-size: 12.5px;
      color: var(--text-2);
    }

    .pdf-batch-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .pdf-batch-row {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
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

    .pdf-icon-btn.is-danger:hover:not(:disabled) {
      background: var(--danger-soft);
      color: var(--danger);
    }

    .pdf-pages-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
      gap: 12px;
      max-height: 520px;
      overflow-y: auto;
      padding: 4px;
    }

    .pdf-page-tile {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 8px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text);
      transition: border-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  background-color var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    .pdf-page-tile.is-selectable .pdf-page-thumb {
      cursor: pointer;
    }

    .pdf-page-tile.is-selected {
      border-color: var(--tool-accent, var(--accent));
      background: var(--tool-accent-soft, var(--accent-soft));
    }

    .pdf-page-thumb {
      position: relative;
      width: 100%;
      aspect-ratio: 3 / 4;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    .pdf-page-img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
      transition: transform 150ms ease;
    }

    .pdf-page-placeholder {
      font-size: 16px;
      font-weight: 600;
      color: #52525B;
    }

    .pdf-page-check {
      position: absolute;
      top: 6px;
      right: 6px;
      width: 20px;
      height: 20px;
      border-radius: 9999px;
      border: 1.5px solid var(--border-strong, var(--border));
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--tool-accent-ink, var(--accent-ink));
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .pdf-page-tile.is-selected .pdf-page-check {
      background: var(--tool-accent, var(--accent));
      border-color: var(--tool-accent, var(--accent));
    }

    .pdf-chunk-pill {
      position: absolute;
      top: 6px;
      right: 6px;
      padding: 2px 6px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      background: var(--tool-accent, var(--accent));
      color: var(--tool-accent-ink, var(--accent-ink));
    }

    .pdf-tile-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
    }

    .pdf-page-label {
      font-size: 12px;
      color: var(--text-2);
    }

    .pdf-page-tile.is-selected .pdf-page-label {
      color: var(--text);
      font-weight: 600;
    }

    .pdf-tile-actions {
      display: flex;
      align-items: center;
      gap: 2px;
    }

    .pdf-tile-btn {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: var(--text-2);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .pdf-tile-btn:hover:not(:disabled) {
      background: var(--surface-hover);
      color: var(--text);
    }

    .pdf-tile-btn.is-danger:hover:not(:disabled) {
      background: var(--danger-soft);
      color: var(--danger);
    }

    .pdf-tile-btn:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .pdf-load-more-btn {
      align-self: center;
      height: 36px;
      padding: 0 14px;
      border-radius: var(--ts-radius-sm, 8px);
      border: 1px solid var(--border);
      background: transparent;
      color: var(--text);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }

    .pdf-mode-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .pdf-mode-btn {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      min-height: 44px;
      padding: 10px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text);
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
    }

    .pdf-mode-btn.is-active {
      border-color: var(--tool-accent, var(--accent));
      background: var(--tool-accent-soft, var(--accent-soft));
      font-weight: 600;
    }

    .pdf-mode-output {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 6px;
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text-2);
      border: 1px solid var(--border);
    }

    .pdf-field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .pdf-field-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .pdf-field-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--text-2);
    }

    .pdf-field-count {
      font-size: 12px;
      color: var(--text-muted);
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

    .pdf-text-input.is-invalid {
      border-color: var(--danger);
    }

    .pdf-field-error {
      font-size: 12.5px;
      color: var(--danger);
      line-height: 1.4;
    }

    .pdf-field-meta {
      font-size: 12.5px;
      color: var(--text-2);
    }

    .pdf-advanced-toggle {
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      padding: 6px 0;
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

    .pdf-ghost-btn:focus-visible,
    .pdf-page-thumb:focus-visible,
    .pdf-tile-btn:focus-visible,
    .pdf-load-more-btn:focus-visible,
    .pdf-mode-btn:focus-visible,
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
    }

    @media (prefers-reduced-motion: reduce) {
      .pdf-page-tile,
      .pdf-page-img {
        transition: none;
      }
    }
  `]
})
export class PdfSplitPanelComponent implements OnDestroy {
  readonly maxFiles = MAX_SPLIT_BATCH_FILES;
  readonly maxFileMb = PDF_MAX_FILE_SIZE_MB;
  readonly maxPages = PDF_MAX_PAGES;
  readonly formatBytes = formatBytes;

  readonly items = signal<SplitQueueItem[]>([]);
  readonly undoStack = signal<SplitQueueItem[][]>([]);
  readonly pendingLocked = signal<PendingLockedPdf | null>(null);
  readonly isUnlocking = signal<boolean>(false);

  readonly mode = signal<SplitMode>('range');
  readonly pageRange = signal<string>('1');
  readonly everyN = signal<number>(1);
  readonly rangeTouched = signal<boolean>(false);
  readonly everyNTouched = signal<boolean>(false);

  readonly showAdvanced = signal<boolean>(false);
  readonly preserveMetadata = signal<boolean>(true);
  readonly outputPassword = signal<string>('');

  readonly thumbnails = signal<Record<number, string>>({});
  readonly visibleLimit = signal<number>(INITIAL_THUMBNAIL_LIMIT);

  readonly isReadingFile = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progressPercent = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly errorMessage = signal<string | null>(null);
  readonly result = signal<SplitResultView | null>(null);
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

  readonly singleDoc = computed<SplitQueueItem | null>(() => {
    const list = this.items();
    return list.length === 1 ? list[0] : null;
  });

  readonly activePageNumbers = computed<number[]>(() => {
    const doc = this.singleDoc();
    if (!doc) return [];
    const excluded = new Set(doc.excludedPages);
    const out: number[] = [];
    for (let p = 1; p <= doc.pageCount; p++) {
      if (!excluded.has(p)) out.push(p);
    }
    return out;
  });

  readonly visiblePageNumbers = computed<number[]>(() =>
    this.activePageNumbers().slice(0, this.visibleLimit())
  );

  readonly maxValidPage = computed<number>(() => {
    const list = this.items();
    if (list.length === 0) return 1;
    if (list.length === 1) return list[0].pageCount;
    return Math.min(...list.map((d) => d.pageCount));
  });

  readonly maxEveryN = computed<number>(() => {
    const doc = this.singleDoc();
    if (doc) return Math.max(1, this.activePageNumbers().length);
    const list = this.items();
    return list.length ? Math.min(...list.map((d) => d.pageCount)) : 1;
  });

  readonly selectedPages = computed<number[]>(() => {
    const doc = this.singleDoc();
    if (!doc) return [];
    const parsed = parsePageRanges(this.pageRange(), doc.pageCount);
    if (!parsed.valid) return [];
    const excluded = new Set(doc.excludedPages);
    return parsed.pages.filter((p) => !excluded.has(p));
  });

  readonly selectedPageSet = computed<Set<number>>(() => new Set(this.selectedPages()));

  readonly rangeError = computed<string | null>(() => {
    if (this.items().length === 0 || this.mode() !== 'range' || !this.rangeTouched()) return null;
    const parsed = parsePageRanges(this.pageRange(), this.maxValidPage());
    return parsed.valid ? null : (parsed.error || 'Invalid page range.');
  });

  readonly everyNError = computed<string | null>(() => {
    if (this.items().length === 0 || this.mode() !== 'every-n' || !this.everyNTouched()) return null;
    const n = Math.floor(Number(this.everyN()));
    if (!Number.isFinite(n) || n < 1) return 'Enter 1 or more pages per file.';
    if (n > this.maxEveryN()) return `Cannot exceed ${this.maxEveryN()} pages.`;
    return null;
  });

  readonly chunkCount = computed<number>(() => {
    const activeCount = this.activePageNumbers().length;
    if (activeCount === 0) return 0;
    const n = Math.max(1, Math.floor(Number(this.everyN()) || 1));
    return Math.ceil(activeCount / n);
  });

  readonly canSplit = computed<boolean>(() => {
    if (this.items().length === 0 || this.isProcessing() || this.isReadingFile()) return false;
    if (this.mode() === 'range') {
      return parsePageRanges(this.pageRange(), this.maxValidPage()).valid;
    }
    if (this.mode() === 'every-n') {
      const n = Math.floor(Number(this.everyN()));
      return Number.isFinite(n) && n >= 1 && n <= this.maxEveryN();
    }
    return true;
  });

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
      pageRotations: { ...it.pageRotations }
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
    if (prev.length === 1) {
      this.refreshSingleThumbnails(prev[0]);
    }
    this.liveAnnouncement.set('Undid last change');
  }

  async onFilesSelected(files: File[]): Promise<void> {
    if (!files.length) return;
    this.thumbAbortController?.abort();
    this.errorMessage.set(null);
    this.result.set(null);
    this.isReadingFile.set(true);

    const errors: string[] = [];
    const current = [...this.items()];
    const existingFingerprints = new Set(current.map((i) => i.fingerprint));
    const newlyAdded: SplitQueueItem[] = [];

    try {
      for (const file of files) {
        if (current.length >= MAX_SPLIT_BATCH_FILES) {
          errors.push(`Maximum ${MAX_SPLIT_BATCH_FILES} files allowed.`);
          break;
        }
        const fp = getFileFingerprint(file);
        if (existingFingerprints.has(fp)) continue;

        try {
          const inspected = await inspectPdfFile(file, PDF_MAX_PAGES, PDF_MAX_FILE_SIZE_BYTES);
          existingFingerprints.add(fp);
          const item: SplitQueueItem = {
            id: `${fp}_${Math.random().toString(36).slice(2, 8)}`,
            fingerprint: fp,
            name: inspected.name,
            sizeBytes: inspected.sizeBytes,
            pageCount: inspected.pageCount,
            bytes: inspected.bytes,
            thumbnailUrl: null,
            excludedPages: [],
            pageRotations: {}
          };
          current.push(item);
          newlyAdded.push(item);
        } catch (err) {
          if (err instanceof PdfOperationError && err.code === 'ENCRYPTED_PDF') {
            this.pendingLocked.set({
              fingerprint: fp,
              name: file.name,
              bytes: new Uint8Array(await file.arrayBuffer())
            });
          } else {
            errors.push(err instanceof Error ? err.message : `Unable to open "${file.name}".`);
          }
        }
      }

      if (newlyAdded.length > 0) {
        this.pushUndoSnapshot();
      }
      this.items.set(current);
      if (errors.length > 0) {
        this.errorMessage.set(errors[0]);
      }

      if (current.length === 1 && newlyAdded.length > 0) {
        this.pageRange.set(current[0].pageCount > 1 ? `1-${Math.min(2, current[0].pageCount)}` : '1');
        this.everyN.set(1);
        this.rangeTouched.set(false);
        this.everyNTouched.set(false);
        this.visibleLimit.set(INITIAL_THUMBNAIL_LIMIT);
        this.thumbnails.set({});
        this.refreshSingleThumbnails(current[0]);
      } else if (newlyAdded.length > 0) {
        void this.populateBatchThumbnails(newlyAdded);
      }
    } finally {
      this.isReadingFile.set(false);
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
      const item: SplitQueueItem = {
        id: `${locked.fingerprint}_${Math.random().toString(36).slice(2, 8)}`,
        fingerprint: locked.fingerprint,
        name: locked.name,
        sizeBytes: unlocked.bytes.byteLength,
        pageCount: unlocked.pageCount,
        bytes: unlocked.bytes,
        thumbnailUrl: null,
        excludedPages: [],
        pageRotations: {}
      };
      this.items.update((list) => [...list, item]);
      this.pendingLocked.set(null);
      if (this.items().length === 1) {
        this.pageRange.set(item.pageCount > 1 ? `1-${Math.min(2, item.pageCount)}` : '1');
        this.refreshSingleThumbnails(item);
      } else {
        void this.populateBatchThumbnails([item]);
      }
    } catch (err) {
      this.errorMessage.set(err instanceof Error ? err.message : 'Unable to unlock PDF.');
    } finally {
      this.isUnlocking.set(false);
    }
  }

  private refreshSingleThumbnails(doc: SplitQueueItem): void {
    const pages = Array.from(
      { length: Math.min(doc.pageCount, INITIAL_THUMBNAIL_LIMIT) },
      (_, i) => i + 1
    );
    void this.loadThumbnails(doc.bytes, pages);
  }

  private async populateBatchThumbnails(newItems: SplitQueueItem[]): Promise<void> {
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

  private async loadThumbnails(bytes: Uint8Array, pageNumbers: number[]): Promise<void> {
    this.thumbAbortController?.abort();
    const controller = new AbortController();
    this.thumbAbortController = controller;

    await renderPdfThumbnails(bytes, {
      pageNumbers,
      targetWidth: 160,
      signal: controller.signal,
      onThumbnail: (pageNum, dataUrl) => {
        if (!controller.signal.aborted) {
          this.thumbnails.update((curr) => ({ ...curr, [pageNum]: dataUrl }));
        }
      }
    });
  }

  showMorePages(): void {
    const doc = this.singleDoc();
    if (!doc) return;
    const prev = this.visibleLimit();
    const active = this.activePageNumbers();
    const next = Math.min(active.length, prev + INITIAL_THUMBNAIL_LIMIT);
    this.visibleLimit.set(next);

    const existing = this.thumbnails();
    const missing = active.slice(prev, next).filter((p) => !existing[p]);
    if (missing.length > 0) {
      void this.loadThumbnails(doc.bytes, missing);
    }
  }

  rotateSinglePage(pageNum: number): void {
    const doc = this.singleDoc();
    if (!doc || this.isProcessing()) return;
    this.pushUndoSnapshot();
    const curr = doc.pageRotations[pageNum] || 0;
    this.items.set([
      {
        ...doc,
        pageRotations: { ...doc.pageRotations, [pageNum]: (curr + 90) % 360 }
      }
    ]);
    this.result.set(null);
  }

  deleteSinglePage(pageNum: number): void {
    const doc = this.singleDoc();
    if (!doc || this.isProcessing() || this.activePageNumbers().length <= 1) return;
    this.pushUndoSnapshot();
    const nextExcluded = [...doc.excludedPages, pageNum];
    this.items.set([{ ...doc, excludedPages: nextExcluded }]);

    if (this.mode() === 'range') {
      const remainingSelected = this.selectedPages().filter((p) => p !== pageNum);
      this.pageRange.set(formatPageSelection(remainingSelected));
    }
    this.result.set(null);
  }

  removeItem(id: string): void {
    this.pushUndoSnapshot();
    const next = this.items().filter((i) => i.id !== id);
    this.items.set(next);
    if (next.length === 1) {
      this.refreshSingleThumbnails(next[0]);
    }
    this.result.set(null);
  }

  getActivePosition(pageNum: number): number {
    return this.activePageNumbers().indexOf(pageNum) + 1;
  }

  getChunkNumberForActive(pageNum: number): number {
    const pos = Math.max(1, this.getActivePosition(pageNum));
    const n = Math.max(1, Math.floor(Number(this.everyN()) || 1));
    return Math.ceil(pos / n);
  }

  togglePageSelection(pageNum: number): void {
    if (this.mode() !== 'range' || this.isProcessing()) return;
    const current = new Set(this.selectedPages());
    if (current.has(pageNum)) {
      current.delete(pageNum);
    } else {
      current.add(pageNum);
    }
    const sorted = Array.from(current).sort((a, b) => a - b);
    this.pageRange.set(formatPageSelection(sorted));
    this.rangeTouched.set(true);
    this.result.set(null);
  }

  selectAllPages(): void {
    const active = this.activePageNumbers();
    if (active.length === 0 || this.isProcessing()) return;
    this.pageRange.set(formatPageSelection(active));
    this.rangeTouched.set(true);
    this.result.set(null);
  }

  clearPageSelection(): void {
    if (this.isProcessing()) return;
    this.pageRange.set('');
    this.rangeTouched.set(true);
    this.result.set(null);
  }

  setMode(mode: SplitMode): void {
    this.mode.set(mode);
    this.result.set(null);
    this.errorMessage.set(null);
  }

  onRangeInput(value: string): void {
    this.pageRange.set(value);
    this.rangeTouched.set(true);
    this.result.set(null);
  }

  onEveryNInput(value: number | string): void {
    this.everyN.set(Number(value));
    this.everyNTouched.set(true);
    this.result.set(null);
  }

  async runSplit(): Promise<void> {
    const list = this.items();
    if (list.length === 0) return;
    this.rangeTouched.set(true);
    this.everyNTouched.set(true);
    if (!this.canSplit()) {
      const err = this.rangeError() || this.everyNError() || 'Check your split settings.';
      this.errorMessage.set(err);
      return;
    }

    this.errorMessage.set(null);
    this.result.set(null);
    this.isProcessing.set(true);
    this.progressPercent.set(0);
    this.progressLabel.set('Starting split...');

    const pwd = this.outputPassword().trim() || undefined;
    const keepMeta = this.preserveMetadata();

    try {
      if (list.length === 1) {
        const doc = list[0];
        const res: SplitPdfResult = await splitPdf({
          name: doc.name,
          bytes: doc.bytes,
          mode: this.mode(),
          pageRange: this.pageRange(),
          everyN: this.everyN(),
          excludedPages: doc.excludedPages,
          pageRotations: doc.pageRotations,
          preserveMetadata: keepMeta,
          outputPassword: pwd,
          maxPages: PDF_MAX_PAGES,
          onProgress: (pct, label) => {
            this.progressPercent.set(pct);
            this.progressLabel.set(label);
          }
        });
        this.result.set({
          isZip: res.isZip,
          downloadFilename: res.downloadFilename,
          downloadBlob: res.downloadBlob,
          sizeBytes: res.sizeBytes,
          title: res.isZip ? 'Split PDFs ready' : 'Extracted PDF ready',
          subtitle: `${res.downloadFilename} · ${res.outputs.length} ${res.outputs.length === 1 ? 'file' : 'files'} · ${formatBytes(res.sizeBytes)}`
        });
        this.liveAnnouncement.set(`Split complete: ${res.outputs.length} files ready`);
      } else {
        const batchRes: BatchSplitPdfResult = await splitBatchPdfs(
          list.map((doc) => ({
            name: doc.name,
            bytes: doc.bytes,
            mode: this.mode(),
            pageRange: this.pageRange(),
            everyN: this.everyN(),
            excludedPages: doc.excludedPages,
            pageRotations: doc.pageRotations,
            preserveMetadata: keepMeta,
            outputPassword: pwd,
            maxPages: PDF_MAX_PAGES
          })),
          (pct, label) => {
            this.progressPercent.set(pct);
            this.progressLabel.set(label);
          }
        );
        this.result.set({
          isZip: true,
          downloadFilename: batchRes.downloadFilename,
          downloadBlob: batchRes.downloadBlob,
          sizeBytes: batchRes.sizeBytes,
          title: 'Batch split complete',
          subtitle: `${batchRes.fileCount} PDFs -> ${batchRes.totalOutputs} files · ${formatBytes(batchRes.sizeBytes)}`
        });
        this.liveAnnouncement.set(`Batch split complete: ${batchRes.totalOutputs} files ready`);
      }
    } catch (err) {
      this.errorMessage.set(
        err instanceof PdfOperationError ? err.message : 'Failed to split PDF.'
      );
    } finally {
      this.isProcessing.set(false);
    }
  }

  downloadResult(): void {
    const res = this.result();
    if (res) {
      downloadBlob(res.downloadBlob, res.downloadFilename);
    }
  }

  resetAll(): void {
    this.thumbAbortController?.abort();
    this.thumbAbortController = null;
    if (this.items().length > 0) {
      this.pushUndoSnapshot();
    }
    this.items.set([]);
    this.thumbnails.set({});
    this.visibleLimit.set(INITIAL_THUMBNAIL_LIMIT);
    this.result.set(null);
    this.errorMessage.set(null);
    this.progressPercent.set(0);
    this.progressLabel.set('');
    this.rangeTouched.set(false);
    this.everyNTouched.set(false);
  }
}
