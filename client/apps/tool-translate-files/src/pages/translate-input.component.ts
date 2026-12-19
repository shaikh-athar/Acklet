import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  AdaptiveDropdownComponent,
  FileTransferService,
  HlmButton,
  TsErrorBannerComponent,
  TsIconComponent,
  ToolI18nService,
  extractClipboardFiles,
  isEditablePasteTarget,
} from '@acklet/tool-shell';
import { formatBytes } from '@acklet/shared';
import { QueuedLocalFile, TranslateTone } from '../models/translate.models';
import { TranslateStateService } from '../services/translate-state.service';
import { partitionDropdownLanguages } from '../utils/language-registry.util';
import { renderPdfToPageImages } from '../utils/pdf-preview.util';

const CLIENT_TEXT_PREVIEW_FORMATS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'html',
  'htm',
  'srt',
  'vtt',
]);

@Component({
  selector: 'app-translate-input',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    AdaptiveDropdownComponent,
    HlmButton,
    TsIconComponent,
    TsErrorBannerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="tf-input-shell" aria-label="Translation configuration">
      <input
        #replaceFileInput
        type="file"
        accept=".pdf,.docx,.pptx,.md,.markdown,.txt,.rtf,.odt,.html,.htm,.epub,.srt,.vtt,.csv"
        class="tf-hidden"
        (change)="onReplaceFileChange($event)"
        aria-hidden="true"
        tabindex="-1"
      />

      @if (state.errorMessage(); as err) {
        <ts-error-banner
          variant="error"
          title="Check file"
          [message]="err"
          [dismissible]="true"
          (dismiss)="state.errorMessage.set(null)"
        />
      }

      @if (activeFile(); as current) {
        <div class="tf-grid">
          <!-- Left: Single file preview with icon-only Back + Replace -->
          <div class="tf-preview-card">
            <div class="tf-preview-head">
              <div class="tf-file-title-group">
                <button
                  type="button"
                  class="tf-icon-back-btn"
                  (click)="goLanding()"
                  [attr.aria-label]="i18n.t('translateFiles.backAria')"
                  [title]="i18n.t('translateFiles.backAria')"
                >
                  <ts-icon name="arrow-left" [size]="16" />
                </button>
                <span class="tf-ext-pill">{{ current.format.toUpperCase() }}</span>
                <div class="tf-file-meta-col">
                  <h1 id="tf-input-heading" class="tf-file-name tf-input-h1" tabindex="-1">{{ current.file.name }}</h1>
                  <span class="tf-file-sub">
                    {{ formatSize(current.file.size) }}
                    @if (current.detecting) {
                      · Detecting language...
                    } @else if (current.detection; as det) {
                      · {{ det.pageCount }} page{{ det.pageCount === 1 ? '' : 's' }} · {{ det.detectedLanguageName }}
                    }
                  </span>
                </div>
              </div>

              <button type="button" class="tf-ghost-btn" (click)="replaceFileInput.click()">
                <ts-icon name="refresh-cw" [size]="14" />
                <span>{{ i18n.t('translateFiles.replace') }}</span>
              </button>
            </div>

            <div class="tf-preview-viewport">
              @if (current.format === 'pdf') {
                @if (pdfLoading()) {
                  <div class="tf-preview-placeholder">
                    <ts-icon name="loader" [size]="20" class="tf-spin" />
                    <span>Rendering PDF preview...</span>
                  </div>
                } @else if (pdfPageImages().length > 0) {
                  <div class="tf-pdf-pages">
                    @for (pageSrc of pdfPageImages(); track $index) {
                      <img
                        [src]="pageSrc"
                        [alt]="'Page ' + ($index + 1) + ' of ' + current.file.name"
                        class="tf-pdf-page-img"
                      />
                    }
                  </div>
                } @else if (current.detection?.previewExcerpt; as excerpt) {
                  <pre class="tf-text-preview">{{ excerpt }}</pre>
                } @else {
                  <div class="tf-preview-placeholder">
                    <ts-icon name="file-text" [size]="22" />
                    <span>{{ current.file.name }}</span>
                  </div>
                }
              } @else if (clientTextPreview() !== null) {
                <pre class="tf-text-preview">{{ clientTextPreview() }}</pre>
              } @else if (current.detecting) {
                <div class="tf-preview-placeholder">
                  <ts-icon name="loader" [size]="20" class="tf-spin" />
                  <span>Extracting document preview...</span>
                </div>
              } @else if (current.detection?.previewExcerpt; as excerpt) {
                <pre class="tf-text-preview">{{ excerpt }}</pre>
              } @else {
                <div class="tf-preview-placeholder">
                  <ts-icon name="file-text" [size]="22" />
                  <span>{{ current.file.name }}</span>
                </div>
              }
            </div>
          </div>

          <!-- Right: Equal-height settings panel -->
          <aside class="tf-settings-card">
            <div class="tf-settings-scroll">
              <!-- 1. From (Source Language) -->
              <div class="tf-field">
                <div class="tf-label-row">
                  <span class="tf-label">{{ i18n.t('translateFiles.sourceLabel') }}</span>
                  @if (state.detectedPrimaryLanguage(); as det) {
                    <span class="tf-detected-pill">Detected: {{ det.name }}</span>
                  }
                </div>

                <ts-adaptive-dropdown
                  class="tf-dropdown-host"
                  title="Source Language"
                  ariaLabel="Choose source language"
                  menuWidth="100%"
                  align="left"
                  [closeOnSelect]="true"
                  [(isOpen)]="sourceMenuOpen"
                  (opened)="sourceSearch.set('')"
                >
                  <button
                    trigger
                    type="button"
                    class="tf-dropdown-trigger"
                    (click)="sourceMenuOpen.set(!sourceMenuOpen()); $event.stopPropagation()"
                    [attr.aria-expanded]="sourceMenuOpen()"
                  >
                    <span class="tf-dropdown-value">{{ sourceLabel() }}</span>
                    <span class="tf-dropdown-arrow-wrap">
                      <ts-icon
                        name="chevron-down"
                        [size]="15"
                        class="tf-dropdown-chevron"
                        [class.is-open]="sourceMenuOpen()"
                      />
                    </span>
                  </button>

                  <div class="tf-menu-content">
                    <div class="tf-menu-search-wrap" (click)="$event.stopPropagation()">
                      <ts-icon name="search" [size]="14" class="tf-search-ico" />
                      <input
                        type="text"
                        class="tf-menu-search"
                        placeholder="Search language..."
                        [ngModel]="sourceSearch()"
                        (ngModelChange)="sourceSearch.set($event)"
                        (click)="$event.stopPropagation()"
                      />
                    </div>
                    <div class="tf-menu-list" role="listbox" aria-label="Source languages">
                      @for (lang of sourceDropdownGroups().allSorted; track lang.code) {
                        <button
                          type="button"
                          role="menuitem"
                          class="tf-menu-item"
                          [class.is-selected]="state.sourceLanguage() === lang.code"
                          (click)="state.setSourceLanguageManual(lang.code)"
                        >
                          <span class="tf-menu-item-main">
                            <span class="tf-menu-name">{{ lang.displayName || lang.name }}</span>
                            <span class="tf-menu-native">{{ lang.nativeName }}</span>
                            @if (lang.qualityTier === 'experimental' || lang.experimental) {
                              <span class="tf-exp-badge" title="Lower accuracy on some inputs">Experimental · Lower accuracy</span>
                            }
                          </span>
                          @if (state.sourceLanguage() === lang.code) {
                            <ts-icon name="check" [size]="15" class="tf-menu-check" />
                          }
                        </button>
                      }
                      @if (sourceDropdownGroups().hasHiddenRegional || state.showRegionalLanguages()) {
                        <button
                          type="button"
                          class="tf-more-langs-btn"
                          (click)="state.showRegionalLanguages.set(!state.showRegionalLanguages()); $event.stopPropagation()"
                        >
                          {{ state.showRegionalLanguages() ? 'Hide regional languages' : 'More languages' }}
                        </button>
                      }
                    </div>
                  </div>
                </ts-adaptive-dropdown>
                @if (current.detection?.needsMoreText) {
                  <div class="tf-candidate-prompt" role="status">
                    <span class="tf-candidate-msg">
                      Needs more text — this PDF has no selectable text layer on sampled pages. Please choose the source language manually (OCR will run during translation).
                    </span>
                  </div>
                } @else if (current.detection?.requiresUserSelection && (current.detection?.candidateLanguages?.length || 0) > 0) {
                  <div class="tf-candidate-prompt" role="status">
                    <span class="tf-candidate-msg">
                      Low confidence ({{ Math.round((current.detection?.confidence || 0) * 100) }}%){{ current.detection?.detectedScript ? ' · ' + current.detection?.detectedScript + ' script' : '' }}. Confirm source language:
                    </span>
                    <div class="tf-candidate-chips">
                      @for (cand of current.detection?.candidateLanguages || []; track cand) {
                        <button
                          type="button"
                          class="tf-chip"
                          [class.is-active]="state.sourceLanguage() === cand"
                          (click)="state.setSourceLanguageManual(cand)"
                        >
                          {{ languageNameForCode(cand) }}
                        </button>
                      }
                    </div>
                  </div>
                }
              </div>

              <!-- 2. Translate to (single-row quick suggestions + dropdown) -->
              <div class="tf-field">
                <span class="tf-label">{{ i18n.t('translateFiles.targetLabel') }}</span>

                <div class="tf-quick-chips" role="group" aria-label="Quick target languages">
                  @for (lang of state.quickTargetLanguages(); track lang.code) {
                    <button
                      type="button"
                      class="tf-chip"
                      [class.is-active]="state.targetLanguage() === lang.code"
                      [attr.aria-pressed]="state.targetLanguage() === lang.code"
                      (click)="state.selectTargetLanguage(lang.code)"
                    >
                      {{ lang.name }}
                    </button>
                  }
                </div>

                <ts-adaptive-dropdown
                  class="tf-dropdown-host"
                  title="Target Language"
                  ariaLabel="Choose target language"
                  menuWidth="100%"
                  align="left"
                  [closeOnSelect]="true"
                  [(isOpen)]="targetMenuOpen"
                  (opened)="targetSearch.set('')"
                >
                  <button
                    trigger
                    type="button"
                    class="tf-dropdown-trigger"
                    [class.is-placeholder]="!state.selectedTargetInfo()"
                    (click)="targetMenuOpen.set(!targetMenuOpen()); $event.stopPropagation()"
                    [attr.aria-expanded]="targetMenuOpen()"
                  >
                    <span class="tf-dropdown-value">{{ targetLabel() }}</span>
                    <span class="tf-dropdown-arrow-wrap">
                      <ts-icon
                        name="chevron-down"
                        [size]="15"
                        class="tf-dropdown-chevron"
                        [class.is-open]="targetMenuOpen()"
                      />
                    </span>
                  </button>

                  <div class="tf-menu-content">
                    <div class="tf-menu-search-wrap" (click)="$event.stopPropagation()">
                      <ts-icon name="search" [size]="14" class="tf-search-ico" />
                      <input
                        type="text"
                        class="tf-menu-search"
                        placeholder="Search target language..."
                        [ngModel]="targetSearch()"
                        (ngModelChange)="targetSearch.set($event)"
                        (click)="$event.stopPropagation()"
                      />
                    </div>
                    <div class="tf-menu-list" role="listbox" aria-label="Target languages">
                      @for (lang of targetDropdownGroups().allSorted; track lang.code) {
                        <button
                          type="button"
                          role="menuitem"
                          class="tf-menu-item"
                          [class.is-selected]="state.targetLanguage() === lang.code"
                          (click)="state.selectTargetLanguage(lang.code)"
                        >
                          <span class="tf-menu-item-main">
                            <span class="tf-menu-name">
                              {{ lang.displayName || lang.name }}{{ lang.rtl ? ' (RTL)' : '' }}
                            </span>
                            <span class="tf-menu-native">{{ lang.nativeName }}</span>
                            @if (lang.qualityTier === 'experimental' || lang.experimental) {
                              <span class="tf-exp-badge" title="Lower accuracy on some inputs">Experimental · Lower accuracy</span>
                            }
                          </span>
                          @if (state.targetLanguage() === lang.code) {
                            <ts-icon name="check" [size]="15" class="tf-menu-check" />
                          }
                        </button>
                      }
                      @if (targetDropdownGroups().hasHiddenRegional || state.showRegionalLanguages()) {
                        <button
                          type="button"
                          class="tf-more-langs-btn"
                          (click)="state.showRegionalLanguages.set(!state.showRegionalLanguages()); $event.stopPropagation()"
                        >
                          {{ state.showRegionalLanguages() ? 'Hide regional languages' : 'More languages' }}
                        </button>
                      }
                    </div>
                  </div>
                </ts-adaptive-dropdown>
              </div>

              <!-- 3. Output Mode (required before starting) -->
              <div class="tf-field">
                <span class="tf-label">{{ i18n.t('translateFiles.outputMode') }}</span>

                <div class="tf-mode-grid" role="radiogroup" aria-label="Output mode">
                  <button
                    type="button"
                    role="radio"
                    class="tf-mode-card"
                    [class.is-active]="state.outputMode() === 'TEXT_ONLY'"
                    [attr.aria-checked]="state.outputMode() === 'TEXT_ONLY'"
                    (click)="state.outputMode.set('TEXT_ONLY')"
                  >
                    <div class="tf-mode-top">
                      <span class="tf-mode-name">{{ i18n.t('translateFiles.modeATitle') }}</span>
                    </div>
                    <span class="tf-mode-desc">{{ i18n.t('translateFiles.modeADesc') }}</span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    class="tf-mode-card"
                    [class.is-active]="state.outputMode() === 'PRESERVE_LAYOUT'"
                    [attr.aria-checked]="state.outputMode() === 'PRESERVE_LAYOUT'"
                    (click)="state.outputMode.set('PRESERVE_LAYOUT')"
                  >
                    <div class="tf-mode-top">
                      <span class="tf-mode-name">{{ i18n.t('translateFiles.modeBTitle') }}</span>
                      <span class="tf-mode-tag">
                        {{ current.format === 'pdf' ? 'In-place PDF' : 'Full fidelity' }}
                      </span>
                    </div>
                    <span class="tf-mode-desc">
                      {{ current.format === 'pdf'
                        ? i18n.t('translateFiles.modeBPdfDesc')
                        : 'Replaces text inside ' + current.format.toUpperCase() + ' format' }}
                    </span>
                  </button>
                </div>

                @if (state.outputMode() === 'TEXT_ONLY') {
                  <div class="tf-export-fmt-row">
                    <span class="tf-export-label">{{ i18n.t('translateFiles.exportFormat') }}</span>
                    <button
                      type="button"
                      class="tf-chip"
                      [class.is-active]="state.textExportFormat() === 'txt'"
                      (click)="state.textExportFormat.set('txt')"
                    >
                      .TXT
                    </button>
                    <button
                      type="button"
                      class="tf-chip"
                      [class.is-active]="state.textExportFormat() === 'md'"
                      (click)="state.textExportFormat.set('md')"
                    >
                      .MD
                    </button>
                  </div>
                }
              </div>

              @if (state.unreliableSummary().unreliable > 0) {
                <div class="tf-gate-warning" role="alert">
                  <div class="tf-gate-top">
                    <ts-icon name="alert-triangle" [size]="15" />
                    <span>
                      {{ state.unreliableSummary().unreliable }} text block(s) failed validation
                    </span>
                  </div>
                  <p class="tf-gate-msg">
                    Flagged blocks are skipped unless you accept the risk below.
                  </p>
                  <label class="tf-check">
                    <input
                      type="checkbox"
                      [ngModel]="state.acceptRiskyBlocks()"
                      (ngModelChange)="state.acceptRiskyBlocks.set($event)"
                    />
                    <span>Translate flagged blocks anyway</span>
                  </label>
                </div>
              }

              @if (state.capabilities()?.cloudOcrEnabled && state.unreliableSummary().scanned) {
                <label class="tf-check tf-cloud-opt">
                  <input
                    type="checkbox"
                    [ngModel]="state.userApprovedCloudOcr()"
                    (ngModelChange)="state.userApprovedCloudOcr.set($event)"
                  />
                  <span>Allow Cloud OCR fallback for scanned pages</span>
                </label>
              }

              <!-- 4. Progressive disclosure for advanced options -->
              <div class="tf-advanced-block">
                <button
                  type="button"
                  class="tf-advanced-toggle"
                  [attr.aria-expanded]="showAdvanced()"
                  (click)="showAdvanced.set(!showAdvanced())"
                >
                  <span>{{ i18n.t('translateFiles.advancedOptions') }}</span>
                  <ts-icon
                    name="chevron-down"
                    [size]="15"
                    class="tf-adv-chevron"
                    [class.is-open]="showAdvanced()"
                  />
                </button>

                <div
                  class="tf-advanced-collapse"
                  [class.is-open]="showAdvanced()"
                  [attr.inert]="showAdvanced() ? null : ''"
                  [attr.aria-hidden]="!showAdvanced()"
                >
                  <div class="tf-advanced-collapse-inner">
                    <div class="tf-advanced-body">
                      <div class="tf-field">
                        <span class="tf-label">{{ i18n.t('translateFiles.tone') }}</span>
                        <div class="tf-tone-row" role="radiogroup" aria-label="Translation tone">
                          @for (t of tones; track t) {
                            <button
                              type="button"
                              class="tf-tone-btn"
                              [class.is-active]="state.tone() === t"
                              role="radio"
                              [attr.aria-checked]="state.tone() === t"
                              (click)="state.tone.set(t)"
                            >
                              {{ t | titlecase }}
                            </button>
                          }
                        </div>
                      </div>

                      <label class="tf-check">
                        <input
                          type="checkbox"
                          [ngModel]="state.preserveFormatting()"
                          (ngModelChange)="state.preserveFormatting.set($event)"
                        />
                        <span>Keep original formatting & layout</span>
                      </label>

                      <label class="tf-check">
                        <input
                          type="checkbox"
                          [ngModel]="state.translateHeadersFooters()"
                          (ngModelChange)="state.translateHeadersFooters.set($event)"
                        />
                        <span>Translate headers & footers (DOCX/PPTX/ODT/RTF)</span>
                      </label>

                      @if (current.format === 'pptx') {
                        <label class="tf-check">
                          <input
                            type="checkbox"
                            [ngModel]="state.translateSpeakerNotes()"
                            (ngModelChange)="state.translateSpeakerNotes.set($event)"
                          />
                          <span>Translate slide speaker notes (PPTX)</span>
                        </label>
                        <label class="tf-check">
                          <input
                            type="checkbox"
                            [ngModel]="state.translateChartText()"
                            (ngModelChange)="state.translateChartText.set($event)"
                          />
                          <span>Translate chart titles & labels (PPTX)</span>
                        </label>
                      }

                      @if (current.format === 'xlsx') {
                        <label class="tf-check">
                          <input
                            type="checkbox"
                            [ngModel]="state.translateSheetNames()"
                            (ngModelChange)="state.translateSheetNames.set($event)"
                          />
                          <span>Translate worksheet tab names (XLSX)</span>
                        </label>
                      }

                      @if (current.format === 'html' || current.format === 'epub') {
                        <label class="tf-check">
                          <input
                            type="checkbox"
                            [ngModel]="state.translateAttributes()"
                            (ngModelChange)="state.translateAttributes.set($event)"
                          />
                          <span>Translate alt & title attributes ({{ current.format.toUpperCase() }})</span>
                        </label>
                      }

                      <label class="tf-check">
                        <input
                          type="checkbox"
                          [ngModel]="state.bilingualOutput()"
                          (ngModelChange)="state.bilingualOutput.set($event)"
                        />
                        <span>Include original text (bilingual output)</span>
                      </label>

                      <div class="tf-glossary-box">
                        <div class="tf-label-row">
                          <span class="tf-label">Glossary (optional)</span>
                          <label class="tf-csv-link">
                            <input
                              type="file"
                              accept=".csv,text/csv"
                              class="tf-hidden"
                              (change)="onGlossaryCsvSelected($event)"
                            />
                            <span>Import CSV</span>
                          </label>
                        </div>
                        <div class="tf-glossary-inputs">
                          <input
                            type="text"
                            class="tf-input"
                            placeholder="Source term"
                            [ngModel]="glossarySrc()"
                            (ngModelChange)="glossarySrc.set($event)"
                          />
                          <input
                            type="text"
                            class="tf-input"
                            placeholder="Locked target"
                            [ngModel]="glossaryTgt()"
                            (ngModelChange)="glossaryTgt.set($event)"
                          />
                          <button
                            type="button"
                            hlmBtn
                            size="sm"
                            variant="secondary"
                            (click)="addGlossary()"
                            [disabled]="!glossarySrc().trim() || !glossaryTgt().trim()"
                          >
                            Add
                          </button>
                        </div>
                        @if (state.glossary().length > 0) {
                          <div class="tf-glossary-tags">
                            @for (g of state.glossary(); track g.id) {
                              <span class="tf-glossary-tag">
                                {{ g.source }} → {{ g.target }}
                                <button
                                  type="button"
                                  class="tf-tag-x"
                                  aria-label="Remove glossary pair"
                                  (click)="state.removeGlossaryPair(g.id)"
                                >
                                  ×
                                </button>
                              </span>
                            }
                          </div>
                        }
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              hlmBtn
              size="lg"
              class="tf-primary-cta"
              [disabled]="!state.canSubmit()"
              (click)="start()"
            >
              @if (state.submitting()) {
                <ts-icon name="loader" [size]="16" class="tf-spin" />
                <span>{{ i18n.t('translateFiles.preparingCta') }}</span>
              } @else if (!state.selectedTargetInfo()) {
                <span>{{ i18n.t('translateFiles.chooseTargetCta') }}</span>
              } @else if (!state.outputMode()) {
                <span>{{ i18n.t('translateFiles.chooseModeCta') }}</span>
              } @else {
                <span>{{ i18n.t('translateFiles.translateCta', { language: state.selectedTargetInfo()!.name }) }}</span>
                <ts-icon name="arrow-right" [size]="16" />
              }
            </button>
          </aside>
        </div>
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .tf-input-shell {
      width: 100%;
      max-width: min(1200px, 96vw);
      margin: 0 auto;
      padding: 4px 4px 8px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      box-sizing: border-box;
    }

    .tf-hidden { display: none; }

    /* Two-column stage strictly fits within one screen with matched card heights */
    .tf-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(350px, 0.95fr);
      gap: 16px;
      height: calc(100vh - 126px);
      min-height: 500px;
      max-height: 760px;
      align-items: stretch;
    }

    .tf-preview-card,
    .tf-settings-card {
      background: var(--ts-surface-raised, var(--shell-card));
      border: 1px solid var(--ts-surface-raised-border, var(--border));
      border-radius: var(--ts-radius-card, 20px);
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      height: 100%;
      min-height: 0;
      box-sizing: border-box;
    }

    .tf-settings-scroll {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      scrollbar-gutter: stable;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 2px 12px 4px 2px;
      margin-right: -4px;
    }

    .tf-preview-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-shrink: 0;
    }

    .tf-file-title-group {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }

    .tf-icon-back-btn {
      width: 32px;
      height: 32px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: border-color 0.15s ease, color 0.15s ease;
    }

    .tf-icon-back-btn:hover {
      border-color: var(--accent);
      color: var(--accent-strong);
    }

    .tf-ext-pill {
      padding: 4px 8px;
      border-radius: 7px;
      background: var(--accent-soft);
      color: var(--accent-strong);
      font-size: 11px;
      font-weight: 700;
      font-family: var(--ts-font-mono);
      flex-shrink: 0;
    }

    .tf-file-meta-col {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
    }

    .tf-file-name {
      margin: 0;
      font-size: 14px;
      font-weight: 650;
      color: var(--text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tf-file-sub {
      font-size: 12px;
      color: var(--text-2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tf-ghost-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 11px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }

    .tf-ghost-btn:hover {
      border-color: var(--accent);
      color: var(--accent-strong);
    }

    /* Neutral surface preview viewport with overlay-style hover-only scrollbar */
    .tf-preview-viewport {
      flex: 1;
      min-height: 0;
      width: 100%;
      border-radius: 14px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      overflow-y: auto;
      overflow-x: hidden;
      scrollbar-gutter: stable;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      padding-right: 4px;
    }

    .tf-preview-viewport::-webkit-scrollbar,
    .tf-settings-scroll::-webkit-scrollbar {
      width: 10px;
    }

    .tf-preview-viewport::-webkit-scrollbar-track,
    .tf-settings-scroll::-webkit-scrollbar-track {
      background: transparent;
    }

    .tf-preview-viewport::-webkit-scrollbar-thumb,
    .tf-settings-scroll::-webkit-scrollbar-thumb {
      background: transparent;
      border-radius: 999px;
      border: 2px solid transparent;
      background-clip: padding-box;
    }

    .tf-preview-viewport:hover::-webkit-scrollbar-thumb,
    .tf-preview-viewport:active::-webkit-scrollbar-thumb,
    .tf-settings-scroll:hover::-webkit-scrollbar-thumb,
    .tf-settings-scroll:active::-webkit-scrollbar-thumb {
      background: var(--ts-scrollbar-thumb, rgba(148, 163, 184, 0.48));
      border: 2px solid transparent;
      background-clip: padding-box;
    }

    .tf-preview-viewport,
    .tf-settings-scroll {
      scrollbar-width: thin;
      scrollbar-color: transparent transparent;
    }

    .tf-preview-viewport:hover,
    .tf-settings-scroll:hover {
      scrollbar-color: var(--ts-scrollbar-thumb, rgba(148, 163, 184, 0.48)) transparent;
    }

    .tf-pdf-pages {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      padding: 12px 10px 12px 12px;
    }

    .tf-pdf-page-img {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 10px;
      background: #ffffff;
      border: 1px solid var(--border);
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.06);
    }

    .tf-text-preview {
      margin: 0;
      padding: 16px;
      font-size: 13px;
      line-height: 1.6;
      color: var(--text);
      font-family: var(--ts-font-sans, inherit);
      white-space: pre-wrap;
      word-break: break-word;
    }

    .tf-preview-placeholder {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      color: var(--text-2);
      font-size: 13.5px;
      padding: 24px;
      text-align: center;
    }

    .tf-field {
      display: flex;
      flex-direction: column;
      gap: 7px;
    }

    .tf-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .tf-label {
      font-size: 13px;
      font-weight: 650;
      color: var(--text);
    }

    .tf-detected-pill {
      font-size: 11.5px;
      font-weight: 600;
      padding: 3px 9px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent-strong);
    }

    /* Custom Acklet Adaptive Dropdown */
    .tf-dropdown-host {
      display: block;
      width: 100%;
    }

    :host ::ng-deep .tf-dropdown-host .dropdown-trigger-wrapper {
      display: block;
      width: 100%;
    }

    .tf-dropdown-trigger {
      width: 100%;
      height: 40px;
      padding: 0 12px 0 14px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text);
      font-size: 13.5px;
      font-family: inherit;
      font-weight: 500;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;
    }

    .tf-dropdown-trigger:hover {
      border-color: var(--accent);
    }

    .tf-dropdown-trigger.is-placeholder .tf-dropdown-value {
      color: var(--text-2);
    }

    .tf-dropdown-value {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: left;
    }

    .tf-dropdown-arrow-wrap {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 0 4px 0 8px;
      color: var(--text-2);
      flex-shrink: 0;
    }

    .tf-dropdown-chevron {
      transition: transform 0.2s ease;
    }

    .tf-dropdown-chevron.is-open {
      transform: rotate(180deg);
    }

    .tf-menu-content {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .tf-menu-search-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
    }

    .tf-search-ico {
      color: var(--text-3);
      flex-shrink: 0;
    }

    .tf-menu-search {
      width: 100%;
      border: none;
      background: transparent;
      color: var(--text);
      font-size: 13px;
      outline: none;
      font-family: inherit;
    }

    .tf-menu-list {
      display: flex;
      flex-direction: column;
      gap: 2px;
      max-height: 220px;
      overflow-y: auto;
    }

    .tf-menu-item {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text);
      font-family: inherit;
      font-size: 13px;
      cursor: pointer;
      text-align: left;
    }

    .tf-menu-item:hover {
      background: var(--surface-hover, var(--accent-soft));
    }

    .tf-menu-item.is-selected {
      background: var(--accent-soft);
      color: var(--accent-strong);
      font-weight: 600;
    }

    .tf-menu-item-main {
      display: flex;
      align-items: baseline;
      gap: 8px;
      min-width: 0;
    }

    .tf-menu-name {
      font-weight: 550;
    }

    .tf-menu-native {
      font-size: 12px;
      color: var(--text-2);
    }

    .tf-menu-check {
      color: var(--accent-strong);
      flex-shrink: 0;
    }

    .tf-exp-badge {
      padding: 2px 6px;
      border-radius: 999px;
      background: var(--ts-warning-soft, rgba(245, 158, 11, 0.14));
      color: var(--ts-warning-text, #b45309);
      font-size: 10.5px;
      font-weight: 650;
      white-space: nowrap;
    }

    .tf-candidate-prompt {
      margin-top: 6px;
      padding: 8px 10px;
      border-radius: 10px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .tf-candidate-msg {
      font-size: 12px;
      font-weight: 550;
      color: var(--text-2);
    }

    .tf-candidate-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .tf-menu-group-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 10px 4px;
      margin-top: 4px;
      border-top: 1px solid var(--border);
      font-size: 11px;
      font-weight: 650;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--text-3);
    }

    .tf-menu-group-note {
      text-transform: none;
      letter-spacing: normal;
      font-weight: 500;
      color: var(--text-2);
    }

    .tf-more-langs-btn {
      width: 100%;
      margin-top: 4px;
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px dashed var(--border);
      background: transparent;
      color: var(--accent-strong);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-align: center;
    }

    /* Quick target chips */
    .tf-quick-chips {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .tf-chip {
      padding: 5px 12px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .tf-chip.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }

    .tf-mode-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    .tf-mode-card {
      padding: 9px 11px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text);
      text-align: left;
      display: flex;
      flex-direction: column;
      gap: 3px;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;
    }

    .tf-mode-card:hover {
      border-color: var(--accent);
    }

    .tf-mode-card.is-active {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .tf-mode-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .tf-mode-name {
      font-size: 12.5px;
      font-weight: 650;
      color: var(--text);
    }

    .tf-mode-tag {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--accent-strong);
    }

    .tf-mode-desc {
      font-size: 11.5px;
      line-height: 1.35;
      color: var(--text-2);
    }

    /* Compact inline export format row with no empty gap */
    .tf-export-fmt-row {
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: 8px;
      padding-top: 2px;
    }

    .tf-export-label {
      font-size: 12px;
      font-weight: 550;
      color: var(--text-2);
    }

    .tf-gate-warning {
      padding: 9px 11px;
      border-radius: 12px;
      background: var(--warning-soft);
      border: 1px solid var(--warning-border);
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .tf-gate-top {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 650;
      color: var(--warning);
    }

    .tf-gate-msg {
      margin: 0;
      font-size: 11.5px;
      color: var(--text-2);
    }

    .tf-cloud-opt {
      font-size: 12.5px;
    }

    .tf-advanced-block {
      border-top: 1px solid var(--border);
      padding-top: 10px;
      display: flex;
      flex-direction: column;
      gap: 0;
    }

    .tf-advanced-toggle {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      background: transparent;
      border: none;
      padding: 2px 0;
      color: var(--text-2);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }

    .tf-adv-chevron {
      transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .tf-adv-chevron.is-open {
      transform: rotate(180deg);
    }

    .tf-advanced-collapse {
      display: grid;
      grid-template-rows: 0fr;
      opacity: 0;
      transition:
        grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1),
        opacity 220ms ease,
        margin-top 280ms cubic-bezier(0.22, 1, 0.36, 1);
      margin-top: 0;
    }

    .tf-advanced-collapse.is-open {
      grid-template-rows: 1fr;
      opacity: 1;
      margin-top: 10px;
    }

    .tf-advanced-collapse-inner {
      overflow: hidden;
      min-height: 0;
    }

    .tf-advanced-body {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    @media (prefers-reduced-motion: reduce) {
      .tf-adv-chevron,
      .tf-advanced-collapse {
        transition: none;
      }
    }

    .tf-tone-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 6px;
    }

    .tf-tone-btn {
      height: 34px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .tf-tone-btn.is-active {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent-strong);
    }

    .tf-check {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
      color: var(--text);
      cursor: pointer;
    }

    .tf-check input {
      accent-color: var(--accent);
    }

    .tf-glossary-box {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .tf-csv-link {
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-strong);
      cursor: pointer;
    }

    .tf-glossary-inputs {
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      gap: 6px;
    }

    .tf-input {
      width: 100%;
      height: 36px;
      padding: 0 10px;
      border-radius: 9px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text);
      font-size: 13px;
      font-family: inherit;
    }

    .tf-glossary-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .tf-glossary-tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border-radius: 999px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
      font-size: 12px;
      color: var(--text);
    }

    .tf-tag-x {
      border: none;
      background: transparent;
      color: var(--text-2);
      cursor: pointer;
      font-size: 14px;
      line-height: 1;
    }

    .tf-primary-cta {
      width: 100%;
      min-height: 44px;
      border-radius: 12px;
      background: var(--accent);
      color: var(--accent-ink);
      font-weight: 650;
      border: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .tf-primary-cta:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .tf-spin {
      animation: tfSpin 1s linear infinite;
    }

    @keyframes tfSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @media (max-width: 900px) {
      .tf-grid {
        grid-template-columns: 1fr;
        height: auto;
        min-height: 0;
        max-height: none;
      }
      .tf-preview-card,
      .tf-settings-card {
        height: auto;
      }
      .tf-preview-viewport {
        min-height: 320px;
        max-height: 420px;
      }
      .tf-glossary-inputs {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class TranslateInputComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  readonly i18n = inject(ToolI18nService);
  readonly state = inject(TranslateStateService);

  readonly tones: TranslateTone[] = ['formal', 'neutral', 'casual'];
  readonly showAdvanced = signal<boolean>(false);
  readonly glossarySrc = signal<string>('');
  readonly glossaryTgt = signal<string>('');

  readonly sourceMenuOpen = signal<boolean>(false);
  readonly targetMenuOpen = signal<boolean>(false);
  readonly sourceSearch = signal<string>('');
  readonly targetSearch = signal<string>('');

  readonly pdfLoading = signal<boolean>(false);
  readonly pdfPageImages = signal<string[]>([]);
  readonly clientTextPreview = signal<string | null>(null);
  private previewRenderToken = 0;

  readonly activeFile = computed<QueuedLocalFile | null>(() => this.state.files()[0] ?? null);
  protected readonly Math = Math;

  languageNameForCode(code: string): string {
    const found = this.state.languages().find((l) => l.code.toLowerCase() === code.toLowerCase());
    return found ? (found.displayName || found.name) : code.toUpperCase();
  }

  readonly sourceLabel = computed(() => {
    const code = this.state.sourceLanguage();
    const det = this.activeFile()?.detection;
    if (det?.needsMoreText && code === 'auto') return 'Needs more text — select language';
    if (code === 'auto') return 'Detecting language...';
    const found = this.state.languages().find((l) => l.code === code);
    return found ? `${found.name} (${found.nativeName})` : code.toUpperCase();
  });

  readonly targetLabel = computed(() => {
    const tgt = this.state.selectedTargetInfo();
    return tgt
      ? `${tgt.name} (${tgt.nativeName})${tgt.rtl ? ' — RTL' : ''}`
      : this.i18n.t('translateFiles.selectTarget');
  });

  readonly sourceDropdownGroups = computed(() =>
    partitionDropdownLanguages(this.state.languages(), {
      searchQuery: this.sourceSearch(),
      showRegional: this.state.showRegionalLanguages(),
    })
  );

  readonly targetDropdownGroups = computed(() =>
    partitionDropdownLanguages(this.state.languages(), {
      excludeCode: this.state.sourceLanguage(),
      searchQuery: this.targetSearch(),
      showRegional: this.state.showRegionalLanguages(),
    })
  );

  constructor() {
    effect(() => {
      const current = this.activeFile();
      const token = ++this.previewRenderToken;
      this.pdfPageImages.set([]);
      this.clientTextPreview.set(null);
      this.pdfLoading.set(false);

      if (!current) return;

      if (current.format === 'pdf') {
        void this.renderPdfPages(current.file, token);
      } else if (CLIENT_TEXT_PREVIEW_FORMATS.has(current.format)) {
        void current.file.slice(0, 24_000).text().then((txt) => {
          if (this.previewRenderToken === token) {
            this.clientTextPreview.set(
              txt.length >= 24_000 ? `${txt.slice(0, 12_000)}\n\n...` : txt
            );
          }
        });
      }
    });
  }

  ngOnInit(): void {
    this.state.loadCapabilities();
    const pending = this.fileTransfer?.consumePendingFiles() ?? [];
    if (pending.length > 0) {
      void this.state.replaceAllFiles(pending);
      return;
    }
    if (this.state.files().length === 0) {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
    }
  }

  @HostListener('window:paste', ['$event'])
  onWindowPaste(event: ClipboardEvent): void {
    if (isEditablePasteTarget(event.target)) return;
    const pasted = extractClipboardFiles(event.clipboardData);
    if (pasted.length === 0) return;
    event.preventDefault();
    void this.state.replaceAllFiles(pasted);
  }

  private async renderPdfPages(file: File, token: number): Promise<void> {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    this.pdfLoading.set(true);
    try {
      const imgs = await renderPdfToPageImages(file, 15);
      if (this.previewRenderToken === token) {
        this.pdfPageImages.set(imgs);
      }
    } catch {
      // Fallback to detection previewExcerpt handled automatically in template
    } finally {
      if (this.previewRenderToken === token) {
        this.pdfLoading.set(false);
      }
    }
  }

  onReplaceFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    void this.state.replaceAllFiles([file]);
    input.value = '';
  }

  addGlossary(): void {
    this.state.addGlossaryPair(this.glossarySrc(), this.glossaryTgt());
    this.glossarySrc.set('');
    this.glossaryTgt.set('');
  }

  onGlossaryCsvSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      const imported = this.state.importGlossaryCsv(txt);
      if (imported === 0) {
        this.state.errorMessage.set(
          'No valid source,target pairs found in the uploaded CSV glossary.'
        );
      }
      input.value = '';
    });
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  start(): void {
    this.state.startTranslation(this.router);
  }

  goLanding(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
  }
}
