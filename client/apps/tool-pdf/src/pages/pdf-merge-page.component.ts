// apps/tool-pdf/src/pages/pdf-merge-page.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  inject,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  DropZoneDirective,
  DropZoneRejectedFile,
  HlmButtonImports,
  HlmInputImports,
  PresetChipItem,
  ToolHeroComponent,
  ToolShellComponent,
  TsErrorBannerComponent,
  TsIconComponent,
  TsProgressBarComponent
} from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { downloadBlob, formatBytes } from '@acklet/shared';
import {
  PDF_MERGE_LANDING_CONFIG,
  PDF_TOOL_LIMITS,
  PdfToolId
} from '../config/pdf-tools.config';
import { ValidatedPdfEntry, validatePdfFiles } from '../services/pdf-validation';
import {
  CustomMergeRow,
  MergeService,
  MergeServiceResult,
  PdfMergeMode,
  SequenceFileSuggestion,
  expandCustomPageRange,
  getSequenceSuggestions,
  parseCustomSequence,
  resolveSequenceBadgeTokens,
  sanitizeMergedFilename,
  serializeCustomSequence
} from '../services/merge.service';
import { renderFirstPageThumbnail } from '../core/pdf-thumbnails';
import { MergeSliceInput } from '../core/merge';
import { PDF_WORKSPACE_SHARED_STYLES } from './pdf-workspace.styles';

export interface MergeFileItem extends ValidatedPdfEntry {
  thumbnailUrl: string | null;
}

export interface SystemPreviewRecord {
  title: string;
  url: string;
  safeUrl: SafeResourceUrl | string;
  byteLength: number;
}

@Component({
  selector: 'app-pdf-merge-page',
  standalone: true,
  imports: [
    CommonModule,
    HlmButtonImports,
    HlmInputImports,
    ToolShellComponent,
    ToolHeroComponent,
    DropZoneDirective,
    TsIconComponent,
    TsErrorBannerComponent,
    TsProgressBarComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-tool-shell
      [tool]="manifest"
      [showInfoTabs]="false"
      [fullHeightLanding]="true"
    >
      <input
        #workspaceFileInput
        type="file"
        multiple
        [accept]="limits.acceptedFormatsAttr"
        class="pdf-hidden-input"
        (change)="onAddMoreInputChange($event)"
        aria-hidden="true"
        tabindex="-1"
      />

      <!-- 1. HERO UPLOAD VIEW -->
      @if (items().length === 0 && !result()) {
        <ts-tool-hero
          headingId="pdf-merge-hero-heading"
          [headlines]="landing.headlines"
          [headlineIntervalMs]="4000"
          [fillViewport]="true"
          [subtext]="landing.subtext"
          [showPrivacyBadge]="false"
          [selectButtonLabel]="'Select files'"
          [selectButtonAriaLabel]="'Select PDF files to merge'"
          [multiple]="true"
          [acceptedFormats]="limits.acceptedFormatsAttr"
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="limits.maxFiles"
          [dropOverlayText]="landing.dropOverlayText"
          [popularLabel]="landing.popularLabel"
          popularAriaLabel="Popular PDF merge tasks"
          [chipGroups]="landing.chipGroups"
          [chipCycleIntervalMs]="4000"
          [activeChipId]="selectedPresetId()"
          [openPickerOnChipSelect]="true"
          [externalError]="validationError()"
          (presetSelected)="onPresetSelected($event)"
          (filesSelected)="onFilesAdded($event)"
          (filesRejected)="onDropRejected($event)"
        />
      } @else if (result(); as res) {
        <!-- 3. SEPARATE RESULT VIEW (Workspace hidden once merge succeeds) -->
        <section
          class="pdf-result-view-card"
          role="region"
          aria-label="Merged PDF result"
        >
          <div class="result-top-bar">
            <button
              type="button"
              hlmBtn
              variant="ghost"
              size="sm"
              (click)="backToWorkspace()"
            >
              <ts-icon name="arrow-left" [size]="15" />
              <span>Back</span>
            </button>
          </div>

          <div class="result-hero-row">
            <button
              type="button"
              class="result-cover-thumb"
              (click)="openMergedPreview()"
              aria-label="Preview merged PDF"
              title="Preview merged PDF"
            >
              @if (mergedThumbnailUrl(); as thumb) {
                <img [src]="thumb" alt="Page 1 of merged PDF" class="result-cover-img" />
              } @else {
                <span class="file-thumb-fallback">PDF</span>
              }
            </button>

            <div class="result-heading-block">
              <h2 class="result-ready-title">Your merged PDF is ready</h2>
              <div class="result-stats-line">
                {{ res.totalPages }} {{ res.totalPages === 1 ? 'page' : 'pages' }} &middot; {{ formatSize(res.sizeBytes) }}
              </div>
            </div>
          </div>

          <div class="control-section">
            <label class="control-label" for="merged-output-filename">Output file name</label>
            <div class="output-filename-group" [class.is-invalid]="!!filenameError()">
              <input
                id="merged-output-filename"
                class="output-filename-input borderless-input no-focus-ring"
                type="text"
                maxlength="96"
                [value]="outputFilenameBase()"
                (input)="onOutputFilenameInput($any($event.target).value)"
                (blur)="normalizeFilenameOnBlur()"
                placeholder="merged"
                aria-describedby="output-pdf-ext-addon"
              />
              <span id="output-pdf-ext-addon" class="output-filename-ext-addon">.pdf</span>
            </div>
            @if (filenameError(); as fnErr) {
              <p class="field-error-text" role="alert">{{ fnErr }}</p>
            }
          </div>

          <div class="result-actions-row">
            <button
              type="button"
              hlmBtn
              variant="outline"
              (click)="openMergedPreview()"
            >
              <ts-icon name="eye" [size]="16" />
              <span>Preview</span>
            </button>

            <button
              type="button"
              hlmBtn
              variant="default"
              [disabled]="!!filenameError()"
              (click)="downloadResult()"
            >
              <ts-icon name="download" [size]="16" />
              <span>Download</span>
            </button>

            <button
              type="button"
              hlmBtn
              variant="ghost"
              class="pdf-danger-outline-btn"
              (click)="startOver()"
            >
              <ts-icon name="rotate-ccw" [size]="16" />
              <span>Start over</span>
            </button>
          </div>

          @if (hasDownloaded()) {
            <div class="downloaded-confirmation-box" role="status" aria-live="polite">
              <span class="downloaded-status-pill">
                <ts-icon name="check-circle" [size]="16" />
                <span>Downloaded</span>
              </span>

              <div class="downloaded-handoff-links">
                <button
                  type="button"
                  hlmBtn
                  variant="outline"
                  size="sm"
                  (click)="handoffToTool('pdf-split')"
                >
                  <ts-icon name="scissors" [size]="14" />
                  <span>Split this PDF</span>
                </button>

                <button
                  type="button"
                  hlmBtn
                  variant="outline"
                  size="sm"
                  (click)="handoffToTool('pdf-compress')"
                >
                  <ts-icon name="minimize-2" [size]="14" />
                  <span>Compress this PDF</span>
                </button>
              </div>
            </div>
          }
        </section>
      } @else {
        <!-- 2. MERGE WORKSPACE VIEW -->
        <section
          class="pdf-workspace-card"
          role="region"
          aria-label="PDF Merge workspace"
          [class.is-drag-over]="isWorkspaceDrag()"
          tsDropZone
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="remainingCapacity()"
          (dragActiveChange)="isWorkspaceDrag.set($event)"
          (filesAccepted)="onFilesAdded($event)"
          (filesRejected)="onDropRejected($event)"
        >
          <header class="workspace-header">
            <div class="workspace-title-group">
              <h2 class="workspace-title">Merge PDF Workspace</h2>
              <span class="workspace-meta-line">
                {{ items().length }} of {{ limits.maxFiles }} files &middot; {{ totalInputPages() }} input pages &middot; {{ totalSizeLabel() }}
              </span>
            </div>

            <div class="workspace-header-actions">
              <button
                type="button"
                hlmBtn
                variant="outline"
                size="sm"
                [disabled]="items().length >= limits.maxFiles || isProcessing()"
                (click)="openAddMorePicker()"
              >
                <ts-icon name="file-plus" [size]="14" />
                <span>Add PDFs</span>
              </button>
              <button
                type="button"
                hlmBtn
                variant="ghost"
                size="sm"
                class="pdf-danger-outline-btn"
                [disabled]="isProcessing()"
                (click)="startOver()"
              >
                <ts-icon name="rotate-ccw" [size]="14" />
                <span>Start over</span>
              </button>
            </div>
          </header>

          <!-- Mode Switch: All pages vs Custom pages -->
          <div
            class="merge-mode-switch"
            [class.is-custom]="mergeMode() === 'custom'"
            role="tablist"
            aria-label="Merge mode"
          >
            <span class="merge-mode-indicator" aria-hidden="true"></span>
            <button
              type="button"
              role="tab"
              class="merge-mode-btn"
              [class.is-active]="mergeMode() === 'all'"
              [attr.aria-selected]="mergeMode() === 'all'"
              (click)="setMergeMode('all')"
            >
              All pages
            </button>
            <button
              type="button"
              role="tab"
              class="merge-mode-btn"
              [class.is-active]="mergeMode() === 'custom'"
              [attr.aria-selected]="mergeMode() === 'custom'"
              (click)="setMergeMode('custom')"
            >
              Custom pages
            </button>
          </div>

          @if (operationError(); as err) {
            <ts-error-banner [message]="err" (dismiss)="operationError.set(null)" />
          }

          <!-- File List with Thumbnails, Order Numbers, Drag Handles & Move Up/Down -->
          <div class="file-queue-list" role="list" aria-label="PDF files to merge">
            @for (item of items(); track item.id; let i = $index) {
              <div
                class="file-queue-row"
                role="listitem"
                [attr.data-file-row-index]="i"
                [class.is-dragging]="draggingIndex() === i"
                [class.is-drag-target]="dragOverIndex() === i && draggingIndex() !== i"
                (dragover)="onRowDragOver($event, i)"
                (drop)="onRowDrop($event, i)"
              >
                <div class="file-row-main">
                  <button
                    type="button"
                    class="drag-handle-btn"
                    draggable="true"
                    [disabled]="isProcessing()"
                    (dragstart)="onRowDragStart($event, i)"
                    (dragend)="onRowDragEnd()"
                    (touchstart)="onTouchReorderStart($event, i)"
                    (touchmove)="onTouchReorderMove($event)"
                    (touchend)="onTouchReorderEnd()"
                    aria-label="Drag to reorder file {{ i + 1 }}"
                    title="Drag to reorder"
                  >
                    <ts-icon name="grip-vertical" [size]="16" />
                  </button>

                  <span class="file-index-badge" [attr.aria-label]="'Order ' + (i + 1)">{{ i + 1 }}</span>

                  <button
                    type="button"
                    class="file-thumb-btn"
                    (click)="openInputPreview(item)"
                    [attr.aria-label]="'Preview ' + item.name"
                    title="Click to preview PDF"
                  >
                    @if (item.thumbnailUrl) {
                      <img [src]="item.thumbnailUrl" [alt]="'Page 1 of ' + item.name" class="file-thumb-img" />
                    } @else {
                      <span class="file-thumb-fallback">PDF</span>
                    }
                  </button>

                  <div class="file-row-info">
                    <span class="file-row-name" [title]="item.name">{{ item.name }}</span>
                    <span class="file-row-meta">{{ item.sizeLabel }} &middot; {{ item.pageCount }} {{ item.pageCount === 1 ? 'page' : 'pages' }}</span>
                  </div>
                </div>

                <div class="file-row-actions">
                  <button
                    type="button"
                    hlmBtn
                    variant="ghost"
                    size="icon-sm"
                    [disabled]="isProcessing()"
                    (click)="openInputPreview(item)"
                    [attr.aria-label]="'Preview ' + item.name"
                    title="Preview PDF"
                  >
                    <ts-icon name="eye" [size]="15" />
                  </button>
                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    size="icon-sm"
                    [disabled]="i === 0 || isProcessing()"
                    (click)="moveUp(i)"
                    aria-label="Move up"
                    title="Move up"
                  >
                    <ts-icon name="arrow-up" [size]="15" />
                  </button>
                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    size="icon-sm"
                    [disabled]="i === items().length - 1 || isProcessing()"
                    (click)="moveDown(i)"
                    aria-label="Move down"
                    title="Move down"
                  >
                    <ts-icon name="arrow-down" [size]="15" />
                  </button>
                  <button
                    type="button"
                    hlmBtn
                    variant="ghost"
                    size="icon-sm"
                    class="pdf-danger-outline-btn is-icon-only"
                    [disabled]="isProcessing()"
                    (click)="removeFile(item.id)"
                    aria-label="Remove file"
                    title="Remove"
                  >
                    <ts-icon name="x" [size]="15" />
                  </button>
                </div>
              </div>
            }
          </div>

          <!-- Custom Pages Builder (shown when mode === 'custom' or animating out) -->
          @if (mergeMode() === 'custom' || isClosingCustomPanel()) {
            <div
              class="custom-merge-panel"
              [class.is-closing]="isClosingCustomPanel()"
              role="region"
              aria-label="Custom page sequence"
            >
              <div class="custom-merge-header">
                <span class="control-label">Page ranges in output order</span>
                <div class="workspace-header-actions">
                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    size="sm"
                    [disabled]="isProcessing()"
                    (click)="addCustomRow()"
                  >
                    <ts-icon name="plus" [size]="14" />
                    <span>Add range</span>
                  </button>
                  <button
                    type="button"
                    hlmBtn
                    variant="ghost"
                    size="xs"
                    (click)="showAdvancedSequence.set(!showAdvancedSequence())"
                  >
                    <ts-icon name="sliders" [size]="13" />
                    <span>Advanced</span>
                  </button>
                </div>
              </div>

              @if (customRows().length === 0) {
                <p class="field-error-text" role="alert">Add at least one page range row.</p>
              } @else {
                <div class="custom-rows-list">
                  @for (row of evaluatedCustomRows(); track row.row.id; let rIdx = $index) {
                    <div class="custom-row-block">
                      <div class="custom-row-controls">
                        <div class="custom-dropdown-container" (click)="$event.stopPropagation()">
                          @let selectedMeta = getFileDisplayMeta(row.row.fileId);
                          <button
                            type="button"
                            class="custom-dropdown-trigger"
                            [class.is-open]="openFileDropdownRowId() === row.row.id"
                            [disabled]="isProcessing()"
                            (click)="toggleFileDropdown(row.row.id)"
                            [attr.aria-expanded]="openFileDropdownRowId() === row.row.id"
                            [attr.aria-label]="'File for range row ' + (rIdx + 1)"
                          >
                            <span class="custom-dropdown-value">
                              @if (selectedMeta) {
                                <span class="custom-dropdown-badge">{{ selectedMeta.orderNumber }}</span>
                                <span class="custom-dropdown-name">{{ selectedMeta.item.name }}</span>
                                <span class="custom-dropdown-meta">({{ selectedMeta.item.pageCount }}p)</span>
                              } @else {
                                <span class="custom-dropdown-name">Select PDF file</span>
                              }
                            </span>
                            <span
                              class="custom-dropdown-chevron"
                              [class.is-rotated]="openFileDropdownRowId() === row.row.id"
                            >
                              <ts-icon name="chevron-down" [size]="15" />
                            </span>
                          </button>

                          @if (openFileDropdownRowId() === row.row.id) {
                            <div class="custom-dropdown-panel" role="listbox" [attr.aria-label]="'Select PDF for row ' + (rIdx + 1)">
                              @for (f of items(); track f.id; let fIdx = $index) {
                                <button
                                  type="button"
                                  role="option"
                                  class="custom-dropdown-item"
                                  [class.is-selected]="f.id === row.row.fileId"
                                  [attr.aria-selected]="f.id === row.row.fileId"
                                  (click)="selectCustomRowFile(row.row.id, f.id)"
                                >
                                  <span class="custom-dropdown-item-left">
                                    <span class="custom-dropdown-badge">{{ fIdx + 1 }}</span>
                                    <span class="custom-dropdown-name">{{ f.name }}</span>
                                    <span class="custom-dropdown-meta">({{ f.pageCount }} {{ f.pageCount === 1 ? 'page' : 'pages' }})</span>
                                  </span>
                                  @if (f.id === row.row.fileId) {
                                    <ts-icon name="check" [size]="14" />
                                  }
                                </button>
                              }
                            </div>
                          }
                        </div>

                        <div class="custom-range-field-col">
                          <input
                            hlmInput
                            type="text"
                            [class.is-invalid]="!!row.validation.error"
                            [value]="row.row.pageRange"
                            [disabled]="isProcessing()"
                            (input)="onCustomRowRangeInput(row.row.id, $any($event.target).value)"
                            placeholder="Enter pages (e.g. 1-3, 5)"
                            [attr.aria-label]="'Pages for row ' + (rIdx + 1)"
                            [attr.aria-invalid]="!!row.validation.error"
                          />
                          @if (row.validation.error; as rowErr) {
                            <p class="field-error-text" role="alert">{{ rowErr }}</p>
                          }
                        </div>

                        <button
                          type="button"
                          hlmBtn
                          variant="ghost"
                          size="icon-sm"
                          class="pdf-danger-outline-btn is-icon-only"
                          [disabled]="isProcessing()"
                          (click)="removeCustomRow(row.row.id)"
                          [attr.aria-label]="'Remove range row ' + (rIdx + 1)"
                          title="Remove row"
                        >
                          <ts-icon name="x" [size]="15" />
                        </button>
                      </div>
                    </div>
                  }
                </div>
              }

              @if (showAdvancedSequence()) {
                <div class="custom-advanced-box" (click)="$event.stopPropagation()">
                  <div class="seq-header-row">
                    <div class="seq-title-group">
                      <label class="control-label" for="custom-advanced-seq">
                        Sequence expression
                      </label>
                      <span class="seq-syntax-tag">file#:pages, ...</span>
                    </div>

                    <button
                      type="button"
                      class="seq-help-btn"
                      [attr.aria-expanded]="showSequenceHelp()"
                      aria-label="How sequence expression works"
                      title="How sequence expression works"
                      (click)="showSequenceHelp.set(!showSequenceHelp())"
                    >
                      ?
                    </button>
                  </div>

                  @if (showSequenceHelp()) {
                    <div class="seq-help-panel" role="note">
                      <div>
                        Write <strong>fileNumber:pages</strong> separated by commas. The merged PDF follows your exact left-to-right order, and files or pages can repeat. Type a file number (like <code>1</code> or <code>2</code>) to pick its file automatically.
                      </div>
                      <div class="seq-help-examples">
                        <span>Example:</span>
                        <button
                          type="button"
                          class="seq-example-chip"
                          (click)="applySequenceExample()"
                        >
                          {{ recommendedSequenceExample() }}
                        </button>
                      </div>
                    </div>
                  }

                  <div class="seq-input-wrap">
                    <input
                      id="custom-advanced-seq"
                      hlmInput
                      type="text"
                      [class.is-invalid]="!!advancedSequenceError()"
                      [value]="advancedSequenceText()"
                      [disabled]="isProcessing()"
                      (focus)="onSequenceFocus()"
                      (input)="onAdvancedSequenceInput($any($event.target).value)"
                      (keydown)="onSequenceKeydown($event)"
                      placeholder="Type a file number (e.g. 1:1-3, 2:4-6)"
                      autocomplete="off"
                    />

                    @if (sequenceSuggestionsOpen() && sequenceSuggestions().length > 0) {
                      <div class="seq-suggest-panel" role="listbox" aria-label="Matching PDF files">
                        @for (sug of sequenceSuggestions(); track sug.fileId; let sIdx = $index) {
                          <button
                            type="button"
                            role="option"
                            class="seq-suggest-item"
                            [class.is-active]="activeSuggestionIndex() === sIdx"
                            [attr.aria-selected]="activeSuggestionIndex() === sIdx"
                            (click)="applySequenceSuggestion(sug)"
                          >
                            <span class="custom-dropdown-item-left">
                              <span class="custom-dropdown-badge">{{ sug.fileNumber }}</span>
                              <span class="seq-badge-name">{{ sug.fileName }}</span>
                              <span class="custom-dropdown-meta">({{ sug.pageCount }} pages)</span>
                            </span>
                            <span class="seq-suggest-code">{{ sug.suggestedExpression }}</span>
                          </button>
                        }
                      </div>
                    }
                  </div>

                  @if (resolvedSequenceBadges().length > 0) {
                    <div class="seq-badges-row" aria-label="Resolved files in sequence">
                      @for (tok of resolvedSequenceBadges(); track $index) {
                        @if (tok.fileName) {
                          <span class="seq-file-badge" [class.is-invalid]="!tok.valid" [title]="tok.fileName">
                            <span class="seq-badge-name">{{ tok.fileName }}</span>
                            @if (tok.pageRange) {
                              <span class="seq-badge-pages">: {{ tok.pageRange }}</span>
                            }
                          </span>
                        } @else {
                          <span class="seq-file-badge is-invalid">
                            <span>{{ tok.error || ('File ' + tok.fileNumber + ' not found') }}</span>
                          </span>
                        }
                      }
                    </div>
                  }

                  @if (advancedSequenceError(); as advErr) {
                    <p class="field-error-text" role="alert">{{ advErr }}</p>
                  }
                </div>
              }
            </div>
          }

          @if (validationError(); as vErr) {
            <p class="field-error-text" role="alert">{{ vErr }}</p>
          }

          @if (mergeMode() === 'all' && items().length === 1) {
            <p class="field-error-text" role="status">Add at least 2 PDF files to merge all pages.</p>
          }

          @if (isProcessing()) {
            <ts-progress-bar [value]="progress()" [label]="progressLabel() || 'Merging PDFs...'" />
          }

          <footer class="workspace-footer-actions">
            <p class="output-summary-line" aria-live="polite">
              {{ outputSummaryText() }}
            </p>

            <button
              type="button"
              hlmBtn
              variant="default"
              [disabled]="!canMerge()"
              (click)="runMerge()"
            >
              <ts-icon name="merge" [size]="16" />
              <span>{{ isProcessing() ? 'Merging...' : 'Merge PDF' }}</span>
            </button>
          </footer>
        </section>
      }
    </ts-tool-shell>

    @if (lastPreviewedTarget(); as preview) {
      <div
        class="pdf-preview-backdrop"
        [class.is-closing]="isClosingPreview()"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'Preview ' + preview.title"
        (click)="closePreview()"
      >
        <div class="pdf-preview-dialog" (click)="$event.stopPropagation()">
          <header class="pdf-preview-header">
            <div class="pdf-preview-title-group">
              <ts-icon name="file-text" [size]="16" />
              <h3 class="pdf-preview-title" [title]="preview.title">{{ preview.title }}</h3>
              <span class="pdf-preview-meta-pill">{{ formatSize(preview.byteLength) }}</span>
            </div>

            <button
              type="button"
              hlmBtn
              variant="ghost"
              size="icon-sm"
              class="pdf-danger-outline-btn is-icon-only"
              aria-label="Close preview"
              title="Close (Esc)"
              (click)="closePreview()"
            >
              <ts-icon name="x" [size]="16" />
            </button>
          </header>

          <div class="pdf-preview-frame-body">
            <iframe
              class="pdf-system-frame"
              [src]="preview.safeUrl"
              [title]="'PDF preview of ' + preview.title"
            ></iframe>
          </div>
        </div>
      </div>
    }
  `,
  styles: [PDF_WORKSPACE_SHARED_STYLES]
})
export class PdfMergePageComponent implements OnDestroy {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['pdf-merge'];
  readonly landing = PDF_MERGE_LANDING_CONFIG;
  readonly limits = PDF_TOOL_LIMITS;

  readonly openToolWithFile = output<{ toolId: PdfToolId; file: File }>();

  readonly workspaceFileInput = viewChild<ElementRef<HTMLInputElement>>('workspaceFileInput');

  private readonly sanitizer = inject(DomSanitizer, { optional: true });

  readonly items = signal<MergeFileItem[]>([]);
  readonly mergeMode = signal<PdfMergeMode>('all');
  readonly isClosingCustomPanel = signal<boolean>(false);
  readonly customRows = signal<CustomMergeRow[]>([]);
  readonly openFileDropdownRowId = signal<string | null>(null);
  readonly showAdvancedSequence = signal<boolean>(false);
  readonly showSequenceHelp = signal<boolean>(false);
  readonly sequenceSuggestionsOpen = signal<boolean>(false);
  readonly activeSuggestionIndex = signal<number>(-1);
  readonly advancedSequenceText = signal<string>('');
  readonly advancedSequenceError = signal<string | null>(null);

  readonly selectedPresetId = signal<string | null>(null);
  readonly isWorkspaceDrag = signal<boolean>(false);
  readonly draggingIndex = signal<number | null>(null);
  readonly dragOverIndex = signal<number | null>(null);
  private touchReorderActiveIndex: number | null = null;

  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly validationError = signal<string | null>(null);
  readonly operationError = signal<string | null>(null);

  readonly result = signal<MergeServiceResult | null>(null);
  readonly mergedThumbnailUrl = signal<string | null>(null);
  readonly outputFilenameInput = signal<string>('merged.pdf');
  readonly hasDownloaded = signal<boolean>(false);

  readonly lastPreviewedTarget = signal<SystemPreviewRecord | null>(null);
  readonly isClosingPreview = signal<boolean>(false);
  private previewCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private customPanelCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private previewObjectUrls: string[] = [];
  private thumbAbortController: AbortController | null = null;

  readonly remainingCapacity = computed(() =>
    Math.max(0, this.limits.maxFiles - this.items().length)
  );

  readonly totalInputPages = computed(() =>
    this.items().reduce((sum, item) => sum + item.pageCount, 0)
  );

  readonly totalSizeLabel = computed(() =>
    formatBytes(this.items().reduce((sum, item) => sum + item.sizeBytes, 0))
  );

  readonly evaluatedCustomRows = computed(() => {
    const fileList = this.items();
    const orderById = new Map<string, { index: number; item: MergeFileItem }>();
    fileList.forEach((item, index) => orderById.set(item.id, { index, item }));

    return this.customRows().map(row => {
      const target = orderById.get(row.fileId);
      if (!target) {
        return {
          row,
          sourceIndex: -1,
          validation: {
            valid: false,
            pageNumbers: [],
            error: 'Select an uploaded PDF file.'
          }
        };
      }
      const validation = expandCustomPageRange(
        row.pageRange,
        target.item.pageCount,
        target.index + 1
      );
      return { row, sourceIndex: target.index, validation };
    });
  });

  readonly customOutputStats = computed(() => {
    const rows = this.evaluatedCustomRows();
    if (rows.length === 0 || rows.some(r => !r.validation.valid)) {
      return { valid: false, pageCount: 0, fileCount: 0 };
    }
    const pageCount = rows.reduce((sum, r) => sum + r.validation.pageNumbers.length, 0);
    const fileCount = new Set(rows.map(r => r.sourceIndex)).size;
    return { valid: pageCount > 0, pageCount, fileCount };
  });

  readonly outputSummaryText = computed<string>(() => {
    if (this.mergeMode() === 'custom') {
      const stats = this.customOutputStats();
      if (!stats.valid) {
        return 'Output: fix invalid ranges above to preview page count.';
      }
      const pLabel = stats.pageCount === 1 ? 'page' : 'pages';
      const fLabel = stats.fileCount === 1 ? 'file' : 'files';
      return `Output: ${stats.pageCount} ${pLabel} from ${stats.fileCount} ${fLabel}`;
    }

    const pCount = this.totalInputPages();
    const fCount = this.items().length;
    return `Output: ${pCount} ${pCount === 1 ? 'page' : 'pages'} from ${fCount} ${fCount === 1 ? 'file' : 'files'}`;
  });

  readonly canMerge = computed(() => {
    if (this.isProcessing()) return false;
    if (this.mergeMode() === 'custom') {
      return (
        this.items().length >= 1 &&
        !this.advancedSequenceError() &&
        this.customOutputStats().valid
      );
    }
    return this.items().length >= 2;
  });

  readonly resolvedSequenceBadges = computed(() =>
    resolveSequenceBadgeTokens(this.advancedSequenceText(), this.items())
  );

  readonly sequenceSuggestions = computed(() =>
    getSequenceSuggestions(this.advancedSequenceText(), this.items())
  );

  readonly recommendedSequenceExample = computed(() => {
    const list = this.items();
    if (list.length === 0) return '1:1-3, 2:4-6';
    const first = `1:1-${Math.min(3, list[0].pageCount)}`;
    if (list.length === 1) return first;
    const second = `2:1-${Math.min(2, list[1].pageCount)}`;
    return `${first}, ${second}`;
  });

  readonly filenameCheck = computed(() => sanitizeMergedFilename(this.outputFilenameInput()));
  readonly outputFilenameBase = computed(() =>
    this.outputFilenameInput().replace(/\.pdf$/i, '')
  );
  readonly filenameError = computed(() => this.filenameCheck().error);

  @HostListener('document:click')
  onDocumentClick(): void {
    this.openFileDropdownRowId.set(null);
    this.sequenceSuggestionsOpen.set(false);
    this.activeSuggestionIndex.set(-1);
  }

  @HostListener('document:keydown.escape')
  onDocumentEscape(): void {
    if (this.lastPreviewedTarget()) {
      this.closePreview();
      return;
    }
    this.openFileDropdownRowId.set(null);
    this.sequenceSuggestionsOpen.set(false);
    this.activeSuggestionIndex.set(-1);
  }

  ngOnDestroy(): void {
    this.clearMemory();
  }

  getFileDisplayMeta(fileId: string): { orderNumber: number; item: MergeFileItem } | null {
    const idx = this.items().findIndex(f => f.id === fileId);
    if (idx < 0) return null;
    return { orderNumber: idx + 1, item: this.items()[idx] };
  }

  toggleFileDropdown(rowId: string): void {
    this.openFileDropdownRowId.set(this.openFileDropdownRowId() === rowId ? null : rowId);
  }

  selectCustomRowFile(rowId: string, newFileId: string): void {
    this.onCustomRowFileChange(rowId, newFileId);
    this.openFileDropdownRowId.set(null);
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  onPresetSelected(chip: PresetChipItem): void {
    this.selectedPresetId.set(chip.id);
  }

  setMergeMode(mode: PdfMergeMode): void {
    if (this.customPanelCloseTimer) {
      clearTimeout(this.customPanelCloseTimer);
      this.customPanelCloseTimer = null;
    }

    const prevMode = this.mergeMode();
    if (prevMode === 'custom' && mode === 'all') {
      this.mergeMode.set('all');
      this.isClosingCustomPanel.set(true);
      this.customPanelCloseTimer = setTimeout(() => {
        this.isClosingCustomPanel.set(false);
        this.customPanelCloseTimer = null;
      }, 190);
      this.operationError.set(null);
      return;
    }

    this.isClosingCustomPanel.set(false);
    this.mergeMode.set(mode);
    this.operationError.set(null);
    if (mode === 'custom' && this.customRows().length === 0 && this.items().length > 0) {
      const first = this.items()[0];
      const seedRows: CustomMergeRow[] = [
        {
          id: this.createRowId(),
          fileId: first.id,
          pageRange: `1-${first.pageCount}`
        }
      ];
      this.customRows.set(seedRows);
      this.syncAdvancedFromRows(seedRows);
    }
  }

  openAddMorePicker(): void {
    const input = this.workspaceFileInput()?.nativeElement;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  onAddMoreInputChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      void this.onFilesAdded(files);
    }
  }

  async onFilesAdded(files: File[]): Promise<void> {
    this.validationError.set(null);
    this.operationError.set(null);
    this.result.set(null);

    const validated = await validatePdfFiles(
      files,
      this.items().length,
      this.limits.maxFiles
    );

    if (validated.errors.length > 0) {
      this.validationError.set(validated.errors[0]);
    }

    if (validated.valid.length > 0) {
      const newItems: MergeFileItem[] = validated.valid.map(entry => ({
        ...entry,
        thumbnailUrl: null
      }));
      this.items.update(curr => [...curr, ...newItems]);

      // Ensure custom mode has an initial row if user adds files while in custom mode
      if (this.mergeMode() === 'custom' && this.customRows().length === 0) {
        const first = this.items()[0];
        const seed = [{ id: this.createRowId(), fileId: first.id, pageRange: `1-${first.pageCount}` }];
        this.customRows.set(seed);
      }
      this.syncAdvancedFromRows(this.customRows());

      void this.populateInputThumbnails(newItems);
    }
  }

  onDropRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.validationError.set(rejected[0].message);
    }
  }

  // ── Task 3: Ordering (Drag-and-drop, Touch reorder, Move up / Move down) ──
  onRowDragStart(event: DragEvent, index: number): void {
    this.draggingIndex.set(index);
    this.dragOverIndex.set(index);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(index));
    }
  }

  onRowDragOver(event: DragEvent, index: number): void {
    if (this.draggingIndex() === null) return;
    event.preventDefault();
    if (this.dragOverIndex() !== index) {
      this.dragOverIndex.set(index);
    }
  }

  onRowDrop(event: DragEvent, targetIndex: number): void {
    event.preventDefault();
    const fromIndex = this.draggingIndex();
    this.onRowDragEnd();
    if (fromIndex !== null && fromIndex !== targetIndex) {
      this.reorderItem(fromIndex, targetIndex);
    }
  }

  onRowDragEnd(): void {
    this.draggingIndex.set(null);
    this.dragOverIndex.set(null);
  }

  onTouchReorderStart(_event: TouchEvent, index: number): void {
    this.touchReorderActiveIndex = index;
    this.draggingIndex.set(index);
    this.dragOverIndex.set(index);
  }

  onTouchReorderMove(event: TouchEvent): void {
    if (this.touchReorderActiveIndex === null || typeof document === 'undefined') return;
    const touch = event.touches[0];
    if (!touch) return;
    event.preventDefault();

    const el = document.elementFromPoint(touch.clientX, touch.clientY) as HTMLElement | null;
    const rowEl = el?.closest?.('[data-file-row-index]') as HTMLElement | null;
    if (rowEl) {
      const targetAttr = rowEl.getAttribute('data-file-row-index');
      const targetIndex = targetAttr ? Number.parseInt(targetAttr, 10) : -1;
      if (targetIndex >= 0 && targetIndex < this.items().length && targetIndex !== this.touchReorderActiveIndex) {
        this.reorderItem(this.touchReorderActiveIndex, targetIndex);
        this.touchReorderActiveIndex = targetIndex;
        this.draggingIndex.set(targetIndex);
        this.dragOverIndex.set(targetIndex);
      }
    }
  }

  onTouchReorderEnd(): void {
    this.touchReorderActiveIndex = null;
    this.onRowDragEnd();
  }

  moveUp(index: number): void {
    if (index <= 0) return;
    this.reorderItem(index, index - 1);
  }

  moveDown(index: number): void {
    if (index < 0 || index >= this.items().length - 1) return;
    this.reorderItem(index, index + 1);
  }

  reorderItem(fromIndex: number, toIndex: number): void {
    const list = this.items();
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    const next = [...list];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    this.items.set(next);
    this.syncAdvancedFromRows(this.customRows());
  }

  removeFile(id: string): void {
    this.validationError.set(null);
    this.operationError.set(null);
    this.items.update(curr => curr.filter(item => item.id !== id));

    const remainingIds = new Set(this.items().map(i => i.id));
    const filteredRows = this.customRows().filter(row => remainingIds.has(row.fileId));
    this.customRows.set(filteredRows);
    this.syncAdvancedFromRows(filteredRows);
  }

  // ── Task 4: Custom Page Rows & Bidirectional Advanced Sequence Sync ──
  addCustomRow(): void {
    const list = this.items();
    if (list.length === 0) return;
    const lastRow = this.customRows()[this.customRows().length - 1];
    const nextFile = list[Math.min(this.customRows().length, list.length - 1)] || list[0];
    const defaultFile = lastRow ? (list.find(f => f.id !== lastRow.fileId) || list[0]) : nextFile;

    const updated: CustomMergeRow[] = [
      ...this.customRows(),
      {
        id: this.createRowId(),
        fileId: defaultFile.id,
        pageRange: `1-${defaultFile.pageCount}`
      }
    ];
    this.customRows.set(updated);
    this.syncAdvancedFromRows(updated);
  }

  onCustomRowFileChange(rowId: string, newFileId: string): void {
    const updated = this.customRows().map(row =>
      row.id === rowId ? { ...row, fileId: newFileId } : row
    );
    this.customRows.set(updated);
    this.syncAdvancedFromRows(updated);
  }

  onCustomRowRangeInput(rowId: string, pageRange: string): void {
    const updated = this.customRows().map(row =>
      row.id === rowId ? { ...row, pageRange } : row
    );
    this.customRows.set(updated);
    this.syncAdvancedFromRows(updated);
  }

  removeCustomRow(rowId: string): void {
    const updated = this.customRows().filter(row => row.id !== rowId);
    this.customRows.set(updated);
    this.syncAdvancedFromRows(updated);
  }

  onAdvancedSequenceInput(expr: string): void {
    this.advancedSequenceText.set(expr);
    const hasSuggestions = getSequenceSuggestions(expr, this.items()).length > 0;
    this.sequenceSuggestionsOpen.set(hasSuggestions);
    this.activeSuggestionIndex.set(hasSuggestions ? 0 : -1);

    const parsed = parseCustomSequence(expr, this.items());
    if (!parsed.valid) {
      this.advancedSequenceError.set(parsed.error);
      return;
    }

    this.advancedSequenceError.set(null);
    this.customRows.set(
      parsed.rows.map(r => ({
        id: this.createRowId(),
        fileId: r.fileId,
        pageRange: r.pageRange
      }))
    );
  }

  onSequenceFocus(): void {
    if (this.sequenceSuggestions().length > 0) {
      this.sequenceSuggestionsOpen.set(true);
    }
  }

  onSequenceKeydown(event: KeyboardEvent): void {
    const suggestions = this.sequenceSuggestions();
    if (!this.sequenceSuggestionsOpen() || suggestions.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeSuggestionIndex.update(idx => (idx + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeSuggestionIndex.update(idx => (idx <= 0 ? suggestions.length - 1 : idx - 1));
    } else if (event.key === 'Tab' || (event.key === 'Enter' && this.activeSuggestionIndex() >= 0)) {
      event.preventDefault();
      const chosen = suggestions[Math.max(0, this.activeSuggestionIndex())] ?? suggestions[0];
      if (chosen) {
        this.applySequenceSuggestion(chosen);
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.sequenceSuggestionsOpen.set(false);
      this.activeSuggestionIndex.set(-1);
    }
  }

  applySequenceSuggestion(suggestion: SequenceFileSuggestion): void {
    const raw = this.advancedSequenceText();
    const before = raw.slice(0, suggestion.prefixStartIndex);
    const separator = before && !/\s$/.test(before) ? ' ' : '';
    const nextExpr = `${before}${separator}${suggestion.suggestedExpression}`;
    this.sequenceSuggestionsOpen.set(false);
    this.activeSuggestionIndex.set(-1);
    this.onAdvancedSequenceInput(nextExpr);
  }

  applySequenceExample(): void {
    const example = this.recommendedSequenceExample();
    this.showSequenceHelp.set(false);
    this.onAdvancedSequenceInput(example);
  }

  private syncAdvancedFromRows(rows: readonly CustomMergeRow[]): void {
    this.advancedSequenceError.set(null);
    this.advancedSequenceText.set(serializeCustomSequence(rows, this.items()));
  }

  // ── Task 2 & Task 6: System PDF Viewer Preview (Input & Merged Output) ──
  openInputPreview(item: MergeFileItem): void {
    this.openSystemPdfPreview(item.bytes, item.name);
  }

  openMergedPreview(): void {
    const res = this.result();
    if (!res) return;
    const displayName = this.filenameCheck().filename || res.outputFileName || 'merged.pdf';
    this.openSystemPdfPreview(res.bytes, displayName);
  }

  private openSystemPdfPreview(bytes: Uint8Array, title: string): void {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
    if (this.previewCloseTimer) {
      clearTimeout(this.previewCloseTimer);
      this.previewCloseTimer = null;
    }
    this.isClosingPreview.set(false);

    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    const objectUrl = URL.createObjectURL(blob);
    this.previewObjectUrls.push(objectUrl);

    const safeUrl = this.sanitizer
      ? this.sanitizer.bypassSecurityTrustResourceUrl(objectUrl)
      : objectUrl;
    this.lastPreviewedTarget.set({
      title,
      url: objectUrl,
      safeUrl,
      byteLength: bytes.byteLength
    });
  }

  closePreview(): void {
    if (!this.lastPreviewedTarget() || this.isClosingPreview()) return;
    this.isClosingPreview.set(true);
    this.previewCloseTimer = setTimeout(() => {
      this.closePreviewImmediate();
    }, 190);
  }

  private closePreviewImmediate(): void {
    if (this.previewCloseTimer) {
      clearTimeout(this.previewCloseTimer);
      this.previewCloseTimer = null;
    }
    this.isClosingPreview.set(false);
    this.revokePreviewUrls();
  }

  backToWorkspace(): void {
    this.closePreviewImmediate();
    this.result.set(null);
    this.mergedThumbnailUrl.set(null);
    this.hasDownloaded.set(false);
    this.operationError.set(null);
  }

  private revokePreviewUrls(): void {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const url of this.previewObjectUrls) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke failures in constrained environments
        }
      }
    }
    this.previewObjectUrls = [];
    this.lastPreviewedTarget.set(null);
  }

  // ── Execute Merge & Task 5 Separate Result View ──
  async runMerge(): Promise<void> {
    if (!this.canMerge()) return;

    this.isProcessing.set(true);
    this.progress.set(0);
    this.operationError.set(null);

    try {
      const mode = this.mergeMode();
      let orderedSlices: MergeSliceInput[] | undefined;

      if (mode === 'custom') {
        orderedSlices = this.evaluatedCustomRows().map(row => ({
          sourceIndex: row.sourceIndex,
          pageNumbers: row.validation.pageNumbers
        }));
      }

      const res = await MergeService.run(this.items(), {
        mode,
        orderedSlices,
        outputFilename: 'merged.pdf',
        onProgress: (pct, label) => {
          this.progress.set(pct);
          if (label) this.progressLabel.set(label);
        }
      });

      this.result.set(res);
      this.outputFilenameInput.set(res.outputFileName);
      this.hasDownloaded.set(false);
      this.mergedThumbnailUrl.set(null);

      void renderFirstPageThumbnail(res.bytes, 160).then(url => {
        if (url && this.result() === res) {
          this.mergedThumbnailUrl.set(url);
        }
      });
    } catch (err) {
      this.operationError.set(err instanceof Error ? err.message : 'Unable to merge files.');
    } finally {
      this.isProcessing.set(false);
    }
  }

  onOutputFilenameInput(rawValue: string): void {
    const withoutExt = (rawValue ?? '').replace(/\.pdf$/i, '');
    this.outputFilenameInput.set(withoutExt);
  }

  normalizeFilenameOnBlur(): void {
    const check = sanitizeMergedFilename(this.outputFilenameInput());
    if (check.filename) {
      this.outputFilenameInput.set(check.filename);
    }
  }

  downloadResult(): void {
    const res = this.result();
    const check = this.filenameCheck();
    if (!res || !check.filename) return;
    this.outputFilenameInput.set(check.filename);
    downloadBlob(res.blob, check.filename);
    this.hasDownloaded.set(true);
  }

  handoffToTool(targetTool: 'pdf-split' | 'pdf-compress'): void {
    const res = this.result();
    if (!res) return;
    const name = this.filenameCheck().filename || res.outputFileName || 'merged.pdf';
    const file = new File([new Uint8Array(res.bytes)], name, { type: 'application/pdf' });
    this.openToolWithFile.emit({ toolId: targetTool, file });
  }

  startOver(): void {
    this.clearMemory();
  }

  private clearMemory(): void {
    this.thumbAbortController?.abort();
    this.thumbAbortController = null;
    if (this.customPanelCloseTimer) {
      clearTimeout(this.customPanelCloseTimer);
      this.customPanelCloseTimer = null;
    }
    this.isClosingCustomPanel.set(false);
    this.closePreviewImmediate();
    this.openFileDropdownRowId.set(null);
    this.sequenceSuggestionsOpen.set(false);
    this.activeSuggestionIndex.set(-1);
    this.showSequenceHelp.set(false);
    this.items.set([]);
    this.customRows.set([]);
    this.advancedSequenceText.set('');
    this.advancedSequenceError.set(null);
    this.showAdvancedSequence.set(false);
    this.mergeMode.set('all');
    this.result.set(null);
    this.mergedThumbnailUrl.set(null);
    this.outputFilenameInput.set('merged.pdf');
    this.hasDownloaded.set(false);
    this.validationError.set(null);
    this.operationError.set(null);
    this.progress.set(0);
    this.progressLabel.set('');
  }

  private async populateInputThumbnails(addedItems: MergeFileItem[]): Promise<void> {
    this.thumbAbortController?.abort();
    const controller = new AbortController();
    this.thumbAbortController = controller;

    for (const entry of addedItems) {
      if (controller.signal.aborted) return;
      const thumbUrl = await renderFirstPageThumbnail(entry.bytes, 96, controller.signal);
      if (thumbUrl && !controller.signal.aborted) {
        this.items.update(list =>
          list.map(item => (item.id === entry.id ? { ...item, thumbnailUrl: thumbUrl } : item))
        );
      }
    }
  }

  private createRowId(): string {
    return `row-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }
}
