// apps/tool-pdf/src/pages/pdf-crop-page.component.ts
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
  HlmInputImports,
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
  PDF_CROP_LANDING_CONFIG,
  PDF_TOOL_LIMITS,
  PdfCropPresetPayload,
  PdfCropRotateScope,
  PdfCropSection,
  PdfToolId
} from '../config/pdf-tools.config';
import {
  ValidatedPdfEntry,
  sanitizeOutputFilename,
  stripOutputExtension,
  validateSinglePdfFile
} from '../services/pdf-validation';
import {
  CropPdfPageMeta,
  CropScope,
  inspectPdfCropMetadata
} from '../core/crop';
import {
  CropMarginUnit,
  CropMargins,
  convertMarginsToPoints,
  convertPointsToMargins,
  createZeroCropMargins,
  getVisualPageDimensions,
  hasNonZeroCropMargins,
  validateCropMargins
} from '../core/crop-geometry';
import {
  PdfPagePlanEntry,
  PdfPageRotationDelta,
  createDefaultPagePlan,
  normalizeRotationDelta
} from '../core/pdf-common';
import {
  RenderedPagePreview,
  renderFirstPageThumbnail,
  renderPdfPagePreview
} from '../core/pdf-thumbnails';
import {
  CropService,
  CropServiceResult,
  countScopedRotatePages,
  parseSelectedPageSet
} from '../services/crop.service';
import { PdfPageEditorComponent } from '../components/pdf-page-editor.component';
import {
  PdfSystemPreviewController,
  PdfSystemPreviewOverlayComponent
} from '../components/pdf-system-preview-overlay.component';
import { PDF_WORKSPACE_SHARED_STYLES } from './pdf-workspace.styles';

import { TranslocoPipe } from '@jsverse/transloco';
type CropHandleId = 'body' | 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const CROP_HANDLES: ReadonlyArray<{ id: Exclude<CropHandleId, 'body'>; label: string }> = [
  { id: 'nw', label: 'Top-left crop handle' },
  { id: 'n', label: 'Top crop handle' },
  { id: 'ne', label: 'Top-right crop handle' },
  { id: 'e', label: 'Right crop handle' },
  { id: 'se', label: 'Bottom-right crop handle' },
  { id: 's', label: 'Bottom crop handle' },
  { id: 'sw', label: 'Bottom-left crop handle' },
  { id: 'w', label: 'Left crop handle' }
];

const CROP_HERO_SOURCES: HeroSourceOption[] = DEFAULT_HERO_SOURCES;

@Component({
  selector: 'app-pdf-crop-page',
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

      <!-- 1. LANDING VIEW -->
      @if (!selectedFile() && !result()) {
        <ts-tool-hero
          headingId="pdf-crop-hero-heading"
          [headlines]="heroHeadlines"
          [headlineIntervalMs]="activeOperation ? 0 : 4000"
          [fillViewport]="true"
          [subtext]="landing.subtext"
          [showPrivacyBadge]="false"
          [selectButtonLabel]="'Select files'"
          [selectButtonAriaLabel]="'pdf.pages.selectToCropAria' | transloco"
          [sources]="heroSources"
          [multiple]="false"
          [acceptedFormats]="limits.acceptedFormatsAttr"
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="1"
          [dropOverlayText]="landing.dropOverlayText"
          [popularLabel]="landing.popularLabel"
          [popularAriaLabel]="'pdf.pages.popularCropAria' | transloco"
          [chipGroups]="landing.chipGroups"
          [chipCycleIntervalMs]="4000"
          [activeChipId]="selectedPresetId()"
          [openPickerOnChipSelect]="true"
          (presetSelected)="onPresetSelected($event)"
          (filesSelected)="onFilesSelected($event)"
          (filesRejected)="onDropRejected($event)"
        />
      } @else if (result(); as res) {
        <!-- 3. SEPARATE RESULT VIEW -->
        <section
          class="pdf-result-view-card crop-result-card"
          role="region"
          [attr.aria-label]="'pdf.pdfCropPage.croppedPdfResultAria' | transloco"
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

          <div class="result-heading-block">
            <h2 class="result-ready-title">{{ 'pdf.pdfCropPage.yourCroppedPdfIsReady' | transloco }}</h2>
            <div class="result-stats-line">
              {{ 'pdf.pdfCropPage.middot' | transloco : { v0: (res.summaryLine), v1: (formatSize(res.sizeBytes)) } }}
            </div>
          </div>

          <!-- Before & After First-Page Comparison -->
          <div class="crop-before-after-grid" [attr.aria-label]="'pdf.pdfCropPage.beforeAndAfterComparisonAria' | transloco">
            <div class="crop-ba-card">
              <span class="crop-ba-label">{{ 'pdf.pdfCompressPage.before' | transloco }}</span>
              <button
                type="button"
                class="crop-ba-frame"
                (click)="openInputPreview()"
                [attr.aria-label]="'pdf.pdfCropPage.previewOriginalPdfAria' | transloco"
              >
                @if (beforeThumbUrl(); as beforeThumb) {
                  <img [src]="beforeThumb" [attr.alt]="'pdf.pdfCropPage.originalPage1' | transloco" class="crop-ba-img" />
                } @else {
                  <span class="file-thumb-fallback">{{ 'common.formats.original' | transloco }}</span>
                }
              </button>
            </div>

            <div class="crop-ba-card">
              <span class="crop-ba-label">{{ 'pdf.pdfCompressPage.after' | transloco }}</span>
              <button
                type="button"
                class="crop-ba-frame is-after"
                (click)="openOutputPreview()"
                [attr.aria-label]="'pdf.pdfCropPage.previewCroppedPdfAria' | transloco"
              >
                @if (afterThumbUrl(); as afterThumb) {
                  <img [src]="afterThumb" [attr.alt]="'pdf.pdfCropPage.croppedPage1' | transloco" class="crop-ba-img" />
                } @else {
                  <span class="file-thumb-fallback">{{ 'pdf.pdfCropPage.cropped' | transloco }}</span>
                }
              </button>
            </div>
          </div>

          <div class="control-section">
            <label class="control-label" for="crop-output-filename">{{ 'pdf.pdfCompressPage.outputFileName' | transloco }}</label>
            <div class="output-filename-group" [class.is-invalid]="!!filenameError()">
              <input
                id="crop-output-filename"
                class="output-filename-input borderless-input no-focus-ring"
                type="text"
                maxlength="96"
                [value]="outputFilenameBase()"
                (input)="onOutputFilenameInput($any($event.target).value)"
                (blur)="normalizeFilenameOnBlur()"
                [placeholder]="'pdf.pdfCropPage.croppedPlaceholder' | transloco"
                aria-describedby="crop-output-ext-addon"
              />
              <span id="crop-output-ext-addon" class="output-filename-ext-addon">.pdf</span>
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
              (click)="cropAgain()"
            >
              <ts-icon name="crop" [size]="16" />
              <span>{{ 'pdf.pdfCropPage.cropAgain' | transloco }}</span>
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
                  (click)="handoffToTool('pdf-compress')"
                >
                  <ts-icon name="minimize-2" [size]="14" />
                  <span>{{ 'pdf.pdfCropPage.compressThisPdf' | transloco }}</span>
                </button>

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
                  (click)="handoffToTool('pdf-organize')"
                >
                  <ts-icon name="layout-grid" [size]="14" />
                  <span>{{ 'pdf.pdfCropPage.organizeThisPdf' | transloco }}</span>
                </button>
              </div>
            </div>
          }

          <ts-next-step-suggestions
            [resultReady]="!!result()"
            [context]="{
              sourceToolId: 'pdf-crop',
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
      } @else if (pickingScopeTarget(); as target) {
        <!-- SELECTED PAGES PICKER (Reusing PdfPageEditorComponent pickerMode) -->
        @let doc = selectedFile()!;
        <app-pdf-page-editor
          [fileId]="doc.id"
          [fileName]="doc.name"
          [bytes]="doc.bytes"
          [pageCount]="doc.pageCount"
          [pickerMode]="true"
          [initialRangeText]="target === 'crop' ? cropRangeText() : rotateRangeText()"
          (rangeConfirm)="onPagePickerConfirmed(target, $event)"
          (back)="pickingScopeTarget.set(null)"
        />
      } @else {
        <!-- 2. INPUT WORKSPACE VIEW -->
        @let doc = selectedFile()!;
        <section
          class="pdf-workspace-card crop-workspace-card"
          role="region"
          [attr.aria-label]="'pdf.pdfCropPage.pdfCropWorkspaceAria' | transloco"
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
              <h2 class="workspace-title">{{ 'pdf.pdfCropPage.cropAmpRotatePdf' | transloco }}</h2>
              <span class="workspace-meta-line">
                {{ doc.name }} &middot; {{ doc.sizeLabel }} &middot; {{ doc.pageCount }} {{ doc.pageCount === 1 ? 'page' : 'pages' }}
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

          <!-- Section Switch: Crop | Rotate | Fine-tune -->
          <div class="crop-section-bar">
            <div
              class="merge-mode-switch crop-section-switch"
              [class.is-rotate]="activeSection() === 'rotate'"
              [class.is-fine-tune]="activeSection() === 'fine-tune'"
              role="tablist"
              [attr.aria-label]="'pdf.pdfCropPage.cropRotateAndFineTuneSections' | transloco"
            >
              <span class="merge-mode-indicator" aria-hidden="true"></span>
              <button
                type="button"
                role="tab"
                class="merge-mode-btn"
                [class.is-active]="activeSection() === 'crop'"
                [attr.aria-selected]="activeSection() === 'crop'"
                (click)="activeSection.set('crop')"
              >
                <ts-icon name="crop" [size]="14" />
                <span>{{ 'pdf.pdfCropPage.crop' | transloco }}</span>
              </button>
              <button
                type="button"
                role="tab"
                class="merge-mode-btn"
                [class.is-active]="activeSection() === 'rotate'"
                [attr.aria-selected]="activeSection() === 'rotate'"
                (click)="activeSection.set('rotate')"
              >
                <ts-icon name="rotate-cw" [size]="14" />
                <span>{{ 'pdf.pdfCropPage.rotate' | transloco }}</span>
              </button>
              <button
                type="button"
                role="tab"
                class="merge-mode-btn"
                [class.is-active]="activeSection() === 'fine-tune'"
                [attr.aria-selected]="activeSection() === 'fine-tune'"
                (click)="activeSection.set('fine-tune')"
              >
                <ts-icon name="sliders-horizontal" [size]="14" />
                <span>{{ 'pdf.pdfCropPage.fineTune' | transloco }}</span>
                @if (perPageOverrideCount() > 0) {
                  <span class="crop-tab-badge">{{ perPageOverrideCount() }}</span>
                }
              </button>
            </div>
          </div>

          @if (activeSection() === 'fine-tune') {
            <!-- Dedicated Full-Width Per-Page Fine-Tune View -->
            <div class="crop-finetune-panel" role="tabpanel" [attr.aria-label]="'pdf.pdfCropPage.fineTunePerPageAria' | transloco">
              <div class="crop-finetune-header">
                <div class="crop-finetune-heading">
                  <h3 class="crop-finetune-title">{{ 'pdf.pdfCropPage.fineTunePerPageAria' | transloco }}</h3>
                  <p class="crop-finetune-subtitle">
                    {{ 'pdf.pdfCropPage.rotateIndividualPagesIndependentlyOnTop' | transloco }}
                    @if (perPageOverrideCount() > 0) {
                      <strong>{{ perPageOverrideCount() }} {{ perPageOverrideCount() === 1 ? 'page' : 'pages' }} customized.</strong>
                    }
                  </p>
                </div>
                <div class="crop-finetune-actions">
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="sm"
                    [disabled]="perPageOverrideCount() === 0"
                    (click)="resetPerPageOverrides()"
                  >
                    <ts-icon name="rotate-ccw" [size]="14" />
                    <span>{{ 'pdf.pdfCropPage.resetOverrides' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="sm"
                    (click)="activeSection.set('rotate')"
                  >
                    <ts-icon name="arrow-left" [size]="14" />
                    <span>{{ 'pdf.pdfCropPage.backToRotate' | transloco }}</span>
                  </button>
                </div>
              </div>

              <app-pdf-page-editor
                [fileId]="doc.id"
                [fileName]="doc.name"
                [bytes]="doc.bytes"
                [pageCount]="doc.pageCount"
                [pagePlan]="fineTunePlan()"
                [thumbnailCache]="pageThumbCache"
                [rotateOnlyMode]="true"
                (planChange)="onFineTunePlanChange($event)"
              />
            </div>
          } @else {
            <!-- Workbench Split Layout: Preview Left (60% desktop) + Controls Right (40% desktop) -->
            <div class="crop-workbench-grid">
            <!-- Left / Top: Interactive Page Preview with Crop Box -->
            <div class="crop-preview-pane">
              <div class="crop-preview-toolbar">
                <span class="control-label">
                  Page {{ previewPageNumber() }} of {{ doc.pageCount }}
                  @if (previewAppliedRotation() !== 0) {
                    <span class="seq-syntax-tag">{{ 'pdf.pdfCropPage.rotatedDeg' | transloco : { v0: (previewAppliedRotation()) } }}</span>
                  }
                </span>

                @if (doc.pageCount > 1) {
                  <div class="crop-page-pager">
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="icon-sm"
                      [disabled]="previewPageNumber() <= 1"
                      (click)="setPreviewPage(previewPageNumber() - 1)"
                      [attr.aria-label]="'pdf.pdfCropPage.previousPreviewPageAria' | transloco"
                    >
                      <ts-icon name="chevron-left" [size]="14" />
                    </button>
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="icon-sm"
                      [disabled]="previewPageNumber() >= doc.pageCount"
                      (click)="setPreviewPage(previewPageNumber() + 1)"
                      [attr.aria-label]="'pdf.pdfCropPage.nextPreviewPageAria' | transloco"
                    >
                      <ts-icon name="chevron-right" [size]="14" />
                    </button>
                  </div>
                }
              </div>

              <div class="crop-stage-outer">
                <div
                  #cropStage
                  class="crop-stage-box"
                  [style.aspect-ratio]="previewAspectRatio()"
                >
                  @if (largePreview(); as pv) {
                    <img
                      [src]="pv.dataUrl"
                      [alt]="'Preview of page ' + previewPageNumber()"
                      class="crop-stage-img"
                      draggable="false"
                    />
                  } @else {
                    <div class="crop-stage-loading">{{ 'pdf.pdfCropPage.renderingPagePreview' | transloco }}</div>
                  }

                  <!-- Crop Rectangle Overlay -->
                  @if (isPreviewPageCropped()) {
                    @let boxPct = cropBoxPercents();
                    <div
                      class="crop-rect-selection"
                      [style.left.%]="boxPct.left"
                      [style.top.%]="boxPct.top"
                      [style.width.%]="boxPct.width"
                      [style.height.%]="boxPct.height"
                      role="region"
                      [attr.aria-label]="'pdf.pdfCropPage.cropSelectionBoxAria' | transloco"
                    >
                      <div
                        class="crop-rect-body"
                        tabindex="0"
                        role="slider"
                        [attr.aria-label]="'pdf.pdfCropPage.moveCropBoxUseArrowKeys' | transloco"
                        (pointerdown)="onCropPointerDown($event, 'body')"
                        (keydown)="onCropKeydown($event, 'body')"
                      ></div>

                      @for (h of cropHandles; track h.id) {
                        <button
                          type="button"
                          class="crop-handle"
                          [class]="'crop-handle is-' + h.id"
                          [attr.aria-label]="h.label + '. Arrow keys resize, Shift+Arrow for 10 units.'"
                          (pointerdown)="onCropPointerDown($event, h.id)"
                          (keydown)="onCropKeydown($event, h.id)"
                        ></button>
                      }
                    </div>
                  }
                </div>
              </div>
            </div>

            <!-- Right / Bottom: Crop / Rotate Controls -->
            <div class="crop-controls-pane">
              @if (activeSection() === 'crop') {
                <div class="crop-controls-panel" role="tabpanel" [attr.aria-label]="'pdf.pdfCropPage.cropControlsAria' | transloco">
                  <!-- Unit & Preset Row -->
                  <div class="crop-unit-preset-row">
                    <div class="output-opt-pills" role="group" [attr.aria-label]="'pdf.pdfCropPage.marginUnitAria' | transloco">
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="unit() === 'mm'"
                        (click)="setUnit('mm')"
                      >
                        {{ 'pdf.pdfCropPage.mm' | transloco }}
                      </button>
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="unit() === '%'"
                        (click)="setUnit('%')"
                      >
                        %
                      </button>
                    </div>

                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="sm"
                      [disabled]="!hasCropMargins()"
                      (click)="resetCropMargins()"
                    >
                      <ts-icon name="rotate-ccw" [size]="14" />
                      <span>{{ 'pdf.pdfCropPage.reset' | transloco }}</span>
                    </button>
                  </div>

                  <!-- Equal margins preset (0-20 mm) -->
                  <div class="crop-equal-row">
                    <label class="control-label" for="crop-equal-mm">{{ 'pdf.pdfCropPage.equalMargins020Mm' | transloco }}</label>
                    <div class="crop-equal-controls">
                      <input
                        id="crop-equal-mm"
                        hlmInput type="number"
                        min="0"
                        max="20"
                        step="1"
                        [value]="equalMarginMm()"
                        (input)="onEqualMarginInput($any($event.target).value)"
                      />
                      <button
                        type="button"
                        hlmBtn variant="outline"
                        size="sm"
                        (click)="applyEqualMargins()"
                      >
                        <ts-icon name="crop" [size]="14" />
                        <span>{{ 'pdf.pdfCropPage.equalMargins' | transloco }}</span>
                      </button>
                    </div>
                  </div>

                  <!-- Numeric Margin Inputs -->
                  <div class="crop-margins-grid">
                    <div class="crop-margin-field">
                      <label class="control-label" for="crop-top-input">{{ 'pdf.pdfCropPage.top' | transloco : { v0: (unit()) } }}</label>
                      <input
                        id="crop-top-input"
                        hlmInput type="number"
                        min="0"
                        step="0.5"
                        [class.is-invalid]="!!cropValidationError()"
                        [value]="margins().top"
                        (input)="onMarginInput('top', $any($event.target).value)"
                      />
                    </div>
                    <div class="crop-margin-field">
                      <label class="control-label" for="crop-right-input">{{ 'pdf.pdfCropPage.right' | transloco : { v0: (unit()) } }}</label>
                      <input
                        id="crop-right-input"
                        hlmInput type="number"
                        min="0"
                        step="0.5"
                        [class.is-invalid]="!!cropValidationError()"
                        [value]="margins().right"
                        (input)="onMarginInput('right', $any($event.target).value)"
                      />
                    </div>
                    <div class="crop-margin-field">
                      <label class="control-label" for="crop-bottom-input">{{ 'pdf.pdfCropPage.bottom' | transloco : { v0: (unit()) } }}</label>
                      <input
                        id="crop-bottom-input"
                        hlmInput type="number"
                        min="0"
                        step="0.5"
                        [class.is-invalid]="!!cropValidationError()"
                        [value]="margins().bottom"
                        (input)="onMarginInput('bottom', $any($event.target).value)"
                      />
                    </div>
                    <div class="crop-margin-field">
                      <label class="control-label" for="crop-left-input">{{ 'pdf.pdfCropPage.left' | transloco : { v0: (unit()) } }}</label>
                      <input
                        id="crop-left-input"
                        hlmInput type="number"
                        min="0"
                        step="0.5"
                        [class.is-invalid]="!!cropValidationError()"
                        [value]="margins().left"
                        (input)="onMarginInput('left', $any($event.target).value)"
                      />
                    </div>
                  </div>

                  @if (cropValidationError(); as cErr) {
                    <p class="field-error-text" role="alert">{{ cErr }}</p>
                  }

                  <!-- Crop Scope Selector -->
                  <div class="control-section">
                    <span class="control-label">{{ 'pdf.pdfCropPage.applyCropTo' | transloco }}</span>
                    <div class="output-opt-pills" role="radiogroup" [attr.aria-label]="'pdf.pdfCropPage.cropScopeAria' | transloco">
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="cropScope() === 'all'"
                        (click)="cropScope.set('all')"
                      >
                        {{ 'pdf.pdfCropPage.allPages' | transloco }}
                      </button>
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="cropScope() === 'selected'"
                        (click)="cropScope.set('selected')"
                      >
                        {{ 'pdf.pdfPageEditor.selectedPages' | transloco }}
                      </button>
                    </div>

                    @if (cropScope() === 'selected') {
                      <div class="crop-scope-picker-row">
                        <span class="seq-file-badge">
                          <span>{{ cropSelectedPages().length }} {{ cropSelectedPages().length === 1 ? 'page' : 'pages' }} ({{ cropRangeText() || 'none' }})</span>
                        </span>
                        <button
                          type="button"
                          hlmBtn variant="outline"
                          size="sm"
                          (click)="pickingScopeTarget.set('crop')"
                        >
                          <ts-icon name="layout-grid" [size]="14" />
                          <span>{{ 'pdf.pdfCropPage.pickPages' | transloco }}</span>
                        </button>
                      </div>
                    }
                  </div>
                </div>
              } @else {
                <!-- ROTATE SECTION -->
                <div class="crop-controls-panel" role="tabpanel" [attr.aria-label]="'pdf.pdfCropPage.rotateControlsAria' | transloco">
                  <div class="control-section">
                    <span class="control-label">{{ 'pdf.pdfOutputOptions.rotation' | transloco }}</span>
                    <div class="crop-rotate-btns-grid" role="group" [attr.aria-label]="'pdf.pdfCropPage.rotationAngleAria' | transloco">
                      <button
                        type="button"
                        class="option-card-btn crop-rotate-card"
                        [class.is-selected]="rotationDelta() === 270"
                        (click)="toggleGlobalRotation(270)"
                      >
                        <ts-icon name="rotate-ccw" [size]="16" />
                        <span class="option-title">{{ 'pdf.pdfCropPage.k90DegLeft' | transloco }}</span>
                      </button>
                      <button
                        type="button"
                        class="option-card-btn crop-rotate-card"
                        [class.is-selected]="rotationDelta() === 90"
                        (click)="toggleGlobalRotation(90)"
                      >
                        <ts-icon name="rotate-cw" [size]="16" />
                        <span class="option-title">{{ 'pdf.pdfCropPage.k90DegRight' | transloco }}</span>
                      </button>
                      <button
                        type="button"
                        class="option-card-btn crop-rotate-card"
                        [class.is-selected]="rotationDelta() === 180"
                        (click)="toggleGlobalRotation(180)"
                      >
                        <ts-icon name="refresh-cw" [size]="16" />
                        <span class="option-title">{{ 'pdf.pdfCropPage.k180Deg' | transloco }}</span>
                      </button>
                    </div>
                  </div>

                  <div class="control-section">
                    <span class="control-label">{{ 'pdf.pdfCropPage.applyRotationTo' | transloco }}</span>
                    <div class="output-opt-pills" role="radiogroup" [attr.aria-label]="'pdf.pdfCropPage.rotateScopeAria' | transloco">
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="rotateScope() === 'all'"
                        (click)="rotateScope.set('all')"
                      >
                        {{ 'pdf.pdfCropPage.allPages' | transloco }}
                      </button>
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="rotateScope() === 'selected'"
                        (click)="rotateScope.set('selected')"
                      >
                        {{ 'pdf.pdfPageEditor.selectedPages' | transloco }}
                      </button>
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="rotateScope() === 'odd'"
                        (click)="rotateScope.set('odd')"
                      >
                        {{ 'pdf.pdfCropPage.oddPages' | transloco }}
                      </button>
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="rotateScope() === 'even'"
                        (click)="rotateScope.set('even')"
                      >
                        {{ 'pdf.pdfCropPage.evenPages' | transloco }}
                      </button>
                      <button
                        type="button"
                        class="output-opt-pill-btn"
                        [class.is-active]="rotateScope() === 'landscape'"
                        (click)="rotateScope.set('landscape')"
                      >
                        {{ 'pdf.pdfCropPage.landscapePagesOnly' | transloco : { v0: (landscapePageNumbers().length) } }}
                      </button>
                    </div>

                    @if (rotateScope() === 'selected') {
                      <div class="crop-scope-picker-row">
                        <span class="seq-file-badge">
                          <span>{{ rotateSelectedPages().length }} {{ rotateSelectedPages().length === 1 ? 'page' : 'pages' }} ({{ rotateRangeText() || 'none' }})</span>
                        </span>
                        <button
                          type="button"
                          hlmBtn variant="outline"
                          size="sm"
                          (click)="pickingScopeTarget.set('rotate')"
                        >
                          <ts-icon name="layout-grid" [size]="14" />
                          <span>{{ 'pdf.pdfCropPage.pickPages' | transloco }}</span>
                        </button>
                      </div>
                    }
                  </div>

                  <!-- Open Structured Fine-Tune Tab -->
                  <div class="crop-finetune-cta">
                    <button
                      type="button"
                      hlmBtn variant="outline"
                      size="sm"
                      class="crop-finetune-link-btn"
                      (click)="activeSection.set('fine-tune')"
                    >
                      <span class="crop-finetune-link-left">
                        <ts-icon name="sliders-horizontal" [size]="14" />
                        <span>{{ 'pdf.pdfCropPage.fineTunePerPageAria' | transloco }}</span>
                        @if (perPageOverrideCount() > 0) {
                          <span class="crop-tab-badge">{{ perPageOverrideCount() }}</span>
                        }
                      </span>
                      <ts-icon name="arrow-right" [size]="14" />
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>
          }

          @if (isProcessing()) {
            <ts-progress-bar
              [value]="progress()"
              [label]="progressLabel() || 'Cropping PDF...'"
            />
          }

          <footer class="workspace-footer-actions crop-sticky-footer">
            <div class="crop-footer-summary">
              <span class="output-summary-line" aria-live="polite">
                {{ activeSection() === 'crop' ? cropFooterLine() : rotateFooterLine() }}
              </span>
              @if (!hasAnyChange()) {
                <span class="crop-no-change-hint">{{ 'pdf.pdfCropPage.setACropOrARotation' | transloco }}</span>
              }
            </div>

            <button
              type="button"
              hlmBtn variant="default"
              class="crop-primary-btn"
              [disabled]="!canSubmit()"
              (click)="runCrop()"
            >
              <ts-icon name="crop" [size]="16" />
              <span>{{ isProcessing() ? 'Processing...' : 'Crop PDF' }}</span>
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
    .crop-workspace-card {
      max-width: 1080px;
    }

    .crop-workbench-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
      gap: 20px;
      align-items: start;
    }

    .crop-preview-pane {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }

    .crop-preview-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 32px;
    }

    .crop-page-pager {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .crop-stage-outer {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 26%, transparent);
      border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
      min-height: 320px;
    }

    :host-context([data-theme="dark"]) .crop-stage-outer,
    [data-theme="dark"] .crop-stage-outer {
      background: color-mix(in srgb, var(--ts-glass, #1C2029) 34%, transparent);
      border-color: rgba(255, 255, 255, 0.1);
    }

    .crop-stage-box {
      position: relative;
      width: 100%;
      max-width: 480px;
      max-height: 60dvh;
      margin: 0 auto;
      background: #FFFFFF;
      border-radius: 4px;
      overflow: hidden;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14);
      user-select: none;
    }

    .crop-stage-img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
      pointer-events: none;
    }

    .crop-stage-loading {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      color: var(--text-3, #64748B);
    }

    .crop-rect-selection {
      position: absolute;
      box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.45);
      border: 2px solid var(--tool-accent, #2563EB);
      box-sizing: border-box;
    }

    .crop-rect-body {
      position: absolute;
      inset: 0;
      cursor: move;
      touch-action: none;
    }

    .crop-rect-body:focus-visible {
      outline: 2px dashed #FFFFFF;
      outline-offset: -3px;
    }

    .crop-handle {
      position: absolute;
      width: 14px;
      height: 14px;
      padding: 0;
      border-radius: 999px;
      border: 2px solid #FFFFFF;
      background: var(--tool-accent, #2563EB);
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.35);
      transform: translate(-50%, -50%);
      touch-action: none;
      z-index: 3;
    }

    .crop-handle::after {
      content: '';
      position: absolute;
      inset: -8px;
    }

    .crop-handle.is-nw { top: 0; left: 0; cursor: nwse-resize; }
    .crop-handle.is-n  { top: 0; left: 50%; cursor: ns-resize; }
    .crop-handle.is-ne { top: 0; left: 100%; cursor: nesw-resize; }
    .crop-handle.is-e  { top: 50%; left: 100%; cursor: ew-resize; }
    .crop-handle.is-se { top: 100%; left: 100%; cursor: nwse-resize; }
    .crop-handle.is-s  { top: 100%; left: 50%; cursor: ns-resize; }
    .crop-handle.is-sw { top: 100%; left: 0; cursor: nesw-resize; }
    .crop-handle.is-w  { top: 50%; left: 0; cursor: ew-resize; }

    .crop-controls-pane {
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
    }

    .crop-section-bar {
      display: flex;
      align-items: center;
      justify-content: flex-start;
    }

    .crop-section-switch {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      width: 100%;
      max-width: 460px;
    }

    .crop-section-switch .merge-mode-indicator {
      width: calc((100% - 16px) / 3);
    }

    .crop-section-switch.is-rotate .merge-mode-indicator {
      transform: translateX(calc(100% + 4px));
    }

    .crop-section-switch.is-fine-tune .merge-mode-indicator {
      transform: translateX(calc(200% + 8px));
    }

    .crop-section-switch .merge-mode-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 0 12px;
    }

    .crop-tab-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.14));
      color: var(--tool-accent, #2563EB);
      font-size: 11px;
      font-weight: 700;
      line-height: 1;
    }

    .crop-finetune-panel {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 16px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 26%, transparent);
      border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
    }

    :host-context([data-theme="dark"]) .crop-finetune-panel,
    [data-theme="dark"] .crop-finetune-panel {
      background: color-mix(in srgb, var(--ts-glass, #1C2029) 34%, transparent);
      border-color: rgba(255, 255, 255, 0.1);
    }

    .crop-finetune-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .crop-finetune-heading {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .crop-finetune-title {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text, #0F172A);
    }

    :host-context([data-theme="dark"]) .crop-finetune-title,
    [data-theme="dark"] .crop-finetune-title {
      color: #F8FAFC;
    }

    .crop-finetune-subtitle {
      margin: 0;
      font-size: 13px;
      color: var(--text-3, #64748B);
    }

    :host-context([data-theme="dark"]) .crop-finetune-subtitle,
    [data-theme="dark"] .crop-finetune-subtitle {
      color: #94A3B8;
    }

    .crop-finetune-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .crop-finetune-cta {
      display: flex;
      flex-direction: column;
    }

    .crop-finetune-link-btn {
      width: 100%;
      justify-content: space-between !important;
    }

    .crop-finetune-link-left {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .crop-controls-panel {
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding: 14px;
      border-radius: 14px;
      background: color-mix(in srgb, var(--ts-glass, #F0F3FF) 26%, transparent);
      border: 1px solid var(--ts-glass-border, rgba(15, 23, 42, 0.09));
    }

    :host-context([data-theme="dark"]) .crop-controls-panel,
    [data-theme="dark"] .crop-controls-panel {
      background: color-mix(in srgb, var(--ts-glass, #1C2029) 34%, transparent);
      border-color: rgba(255, 255, 255, 0.1);
    }

    .crop-unit-preset-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .crop-equal-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .crop-equal-controls {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 8px;
      align-items: center;
    }

    .crop-margins-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .crop-margin-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .crop-scope-picker-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 4px;
    }

    .crop-rotate-btns-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
    }

    .crop-rotate-card {
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 12px 8px;
    }

    .crop-finetune-link-btn {
      min-height: 40px;
    }

    .crop-footer-summary {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .crop-no-change-hint {
      font-size: 12.5px;
      color: var(--text-3, #64748B);
    }

    :host-context([data-theme="dark"]) .crop-no-change-hint,
    [data-theme="dark"] .crop-no-change-hint {
      color: #94A3B8;
    }

    /* Result Before/After Grid */
    .crop-result-card {
      max-width: 760px;
    }

    .crop-before-after-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }

    .crop-ba-card {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .crop-ba-label {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-3, #64748B);
    }

    .crop-ba-frame {
      width: 100%;
      aspect-ratio: 4 / 5;
      max-height: 280px;
      padding: 8px;
      border-radius: 12px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.12));
      background: var(--ts-surface-inset, #F8FAFC);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      cursor: pointer;
    }

    .crop-ba-frame.is-after {
      border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.35));
    }

    :host-context([data-theme="dark"]) .crop-ba-frame,
    [data-theme="dark"] .crop-ba-frame {
      background: #0F1012;
      border-color: rgba(255, 255, 255, 0.12);
    }

    .crop-ba-img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      display: block;
    }

    .output-opt-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .output-opt-pill-btn {
      height: 32px;
      padding: 0 11px;
      border-radius: 8px;
      border: 1px solid var(--border, rgba(15, 23, 42, 0.14));
      background: transparent;
      color: var(--text-2, #475569);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    :host-context([data-theme="dark"]) .output-opt-pill-btn,
    [data-theme="dark"] .output-opt-pill-btn {
      border-color: rgba(255, 255, 255, 0.14);
      color: #94A3B8;
    }

    .output-opt-pill-btn.is-active {
      border-color: var(--tool-accent, #2563EB);
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.12));
      color: var(--tool-accent, #2563EB);
    }

    @media (max-width: 1023px) {
      .crop-workbench-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .crop-controls-panel {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: start;
      }

      .crop-controls-panel > .crop-unit-preset-row,
      .crop-controls-panel > .crop-finetune-cta,
      .crop-controls-panel > .field-error-text {
        grid-column: 1 / -1;
      }
    }

    @media (pointer: coarse), (max-width: 640px) {
      .crop-handle::after {
        inset: -16px;
      }
    }

    @media (max-width: 640px) {
      .crop-section-switch {
        max-width: 100%;
      }

      :host ::ng-deep .popular-grid-group {
        display: grid !important;
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        gap: 8px !important;
      }

      :host ::ng-deep .popular-chip-btn {
        width: 100%;
        min-height: 44px;
      }

      .crop-controls-panel {
        grid-template-columns: minmax(0, 1fr);
      }

      .crop-before-after-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .crop-workspace-card button,
      .crop-result-card button {
        min-height: 44px;
      }

      .crop-sticky-footer {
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

      :host-context([data-theme="dark"]) .crop-sticky-footer,
      [data-theme="dark"] .crop-sticky-footer {
        background: color-mix(in srgb, #14161D 94%, transparent);
        border-top-color: rgba(255, 255, 255, 0.12);
      }

      .crop-primary-btn {
        width: 100%;
        min-height: 44px;
      }
    }
  `]
})
export class PdfCropPageComponent implements OnInit, OnDestroy {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['pdf-crop'];
  readonly landing = PDF_CROP_LANDING_CONFIG;
  readonly heroSources = CROP_HERO_SOURCES;
  readonly cropHandles = CROP_HANDLES;
  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'pdf-crop' ? op : null;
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
  readonly cropStage = viewChild<ElementRef<HTMLElement>>('cropStage');

  readonly selectedFile = signal<ValidatedPdfEntry | null>(null);
  readonly pageMetas = signal<CropPdfPageMeta[]>([]);
  readonly inputThumbnailUrl = signal<string | null>(null);
  readonly previewPageNumber = signal<number>(1);
  readonly largePreview = signal<RenderedPagePreview | null>(null);

  readonly activeSection = signal<PdfCropSection>('crop');
  readonly unit = signal<CropMarginUnit>('mm');
  readonly margins = signal<CropMargins>(createZeroCropMargins());
  readonly equalMarginMm = signal<number>(10);
  readonly cropScope = signal<CropScope>('all');
  readonly cropRangeText = signal<string>('1');

  readonly rotationDelta = signal<PdfPageRotationDelta>(0);
  readonly rotateScope = signal<PdfCropRotateScope>('all');
  readonly rotateRangeText = signal<string>('1');
  readonly perPageOverrides = signal<Record<number, PdfPageRotationDelta>>({});
  readonly perPageOverrideCount = computed<number>(() => Object.keys(this.perPageOverrides()).length);

  readonly pickingScopeTarget = signal<'crop' | 'rotate' | null>(null);
  readonly selectedPresetId = signal<string | null>(null);
  readonly isWorkspaceDrag = signal<boolean>(false);
  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly fileValidationError = signal<string | null>(null);
  readonly operationError = signal<string | null>(null);

  readonly result = signal<CropServiceResult | null>(null);
  readonly suggestionOutputBlob = computed(() => {
    const r = this.result();
    return r ? new Blob([new Uint8Array(r.bytes)], { type: 'application/pdf' }) : null;
  });
  readonly beforeThumbUrl = signal<string | null>(null);
  readonly afterThumbUrl = signal<string | null>(null);
  readonly outputFilenameInput = signal<string>('cropped.pdf');
  readonly hasDownloaded = signal<boolean>(false);

  readonly pageThumbCache = new Map<number, string>();
  private thumbAbortController: AbortController | null = null;
  private largePreviewAbortController: AbortController | null = null;
  private dragCleanup: (() => void) | null = null;

  constructor() {
    bindToastSignal(this.fileValidationError, (msg) => this.toast?.error(msg));
    bindToastSignal(this.operationError, (msg) => this.toast?.error(msg));
  }

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'pdf-crop') {
      this.applyOperationPrefill(this.activeOperation.prefill);
    }
    this.consumeTransferredFiles();
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (prefill['section'] === 'crop' || prefill['section'] === 'rotate') {
      this.activeSection.set(prefill['section']);
    }
    if (typeof prefill['equalMarginMm'] === 'number') {
      const m = Math.max(0, Math.min(20, prefill['equalMarginMm']));
      this.equalMarginMm.set(m);
      this.unit.set('mm');
      this.margins.set({ top: m, right: m, bottom: m, left: m });
    }
    if (
      prefill['rotation'] === 0 ||
      prefill['rotation'] === 90 ||
      prefill['rotation'] === 180 ||
      prefill['rotation'] === 270
    ) {
      this.rotationDelta.set(prefill['rotation']);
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

  readonly landscapePageNumbers = computed<number[]>(() =>
    this.pageMetas().filter(p => p.isLandscape).map(p => p.pageNumber)
  );

  readonly cropSelectedPages = computed<number[]>(() => {
    const doc = this.selectedFile();
    if (!doc) return [];
    return parseSelectedPageSet(this.cropRangeText(), doc.pageCount);
  });

  readonly rotateSelectedPages = computed<number[]>(() => {
    const doc = this.selectedFile();
    if (!doc) return [];
    return parseSelectedPageSet(this.rotateRangeText(), doc.pageCount);
  });

  readonly activePreviewMeta = computed<CropPdfPageMeta | null>(() => {
    const metas = this.pageMetas();
    if (metas.length === 0) return null;
    const p = this.previewPageNumber();
    return metas[p - 1] ?? metas[0];
  });

  readonly previewAppliedRotation = computed<PdfPageRotationDelta>(() =>
    this.getEffectiveRotationDeltaForPage(this.previewPageNumber())
  );

  readonly previewVisualDims = computed<{ width: number; height: number }>(() => {
    const meta = this.activePreviewMeta();
    if (!meta) return { width: 595, height: 842 };
    const totalAngle = normalizeRotationDelta(meta.baseRotation + this.previewAppliedRotation());
    return getVisualPageDimensions(meta.baseBox, totalAngle);
  });

  readonly previewAspectRatio = computed<string>(() => {
    const dims = this.previewVisualDims();
    return `${dims.width} / ${dims.height}`;
  });

  readonly hasCropMargins = computed<boolean>(() => hasNonZeroCropMargins(this.margins()));

  readonly cropValidationError = computed<string | null>(() => {
    if (!this.hasCropMargins()) return null;
    const doc = this.selectedFile();
    if (!doc) return null;
    const dims = this.previewVisualDims();
    const check = validateCropMargins(this.margins(), this.unit(), dims.width, dims.height);
    return check.valid ? null : check.error;
  });

  readonly isPreviewPageCropped = computed<boolean>(() => {
    if (this.cropScope() === 'all') return true;
    return this.cropSelectedPages().includes(this.previewPageNumber());
  });

  readonly cropBoxPercents = computed<{ left: number; top: number; width: number; height: number }>(() => {
    const dims = this.previewVisualDims();
    const pt = convertMarginsToPoints(this.margins(), this.unit(), dims.width, dims.height);
    const leftPct = Math.max(0, Math.min(49, (pt.left / Math.max(1, dims.width)) * 100));
    const rightPct = Math.max(0, Math.min(49, (pt.right / Math.max(1, dims.width)) * 100));
    const topPct = Math.max(0, Math.min(49, (pt.top / Math.max(1, dims.height)) * 100));
    const bottomPct = Math.max(0, Math.min(49, (pt.bottom / Math.max(1, dims.height)) * 100));
    return {
      left: leftPct,
      top: topPct,
      width: Math.max(10, 100 - leftPct - rightPct),
      height: Math.max(10, 100 - topPct - bottomPct)
    };
  });

  readonly fineTunePlan = computed<PdfPagePlanEntry[]>(() => {
    const doc = this.selectedFile();
    if (!doc) return [];
    const plan = createDefaultPagePlan(doc.pageCount);
    return plan.map(entry => ({
      ...entry,
      rotation: this.getEffectiveRotationDeltaForPage(entry.sourcePageIndex)
    }));
  });

  readonly hasAnyChange = computed<boolean>(() => {
    const hasCrop = this.hasCropMargins();
    const hasGlobalRot = this.rotationDelta() !== 0;
    const hasOverrides = Object.values(this.perPageOverrides()).some(r => r !== 0);
    return hasCrop || hasGlobalRot || hasOverrides;
  });

  readonly canSubmit = computed<boolean>(() => {
    const doc = this.selectedFile();
    if (!doc || this.isProcessing()) return false;
    if (!this.hasAnyChange()) return false;
    if (this.cropValidationError()) return false;
    if (this.hasCropMargins() && this.cropScope() === 'selected' && this.cropSelectedPages().length === 0) {
      return false;
    }
    return true;
  });

  readonly cropFooterLine = computed<string>(() => {
    const doc = this.selectedFile();
    if (!doc) return '';
    const m = this.margins();
    const u = this.unit();
    const targetCount = this.cropScope() === 'all' ? doc.pageCount : this.cropSelectedPages().length;
    const pageWord = targetCount === 1 ? 'page' : 'pages';
    return `Crop: top ${m.top} ${u}, right ${m.right} ${u}, bottom ${m.bottom} ${u}, left ${m.left} ${u} · Applies to: ${targetCount} ${pageWord}`;
  });

  readonly rotateFooterLine = computed<string>(() => {
    const doc = this.selectedFile();
    if (!doc) return '';
    const rot = this.rotationDelta();
    const overrideCount = Object.keys(this.perPageOverrides()).length;
    if (rot === 0 && overrideCount === 0) {
      return 'Rotate: none';
    }
    const label = rot === 90 ? '90° right' : rot === 270 ? '90° left' : rot === 180 ? '180°' : 'Custom';
    const scopedCount =
      rot === 0
        ? overrideCount
        : countScopedRotatePages(
            doc.pageCount,
            this.rotateScope(),
            this.rotateSelectedPages(),
            this.landscapePageNumbers()
          );
    const pageWord = scopedCount === 1 ? 'page' : 'pages';
    return `Rotate: ${label} · Applies to: ${scopedCount} ${pageWord}`;
  });

  readonly filenameCheck = computed(() =>
    sanitizeOutputFilename(this.outputFilenameInput(), 'pdf')
  );
  readonly outputFilenameBase = computed(() =>
    stripOutputExtension(this.outputFilenameInput(), 'pdf')
  );
  readonly filenameError = computed(() => this.filenameCheck().error);

  onPresetSelected(chip: PresetChipItem): void {
    const payload = chip.payload as PdfCropPresetPayload | undefined;
    this.selectedPresetId.set(chip.id);
    if (!payload) return;
    this.activeSection.set(payload.section);
    if (typeof payload.equalMarginMm === 'number') {
      const m = Math.max(0, Math.min(20, payload.equalMarginMm));
      this.equalMarginMm.set(m);
      this.unit.set('mm');
      this.margins.set({ top: m, right: m, bottom: m, left: m });
    }
    if (payload.rotation !== undefined) {
      this.rotationDelta.set(payload.rotation);
    }
    if (payload.rotateScope) {
      this.rotateScope.set(payload.rotateScope);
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
    this.beforeThumbUrl.set(null);
    this.afterThumbUrl.set(null);
    this.previewController.closeImmediate();

    const file = files[0];
    if (!file) return;

    try {
      const entry = await validateSinglePdfFile(file);
      const metas = await inspectPdfCropMetadata(entry.bytes, entry.name);

      this.pageThumbCache.clear();
      this.perPageOverrides.set({});
      this.selectedFile.set(entry);
      this.pageMetas.set(metas);
      this.previewPageNumber.set(1);
      this.cropRangeText.set(entry.pageCount > 1 ? `1-${entry.pageCount}` : '1');
      this.rotateRangeText.set(entry.pageCount > 1 ? `1-${entry.pageCount}` : '1');
      this.inputThumbnailUrl.set(null);

      void this.loadInputThumbnail(entry);
      void this.loadLargePreview();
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

  setUnit(nextUnit: CropMarginUnit): void {
    const prevUnit = this.unit();
    if (prevUnit === nextUnit) return;
    const dims = this.previewVisualDims();
    const asPoints = convertMarginsToPoints(this.margins(), prevUnit, dims.width, dims.height);
    const converted = convertPointsToMargins(asPoints, nextUnit, dims.width, dims.height);
    this.unit.set(nextUnit);
    this.margins.set(converted);
  }

  onMarginInput(edge: keyof CropMargins, raw: string): void {
    const parsed = Number.parseFloat(raw);
    const value = Number.isFinite(parsed) ? parsed : 0;
    this.margins.update(m => ({ ...m, [edge]: value }));
    this.result.set(null);
  }

  onEqualMarginInput(raw: string): void {
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      this.equalMarginMm.set(0);
      return;
    }
    this.equalMarginMm.set(Math.max(0, Math.min(20, parsed)));
  }

  applyEqualMargins(): void {
    const mm = Math.max(0, Math.min(20, this.equalMarginMm()));
    if (this.unit() === 'mm') {
      this.margins.set({ top: mm, right: mm, bottom: mm, left: mm });
    } else {
      const dims = this.previewVisualDims();
      const pts = convertMarginsToPoints({ top: mm, right: mm, bottom: mm, left: mm }, 'mm', dims.width, dims.height);
      this.margins.set(convertPointsToMargins(pts, '%', dims.width, dims.height));
    }
    this.result.set(null);
  }

  resetCropMargins(): void {
    this.margins.set(createZeroCropMargins());
    this.result.set(null);
  }

  toggleGlobalRotation(angle: PdfPageRotationDelta): void {
    const next: PdfPageRotationDelta = this.rotationDelta() === angle ? 0 : angle;
    this.rotationDelta.set(next);
    this.result.set(null);
    void this.loadLargePreview();
  }

  onPagePickerConfirmed(target: 'crop' | 'rotate', rangeText: string): void {
    if (target === 'crop') {
      this.cropRangeText.set(rangeText);
    } else {
      this.rotateRangeText.set(rangeText);
    }
    this.pickingScopeTarget.set(null);
  }

  onFineTunePlanChange(nextPlan: PdfPagePlanEntry[]): void {
    const nextOverrides: Record<number, PdfPageRotationDelta> = { ...this.perPageOverrides() };
    for (const entry of nextPlan) {
      const scopedGlobal = this.getGlobalRotationForPage(entry.sourcePageIndex);
      if (entry.rotation !== scopedGlobal) {
        nextOverrides[entry.sourcePageIndex] = entry.rotation;
      } else {
        delete nextOverrides[entry.sourcePageIndex];
      }
    }
    this.perPageOverrides.set(nextOverrides);
    this.result.set(null);
    void this.loadLargePreview();
  }

  resetPerPageOverrides(): void {
    this.perPageOverrides.set({});
    this.result.set(null);
    void this.loadLargePreview();
  }

  setPreviewPage(pageNum: number): void {
    const doc = this.selectedFile();
    if (!doc) return;
    const clamped = Math.max(1, Math.min(doc.pageCount, pageNum));
    if (clamped === this.previewPageNumber()) return;
    this.previewPageNumber.set(clamped);
    void this.loadLargePreview();
  }

  // ── Visual Crop Box Pointer & Keyboard Interactions ──
  onCropPointerDown(event: PointerEvent, handle: CropHandleId): void {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const stageEl = this.cropStage()?.nativeElement;
    if (!stageEl) return;

    event.preventDefault();
    event.stopPropagation();

    const rect = stageEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const startX = event.clientX;
    const startY = event.clientY;
    const dims = this.previewVisualDims();
    const startPt = convertMarginsToPoints(this.margins(), this.unit(), dims.width, dims.height);
    const startPct = {
      top: (startPt.top / Math.max(1, dims.height)) * 100,
      right: (startPt.right / Math.max(1, dims.width)) * 100,
      bottom: (startPt.bottom / Math.max(1, dims.height)) * 100,
      left: (startPt.left / Math.max(1, dims.width)) * 100
    };

    const onMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const dxPct = ((ev.clientX - startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - startY) / rect.height) * 100;
      const nextPct = this.computeNextPercentsFromDelta(startPct, handle, dxPct, dyPct);
      this.applyPercentsToMargins(nextPct);
    };

    const cleanup = () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', cleanup);
        window.removeEventListener('pointercancel', cleanup);
      }
      this.dragCleanup = null;
    };

    this.dragCleanup?.();
    this.dragCleanup = cleanup;
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onMove, { passive: false });
      window.addEventListener('pointerup', cleanup);
      window.addEventListener('pointercancel', cleanup);
    }
  }

  onCropKeydown(event: KeyboardEvent, handle: CropHandleId): void {
    const stepUnit = event.shiftKey ? 10 : 1;
    let dxUnit = 0;
    let dyUnit = 0;
    if (event.key === 'ArrowLeft') dxUnit = -stepUnit;
    else if (event.key === 'ArrowRight') dxUnit = stepUnit;
    else if (event.key === 'ArrowUp') dyUnit = -stepUnit;
    else if (event.key === 'ArrowDown') dyUnit = stepUnit;
    else return;

    event.preventDefault();
    const dims = this.previewVisualDims();
    const currentUnit = this.unit();
    const dxPct = currentUnit === '%'
      ? dxUnit
      : ((dxUnit * (72 / 25.4)) / Math.max(1, dims.width)) * 100;
    const dyPct = currentUnit === '%'
      ? dyUnit
      : ((dyUnit * (72 / 25.4)) / Math.max(1, dims.height)) * 100;

    const pt = convertMarginsToPoints(this.margins(), currentUnit, dims.width, dims.height);
    const startPct = {
      top: (pt.top / Math.max(1, dims.height)) * 100,
      right: (pt.right / Math.max(1, dims.width)) * 100,
      bottom: (pt.bottom / Math.max(1, dims.height)) * 100,
      left: (pt.left / Math.max(1, dims.width)) * 100
    };
    const nextPct = this.computeNextPercentsFromDelta(startPct, handle, dxPct, dyPct);
    this.applyPercentsToMargins(nextPct);
  }

  private computeNextPercentsFromDelta(
    start: CropMargins,
    handle: CropHandleId,
    dxPct: number,
    dyPct: number
  ): CropMargins {
    let { top, right, bottom, left } = start;

    if (handle === 'body') {
      const boxW = Math.max(10, 100 - left - right);
      const boxH = Math.max(10, 100 - top - bottom);
      const nextLeft = Math.max(0, Math.min(49, Math.min(100 - boxW, left + dxPct)));
      const nextRight = Math.max(0, Math.min(49, 100 - boxW - nextLeft));
      const nextTop = Math.max(0, Math.min(49, Math.min(100 - boxH, top + dyPct)));
      const nextBottom = Math.max(0, Math.min(49, 100 - boxH - nextTop));
      return { top: nextTop, right: nextRight, bottom: nextBottom, left: nextLeft };
    }

    if (handle.includes('w')) {
      left = Math.max(0, Math.min(49, Math.min(90 - right, start.left + dxPct)));
    }
    if (handle.includes('e')) {
      right = Math.max(0, Math.min(49, Math.min(90 - left, start.right - dxPct)));
    }
    if (handle.includes('n')) {
      top = Math.max(0, Math.min(49, Math.min(90 - bottom, start.top + dyPct)));
    }
    if (handle.includes('s')) {
      bottom = Math.max(0, Math.min(49, Math.min(90 - top, start.bottom - dyPct)));
    }

    return { top, right, bottom, left };
  }

  private applyPercentsToMargins(pct: CropMargins): void {
    const activeUnit = this.unit();
    if (activeUnit === '%') {
      const r1 = (n: number) => Math.max(0, Math.round(n * 10) / 10);
      this.margins.set({
        top: r1(pct.top),
        right: r1(pct.right),
        bottom: r1(pct.bottom),
        left: r1(pct.left)
      });
    } else {
      const dims = this.previewVisualDims();
      const pt = convertMarginsToPoints(pct, '%', dims.width, dims.height);
      this.margins.set(convertPointsToMargins(pt, activeUnit, dims.width, dims.height));
    }
    this.result.set(null);
  }

  private getGlobalRotationForPage(pageNum: number): PdfPageRotationDelta {
    const rot = this.rotationDelta();
    if (rot === 0) return 0;
    const scope = this.rotateScope();
    if (scope === 'all') return rot;
    if (scope === 'odd') return pageNum % 2 === 1 ? rot : 0;
    if (scope === 'even') return pageNum % 2 === 0 ? rot : 0;
    if (scope === 'selected') return this.rotateSelectedPages().includes(pageNum) ? rot : 0;
    if (scope === 'landscape') {
      const meta = this.pageMetas()[pageNum - 1];
      return meta?.isLandscape ? rot : 0;
    }
    return 0;
  }

  private getEffectiveRotationDeltaForPage(pageNum: number): PdfPageRotationDelta {
    const overrides = this.perPageOverrides();
    if (Object.prototype.hasOwnProperty.call(overrides, pageNum)) {
      return normalizeRotationDelta(overrides[pageNum]);
    }
    return this.getGlobalRotationForPage(pageNum);
  }

  openInputPreview(): void {
    const doc = this.selectedFile();
    if (!doc) return;
    this.previewController.open(doc.bytes, doc.name);
  }

  openOutputPreview(): void {
    const res = this.result();
    if (!res) return;
    const displayName = this.filenameCheck().filename || res.outputFileName || 'cropped.pdf';
    this.previewController.open(res.bytes, displayName);
  }

  closePreview(): void {
    this.previewController.close();
  }

  backToWorkspace(): void {
    this.previewController.closeImmediate();
    this.result.set(null);
    this.hasDownloaded.set(false);
    this.operationError.set(null);
  }

  cropAgain(): void {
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

  async runCrop(): Promise<void> {
    const doc = this.selectedFile();
    if (!doc || !this.canSubmit()) return;

    this.isProcessing.set(true);
    this.progress.set(0);
    this.operationError.set(null);
    this.result.set(null);
    this.hasDownloaded.set(false);
    this.beforeThumbUrl.set(null);
    this.afterThumbUrl.set(null);

    try {
      const res = await CropService.run(doc, {
        margins: this.margins(),
        unit: this.unit(),
        cropScope: this.cropScope(),
        cropRangeExpression: this.cropRangeText(),
        rotationDelta: this.rotationDelta(),
        rotateScope: this.rotateScope(),
        rotateRangeExpression: this.rotateRangeText(),
        perPageRotationOverrides: this.perPageOverrides(),
        outputFilename: 'cropped.pdf',
        onProgress: (pct, label) => {
          this.progress.set(pct);
          if (label) this.progressLabel.set(label);
        }
      });

      this.result.set(res);
      this.outputFilenameInput.set(res.outputFileName);

      void Promise.all([
        renderPdfPagePreview(doc.bytes, 1, 320),
        renderPdfPagePreview(res.bytes, 1, 320)
      ]).then(([beforePv, afterPv]) => {
        if (this.result() !== res) return;
        if (beforePv) this.beforeThumbUrl.set(beforePv.dataUrl);
        if (afterPv) this.afterThumbUrl.set(afterPv.dataUrl);
      });
    } catch (err) {
      this.operationError.set(err instanceof Error ? err.message : 'Unable to crop PDF.');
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
      title: `Save cropped PDF to ${providerLabel}`,
      files: [{ blob: res.blob, fileName: check.filename }]
    });
  }

  handoffToTool(targetTool: 'pdf-compress' | 'pdf-split' | 'pdf-organize'): void {
    const res = this.result();
    if (!res) return;
    const name = this.filenameCheck().filename || res.outputFileName || 'cropped.pdf';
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

  private async loadLargePreview(): Promise<void> {
    const doc = this.selectedFile();
    if (!doc) return;

    this.largePreviewAbortController?.abort();
    const controller = new AbortController();
    this.largePreviewAbortController = controller;

    const pageNum = this.previewPageNumber();
    const rotDelta = this.previewAppliedRotation();
    const rendered = await renderPdfPagePreview(doc.bytes, pageNum, 720, controller.signal, rotDelta);
    if (!controller.signal.aborted && this.selectedFile()?.id === doc.id && this.previewPageNumber() === pageNum) {
      this.largePreview.set(rendered);
    }
  }

  private clearMemory(): void {
    this.dragCleanup?.();
    this.dragCleanup = null;
    this.thumbAbortController?.abort();
    this.thumbAbortController = null;
    this.largePreviewAbortController?.abort();
    this.largePreviewAbortController = null;
    this.previewController.destroy();
    this.pageThumbCache.clear();
    this.selectedFile.set(null);
    this.pageMetas.set([]);
    this.inputThumbnailUrl.set(null);
    this.largePreview.set(null);
    this.previewPageNumber.set(1);
    this.activeSection.set('crop');
    this.unit.set('mm');
    this.margins.set(createZeroCropMargins());
    this.equalMarginMm.set(10);
    this.cropScope.set('all');
    this.cropRangeText.set('1');
    this.rotationDelta.set(0);
    this.rotateScope.set('all');
    this.rotateRangeText.set('1');
    this.perPageOverrides.set({});
    this.pickingScopeTarget.set(null);
    this.result.set(null);
    this.beforeThumbUrl.set(null);
    this.afterThumbUrl.set(null);
    this.outputFilenameInput.set('cropped.pdf');
    this.hasDownloaded.set(false);
    this.fileValidationError.set(null);
    this.operationError.set(null);
    this.progress.set(0);
    this.progressLabel.set('');
  }
}
