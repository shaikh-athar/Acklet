// apps/tool-pdf/src/pages/pdf-split-page.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';
import {
  CloudDropboxService,
  CloudGoogleDriveService,
  DropZoneDirective,
  DropZoneRejectedFile,
  FileTransferService,
  HlmButtonImports,
  HlmInputImports,
  PresetChipItem,
  ToolHeroComponent,
  ToolShellComponent,
  ToastService,
  TsDropboxButtonComponent,
  TsIconComponent,
  TsNextStepSuggestionsComponent,
  TsProgressBarComponent,
  TsTooltipDirective
} from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { downloadBlob, formatBytes, resolveActiveOperationFromLocation } from '@acklet/shared';
import {
  PDF_SPLIT_LANDING_CONFIG,
  PDF_TOOL_LIMITS,
  PdfSplitMode,
  PdfSplitPresetPayload,
  PdfToolId
} from '../config/pdf-tools.config';
import {
  ValidatedPdfEntry,
  sanitizeOutputFilename,
  stripOutputExtension,
  validatePdfFiles,
  validateSplitInterval,
  validateSplitRangeExpression
} from '../services/pdf-validation';
import { SplitService, SplitServiceResult } from '../services/split.service';
import { SplitOutputFile } from '../core/split';
import {
  applyBlankDetectionToPagePlan,
  detectBlankPages,
  formatBlankRemovalEstimate,
  formatBlankRemovedNotice
} from '../core/pdf-blank-pages';
import {
  PdfPageEditSummary,
  PdfPagePlanEntry,
  countBlankExcludedPages,
  createDefaultPagePlan,
  getActivePageCount,
  getPagePlanEditSummary,
  hasPagePlanEdits
} from '../core/pdf-common';
import { renderFirstPageThumbnail } from '../core/pdf-thumbnails';
import { PdfPageEditorComponent } from '../components/pdf-page-editor.component';
import { PdfOutputOptionsComponent } from '../components/pdf-output-options.component';
import {
  PdfOutputMarksOptions,
  createDefaultOutputMarksOptions
} from '../core/pdf-output-marks';
import {
  PdfSystemPreviewController,
  PdfSystemPreviewOverlayComponent
} from '../components/pdf-system-preview-overlay.component';
import { PDF_WORKSPACE_SHARED_STYLES } from './pdf-workspace.styles';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-pdf-split-page',
  standalone: true,
  imports: [
    CommonModule,
    HlmButtonImports,
    HlmInputImports,
    ToolShellComponent,
    ToolHeroComponent,
    DropZoneDirective,
    TsIconComponent,
    TsDropboxButtonComponent,
    TsProgressBarComponent,
    TsTooltipDirective,
    PdfSystemPreviewOverlayComponent,
    PdfPageEditorComponent,
    PdfOutputOptionsComponent,
    TsNextStepSuggestionsComponent, TranslocoPipe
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
        [multiple]="false"
        [accept]="limits.acceptedFormatsAttr"
        class="pdf-hidden-input"
        (change)="onReplaceFileChange($event)"
        aria-hidden="true"
        tabindex="-1"
      />

      <!-- 1. LANDING UPLOAD VIEW -->
      @if (!selectedFile() && !result()) {
        <ts-tool-hero
          headingId="pdf-split-hero-heading"
          [headlines]="heroHeadlines"
          [headlineIntervalMs]="activeOperation ? 0 : 4000"
          [fillViewport]="true"
          [subtext]="landing.subtext"
          [showPrivacyBadge]="false"
          [selectButtonLabel]="'Select files'"
          [selectButtonAriaLabel]="'pdf.pages.selectToSplitAria' | transloco"
          [multiple]="false"
          [acceptedFormats]="limits.acceptedFormatsAttr"
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="1"
          [dropOverlayText]="landing.dropOverlayText"
          [popularLabel]="landing.popularLabel"
          [popularAriaLabel]="'pdf.pages.popularSplitAria' | transloco"
          [chipGroups]="landing.chipGroups"
          [chipCycleIntervalMs]="4000"
          [activeChipId]="selectedPresetId()"
          [openPickerOnChipSelect]="true"
          (presetSelected)="onPresetSelected($event)"
          (filesSelected)="onFilesSelected($event)"
          (filesRejected)="onDropRejected($event)"
        />
      } @else if (result(); as res) {
        <!-- 3. SEPARATE OUTPUT RESULT VIEW -->
        <section
          class="pdf-result-view-card"
          role="region"
          [attr.aria-label]="'pdf.pdfSplitPage.splitPdfResultAria' | transloco"
        >
          <div class="result-top-bar">
            <button
              type="button"
              hlmBtn variant="ghost"
              size="sm"
              (click)="backToWorkspace()"
            >
              <ts-icon name="arrow-left" [size]="15" />
              <span>{{ 'common.actions.back' | transloco }}</span>
            </button>
          </div>

          <div class="result-hero-row">
            @if (res.outputFormat === 'pdf') {
              <button
                type="button"
                class="result-cover-thumb"
                (click)="openOutputPreview()"
                [attr.aria-label]="'pdf.pdfSplitPage.previewSplitPdfAria' | transloco"
                [attr.title]="'pdf.pdfSplitPage.previewSplitPdfAria' | transloco"
              >
                @if (outputThumbnailUrl(); as thumb) {
                  <img [src]="thumb" [attr.alt]="'pdf.pdfSplitPage.page1OfSplitPdf' | transloco" class="result-cover-img" />
                } @else {
                  <span class="file-thumb-fallback">PDF</span>
                }
              </button>
            } @else {
              <button
                type="button"
                class="zip-cover-badge"
                (click)="openOutputPreview()"
                [attr.aria-label]="'pdf.pdfSplitPage.previewFirstSplitPdfPartAria' | transloco"
                [attr.title]="'pdf.pdfSplitPage.previewFirstSplitPdfPartAria' | transloco"
              >
                <ts-icon name="file-archive" [size]="24" />
                <span>{{ 'pdf.pdfSplitPage.pdfs' | transloco : { v0: (res.partCount) } }}</span>
              </button>
            }

            <div class="result-heading-block">
              <h2 class="result-ready-title">
                {{ res.outputFormat === 'zip' ? 'Your split PDFs are ready' : 'Your split PDF is ready' }}
              </h2>
              <div class="result-stats-line">
                {{ res.message }} &middot; {{ formatSize(res.sizeBytes) }}
                @if (res.removedBlankCount > 0) {
                  &middot; {{ formatBlankRemoved(res.removedBlankCount) }}
                }
              </div>
            </div>
          </div>

          @if (res.outputFormat === 'zip' && res.outputs.length > 0) {
            <div class="split-parts-list" role="list" [attr.aria-label]="'pdf.pdfSplitPage.extractedPdfPartsAria' | transloco">
              @for (part of res.outputs; track part.filename) {
                <div class="split-part-row" role="listitem">
                  <div class="split-part-info">
                    <span class="split-part-name" [title]="part.filename">{{ part.filename }}</span>
                    <span class="split-part-meta">
                      Pages {{ part.pageRangeLabel }} &middot; {{ part.pageCount }} {{ part.pageCount === 1 ? 'page' : 'pages' }} &middot; {{ formatSize(part.bytes.byteLength) }}
                    </span>
                  </div>
                  <button
                    type="button"
                    hlmBtn variant="ghost"
                    size="icon-sm"
                    (click)="openPartPreview(part)"
                    [attr.aria-label]="'Preview ' + part.filename"
                    [tsTooltip]="'pdf.pdfCompressPage.previewPdf' | transloco"
                  >
                    <ts-icon name="eye" [size]="15" />
                  </button>
                </div>
              }
            </div>
          }

          <div class="control-section">
            <label class="control-label" for="split-output-filename">{{ 'pdf.pdfCompressPage.outputFileName' | transloco }}</label>
            <div class="output-filename-group" [class.is-invalid]="!!filenameError()">
              <input
                id="split-output-filename"
                class="output-filename-input borderless-input no-focus-ring"
                type="text"
                maxlength="96"
                [value]="outputFilenameBase()"
                (input)="onOutputFilenameInput($any($event.target).value)"
                (blur)="normalizeFilenameOnBlur()"
                [placeholder]="'pdf.pdfSplitPage.splitPlaceholder' | transloco"
                aria-describedby="split-output-ext-addon"
              />
              <span id="split-output-ext-addon" class="output-filename-ext-addon">.{{ res.outputFormat }}</span>
            </div>
            @if (filenameError(); as fnErr) {
              <p class="field-error-text" role="alert">{{ fnErr }}</p>
            }
          </div>

          <div class="result-actions-row">
            @if (res.primaryBytes) {
              <button
                type="button"
                hlmBtn variant="outline"
                (click)="openOutputPreview()"
              >
                <ts-icon name="eye" [size]="16" />
                <span>{{ res.outputFormat === 'zip' ? 'Preview first' : 'Preview' }}</span>
              </button>
            }

            <button
              type="button"
              hlmBtn variant="default"
              [disabled]="!!filenameError()"
              (click)="downloadResult()"
            >
              <ts-icon name="download" [size]="16" />
              <span>{{ res.outputFormat === 'zip' ? 'Download ZIP' : 'Download' }}</span>
            </button>

            @if (cloudDropbox?.isConfigured()) {
              <ts-dropbox-button
                mode="export"
                label="Save to Dropbox"
                [disabled]="!!filenameError()"
                (exportRequested)="saveResultToCloud('dropbox')"
              />
            }
            @if (cloudGoogleDrive?.isConfigured()) {
              <ts-dropbox-button
                provider="google"
                mode="export"
                label="Save to Drive"
                [disabled]="!!filenameError()"
                (exportRequested)="saveResultToCloud('google')"
              />
            }

            <button
              type="button"
              hlmBtn variant="outline"
              (click)="splitAgain()"
            >
              <ts-icon name="scissors" [size]="16" />
              <span>{{ 'pdf.pdfSplitPage.splitAgain' | transloco }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="ghost"
              class="pdf-danger-outline-btn"
              (click)="startOver()"
            >
              <ts-icon name="rotate-ccw" [size]="16" />
              <span>{{ 'pdf.pdfCompressPage.startOver' | transloco }}</span>
            </button>
          </div>

          @if (hasDownloaded()) {
            <div class="downloaded-confirmation-box" role="status" aria-live="polite">
              <span class="downloaded-status-pill">
                <ts-icon name="check-circle" [size]="16" />
                <span>{{ 'pdf.pdfCompressPage.downloaded' | transloco }}</span>
              </span>

              @if (res.outputFormat === 'pdf' && res.primaryBytes) {
                <div class="downloaded-handoff-links">
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="sm"
                    (click)="handoffToTool('pdf-compress')"
                  >
                    <ts-icon name="minimize-2" [size]="14" />
                    <span>{{ 'pdf.pdfCropPage.compressThisPdf' | transloco }}</span>
                  </button>

                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="sm"
                    (click)="handoffToTool('pdf-merge')"
                  >
                    <ts-icon name="merge" [size]="14" />
                    <span>{{ 'pdf.pdfCompressPage.mergeWithPdfs' | transloco }}</span>
                  </button>
                </div>
              }
            </div>
          }

          <ts-next-step-suggestions
            [resultReady]="!!result()"
            [context]="{
              sourceToolId: 'pdf-split',
              producedType: res.outputFormat === 'pdf' ? 'pdf' : 'file-any',
              outputSizeBytes: res.sizeBytes,
              pageCount: res.totalOutputPages,
              completedIntent: 'extract'
            }"
            [completionKey]="res.outputFileName + ':' + res.sizeBytes"
            [outputFile]="res.blob"
            [outputFilename]="res.outputFileName"
          />
        </section>
      } @else if (isEditingPages() && selectedFile(); as editDoc) {
        <!-- IN-PLACE PAGE EDITOR VIEW -->
        <app-pdf-page-editor
          [fileId]="editDoc.id"
          [fileName]="editDoc.name"
          [bytes]="editDoc.bytes"
          [pageCount]="editDoc.pageCount"
          [pagePlan]="pagePlan()"
          [thumbnailCache]="pageThumbCache"
          [removeBlankPagesEnabled]="removeBlankPages()"
          (planChange)="onPagePlanChange($event)"
          (back)="closePageEditor()"
          (done)="closePageEditor()"
        />
      } @else {
        <!-- 2. INPUT WORKSPACE VIEW -->
        @let doc = selectedFile()!;
        <section
          class="pdf-workspace-card"
          role="region"
          [attr.aria-label]="'pdf.pdfSplitPage.pdfSplitWorkspaceAria' | transloco"
          [class.is-drag-over]="isWorkspaceDrag()"
          tsDropZone
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="1"
          (dragActiveChange)="isWorkspaceDrag.set($event)"
          (filesAccepted)="onFilesSelected($event)"
          (filesRejected)="onDropRejected($event)"
        >
          <header class="workspace-header">
            <div class="workspace-title-group">
              <h2 class="workspace-title">{{ 'pdf.pdfSplitPage.splitPdfWorkspace' | transloco }}</h2>
              <span class="workspace-meta-line">
                {{ doc.name }} &middot; {{ doc.sizeLabel }} &middot; {{ editedPageCount() }} {{ hasPageEdits() ? 'of ' + doc.pageCount + ' ' : '' }}pages@if (hasPageEdits()) { {{ 'pdf.pdfSplitPage.middotEdited' | transloco }} }
              </span>
            </div>

            <div class="workspace-header-actions">
              <button
                type="button"
                hlmBtn variant="outline"
                size="sm"
                [disabled]="isProcessing()"
                (click)="openReplacePicker()"
              >
                <ts-icon name="file-plus" [size]="14" />
                <span>{{ 'pdf.pdfCompressPage.changeFile' | transloco }}</span>
              </button>
              <button
                type="button"
                hlmBtn variant="ghost"
                size="sm"
                class="pdf-danger-outline-btn"
                [disabled]="isProcessing()"
                (click)="clearFile()"
              >
                <ts-icon name="rotate-ccw" [size]="14" />
                <span>{{ 'pdf.pdfCompressPage.startOver' | transloco }}</span>
              </button>
            </div>
          </header>

          <!-- Visible Input PDF Card with Thumbnail, Filename & Preview -->
          <div class="file-queue-row">
            <div class="file-row-main">
              <button
                type="button"
                class="file-thumb-btn"
                (click)="openInputPreview()"
                [attr.aria-label]="'Preview ' + doc.name"
                [attr.title]="'pdf.pdfCompressPage.clickToPreviewPdfTitle' | transloco"
              >
                @if (inputThumbnailUrl(); as thumb) {
                  <img [src]="thumb" [alt]="'Page 1 of ' + doc.name" class="file-thumb-img" />
                } @else {
                  <span class="file-thumb-fallback">PDF</span>
                }
              </button>

              @let editInfo = pageEditSummary();
              <div class="file-row-info">
                <div class="file-row-title-row">
                  <span class="file-row-name" [title]="doc.name">{{ doc.name }}</span>
                  @if (editInfo.edited) {
                    <span class="seq-syntax-tag">{{ 'pdf.pdfPageEditor.edited' | transloco }}</span>
                  }
                </div>
                <span class="file-row-meta">
                  {{ doc.sizeLabel }} &middot; {{ editInfo.activeCount }}@if (editInfo.edited) { of {{ doc.pageCount }}} {{ editInfo.activeCount === 1 && !editInfo.edited ? 'page' : 'pages' }}@if (editInfo.detailLabel) { &middot; {{ editInfo.detailLabel }} }
                </span>
              </div>
            </div>

            <div class="file-row-actions">
              <button
                type="button"
                hlmBtn variant="ghost"
                size="icon-sm"
                [class.is-edited-btn]="editInfo.edited"
                [disabled]="isProcessing()"
                (click)="openPageEditor()"
                [attr.aria-label]="'Edit pages for ' + doc.name"
                [tsTooltip]="editInfo.edited ? 'Edit pages (' + editInfo.activeCount + ' of ' + doc.pageCount + ')' : 'Edit pages'"
              >
                <ts-icon name="layout-grid" [size]="15" />
              </button>
              <button
                type="button"
                hlmBtn variant="ghost"
                size="icon-sm"
                [disabled]="isProcessing()"
                (click)="openInputPreview()"
                [attr.aria-label]="'Preview ' + doc.name"
                [tsTooltip]="'pdf.pdfCompressPage.previewPdf' | transloco"
              >
                <ts-icon name="eye" [size]="15" />
              </button>
              <button
                type="button"
                hlmBtn variant="ghost"
                size="icon-sm"
                class="pdf-danger-outline-btn is-icon-only"
                [disabled]="isProcessing()"
                (click)="clearFile()"
                [attr.aria-label]="'pdf.pdfCompressPage.removeFileAria' | transloco"
                [tsTooltip]="'pdf.pdfCompressPage.removeFileAria' | transloco"
              >
                <ts-icon name="x" [size]="15" />
              </button>
            </div>
          </div>

          <div class="control-section">
            <span class="control-label">{{ 'pdf.pdfSplitPage.splitMode' | transloco }}</span>
            <div class="segmented-options-grid" role="radiogroup" [attr.aria-label]="'pdf.splitPanel.splitModeAria' | transloco">
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="mode() === 'range'"
                (click)="setMode('range')"
              >
                <span class="option-title">{{ 'pdf.pdfSplitPage.range' | transloco }}</span>
                <span class="option-subtitle">{{ 'pdf.pdfSplitPage.singleExtractedPdf' | transloco }}</span>
              </button>
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="mode() === 'every-n'"
                (click)="setMode('every-n')"
              >
                <span class="option-title">{{ 'pdf.pdfSplitPage.everyNPages' | transloco }}</span>
                <span class="option-subtitle">{{ 'pdf.pdfSplitPage.multiplePdfsZip' | transloco }}</span>
              </button>
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="mode() === 'each-page'"
                (click)="setMode('each-page')"
              >
                <span class="option-title">{{ 'pdf.pdfSplitPage.eachPage' | transloco }}</span>
                <span class="option-subtitle">{{ 'pdf.pdfSplitPage.k1PdfPerPageZip' | transloco }}</span>
              </button>
            </div>
          </div>

          @if (mode() === 'range') {
            <div class="control-section">
              <label class="control-label" for="split-range-input">
                {{ 'pdf.pdfSplitPage.pageRangeEG13' | transloco : { v0: (editedPageCount()) } }}
              </label>
              @if (hasPageEdits()) {
                <span class="workspace-meta-line">{{ 'pdf.pdfMergePage.pagesReferToTheEditedOrder' | transloco }}</span>
              }
              <input
                id="split-range-input"
                hlmInput type="text"
                [class.is-invalid]="!!rangeError()"
                [value]="rangeExpression()"
                (input)="onRangeInput($any($event.target).value)"
                placeholder="1-3, 5"
              />
              @if (rangeError(); as rErr) {
                <p class="field-error-text" role="alert">{{ rErr }}</p>
              }

              <app-pdf-page-editor
                [fileId]="doc.id"
                [fileName]="doc.name"
                [bytes]="doc.bytes"
                [pageCount]="doc.pageCount"
                [pagePlan]="pagePlan()"
                [thumbnailCache]="pageThumbCache"
                [inlineRangeMode]="true"
                [removeBlankPagesEnabled]="removeBlankPages()"
                [initialRangeText]="rangeExpression()"
                (rangeTextChange)="onRangeInput($event)"
              />
            </div>
          }

          @if (mode() === 'every-n') {
            <div class="control-section">
              <label class="control-label" for="split-interval-input">
                {{ 'pdf.pdfSplitPage.pagesPerPart1To' | transloco : { v0: (editedPageCount()) } }}
              </label>
              <input
                id="split-interval-input"
                hlmInput type="number"
                min="1"
                [max]="editedPageCount()"
                [class.is-invalid]="!!intervalError()"
                [value]="everyN()"
                (input)="onIntervalInput($any($event.target).value)"
              />
              @if (intervalError(); as iErr) {
                <p class="field-error-text" role="alert">{{ iErr }}</p>
              }
            </div>
          }

          <!-- Advanced: Output options (collapsed by default) -->
          <app-pdf-output-options
            idPrefix="split-out"
            [options]="outputOptions()"
            [removeBlankPages]="removeBlankPages()"
            [blankCountEstimate]="blankCountEstimate()"
            [isScanningBlank]="isScanningBlankPages()"
            (optionsChange)="outputOptions.set($event)"
            (removeBlankPagesChange)="onRemoveBlankPagesChange($event)"
          />

          @if (isProcessing() || isScanningBlankPages()) {
            <ts-progress-bar
              [value]="isScanningBlankPages() ? blankScanProgress() : progress()"
              [label]="isScanningBlankPages() ? (blankScanLabel() || 'Checking for blank pages...') : (progressLabel() || 'Splitting PDF...')"
            />
          }

          <footer class="workspace-footer-actions">
            <span class="output-summary-line">{{ workspaceSummaryText() }}</span>

            <button
              type="button"
              hlmBtn variant="default"
              [disabled]="!canSplit()"
              (click)="runSplit()"
            >
              <ts-icon name="scissors" [size]="16" />
              <span>{{ isProcessing() ? 'Splitting...' : 'Split PDF' }}</span>
            </button>
          </footer>
        </section>
      }
    </ts-tool-shell>

    <app-pdf-system-preview-overlay
      [preview]="previewController.activePreview()"
      [isClosing]="previewController.isClosing()"
      (closed)="closePreview()"
    />
  `,
  styles: [PDF_WORKSPACE_SHARED_STYLES]
})
export class PdfSplitPageComponent implements OnInit, OnDestroy {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['pdf-split'];
  readonly landing = PDF_SPLIT_LANDING_CONFIG;
  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'pdf-split' ? op : null;
  })();
  readonly heroHeadlines = this.activeOperation
    ? [{ text: this.activeOperation.h1 }]
    : this.landing.headlines;
  readonly limits = PDF_TOOL_LIMITS;
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private readonly sanitizer = inject(DomSanitizer, { optional: true });
  private readonly toast = inject(ToastService, { optional: true });
  readonly previewController = new PdfSystemPreviewController(this.sanitizer);

  readonly openToolWithFile = output<{ toolId: PdfToolId; file: File }>();

  readonly workspaceFileInput = viewChild<ElementRef<HTMLInputElement>>('workspaceFileInput');

  readonly selectedFile = signal<ValidatedPdfEntry | null>(null);
  readonly pagePlan = signal<PdfPagePlanEntry[]>([]);
  readonly isEditingPages = signal<boolean>(false);
  readonly inputThumbnailUrl = signal<string | null>(null);
  readonly selectedPresetId = signal<string | null>(null);
  readonly mode = signal<PdfSplitMode>('range');
  readonly rangeExpression = signal<string>('1');
  readonly everyN = signal<number>(5);
  readonly outputOptions = signal<PdfOutputMarksOptions>(createDefaultOutputMarksOptions());
  readonly removeBlankPages = signal<boolean>(false);
  readonly blankScanned = signal<boolean>(false);
  readonly isScanningBlankPages = signal<boolean>(false);
  readonly blankScanProgress = signal<number>(0);
  readonly blankScanLabel = signal<string>('');
  readonly isWorkspaceDrag = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly fileValidationError = signal<string | null>(null);
  readonly operationError = signal<string | null>(null);

  readonly result = signal<SplitServiceResult | null>(null);
  readonly outputThumbnailUrl = signal<string | null>(null);
  readonly outputFilenameInput = signal<string>('split.pdf');
  readonly hasDownloaded = signal<boolean>(false);

  readonly pageThumbCache = new Map<number, string>();
  private thumbAbortController: AbortController | null = null;
  private blankScanAbortController: AbortController | null = null;

  constructor() {
    let prevVal: string | null = null;
    effect(() => {
      const msg = this.fileValidationError();
      if (msg && msg !== prevVal) {
        untracked(() => this.toast?.error(msg));
      }
      prevVal = msg;
    });

    let prevOp: string | null = null;
    effect(() => {
      const msg = this.operationError();
      if (msg && msg !== prevOp) {
        untracked(() => this.toast?.error(msg));
      }
      prevOp = msg;
    });
  }

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'pdf-split') {
      this.applyOperationPrefill(this.activeOperation.prefill);
    }
    this.consumeTransferredFiles();
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (prefill['mode'] === 'range' || prefill['mode'] === 'every-n' || prefill['mode'] === 'each-page') {
      this.mode.set(prefill['mode']);
    }
    if (typeof prefill['range'] === 'string') {
      this.rangeExpression.set(prefill['range']);
    }
    if (typeof prefill['everyN'] === 'number') {
      this.everyN.set(prefill['everyN']);
    }
  }

  ngOnDestroy(): void {
    this.clearMemory();
  }

  consumeTransferredFiles(): void {
    const files = this.fileTransfer?.consumePendingFiles() ?? [];
    if (files.length > 0) {
      void this.onFilesSelected(files);
    }
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  readonly blankCountEstimate = computed<number | null>(() => {
    if (!this.removeBlankPages() || !this.blankScanned()) return null;
    return countBlankExcludedPages(this.pagePlan(), true);
  });

  readonly editedPageCount = computed<number>(() => {
    const doc = this.selectedFile();
    if (!doc) return 0;
    return getActivePageCount(doc.pageCount, this.pagePlan(), this.removeBlankPages());
  });

  readonly hasPageEdits = computed<boolean>(() => {
    const doc = this.selectedFile();
    if (!doc) return false;
    return hasPagePlanEdits(doc.pageCount, this.pagePlan());
  });

  readonly pageEditSummary = computed<PdfPageEditSummary>(() => {
    const doc = this.selectedFile();
    if (!doc) {
      return getPagePlanEditSummary(0, []);
    }
    return getPagePlanEditSummary(doc.pageCount, this.pagePlan(), this.removeBlankPages());
  });

  readonly rangeError = computed<string | null>(() => {
    const doc = this.selectedFile();
    if (!doc || this.mode() !== 'range') return null;
    return validateSplitRangeExpression(this.rangeExpression(), this.editedPageCount());
  });

  readonly intervalError = computed<string | null>(() => {
    const doc = this.selectedFile();
    if (!doc || this.mode() !== 'every-n') return null;
    return validateSplitInterval(this.everyN(), this.editedPageCount());
  });

  readonly canSplit = computed<boolean>(() => {
    const doc = this.selectedFile();
    if (!doc || this.isProcessing() || this.isScanningBlankPages()) return false;
    if (this.editedPageCount() <= 0) return false;
    if (this.mode() === 'range') return this.rangeError() === null;
    if (this.mode() === 'every-n') return this.intervalError() === null;
    return true;
  });

  readonly workspaceSummaryText = computed<string>(() => {
    const doc = this.selectedFile();
    if (!doc) return '';
    const blankEst = this.blankCountEstimate();
    const blankSuffix =
      this.removeBlankPages() && blankEst !== null && blankEst > 0
        ? ` · ${formatBlankRemovalEstimate(blankEst)}`
        : '';
    if (this.mode() === 'range') return `Output: single extracted PDF${blankSuffix}`;
    if (this.mode() === 'every-n') return `Output: ZIP archive (every ${Math.max(1, this.everyN())} pages)${blankSuffix}`;
    const count = this.editedPageCount();
    return `Output: ${count} separate ${count === 1 ? 'PDF' : 'PDFs'} in ZIP${blankSuffix}`;
  });

  readonly activeExtension = computed<'pdf' | 'zip'>(() =>
    this.result()?.outputFormat ?? 'pdf'
  );

  readonly filenameCheck = computed(() =>
    sanitizeOutputFilename(this.outputFilenameInput(), this.activeExtension())
  );

  readonly outputFilenameBase = computed(() =>
    stripOutputExtension(this.outputFilenameInput(), this.activeExtension())
  );

  readonly filenameError = computed(() => this.filenameCheck().error);

  onPresetSelected(chip: PresetChipItem): void {
    const payload = chip.payload as PdfSplitPresetPayload | undefined;
    this.selectedPresetId.set(chip.id);
    if (!payload) return;
    this.mode.set(payload.mode);
    if (payload.range) {
      this.rangeExpression.set(payload.range);
    }
    if (payload.everyN) {
      this.everyN.set(payload.everyN);
    }
  }

  openReplacePicker(): void {
    const input = this.workspaceFileInput()?.nativeElement;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  onReplaceFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      void this.onFilesSelected(files);
    }
  }

  async onFilesSelected(files: File[]): Promise<void> {
    this.fileValidationError.set(null);
    this.operationError.set(null);
    this.result.set(null);
    this.hasDownloaded.set(false);
    this.outputThumbnailUrl.set(null);
    this.previewController.closeImmediate();

    const validated = await validatePdfFiles(files.slice(0, 1), 0, 1);
    if (validated.errors.length > 0) {
      this.fileValidationError.set(validated.errors[0]);
      return;
    }

    if (validated.valid[0]) {
      const entry = validated.valid[0];
      this.pageThumbCache.clear();
      this.blankScanAbortController?.abort();
      this.blankScanAbortController = null;
      this.blankScanned.set(false);
      this.isScanningBlankPages.set(false);
      this.isEditingPages.set(false);
      this.selectedFile.set(entry);
      this.pagePlan.set(createDefaultPagePlan(entry.pageCount));
      this.inputThumbnailUrl.set(null);
      if (!this.rangeExpression() || this.rangeError()) {
        this.rangeExpression.set(entry.pageCount > 1 ? `1-${Math.min(5, entry.pageCount)}` : '1');
      }
      if (this.everyN() > entry.pageCount) {
        this.everyN.set(Math.max(1, Math.min(5, entry.pageCount)));
      }
      void this.loadInputThumbnail(entry);
      if (this.removeBlankPages()) {
        void this.scanCurrentFileForBlankPages();
      }
    }
  }

  onDropRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.fileValidationError.set(rejected[0].message);
    }
  }

  setMode(nextMode: PdfSplitMode): void {
    this.mode.set(nextMode);
    this.result.set(null);
    this.operationError.set(null);
  }

  onRangeInput(value: string): void {
    this.rangeExpression.set(value);
    this.result.set(null);
  }

  onIntervalInput(value: string): void {
    const parsed = Number.parseInt(value, 10);
    this.everyN.set(Number.isNaN(parsed) ? 0 : parsed);
    this.result.set(null);
  }

  openPageEditor(): void {
    if (!this.selectedFile()) return;
    this.isEditingPages.set(true);
  }

  closePageEditor(): void {
    this.isEditingPages.set(false);
  }

  onPagePlanChange(nextPlan: PdfPagePlanEntry[]): void {
    this.pagePlan.set(nextPlan);
  }

  openInputPreview(): void {
    const doc = this.selectedFile();
    if (!doc) return;
    this.previewController.open(doc.bytes, doc.name);
  }

  openOutputPreview(): void {
    const res = this.result();
    if (!res?.primaryBytes) return;
    const title = res.outputFormat === 'pdf'
      ? (this.filenameCheck().filename || res.outputFileName)
      : (res.outputs[0]?.filename || res.outputFileName);
    this.previewController.open(res.primaryBytes, title);
  }

  openPartPreview(part: SplitOutputFile): void {
    this.previewController.open(part.bytes, part.filename);
  }

  closePreview(): void {
    this.previewController.close();
  }

  backToWorkspace(): void {
    this.previewController.closeImmediate();
    this.result.set(null);
    this.outputThumbnailUrl.set(null);
    this.hasDownloaded.set(false);
    this.operationError.set(null);
  }

  splitAgain(): void {
    this.backToWorkspace();
  }

  clearFile(): void {
    this.clearMemory();
  }

  startOver(): void {
    this.clearMemory();
  }

  onOutputFilenameInput(rawValue: string): void {
    const ext = this.activeExtension();
    this.outputFilenameInput.set(stripOutputExtension(rawValue, ext));
  }

  normalizeFilenameOnBlur(): void {
    const check = sanitizeOutputFilename(this.outputFilenameInput(), this.activeExtension());
    if (check.filename) {
      this.outputFilenameInput.set(check.filename);
    }
  }

  async runSplit(): Promise<void> {
    const doc = this.selectedFile();
    if (!doc || !this.canSplit()) return;

    this.isProcessing.set(true);
    this.progress.set(0);
    this.operationError.set(null);
    this.result.set(null);
    this.hasDownloaded.set(false);
    this.outputThumbnailUrl.set(null);

    try {
      if (this.removeBlankPages() && !this.blankScanned()) {
        await this.scanCurrentFileForBlankPages();
      }

      const res = await SplitService.run(
        {
          ...doc,
          pagePlan: this.pagePlan()
        },
        {
          mode: this.mode(),
          rangeExpression: this.rangeExpression(),
          everyN: this.everyN(),
          outputMarks: this.outputOptions(),
          removeBlankPages: this.removeBlankPages(),
          onProgress: (pct, label) => {
            this.progress.set(pct);
            if (label) this.progressLabel.set(label);
          }
        }
      );
      this.result.set(res);
      this.outputFilenameInput.set(res.outputFileName);

      if (res.outputFormat === 'pdf' && res.primaryBytes) {
        void renderFirstPageThumbnail(res.primaryBytes, 160).then(url => {
          if (url && this.result() === res) {
            this.outputThumbnailUrl.set(url);
          }
        });
      }
    } catch (err) {
      this.operationError.set(err instanceof Error ? err.message : 'Unable to split file.');
    } finally {
      this.isProcessing.set(false);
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

  async saveResultToCloud(provider: 'dropbox' | 'google'): Promise<void> {
    const cloud = provider === 'google' ? this.cloudGoogleDrive : this.cloudDropbox;
    const providerLabel = provider === 'google' ? 'Google Drive' : 'Dropbox';
    const res = this.result();
    const check = this.filenameCheck();
    if (!res || !check.filename || !cloud) return;
    await cloud.openExportModal({
      title: `Save split PDF to ${providerLabel}`,
      files: [{ blob: res.blob, fileName: check.filename }]
    });
  }

  handoffToTool(targetTool: 'pdf-compress' | 'pdf-merge'): void {
    const res = this.result();
    if (!res?.primaryBytes || res.outputFormat !== 'pdf') return;
    const name = this.filenameCheck().filename || res.outputFileName || 'split.pdf';
    const file = new File([new Uint8Array(res.primaryBytes)], name, { type: 'application/pdf' });
    this.openToolWithFile.emit({ toolId: targetTool, file });
  }

  private async loadInputThumbnail(entry: ValidatedPdfEntry): Promise<void> {
    this.thumbAbortController?.abort();
    const controller = new AbortController();
    this.thumbAbortController = controller;

    const thumbUrl = await renderFirstPageThumbnail(entry.bytes, 96, controller.signal);
    if (thumbUrl && !controller.signal.aborted && this.selectedFile()?.id === entry.id) {
      this.inputThumbnailUrl.set(thumbUrl);
    }
  }

  formatBlankRemoved(count: number): string {
    return formatBlankRemovedNotice(count);
  }

  onRemoveBlankPagesChange(enabled: boolean): void {
    this.removeBlankPages.set(enabled);
    this.result.set(null);
    this.operationError.set(null);
    if (enabled && !this.blankScanned()) {
      void this.scanCurrentFileForBlankPages();
    } else if (!enabled) {
      this.blankScanAbortController?.abort();
      this.blankScanAbortController = null;
      this.isScanningBlankPages.set(false);
    }
  }

  private async scanCurrentFileForBlankPages(): Promise<void> {
    const doc = this.selectedFile();
    if (!doc || this.blankScanned()) return;

    this.blankScanAbortController?.abort();
    const controller = new AbortController();
    this.blankScanAbortController = controller;

    this.isScanningBlankPages.set(true);
    this.blankScanProgress.set(0);
    this.blankScanLabel.set('Scanning pages for blanks...');

    try {
      const detection = await detectBlankPages(doc.bytes, {
        signal: controller.signal,
        onProgress: (checked, total) => {
          if (controller.signal.aborted) return;
          const pct = total > 0 ? Math.round((checked / total) * 100) : 100;
          this.blankScanProgress.set(pct);
          this.blankScanLabel.set(`Scanning ${doc.name} (${checked}/${total})...`);
        }
      });

      if (controller.signal.aborted || this.selectedFile()?.id !== doc.id) return;

      this.pagePlan.update(plan => applyBlankDetectionToPagePlan(plan, detection.blankPageNumbers));
      this.blankScanned.set(true);
    } catch (err) {
      if (!controller.signal.aborted) {
        this.operationError.set(
          err instanceof Error ? err.message : 'Unable to scan blank pages.'
        );
      }
    } finally {
      if (this.blankScanAbortController === controller) {
        this.isScanningBlankPages.set(false);
        this.blankScanProgress.set(0);
        this.blankScanLabel.set('');
      }
    }
  }

  private clearMemory(): void {
    this.thumbAbortController?.abort();
    this.thumbAbortController = null;
    this.blankScanAbortController?.abort();
    this.blankScanAbortController = null;
    this.isScanningBlankPages.set(false);
    this.blankScanProgress.set(0);
    this.blankScanLabel.set('');
    this.removeBlankPages.set(false);
    this.blankScanned.set(false);
    this.previewController.destroy();
    this.isEditingPages.set(false);
    this.pageThumbCache.clear();
    this.pagePlan.set([]);
    this.outputOptions.set(createDefaultOutputMarksOptions());
    this.selectedFile.set(null);
    this.inputThumbnailUrl.set(null);
    this.result.set(null);
    this.outputThumbnailUrl.set(null);
    this.outputFilenameInput.set('split.pdf');
    this.hasDownloaded.set(false);
    this.fileValidationError.set(null);
    this.operationError.set(null);
    this.progress.set(0);
    this.progressLabel.set('');
  }
}
