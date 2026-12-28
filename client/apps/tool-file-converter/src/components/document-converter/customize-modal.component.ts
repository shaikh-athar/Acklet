// apps/tool-file-converter/src/components/document-converter/customize-modal.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  computed,
  signal,
  effect,
  ElementRef,
  ViewChild,
  HostListener,
  AfterViewInit,
  OnDestroy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TsIconComponent } from '@acklet/tool-shell';
import { FileJobItem, ConversionOptions } from '../../converter.models';
import { DOCUMENT_CONVERTER_CONFIG } from '../../converter.config';

import { TranslocoPipe } from '@jsverse/transloco';
interface QualityPreset {
  label: string;
  value: number;
}

const QUALITY_PRESETS: QualityPreset[] = [
  { label: 'Smallest 65%', value: 65 },
  { label: 'Balanced 85%', value: 85 },
  { label: 'Best 95%', value: 95 }
];

const DOCUMENT_TARGETS = new Set(['docx', 'odt', 'rtf', 'html', 'md']);
const IMAGE_TARGETS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'avif', 'tiff', 'gif']);
const SPREADSHEET_TARGETS = new Set(['xlsx', 'xls', 'ods', 'csv', 'tsv']);
const MULTI_SHEET_SOURCES = new Set(['xlsx', 'xls', 'ods']);
const DELIMITED_TARGETS = new Set(['csv', 'tsv']);
const DATA_TARGETS = new Set(['json', 'yaml', 'yml', 'xml', 'geojson']);

const VCF_FIELD_OPTIONS: Array<{ id: string; label: string }> = [
  { id: '', label: 'Auto / Skip' },
  { id: 'fullName', label: 'Full Name (FN)' },
  { id: 'firstName', label: 'First Name' },
  { id: 'lastName', label: 'Last Name' },
  { id: 'middleName', label: 'Middle Name' },
  { id: 'email', label: 'Email Address' },
  { id: 'phone', label: 'Phone' },
  { id: 'mobilePhone', label: 'Mobile Phone' },
  { id: 'workPhone', label: 'Work Phone' },
  { id: 'homePhone', label: 'Home Phone' },
  { id: 'organization', label: 'Company / Organization' },
  { id: 'department', label: 'Department' },
  { id: 'jobTitle', label: 'Job Title / Role' },
  { id: 'street', label: 'Street Address' },
  { id: 'city', label: 'City' },
  { id: 'state', label: 'State / Province' },
  { id: 'postalCode', label: 'Postal / ZIP Code' },
  { id: 'country', label: 'Country' },
  { id: 'website', label: 'Website / URL' },
  { id: 'birthday', label: 'Birthday' },
  { id: 'notes', label: 'Notes' }
];

@Component({
  selector: 'app-customize-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (isOpen() || isAnimatingOut()) {
      <div
        class="customize-modal-backdrop"
        [class.is-open]="isOpen() && !isAnimatingOut()"
        [class.is-closing]="isAnimatingOut()"
        (click)="onBackdropClick($event)"
        role="presentation"
      >
        <div
          #dialogRef
          class="customize-modal-dialog"
          [class.is-open]="isOpen() && !isAnimatingOut()"
          [class.is-closing]="isAnimatingOut()"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customize-modal-title"
          (click)="$event.stopPropagation()"
          (keydown)="onDialogKeydown($event)"
          tabindex="-1"
        >
          <!-- Header -->
          <header class="modal-header">
            <div class="modal-title-row">
              <div class="modal-format-icon" [ngClass]="getFormatColorClass()" aria-hidden="true">
                <ts-icon [name]="getHeaderIconName()" [size]="20" />
              </div>
              <div class="modal-title-group">
                <h2 id="customize-modal-title" class="modal-title" [title]="file().originalFileName">
                  {{ 'file-converter.customizeModal.customize' | transloco : { v0: (file().originalFileName) } }}
                </h2>
                <div class="trajectory-badge font-mono">
                  <span class="badge-pill source">{{ (file().sourceFormat || 'FILE') | uppercase }}</span>
                  <span class="badge-arrow">{{ 'file-converter.fileConverter.rarr' | transloco }}</span>
                  <span class="badge-pill target">{{ currentTarget() | uppercase }}</span>
                </div>
              </div>
            </div>
            <button
              #closeBtnRef
              type="button"
              class="modal-close-btn"
              (click)="onCloseClick()"
              [attr.aria-label]="'file-converter.conversionSettings.closeDialogAria' | transloco"
              [attr.title]="'common.actions.close' | transloco"
            >
              <ts-icon name="x" [size]="14" />
            </button>
          </header>

          <!-- Scrollable Body with Clean Compact Single-Line Controls -->
          <div class="modal-body">

            <!-- SECTION: LAYOUT FIDELITY (Document Targets) -->
            @if (showLayoutSection()) {
              <div class="compact-section" id="section-fidelity">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.layoutFidelity' | transloco }}</label>
                  <span class="compact-section-desc">{{ 'file-converter.customizeModal.documentPreservationMode' | transloco }}</span>
                </div>
                <div class="mode-segmented-control" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.layoutFidelityAria' | transloco">
                  @for (opt of fidelityOptions; track opt.id) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().fidelity || 'balanced') === opt.id"
                      (click)="updateOption('fidelity', opt.id)"
                      [title]="opt.helperText"
                    >
                      {{ opt.label }}
                    </button>
                  }
                </div>
              </div>
            }

            <!-- SECTION: OPTIONS (Keep images & OCR) -->
            @if (showImagesSection() || showOcrSection()) {
              <div class="compact-section" id="section-options">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.options' | transloco }}</label>
                </div>
                <div class="compact-checkboxes-stack">
                  @if (showImagesSection()) {
                    <label class="compact-checkbox-row">
                      <input
                        type="checkbox"
                        class="compact-checkbox"
                        [checked]="localOptions().keepImages ?? true"
                        (change)="updateOption('keepImages', $any($event.target).checked)"
                      />
                      <div class="checkbox-label-group">
                        <span class="checkbox-title">{{ 'file-converter.customizeModal.keepEmbeddedImages' | transloco }}</span>
                        <span class="checkbox-hint">{{ 'file-converter.customizeModal.extractAndPreserveHighResolutionGraphics' | transloco }}</span>
                      </div>
                    </label>
                  }

                  @if (showOcrSection()) {
                    <label class="compact-checkbox-row">
                      <input
                        type="checkbox"
                        class="compact-checkbox"
                        [checked]="localOptions().ocr ?? true"
                        (change)="updateOption('ocr', $any($event.target).checked)"
                      />
                      <div class="checkbox-label-group">
                        <span class="checkbox-title">{{ 'file-converter.customizeModal.ocrForScannedPages' | transloco }}</span>
                        <span class="checkbox-hint">{{ 'file-converter.customizeModal.recognizeSelectableTextFromScannedPaper' | transloco }}</span>
                      </div>
                    </label>
                  }
                </div>
              </div>
            }

            <!-- SECTION: PAGE RANGE -->
            @if (showPagesSection()) {
              <div class="compact-section" id="section-pages">
                <div class="compact-section-header">
                  <label class="compact-section-label" for="modalPageRangeInput">{{ 'file-converter.customizeModal.pageRange' | transloco }}</label>
                  <span class="compact-section-desc">{{ 'file-converter.customizeModal.leaveBlankForAllPages' | transloco }}</span>
                </div>
                <div class="page-range-input-wrap">
                  <input
                    id="modalPageRangeInput"
                    type="text"
                    class="compact-text-input font-mono"
                    placeholder="e.g. 1-5, 8, 11-14"
                    [value]="localOptions().pageRange || ''"
                    (input)="onPageRangeInput($any($event.target).value)"
                    [attr.aria-label]="'file-converter.customizeModal.pageRangeSelectionAria' | transloco"
                  />
                  @if (pageRangeError()) {
                    <span class="field-error-msg font-mono">{{ pageRangeError() }}</span>
                  }
                </div>
              </div>
            }

            <!-- SECTION: WORKSHEETS (Multi-sheet XLSX, XLS, ODS sources) -->
            @if (showSheetsSection()) {
              <div class="compact-section" id="section-sheets">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.worksheetSelection' | transloco }}</label>
                  @if (detectedSheets().length > 0) {
                    <span class="compact-section-desc">{{ (detectedSheets().length === 1 ? 'file-converter.customizeModal.sheetsDetectedOne' : 'file-converter.customizeModal.sheetsDetectedMany') | transloco : { count: detectedSheets().length } }}</span>
                  }
                </div>
                <div class="mode-segmented-control" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.worksheetSelectionAria' | transloco">
                  @for (sheet of [{ id: 'all', label: 'file-converter.customizeModal.allSheets' }, { id: 'first', label: 'file-converter.customizeModal.firstSheet' }, { id: 'active', label: 'file-converter.customizeModal.activeSheet' }]; track sheet.id) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().sheetSelection || 'all') === sheet.id"
                      (click)="updateOption('sheetSelection', sheet.id)"
                    >
                      {{ sheet.label | transloco }}
                    </button>
                  }
                </div>
                @if (detectedSheets().length > 1) {
                  <div class="sheet-chip-list" [attr.aria-label]="'file-converter.customizeModal.detectedWorksheetsAria' | transloco">
                    @for (s of detectedSheets(); track s.index) {
                      <button
                        type="button"
                        class="sheet-chip-btn"
                        [class.is-selected]="isSpecificSheetSelected(s.name)"
                        (click)="toggleSpecificSheet(s.name)"
                        [title]="s.name + ' (' + s.rowCount + ' rows)'"
                      >
                        <span class="sheet-chip-name">{{ s.name }}</span>
                        <span class="sheet-chip-meta font-mono">{{ s.rowCount }}r</span>
                      </button>
                    }
                  </div>
                }
                @if (showMultiSheetDelimitedNotice()) {
                  <div class="multi-sheet-mode-wrap">
                    <div class="compact-section-header">
                      <label class="compact-section-label">{{ 'file-converter.customizeModal.multiSheetExport' | transloco : { fmt: (currentTarget() | uppercase) } }}</label>
                      <span class="compact-section-desc">{{ ((localOptions().multiSheetMode || 'zip') === 'zip' ? 'file-converter.customizeModal.exportsEachSheetAsIts' : 'file-converter.customizeModal.exportsOnlyTheFirstSelected') | transloco }}</span>
                    </div>
                    <div class="mode-segmented-control" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.multiSheetExportModeAria' | transloco">
                      @for (m of [{ id: 'zip', label: 'file-converter.customizeModal.allSheetsZip' }, { id: 'single', label: 'file-converter.customizeModal.singleSheetOnly' }]; track m.id) {
                        <button
                          type="button"
                          class="mode-segment-btn"
                          [class.is-active]="(localOptions().multiSheetMode || 'zip') === m.id"
                          (click)="updateOption('multiSheetMode', m.id)"
                        >
                          {{ m.label | transloco }}
                        </button>
                      }
                    </div>
                  </div>
                }
              </div>
            }

            <!-- SECTION: CSV/TSV SECURITY & FORMULA GUARD -->
            @if (showDelimitedSafetySection()) {
              <div class="compact-section" id="section-delimited-safety">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.delimitedSafety' | transloco }}</label>
                </div>
                <div class="compact-checkboxes-stack">
                  <label class="compact-checkbox-row">
                    <input
                      type="checkbox"
                      class="compact-checkbox"
                      [checked]="localOptions().sanitizeFormulas ?? true"
                      (change)="updateOption('sanitizeFormulas', $any($event.target).checked)"
                    />
                    <div class="checkbox-label-group">
                      <span class="checkbox-title">{{ 'file-converter.customizeModal.protectAgainstCsvFormulaInjection' | transloco }}</span>
                      <span class="checkbox-hint">{{ 'file-converter.customizeModal.formulaGuardHint' | transloco }}</span>
                    </div>
                  </label>
                </div>
              </div>
            }

            <!-- SECTION: PAGE FIT & ORIENTATION (Spreadsheets -> PDF) -->
            @if (showPageFitSection()) {
              <div class="compact-section" id="section-pagefit">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.pageFitAmpOrientation' | transloco }}</label>
                  <span class="compact-section-desc">{{ 'file-converter.customizeModal.pdfTableScalingAmpPageLayout' | transloco }}</span>
                </div>
                <div class="mode-segmented-control" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.pageFitAria' | transloco">
                  @for (fit of [{ id: 'auto', label: 'file-converter.customizeModal.fitAuto' }, { id: 'fitWidth', label: 'file-converter.customizeModal.fitWidth' }, { id: 'onePage', label: 'file-converter.customizeModal.fitCompact' }, { id: 'actual', label: 'file-converter.customizeModal.fitActual' }]; track fit.id) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().pageFit || 'auto') === fit.id"
                      (click)="updateOption('pageFit', fit.id)"
                    >
                      {{ fit.label | transloco }}
                    </button>
                  }
                </div>
                <div class="mode-segmented-control" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.pageOrientationAria' | transloco" style="margin-top: 6px;">
                  @for (orient of [{ id: 'auto', label: 'file-converter.customizeModal.orientAuto' }, { id: 'portrait', label: 'file-converter.customizeModal.orientPortrait' }, { id: 'landscape', label: 'file-converter.customizeModal.orientLandscape' }]; track orient.id) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().orientation || 'auto') === orient.id"
                      (click)="updateOption('orientation', orient.id)"
                    >
                      {{ orient.label | transloco }}
                    </button>
                  }
                </div>
              </div>
            }

            <!-- SECTION: CSV -> VCF CONTACT MAPPING -->
            @if (showVcfMappingSection()) {
              <div class="compact-section" id="section-vcf-mapping">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.vcardFormatAmpColumnMapping' | transloco }}</label>
                  <span class="compact-section-desc">{{ 'file-converter.customizeModal.mapCsvColumnsToContactFields' | transloco }}</span>
                </div>
                <div class="mode-segmented-control font-mono" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.vcardVersionAria' | transloco">
                  @for (ver of [{ id: '3.0', label: 'vCard 3.0' }, { id: '4.0', label: 'vCard 4.0' }]; track ver.id) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().vcardVersion || '3.0') === ver.id"
                      (click)="updateOption('vcardVersion', ver.id)"
                    >
                      {{ ver.label }}
                    </button>
                  }
                </div>
                @if (detectedCsvHeaders().length > 0) {
                  <div class="vcf-mapping-grid">
                    @for (header of detectedCsvHeaders(); track header) {
                      <div class="vcf-mapping-row">
                        <span class="vcf-source-col font-mono" [title]="header">{{ header }}</span>
                        <select
                          class="vcf-target-select"
                          [attr.aria-label]="'Map column ' + header"
                          [value]="getMappedVcfField(header)"
                          (change)="updateColumnMapping(header, $any($event.target).value)"
                        >
                          @for (opt of vcfFieldOptions; track opt.id) {
                            <option [value]="opt.id">{{ opt.label }}</option>
                          }
                        </select>
                      </div>
                    }
                  </div>
                } @else {
                  <p class="checkbox-hint">{{ 'file-converter.customizeModal.contactColumnsNameEmailPhoneCompany' | transloco }}</p>
                }
              </div>
            }

            <!-- SECTION: DATA FLATTENING (JSON, YAML, XML to CSV) -->
            @if (showFlattenSection()) {
              <div class="compact-section" id="section-flatten">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.dataStructure' | transloco }}</label>
                </div>
                <div class="compact-checkboxes-stack">
                  <label class="compact-checkbox-row">
                    <input
                      type="checkbox"
                      class="compact-checkbox"
                      [checked]="localOptions().flatten ?? true"
                      (change)="updateOption('flatten', $any($event.target).checked)"
                    />
                    <div class="checkbox-label-group">
                      <span class="checkbox-title">{{ 'file-converter.customizeModal.flattenNestedFields' | transloco }}</span>
                      <span class="checkbox-hint">{{ 'file-converter.customizeModal.nestedFieldsBecomeSeparateColumnsIn' | transloco }}</span>
                    </div>
                  </label>
                </div>
              </div>
            }

            <!-- SECTION: AUDIO BITRATE -->
            @if (showAudioSection()) {
              <div class="compact-section" id="section-audio">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.audioBitrate' | transloco }}</label>
                </div>
                <div class="mode-segmented-control font-mono" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.audioBitrateAria' | transloco">
                  @for (rate of [{ id: '128', label: '128 kbps' }, { id: '192', label: '192 kbps' }, { id: '320', label: '320 kbps' }]; track rate.id) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().audioBitrate || '192') === rate.id"
                      (click)="updateOption('audioBitrate', rate.id)"
                    >
                      {{ rate.label }}
                    </button>
                  }
                </div>
              </div>
            }

            <!-- SECTION: VIDEO RESOLUTION -->
            @if (showVideoSection()) {
              <div class="compact-section" id="section-video">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.videoResolution' | transloco }}</label>
                </div>
                <div class="mode-segmented-control font-mono" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.videoResolutionAria' | transloco">
                  @for (res of [{ id: '720p', label: '720p HD' }, { id: '1080p', label: '1080p FHD' }]; track res.id) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().videoResolution || '1080p') === res.id"
                      (click)="updateOption('videoResolution', res.id)"
                    >
                      {{ res.label }}
                    </button>
                  }
                </div>
              </div>
            }

            <!-- SECTION: FORMAT INDENTATION (Data files: JSON, YAML, XML) -->
            @if (showFormatSection()) {
              <div class="compact-section" id="section-indent">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.formatIndentation' | transloco }}</label>
                </div>
                <div class="mode-segmented-control" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.formatIndentationAria' | transloco">
                  @for (indent of [{ id: '2', label: '2 Spaces' }, { id: '4', label: '4 Spaces' }, { id: 'compact', label: 'Minified' }]; track indent.id) {
                    <button
                      type="button"
                      class="mode-segment-btn font-mono"
                      [class.is-active]="(localOptions().indentation || '2') === indent.id"
                      (click)="updateOption('indentation', indent.id)"
                    >
                      {{ indent.label }}
                    </button>
                  }
                </div>
              </div>
            }

            <!-- SECTION: RESOLUTION DPI (PDF to images) -->
            @if (showDpiSection()) {
              <div class="compact-section" id="section-dpi">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.imageResolutionDpi' | transloco }}</label>
                </div>
                <div class="mode-segmented-control font-mono" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.resolutionDpiAria' | transloco">
                  @for (dpiVal of [150, 200, 300]; track dpiVal) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().dpi || 200) === dpiVal"
                      (click)="updateOption('dpi', dpiVal)"
                    >
                      {{ dpiVal }} DPI
                    </button>
                  }
                </div>
              </div>
            }

            <!-- SECTION: QUALITY (Lossy images: JPG, WebP) -->
            @if (showQualitySection()) {
              <div class="compact-section" id="section-quality">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.imageQuality' | transloco }}</label>
                  <span class="selected-quality-badge font-mono">{{ currentQuality() }}%</span>
                </div>
                <div class="slider-wrapper">
                  <input
                    type="range"
                    min="10"
                    max="100"
                    step="1"
                    [value]="currentQuality()"
                    (input)="onQualitySliderChange($any($event.target).value)"
                    class="quality-slider"
                    [attr.aria-label]="'file-converter.customizeModal.qualityLevelAria' | transloco"
                  />
                </div>
                <div class="preset-pill-group">
                  @for (p of qualityPresets; track p.value) {
                    <button
                      type="button"
                      class="preset-pill-btn font-mono"
                      [class.is-active]="currentQuality() === p.value"
                      (click)="updateOption('quality', p.value)"
                    >
                      {{ p.label }}
                    </button>
                  }
                </div>
              </div>
            }

            <!-- SECTION: RESIZE (Image outputs) -->
            @if (showResizeSection()) {
              <div class="compact-section" id="section-resize">
                <div class="compact-section-header">
                  <label class="compact-section-label">{{ 'file-converter.customizeModal.resize' | transloco }}</label>
                </div>
                <div class="mode-segmented-control" role="radiogroup" [attr.aria-label]="'file-converter.customizeModal.resizeModeAria' | transloco">
                  @for (m of [{ id: 'none', label: 'Original' }, { id: 'maxWidth', label: 'Max 1920px' }, { id: 'maxHeight', label: 'Max 1080px' }, { id: 'custom', label: 'Custom' }]; track m.id) {
                    <button
                      type="button"
                      class="mode-segment-btn"
                      [class.is-active]="(localOptions().resizeMode || 'none') === m.id"
                      (click)="updateOption('resizeMode', m.id)"
                    >
                      {{ m.label }}
                    </button>
                  }
                </div>
                @if (localOptions().resizeMode === 'custom') {
                  <div class="custom-dims-row">
                    <div class="dim-input-wrap">
                      <span class="dim-prefix">W</span>
                      <input
                        type="number"
                        min="1"
                        max="10000"
                        class="dim-input font-mono"
                        [value]="localOptions().resizeWidth || 1920"
                        (input)="updateOption('resizeWidth', +$any($event.target).value)"
                        placeholder="1920"
                      />
                      <span class="dim-unit font-mono">px</span>
                    </div>
                    <span class="dim-sep">{{ 'file-converter.customizeModal.times' | transloco }}</span>
                    <div class="dim-input-wrap">
                      <span class="dim-prefix">H</span>
                      <input
                        type="number"
                        min="1"
                        max="10000"
                        class="dim-input font-mono"
                        [value]="localOptions().resizeHeight || 1080"
                        (input)="updateOption('resizeHeight', +$any($event.target).value)"
                        placeholder="1080"
                      />
                      <span class="dim-unit font-mono">px</span>
                    </div>
                  </div>
                }
              </div>
            }

            <!-- EMPTY STATE: Shown when no customizable options apply to this conversion -->
            @if (!hasAnyCustomizableOptions()) {
              <div class="empty-options-state" id="empty-options-state" role="status">
                <div class="empty-options-icon" aria-hidden="true">
                  <ts-icon name="sliders-horizontal" [size]="18" />
                </div>
                <div class="empty-options-copy">
                  <p class="empty-options-title">
                    No extra options to customize for {{ (file().sourceFormat || 'file') | uppercase }} &rarr; {{ currentTarget() | uppercase }}
                  </p>
                  <p class="empty-options-desc">
                    {{ 'file-converter.customizeModal.optimalLayoutAndFormattingDefaultsAre' | transloco }}
                  </p>
                </div>
              </div>
            }

          </div>

          <!-- Footer Buttons: Single Close when no options apply; Reset + Done otherwise -->
          <footer class="modal-footer">
            @if (hasAnyCustomizableOptions()) {
              <button
                type="button"
                class="footer-btn btn-ghost"
                (click)="onResetClick()"
                [attr.title]="'file-converter.customizeModal.resetOptionsToDefaultTitle' | transloco"
              >
                {{ 'file-converter.customizeModal.reset' | transloco }}
              </button>
              <button
                #doneBtnRef
                type="button"
                class="footer-btn btn-primary"
                (click)="onDoneClick()"
                [attr.title]="'file-converter.customizeModal.applyOptionsAndCloseTitle' | transloco"
              >
                {{ 'common.status.done' | transloco }}
              </button>
            } @else {
              <button
                type="button"
                class="footer-btn btn-primary"
                (click)="onCloseClick()"
                [attr.title]="'file-converter.conversionSettings.closeDialogAria' | transloco"
              >
                {{ 'common.actions.close' | transloco }}
              </button>
            }
          </footer>
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: contents;
    }

    /* Modal Backdrop */
    .customize-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.6);
      backdrop-filter: blur(4px);
      z-index: 1000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      opacity: 0;
      box-sizing: border-box;
    }

    .customize-modal-backdrop.is-open {
      animation: customizeBackdropIn var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .customize-modal-backdrop.is-closing {
      animation: customizeBackdropOut var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      pointer-events: none;
    }

    /* Dialog Box */
    .customize-modal-dialog {
      width: 100%;
      max-width: 520px;
      max-height: 85vh;
      background: #FFFFFF;
      border: 1px solid rgba(0, 0, 0, 0.08);
      border-radius: var(--ts-radius-card, 16px);
      box-shadow: 0 20px 48px -8px rgba(15, 23, 42, 0.18), 0 4px 16px rgba(0, 0, 0, 0.06);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      outline: none;
      opacity: 0;
      transform: translateY(16px);
      box-sizing: border-box;
    }

    .customize-modal-dialog.is-open {
      animation: customizeDialogIn var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .customize-modal-dialog.is-closing {
      animation: customizeDialogOut var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      pointer-events: none;
    }

    @keyframes customizeBackdropIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes customizeBackdropOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @keyframes customizeDialogIn {
      from {
        opacity: 0;
        transform: translateY(16px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes customizeDialogOut {
      from {
        opacity: 1;
        transform: translateY(0);
      }
      to {
        opacity: 0;
        transform: translateY(16px);
      }
    }

    @keyframes customizeSheetIn {
      from {
        opacity: 0;
        transform: translateY(100%);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes customizeSheetOut {
      from {
        opacity: 1;
        transform: translateY(0);
      }
      to {
        opacity: 0;
        transform: translateY(100%);
      }
    }

    @keyframes customizeReducedFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes customizeReducedFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    :host-context([data-theme="dark"]) .customize-modal-dialog,
    [data-theme="dark"] .customize-modal-dialog {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.1);
      box-shadow: 0 24px 56px -12px rgba(0, 0, 0, 0.6);
    }

    /* Modal Header */
    .modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px 14px;
      border-bottom: 1px solid rgba(0, 0, 0, 0.06);
      gap: 12px;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .modal-header,
    [data-theme="dark"] .modal-header {
      border-bottom-color: rgba(255, 255, 255, 0.08);
    }

    .modal-title-row {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1;
    }

    .modal-format-icon {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: rgba(0, 0, 0, 0.04);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .modal-format-icon,
    [data-theme="dark"] .modal-format-icon {
      background: rgba(255, 255, 255, 0.06);
    }

    .modal-format-icon.is-pdf { color: #EF4444; }
    .modal-format-icon.is-sheet { color: #10B981; }
    .modal-format-icon.is-presentation { color: #F97316; }
    .modal-format-icon.is-doc { color: #2563EB; }
    .modal-format-icon.is-markdown { color: #0284C7; }
    .modal-format-icon.is-json { color: #D97706; }
    .modal-format-icon.is-html { color: #EA580C; }
    .modal-format-icon.is-yaml { color: #7C3AED; }
    .modal-format-icon.is-xml { color: #0284C7; }
    .modal-format-icon.is-image { color: #8B5CF6; }
    .modal-format-icon.is-srt,
    .modal-format-icon.is-vtt,
    .modal-format-icon.is-ics { color: var(--tool-accent, #2563EB); }
    .modal-format-icon.is-geo { color: #0F766E; }
    .modal-format-icon.is-neutral { color: #64748B; }

    .modal-title-group {
      min-width: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .modal-title {
      font-size: 15px;
      font-weight: 700;
      color: #0F172A;
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      letter-spacing: -0.01em;
      line-height: 1.25;
    }

    :host-context([data-theme="dark"]) .modal-title,
    [data-theme="dark"] .modal-title {
      color: #F8FAFC;
    }

    /* Highlighted Trajectory Badge */
    .trajectory-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      font-weight: 600;
      color: #64748B;
    }

    :host-context([data-theme="dark"]) .trajectory-badge,
    [data-theme="dark"] .trajectory-badge {
      color: #94A3B8;
    }

    .badge-pill {
      padding: 1px 6px;
      border-radius: 4px;
      background: rgba(0, 0, 0, 0.06);
      line-height: 1.3;
    }

    :host-context([data-theme="dark"]) .badge-pill,
    [data-theme="dark"] .badge-pill {
      background: rgba(255, 255, 255, 0.08);
    }

    .badge-pill.target {
      background: rgba(37, 99, 235, 0.1);
      color: var(--tool-accent, #2563EB);
      border: 1px solid rgba(37, 99, 235, 0.2);
    }

    :host-context([data-theme="dark"]) .badge-pill.target,
    [data-theme="dark"] .badge-pill.target {
      background: rgba(59, 130, 246, 0.18);
      color: #60A5FA;
      border-color: rgba(96, 165, 250, 0.3);
    }

    .badge-arrow {
      color: #94A3B8;
    }

    .modal-close-btn {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      border: none;
      background: transparent;
      color: #64748B;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
      flex-shrink: 0;
    }

    .modal-close-btn:hover {
      background: rgba(0, 0, 0, 0.06);
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .modal-close-btn:hover,
    [data-theme="dark"] .modal-close-btn:hover {
      background: rgba(255, 255, 255, 0.1);
      color: #FFFFFF;
    }

    /* Modal Body (Scrollable, Clean Compact Form) */
    .modal-body {
      padding: 16px 20px;
      overflow-y: auto;
      overflow-x: hidden;
      max-height: calc(85vh - 130px);
      display: flex;
      flex-direction: column;
      gap: 14px;
      scrollbar-width: thin;
      scrollbar-color: rgba(148, 163, 184, 0.3) transparent;
      box-sizing: border-box;
    }

    .modal-body::-webkit-scrollbar {
      width: 5px;
    }

    .modal-body::-webkit-scrollbar-thumb {
      background: rgba(148, 163, 184, 0.3);
      border-radius: 4px;
    }

    /* Compact Sections */
    .compact-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-bottom: 12px;
      border-bottom: 1px solid rgba(0, 0, 0, 0.05);
    }

    :host-context([data-theme="dark"]) .compact-section,
    [data-theme="dark"] .compact-section {
      border-bottom-color: rgba(255, 255, 255, 0.06);
    }

    .compact-section:last-child {
      border-bottom: none;
      padding-bottom: 0;
    }

    .compact-section-header {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }

    .compact-section-label {
      font-size: 11px;
      font-weight: 700;
      color: #64748B;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }

    :host-context([data-theme="dark"]) .compact-section-label,
    [data-theme="dark"] .compact-section-label {
      color: #94A3B8;
    }

    .compact-section-desc {
      font-size: 11px;
      color: #94A3B8;
    }

    /* Single-Line Segmented Button Controls */
    .mode-segmented-control {
      display: flex;
      background: #F1F5F9;
      border-radius: 8px;
      padding: 3px;
      gap: 3px;
      width: 100%;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .mode-segmented-control,
    [data-theme="dark"] .mode-segmented-control {
      background: #111318;
    }

    .mode-segment-btn {
      flex: 1;
      height: 32px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: #64748B;
      font-size: 12px;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.15s ease;
      white-space: nowrap;
      padding: 0 8px;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .mode-segment-btn,
    [data-theme="dark"] .mode-segment-btn {
      color: #94A3B8;
    }

    .mode-segment-btn:hover {
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .mode-segment-btn:hover,
    [data-theme="dark"] .mode-segment-btn:hover {
      color: #F8FAFC;
    }

    .mode-segment-btn.is-active {
      background: #FFFFFF;
      color: var(--tool-accent, #2563EB);
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
    }

    :host-context([data-theme="dark"]) .mode-segment-btn.is-active,
    [data-theme="dark"] .mode-segment-btn.is-active {
      background: #27272A;
      color: #60A5FA;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
    }

    /* Compact Checkboxes */
    .compact-checkboxes-stack {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .compact-checkbox-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      cursor: pointer;
      padding: 4px 0;
    }

    .compact-checkbox {
      width: 16px;
      height: 16px;
      border-radius: 4px;
      margin-top: 2px;
      accent-color: var(--tool-accent, #2563EB);
      cursor: pointer;
      flex-shrink: 0;
    }

    .checkbox-label-group {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .checkbox-title {
      font-size: 12.5px;
      font-weight: 500;
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .checkbox-title,
    [data-theme="dark"] .checkbox-title {
      color: #F8FAFC;
    }

    .checkbox-hint {
      font-size: 11px;
      color: #94A3B8;
    }

    /* Text Inputs */
    .page-range-input-wrap {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }

    .compact-text-input {
      width: 100%;
      height: 34px;
      border-radius: 6px;
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      padding: 0 10px;
      font-size: 12px;
      color: #0F172A;
      outline: none;
      transition: border-color 0.15s ease;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .compact-text-input,
    [data-theme="dark"] .compact-text-input {
      background: #111318;
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    .compact-text-input:focus {
      border-color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .compact-text-input:focus,
    [data-theme="dark"] .compact-text-input:focus {
      border-color: #60A5FA;
    }

    .field-error-msg {
      font-size: 11px;
      color: #EF4444;
    }

    /* Quality & Sliders */
    .selected-quality-badge {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .selected-quality-badge,
    [data-theme="dark"] .selected-quality-badge {
      color: #60A5FA;
    }

    .slider-wrapper {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .quality-slider {
      width: 100%;
      height: 6px;
      border-radius: 3px;
      background: #E2E8F0;
      accent-color: var(--tool-accent, #2563EB);
      cursor: pointer;
    }

    :host-context([data-theme="dark"]) .quality-slider,
    [data-theme="dark"] .quality-slider {
      background: rgba(255, 255, 255, 0.16);
      accent-color: var(--tool-accent, #3B82F6);
    }

    .preset-pill-group {
      display: flex;
      gap: 6px;
    }

    .preset-pill-btn {
      flex: 1;
      height: 28px;
      border-radius: 6px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      color: #475569;
      font-size: 10.5px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    :host-context([data-theme="dark"]) .preset-pill-btn,
    [data-theme="dark"] .preset-pill-btn {
      background: rgba(255, 255, 255, 0.04);
      border-color: rgba(255, 255, 255, 0.08);
      color: #CBD5E1;
    }

    .preset-pill-btn:hover {
      border-color: #CBD5E1;
      color: #0F172A;
    }

    .preset-pill-btn.is-active {
      background: var(--tool-accent-soft, #EFF6FF);
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
      font-weight: 700;
    }

    :host-context([data-theme="dark"]) .preset-pill-btn.is-active,
    [data-theme="dark"] .preset-pill-btn.is-active {
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.14));
      border-color: var(--tool-accent, #3B82F6);
      color: var(--tool-accent, #3B82F6);
    }

    /* Custom Dimensions Row */
    .custom-dims-row {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 4px;
    }

    .dim-input-wrap {
      display: flex;
      align-items: center;
      flex: 1;
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      border-radius: 6px;
      padding: 0 6px;
      height: 32px;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .dim-input-wrap,
    [data-theme="dark"] .dim-input-wrap {
      background: #111318;
      border-color: rgba(255, 255, 255, 0.12);
    }

    .dim-prefix {
      font-size: 10px;
      font-weight: 700;
      color: #94A3B8;
      margin-right: 4px;
    }

    .dim-input {
      flex: 1;
      border: none;
      background: transparent;
      outline: none;
      font-size: 12px;
      color: #0F172A;
      width: 100%;
    }

    :host-context([data-theme="dark"]) .dim-input,
    [data-theme="dark"] .dim-input {
      color: #F8FAFC;
    }

    .dim-unit {
      font-size: 10px;
      color: #94A3B8;
    }

    .dim-sep {
      color: #94A3B8;
      font-size: 14px;
    }

    /* Empty Options Notice State */
    .empty-options-state {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 10px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .empty-options-state,
    [data-theme="dark"] .empty-options-state {
      background: rgba(255, 255, 255, 0.04);
      border-color: rgba(255, 255, 255, 0.1);
    }

    .empty-options-icon {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      background: rgba(37, 99, 235, 0.1);
      color: var(--tool-accent, #2563EB);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .empty-options-icon,
    [data-theme="dark"] .empty-options-icon {
      background: rgba(59, 130, 246, 0.16);
      color: #60A5FA;
    }

    .empty-options-copy {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .empty-options-title {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      line-height: 1.35;
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .empty-options-title,
    [data-theme="dark"] .empty-options-title {
      color: #F8FAFC;
    }

    .empty-options-desc {
      margin: 0;
      font-size: 12px;
      line-height: 1.45;
      color: #475569;
    }

    :host-context([data-theme="dark"]) .empty-options-desc,
    [data-theme="dark"] .empty-options-desc {
      color: #CBD5E1;
    }

    /* Modal Footer */
    .modal-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
      padding: 12px 20px;
      border-top: 1px solid rgba(0, 0, 0, 0.06);
      background: #FAFAFA;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .modal-footer,
    [data-theme="dark"] .modal-footer {
      border-top-color: rgba(255, 255, 255, 0.08);
      background: #141416;
    }

    .footer-btn {
      height: 36px;
      padding: 0 16px;
      border-radius: 7px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
      box-sizing: border-box;
    }

    .btn-ghost {
      background: transparent;
      border: 1px solid #CBD5E1;
      color: #475569;
    }

    :host-context([data-theme="dark"]) .btn-ghost,
    [data-theme="dark"] .btn-ghost {
      border-color: rgba(255, 255, 255, 0.12);
      color: #94A3B8;
    }

    .btn-ghost:hover {
      background: rgba(0, 0, 0, 0.04);
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .btn-ghost:hover,
    [data-theme="dark"] .btn-ghost:hover {
      background: rgba(255, 255, 255, 0.06);
      color: #FFFFFF;
    }

    .btn-primary {
      background: var(--tool-accent, #2563EB);
      border: 1px solid var(--tool-accent, #2563EB);
      color: #FFFFFF;
    }

    :host-context([data-theme="dark"]) .btn-primary,
    [data-theme="dark"] .btn-primary {
      background: var(--tool-accent, #3B82F6);
      border-color: var(--tool-accent, #3B82F6);
    }

    .btn-primary:hover {
      filter: brightness(1.08);
    }

    /* Spreadsheet Chips & CSV -> VCF Mapping */
    .sheet-chip-list {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 6px;
    }

    .sheet-chip-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 6px;
      border: 1px solid #E2E8F0;
      background: #F8FAFC;
      color: #0F172A;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
    }

    .sheet-chip-btn:hover {
      border-color: #94A3B8;
    }

    .sheet-chip-btn.is-selected {
      background: rgba(37, 99, 235, 0.1);
      border-color: rgba(37, 99, 235, 0.45);
      color: #1D4ED8;
    }

    .sheet-chip-meta {
      font-size: 10px;
      color: #64748B;
    }

    :host-context([data-theme="dark"]) .sheet-chip-btn,
    [data-theme="dark"] .sheet-chip-btn {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      color: #E2E8F0;
    }

    :host-context([data-theme="dark"]) .sheet-chip-btn.is-selected,
    [data-theme="dark"] .sheet-chip-btn.is-selected {
      background: rgba(59, 130, 246, 0.18);
      border-color: rgba(96, 165, 250, 0.5);
      color: #93C5FD;
    }

    .multi-sheet-mode-wrap {
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px dashed rgba(148, 163, 184, 0.25);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .vcf-mapping-grid {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 6px;
      max-height: 210px;
      overflow-y: auto;
      padding-right: 4px;
    }

    .vcf-mapping-row {
      display: grid;
      grid-template-columns: minmax(110px, 1fr) minmax(150px, 1.2fr);
      gap: 10px;
      align-items: center;
    }

    .vcf-source-col {
      font-size: 11.5px;
      color: #334155;
      background: #F1F5F9;
      padding: 6px 8px;
      border-radius: 6px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .vcf-target-select {
      height: 32px;
      border-radius: 6px;
      border: 1px solid #CBD5E1;
      background: #FFFFFF;
      color: #0F172A;
      font-size: 12px;
      padding: 0 8px;
      outline: none;
    }

    .vcf-target-select:focus {
      border-color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .vcf-source-col,
    [data-theme="dark"] .vcf-source-col {
      background: #27272A;
      color: #E2E8F0;
    }

    :host-context([data-theme="dark"]) .vcf-target-select,
    [data-theme="dark"] .vcf-target-select {
      background: #111318;
      border-color: rgba(255, 255, 255, 0.14);
      color: #F8FAFC;
    }

    /* Mobile Bottom Sheet (<600px) */
    @media (max-width: 599px) {
      .customize-modal-backdrop {
        align-items: flex-end;
        padding: 0;
      }

      .customize-modal-dialog {
        max-width: 100%;
        border-radius: 20px 20px 0 0;
        max-height: 85vh;
        transform: translateY(100%);
      }

      .customize-modal-dialog.is-open {
        animation: customizeSheetIn var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
      }

      .customize-modal-dialog.is-closing {
        animation: customizeSheetOut var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      }

      .footer-btn {
        height: 42px;
        min-height: 42px;
        flex: 1;
      }
    }

    /* Reduced Motion */
    @media (prefers-reduced-motion: reduce) {
      .customize-modal-backdrop.is-open,
      .customize-modal-dialog.is-open {
        animation: customizeReducedFadeIn var(--ts-modal-dur-reduced, 80ms) linear forwards !important;
        transform: none !important;
      }
      .customize-modal-backdrop.is-closing,
      .customize-modal-dialog.is-closing {
        animation: customizeReducedFadeOut var(--ts-modal-dur-reduced, 80ms) linear forwards !important;
        transform: none !important;
      }
    }
  `]
})
export class CustomizeModalComponent implements AfterViewInit, OnDestroy {
  readonly file = input.required<FileJobItem>();
  readonly isOpen = input<boolean>(false);

  readonly saveOptions = output<{ fileId: string; options: Partial<ConversionOptions> }>();
  readonly close = output<void>();
  readonly resetOptions = output<string>();

  @ViewChild('dialogRef') dialogRef?: ElementRef<HTMLElement>;
  @ViewChild('closeBtnRef') closeBtnRef?: ElementRef<HTMLButtonElement>;
  @ViewChild('doneBtnRef') doneBtnRef?: ElementRef<HTMLButtonElement>;

  readonly isAnimatingOut = signal<boolean>(false);
  readonly localOptions = signal<Partial<ConversionOptions>>({});
  readonly pageRangeError = signal<string>('');

  readonly qualityPresets = QUALITY_PRESETS;
  readonly fidelityOptions = DOCUMENT_CONVERTER_CONFIG.fidelityOptions;
  readonly vcfFieldOptions = VCF_FIELD_OPTIONS;

  private previouslyFocusedElement: HTMLElement | null = null;
  private closeTimer: any = null;

  constructor() {
    try {
      effect(() => {
        const open = this.isOpen();
        const f = this.file();
        if (open) {
          this.isAnimatingOut.set(false);
          this.localOptions.set({ ...(f.customOptions || {}) });
          this.pageRangeError.set('');
          this.rememberFocus();
          setTimeout(() => this.focusFirstElement(), 50);
        }
      });
    } catch (_) {
      // Graceful fallback for unit testing environments without EffectScheduler
    }
  }

  ngAfterViewInit(): void {
    if (this.isOpen()) {
      this.focusFirstElement();
    }
  }

  ngOnDestroy(): void {
    if (this.closeTimer) clearTimeout(this.closeTimer);
  }

  readonly currentTarget = computed<string>(() => {
    const f = this.file();
    return (this.localOptions().targetFormat || f.targetFormat || 'pdf').toLowerCase();
  });

  readonly sourceFormat = computed<string>(() => {
    return (this.file().sourceFormat || 'file').toLowerCase();
  });

  readonly showLayoutSection = computed<boolean>(() => {
    return DOCUMENT_TARGETS.has(this.currentTarget());
  });

  readonly showImagesSection = computed<boolean>(() => {
    return DOCUMENT_TARGETS.has(this.currentTarget()) || this.currentTarget() === 'pptx';
  });

  readonly showPagesSection = computed<boolean>(() => {
    return this.sourceFormat() === 'pdf' || DOCUMENT_TARGETS.has(this.currentTarget());
  });

  readonly showDpiSection = computed<boolean>(() => {
    return this.sourceFormat() === 'pdf' && IMAGE_TARGETS.has(this.currentTarget());
  });

  readonly showSheetsSection = computed<boolean>(() => {
    return MULTI_SHEET_SOURCES.has(this.sourceFormat());
  });

  readonly showDelimitedSafetySection = computed<boolean>(() => {
    return DELIMITED_TARGETS.has(this.currentTarget());
  });

  readonly showMultiSheetDelimitedNotice = computed<boolean>(() => {
    return MULTI_SHEET_SOURCES.has(this.sourceFormat()) && DELIMITED_TARGETS.has(this.currentTarget());
  });

  readonly showVcfMappingSection = computed<boolean>(() => {
    return this.sourceFormat() === 'csv' && this.currentTarget() === 'vcf';
  });

  readonly detectedSheets = computed(() => {
    return this.file().spreadsheetMeta?.sheets || [];
  });

  readonly detectedCsvHeaders = computed<string[]>(() => {
    return this.file().spreadsheetMeta?.headers || [];
  });

  readonly showQualitySection = computed<boolean>(() => {
    return ['jpg', 'jpeg', 'webp'].includes(this.currentTarget());
  });

  readonly showResizeSection = computed<boolean>(() => {
    return IMAGE_TARGETS.has(this.currentTarget());
  });

  readonly showFormatSection = computed<boolean>(() => {
    return DATA_TARGETS.has(this.currentTarget());
  });

  readonly showPageFitSection = computed<boolean>(() => {
    const isSpreadsheetSource = ['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(this.sourceFormat());
    return isSpreadsheetSource && this.currentTarget() === 'pdf';
  });

  readonly showFlattenSection = computed<boolean>(() => {
    const isDataSource = ['json', 'yaml', 'yml', 'xml'].includes(this.sourceFormat());
    return isDataSource && ['csv', 'tsv', 'xlsx', 'ods'].includes(this.currentTarget());
  });

  readonly showAudioSection = computed<boolean>(() => {
    return ['mp3', 'wav', 'aac', 'ogg', 'm4a', 'flac'].includes(this.currentTarget()) ||
           ['mp3', 'wav', 'aac', 'ogg', 'm4a', 'flac'].includes(this.sourceFormat());
  });

  readonly showVideoSection = computed<boolean>(() => {
    return ['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(this.currentTarget()) ||
           ['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(this.sourceFormat());
  });

  readonly showOcrSection = computed<boolean>(() => {
    const report = this.file().structureReport;
    return Boolean(report?.hasScannedPages || this.sourceFormat() === 'pdf');
  });

  readonly hasAnyCustomizableOptions = computed<boolean>(() => {
    return (
      this.showLayoutSection() ||
      this.showImagesSection() ||
      this.showOcrSection() ||
      this.showPagesSection() ||
      this.showSheetsSection() ||
      this.showDelimitedSafetySection() ||
      this.showPageFitSection() ||
      this.showVcfMappingSection() ||
      this.showFlattenSection() ||
      this.showAudioSection() ||
      this.showVideoSection() ||
      this.showFormatSection() ||
      this.showDpiSection() ||
      this.showQualitySection() ||
      this.showResizeSection()
    );
  });

  readonly currentQuality = computed<number>(() => {
    return this.localOptions().quality ?? 85;
  });

  getHeaderIconName(): string {
    const fmt = (this.file().sourceFormat || 'file').trim().toLowerCase();
    if (fmt === 'json') return 'file-braces';
    if (fmt === 'html' || fmt === 'htm') return 'code-xml';
    if (fmt === 'yaml' || fmt === 'yml') return 'file-sliders';
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv', 'excel'].includes(fmt)) return 'file-spreadsheet';
    if (fmt === 'odp') return 'presentation';
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'svg', 'avif', 'heic', 'ico', 'gif'].includes(fmt)) return 'image';
    if (fmt === 'xml') return 'file-code';
    if (fmt === 'gpx') return 'land-plot';
    if (fmt === 'kml') return 'earth';
    if (['doc', 'docs', 'docx', 'word', 'pdf', 'txt', 'md', 'markdown', 'ppt', 'pptx', 'powerpoint', 'odt', 'rtf', 'srt', 'vtt', 'vcf', 'epub', 'geojson', 'ics'].includes(fmt)) return fmt;
    return 'file';
  }

  getFormatColorClass(): string {
    const fmt = (this.file().sourceFormat || 'file').trim().toLowerCase();
    if (fmt === 'pdf') return 'is-pdf';
    if (['xlsx', 'xls', 'ods', 'csv', 'tsv', 'excel'].includes(fmt)) return 'is-sheet';
    if (['pptx', 'ppt', 'odp', 'powerpoint'].includes(fmt)) return 'is-presentation';
    if (['docx', 'doc', 'odt', 'rtf', 'txt', 'epub', 'word'].includes(fmt)) return 'is-doc';
    if (['md', 'markdown'].includes(fmt)) return 'is-markdown';
    if (fmt === 'json' || fmt === 'geojson') return 'is-json';
    if (fmt === 'html' || fmt === 'htm') return 'is-html';
    if (fmt === 'yaml' || fmt === 'yml' || fmt === 'ics') return 'is-yaml';
    if (fmt === 'xml' || fmt === 'vcf') return 'is-xml';
    if (fmt === 'gpx' || fmt === 'kml') return 'is-geo';
    if (fmt === 'srt') return 'is-srt';
    if (fmt === 'vtt') return 'is-vtt';
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif', 'heic'].includes(fmt)) return 'is-image';
    return 'is-neutral';
  }

  updateOption(key: keyof ConversionOptions, value: any): void {
    this.localOptions.update(opts => ({ ...opts, [key]: value }));
  }

  isSpecificSheetSelected(sheetName: string): boolean {
    const raw = (this.localOptions().sheetSelection || 'all').trim();
    if (raw === 'all' || raw === 'first' || raw === 'active') return false;
    return raw.split(',').map(s => s.trim().toLowerCase()).includes(sheetName.toLowerCase());
  }

  toggleSpecificSheet(sheetName: string): void {
    const current = (this.localOptions().sheetSelection || 'all').trim();
    const parts = (current === 'all' || current === 'first' || current === 'active')
      ? []
      : current.split(',').map(s => s.trim()).filter(Boolean);
    const existsIdx = parts.findIndex(p => p.toLowerCase() === sheetName.toLowerCase());
    if (existsIdx >= 0) {
      parts.splice(existsIdx, 1);
    } else {
      parts.push(sheetName);
    }
    this.updateOption('sheetSelection', parts.length > 0 ? parts.join(', ') : 'all');
  }

  getMappedVcfField(header: string): string {
    const explicit = this.localOptions().columnMapping?.[header];
    if (explicit !== undefined) return explicit;
    return this.file().spreadsheetMeta?.suggestedVcfMapping?.[header] || '';
  }

  updateColumnMapping(header: string, vcfField: string): void {
    const base = {
      ...(this.file().spreadsheetMeta?.suggestedVcfMapping || {}),
      ...(this.localOptions().columnMapping || {})
    };
    base[header] = vcfField;
    this.updateOption('columnMapping', base);
  }

  onQualitySliderChange(val: string): void {
    this.updateOption('quality', +val);
  }

  onPageRangeInput(val: string): void {
    const trimmed = val.trim();
    this.updateOption('pageRange', trimmed);
    if (!trimmed) {
      this.pageRangeError.set('');
      return;
    }
    const isValid = /^(\d+(-\d+)?)(,\s*\d+(-\d+)?)*$/.test(trimmed);
    if (!isValid) {
      this.pageRangeError.set('Invalid page range format (e.g. 1-5, 8)');
    } else {
      this.pageRangeError.set('');
    }
  }

  onDoneClick(): void {
    if (this.pageRangeError()) return;
    this.saveOptions.emit({
      fileId: this.file().fileId,
      options: this.localOptions()
    });
    this.triggerCloseWithAnimation();
  }

  onResetClick(): void {
    this.localOptions.set({ ocr: true });
    this.pageRangeError.set('');
    this.resetOptions.emit(this.file().fileId);
    this.triggerCloseWithAnimation();
  }

  onCloseClick(): void {
    this.triggerCloseWithAnimation();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.triggerCloseWithAnimation();
    }
  }

  @HostListener('window:keydown.escape', ['$event'])
  onGlobalEscape(event: Event): void {
    if (this.isOpen() && !this.isAnimatingOut()) {
      event.preventDefault();
      this.triggerCloseWithAnimation();
    }
  }

  private triggerCloseWithAnimation(): void {
    if (this.isAnimatingOut()) return;
    this.isAnimatingOut.set(true);
    if (this.closeTimer) clearTimeout(this.closeTimer);
    const isReduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.closeTimer = setTimeout(() => {
      this.isAnimatingOut.set(false);
      this.close.emit();
      this.restoreFocus();
    }, isReduced ? 80 : 240);
  }

  private rememberFocus(): void {
    if (typeof document !== 'undefined') {
      this.previouslyFocusedElement = document.activeElement as HTMLElement;
    }
  }

  private restoreFocus(): void {
    if (this.previouslyFocusedElement && typeof this.previouslyFocusedElement.focus === 'function') {
      this.previouslyFocusedElement.focus();
    }
  }

  private focusFirstElement(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    const focusable = dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (focusable.length > 0) {
      focusable[0].focus();
    } else {
      dialog.focus();
    }
  }

  onDialogKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )).filter(el => el.offsetParent !== null);

    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey) {
      if (document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }
}
