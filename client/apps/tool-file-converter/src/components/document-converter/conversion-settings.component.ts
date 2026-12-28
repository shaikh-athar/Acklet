// apps/tool-file-converter/src/components/document-converter/conversion-settings.component.ts
import { Component, ChangeDetectionStrategy, input, output, computed, signal, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TsIconComponent } from '@acklet/tool-shell';
import { hasI18nKey, tKey } from '@acklet/shared';
import { ConversionCapability, ConversionOptions, FileJobItem, ConversionTransforms } from '../../converter.models';
import { isLossyConversion, getInaccuracyHelp, InaccuracyHelpInfo } from '../../config/inaccuracy-help.config';
import {
  TargetFormatOption,
  computeCommonTestedTargets,
  computeRecommendedTarget,
  POPULAR_CONVERSIONS_LIST,
  PopularConversionItem,
  getTargetFormatMeta,
  formatDisplayLabel,
  DOCUMENT_CONVERTER_CONFIG,
  TARGET_FORMAT_METADATA,
  FALLBACK_TESTED_TARGETS,
  normalizeTargetFormat,
  filterAllowedTargetsForSource
} from '../../converter.config';

import { TranslocoPipe } from '@jsverse/transloco';
interface QualityPreset {
  label: string;
  value: number;
}

const QUALITY_PRESETS: QualityPreset[] = [
  { label: 'Smallest Size 65%', value: 65 },
  { label: 'Balanced 85%', value: 85 },
  { label: 'Best Quality 95%', value: 95 }
];

const IMAGE_INPUT_FORMATS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'heic', 'svg']);
const IMAGE_OUTPUT_FORMATS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif']);
const LOSSY_IMAGE_FORMATS = new Set(['jpg', 'jpeg', 'webp']);
const DOCX_FAMILY_OUTPUTS = new Set(['docx', 'pptx']);
const EMBEDDED_IMAGE_OUTPUTS = new Set(['docx', 'md', 'html', 'pptx']);

@Component({
  selector: 'app-conversion-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="sidebar-inner-card" [attr.aria-label]="'file-converter.conversionSettings.conversionSettingsAria' | transloco">
      <!-- Sidebar Header (Matches Image Compressor) -->
      <div class="sidebar-header">
        <h3 class="sidebar-title">{{ 'file-converter.conversionSettings.conversionSettings' | transloco }}</h3>
      </div>

      <!-- Scrollable Settings Body -->
      <div class="sidebar-scrollable-body">

        <!-- SECTION 1: CONVERT EACH FILE (One row per file + Apply to all) -->
        @if (files().length > 0) {
          <div class="sidebar-section" id="section-convert-each-file">
            <div class="sidebar-section-header">
              <label class="sidebar-section-label">{{ 'file-converter.conversionSettings.convertEachFile' | transloco }}</label>
            </div>

            <!-- Single "Apply to all" control above list when multiple files share common targets (e.g. mixed images -> PDF/DOCX/PPTX) -->
            @if (allFilesShareType() && sharedTypeTargets().length > 0) {
              <div class="apply-all-control">
                <div class="apply-all-header">
                  <span class="apply-all-label">{{ 'file-converter.conversionSettings.applyToAllLabel' | transloco : { type: (sharedSourceType() ? (sharedSourceType() | uppercase) : ('file-converter.conversionSettings.commonType' | transloco)) } }}</span>
                </div>
                <div class="custom-dropdown-container" (click)="$event.stopPropagation()">
                  <button
                    type="button"
                    class="custom-dropdown-trigger"
                    [class.is-open]="openDropdownId() === 'apply-all'"
                    (click)="toggleDropdown('apply-all', $event)"
                    aria-haspopup="listbox"
                    [attr.aria-expanded]="openDropdownId() === 'apply-all'"
                  >
                    <span class="trigger-label">{{ getApplyAllDisplayLabel() }}</span>
                    <ts-icon name="chevron-down" [size]="14" class="trigger-chevron" [class.is-rotated]="openDropdownId() === 'apply-all'" />
                  </button>

                  @if (openDropdownId() === 'apply-all' || closingDropdownId() === 'apply-all') {
                    <div class="custom-dropdown-panel" [class.is-closing]="closingDropdownId() === 'apply-all'" role="listbox">
                      @for (opt of sharedTypeTargets(); track opt.format; let idx = $index) {
                        <button
                          type="button"
                          role="option"
                          class="custom-dropdown-item"
                          [style.--item-index]="idx < 8 ? idx : 7"
                          (click)="selectApplyAllTarget(opt.format)"
                        >
                          <span class="item-format-name">{{ opt.label }}</span>
                          <span class="item-badges-group">
                            @if (opt.isRecommended) {
                              <span class="item-recommended-badge font-mono">{{ 'file-converter.conversionSettings.recommended' | transloco }}</span>
                            }
                          </span>
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>
            }

            <!-- Scrollable list of file rows (expands to fill available sidebar height) -->
            <div class="file-targets-scroll-list" role="list" [attr.aria-label]="'file-converter.conversionSettings.targetFormatForEachFileAria' | transloco">
              @for (f of files(); track f.fileId) {
                <div class="file-target-row" [class.has-open-dropdown]="openDropdownId() === f.fileId" role="listitem">
                  <div class="file-target-row-header">
                    <div class="file-name-with-icon">
                      <span class="file-row-format-icon" [ngClass]="getFormatColorClass(f.sourceFormat)" aria-hidden="true">
                        <ts-icon [name]="getFileFormatIconName(f.sourceFormat)" [size]="14" />
                      </span>
                      <span class="file-target-name" [title]="f.originalFileName">{{ f.originalFileName }}</span>
                    </div>
                    <span class="file-target-pill font-mono">{{ (f.sourceFormat || 'FILE') | uppercase }}</span>
                  </div>

                  <div class="file-target-select-wrap">
                    <label class="file-target-label" [id]="'label-target-' + f.fileId">{{ 'file-converter.conversionSettings.convertTo' | transloco }}</label>
                    <div [id]="'dropdown-wrap-' + f.fileId" class="custom-dropdown-container" (click)="$event.stopPropagation()">
                      <button
                        type="button"
                        class="custom-dropdown-trigger"
                        [class.is-open]="openDropdownId() === f.fileId"
                        (click)="toggleDropdown(f.fileId, $event)"
                        [attr.aria-labelledby]="'label-target-' + f.fileId"
                        aria-haspopup="listbox"
                        [attr.aria-expanded]="openDropdownId() === f.fileId"
                      >
                        <span class="trigger-label" [class.is-placeholder]="!getFileTarget(f)">
                          {{ getTargetDisplayLabel(f) }}
                        </span>
                        <ts-icon name="chevron-down" [size]="14" class="trigger-chevron" [class.is-rotated]="openDropdownId() === f.fileId" />
                      </button>

                      @if (openDropdownId() === f.fileId || closingDropdownId() === f.fileId) {
                        <div class="custom-dropdown-panel" [class.is-closing]="closingDropdownId() === f.fileId" [class.opens-upward]="isDropdownOpeningUpwards(f.fileId)" role="listbox">
                          @for (opt of getTestedTargetsForFile(f); track opt.format; let idx = $index) {
                            <button
                              type="button"
                              role="option"
                              class="custom-dropdown-item"
                              [style.--item-index]="idx < 8 ? idx : 7"
                              [class.is-selected]="getFileTarget(f) === opt.format"
                              (click)="selectFileTarget(f.fileId, opt.format)"
                            >
                              <span class="item-format-name">{{ opt.label }}</span>
                              <span class="item-badges-group">
                                @if (opt.isRecommended) {
                                  <span class="item-recommended-badge font-mono">{{ 'file-converter.conversionSettings.recommended' | transloco }}</span>
                                }
                              </span>
                            </button>
                          }
                        </div>
                      }
                    </div>
                  </div>

                  @if (!getFileTarget(f)) {
                    <div class="file-target-missing-hint">{{ 'file-converter.conversionSettings.chooseAFormatForThisFile' | transloco }}</div>
                  }
                </div>
              }
            </div>
          </div>

          @if (showImageCombinePrompt()) {
            <div class="sidebar-section" id="section-image-combine-mode">
              <div class="sidebar-section-header">
                <label class="sidebar-section-label">{{ 'file-converter.conversionSettings.multipleImages' | transloco }}</label>
              </div>
              <p class="combine-mode-question">{{ 'file-converter.conversionSettings.allImagesInOneFileOr' | transloco }}</p>
              <div class="combine-mode-segmented" role="group" [attr.aria-label]="'file-converter.conversionSettings.multipleImagesOutputModeAria' | transloco">
                <button
                  type="button"
                  class="page-size-pill"
                  [class.is-active]="currentImageCombineMode() === 'per-image'"
                  [attr.aria-pressed]="currentImageCombineMode() === 'per-image'"
                  [disabled]="isConverting()"
                  (click)="onImageCombineModeSelect('per-image')"
                >{{ 'file-converter.conversionSettings.onePerImage' | transloco }}</button>
                <button
                  type="button"
                  class="page-size-pill"
                  [class.is-active]="currentImageCombineMode() === 'combine'"
                  [attr.aria-pressed]="currentImageCombineMode() === 'combine'"
                  [disabled]="isConverting()"
                  (click)="onImageCombineModeSelect('combine')"
                >{{ 'file-converter.conversionSettings.allInOneFile' | transloco }}</button>
              </div>
              @if (currentImageCombineMode() === 'combine') {
                <p class="combine-mode-hint">{{ 'file-converter.conversionSettings.usesCardOrderClickLtGt' | transloco }}</p>
              }
            </div>
          }

          @if (showImageToPdfPageSizeControl()) {
            <div class="sidebar-section" id="section-pdf-page-size">
              <div class="sidebar-section-header">
                <label class="sidebar-section-label">{{ 'file-converter.conversionSettings.pdfPageSize' | transloco }}</label>
              </div>
              <div class="page-size-segmented" role="group" [attr.aria-label]="'file-converter.conversionSettings.pdfPageSizeAria' | transloco">
                @for (sz of pdfPageSizeOptions; track sz.id) {
                  <button
                    type="button"
                    class="page-size-pill"
                    [class.is-active]="currentPdfPageSize() === sz.id"
                    [attr.aria-pressed]="currentPdfPageSize() === sz.id"
                    [disabled]="isConverting()"
                    (click)="onPdfPageSizeChange(sz.id)"
                  >{{ sz.label }}</button>
                }
              </div>
            </div>
          }
        }

      </div>

      <!-- Fixed Sidebar Action Footer (Always visible) -->
      <div class="sidebar-action-footer">
        @if (files().length > 0 && !isConverting()) {
          <button
            type="button"
            class="sidebar-primary-cta"
            (click)="convert.emit()"
            [disabled]="!allFilesHaveValidTarget()"
          >
            @if (showImageCombinePrompt() && currentImageCombineMode() === 'combine') {
              <span>{{ 'file-converter.conversionSettings.combineInto1FileRarr' | transloco : { v0: (files().length) } }}</span>
            } @else {
              <span>{{ 'file-converter.conversionSettings.convertCountBtn' | transloco : { count: files().length, noun: ((files().length === 1 ? 'shell.ctaBar.file' : 'shell.ctaBar.files') | transloco) } }} &rarr;</span>
            }
          </button>
        } @else if (isConverting()) {
          <button type="button" class="sidebar-primary-cta is-converting" disabled>
            <span class="spinner-circle-sm"></span>
            <span>{{ 'file-converter.conversionSettings.converting' | transloco : { v0: (convertingCount()), v1: (files().length) } }}</span>
          </button>
        } @else {
          <button
            type="button"
            class="sidebar-primary-cta"
            disabled
          >
            <span>{{ 'file-converter.conversionSettings.convert0FilesRarr' | transloco }}</span>
          </button>
        }

        <!-- Inaccuracy Helper row when lossy conversion is detected -->
        @if (hasLossyConversion()) {
          <div class="inaccuracy-notice-row">
            <span class="inaccuracy-notice-text">{{ 'file-converter.conversionSettings.thisFormatMayNotKeepThe' | transloco }}</span>
            <button
              type="button"
              class="inaccuracy-help-btn"
              (click)="toggleInaccuracyHelp($event)"
              [attr.aria-label]="'file-converter.conversionSettings.formatLayoutInformationAria' | transloco"
              [attr.title]="'file-converter.conversionSettings.learnWhatMayChangeTitle' | transloco"
            >?</button>
          </div>
        }
      </div>
    </aside>

    <!-- Inaccuracy Help Modal Dialog -->
    @if ((isInaccuracyHelpOpen() || isInaccuracyHelpClosing()) && currentLossyHelp(); as help) {
      <div class="inaccuracy-help-backdrop" [class.is-closing]="isInaccuracyHelpClosing()" (click)="closeInaccuracyHelp()">
        <div class="inaccuracy-help-dialog" [class.is-closing]="isInaccuracyHelpClosing()" (click)="$event.stopPropagation()" role="dialog" aria-modal="true" [attr.aria-label]="help.title">
          <div class="inaccuracy-dialog-header">
            <h4 class="inaccuracy-dialog-title">{{ help.title }}</h4>
            <button type="button" class="inaccuracy-dialog-close" (click)="closeInaccuracyHelp()" [attr.aria-label]="'file-converter.conversionSettings.closeDialogAria' | transloco">
              <ts-icon name="x" [size]="16" />
            </button>
          </div>
          <div class="inaccuracy-dialog-body">
            <p class="inaccuracy-summary">{{ help.summary }}</p>

            @if (help.whatMayChange.length > 0) {
              <div class="inaccuracy-section">
                <span class="inaccuracy-section-title">{{ 'file-converter.conversionSettings.whatMayChange' | transloco }}</span>
                <ul class="inaccuracy-list">
                  @for (item of help.whatMayChange; track item) {
                    <li>{{ item }}</li>
                  }
                </ul>
              </div>
            }

            @if (help.recommendations.length > 0) {
              <div class="inaccuracy-section">
                <span class="inaccuracy-section-title">{{ 'file-converter.conversionSettings.recommendations' | transloco }}</span>
                <ul class="inaccuracy-list">
                  @for (item of help.recommendations; track item) {
                    <li>{{ item }}</li>
                  }
                </ul>
              </div>
            }
          </div>
          <div class="inaccuracy-dialog-footer">
            <button type="button" class="inaccuracy-done-btn" (click)="closeInaccuracyHelp()">{{ 'file-converter.conversionSettings.gotIt' | transloco }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
    }

    .sidebar-inner-card {
      height: 100%;
      max-height: 100%;
      min-height: 520px;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: var(--ts-radius-card, 18px);
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.06);
      box-sizing: border-box;
      position: relative;
    }

    :host-context([data-theme="dark"]) .sidebar-inner-card,
    [data-theme="dark"] .sidebar-inner-card {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.1);
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
    }

    /* ── Header ── */
    .sidebar-header {
      flex-shrink: 0;
      border-bottom: 1px solid #F1F5F9;
      padding-bottom: 10px;
      margin-bottom: 12px;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    :host-context([data-theme="dark"]) .sidebar-header,
    [data-theme="dark"] .sidebar-header {
      border-bottom-color: rgba(255, 255, 255, 0.08);
    }

    .header-custom-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
    }

    .back-to-global-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: transparent;
      border: none;
      color: var(--tool-accent, #2563EB);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      padding: 0;
    }

    :host-context([data-theme="dark"]) .back-to-global-btn,
    [data-theme="dark"] .back-to-global-btn {
      color: var(--tool-accent, #3B82F6);
    }

    .reset-custom-btn {
      font-size: 11px;
      color: #EF4444;
      background: transparent;
      border: none;
      cursor: pointer;
      padding: 0;
    }

    .sidebar-title {
      font-size: 16px;
      font-weight: 700;
      color: #0F172A;
      margin: 0;
      letter-spacing: -0.015em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    :host-context([data-theme="dark"]) .sidebar-title,
    [data-theme="dark"] .sidebar-title {
      color: #FFFFFF;
    }

    .sidebar-subtitle {
      font-size: 11.5px;
      color: #64748B;
      margin: 0;
    }

    :host-context([data-theme="dark"]) .sidebar-subtitle,
    [data-theme="dark"] .sidebar-subtitle {
      color: #94A3B8;
    }

    /* ── Scrollable Body (Single Unified Smooth Scroll) ── */
    .sidebar-scrollable-body {
      flex: 1 1 auto;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      display: flex;
      flex-direction: column;
      gap: 14px;
      padding-right: 4px;
      padding-bottom: 32px;
      scrollbar-width: thin;
      scrollbar-color: rgba(148, 163, 184, 0.3) transparent;
      overscroll-behavior: contain;
    }

    .sidebar-scrollable-body::-webkit-scrollbar {
      width: 4px;
    }

    .sidebar-scrollable-body::-webkit-scrollbar-thumb {
      background: rgba(148, 163, 184, 0.3);
      border-radius: 4px;
    }

    /* ── Sections ── */
    .sidebar-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .sidebar-section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .sidebar-section-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748B;
    }

    :host-context([data-theme="dark"]) .sidebar-section-label,
    [data-theme="dark"] .sidebar-section-label {
      color: #94A3B8;
    }

    /* ── Convert Each File List (Fills height naturally, no nested scrollbar clipping) ── */
    .file-targets-scroll-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-right: 2px;
      flex: 1 1 auto;
    }

    .file-target-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 12px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      box-sizing: border-box;
      position: relative;
      transition: border-color 0.15s ease;
    }

    .file-target-row.has-open-dropdown {
      z-index: 50;
      border-color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .file-target-row,
    [data-theme="dark"] .file-target-row {
      background: #12141A;
      border-color: rgba(255, 255, 255, 0.08);
    }

    .file-target-row-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .file-target-name {
      font-size: 12px;
      font-weight: 500;
      color: #0F172A;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
    }

    :host-context([data-theme="dark"]) .file-target-name,
    [data-theme="dark"] .file-target-name {
      color: #F8FAFC;
    }

    .file-target-pill {
      font-size: 10px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 4px;
      background: rgba(0, 0, 0, 0.06);
      color: #64748B;
      flex-shrink: 0;
      line-height: 1.2;
    }

    :host-context([data-theme="dark"]) .file-target-pill,
    [data-theme="dark"] .file-target-pill {
      background: rgba(255, 255, 255, 0.1);
      color: #94A3B8;
    }

    .file-name-with-icon {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1;
    }

    .file-row-format-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }

    .file-row-format-icon.is-pdf { color: #EF4444; }
    .file-row-format-icon.is-sheet { color: #10B981; }
    .file-row-format-icon.is-presentation { color: #F97316; }
    .file-row-format-icon.is-doc { color: #2563EB; }
    .file-row-format-icon.is-markdown { color: #0284C7; }
    .file-row-format-icon.is-json { color: #D97706; }
    .file-row-format-icon.is-html { color: #EA580C; }
    .file-row-format-icon.is-yaml { color: #7C3AED; }
    .file-row-format-icon.is-xml { color: #0284C7; }
    .file-row-format-icon.is-image { color: #8B5CF6; }
    .file-row-format-icon.is-srt,
    .file-row-format-icon.is-vtt { color: var(--tool-accent, #2563EB); }
    .file-row-format-icon.is-neutral { color: #64748B; }

    .file-target-select-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .file-target-label {
      font-size: 11px;
      font-weight: 500;
      color: #64748B;
      flex-shrink: 0;
      white-space: nowrap;
    }

    :host-context([data-theme="dark"]) .file-target-label,
    [data-theme="dark"] .file-target-label {
      color: #94A3B8;
    }

    /* Custom Dropdown Trigger & Panel */
    .custom-dropdown-container {
      position: relative;
      flex: 1;
      width: 100%;
    }

    .custom-dropdown-trigger {
      width: 100%;
      height: 32px;
      border-radius: 6px;
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      color: #0F172A;
      padding: 0 8px;
      font-size: 11.5px;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: space-between;
      cursor: pointer;
      transition: all 0.15s ease;
      box-sizing: border-box;
      text-align: left;
    }

    :host-context([data-theme="dark"]) .custom-dropdown-trigger,
    [data-theme="dark"] .custom-dropdown-trigger {
      background: #111318;
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    .custom-dropdown-trigger:hover,
    .custom-dropdown-trigger.is-open {
      border-color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .custom-dropdown-trigger:hover,
    :host-context([data-theme="dark"]) .custom-dropdown-trigger.is-open,
    [data-theme="dark"] .custom-dropdown-trigger:hover,
    [data-theme="dark"] .custom-dropdown-trigger.is-open {
      border-color: #60A5FA;
    }

    .trigger-label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
    }

    .trigger-label.is-placeholder {
      color: #94A3B8;
    }

    .trigger-chevron {
      color: #94A3B8;
      transition: transform var(--ts-motion-chevron-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1));
      flex-shrink: 0;
      margin-left: 6px;
    }

    .trigger-chevron.is-rotated {
      transform: rotate(180deg);
    }

    .custom-dropdown-panel {
      position: absolute;
      top: calc(100% + 4px);
      left: 0;
      right: 0;
      z-index: 70;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 4px 10px -2px rgba(0, 0, 0, 0.04);
      max-height: 320px;
      overflow-y: auto;
      padding: 4px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      box-sizing: border-box;
      transform-origin: top center;
      animation: csDropdownOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .custom-dropdown-panel.opens-upward {
      top: auto;
      bottom: calc(100% + 4px);
      transform-origin: bottom center;
      box-shadow: 0 -10px 25px -5px rgba(0, 0, 0, 0.12), 0 -4px 10px -2px rgba(0, 0, 0, 0.04);
    }

    .custom-dropdown-panel.is-closing {
      animation: csDropdownClose var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      pointer-events: none;
    }

    .custom-dropdown-panel .custom-dropdown-item {
      animation: csDropdownOpen var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) backwards;
      animation-delay: calc(var(--item-index, 0) * var(--ts-motion-stagger, 20ms));
    }

    .custom-dropdown-panel.is-closing .custom-dropdown-item {
      animation: none;
    }

    :host-context([data-theme="dark"]) .custom-dropdown-panel,
    [data-theme="dark"] .custom-dropdown-panel {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      box-shadow: 0 12px 30px -4px rgba(0, 0, 0, 0.6);
    }

    .custom-dropdown-item {
      width: 100%;
      padding: 6px 8px;
      border-radius: 5px;
      border: none;
      background: transparent;
      color: #0F172A;
      font-size: 11.5px;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      cursor: pointer;
      text-align: left;
      transition: background 0.12s ease, color 0.12s ease;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .custom-dropdown-item,
    [data-theme="dark"] .custom-dropdown-item {
      color: #F8FAFC;
    }

    .custom-dropdown-item:hover {
      background: #F1F5F9;
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .custom-dropdown-item:hover,
    [data-theme="dark"] .custom-dropdown-item:hover {
      background: #27272A;
      color: #60A5FA;
    }

    .custom-dropdown-item.is-selected {
      background: var(--tool-accent-soft, #EFF6FF);
      color: var(--tool-accent, #2563EB);
      font-weight: 600;
    }

    :host-context([data-theme="dark"]) .custom-dropdown-item.is-selected,
    [data-theme="dark"] .custom-dropdown-item.is-selected {
      background: rgba(59, 130, 246, 0.15);
      color: #60A5FA;
    }

    .item-format-name {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
    }

    .item-badges-group {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .item-recommended-badge {
      font-size: 9.5px;
      font-weight: 600;
      padding: 1px 5px;
      border-radius: 4px;
      background: rgba(37, 99, 235, 0.1);
      color: var(--tool-accent, #2563EB);
      border: 1px solid rgba(37, 99, 235, 0.2);
      flex-shrink: 0;
      line-height: 1.2;
    }

    :host-context([data-theme="dark"]) .item-recommended-badge,
    [data-theme="dark"] .item-recommended-badge {
      background: rgba(59, 130, 246, 0.18);
      color: #60A5FA;
      border-color: rgba(96, 165, 250, 0.35);
    }

    .file-target-missing-hint {
      font-size: 11px;
      color: #D97706;
      margin-top: 2px;
    }

    :host-context([data-theme="dark"]) .file-target-missing-hint,
    [data-theme="dark"] .file-target-missing-hint {
      color: #FBBF24;
    }

    /* Apply to all control */
    .apply-all-control {
      margin-bottom: 8px;
      padding: 8px 10px;
      background: rgba(37, 99, 235, 0.04);
      border: 1px dashed rgba(37, 99, 235, 0.3);
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    :host-context([data-theme="dark"]) .apply-all-control,
    [data-theme="dark"] .apply-all-control {
      background: rgba(59, 130, 246, 0.06);
      border-color: rgba(96, 165, 250, 0.3);
    }

    .apply-all-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .apply-all-label,
    [data-theme="dark"] .apply-all-label {
      color: #60A5FA;
    }

    .apply-all-control .custom-select {
      height: 32px;
      font-size: 11.5px;
      padding: 0 28px 0 8px;
    }

    .header-right-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .reset-link-btn {
      font-size: 10px;
      color: #64748B;
      background: transparent;
      border: none;
      cursor: pointer;
      padding: 0;
      text-decoration: underline;
    }

    :host-context([data-theme="dark"]) .reset-link-btn,
    [data-theme="dark"] .reset-link-btn {
      color: #94A3B8;
    }

    .reset-link-btn:hover {
      color: var(--tool-accent, #2563EB);
    }

    .page-size-segmented {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px;
    }

    .combine-mode-segmented {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }

    .combine-mode-question {
      margin: 0 0 8px 0;
      font-size: 12px;
      font-weight: 500;
      line-height: 1.35;
      color: #334155;
    }

    :host-context([data-theme="dark"]) .combine-mode-question,
    [data-theme="dark"] .combine-mode-question {
      color: #CBD5E1;
    }

    .combine-mode-hint {
      margin: 6px 0 0 0;
      font-size: 11px;
      line-height: 1.35;
      color: #475569;
    }

    :host-context([data-theme="dark"]) .combine-mode-hint,
    [data-theme="dark"] .combine-mode-hint {
      color: #94A3B8;
    }

    .page-size-pill {
      height: 32px;
      border-radius: 8px;
      border: 1px solid #CBD5E1;
      background: #FFFFFF;
      color: #1E293B;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
    }

    :host-context([data-theme="dark"]) .page-size-pill,
    [data-theme="dark"] .page-size-pill {
      border-color: rgba(255, 255, 255, 0.14);
      background: #27272A;
      color: #E2E8F0;
    }

    .page-size-pill.is-active {
      border-color: var(--tool-accent, #2563EB);
      background: rgba(37, 99, 235, 0.1);
      color: var(--tool-accent, #1D4ED8);
    }

    :host-context([data-theme="dark"]) .page-size-pill.is-active,
    [data-theme="dark"] .page-size-pill.is-active {
      border-color: #60A5FA;
      background: rgba(59, 130, 246, 0.2);
      color: #93C5FD;
    }

    .page-size-pill:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .format-badge-recommended {
      font-size: 9.5px;
      font-weight: 700;
      color: #10B981;
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.25);
      padding: 1px 6px;
      border-radius: 4px;
      letter-spacing: 0.02em;
    }

    /* Format chips grid */
    .format-chips-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 4px;
    }

    .format-chip-btn {
      height: 30px;
      border-radius: 6px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      color: #0F172A;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
    }

    :host-context([data-theme="dark"]) .format-chip-btn,
    [data-theme="dark"] .format-chip-btn {
      background: rgba(255, 255, 255, 0.04);
      border-color: rgba(255, 255, 255, 0.08);
      color: #F8FAFC;
    }

    .format-chip-btn:hover {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .format-chip-btn:hover,
    [data-theme="dark"] .format-chip-btn:hover {
      border-color: var(--tool-accent, #3B82F6);
      color: var(--tool-accent, #3B82F6);
    }

    .format-chip-btn.is-active {
      background: var(--tool-accent-soft, #EFF6FF);
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
      font-weight: 700;
    }

    :host-context([data-theme="dark"]) .format-chip-btn.is-active,
    [data-theme="dark"] .format-chip-btn.is-active {
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.14));
      border-color: var(--tool-accent, #3B82F6);
      color: var(--tool-accent, #3B82F6);
    }

    .extra-format-wrap {
      margin-top: 2px;
    }

    .beta-badge {
      font-size: 8px;
      font-weight: 700;
      color: #F59E0B;
      background: rgba(245, 158, 11, 0.12);
      border: 1px solid rgba(245, 158, 11, 0.3);
      padding: 1px 4px;
      border-radius: 3px;
      margin-left: 4px;
      line-height: 1;
    }

    .beta-notice-banner {
      margin-top: 6px;
      padding: 6px 10px;
      border-radius: 6px;
      background: rgba(245, 158, 11, 0.08);
      border: 1px solid rgba(245, 158, 11, 0.25);
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: #92400E;
    }

    :host-context([data-theme="dark"]) .beta-notice-banner,
    [data-theme="dark"] .beta-notice-banner,
    :host-context(.dark) .beta-notice-banner,
    .dark .beta-notice-banner {
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.3);
      color: #FDE68A;
    }

    .beta-tag {
      font-size: 9px;
      font-weight: 700;
      color: #D97706;
      background: rgba(245, 158, 11, 0.18);
      padding: 1px 4px;
      border-radius: 3px;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .beta-tag,
    [data-theme="dark"] .beta-tag,
    :host-context(.dark) .beta-tag,
    .dark .beta-tag {
      color: #FBBF24;
      background: rgba(245, 158, 11, 0.25);
    }

    .beta-limit-text {
      line-height: 1.3;
      flex: 1;
    }

    /* Popular conversions / target pills */
    .target-presets-row {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }

    .target-pill-btn {
      font-size: 10px;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 4px;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      color: #475569;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    :host-context([data-theme="dark"]) .target-pill-btn,
    [data-theme="dark"] .target-pill-btn {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.1);
      color: #CBD5E1;
    }

    .target-pill-btn:hover {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .target-pill-btn:hover,
    [data-theme="dark"] .target-pill-btn:hover {
      border-color: var(--tool-accent, #3B82F6);
      color: var(--tool-accent, #3B82F6);
    }

    .target-pill-btn.is-active {
      background: var(--tool-accent-soft, #EFF6FF);
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
      font-weight: 700;
    }

    :host-context([data-theme="dark"]) .target-pill-btn.is-active,
    [data-theme="dark"] .target-pill-btn.is-active {
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.14));
      border-color: var(--tool-accent, #3B82F6);
      color: var(--tool-accent, #3B82F6);
    }

    /* Quality Slider */
    .selected-quality-badge {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--tool-accent, #2563EB);
    }

    :host-context([data-theme="dark"]) .selected-quality-badge,
    [data-theme="dark"] .selected-quality-badge {
      color: var(--tool-accent, #3B82F6);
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
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      padding: 0 4px;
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

    /* Selects & Inputs */
    .select-wrapper {
      position: relative;
      width: 100%;
    }

    .custom-select {
      width: 100%;
      height: 36px;
      border-radius: 8px;
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      color: #0F172A;
      padding: 0 32px 0 10px;
      font-size: 12px;
      font-weight: 500;
      appearance: none;
      -webkit-appearance: none;
      outline: none;
      cursor: pointer;
      transition: all 0.15s ease;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .custom-select,
    [data-theme="dark"] .custom-select {
      background: #111318;
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    .custom-select:focus {
      border-color: var(--tool-accent, #2563EB);
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15);
    }

    .select-arrow-icon {
      position: absolute;
      right: 10px;
      top: 50%;
      transform: translateY(-50%);
      pointer-events: none;
      color: #94A3B8;
    }

    /* Custom dimensions row */
    .custom-dims-row {
      display: flex;
      align-items: center;
      gap: 6px;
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
      width: 100%;
      border: none;
      background: transparent;
      outline: none;
      font-size: 11px;
      color: inherit;
    }

    .dim-unit {
      font-size: 10px;
      color: #94A3B8;
    }

    .dim-sep {
      color: #94A3B8;
      font-size: 12px;
    }

    /* Mode Segmented Control (Layout Fidelity) */
    .mode-segmented-control {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 3px;
      background: #F1F5F9;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      padding: 3px;
    }

    :host-context([data-theme="dark"]) .mode-segmented-control,
    [data-theme="dark"] .mode-segmented-control {
      background: #111318;
      border-color: rgba(255, 255, 255, 0.08);
    }

    .mode-segment-btn {
      height: 28px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: #64748B;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: all 0.15s ease;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      padding: 0 4px;
    }

    :host-context([data-theme="dark"]) .mode-segment-btn,
    [data-theme="dark"] .mode-segment-btn {
      color: #94A3B8;
    }

    .mode-segment-btn.is-active {
      background: #FFFFFF;
      color: #0F172A;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);
    }

    :host-context([data-theme="dark"]) .mode-segment-btn.is-active,
    [data-theme="dark"] .mode-segment-btn.is-active {
      background: #27272A;
      color: #FFFFFF;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
    }

    /* Transforms */
    .tool-btn-group {
      display: flex;
      gap: 6px;
    }

    .transform-btn {
      flex: 1;
      height: 28px;
      border-radius: 6px;
      background: #F8FAFC;
      border: 1px solid #E2E8F0;
      color: #475569;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      transition: all 0.15s;
    }

    :host-context([data-theme="dark"]) .transform-btn,
    [data-theme="dark"] .transform-btn {
      background: rgba(255, 255, 255, 0.04);
      border-color: rgba(255, 255, 255, 0.08);
      color: #CBD5E1;
    }

    .transform-btn:hover {
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    .transform-btn.is-active {
      background: var(--tool-accent-soft, #EFF6FF);
      border-color: var(--tool-accent, #2563EB);
      color: var(--tool-accent, #2563EB);
    }

    /* Checkboxes & page range */
    .checkboxes-stack {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .checkbox-row {
      display: flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
    }

    .native-checkbox {
      width: 15px;
      height: 15px;
      accent-color: var(--tool-accent, #2563EB);
      cursor: pointer;
    }

    .checkbox-text {
      font-size: 11.5px;
      color: #334155;
    }

    :host-context([data-theme="dark"]) .checkbox-text,
    [data-theme="dark"] .checkbox-text {
      color: #CBD5E1;
    }

    .page-range-wrap {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 4px;
    }

    .field-sub-label {
      font-size: 10.5px;
      font-weight: 600;
      color: #64748B;
    }

    .custom-text-input {
      height: 32px;
      border-radius: 6px;
      border: 1px solid #CBD5E1;
      background: #FFFFFF;
      padding: 0 8px;
      font-size: 11.5px;
      color: #0F172A;
      outline: none;
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .custom-text-input,
    [data-theme="dark"] .custom-text-input {
      background: #111318;
      border-color: rgba(255, 255, 255, 0.12);
      color: #F8FAFC;
    }

    .custom-text-input:focus {
      border-color: var(--tool-accent, #2563EB);
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.15);
    }

    .custom-text-input.has-error {
      border-color: #EF4444;
    }

    .field-error-msg {
      font-size: 10.5px;
      color: #EF4444;
    }

    .empty-formats-msg {
      padding: 8px 10px;
      border-radius: 6px;
      background: rgba(239, 68, 68, 0.08);
      border: 1px solid rgba(239, 68, 68, 0.2);
      color: #EF4444;
      font-size: 11px;
    }

    /* ── Action Footer ── */
    .sidebar-action-footer {
      flex-shrink: 0;
      border-top: 1px solid #F1F5F9;
      padding-top: 12px;
      margin-top: 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    :host-context([data-theme="dark"]) .sidebar-action-footer,
    [data-theme="dark"] .sidebar-action-footer {
      border-top-color: rgba(255, 255, 255, 0.08);
    }

    .sidebar-primary-cta {
      width: 100%;
      height: 42px;
      border-radius: 10px;
      background: var(--tool-accent, #2563EB);
      color: var(--tool-accent-contrast, #FFFFFF);
      font-size: 13.5px;
      font-weight: 700;
      border: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      transition: all 0.15s cubic-bezier(0.16, 1, 0.3, 1);
      box-sizing: border-box;
    }

    :host-context([data-theme="dark"]) .sidebar-primary-cta,
    [data-theme="dark"] .sidebar-primary-cta {
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
    }

    .sidebar-primary-cta:hover:not(:disabled) {
      filter: brightness(1.08);
    }

    .sidebar-primary-cta:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .spinner-circle-sm {
      width: 16px;
      height: 16px;
      border: 2px solid rgba(255, 255, 255, 0.25);
      border-top-color: currentColor;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }

    @keyframes spin {
      to { transform: rotate(360deg); }
    }

    .disabled-reason-text {
      font-size: 11px;
      color: #EF4444;
      text-align: center;
      margin: 0;
    }

    /* ── Inaccuracy Notice Row & Dialog ── */
    .inaccuracy-notice-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 6px 10px;
      border-radius: 8px;
      background: rgba(245, 158, 11, 0.08);
      border: 1px solid rgba(245, 158, 11, 0.2);
      box-sizing: border-box;
      margin-top: 4px;
    }

    :host-context([data-theme="dark"]) .inaccuracy-notice-row,
    [data-theme="dark"] .inaccuracy-notice-row {
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.25);
    }

    .inaccuracy-notice-text {
      font-size: 11.5px;
      color: #B45309;
      line-height: 1.3;
      text-align: center;
    }

    :host-context([data-theme="dark"]) .inaccuracy-notice-text,
    [data-theme="dark"] .inaccuracy-notice-text {
      color: #FBBF24;
    }

    .inaccuracy-help-btn {
      width: 17px;
      height: 17px;
      min-width: 17px;
      border-radius: 50%;
      border: 1px solid rgba(180, 83, 9, 0.4);
      background: transparent;
      color: #B45309;
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
      line-height: 1;
      transition: all 0.15s ease;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .inaccuracy-help-btn,
    [data-theme="dark"] .inaccuracy-help-btn {
      border-color: rgba(251, 191, 36, 0.4);
      color: #FBBF24;
    }

    .inaccuracy-help-btn:hover {
      background: #B45309;
      color: #FFFFFF;
    }

    :host-context([data-theme="dark"]) .inaccuracy-help-btn:hover,
    [data-theme="dark"] .inaccuracy-help-btn:hover {
      background: #FBBF24;
      color: #18181B;
    }

    .inaccuracy-help-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1000;
      background: rgba(15, 23, 42, 0.5);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      box-sizing: border-box;
      animation: csModalFadeIn var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .inaccuracy-help-backdrop.is-closing {
      animation: csModalFadeOut var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
      pointer-events: none;
    }

    .inaccuracy-help-dialog {
      width: 100%;
      max-width: 440px;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 16px;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: csModalSlideIn var(--ts-motion-open-dur, 320ms) var(--ts-motion-open-ease, cubic-bezier(0.2, 0.8, 0.2, 1)) forwards;
    }

    .inaccuracy-help-dialog.is-closing {
      animation: csModalSlideOut var(--ts-motion-close-dur, 240ms) var(--ts-motion-close-ease, cubic-bezier(0.4, 0, 0.2, 1)) forwards;
    }

    :host-context([data-theme="dark"]) .inaccuracy-help-dialog,
    [data-theme="dark"] .inaccuracy-help-dialog {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.6);
    }

    .inaccuracy-dialog-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px 12px;
      border-bottom: 1px solid #F1F5F9;
    }

    :host-context([data-theme="dark"]) .inaccuracy-dialog-header,
    [data-theme="dark"] .inaccuracy-dialog-header {
      border-bottom-color: rgba(255, 255, 255, 0.08);
    }

    .inaccuracy-dialog-title {
      font-size: 15px;
      font-weight: 600;
      color: #0F172A;
      margin: 0;
    }

    :host-context([data-theme="dark"]) .inaccuracy-dialog-title,
    [data-theme="dark"] .inaccuracy-dialog-title {
      color: #FFFFFF;
    }

    .inaccuracy-dialog-close {
      width: 28px;
      height: 28px;
      border-radius: 6px;
      border: none;
      background: transparent;
      color: #64748B;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      padding: 0;
    }

    :host-context([data-theme="dark"]) .inaccuracy-dialog-close,
    [data-theme="dark"] .inaccuracy-dialog-close {
      color: #94A3B8;
    }

    .inaccuracy-dialog-close:hover {
      background: #F1F5F9;
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .inaccuracy-dialog-close:hover,
    [data-theme="dark"] .inaccuracy-dialog-close:hover {
      background: #27272A;
      color: #FFFFFF;
    }

    .inaccuracy-dialog-body {
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      max-height: 60vh;
      overflow-y: auto;
    }

    .inaccuracy-summary {
      font-size: 13px;
      color: #475569;
      line-height: 1.5;
      margin: 0;
    }

    :host-context([data-theme="dark"]) .inaccuracy-summary,
    [data-theme="dark"] .inaccuracy-summary {
      color: #CBD5E1;
    }

    .inaccuracy-section {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .inaccuracy-section-title {
      font-size: 12px;
      font-weight: 600;
      color: #0F172A;
    }

    :host-context([data-theme="dark"]) .inaccuracy-section-title,
    [data-theme="dark"] .inaccuracy-section-title {
      color: #F8FAFC;
    }

    .inaccuracy-list {
      margin: 0;
      padding-left: 18px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .inaccuracy-list li {
      font-size: 12.5px;
      color: #64748B;
      line-height: 1.4;
    }

    :host-context([data-theme="dark"]) .inaccuracy-list li,
    [data-theme="dark"] .inaccuracy-list li {
      color: #94A3B8;
    }

    .inaccuracy-dialog-footer {
      padding: 12px 20px 16px;
      display: flex;
      justify-content: flex-end;
      border-top: 1px solid #F1F5F9;
    }

    :host-context([data-theme="dark"]) .inaccuracy-dialog-footer,
    [data-theme="dark"] .inaccuracy-dialog-footer {
      border-top-color: rgba(255, 255, 255, 0.08);
    }

    .inaccuracy-done-btn {
      padding: 7px 16px;
      border-radius: 8px;
      background: var(--tool-accent, #2563EB);
      color: #FFFFFF;
      font-size: 12.5px;
      font-weight: 600;
      border: none;
      cursor: pointer;
      transition: filter 0.15s ease;
    }

    .inaccuracy-done-btn:hover {
      filter: brightness(1.08);
    }

    @keyframes csDropdownOpen {
      from {
        opacity: 0;
        transform: scale(0.96) translateY(6px);
      }
      to {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
    }

    @keyframes csDropdownClose {
      from {
        opacity: 1;
        transform: scale(1) translateY(0);
      }
      to {
        opacity: 0;
        transform: scale(0.96) translateY(6px);
      }
    }

    @keyframes csModalFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes csModalFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @keyframes csModalSlideIn {
      from { opacity: 0; transform: translateY(16px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @keyframes csModalSlideOut {
      from { opacity: 1; transform: translateY(0); }
      to { opacity: 0; transform: translateY(16px); }
    }

    @keyframes csReducedFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes csReducedFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .custom-dropdown-panel,
      .custom-dropdown-panel .custom-dropdown-item,
      .inaccuracy-help-backdrop,
      .inaccuracy-help-dialog {
        animation: csReducedFadeIn var(--ts-motion-reduced-dur, 80ms) linear forwards !important;
        transform: none !important;
      }
      .custom-dropdown-panel.is-closing,
      .inaccuracy-help-backdrop.is-closing,
      .inaccuracy-help-dialog.is-closing {
        animation: csReducedFadeOut var(--ts-motion-reduced-dur, 80ms) linear forwards !important;
        transform: none !important;
      }
      .trigger-chevron {
        transition-duration: 0ms !important;
      }
    }
  `]
})
export class ConversionSettingsComponent {
  readonly files = input.required<FileJobItem[]>();
  readonly options = input.required<ConversionOptions>();
  readonly capabilities = input<ConversionCapability[]>([]);
  readonly isConverting = input<boolean>(false);
  readonly pageRangeError = input<string | null>(null);
  readonly zipDownloadUrl = input<string | null>(null);
  readonly showImageCombinePrompt = input<boolean>(false);

  readonly optionsChange = output<ConversionOptions>();
  readonly convert = output<void>();
  readonly fileTargetChange = output<{ fileId: string; targetFormat: string }>();
  readonly applyTargetToAll = output<{ sourceFormat: string; targetFormat: string }>();
  readonly imageCombineModeChange = output<'per-image' | 'combine'>();

  readonly qualityPresets = QUALITY_PRESETS;
  readonly fidelityOptions = DOCUMENT_CONVERTER_CONFIG.fidelityOptions;

  readonly isInaccuracyHelpOpen = signal<boolean>(false);
  readonly isInaccuracyHelpClosing = signal<boolean>(false);
  private inaccuracyCloseTimer: ReturnType<typeof setTimeout> | null = null;

  private isReducedMotion(): boolean {
    return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }

  readonly hasLossyConversion = computed<boolean>(() => {
    return this.files().some(f => isLossyConversion(f.sourceFormat, this.getFileTarget(f), f.structureReport?.hasScannedPages));
  });

  readonly currentLossyHelp = computed<InaccuracyHelpInfo | null>(() => {
    const f = this.files().find(item => isLossyConversion(item.sourceFormat, this.getFileTarget(item), item.structureReport?.hasScannedPages));
    return f ? getInaccuracyHelp(f.sourceFormat, this.getFileTarget(f), f.structureReport?.hasScannedPages) : null;
  });

  toggleInaccuracyHelp(event?: Event): void {
    event?.stopPropagation();
    if (this.isInaccuracyHelpOpen()) {
      this.closeInaccuracyHelp();
    } else {
      if (this.inaccuracyCloseTimer) clearTimeout(this.inaccuracyCloseTimer);
      this.inaccuracyCloseTimer = null;
      this.isInaccuracyHelpClosing.set(false);
      this.isInaccuracyHelpOpen.set(true);
    }
  }

  closeInaccuracyHelp(immediate = false): void {
    if (!this.isInaccuracyHelpOpen() && !this.isInaccuracyHelpClosing()) return;
    if (immediate) {
      if (this.inaccuracyCloseTimer) clearTimeout(this.inaccuracyCloseTimer);
      this.inaccuracyCloseTimer = null;
      this.isInaccuracyHelpClosing.set(false);
      this.isInaccuracyHelpOpen.set(false);
      return;
    }
    this.isInaccuracyHelpOpen.set(false);
    this.isInaccuracyHelpClosing.set(true);
    if (this.inaccuracyCloseTimer) clearTimeout(this.inaccuracyCloseTimer);
    this.inaccuracyCloseTimer = setTimeout(() => {
      this.isInaccuracyHelpClosing.set(false);
      this.inaccuracyCloseTimer = null;
    }, this.isReducedMotion() ? 80 : 240);
  }

  getFileTarget(f: FileJobItem): string {
    return (f.customOptions?.targetFormat || f.targetFormat || '').toLowerCase();
  }

  readonly allFilesHaveValidTarget = computed<boolean>(() => {
    const list = this.files();
    if (list.length === 0) return false;
    return list.every(f => Boolean(this.getFileTarget(f)));
  });

  // Active target format (reads from global options)
  readonly currentTarget = computed<string>(() => {
    return this.options().targetFormat || 'pdf';
  });

  // Current quality
  readonly currentQuality = computed<number>(() => {
    return this.options().quality ?? 85;
  });

  // Current DPI
  readonly currentDpi = computed<number>(() => {
    return this.options().dpi ?? 200;
  });

  // Current Resize Mode
  readonly currentResizeMode = computed<'none' | 'maxWidth' | 'maxHeight' | 'custom'>(() => {
    const opts = this.options();
    return opts.resizeMode || (opts.resizeDimension ? 'maxWidth' : 'none');
  });

  // Unique source formats among active files (canonicalized so .jpg and .jpeg unify cleanly)
  readonly sourceFormats = computed<string[]>(() => {
    return Array.from(new Set(this.files().map(f => normalizeTargetFormat(f.sourceFormat || ''))));
  });

  // Available common target formats for all selected inputs
  readonly availableTargetFormats = computed<TargetFormatOption[]>(() => {
    const sources = this.sourceFormats();
    if (sources.length === 0) return [];
    const common = computeCommonTestedTargets(sources, this.capabilities());
    return common.map(ext => getTargetFormatMeta(ext, this.capabilities()));
  });

  // BEST / RECOMMENDED Target Format
  readonly recommendedTargetFormat = computed<string | null>(() => {
    const targets = this.availableTargetFormats().map(t => t.format);
    return computeRecommendedTarget(this.sourceFormats(), targets, this.capabilities());
  });

  // Current Beta limit if active format is beta
  readonly currentBetaLimit = computed<string | null>(() => {
    const cur = this.currentTarget().toLowerCase();
    const opt = this.availableTargetFormats().find(t => t.format === cur);
    return opt?.isBeta ? (opt.limitDescription || 'Format conversion in beta. Limits may apply.') : null;
  });

  // Split targets into top 4 chips and remainder into More dropdown
  readonly topTargetFormats = computed<TargetFormatOption[]>(() => {
    const all = this.availableTargetFormats();
    const rec = this.recommendedTargetFormat();
    // Sort so recommended target is first in top chips
    const sorted = [...all].sort((a, b) => {
      if (a.format === rec) return -1;
      if (b.format === rec) return 1;
      return 0;
    });
    return sorted.slice(0, 4);
  });

  readonly extraTargetFormats = computed<TargetFormatOption[]>(() => {
    const top = new Set(this.topTargetFormats().map(t => t.format));
    return this.availableTargetFormats().filter(t => !top.has(t.format));
  });

  readonly isExtraTargetSelected = computed<boolean>(() => {
    const cur = this.currentTarget().toLowerCase();
    return this.extraTargetFormats().some(t => t.format === cur);
  });

  // Valid popular conversion pairs for current inputs (valid for EVERY selected input type)
  readonly validPopularConversions = computed<PopularConversionItem[]>(() => {
    const sources = this.sourceFormats();
    const available = new Set(this.availableTargetFormats().map(t => t.format.toLowerCase()));
    if (sources.length === 0 || available.size === 0) return [];

    const caps = this.capabilities();
    if (caps && caps.length > 0) {
      const matches: PopularConversionItem[] = [];
      const testedOutputs = Array.from(available);
      for (const target of testedOutputs) {
        const supportedByAll = sources.every(src =>
          caps.some(c => normalizeTargetFormat(c.inputType) === normalizeTargetFormat(src) && c.outputType.toLowerCase() === target && (c.status === 'tested' || c.status === 'stable'))
        );
        if (!supportedByAll) continue;

        const primaryCap = caps.find(c => sources.includes(normalizeTargetFormat(c.inputType)) && c.outputType.toLowerCase() === target);
        const usage = primaryCap?.usage || primaryCap?.recommendationScore || 50;
        const isBeta = primaryCap?.tier === 'beta';
        const limitDesc = primaryCap?.limitDescription;
        const srcLabel = formatDisplayLabel(sources[0]);
        const tgtLabel = formatDisplayLabel(target);
        const label = sources.length === 1 ? `${srcLabel} → ${tgtLabel}` : `→ ${tgtLabel}`;

        matches.push({
          inputFormats: sources,
          target,
          label,
          usage,
          isBeta,
          limitDescription: limitDesc
        });
      }
      if (matches.length > 0) {
        return matches.sort((a, b) => (b.usage ?? 0) - (a.usage ?? 0)).slice(0, 8);
      }
    }

    return POPULAR_CONVERSIONS_LIST.filter(p => {
      const validForEveryInput = sources.every(src => p.inputFormats.includes(src.toLowerCase()));
      const matchesTarget = available.has(p.target.toLowerCase());
      return validForEveryInput && matchesTarget;
    });
  });

  // Section visibility conditions (shown only when at least one selected file needs that setting)
  readonly currentImageCombineMode = computed<'per-image' | 'combine'>(() => {
    return this.options().imageCombineMode === 'combine' ? 'combine' : 'per-image';
  });

  readonly pdfPageSizeOptions: { id: 'native' | 'a4' | 'letter'; label: string }[] = [
    { id: 'native', label: 'Native size' },
    { id: 'a4', label: 'A4' },
    { id: 'letter', label: 'Letter' }
  ];

  readonly currentPdfPageSize = computed<'native' | 'a4' | 'letter'>(() => {
    return this.options().pdfPageSize || 'native';
  });

  readonly showImageToPdfPageSizeControl = computed<boolean>(() => {
    return this.files().some(f => {
      const src = normalizeTargetFormat(f.sourceFormat || '');
      const tgt = this.getFileTarget(f);
      return IMAGE_INPUT_FORMATS.has(src) && tgt === 'pdf';
    });
  });

  readonly showQualityControl = computed<boolean>(() => {
    return this.files().some(f => LOSSY_IMAGE_FORMATS.has(this.getFileTarget(f)));
  });

  readonly showResizeControl = computed<boolean>(() => {
    return this.files().some(f => IMAGE_OUTPUT_FORMATS.has(this.getFileTarget(f)));
  });

  readonly showDpiControl = computed<boolean>(() => {
    return this.files().some(f => {
      const src = (f.sourceFormat || '').toLowerCase();
      const out = this.getFileTarget(f);
      return ['pdf', 'pptx', 'ppt', 'odp'].includes(src) && IMAGE_OUTPUT_FORMATS.has(out);
    });
  });

  readonly showFidelityControl = computed<boolean>(() => {
    return this.files().some(f => DOCX_FAMILY_OUTPUTS.has(this.getFileTarget(f)));
  });

  readonly showKeepImagesControl = computed<boolean>(() => {
    return this.files().some(f => EMBEDDED_IMAGE_OUTPUTS.has(this.getFileTarget(f)));
  });

  readonly showOcrControl = computed<boolean>(() => {
    return this.files().some(f => Boolean(f.structureReport?.hasScannedPages) || ['pdf', 'png', 'jpg', 'jpeg'].includes((f.sourceFormat || '').toLowerCase()));
  });

  readonly showPageRangeControl = computed<boolean>(() => {
    return this.files().some(f => ['pdf', 'docx', 'doc', 'pptx', 'ppt', 'odt', 'odp'].includes((f.sourceFormat || '').toLowerCase()));
  });

  readonly showOptionsSection = computed<boolean>(() => {
    return this.showKeepImagesControl() || this.showOcrControl() || this.showPageRangeControl();
  });

  readonly showTransformsControl = computed<boolean>(() => {
    const allInputsImages = this.sourceFormats().every(s => IMAGE_OUTPUT_FORMATS.has(s));
    return allInputsImages && this.files().some(f => IMAGE_OUTPUT_FORMATS.has(this.getFileTarget(f)));
  });

  readonly showDeliveryControl = computed<boolean>(() => {
    return this.files().length > 1;
  });

  readonly testedTargetsBySource = computed<Record<string, { format: string; label: string; isRecommended: boolean; isBeta: boolean }[]>>(() => {
    const caps = this.capabilities();
    const map: Record<string, { format: string; label: string; isRecommended: boolean; isBeta: boolean }[]> = {};
    const sources = Array.from(new Set(this.files().map(f => normalizeTargetFormat(f.sourceFormat || ''))));

    for (const src of sources) {
      const matching = caps.filter(c => normalizeTargetFormat(c.inputType) === src && (c.status === 'tested' || c.status === 'stable'));
      let targetFormats: string[] = [];
      if (matching.length > 0) {
        targetFormats = Array.from(new Set(matching.map(c => c.outputType.toLowerCase())));
      } else if (FALLBACK_TESTED_TARGETS[src]) {
        targetFormats = FALLBACK_TESTED_TARGETS[src];
      }
      targetFormats = filterAllowedTargetsForSource(src, targetFormats);

      const recTarget = computeRecommendedTarget([src], targetFormats, caps) || targetFormats[0];

      map[src] = targetFormats.map(fmt => {
        const meta = TARGET_FORMAT_METADATA[fmt];
        const label = meta ? (hasI18nKey(meta.label) ? tKey(meta.label) : meta.label) : `${fmt.toUpperCase()} (.${fmt})`;
        const cap = matching.find(c => c.outputType.toLowerCase() === fmt);
        const isBeta = Boolean(cap?.tier === 'beta' || cap?.status === 'beta' || this.isKnownBetaPair(src, fmt));
        return {
          format: fmt,
          label,
          isRecommended: fmt === recTarget,
          isBeta
        };
      });
    }
    return map;
  });

  getTestedTargetsForFile(file: FileJobItem): { format: string; label: string; isRecommended: boolean; isBeta: boolean }[] {
    const src = normalizeTargetFormat(file.sourceFormat || '');
    const cached = this.testedTargetsBySource()[src];
    if (cached) return cached;

    const caps = this.capabilities();
    const matching = caps.filter(c => normalizeTargetFormat(c.inputType) === src && (c.status === 'tested' || c.status === 'stable'));
    let targetFormats: string[] = [];
    if (matching.length > 0) {
      targetFormats = Array.from(new Set(matching.map(c => c.outputType.toLowerCase())));
    } else if (FALLBACK_TESTED_TARGETS[src]) {
      targetFormats = FALLBACK_TESTED_TARGETS[src];
    }
    targetFormats = filterAllowedTargetsForSource(src, targetFormats);

    const recTarget = computeRecommendedTarget([src], targetFormats, caps) || targetFormats[0];

    return targetFormats.map(fmt => {
      const meta = TARGET_FORMAT_METADATA[fmt];
      const label = meta ? (hasI18nKey(meta.label) ? tKey(meta.label) : meta.label) : `${fmt.toUpperCase()} (.${fmt})`;
      const cap = matching.find(c => c.outputType.toLowerCase() === fmt);
      const isBeta = Boolean(cap?.tier === 'beta' || cap?.status === 'beta' || this.isKnownBetaPair(src, fmt));
      return {
        format: fmt,
        label,
        isRecommended: fmt === recTarget,
        isBeta
      };
    });
  }

  isBetaTargetSelected(file: FileJobItem): boolean {
    const tgt = this.getFileTarget(file);
    if (!tgt) return false;
    const list = this.getTestedTargetsForFile(file);
    return Boolean(list.find(o => o.format === tgt)?.isBeta);
  }

  private isKnownBetaPair(src: string, tgt: string): boolean {
    const betaPairs = new Set([
      'pdf->docx', 'pdf->xlsx', 'pdf->doc', 'pdf->odt', 'pdf->html', 'pdf->rtf',
      'docx->md', 'doc->md', 'odt->md', 'rtf->md'
    ]);
    return betaPairs.has(`${src.toLowerCase()}->${tgt.toLowerCase()}`);
  }

  readonly allFilesShareType = computed<boolean>(() => {
    const list = this.files();
    if (list.length <= 1) return false;
    return this.availableTargetFormats().length > 0;
  });

  readonly sharedSourceType = computed<string>(() => {
    const list = this.files();
    if (list.length === 0) return '';
    const first = normalizeTargetFormat(list[0].sourceFormat || '');
    return list.every(f => normalizeTargetFormat(f.sourceFormat || '') === first) ? first : '';
  });

  readonly sharedTypeTargets = computed<{ format: string; label: string; isRecommended: boolean; isBeta: boolean }[]>(() => {
    const list = this.files();
    if (list.length === 0) return [];
    const exactSource = this.sharedSourceType();
    if (exactSource) {
      return this.getTestedTargetsForFile(list[0]);
    }
    const common = computeCommonTestedTargets(this.sourceFormats(), this.capabilities());
    const recTarget = computeRecommendedTarget(this.sourceFormats(), common, this.capabilities()) || common[0];
    return common.map(fmt => {
      const meta = TARGET_FORMAT_METADATA[fmt];
      return {
        format: fmt,
        label: meta ? (hasI18nKey(meta.label) ? tKey(meta.label) : meta.label) : `${fmt.toUpperCase()} (.${fmt})`,
        isRecommended: fmt === recTarget,
        isBeta: false
      };
    });
  });

  readonly openDropdownId = signal<string | null>(null);
  readonly closingDropdownId = signal<string | null>(null);
  private dropdownCloseTimer: ReturnType<typeof setTimeout> | null = null;

  isDropdownOpeningUpwards(fileId: string): boolean {
    if (typeof window !== 'undefined') {
      const el = document.getElementById('dropdown-wrap-' + fileId);
      if (el) {
        const rect = el.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        if (spaceBelow < 260) {
          return true;
        }
      }
    }
    const list = this.files();
    if (list.length < 2) return false;
    const idx = list.findIndex(f => f.fileId === fileId);
    return idx >= 2;
  }

  toggleDropdown(id: string, event: Event): void {
    event.stopPropagation();
    if (this.openDropdownId() === id) {
      this.closeDropdown();
    } else {
      if (this.dropdownCloseTimer) {
        clearTimeout(this.dropdownCloseTimer);
        this.dropdownCloseTimer = null;
      }
      this.closingDropdownId.set(null);
      this.openDropdownId.set(id);
    }
  }

  closeDropdown(immediate = false): void {
    const current = this.openDropdownId();
    if (!current && !this.closingDropdownId()) return;
    if (immediate) {
      if (this.dropdownCloseTimer) clearTimeout(this.dropdownCloseTimer);
      this.dropdownCloseTimer = null;
      this.closingDropdownId.set(null);
      this.openDropdownId.set(null);
      return;
    }
    const targetToClose = current || this.closingDropdownId();
    this.openDropdownId.set(null);
    if (!targetToClose) return;
    this.closingDropdownId.set(targetToClose);
    if (this.dropdownCloseTimer) clearTimeout(this.dropdownCloseTimer);
    this.dropdownCloseTimer = setTimeout(() => {
      this.closingDropdownId.set(null);
      this.dropdownCloseTimer = null;
    }, this.isReducedMotion() ? 80 : 240);
  }

  selectFileTarget(fileId: string, targetFormat: string): void {
    this.fileTargetChange.emit({ fileId, targetFormat });
    this.closeDropdown();
  }

  selectApplyAllTarget(targetFormat: string): void {
    const src = this.sharedSourceType();
    this.applyTargetToAll.emit({ sourceFormat: src, targetFormat });
    this.closeDropdown();
  }

  getTargetDisplayLabel(file: FileJobItem): string {
    const tgt = this.getFileTarget(file);
    if (!tgt) return 'Select target...';
    const meta = TARGET_FORMAT_METADATA[tgt];
    return meta ? (hasI18nKey(meta.label) ? tKey(meta.label) : meta.label) : `${tgt.toUpperCase()} (.${tgt})`;
  }

  getApplyAllDisplayLabel(): string {
    return 'Choose a format for all...';
  }

  getFileFormatIconName(format?: string): string {
    const fmt = (format || 'file').trim().toLowerCase();
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(fmt)) return 'file-archive';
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

  getFormatColorClass(format?: string): string {
    const fmt = (format || 'file').trim().toLowerCase();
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

  @HostListener('document:click')
  onDocumentClick(): void {
    if (this.openDropdownId()) {
      this.closeDropdown();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.isInaccuracyHelpOpen()) {
      this.closeInaccuracyHelp();
      return;
    }
    if (this.openDropdownId()) {
      this.closeDropdown();
    }
  }

  onApplyAllChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const targetFormat = select.value;
    if (!targetFormat) return;
    const src = this.sharedSourceType();
    this.applyTargetToAll.emit({ sourceFormat: src, targetFormat });
  }

  onFileTargetSelect(fileId: string, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const targetFormat = select.value;
    if (!targetFormat) return;
    this.fileTargetChange.emit({ fileId, targetFormat });
  }

  readonly hasValidTarget = computed<boolean>(() => {
    const cur = this.currentTarget().toLowerCase();
    return this.availableTargetFormats().some(t => t.format === cur);
  });

  readonly readyCount = computed<number>(() => {
    return this.files().filter(f => f.status === 'ready' || f.status === 'queued').length;
  });

  readonly convertingCount = computed<number>(() => {
    return this.files().filter(f => f.status === 'converting').length;
  });

  // Modification checks for "Reset to defaults"
  isQualityModified(): boolean {
    return this.currentQuality() !== 85;
  }

  isResizeModified(): boolean {
    return this.currentResizeMode() !== 'none';
  }

  isDpiModified(): boolean {
    return this.currentDpi() !== 200;
  }

  isFidelityModified(): boolean {
    return this.options().fidelity !== 'balanced';
  }

  isOptionsModified(): boolean {
    return this.options().keepImages !== true || this.options().ocr !== true || (this.options().pageRange || '') !== '';
  }

  isTransformsModified(): boolean {
    const t = this.options().transforms;
    if (!t) return false;
    return t.rotateAngle !== 0 || t.flipH !== false;
  }

  isFlipHorizontalActive(): boolean {
    return Boolean(this.options().transforms?.flipH);
  }

  // Mutation handlers
  setTargetFormat(format: string): void {
    const next: ConversionOptions = {
      ...this.options(),
      targetFormat: format.toLowerCase()
    };
    this.optionsChange.emit(next);
  }

  onExtraFormatChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    if (select.value) {
      this.setTargetFormat(select.value);
    }
  }

  onQualityChange(val: number): void {
    this.optionsChange.emit({
      ...this.options(),
      quality: val
    });
  }

  resetQuality(): void {
    this.onQualityChange(85);
  }

  onResizeModeChange(mode: 'none' | 'maxWidth' | 'maxHeight' | 'custom'): void {
    let dim = 0;
    if (mode === 'maxWidth') dim = 1920;
    if (mode === 'maxHeight') dim = 1080;
    this.optionsChange.emit({
      ...this.options(),
      resizeMode: mode,
      resizeDimension: dim
    });
  }

  resetResize(): void {
    this.onResizeModeChange('none');
  }

  onCustomWidthChange(w: number): void {
    this.optionsChange.emit({
      ...this.options(),
      resizeMode: 'custom',
      resizeWidth: w
    });
  }

  onCustomHeightChange(h: number): void {
    this.optionsChange.emit({
      ...this.options(),
      resizeMode: 'custom',
      resizeHeight: h
    });
  }

  onDpiChange(dpi: number): void {
    this.optionsChange.emit({
      ...this.options(),
      dpi
    });
  }

  resetDpi(): void {
    this.onDpiChange(200);
  }

  onFidelityChange(fid: 'editable' | 'balanced' | 'exact'): void {
    this.optionsChange.emit({
      ...this.options(),
      fidelity: fid
    });
  }

  resetFidelity(): void {
    this.onFidelityChange('balanced');
  }

  toggleKeepImages(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.optionsChange.emit({
      ...this.options(),
      keepImages: checked
    });
  }

  toggleOcr(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.optionsChange.emit({
      ...this.options(),
      ocr: checked
    });
  }

  onPageRangeChange(val: string): void {
    this.optionsChange.emit({
      ...this.options(),
      pageRange: val
    });
  }

  resetOptions(): void {
    this.optionsChange.emit({
      ...this.options(),
      keepImages: true,
      ocr: true,
      pageRange: ''
    });
  }

  rotate90Left(): void {
    const currentAngle = this.options().transforms?.rotateAngle || 0;
    const nextAngle = (currentAngle - 90 + 360) % 360;
    this.updateTransforms({ rotateAngle: nextAngle });
  }

  rotate90Right(): void {
    const currentAngle = this.options().transforms?.rotateAngle || 0;
    const nextAngle = (currentAngle + 90) % 360;
    this.updateTransforms({ rotateAngle: nextAngle });
  }

  toggleFlipH(): void {
    const currentFlip = this.options().transforms?.flipH || false;
    this.updateTransforms({ flipH: !currentFlip });
  }

  resetTransforms(): void {
    this.updateTransforms({ rotateAngle: 0, flipH: false });
  }

  private updateTransforms(partial: Partial<ConversionTransforms>): void {
    const current = this.options().transforms || { rotateAngle: 0, flipH: false };
    this.optionsChange.emit({
      ...this.options(),
      transforms: { ...current, ...partial }
    });
  }

  onDeliveryChange(val: 'individual' | 'zip'): void {
    this.optionsChange.emit({
      ...this.options(),
      deliveryMode: val
    });
  }

  onPdfPageSizeChange(size: 'native' | 'a4' | 'letter'): void {
    this.optionsChange.emit({
      ...this.options(),
      pdfPageSize: size
    });
  }

  onImageCombineModeSelect(mode: 'per-image' | 'combine'): void {
    this.imageCombineModeChange.emit(mode);
  }
}
