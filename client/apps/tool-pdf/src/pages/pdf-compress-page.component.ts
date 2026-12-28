// apps/tool-pdf/src/pages/pdf-compress-page.component.ts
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
  PDF_COMPRESS_LANDING_CONFIG,
  PDF_TOOL_LIMITS,
  PdfCompressLevel,
  PdfCompressPresetPayload,
  PdfToolId
} from '../config/pdf-tools.config';
import {
  ValidatedPdfEntry,
  sanitizeOutputFilename,
  stripOutputExtension,
  validatePdfFiles
} from '../services/pdf-validation';
import { CompressService, CompressServiceResult } from '../services/compress.service';
import { renderFirstPageThumbnail } from '../core/pdf-thumbnails';
import {
  PdfSystemPreviewController,
  PdfSystemPreviewOverlayComponent
} from '../components/pdf-system-preview-overlay.component';
import { PDF_WORKSPACE_SHARED_STYLES } from './pdf-workspace.styles';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-pdf-compress-page',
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
          headingId="pdf-compress-hero-heading"
          [headlines]="heroHeadlines"
          [headlineIntervalMs]="activeOperation ? 0 : 4000"
          [fillViewport]="true"
          [subtext]="landing.subtext"
          [showPrivacyBadge]="false"
          [selectButtonLabel]="'Select files'"
          [selectButtonAriaLabel]="'pdf.pages.selectToCompressAria' | transloco"
          [multiple]="false"
          [acceptedFormats]="limits.acceptedFormatsAttr"
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="1"
          [dropOverlayText]="landing.dropOverlayText"
          [popularLabel]="landing.popularLabel"
          [popularAriaLabel]="'pdf.pages.popularCompressAria' | transloco"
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
          [attr.aria-label]="'pdf.pdfCompressPage.compressedPdfResultAria' | transloco"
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
              [attr.aria-label]="'pdf.pdfCompressPage.previewCompressedPdfAria' | transloco"
              [attr.title]="'pdf.pdfCompressPage.previewCompressedPdfAria' | transloco"
            >
              @if (outputThumbnailUrl(); as thumb) {
                <img [src]="thumb" [attr.alt]="'pdf.pdfCompressPage.page1OfCompressedPdf' | transloco" class="result-cover-img" />
              } @else {
                <span class="file-thumb-fallback">PDF</span>
              }
            </button>

            <div class="result-heading-block">
              <h2 class="result-ready-title">{{ 'pdf.pdfCompressPage.yourCompressedPdfIsReady' | transloco }}</h2>
              <div class="result-stats-line">{{ res.message }}</div>
            </div>
          </div>

          <div class="size-comparison-card" [attr.aria-label]="'pdf.pdfCompressPage.beforeAndAfterFileSizeAria' | transloco">
            <div class="size-stat">
              <span class="size-stat-label">{{ 'pdf.pdfCompressPage.before' | transloco }}</span>
              <span class="size-stat-value">{{ formatSize(res.originalBytes) }}</span>
            </div>
            <div class="size-stat">
              <span class="size-stat-label">{{ 'pdf.pdfCompressPage.after' | transloco }}</span>
              <span class="size-stat-value is-accent">{{ formatSize(res.compressedBytes) }}</span>
            </div>
            <div class="size-stat">
              <span class="size-stat-label">{{ 'pdf.pdfCompressPage.reduction' | transloco }}</span>
              <span class="size-stat-value">
                {{ res.usedOriginalFallback ? 'Kept original (0%)' : '-' + res.savedPercent + '%' }}
              </span>
            </div>
          </div>

          <div class="control-section">
            <label class="control-label" for="compress-output-filename">{{ 'pdf.pdfCompressPage.outputFileName' | transloco }}</label>
            <div class="output-filename-group" [class.is-invalid]="!!filenameError()">
              <input
                id="compress-output-filename"
                class="output-filename-input borderless-input no-focus-ring"
                type="text"
                maxlength="96"
                [value]="outputFilenameBase()"
                (input)="onOutputFilenameInput($any($event.target).value)"
                (blur)="normalizeFilenameOnBlur()"
                [placeholder]="'pdf.pdfCompressPage.compressedPlaceholder' | transloco"
                aria-describedby="compress-output-ext-addon"
              />
              <span id="compress-output-ext-addon" class="output-filename-ext-addon">.pdf</span>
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
              <span>{{ res.usedOriginalFallback ? 'Download Original PDF' : 'Download' }}</span>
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
              (click)="compressAgain()"
            >
              <ts-icon name="minimize-2" [size]="16" />
              <span>{{ 'pdf.pdfCompressPage.compressAgain' | transloco }}</span>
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
              sourceToolId: 'pdf-compress',
              producedType: 'pdf',
              outputSizeBytes: res.compressedBytes,
              completedIntent: 'compress'
            }"
            [completionKey]="res.outputFileName + ':' + res.compressedBytes"
            [outputFile]="suggestionOutputBlob()"
            [outputFilename]="res.outputFileName"
          />
        </section>
      } @else {
        <!-- 2. INPUT WORKSPACE VIEW -->
        @let doc = selectedFile()!;
        <section
          class="pdf-workspace-card"
          role="region"
          [attr.aria-label]="'pdf.pdfCompressPage.pdfCompressWorkspaceAria' | transloco"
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
              <h2 class="workspace-title">{{ 'pdf.pdfCompressPage.compressPdfWorkspace' | transloco }}</h2>
              <span class="workspace-meta-line">
                {{ 'pdf.pdfCompressPage.middotMiddotPages' | transloco : { v0: (doc.name), v1: (doc.sizeLabel), v2: (doc.pageCount) } }}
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

              <div class="file-row-info">
                <span class="file-row-name" [title]="doc.name">{{ doc.name }}</span>
                <span class="file-row-meta">{{ doc.sizeLabel }} &middot; {{ doc.pageCount }} {{ doc.pageCount === 1 ? 'page' : 'pages' }}</span>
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

          <div class="control-section">
            <span class="control-label">{{ 'pdf.pdfCompressPage.compressionLevel' | transloco }}</span>
            <div class="segmented-options-grid" role="radiogroup" [attr.aria-label]="'pdf.compressPanel.compressionLevelAria' | transloco">
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="level() === 'low'"
                (click)="setLevel('low')"
              >
                <span class="option-title">{{ 'pdf.pdfCompressPage.low' | transloco }}</span>
                <span class="option-subtitle">{{ 'pdf.pdfCompressPage.losslessStructureRepack' | transloco }}</span>
              </button>
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="level() === 'medium'"
                (click)="setLevel('medium')"
              >
                <span class="option-title">{{ 'pdf.pdfCompressPage.medium' | transloco }}</span>
                <span class="option-subtitle">{{ 'pdf.pdfCompressPage.balancedEmailSize' | transloco }}</span>
              </button>
              <button
                type="button"
                class="option-card-btn"
                [class.is-selected]="level() === 'high'"
                (click)="setLevel('high')"
              >
                <span class="option-title">{{ 'pdf.pdfCompressPage.high' | transloco }}</span>
                <span class="option-subtitle">{{ 'pdf.pdfCompressPage.smallestPossiblePdf' | transloco }}</span>
              </button>
            </div>
          </div>

          @if (isProcessing()) {
            <ts-progress-bar [value]="progress()" [label]="progressLabel() || 'Compressing PDF...'" />
          }

          <footer class="workspace-footer-actions">
            <span class="output-summary-line">{{ 'pdf.pdfCompressPage.originalMiddotLevel' | transloco : { v0: (doc.sizeLabel), v1: (level()) } }}</span>

            <button
              type="button"
              hlmBtn variant="default"
              [disabled]="!canCompress()"
              (click)="runCompress()"
            >
              <ts-icon name="minimize-2" [size]="16" />
              <span>{{ isProcessing() ? 'Compressing...' : 'Compress PDF' }}</span>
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
export class PdfCompressPageComponent implements OnInit, OnDestroy {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['pdf-compress'];
  readonly landing = PDF_COMPRESS_LANDING_CONFIG;
  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'pdf-compress' ? op : null;
  })();
  readonly heroHeadlines = this.activeOperation
    ? [{ text: this.activeOperation.h1 }]
    : this.landing.headlines;
  readonly limits = PDF_TOOL_LIMITS;
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  private readonly toast = inject(ToastService, { optional: true });
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private readonly sanitizer = inject(DomSanitizer, { optional: true });
  readonly previewController = new PdfSystemPreviewController(this.sanitizer);

  readonly openToolWithFile = output<{ toolId: PdfToolId; file: File }>();

  readonly workspaceFileInput = viewChild<ElementRef<HTMLInputElement>>('workspaceFileInput');

  readonly selectedFile = signal<ValidatedPdfEntry | null>(null);
  readonly inputThumbnailUrl = signal<string | null>(null);
  readonly selectedPresetId = signal<string | null>(null);
  readonly level = signal<PdfCompressLevel>('medium');
  readonly isWorkspaceDrag = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly fileValidationError = signal<string | null>(null);
  readonly operationError = signal<string | null>(null);

  readonly result = signal<CompressServiceResult | null>(null);
  readonly suggestionOutputBlob = computed(() => {
    const r = this.result();
    return r ? new Blob([new Uint8Array(r.bytes)], { type: 'application/pdf' }) : null;
  });
  readonly outputThumbnailUrl = signal<string | null>(null);
  readonly outputFilenameInput = signal<string>('compressed.pdf');
  readonly hasDownloaded = signal<boolean>(false);

  private thumbAbortController: AbortController | null = null;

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
    if (this.activeOperation?.toolSlug === 'pdf-compress') {
      this.applyOperationPrefill(this.activeOperation.prefill);
    }
    this.consumeTransferredFiles();
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (prefill['level'] === 'low' || prefill['level'] === 'medium' || prefill['level'] === 'high') {
      this.level.set(prefill['level']);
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

  readonly canCompress = computed<boolean>(() =>
    Boolean(this.selectedFile()) && !this.isProcessing()
  );

  readonly filenameCheck = computed(() =>
    sanitizeOutputFilename(this.outputFilenameInput(), 'pdf')
  );

  readonly outputFilenameBase = computed(() =>
    stripOutputExtension(this.outputFilenameInput(), 'pdf')
  );

  readonly filenameError = computed(() => this.filenameCheck().error);

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  onPresetSelected(chip: PresetChipItem): void {
    const payload = chip.payload as PdfCompressPresetPayload | undefined;
    this.selectedPresetId.set(chip.id);
    if (payload?.level) {
      this.level.set(payload.level);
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
      this.selectedFile.set(entry);
      this.inputThumbnailUrl.set(null);
      void this.loadInputThumbnail(entry);
    }
  }

  onDropRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.fileValidationError.set(rejected[0].message);
    }
  }

  setLevel(nextLevel: PdfCompressLevel): void {
    this.level.set(nextLevel);
    this.result.set(null);
    this.operationError.set(null);
  }

  openInputPreview(): void {
    const doc = this.selectedFile();
    if (!doc) return;
    this.previewController.open(doc.bytes, doc.name);
  }

  openOutputPreview(): void {
    const res = this.result();
    if (!res) return;
    const displayName = this.filenameCheck().filename || res.outputFileName || 'compressed.pdf';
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

  compressAgain(): void {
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

  async runCompress(): Promise<void> {
    const doc = this.selectedFile();
    if (!doc || !this.canCompress()) return;

    this.isProcessing.set(true);
    this.progress.set(0);
    this.operationError.set(null);
    this.result.set(null);
    this.hasDownloaded.set(false);
    this.outputThumbnailUrl.set(null);

    try {
      const res = await CompressService.run(doc, {
        level: this.level(),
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
      this.operationError.set(err instanceof Error ? err.message : 'Unable to compress file.');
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
      title: `Save compressed PDF to ${providerLabel}`,
      files: [{ blob: res.blob, fileName: check.filename }]
    });
  }

  handoffToTool(targetTool: 'pdf-split' | 'pdf-merge'): void {
    const res = this.result();
    if (!res) return;
    const name = this.filenameCheck().filename || res.outputFileName || 'compressed.pdf';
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
    this.selectedFile.set(null);
    this.inputThumbnailUrl.set(null);
    this.result.set(null);
    this.outputThumbnailUrl.set(null);
    this.outputFilenameInput.set('compressed.pdf');
    this.hasDownloaded.set(false);
    this.fileValidationError.set(null);
    this.operationError.set(null);
    this.progress.set(0);
    this.progressLabel.set('');
  }
}
