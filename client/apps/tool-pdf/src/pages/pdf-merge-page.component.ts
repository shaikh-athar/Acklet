// apps/tool-pdf/src/pages/pdf-merge-page.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  ElementRef,
  HostListener,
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
import { PdfPointerDragSession } from '../core/pdf-drag-reorder';
import { MergeSliceInput } from '../core/merge';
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
export interface MergeFileItem extends ValidatedPdfEntry {
  thumbnailUrl: string | null;
  pagePlan: PdfPagePlanEntry[];
  pageThumbCache: Map<number, string>;
  blankScanned?: boolean;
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
        multiple [accept]="limits.acceptedFormatsAttr"
        class="pdf-hidden-input"
        (change)="onAddMoreInputChange($event)"
        aria-hidden="true"
        tabindex="-1"
      />

      <!-- 1. HERO UPLOAD VIEW -->
      @if (items().length === 0 && !result()) {
        <ts-tool-hero
          headingId="pdf-merge-hero-heading"
          [headlines]="heroHeadlines"
          [headlineIntervalMs]="activeOperation ? 0 : 4000"
          [fillViewport]="true"
          [subtext]="landing.subtext"
          [showPrivacyBadge]="false"
          [selectButtonLabel]="'Select files'"
          [selectButtonAriaLabel]="'pdf.pages.selectToMergeAria' | transloco"
          [multiple]="true"
          [acceptedFormats]="limits.acceptedFormatsAttr"
          [acceptedExtensions]="limits.acceptedExtensions"
          [acceptedMimeTypes]="limits.acceptedMimeTypes"
          [maxFileSizeBytes]="limits.maxFileSizeBytes"
          [maxFiles]="limits.maxFiles"
          [dropOverlayText]="landing.dropOverlayText"
          [popularLabel]="landing.popularLabel"
          [popularAriaLabel]="'pdf.pages.popularMergeAria' | transloco"
          [chipGroups]="landing.chipGroups"
          [chipCycleIntervalMs]="4000"
          [activeChipId]="selectedPresetId()"
          [openPickerOnChipSelect]="true"
          (presetSelected)="onPresetSelected($event)"
          (filesSelected)="onFilesAdded($event)"
          (filesRejected)="onDropRejected($event)"
        />
      } @else if (result(); as res) {
        <!-- 3. SEPARATE RESULT VIEW (Workspace hidden once merge succeeds) -->
        <section
          class="pdf-result-view-card"
          role="region"
          [attr.aria-label]="'pdf.pdfMergePage.mergedPdfResultAria' | transloco"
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
              (click)="openMergedPreview()"
              [attr.aria-label]="'pdf.pdfMergePage.previewMergedPdfAria' | transloco"
              [attr.title]="'pdf.pdfMergePage.previewMergedPdfAria' | transloco"
            >
              @if (mergedThumbnailUrl(); as thumb) {
                <img [src]="thumb" [attr.alt]="'pdf.pdfMergePage.page1OfMergedPdf' | transloco" class="result-cover-img" />
              } @else {
                <span class="file-thumb-fallback">PDF</span>
              }
            </button>

            <div class="result-heading-block">
              <h2 class="result-ready-title">{{ 'pdf.pdfMergePage.yourMergedPdfIsReady' | transloco }}</h2>
              <div class="result-stats-line">
                {{ res.totalPages }} {{ res.totalPages === 1 ? 'page' : 'pages' }} &middot; {{ formatSize(res.sizeBytes) }}
                @if (res.removedBlankCount > 0) {
                  &middot; {{ formatBlankRemoved(res.removedBlankCount) }}
                }
              </div>
            </div>
          </div>

          <div class="control-section">
            <label class="control-label" for="merged-output-filename">{{ 'pdf.pdfCompressPage.outputFileName' | transloco }}</label>
            <div class="output-filename-group" [class.is-invalid]="!!filenameError()">
              <input
                id="merged-output-filename"
                class="output-filename-input borderless-input no-focus-ring"
                type="text"
                maxlength="96"
                [value]="outputFilenameBase()"
                (input)="onOutputFilenameInput($any($event.target).value)"
                (blur)="normalizeFilenameOnBlur()"
                [placeholder]="'pdf.pdfMergePage.mergedPlaceholder' | transloco"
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
              hlmBtn variant="outline"
              (click)="openMergedPreview()"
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
              </div>
            </div>
          }

          <ts-next-step-suggestions
            [resultReady]="!!result()"
            [context]="{
              sourceToolId: 'pdf-merge',
              producedType: 'pdf',
              outputSizeBytes: res.sizeBytes,
              pageCount: res.totalPages,
              completedIntent: 'edit'
            }"
            [completionKey]="res.outputFileName + ':' + res.sizeBytes"
            [outputFile]="suggestionOutputBlob()"
            [outputFilename]="res.outputFileName"
          />
        </section>
      } @else if (pickingTarget(); as pick) {
        <!-- CUSTOM MERGE PICK PAGES GRID -->
        <app-pdf-page-editor
          [fileId]="pick.item.id"
          [fileName]="pick.item.name"
          [bytes]="pick.item.bytes"
          [pageCount]="pick.item.pageCount"
          [pagePlan]="pick.item.pagePlan"
          [thumbnailCache]="pick.item.pageThumbCache"
          [pickerMode]="true"
          [removeBlankPagesEnabled]="removeBlankPages()"
          [initialRangeText]="pick.row.pageRange"
          (rangeConfirm)="onPickPagesConfirmed(pick.row.id, $event)"
          (back)="closePagePicker()"
        />
      } @else if (editingItem(); as editDoc) {
        <!-- IN-PLACE PAGE EDITOR VIEW -->
        <app-pdf-page-editor
          [fileId]="editDoc.id"
          [fileName]="editDoc.name"
          [bytes]="editDoc.bytes"
          [pageCount]="editDoc.pageCount"
          [pagePlan]="editDoc.pagePlan"
          [thumbnailCache]="editDoc.pageThumbCache"
          [removeBlankPagesEnabled]="removeBlankPages()"
          (planChange)="onItemPagePlanChange(editDoc.id, $event)"
          (back)="closePageEditor()"
          (done)="closePageEditor()"
        />
      } @else {
        <!-- 2. MERGE WORKSPACE VIEW -->
        <section
          #workspaceCard
          class="pdf-workspace-card"
          role="region"
          [attr.aria-label]="'pdf.pdfMergePage.pdfMergeWorkspaceAria' | transloco"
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
              <h2 class="workspace-title">{{ 'pdf.pdfMergePage.mergePdfWorkspace' | transloco }}</h2>
              <span class="workspace-meta-line">
                {{ 'pdf.pdfMergePage.ofFilesMiddotInputPagesMiddot' | transloco : { v0: (items().length), v1: (limits.maxFiles), v2: (totalInputPages()), v3: (totalSizeLabel()) } }}
              </span>
            </div>

            <div class="workspace-header-actions">
              <button
                type="button"
                hlmBtn variant="outline"
                size="sm"
                [disabled]="items().length >= limits.maxFiles || isProcessing()"
                (click)="openAddMorePicker()"
              >
                <ts-icon name="file-plus" [size]="14" />
                <span>{{ 'pdf.compressPanel.addPdfs' | transloco }}</span>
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

          <!-- Mode Switch: All pages vs Custom pages -->
          <div
            class="merge-mode-switch"
            [class.is-custom]="mergeMode() === 'custom'"
            role="tablist"
            [attr.aria-label]="'pdf.pdfMergePage.mergeModeAria' | transloco"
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
              {{ 'pdf.pdfCropPage.allPages' | transloco }}
            </button>
            <button
              type="button"
              role="tab"
              class="merge-mode-btn"
              [class.is-active]="mergeMode() === 'custom'"
              [attr.aria-selected]="mergeMode() === 'custom'"
              (click)="setMergeMode('custom')"
            >
              {{ 'pdf.pdfMergePage.customPages' | transloco }}
            </button>
          </div>

          <!-- File List with Thumbnails, Order Numbers, Drag Handles & Move Up/Down -->
          <div #fileQueueList class="file-queue-list" role="list" [attr.aria-label]="'pdf.mergePanel.pdfFilesToMergeAria' | transloco">
            @for (item of items(); track item.id; let i = $index) {
              <div
                class="file-queue-row"
                role="listitem"
                [attr.data-file-row-index]="i"
                [attr.data-file-id]="item.id"
                [class.is-dragging]="draggingIndex() === i && pointerDraggingIndex() === null"
                [class.is-drag-placeholder]="pointerDraggingIndex() === i"
                [class.is-just-dropped]="recentlyDroppedFileId() === item.id"
                [class.is-drag-target]="dragOverIndex() === i && draggingIndex() !== i"
                (dragover)="onRowDragOver($event, i)"
                (drop)="onRowDrop($event, i)"
              >
                <div class="file-row-main">
                  <button
                    type="button"
                    class="drag-handle-btn"
                    [disabled]="isProcessing()"
                    (pointerdown)="onRowPointerDown($event, i)"
                    (touchstart)="onTouchReorderStart($event, i)"
                    (touchmove)="onTouchReorderMove($event)"
                    (touchend)="onTouchReorderEnd()"
                    aria-label="Drag to reorder file {{ i + 1 }}"
                    [tsTooltip]="'pdf.pdfPageEditor.dragToReorder' | transloco"
                  >
                    <ts-icon name="grip-vertical" [size]="16" />
                  </button>

                  <span class="file-index-badge" [attr.aria-label]="'Order ' + (i + 1)">{{ i + 1 }}</span>

                  <button
                    type="button"
                    class="file-thumb-btn"
                    (click)="openInputPreview(item)"
                    [attr.aria-label]="'Preview ' + item.name"
                    [attr.title]="'pdf.pdfCompressPage.clickToPreviewPdfTitle' | transloco"
                  >
                    @if (item.thumbnailUrl) {
                      <img [src]="item.thumbnailUrl" [alt]="'Page 1 of ' + item.name" class="file-thumb-img" />
                    } @else {
                      <span class="file-thumb-fallback">PDF</span>
                    }
                  </button>

                  @let editSummary = itemEditSummary(item);
                  <div class="file-row-info">
                    <div class="file-row-title-row">
                      <span class="file-row-name" [title]="item.name">{{ item.name }}</span>
                      @if (editSummary.edited) {
                        <span class="seq-syntax-tag">{{ 'pdf.pdfPageEditor.edited' | transloco }}</span>
                      }
                    </div>
                    <span class="file-row-meta">
                      {{ item.sizeLabel }} &middot; {{ editSummary.activeCount }}@if (editSummary.edited) { of {{ item.pageCount }}} {{ editSummary.activeCount === 1 && !editSummary.edited ? 'page' : 'pages' }}@if (editSummary.detailLabel) { &middot; {{ editSummary.detailLabel }} }
                    </span>
                  </div>
                </div>

                <div class="file-row-actions">
                  <button
                    type="button"
                    hlmBtn variant="ghost"
                    size="icon-sm"
                    [class.is-edited-btn]="editSummary.edited"
                    [disabled]="isProcessing()"
                    (click)="openPageEditor(item.id)"
                    [attr.aria-label]="'Edit pages for ' + item.name"
                    [tsTooltip]="editSummary.edited ? 'Edit pages (' + editSummary.activeCount + ' of ' + item.pageCount + ')' : 'Edit pages'"
                  >
                    <ts-icon name="layout-grid" [size]="15" />
                  </button>
                  <button
                    type="button"
                    hlmBtn variant="ghost"
                    size="icon-sm"
                    [disabled]="isProcessing()"
                    (click)="openInputPreview(item)"
                    [attr.aria-label]="'Preview ' + item.name"
                    [tsTooltip]="'pdf.pdfCompressPage.previewPdf' | transloco"
                  >
                    <ts-icon name="eye" [size]="15" />
                  </button>
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="icon-sm"
                    [disabled]="i === 0 || isProcessing()"
                    (click)="moveUp(i)"
                    [attr.aria-label]="'pdf.pdfMergePage.moveUpAria' | transloco"
                    [tsTooltip]="'pdf.pdfMergePage.moveUpAria' | transloco"
                  >
                    <ts-icon name="arrow-up" [size]="15" />
                  </button>
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="icon-sm"
                    [disabled]="i === items().length - 1 || isProcessing()"
                    (click)="moveDown(i)"
                    [attr.aria-label]="'pdf.pdfMergePage.moveDownAria' | transloco"
                    [tsTooltip]="'pdf.pdfMergePage.moveDownAria' | transloco"
                  >
                    <ts-icon name="arrow-down" [size]="15" />
                  </button>
                  <button
                    type="button"
                    hlmBtn variant="ghost"
                    size="icon-sm"
                    class="pdf-danger-outline-btn is-icon-only"
                    [disabled]="isProcessing()"
                    (click)="removeFile(item.id)"
                    [attr.aria-label]="'pdf.pdfCompressPage.removeFileAria' | transloco"
                    [tsTooltip]="'pdf.pdfCompressPage.removeFileAria' | transloco"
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
              [attr.aria-label]="'pdf.pdfMergePage.customPageSequenceAria' | transloco"
            >
              <div class="custom-merge-header">
                <div class="workspace-title-group">
                  <span class="control-label">{{ 'pdf.pdfMergePage.pageRangesInOutputOrder' | transloco }}</span>
                  @if (anyFileEdited()) {
                    <span class="workspace-meta-line">{{ 'pdf.pdfMergePage.pagesReferToTheEditedOrder' | transloco }}</span>
                  }
                </div>
                <div class="workspace-header-actions">
                  <button
                    type="button"
                    hlmBtn variant="outline"
                    size="sm"
                    [disabled]="isProcessing()"
                    (click)="addCustomRow()"
                  >
                    <ts-icon name="plus" [size]="14" />
                    <span>{{ 'pdf.pdfMergePage.addRange' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    hlmBtn variant="ghost"
                    size="xs"
                    (click)="showAdvancedSequence.set(!showAdvancedSequence())"
                  >
                    <ts-icon name="sliders" [size]="13" />
                    <span>{{ 'pdf.compressPanel.advanced' | transloco }}</span>
                  </button>
                </div>
              </div>

              @if (customRows().length === 0) {
                <p class="field-error-text" role="alert">{{ 'pdf.pdfMergePage.addAtLeastOnePageRange' | transloco }}</p>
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
                                <span class="custom-dropdown-meta">({{ activePageCountFor(selectedMeta.item) }}p)</span>
                              } @else {
                                <span class="custom-dropdown-name">{{ 'pdf.pdfMergePage.selectPdfFile' | transloco }}</span>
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
                                    @let fActiveCnt = activePageCountFor(f);
                                    <span class="custom-dropdown-meta">({{ fActiveCnt }} {{ fActiveCnt === 1 ? 'page' : 'pages' }})</span>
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
                          <div class="custom-range-input-row">
                            <input
                              hlmInput
                              type="text"
                              [class.is-invalid]="!!row.validation.error"
                              [value]="row.row.pageRange"
                              [disabled]="isProcessing()"
                              (input)="onCustomRowRangeInput(row.row.id, $any($event.target).value)"
                              [placeholder]="'pdf.pdfMergePage.enterPagesEG13' | transloco"
                              [attr.aria-label]="'Pages for row ' + (rIdx + 1)"
                              [attr.aria-invalid]="!!row.validation.error"
                            />
                            <button
                              type="button"
                              hlmBtn variant="outline"
                              size="sm"
                              [disabled]="isProcessing() || !getFileDisplayMeta(row.row.fileId)"
                              (click)="openPagePickerForRow(row.row.id)"
                              [attr.aria-label]="'Pick pages for row ' + (rIdx + 1)"
                              [attr.title]="'pdf.pdfMergePage.pickPagesFromThumbnailGridTitle' | transloco"
                            >
                              <ts-icon name="grid" [size]="14" />
                              <span>{{ 'pdf.pdfCropPage.pickPages' | transloco }}</span>
                            </button>
                          </div>
                          @if (row.validation.error; as rowErr) {
                            <p class="field-error-text" role="alert">{{ rowErr }}</p>
                          }
                        </div>

                        <button
                          type="button"
                          hlmBtn variant="ghost"
                          size="icon-sm"
                          class="pdf-danger-outline-btn is-icon-only"
                          [disabled]="isProcessing()"
                          (click)="removeCustomRow(row.row.id)"
                          [attr.aria-label]="'Remove range row ' + (rIdx + 1)"
                          [tsTooltip]="'pdf.pdfMergePage.removeRow' | transloco"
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
                        {{ 'pdf.pdfMergePage.sequenceExpression' | transloco }}
                      </label>
                      <span class="seq-syntax-tag">{{ 'pdf.pdfMergePage.filePages' | transloco }}</span>
                    </div>

                    <button
                      type="button"
                      class="seq-help-btn"
                      [attr.aria-expanded]="showSequenceHelp()"
                      [attr.aria-label]="'pdf.pdfMergePage.howSequenceExpressionWorksAria' | transloco"
                      [tsTooltip]="'pdf.pdfMergePage.howSequenceExpressionWorksAria' | transloco"
                      (click)="showSequenceHelp.set(!showSequenceHelp())"
                    >
                      ?
                    </button>
                  </div>

                  @if (showSequenceHelp()) {
                    <div class="seq-help-panel" role="note">
                      <div>
                        {{ 'pdf.pdfMergePage.write' | transloco }} <strong>{{ 'pdf.pdfMergePage.filenumberPages' | transloco }}</strong> {{ 'pdf.pdfMergePage.separatedByCommasTheMergedPdf' | transloco }} <code>1</code> {{ 'pdf.pdfMergePage.or' | transloco }} <code>2</code>) to pick its file automatically.
                      </div>
                      <div class="seq-help-examples">
                        <span>{{ 'pdf.pdfMergePage.example' | transloco }}</span>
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
                      hlmInput type="text"
                      [class.is-invalid]="!!advancedSequenceError()"
                      [value]="advancedSequenceText()"
                      [disabled]="isProcessing()"
                      (focus)="onSequenceFocus()"
                      (input)="onAdvancedSequenceInput($any($event.target).value)"
                      (keydown)="onSequenceKeydown($event)"
                      [placeholder]="'pdf.pdfMergePage.typeAFileNumberEG' | transloco"
                      autocomplete="off"
                    />

                    @if (sequenceSuggestionsOpen() && sequenceSuggestions().length > 0) {
                      <div class="seq-suggest-panel" role="listbox" [attr.aria-label]="'pdf.pdfMergePage.matchingPdfFilesAria' | transloco">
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
                              <span class="custom-dropdown-meta">{{ 'pdf.pdfMergePage.pages' | transloco : { v0: (sug.pageCount) } }}</span>
                            </span>
                            <span class="seq-suggest-code">{{ sug.suggestedExpression }}</span>
                          </button>
                        }
                      </div>
                    }
                  </div>

                  @if (resolvedSequenceBadges().length > 0) {
                    <div class="seq-badges-row" [attr.aria-label]="'pdf.pdfMergePage.resolvedFilesInSequenceAria' | transloco">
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
            <p class="field-error-text" role="status">{{ 'pdf.pdfMergePage.addAtLeast2PdfFiles' | transloco }}</p>
          }

          <!-- Advanced: Output options (collapsed by default) -->
          <app-pdf-output-options
            idPrefix="merge-out"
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
              [label]="isScanningBlankPages() ? (blankScanLabel() || 'Checking for blank pages...') : (progressLabel() || 'Merging PDFs...')"
            />
          }

          <footer class="workspace-footer-actions">
            <p class="output-summary-line" aria-live="polite">
              {{ outputSummaryText() }}
            </p>

            <button
              type="button"
              hlmBtn variant="default"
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

    <app-pdf-system-preview-overlay
      [preview]="previewController.activePreview()"
      [isClosing]="previewController.isClosing()"
      (closed)="closePreview()"
    />
  `,
  styles: [PDF_WORKSPACE_SHARED_STYLES]
})
export class PdfMergePageComponent implements OnInit, OnDestroy {
  readonly manifest: ToolRegistryItem = TOOL_REGISTRY['pdf-merge'];
  readonly landing = PDF_MERGE_LANDING_CONFIG;
  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'pdf-merge' ? op : null;
  })();
  readonly heroHeadlines = this.activeOperation
    ? [{ text: this.activeOperation.h1 }]
    : this.landing.headlines;
  readonly limits = PDF_TOOL_LIMITS;

  readonly openToolWithFile = output<{ toolId: PdfToolId; file: File }>();

  readonly workspaceFileInput = viewChild<ElementRef<HTMLInputElement>>('workspaceFileInput');

  private readonly cdr = inject(ChangeDetectorRef, { optional: true });
  private readonly sanitizer = inject(DomSanitizer, { optional: true });
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  private readonly toast = inject(ToastService, { optional: true });
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  readonly previewController = new PdfSystemPreviewController(this.sanitizer);

  readonly items = signal<MergeFileItem[]>([]);
  readonly editingFileId = signal<string | null>(null);
  readonly pickingRowId = signal<string | null>(null);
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
  readonly outputOptions = signal<PdfOutputMarksOptions>(createDefaultOutputMarksOptions());
  readonly removeBlankPages = signal<boolean>(false);
  readonly isScanningBlankPages = signal<boolean>(false);
  readonly blankScanProgress = signal<number>(0);
  readonly blankScanLabel = signal<string>('');

  readonly workspaceCard = viewChild<ElementRef<HTMLElement>>('workspaceCard');
  readonly fileQueueList = viewChild<ElementRef<HTMLElement>>('fileQueueList');

  readonly selectedPresetId = signal<string | null>(null);
  readonly isWorkspaceDrag = signal<boolean>(false);
  readonly draggingIndex = signal<number | null>(null);
  readonly pointerDraggingIndex = signal<number | null>(null);
  readonly dragOverIndex = signal<number | null>(null);
  readonly recentlyDroppedFileId = signal<string | null>(null);
  private touchReorderActiveIndex: number | null = null;
  private readonly rowPointerDrag = new PdfPointerDragSession();
  private rowDropSettleTimer: ReturnType<typeof setTimeout> | null = null;

  readonly isProcessing = signal<boolean>(false);
  readonly progress = signal<number>(0);
  readonly progressLabel = signal<string>('');
  readonly validationError = signal<string | null>(null);
  readonly operationError = signal<string | null>(null);

  constructor() {
    let prevVal: string | null = null;
    effect(() => {
      const msg = this.validationError();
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

  readonly result = signal<MergeServiceResult | null>(null);
  readonly suggestionOutputBlob = computed(() => {
    const r = this.result();
    return r ? new Blob([new Uint8Array(r.bytes)], { type: 'application/pdf' }) : null;
  });
  readonly mergedThumbnailUrl = signal<string | null>(null);
  readonly outputFilenameInput = signal<string>('merged.pdf');
  readonly hasDownloaded = signal<boolean>(false);

  readonly lastPreviewedTarget = this.previewController.activePreview;
  readonly isClosingPreview = this.previewController.isClosing;
  private customPanelCloseTimer: ReturnType<typeof setTimeout> | null = null;
  private thumbAbortController: AbortController | null = null;
  private blankScanAbortController: AbortController | null = null;

  readonly remainingCapacity = computed(() =>
    Math.max(0, this.limits.maxFiles - this.items().length)
  );

  readonly pickingTarget = computed<{ row: CustomMergeRow; item: MergeFileItem } | null>(() => {
    const rowId = this.pickingRowId();
    if (!rowId) return null;
    const row = this.customRows().find(r => r.id === rowId);
    if (!row) return null;
    const item = this.items().find(f => f.id === row.fileId);
    if (!item) return null;
    return { row, item };
  });

  readonly editingItem = computed<MergeFileItem | null>(() => {
    const id = this.editingFileId();
    if (!id) return null;
    return this.items().find(item => item.id === id) ?? null;
  });

  readonly blankCountEstimate = computed<number | null>(() => {
    if (!this.removeBlankPages()) return null;
    const list = this.items();
    if (list.length === 0 || list.some(item => !item.blankScanned)) return null;
    return list.reduce(
      (sum, item) => sum + countBlankExcludedPages(item.pagePlan, true),
      0
    );
  });

  readonly effectiveItems = computed(() =>
    this.items().map(item => ({
      ...item,
      pageCount: getActivePageCount(item.pageCount, item.pagePlan, this.removeBlankPages())
    }))
  );

  readonly anyFileEdited = computed(() =>
    this.items().some(item => hasPagePlanEdits(item.pageCount, item.pagePlan))
  );

  readonly totalInputPages = computed(() =>
    this.items().reduce(
      (sum, item) => sum + getActivePageCount(item.pageCount, item.pagePlan, this.removeBlankPages()),
      0
    )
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
      const effectivePages = getActivePageCount(
        target.item.pageCount,
        target.item.pagePlan,
        this.removeBlankPages()
      );
      const validation = expandCustomPageRange(
        row.pageRange,
        effectivePages,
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
    const blankEst = this.blankCountEstimate();
    const blankSuffix =
      this.removeBlankPages() && blankEst !== null && blankEst > 0
        ? ` · ${formatBlankRemovalEstimate(blankEst)}`
        : '';

    if (this.mergeMode() === 'custom') {
      const stats = this.customOutputStats();
      if (!stats.valid) {
        return 'Output: fix invalid ranges above to preview page count.';
      }
      const pLabel = stats.pageCount === 1 ? 'page' : 'pages';
      const fLabel = stats.fileCount === 1 ? 'file' : 'files';
      return `Output: ${stats.pageCount} ${pLabel} from ${stats.fileCount} ${fLabel}${blankSuffix}`;
    }

    const pCount = this.totalInputPages();
    const fCount = this.items().length;
    return `Output: ${pCount} ${pCount === 1 ? 'page' : 'pages'} from ${fCount} ${fCount === 1 ? 'file' : 'files'}${blankSuffix}`;
  });

  readonly canMerge = computed(() => {
    if (this.isProcessing() || this.isScanningBlankPages()) return false;
    if (this.effectiveItems().some(item => item.pageCount <= 0)) return false;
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
    resolveSequenceBadgeTokens(this.advancedSequenceText(), this.effectiveItems())
  );

  readonly sequenceSuggestions = computed(() =>
    getSequenceSuggestions(this.advancedSequenceText(), this.effectiveItems())
  );

  readonly recommendedSequenceExample = computed(() => {
    const list = this.effectiveItems();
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
    this.openFileDropdownRowId.set(null);
    this.sequenceSuggestionsOpen.set(false);
    this.activeSuggestionIndex.set(-1);
  }

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'pdf-merge') {
      this.applyOperationPrefill(this.activeOperation.prefill);
    }
    this.consumeTransferredFiles();
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (prefill['mergeMode'] === 'all' || prefill['mergeMode'] === 'custom') {
      this.mergeMode.set(prefill['mergeMode']);
    }
  }

  consumeTransferredFiles(): void {
    const files = this.fileTransfer?.consumePendingFiles() ?? [];
    if (files.length > 0) {
      void this.onFilesAdded(files);
    }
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

  formatBlankRemoved(count: number): string {
    return formatBlankRemovedNotice(count);
  }

  onRemoveBlankPagesChange(enabled: boolean): void {
    this.removeBlankPages.set(enabled);
    this.result.set(null);
    this.operationError.set(null);
    if (enabled) {
      void this.scanPendingBlankPages();
    } else {
      this.blankScanAbortController?.abort();
      this.blankScanAbortController = null;
      this.isScanningBlankPages.set(false);
    }
  }

  private async scanPendingBlankPages(): Promise<void> {
    const pending = this.items().filter(item => !item.blankScanned);
    if (pending.length === 0) return;

    this.blankScanAbortController?.abort();
    const controller = new AbortController();
    this.blankScanAbortController = controller;

    this.isScanningBlankPages.set(true);
    this.blankScanProgress.set(0);
    this.blankScanLabel.set('Scanning pages for blanks...');

    try {
      for (let i = 0; i < pending.length; i++) {
        const target = pending[i];
        if (controller.signal.aborted) return;

        const detection = await detectBlankPages(target.bytes, {
          signal: controller.signal,
          onProgress: (checked, total) => {
            if (controller.signal.aborted) return;
            const fileShare = total > 0 ? checked / total : 1;
            const pct = Math.round(((i + fileShare) / pending.length) * 100);
            this.blankScanProgress.set(pct);
            this.blankScanLabel.set(`Scanning ${target.name} (${checked}/${total})...`);
          }
        });

        if (controller.signal.aborted) return;

        this.items.update(list =>
          list.map(item =>
            item.id === target.id
              ? {
                  ...item,
                  blankScanned: true,
                  pagePlan: applyBlankDetectionToPagePlan(item.pagePlan, detection.blankPageNumbers)
                }
              : item
          )
        );
      }
      this.syncAdvancedFromRows(this.customRows());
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

  activePageCountFor(item: MergeFileItem): number {
    return getActivePageCount(item.pageCount, item.pagePlan, this.removeBlankPages());
  }

  itemHasEdits(item: MergeFileItem): boolean {
    return hasPagePlanEdits(item.pageCount, item.pagePlan);
  }

  itemEditSummary(item: MergeFileItem): PdfPageEditSummary {
    return getPagePlanEditSummary(item.pageCount, item.pagePlan, this.removeBlankPages());
  }

  openPageEditor(fileId: string): void {
    this.openFileDropdownRowId.set(null);
    this.sequenceSuggestionsOpen.set(false);
    this.pickingRowId.set(null);
    this.editingFileId.set(fileId);
  }

  closePageEditor(): void {
    this.editingFileId.set(null);
  }

  openPagePickerForRow(rowId: string): void {
    this.openFileDropdownRowId.set(null);
    this.sequenceSuggestionsOpen.set(false);
    this.editingFileId.set(null);
    this.pickingRowId.set(rowId);
  }

  closePagePicker(): void {
    this.pickingRowId.set(null);
  }

  onPickPagesConfirmed(rowId: string, rangeText: string): void {
    if (rangeText) {
      this.onCustomRowRangeInput(rowId, rangeText);
    }
    this.pickingRowId.set(null);
  }

  onItemPagePlanChange(fileId: string, nextPlan: PdfPagePlanEntry[]): void {
    this.items.update(list =>
      list.map(item => (item.id === fileId ? { ...item, pagePlan: nextPlan } : item))
    );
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
          pageRange: `1-${this.activePageCountFor(first)}`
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
        thumbnailUrl: null,
        pagePlan: createDefaultPagePlan(entry.pageCount),
        pageThumbCache: new Map<number, string>()
      }));
      this.items.update(curr => [...curr, ...newItems]);

      // Ensure custom mode has an initial row if user adds files while in custom mode
      if (this.mergeMode() === 'custom' && this.customRows().length === 0) {
        const first = this.items()[0];
        const seed = [{ id: this.createRowId(), fileId: first.id, pageRange: `1-${this.activePageCountFor(first)}` }];
        this.customRows.set(seed);
      }
      this.syncAdvancedFromRows(this.customRows());

      void this.populateInputThumbnails(newItems);
      if (this.removeBlankPages()) {
        void this.scanPendingBlankPages();
      }
    }
  }

  onDropRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.validationError.set(rejected[0].message);
    }
  }

  // ── Task 3: Ordering (Pointer FLIP Drag, Drag Fallback, Touch, Move Up / Down) ──
  onRowPointerDown(event: PointerEvent, index: number): void {
    if (this.isProcessing() || this.items().length <= 1) return;
    const listEl = this.fileQueueList()?.nativeElement;
    const hostEl = this.workspaceCard()?.nativeElement ?? listEl;
    this.rowPointerDrag.start({
      event,
      index,
      container: listEl,
      overlayHost: hostEl,
      itemSelector: '.file-queue-row',
      keyAttribute: 'data-file-id',
      tiltDegrees: 0.5,
      onMove: (fromIdx, toIdx) => {
        this.reorderItem(fromIdx, toIdx);
        this.cdr?.detectChanges();
      },
      onActiveIndexChange: activeIdx => {
        this.pointerDraggingIndex.set(activeIdx);
        this.draggingIndex.set(activeIdx);
        this.dragOverIndex.set(activeIdx);
      },
      onSettled: fileId => {
        if (fileId) {
          this.triggerRowDropSettle(fileId);
        }
      }
    });
  }

  private triggerRowDropSettle(fileId: string): void {
    if (this.rowDropSettleTimer) {
      clearTimeout(this.rowDropSettleTimer);
    }
    this.recentlyDroppedFileId.set(null);
    queueMicrotask(() => {
      this.recentlyDroppedFileId.set(fileId);
    });
    this.rowDropSettleTimer = setTimeout(() => {
      this.recentlyDroppedFileId.set(null);
      this.rowDropSettleTimer = null;
    }, 380);
  }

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
    const movedId = fromIndex !== null ? this.items()[fromIndex]?.id ?? null : null;
    this.onRowDragEnd();
    if (fromIndex !== null && fromIndex !== targetIndex) {
      this.reorderItem(fromIndex, targetIndex);
      if (movedId) {
        this.triggerRowDropSettle(movedId);
      }
    }
  }

  onRowDragEnd(): void {
    this.draggingIndex.set(null);
    this.pointerDraggingIndex.set(null);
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
    const movedId = this.items()[index]?.id;
    this.reorderItem(index, index - 1);
    if (movedId) this.triggerRowDropSettle(movedId);
  }

  moveDown(index: number): void {
    if (index < 0 || index >= this.items().length - 1) return;
    const movedId = this.items()[index]?.id;
    this.reorderItem(index, index + 1);
    if (movedId) this.triggerRowDropSettle(movedId);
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
        pageRange: `1-${this.activePageCountFor(defaultFile)}`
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
    const effItems = this.effectiveItems();
    const hasSuggestions = getSequenceSuggestions(expr, effItems).length > 0;
    this.sequenceSuggestionsOpen.set(hasSuggestions);
    this.activeSuggestionIndex.set(hasSuggestions ? 0 : -1);

    const parsed = parseCustomSequence(expr, effItems);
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

  // ── Task 2 & Task 6: In-Place System PDF Viewer Preview (Input & Merged Output) ──
  openInputPreview(item: MergeFileItem): void {
    this.previewController.open(item.bytes, item.name);
  }

  openMergedPreview(): void {
    const res = this.result();
    if (!res) return;
    const displayName = this.filenameCheck().filename || res.outputFileName || 'merged.pdf';
    this.previewController.open(res.bytes, displayName);
  }

  closePreview(): void {
    this.previewController.close();
  }

  backToWorkspace(): void {
    this.previewController.closeImmediate();
    this.result.set(null);
    this.mergedThumbnailUrl.set(null);
    this.hasDownloaded.set(false);
    this.operationError.set(null);
  }

  // ── Execute Merge & Task 5 Separate Result View ──
  async runMerge(): Promise<void> {
    if (!this.canMerge()) return;

    this.isProcessing.set(true);
    this.progress.set(0);
    this.operationError.set(null);

    try {
      if (this.removeBlankPages() && this.items().some(i => !i.blankScanned)) {
        await this.scanPendingBlankPages();
      }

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
        outputMarks: this.outputOptions(),
        removeBlankPages: this.removeBlankPages(),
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

  async saveResultToCloud(provider: 'dropbox' | 'google'): Promise<void> {
    const cloud = provider === 'google' ? this.cloudGoogleDrive : this.cloudDropbox;
    const providerLabel = provider === 'google' ? 'Google Drive' : 'Dropbox';
    const res = this.result();
    const check = this.filenameCheck();
    if (!res || !check.filename || !cloud) return;
    await cloud.openExportModal({
      title: `Save merged PDF to ${providerLabel}`,
      files: [{ blob: res.blob, fileName: check.filename }]
    });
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
    if (this.rowDropSettleTimer) {
      clearTimeout(this.rowDropSettleTimer);
      this.rowDropSettleTimer = null;
    }
    this.rowPointerDrag.destroy();
    this.pointerDraggingIndex.set(null);
    this.recentlyDroppedFileId.set(null);
    this.thumbAbortController?.abort();
    this.thumbAbortController = null;
    this.blankScanAbortController?.abort();
    this.blankScanAbortController = null;
    this.isScanningBlankPages.set(false);
    this.blankScanProgress.set(0);
    this.blankScanLabel.set('');
    this.removeBlankPages.set(false);
    if (this.customPanelCloseTimer) {
      clearTimeout(this.customPanelCloseTimer);
      this.customPanelCloseTimer = null;
    }
    this.isClosingCustomPanel.set(false);
    this.previewController.destroy();
    this.openFileDropdownRowId.set(null);
    this.sequenceSuggestionsOpen.set(false);
    this.activeSuggestionIndex.set(-1);
    this.showSequenceHelp.set(false);
    this.editingFileId.set(null);
    this.pickingRowId.set(null);
    for (const item of this.items()) {
      item.pageThumbCache.clear();
    }
    this.items.set([]);
    this.customRows.set([]);
    this.advancedSequenceText.set('');
    this.advancedSequenceError.set(null);
    this.showAdvancedSequence.set(false);
    this.outputOptions.set(createDefaultOutputMarksOptions());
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
