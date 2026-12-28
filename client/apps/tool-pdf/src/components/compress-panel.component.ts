// apps/tool-pdf/src/components/compress-panel.component.ts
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
  PDF_MAX_PAGES,
  PdfOperationError,
  inspectPdfFile
} from '../core/pdf-common';
import {
  BatchCompressPdfResult,
  CompressionLevel,
  compressBatchPdfs,
  compressPdf
} from '../core/compress';
import { renderFirstPageThumbnail } from '../core/pdf-thumbnails';
import { unlockPdfWithPassword } from '../core/pdf-crypto';
import { PdfUnlockPromptComponent } from './pdf-unlock-prompt.component';

import { TranslocoPipe } from '@jsverse/transloco';
const MAX_COMPRESS_BATCH_FILES = 20;

interface CompressQueueItem {
  id: string;
  fingerprint: string;
  name: string;
  sizeBytes: number;
  pageCount: number;
  bytes: Uint8Array;
  thumbnailUrl: string | null;
}

interface PendingLockedPdf {
  fingerprint: string;
  name: string;
  bytes: Uint8Array;
}

interface CompressionLevelOption {
  id: CompressionLevel;
  label: string;
}

const COMPRESSION_LEVELS: CompressionLevelOption[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' }
];

@Component({
  selector: 'app-pdf-compress-panel',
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
            icon="minimize-2"
            heading="pdf.compressPanel.heading"
            subtext="pdf.compressPanel.subtext"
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
          <!-- Left: Single Document or Batch File List -->
          <section class="pdf-stage-card" [attr.aria-label]="'pdf.compressPanel.pdfsToCompressAria' | transloco">
            <header class="pdf-stage-header">
              <div class="pdf-stage-title-wrap">
                <h2 class="pdf-stage-title">
                  {{ items().length === 1 ? 'Selected document' : 'PDFs to compress' }}
                </h2>
                @if (items().length > 1) {
                  <span class="pdf-count-pill font-mono">{{ items().length }} / {{ maxFiles }}</span>
                }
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
                <li class="pdf-single-file-card">
                  <div class="pdf-file-badge" aria-hidden="true">
                    @if (doc.thumbnailUrl) {
                      <img [src]="doc.thumbnailUrl" [alt]="doc.name" class="pdf-thumb-img" />
                    } @else {
                      <ts-icon name="pdf" [size]="24" />
                    }
                  </div>
                  <div class="pdf-file-meta">
                    <span class="pdf-file-name">{{ doc.name }}</span>
                    <span class="pdf-file-sub font-mono">
                      {{ formatBytes(doc.sizeBytes) }} · {{ doc.pageCount }} {{ doc.pageCount === 1 ? 'page' : 'pages' }}
                    </span>
                  </div>
                  @if (items().length > 1) {
                    <button
                      type="button"
                      class="pdf-icon-btn is-danger"
                      [disabled]="isProcessing()"
                      (click)="removeItem(doc.id)"
                      [attr.aria-label]="'Remove ' + doc.name"
                    >
                      <ts-icon name="trash-2" [size]="15" />
                    </button>
                  }
                </li>
              }
            </ul>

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

          <!-- Right: Compression Options + Action + Result -->
          <aside class="pdf-options-card" [attr.aria-label]="'pdf.compressPanel.compressionOptionsAria' | transloco">
            <div class="pdf-options-header">
              <h3 class="pdf-options-title">{{ 'pdf.compressPanel.compression' | transloco }}</h3>
            </div>

            <div class="pdf-level-grid" role="radiogroup" [attr.aria-label]="'pdf.compressPanel.compressionLevelAria' | transloco">
              @for (opt of levels; track opt.id) {
                <button
                  type="button"
                  role="radio"
                  class="pdf-level-btn"
                  [class.is-active]="!useTargetSize() && level() === opt.id"
                  [attr.aria-checked]="!useTargetSize() && level() === opt.id"
                  [disabled]="isProcessing()"
                  (click)="selectPreset(opt.id)"
                >
                  {{ opt.label }}
                </button>
              }
            </div>

            <!-- Target Size Option -->
            <div class="pdf-target-box">
              <label class="pdf-checkbox-row">
                <input
                  type="checkbox"
                  [ngModel]="useTargetSize()"
                  (ngModelChange)="useTargetSize.set($event); result.set(null)"
                  [disabled]="isProcessing()"
                />
                <span>{{ 'pdf.compressPanel.targetMaxSize' | transloco }}</span>
              </label>

              @if (useTargetSize()) {
                <div class="pdf-target-row">
                  <input
                    type="number"
                    min="1"
                    max="50000"
                    class="pdf-text-input font-mono"
                    [ngModel]="targetSizeValue()"
                    (ngModelChange)="targetSizeValue.set($event); result.set(null)"
                    [attr.aria-label]="'pdf.compressPanel.targetMaximumFileSizeAria' | transloco"
                    [disabled]="isProcessing()"
                  />
                  <select
                    class="pdf-unit-select font-mono"
                    [ngModel]="targetSizeUnit()"
                    (ngModelChange)="targetSizeUnit.set($event); result.set(null)"
                    [attr.aria-label]="'pdf.compressPanel.targetSizeUnitAria' | transloco"
                    [disabled]="isProcessing()"
                  >
                    <option value="KB">KB</option>
                    <option value="MB">MB</option>
                  </select>
                </div>
              }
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
                <p class="pdf-tradeoff-note">
                  {{ 'pdf.compressPanel.lowKeepsSelectableTextLosslessMedium' | transloco }}
                </p>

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
                  <label class="pdf-field-label" for="compressPassword">{{ 'pdf.compressPanel.protectOutputOptional' | transloco }}</label>
                  <input
                    id="compressPassword"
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
              [disabled]="isProcessing() || isReadingFile()"
              (click)="runCompress()"
            >
              <ts-icon name="minimize-2" [size]="16" />
              <span>{{ isProcessing() ? 'Compressing...' : (items().length > 1 ? 'Compress all (' + items().length + ')' : 'Compress PDF') }}</span>
            </button>

            @if (result(); as batch) {
              @let singleRes = batch.results.length === 1 ? batch.results[0] : null;
              @let allFallback = singleRes ? singleRes.usedOriginalFallback : batch.savedBytes === 0;
              <ts-result-card
                [title]="allFallback ? 'Original kept' : (batch.isZip ? 'Compressed PDFs ready' : 'Compressed PDF ready')"
                [tone]="allFallback ? 'warning' : 'success'"
                [badgeText]="batch.savedPercent > 0 ? '-' + batch.savedPercent + '%' : ''"
                [subtitle]="singleRes ? (singleRes.notice || (singleRes.filename + ' · ' + singleRes.pageCount + ' pages')) : (batch.results.length + ' files · ' + batch.downloadFilename)"
                [downloadLabel]="batch.isZip ? 'Download ZIP' : (allFallback ? 'Download original PDF' : 'Download compressed PDF')"
                secondaryLabel="Start over"
                (download)="downloadResult()"
                (secondaryAction)="resetAll()"
              >
                <div class="pdf-size-compare font-mono">
                  <div class="pdf-compare-col">
                    <span class="pdf-compare-label">{{ 'common.formats.original' | transloco }}</span>
                    <span class="pdf-compare-val">{{ formatBytes(batch.totalOriginalBytes) }}</span>
                  </div>
                  <ts-icon name="arrow-right" [size]="16" class="pdf-compare-arrow" />
                  <div class="pdf-compare-col">
                    <span class="pdf-compare-label">{{ allFallback ? 'Kept' : 'Compressed' }}</span>
                    <span class="pdf-compare-val is-result">{{ formatBytes(batch.totalCompressedBytes) }}</span>
                  </div>
                </div>
              </ts-result-card>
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

    .pdf-batch-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .pdf-single-file-card {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 12px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
    }

    .pdf-file-badge {
      width: 44px;
      height: 56px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--tool-accent-soft, var(--accent-soft));
      color: var(--tool-accent, var(--accent));
      border: 1px solid var(--tool-accent-border, var(--accent-border));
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

    .pdf-level-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }

    .pdf-level-btn {
      height: 42px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text);
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
    }

    .pdf-level-btn:hover:not(:disabled) {
      border-color: var(--tool-accent-border, var(--accent-border));
    }

    .pdf-level-btn.is-active {
      border-color: var(--tool-accent, var(--accent));
      background: var(--tool-accent-soft, var(--accent-soft));
      color: var(--tool-accent, var(--accent));
      font-weight: 600;
    }

    .pdf-target-box {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--ts-surface-inset, var(--surface-2));
      border: 1px solid var(--border);
    }

    .pdf-target-row {
      display: flex;
      gap: 8px;
    }

    .pdf-unit-select {
      width: 76px;
      height: 40px;
      padding: 0 8px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border-strong, var(--border));
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text);
      font-size: 13.5px;
      font-weight: 600;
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

    .pdf-tradeoff-note {
      margin: 0;
      font-size: 12.5px;
      color: var(--text-2);
      line-height: 1.45;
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
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text);
      font-size: 14px;
      width: 100%;
      min-width: 0;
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

    .pdf-size-compare {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--ts-surface-inset, var(--surface-2));
      border: 1px solid var(--border);
    }

    .pdf-compare-col {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pdf-compare-label {
      font-size: 11px;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .pdf-compare-val {
      font-size: 14px;
      font-weight: 600;
      color: var(--text);
    }

    .pdf-compare-val.is-result {
      color: var(--success);
    }

    .pdf-compare-arrow {
      color: var(--text-muted);
    }

    .pdf-ghost-btn:focus-visible,
    .pdf-level-btn:focus-visible,
    .pdf-advanced-toggle:focus-visible,
    .pdf-text-input:focus-visible,
    .pdf-unit-select:focus-visible,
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
  `]
})
export class PdfCompressPanelComponent implements OnDestroy {
  readonly maxFiles = MAX_COMPRESS_BATCH_FILES;
  readonly maxFileMb = PDF_MAX_FILE_SIZE_MB;
  readonly maxPages = PDF_MAX_PAGES;
  readonly levels = COMPRESSION_LEVELS;
  readonly formatBytes = formatBytes;

  readonly items = signal<CompressQueueItem[]>([]);
  readonly undoStack = signal<CompressQueueItem[][]>([]);
  readonly pendingLocked = signal<PendingLockedPdf | null>(null);
  readonly isUnlocking = signal<boolean>(false);

  readonly level = signal<CompressionLevel>('medium');
  readonly useTargetSize = signal<boolean>(false);
  readonly targetSizeValue = signal<number>(2);
  readonly targetSizeUnit = signal<'KB' | 'MB'>('MB');

  readonly showAdvanced = signal<boolean>(false);
  readonly preserveMetadata = signal<boolean>(false);
  readonly outputPassword = signal<string>('');

  readonly isReadingFile = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progressPercent = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly errorMessage = signal<string | null>(null);
  readonly result = signal<BatchCompressPdfResult | null>(null);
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

  readonly targetBytes = computed<number | undefined>(() => {
    if (!this.useTargetSize()) return undefined;
    const raw = Number(this.targetSizeValue());
    if (!Number.isFinite(raw) || raw <= 0) return undefined;
    return this.targetSizeUnit() === 'MB' ? Math.round(raw * 1024 * 1024) : Math.round(raw * 1024);
  });

  ngOnDestroy(): void {
    this.thumbAbortController?.abort();
    this.items.set([]);
    this.undoStack.set([]);
    this.result.set(null);
  }

  private pushUndoSnapshot(): void {
    const snap = this.items().map((it) => ({ ...it }));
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

  async onFilesSelected(files: File[]): Promise<void> {
    if (!files.length) return;
    this.thumbAbortController?.abort();
    this.errorMessage.set(null);
    this.result.set(null);
    this.isReadingFile.set(true);

    const errors: string[] = [];
    const current = [...this.items()];
    const existingFingerprints = new Set(current.map((i) => i.fingerprint));
    const newlyAdded: CompressQueueItem[] = [];

    try {
      for (const file of files) {
        if (current.length >= MAX_COMPRESS_BATCH_FILES) {
          errors.push(`Maximum ${MAX_COMPRESS_BATCH_FILES} files allowed.`);
          break;
        }
        const fp = getFileFingerprint(file);
        if (existingFingerprints.has(fp)) continue;

        try {
          const inspected = await inspectPdfFile(file, PDF_MAX_PAGES, PDF_MAX_FILE_SIZE_BYTES);
          existingFingerprints.add(fp);
          const item: CompressQueueItem = {
            id: `${fp}_${Math.random().toString(36).slice(2, 8)}`,
            fingerprint: fp,
            name: inspected.name,
            sizeBytes: inspected.sizeBytes,
            pageCount: inspected.pageCount,
            bytes: inspected.bytes,
            thumbnailUrl: null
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

      if (newlyAdded.length > 0) {
        void this.populateThumbnails(newlyAdded);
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
      const item: CompressQueueItem = {
        id: `${locked.fingerprint}_${Math.random().toString(36).slice(2, 8)}`,
        fingerprint: locked.fingerprint,
        name: locked.name,
        sizeBytes: unlocked.bytes.byteLength,
        pageCount: unlocked.pageCount,
        bytes: unlocked.bytes,
        thumbnailUrl: null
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

  private async populateThumbnails(newItems: CompressQueueItem[]): Promise<void> {
    const controller = new AbortController();
    this.thumbAbortController = controller;
    for (const item of newItems) {
      if (controller.signal.aborted) break;
      const url = await renderFirstPageThumbnail(item.bytes, 96, controller.signal);
      if (url && !controller.signal.aborted) {
        this.items.update((list) =>
          list.map((entry) =>
            entry.id === item.id ? { ...entry, thumbnailUrl: url } : entry
          )
        );
      }
    }
  }

  selectPreset(level: CompressionLevel): void {
    this.useTargetSize.set(false);
    this.level.set(level);
    this.preserveMetadata.set(level === 'low');
    this.result.set(null);
    this.errorMessage.set(null);
  }

  removeItem(id: string): void {
    this.pushUndoSnapshot();
    this.items.set(this.items().filter((i) => i.id !== id));
    this.result.set(null);
  }

  async runCompress(): Promise<void> {
    const list = this.items();
    if (list.length === 0 || this.isProcessing()) return;

    this.errorMessage.set(null);
    this.result.set(null);
    this.isProcessing.set(true);
    this.progressPercent.set(0);
    this.progressLabel.set('Compressing PDF...');

    const target = this.targetBytes();
    const keepMeta = this.preserveMetadata();
    const pwd = this.outputPassword().trim() || undefined;

    try {
      if (list.length === 1) {
        const doc = list[0];
        const single = await compressPdf({
          name: doc.name,
          bytes: doc.bytes,
          level: this.level(),
          targetSizeBytes: target,
          preserveMetadata: keepMeta,
          outputPassword: pwd,
          maxPages: PDF_MAX_PAGES,
          onProgress: (pct, label) => {
            this.progressPercent.set(pct);
            this.progressLabel.set(label);
          }
        });
        this.result.set({
          results: [single],
          totalOriginalBytes: single.originalSizeBytes,
          totalCompressedBytes: single.compressedSizeBytes,
          savedBytes: single.savedBytes,
          savedPercent: single.savedPercent,
          isZip: false,
          downloadFilename: single.filename,
          downloadBlob: single.blob
        });
      } else {
        const batch = await compressBatchPdfs(
          list.map((doc) => ({
            name: doc.name,
            bytes: doc.bytes,
            level: this.level(),
            targetSizeBytes: target,
            preserveMetadata: keepMeta,
            outputPassword: pwd,
            maxPages: PDF_MAX_PAGES
          })),
          (pct, label) => {
            this.progressPercent.set(pct);
            this.progressLabel.set(label);
          }
        );
        this.result.set(batch);
      }

      const finalRes = this.result()!;
      this.liveAnnouncement.set(
        finalRes.savedBytes > 0
          ? `Compressed PDFs ready: ${finalRes.savedPercent}% smaller`
          : 'Original files kept'
      );
    } catch (err) {
      this.errorMessage.set(
        err instanceof PdfOperationError ? err.message : 'Failed to compress PDF.'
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
    this.result.set(null);
    this.errorMessage.set(null);
    this.progressPercent.set(0);
    this.progressLabel.set('');
  }
}
