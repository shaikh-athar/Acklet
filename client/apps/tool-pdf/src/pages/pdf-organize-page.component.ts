// apps/tool-pdf/src/pages/pdf-organize-page.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  inject,
  output,
  signal,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';
import {
  CloudDropboxService,
  CloudGoogleDriveService,
  DEFAULT_HERO_SOURCES,
  DropZoneDirective,
  DropZoneRejectedFile,
  FileTransferService,
  HeroSourceOption,
  HlmButtonImports,
  PresetChipItem,
  ToolHeroComponent,
  ToolShellComponent,
  ToastService,
  bindToastSignal,
  TsDropboxButtonComponent,
  TsIconComponent,
  TsNextStepSuggestionsComponent,
  TsProgressBarComponent,
  TsTooltipDirective
} from '@acklet/tool-shell';
import { TOOL_REGISTRY, ToolRegistryItem } from '@acklet/tool-registry';
import { downloadBlob, formatBytes, resolveActiveOperationFromLocation } from '@acklet/shared';
import {
  PDF_ORGANIZE_LANDING_CONFIG,
  PDF_TOOL_LIMITS,
  PdfOrganizePresetAction,
  PdfOrganizePresetPayload,
  PdfToolId
} from '../config/pdf-tools.config';
import {
  ValidatedPdfEntry,
  sanitizeOutputFilename,
  stripOutputExtension,
  validateSinglePdfFile
} from '../services/pdf-validation';
import {
  OrganizeService,
  OrganizeServiceResult,
  applyOrganizePresetToPlan
} from '../services/organize.service';
import {
  PdfPageEditSummary,
  PdfPagePlanEntry,
  createDefaultPagePlan,
  getPagePlanEditSummary
} from '../core/pdf-common';
import { renderFirstPageThumbnail } from '../core/pdf-thumbnails';
import { PdfPageEditorComponent } from '../components/pdf-page-editor.component';
import {
  PdfSystemPreviewController,
  PdfSystemPreviewOverlayComponent
} from '../components/pdf-system-preview-overlay.component';
import { PDF_WORKSPACE_SHARED_STYLES } from './pdf-workspace.styles';

import { TranslocoPipe } from '@jsverse/transloco';
const ORGANIZE_HERO_SOURCES: HeroSourceOption[] = DEFAULT_HERO_SOURCES;

@Component({
  selector: 'app-pdf-organize-page',
  standalone: true,
  imports: [
    CommonModule,
    HlmButtonImports,
    ToolShellComponent,
    ToolHeroComponent,
    DropZoneDirective,
    TsIconComponent,
    TsDropboxButtonComponent,
    TsProgressBarComponent,
    TsTooltipDirective,
    PdfSystemPreviewOverlayComponent,
    PdfPageEditorComponent,
    TsNextStepSuggestionsComponent, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ts-tool-shell
      [tool]="manifest"
      [showInfoTabs]="true"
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
          headingId="pdf-organize-hero-heading"
          [headlines]="heroHeadlines"
          [headlineIntervalMs]="activeOperation ? 0 : 4000"
          [fillViewport]="true"
          [subtext]="landing.subtext"
          [showPrivacyBadge]="false"
          [selectButtonLabel]="'Select files'"
          [selectButtonAriaLabel]="'pdf.pages.selectToOrganizeAria' | transloco"
          [sources]="heroSources"
          [multiple]="false"
          [acceptedFormats]="limits.acceptedFormatsAttr"
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="1"
          [dropOverlayText]="landing.dropOverlayText"
          [popularLabel]="landing.popularLabel"
          [popularAriaLabel]="'pdf.pages.popularOrganizeAria' | transloco"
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
          [attr.aria-label]="'pdf.pdfOrganizePage.organizedPdfResultAria' | transloco"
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
            <button
              type="button"
              class="result-cover-thumb"
              (click)="openOutputPreview()"
              [attr.aria-label]="'pdf.pdfOrganizePage.previewOrganizedPdfAria' | transloco"
              [attr.title]="'pdf.pdfOrganizePage.previewOrganizedPdfAria' | transloco"
            >
              @if (outputThumbnailUrl(); as thumb) {
                <img [src]="thumb" [attr.alt]="'pdf.pdfOrganizePage.page1OfOrganizedPdf' | transloco" class="result-cover-img" />
              } @else {
                <span class="file-thumb-fallback">PDF</span>
              }
            </button>

            <div class="result-heading-block">
              <h2 class="result-ready-title">{{ 'pdf.pdfOrganizePage.yourOrganizedPdfIsReady' | transloco }}</h2>
              <div class="result-stats-line">
                {{ res.pageCount }} {{ res.pageCount === 1 ? 'page' : 'pages' }} &middot; {{ formatSize(res.sizeBytes) }}@if (res.summaryLabel) { &middot; {{ res.summaryLabel }} }
              </div>
            </div>
          </div>

          <div class="control-section">
            <label class="control-label" for="organize-output-filename">{{ 'pdf.pdfCompressPage.outputFileName' | transloco }}</label>
            <div class="output-filename-group" [class.is-invalid]="!!filenameError()">
              <input
                id="organize-output-filename"
                class="output-filename-input borderless-input no-focus-ring"
                type="text"
                maxlength="96"
                [value]="outputFilenameBase()"
                (input)="onOutputFilenameInput($any($event.target).value)"
                (blur)="normalizeFilenameOnBlur()"
                [placeholder]="'pdf.pdfOrganizePage.organizedPlaceholder' | transloco"
                aria-describedby="organize-output-ext-addon"
              />
              <span id="organize-output-ext-addon" class="output-filename-ext-addon">.pdf</span>
            </div>
            @if (filenameError(); as fnErr) {
              <p class="field-error-text" role="alert">{{ fnErr }}</p>
            }
          </div>

          <div class="result-actions-row">
            <button
              type="button"
              hlmBtn variant="outline"
              (click)="openOutputPreview()"
            >
              <ts-icon name="eye" [size]="16" />
              <span>{{ 'pdf.pdfCompressPage.preview' | transloco }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="default"
              [disabled]="!!filenameError()"
              (click)="downloadResult()"
            >
              <ts-icon name="download" [size]="16" />
              <span>{{ 'common.actions.download' | transloco }}</span>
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
              (click)="organizeAgain()"
            >
              <ts-icon name="layout-grid" [size]="16" />
              <span>{{ 'pdf.pdfOrganizePage.organizeAgain' | transloco }}</span>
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

              <div class="downloaded-handoff-links">
                <button
                  type="button"
                  hlmBtn variant="outline"
                  size="sm"
                  (click)="handoffToTool('pdf-split')"
                >
                  <ts-icon name="scissors" [size]="14" />
                  <span>{{ 'pdf.pdfCompressPage.splitThisPdf' | transloco }}</span>
                </button>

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
            </div>
          }

          <ts-next-step-suggestions
            [resultReady]="!!result()"
            [context]="{
              sourceToolId: 'pdf-organize',
              producedType: 'pdf',
              outputSizeBytes: res.sizeBytes,
              pageCount: res.pageCount,
              completedIntent: 'edit'
            }"
            [completionKey]="res.outputFileName + ':' + res.sizeBytes"
            [outputFile]="suggestionOutputBlob()"
            [outputFilename]="res.outputFileName"
          />
        </section>
      } @else {
        <!-- 2. INPUT WORKSPACE VIEW (Visual Grid Core) -->
        @let doc = selectedFile()!;
        @let summary = editSummary();
        <section
          class="pdf-workspace-card organize-workspace-card"
          role="region"
          [attr.aria-label]="'pdf.pdfOrganizePage.pdfOrganizeWorkspaceAria' | transloco"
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
              <h2 class="workspace-title">{{ 'pdf.pdfOrganizePage.organizePdfWorkspace' | transloco }}</h2>
              <span class="workspace-meta-line">
                {{ doc.name }} &middot; {{ doc.sizeLabel }} &middot; {{ summary.activeCount }}@if (summary.edited) { of {{ doc.pageCount }}} {{ doc.pageCount === 1 ? 'page' : 'pages' }}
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
                (click)="startOver()"
              >
                <ts-icon name="rotate-ccw" [size]="14" />
                <span>{{ 'pdf.pdfCompressPage.startOver' | transloco }}</span>
              </button>
            </div>
          </header>

          <!-- File Card -->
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

              <div class="file-row-info">
                <div class="file-row-title-row">
                  <span class="file-row-name" [title]="doc.name">{{ doc.name }}</span>
                  @if (summary.edited) {
                    <span class="seq-syntax-tag">{{ 'pdf.pdfPageEditor.edited' | transloco }}</span>
                  }
                </div>
                <span class="file-row-meta">
                  {{ doc.sizeLabel }} &middot; {{ doc.pageCount }} {{ doc.pageCount === 1 ? 'page' : 'pages' }}@if (summary.detailLabel) { &middot; {{ summary.detailLabel }} }
                </span>
              </div>
            </div>

            <div class="file-row-actions">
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

          <!-- Quick Actions -->
          <div class="organize-quick-actions" role="toolbar" [attr.aria-label]="'pdf.pdfOrganizePage.quickPageActionsAria' | transloco">
            <button
              type="button"
              hlmBtn variant="outline"
              size="sm"
              [disabled]="isProcessing() || doc.pageCount <= 1"
              (click)="reversePageOrder()"
            >
              <ts-icon name="arrow-left-right" [size]="15" />
              <span>{{ 'pdf.pdfOrganizePage.reverseOrder' | transloco }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="outline"
              size="sm"
              [disabled]="isProcessing() || summary.activeCount === 0"
              (click)="rotateAllRight()"
            >
              <ts-icon name="rotate-cw" [size]="15" />
              <span>{{ 'pdf.pdfOrganizePage.rotateAllRight' | transloco }}</span>
            </button>

            <button
              type="button"
              hlmBtn variant="ghost"
              size="sm"
              class="pdf-danger-outline-btn"
              [disabled]="isProcessing() || !hasChanges()"
              (click)="resetEdits()"
            >
              <ts-icon name="rotate-ccw" [size]="15" />
              <span>{{ 'pdf.pdfPageEditor.resetEdits' | transloco }}</span>
            </button>
          </div>

          <!-- Visual Page Grid (Core) -->
          <app-pdf-page-editor
            #pageEditor
            [fileId]="doc.id"
            [fileName]="doc.name"
            [bytes]="doc.bytes"
            [pageCount]="doc.pageCount"
            [pagePlan]="pagePlan()"
            [thumbnailCache]="pageThumbCache"
            [organizeMode]="true"
            (planChange)="onPagePlanChange($event)"
          />

          @if (isProcessing()) {
            <ts-progress-bar
              [value]="progress()"
              [label]="progressLabel() || 'Organizing PDF...'"
            />
          }

          <footer class="workspace-footer-actions organize-sticky-footer">
            <div class="organize-footer-summary">
              <span class="output-summary-line" aria-live="polite">{{ footerSummaryText() }}</span>
              @if (!hasChanges()) {
                <span class="organize-no-change-hint">{{ 'pdf.pdfOrganizePage.makeAChangeFirst' | transloco }}</span>
              }
            </div>

            <button
              type="button"
              hlmBtn variant="default"
              class="organize-primary-btn"
              [disabled]="!canOrganize()"
              (click)="runOrganize()"
            >
              <ts-icon name="layout-grid" [size]="16" />
              <span>{{ isProcessing() ? 'Organizing...' : 'Organize PDF' }}</span>
            </button>
          </footer>
        </section>
      }
    </ts-tool-shell>

    <app-pdf-system-preview-overlay
      [preview]="previewController.activePreview()"
      [isClosing]="previewController.isClosing()"
      [fullScreenMobile]="true"
      (closed)="closePreview()"
    />
  `,
  styles: [PDF_WORKSPACE_SHARED_STYLES, `
    .organize-workspace-card {
      max-width: 1040px;
    }

    .organize-quick-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .organize-footer-summary {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    .organize-no-change-hint {
      font-size: 12.5px;
      font-weight: 500;
      color: var(--text-3, #64748B);
    }

    :host-context([data-theme="dark"]) .organize-no-change-hint,
    [data-theme="dark"] .organize-no-change-hint {
      color: #94A3B8;
    }

    /* Scope 2-col mobile / 3-col tablet+ chip grid strictly to PDF Organize */
    @media (max-width: 640px) {
      :host ::ng-deep .popular-grid-group {
        display: grid !important;
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        gap: 8px !important;
      }

      :host ::ng-deep .popular-chip-btn {
        width: 100%;
        min-height: 44px;
      }

      .organize-workspace-card .workspace-header-actions button,
      .organize-quick-actions button,
      .organize-workspace-card .file-row-actions button,
      .pdf-result-view-card .result-actions-row button {
        min-height: 44px;
      }

      .organize-workspace-card .file-row-actions button {
        min-width: 44px;
      }

      .organize-sticky-footer {
        position: sticky;
        bottom: 0;
        z-index: 25;
        margin: 0 -16px -16px;
        padding: 12px 16px;
        border-radius: 0 0 16px 16px;
        background: color-mix(in srgb, var(--ts-surface-raised, #FFFFFF) 94%, transparent);
        -webkit-backdrop-filter: blur(10px);
        backdrop-filter: blur(10px);
        border-top: 1px solid var(--border, rgba(15, 23, 42, 0.1));
      }

      :host-context([data-theme="dark"]) .organize-sticky-footer,
      [data-theme="dark"] .organize-sticky-footer {
        background: color-mix(in srgb, #14161D 94%, transparent);
        border-top-color: rgba(255, 255, 255, 0.12);
      }

      .organize-primary-btn {
        width: 100%;
        min-height: 44px;
      }
    }
  `]
})
export class PdfOrganizePageComponent implements OnInit, OnDestroy {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['pdf-organize'];
  readonly landing = PDF_ORGANIZE_LANDING_CONFIG;
  readonly heroSources = ORGANIZE_HERO_SOURCES;
  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'pdf-organize' ? op : null;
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
  readonly pageEditor = viewChild<PdfPageEditorComponent>('pageEditor');

  readonly selectedFile = signal<ValidatedPdfEntry | null>(null);
  readonly pagePlan = signal<PdfPagePlanEntry[]>([]);
  readonly inputThumbnailUrl = signal<string | null>(null);
  readonly selectedPresetId = signal<string | null>(null);
  readonly pendingPresetAction = signal<PdfOrganizePresetAction | null>(null);
  readonly isWorkspaceDrag = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly fileValidationError = signal<string | null>(null);
  readonly operationError = signal<string | null>(null);

  readonly result = signal<OrganizeServiceResult | null>(null);
  readonly suggestionOutputBlob = computed(() => {
    const r = this.result();
    return r ? new Blob([new Uint8Array(r.bytes)], { type: 'application/pdf' }) : null;
  });
  readonly outputThumbnailUrl = signal<string | null>(null);
  readonly outputFilenameInput = signal<string>('organized.pdf');
  readonly hasDownloaded = signal<boolean>(false);

  readonly pageThumbCache = new Map<number, string>();
  private thumbAbortController: AbortController | null = null;

  constructor() {
    bindToastSignal(this.fileValidationError, (msg) => this.toast?.error(msg));
    bindToastSignal(this.operationError, (msg) => this.toast?.error(msg));
  }

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'pdf-organize') {
      this.applyOperationPrefill(this.activeOperation.prefill);
    }
    this.consumeTransferredFiles();
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    const action = prefill['action'];
    if (
      action === 'reverse' ||
      action === 'rotate-all-right' ||
      action === 'move-last-first' ||
      action === 'delete-even' ||
      action === 'reorder'
    ) {
      this.pendingPresetAction.set(action);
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

  readonly editSummary = computed<PdfPageEditSummary>(() => {
    const doc = this.selectedFile();
    if (!doc) {
      return getPagePlanEditSummary(0, []);
    }
    return getPagePlanEditSummary(doc.pageCount, this.pagePlan(), false);
  });

  readonly hasChanges = computed<boolean>(() => this.editSummary().edited);

  readonly canOrganize = computed<boolean>(() => {
    const doc = this.selectedFile();
    if (!doc || this.isProcessing()) return false;
    return this.hasChanges() && this.editSummary().activeCount > 0;
  });

  readonly footerSummaryText = computed<string>(() => {
    const doc = this.selectedFile();
    if (!doc) return '';
    const s = this.editSummary();
    const parts: string[] = [`Output: ${s.activeCount} ${s.activeCount === 1 ? 'page' : 'pages'}`];
    if (s.rotatedCount > 0) parts.push(`${s.rotatedCount} rotated`);
    if (s.deletedCount > 0) parts.push(`${s.deletedCount} deleted`);
    if (s.reordered) parts.push('reordered');
    return parts.join(' · ');
  });

  readonly filenameCheck = computed(() =>
    sanitizeOutputFilename(this.outputFilenameInput(), 'pdf')
  );

  readonly outputFilenameBase = computed(() =>
    stripOutputExtension(this.outputFilenameInput(), 'pdf')
  );

  readonly filenameError = computed(() => this.filenameCheck().error);

  onPresetSelected(chip: PresetChipItem): void {
    const payload = chip.payload as PdfOrganizePresetPayload | undefined;
    this.selectedPresetId.set(chip.id);
    this.pendingPresetAction.set(payload?.action ?? null);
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

    const file = files[0];
    if (!file) return;

    try {
      const entry = await validateSinglePdfFile(file);
      this.pageThumbCache.clear();
      this.selectedFile.set(entry);

      const basePlan = createDefaultPagePlan(entry.pageCount);
      const preset = this.pendingPresetAction();
      this.pagePlan.set(preset ? applyOrganizePresetToPlan(basePlan, preset) : basePlan);

      this.inputThumbnailUrl.set(null);
      void this.loadInputThumbnail(entry);
    } catch (err) {
      const raw = err instanceof Error ? err.message : `Unable to load "${file.name}".`;
      const isEncrypted = /password[- ]protected|encrypted/i.test(raw);
      this.fileValidationError.set(
        isEncrypted ? 'This PDF is password protected. Unlock it first.' : raw
      );
    }
  }

  onDropRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.fileValidationError.set(rejected[0].message);
    }
  }

  onPagePlanChange(nextPlan: PdfPagePlanEntry[]): void {
    this.pagePlan.set(nextPlan);
    this.result.set(null);
    this.operationError.set(null);
  }

  reversePageOrder(): void {
    const editor = this.pageEditor();
    if (editor) {
      editor.reverseOrder();
      return;
    }
    this.onPagePlanChange(applyOrganizePresetToPlan(this.pagePlan(), 'reverse'));
  }

  rotateAllRight(): void {
    const editor = this.pageEditor();
    if (editor) {
      editor.rotateAll(90);
      return;
    }
    this.onPagePlanChange(applyOrganizePresetToPlan(this.pagePlan(), 'rotate-all-right'));
  }

  resetEdits(): void {
    const editor = this.pageEditor();
    if (editor) {
      editor.resetEdits();
      return;
    }
    const doc = this.selectedFile();
    this.onPagePlanChange(createDefaultPagePlan(doc?.pageCount ?? 0));
  }

  openInputPreview(): void {
    const doc = this.selectedFile();
    if (!doc) return;
    this.previewController.open(doc.bytes, doc.name);
  }

  openOutputPreview(): void {
    const res = this.result();
    if (!res) return;
    const displayName = this.filenameCheck().filename || res.outputFileName || 'organized.pdf';
    this.previewController.open(res.bytes, displayName);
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

  organizeAgain(): void {
    this.backToWorkspace();
  }

  clearFile(): void {
    this.clearMemory();
  }

  startOver(): void {
    this.clearMemory();
  }

  onOutputFilenameInput(rawValue: string): void {
    this.outputFilenameInput.set(stripOutputExtension(rawValue, 'pdf'));
  }

  normalizeFilenameOnBlur(): void {
    const check = sanitizeOutputFilename(this.outputFilenameInput(), 'pdf');
    if (check.filename) {
      this.outputFilenameInput.set(check.filename);
    }
  }

  async runOrganize(): Promise<void> {
    const doc = this.selectedFile();
    if (!doc || !this.canOrganize()) return;

    this.isProcessing.set(true);
    this.progress.set(0);
    this.operationError.set(null);
    this.result.set(null);
    this.hasDownloaded.set(false);
    this.outputThumbnailUrl.set(null);

    try {
      const res = await OrganizeService.run(doc, this.pagePlan(), {
        outputFilename: 'organized.pdf',
        onProgress: (pct, label) => {
          this.progress.set(pct);
          if (label) this.progressLabel.set(label);
        }
      });
      this.result.set(res);
      this.outputFilenameInput.set(res.outputFileName);

      void renderFirstPageThumbnail(res.bytes, 160).then(url => {
        if (url && this.result() === res) {
          this.outputThumbnailUrl.set(url);
        }
      });
    } catch (err) {
      this.operationError.set(err instanceof Error ? err.message : 'Unable to organize PDF.');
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
      title: `Save organized PDF to ${providerLabel}`,
      files: [{ blob: res.blob, fileName: check.filename }]
    });
  }

  handoffToTool(targetTool: 'pdf-split' | 'pdf-compress' | 'pdf-merge'): void {
    const res = this.result();
    if (!res) return;
    const name = this.filenameCheck().filename || res.outputFileName || 'organized.pdf';
    const file = new File([new Uint8Array(res.bytes)], name, { type: 'application/pdf' });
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

  private clearMemory(): void {
    this.thumbAbortController?.abort();
    this.thumbAbortController = null;
    this.previewController.destroy();
    this.pageThumbCache.clear();
    this.pagePlan.set([]);
    this.selectedFile.set(null);
    this.inputThumbnailUrl.set(null);
    this.result.set(null);
    this.outputThumbnailUrl.set(null);
    this.outputFilenameInput.set('organized.pdf');
    this.hasDownloaded.set(false);
    this.fileValidationError.set(null);
    this.operationError.set(null);
    this.progress.set(0);
    this.progressLabel.set('');
  }
}
