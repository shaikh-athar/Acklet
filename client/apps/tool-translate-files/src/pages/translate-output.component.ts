import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import {
  CloudDropboxService,
  CloudGoogleDriveService,
  FileTransferService,
  HlmButton,
  TsDropboxButtonComponent,
  TsErrorBannerComponent,
  TsIconComponent,
  TsNextStepSuggestionsComponent,
  ToolAuthService,
  ToolI18nService,
  type ScoredSuggestion,
  type SuggestionResultContext,
} from '@acklet/tool-shell';
import { formatBytes } from '@acklet/shared';
import { PageResultSummary, TargetTranslationTask } from '../models/translate.models';
import { TranslateStateService } from '../services/translate-state.service';
import { TranslateApiService } from '../services/translate-api.service';
import { LazyPdfRenderer } from '../utils/pdf-preview.util';
import { logFilePerf, logTextPerf } from '../utils/translate-perf-log.util';
import { formatLanguageFileTag, parseOutputFileName, validateOutputBaseName } from '../utils/output-filename.util';
import {
  TranslatePlatformButtonState,
  TranslatePlatformSpec,
  TranslatePlatformStatusResponse,
  hasValidPlatformConsent,
  resolveCompatiblePlatform,
  savePlatformConsent,
} from '../utils/platform-open.util';

@Component({
  selector: 'app-translate-output',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    HlmButton,
    TsIconComponent,
    TsErrorBannerComponent,
    TsDropboxButtonComponent,
    TsNextStepSuggestionsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="tf-output-shell" aria-labelledby="tf-output-heading">
      @if (state.activeJob(); as job) {
        <!-- Clean Summary & Action Header -->
        <header class="tf-summary-card">
          <div class="tf-summary-top">
            <div class="tf-summary-left">
              <button
                type="button"
                class="tf-icon-back-btn"
                aria-label="Back to translation settings"
                title="Change translation settings"
                (click)="state.backToInput(router)"
              >
                <ts-icon name="arrow-left" [size]="16" />
              </button>
              <div class="tf-title-meta">
                <div class="tf-title-row">
                  @if (job.files.length === 1 && primaryTask(); as task) {
                    <h1 id="tf-output-heading" class="tf-title tf-title-inline" tabindex="-1">
                      @if (editingOutputName()) {
                        <input
                          type="text"
                          class="tf-title-base-input"
                          aria-label="Edit output file base name"
                          [style.width.ch]="Math.max(3, renameDraft().length)"
                          [value]="renameDraft()"
                          (input)="renameDraft.set($any($event.target).value)"
                          (keydown.enter)="commitRename()"
                          (keydown.escape)="cancelRename()"
                          (blur)="commitRename()"
                        /><span class="tf-title-ext" aria-hidden="true">{{ resolvedNameParts().extension }}</span>
                      } @else {
                        <button
                          type="button"
                          class="tf-title-base-btn"
                          aria-label="Rename output file"
                          (click)="beginRename()"
                        ><span class="tf-title-full">{{ resolvedOutputFileName(task) }}</span><ts-icon name="edit-2" [size]="14" class="tf-title-edit-ico" /></button>
                      }
                    </h1>
                  } @else {
                    <h1 id="tf-output-heading" class="tf-title" tabindex="-1">
                      {{ primaryFileTitle() }}
                    </h1>
                  }
                </div>
                <div class="tf-sub-row">
                  @if (primaryFileMeta(); as meta) {
                    <span class="tf-sub">{{ meta }}</span>
                  }
                  @if (renameError(); as rErr) {
                    <span class="tf-rename-err" role="status">{{ rErr }}</span>
                  }
                </div>
              </div>
            </div>

            <div class="tf-actions">
              @if (hasFailedTasks()) {
                <button type="button" hlmBtn variant="secondary" (click)="state.retryFailed()">
                  <ts-icon name="refresh-cw" [size]="15" />
                  <span>Retry</span>
                </button>
              }
              @if (job.files.length === 1 && primaryTask()?.status === 'DONE') {
                <a
                  [href]="downloadHref(primaryTask()!)"
                  hlmBtn
                  class="tf-download-btn"
                  [attr.download]="resolvedOutputFileName(primaryTask()!)"
                >
                  <ts-icon name="download" [size]="15" />
                  <span>{{ i18n.t('translateFiles.download') }}</span>
                </a>
                @if (cloudGoogleDrive?.isConfigured()) {
                  <ts-dropbox-button
                    provider="google"
                    mode="export"
                    [label]="i18n.t('translateFiles.saveToDrive')"
                    (exportRequested)="exportToCloud('google')"
                  />
                }
                @if (cloudDropbox?.isConfigured()) {
                  <ts-dropbox-button
                    provider="dropbox"
                    mode="export"
                    [label]="i18n.t('translateFiles.saveToDropbox')"
                    (exportRequested)="exportToCloud('dropbox')"
                  />
                }
              } @else if (hasDoneTasks() && zipHref()) {
                <a
                  [href]="zipHref()!"
                  hlmBtn
                  class="tf-download-btn"
                  download="translated-files.zip"
                >
                  <ts-icon name="download" [size]="15" />
                  <span>{{ i18n.t('translateFiles.downloadZip') }}</span>
                </a>
              }
              @if (job.files.length === 1 && primaryTask()?.status === 'DONE' && primaryPlatformOption(); as plat) {
                <button
                  type="button"
                  class="tf-openin-btn"
                  [class.is-busy]="isPlatformBusy()"
                  [class.is-done]="platformBtnState() === 'opened'"
                  [class.is-unconfigured]="!isPlatformConfigured()"
                  [disabled]="!isPlatformConfigured() || isPlatformBusy()"
                  [title]="isPlatformConfigured() ? plat.label : 'Setup needed'"
                  (click)="openInCompatiblePlatform(plat)"
                >
                  @if (isPlatformBusy()) {
                    <span class="tf-btn-spinner" aria-hidden="true"></span>
                  } @else if (platformBtnState() === 'opened') {
                    <ts-icon name="check" [size]="14" />
                  } @else {
                    <ts-icon [name]="plat.iconKey" [size]="15" />
                  }
                  <span>{{ platformButtonLabel(plat) }}</span>
                </button>
              } @else {
                <button type="button" hlmBtn variant="outline" (click)="state.startNewJob(router)">
                  <ts-icon name="plus" [size]="15" />
                  <span>{{ i18n.t('translateFiles.translateAnother') }}</span>
                </button>
              }
            </div>
          </div>

          @if (pendingPlatformConsent(); as consent) {
            <div class="tf-consent-bar" role="alertdialog" aria-label="Confirm online copy">
              <p class="tf-consent-text">
                This copy is stored in your Google account. Acklet deletes its own copy after 1 hour.
              </p>
              <div class="tf-consent-actions">
                <button type="button" hlmBtn variant="outline" (click)="cancelPlatformConsent()">
                  Cancel
                </button>
                <button type="button" hlmBtn class="tf-download-btn" (click)="acceptPlatformConsent()">
                  Accept &amp; Continue
                </button>
              </div>
            </div>
          }

          @if (!isSettled()) {
            <div class="tf-progress-track tf-progress-track-thin" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="roundedPercent()" aria-label="Translation progress">
              <div
                class="tf-progress-fill"
                [style.width.%]="smoothPercent()"
              ></div>
            </div>
          }
        </header>

        @if (state.readyNotification(); as readyMsg) {
          <ts-error-banner
            variant="info"
            title="Translation complete"
            [message]="readyMsg"
            [dismissible]="true"
            (dismiss)="state.dismissReadyNotification()"
          />
        }

        @if (state.errorMessage(); as err) {
          <ts-error-banner
            variant="error"
            title="Error"
            [message]="err"
            [dismissible]="true"
            (dismiss)="state.errorMessage.set(null)"
          />
        }

        @if (cloudAuthPrompt()) {
          <ts-error-banner
            variant="warning"
            [title]="i18n.t('translateFiles.signInGoogle')"
            [message]="i18n.t('translateFiles.cloudAuthRequired')"
            [actionLabel]="i18n.t('translateFiles.signInGoogle')"
            [dismissible]="true"
            (action)="toolAuth?.signIn('google')"
            (dismiss)="cloudAuthPrompt.set(false)"
          />
        }

        @if (failedPageWarnings().length > 0) {
          <ts-error-banner
            variant="warning"
            title="Some pages failed"
            [message]="failedPageSummary()"
          />
        }

        <!-- Multi-file selector bar when batch > 1 -->
        @if (job.files.length > 1) {
          <div class="tf-batch-list">
            @for (file of job.files; track file.fileId) {
              @for (task of file.targets; track task.taskId) {
                <div
                  class="tf-batch-row"
                  [class.is-active]="state.selectedPreviewTask()?.taskId === task.taskId"
                  (click)="selectPreview(task)"
                >
                  <div class="tf-batch-left">
                    <span class="tf-ext-pill">{{ file.format.toUpperCase() }}</span>
                    <span class="tf-batch-name">{{ file.sanitizedFileName }}</span>
                    <span class="tf-batch-lang">{{ task.targetLanguageName }}</span>
                  </div>
                  <div class="tf-batch-right">
                    @if (task.status === 'DONE') {
                      <a
                        [href]="downloadHref(task)"
                        class="tf-dl-link"
                        [attr.download]="task.outputFileName || 'translated-file'"
                        (click)="$event.stopPropagation()"
                      >
                        <ts-icon name="download" [size]="14" />
                        <span>Download</span>
                      </a>
                    } @else if (task.status === 'FAILED') {
                      <button
                        type="button"
                        class="tf-retry-link"
                        (click)="$event.stopPropagation(); state.retryFailed(task.taskId)"
                      >
                        Retry
                      </button>
                    } @else {
                      <span class="tf-status-text">{{ task.progress }}%</span>
                    }
                  </div>
                </div>
              }
            }
          </div>
        }

        <!-- Clean Side-by-Side Preview -->
        @if (state.selectedPreviewTask(); as activeTask) {
          @if (activeTask.status === 'FAILED') {
            <ts-error-banner
              variant="error"
              title="Translation failed"
              [message]="activeTask.errorMessage || 'Translation failed for this file.'"
              actionLabel="Retry"
              (action)="state.retryFailed(activeTask.taskId)"
            />
          } @else {
            <div class="tf-preview-card">
              <div class="tf-preview-head">
                <div class="tf-preview-head-left">
                  <h2 id="tf-preview-heading" class="tf-section-title" tabindex="-1">{{ i18n.t('translateFiles.sideBySidePreview') }}</h2>
                  @if ((activeTask.qaReport?.autoFallbackCount ?? 0) > 0) {
                    <span class="tf-fallback-summary" title="Resolved automatically with validation fallback">
                      {{ activeTask.qaReport!.autoFallbackCount }} auto-resolved
                    </span>
                  }
                  <span class="tf-route-badge">
                    {{ primarySourceCode().toUpperCase() }} → {{ activeTask.targetLanguage.toUpperCase() }}
                  </span>
                </div>
                <div class="tf-preview-head-right">
                  @if (!isSettled()) {
                    <span class="tf-header-status" role="status" aria-live="polite">
                      <ts-icon
                        [name]="liveStage().icon"
                        [size]="13"
                        [class.tf-spin]="liveStage().spin"
                        class="tf-stage-icon"
                      />
                      <span>{{ liveStage().text }}</span>
                    </span>
                  }
                  @if (isSettled() && activeTask.status === 'DONE' && totalOutputPages() > 0) {
                    <span class="tf-pager-count">
                      Showing {{ loadedPageCount() }} of {{ totalOutputPages() }}
                    </span>
                    <form class="tf-jump-form" (submit)="jumpToPage($event)">
                      <input
                        id="tf-jump-page-input"
                        type="number"
                        min="1"
                        [max]="totalOutputPages()"
                        class="tf-jump-input"
                        aria-label="Jump to page number"
                        placeholder="Page"
                        [(ngModel)]="jumpPageValue"
                        name="jumpPage"
                      />
                      <button type="submit" class="tf-pager-btn">Go</button>
                    </form>
                  }
                  @if (activeTask.status === 'DONE') {
                    <button
                      type="button"
                      class="tf-compare-btn"
                      [class.is-active]="compareMode()"
                      [attr.aria-pressed]="compareMode()"
                      (click)="toggleCompareMode()"
                    >
                      <ts-icon name="columns" [size]="13" />
                      <span>{{ i18n.t('translateFiles.compare') }}</span>
                    </button>
                  }
                  @if (supportsPageRenderPreview()) {
                    <div class="tf-view-toggle" role="group" aria-label="Preview view mode">
                      <button
                        type="button"
                        class="tf-view-btn"
                        [class.is-active]="previewMode() === 'text'"
                        (click)="setPreviewMode('text')"
                      >
                        {{ i18n.t('translateFiles.viewText') }}
                      </button>
                      <button
                        type="button"
                        class="tf-view-btn"
                        [class.is-active]="previewMode() === 'pages'"
                        (click)="setPreviewMode('pages')"
                      >
                        {{ i18n.t('translateFiles.viewPages') }}
                      </button>
                    </div>
                  }
                </div>
              </div>

              <!-- Screen-reader live region announcing each completed page strictly once -->
              <span class="tf-sr-only" aria-live="polite" aria-atomic="false">{{ pageAnnouncement() }}</span>

              @if (activeTask.status !== 'DONE') {
                <!-- Preview area shows ONLY pages/blocks and shape-matched skeletons (NO duplicate status text!) -->
                <div class="tf-segments-list tf-live-pages-list" (scroll)="onPreviewScroll($event)">
                  @for (slot of livePageSlots(); track slot.pageNumber) {
                    @if (slot.completed) {
                      <article class="tf-live-completed-page" [id]="'preview-page-' + slot.pageNumber" [attr.aria-label]="'Page ' + slot.pageNumber + ' completed'">
                        <div class="tf-seg-head">
                          <span class="tf-seg-label">Page {{ slot.pageNumber }} · {{ activeTask.targetLanguageName }}</span>
                          @if (slot.pageResult && slot.pageResult.status === 'ORIGINAL_KEPT' && slot.pageResult.classification !== 'blank') {
                            <span class="tf-val-badge is-warn">Original kept: {{ slot.pageResult.reason || 'OCR/validation failed' }}</span>
                          }
                        </div>
                        <div class="tf-live-page-blocks">
                          @for (pair of slot.pairs; track pair.segmentId) {
                            <p class="tf-seg-text" [dir]="pair.rtl ? 'rtl' : 'ltr'">{{ pair.translatedText }}</p>
                          }
                        </div>
                      </article>
                    } @else {
                      <div
                        class="tf-page-skeleton-card"
                        [style.aspect-ratio]="slot.aspectRatio"
                        aria-hidden="true"
                        tabindex="-1"
                      >
                        <span class="tf-page-skeleton-num">{{ slot.pageNumber }}</span>
                        <div class="tf-page-skeleton-canvas">
                          @for (blk of slot.blocks; track $index) {
                            <div
                              class="tf-skel-block"
                              [class.is-image]="blk.image"
                              [style.left.%]="blk.x * 100"
                              [style.top.%]="blk.y * 100"
                              [style.width.%]="blk.w * 100"
                              [style.height.%]="blk.h * 100"
                            ></div>
                          }
                        </div>
                      </div>
                    }
                  }
                </div>
              } @else if (previewMode() === 'pages' && supportsPageRenderPreview()) {
                <div class="tf-segments-list" (scroll)="onPreviewScroll($event)">
                  @if (pagesLoading() && pageRenderPairs().length === 0) {
                    <div class="tf-page-skeleton-card" aria-hidden="true" tabindex="-1" style="aspect-ratio: 595 / 842;">
                      <div class="tf-page-skeleton-canvas">
                        <div class="tf-skel-block" style="left:8%;top:9%;width:55%;height:4.5%"></div>
                        <div class="tf-skel-block" style="left:8%;top:18%;width:84%;height:3%"></div>
                        <div class="tf-skel-block" style="left:8%;top:24%;width:78%;height:3%"></div>
                      </div>
                    </div>
                  } @else {
                    @for (pagePair of pageRenderPairs(); track pagePair.pageNumber) {
                      @if (compareMode()) {
                        <div class="tf-page-pair-row" [id]="'preview-page-' + pagePair.pageNumber">
                          <div class="tf-seg-col">
                            <span class="tf-seg-label">Original · Page {{ pagePair.pageNumber }}</span>
                            @if (pagePair.sourceUrl) {
                              <img [src]="pagePair.sourceUrl" [alt]="'Original page ' + pagePair.pageNumber" class="tf-page-pair-img" />
                            } @else {
                              <div class="tf-page-img-placeholder">Loading page {{ pagePair.pageNumber }}...</div>
                            }
                          </div>
                          <div class="tf-seg-col">
                            <div class="tf-seg-head">
                              <span class="tf-seg-label">Translated · Page {{ pagePair.pageNumber }}</span>
                              @if (pagePair.pageResult && pagePair.pageResult.status === 'ORIGINAL_KEPT' && pagePair.pageResult.classification !== 'blank') {
                                <span class="tf-val-badge is-warn">Original kept: {{ pagePair.pageResult.reason || 'OCR/validation failed' }}</span>
                              } @else if (pagePair.pageResult && pagePair.pageResult.status === 'FAILED') {
                                <span class="tf-val-badge is-bad">Original kept: {{ pagePair.pageResult.reason || 'Failed' }}</span>
                              }
                            </div>
                            @if (pagePair.translatedUrl) {
                              <img [src]="pagePair.translatedUrl" [alt]="'Translated page ' + pagePair.pageNumber" class="tf-page-pair-img" />
                            } @else {
                              <div class="tf-page-img-placeholder">Loading page {{ pagePair.pageNumber }}...</div>
                            }
                          </div>
                        </div>
                      } @else {
                        <div class="tf-page-single-row" [id]="'preview-page-' + pagePair.pageNumber">
                          <div class="tf-seg-col">
                            <div class="tf-seg-head">
                              <span class="tf-seg-label">Page {{ pagePair.pageNumber }} · {{ activeTask.targetLanguageName }}</span>
                              @if (pagePair.pageResult && pagePair.pageResult.status === 'ORIGINAL_KEPT' && pagePair.pageResult.classification !== 'blank') {
                                <span class="tf-val-badge is-warn">Original kept: {{ pagePair.pageResult.reason || 'OCR/validation failed' }}</span>
                              } @else if (pagePair.pageResult && pagePair.pageResult.status === 'FAILED') {
                                <span class="tf-val-badge is-bad">Original kept: {{ pagePair.pageResult.reason || 'Failed' }}</span>
                              }
                            </div>
                            @if (pagePair.translatedUrl) {
                              <img [src]="pagePair.translatedUrl" [alt]="'Translated page ' + pagePair.pageNumber" class="tf-page-pair-img" />
                            } @else {
                              <div class="tf-page-img-placeholder">Loading page {{ pagePair.pageNumber }}...</div>
                            }
                          </div>
                        </div>
                      }
                    }
                    @if (hasMorePages()) {
                      <div class="tf-load-more-row">
                        <button
                          type="button"
                          class="tf-pager-btn is-primary"
                          [disabled]="pagesLoading()"
                          (click)="loadMorePages()"
                        >
                          {{ pagesLoading() ? 'Loading next 12 pages...' : 'Load more (' + remainingPagesCount() + ' remaining)' }}
                        </button>
                      </div>
                    }
                  }
                </div>
              } @else {
                <div class="tf-segments-list" (scroll)="onPreviewScroll($event)">
                  @for (pair of orderedPreviewPairs(); track pair.segmentId) {
                    <div
                      [class]="compareMode() ? 'tf-segment-row' : 'tf-segment-single-row'"
                      [class.is-highlighted]="state.highlightedSegmentId() === pair.segmentId"
                      [id]="'preview-' + pair.segmentId"
                    >
                      @if (compareMode()) {
                        <div class="tf-seg-col">
                          <div class="tf-seg-head">
                            <span class="tf-seg-label" [title]="pair.nodeAddress || pair.locationHint">Original · {{ pair.locationHint }}</span>
                            <div class="tf-prov-badges">
                              @if (pair.sourceMethod === 'OCR') {
                                <span class="tf-prov-tag">OCR</span>
                              }
                              @if (pair.extractionConfidence !== undefined && pair.extractionConfidence < 0.99) {
                                <span class="tf-prov-tag">{{ (pair.extractionConfidence * 100) | number:'1.0-0' }}%</span>
                              }
                            </div>
                          </div>
                          <p class="tf-seg-text">{{ pair.sourceText }}</p>
                        </div>
                      }
                      <div class="tf-seg-col">
                        <div class="tf-seg-head">
                          <span class="tf-seg-label">{{ pair.locationHint }} · {{ activeTask.targetLanguageName }}</span>
                          <div class="tf-prov-badges">
                            @if (!compareMode() && pair.sourceMethod === 'OCR') {
                              <span class="tf-prov-tag">OCR</span>
                            }
                            @if (!compareMode() && pair.extractionConfidence !== undefined && pair.extractionConfidence < 0.99) {
                              <span class="tf-prov-tag">{{ (pair.extractionConfidence * 100) | number:'1.0-0' }}%</span>
                            }
                            @if (pair.blocked) {
                              <span class="tf-val-badge is-bad">Blocked</span>
                            } @else if (pair.overflowFlagged) {
                              <span class="tf-val-badge is-warn">Overflow</span>
                            } @else if (pair.validationPassed === false) {
                              <span class="tf-val-badge is-warn">Flagged</span>
                            }
                            @if (pair.roundTripDrift) {
                              <span class="tf-val-badge is-warn">Drift warning</span>
                            }
                          </div>
                        </div>
                        <p class="tf-seg-text" [attr.dir]="pair.rtl ? 'rtl' : 'ltr'">
                          {{ pair.translatedText }}
                        </p>
                      </div>
                    </div>
                  }
                </div>
              }

              @if (showBackToTop()) {
                <button
                  type="button"
                  class="tf-back-to-top-btn"
                  aria-label="Back to top"
                  title="Back to top"
                  (click)="scrollPreviewToTop()"
                >
                  <ts-icon name="arrow-up" [size]="15" />
                  <span>Back to top</span>
                </button>
              }
            </div>
          }
        }
        @if (isSettled() && primaryTask()?.status === 'DONE' && suggestionContext(); as sugCtx) {
          <ts-next-step-suggestions
            [resultReady]="true"
            [context]="sugCtx"
            [completionKey]="primaryTask()!.taskId"
            (suggestionClick)="onSuggestionClicked($event)"
          />
        }
      } @else {
        <div class="tf-empty">
          <p>{{ i18n.t('translateFiles.emptyState') }}</p>
          <button type="button" hlmBtn (click)="state.startNewJob(router)">{{ i18n.t('translateFiles.startTranslating') }}</button>
        </div>
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .tf-output-shell {
      max-width: min(1160px, 96vw);
      margin: 0 auto;
      padding: 6px 8px 10px;
      height: calc(100vh - 122px);
      min-height: 480px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      box-sizing: border-box;
      overflow: hidden;
    }

    .tf-summary-card,
    .tf-preview-card,
    .tf-batch-list {
      background: var(--ts-surface-raised, var(--shell-card));
      border: 1px solid var(--ts-surface-raised-border, var(--border));
      border-radius: var(--ts-radius-card, 20px);
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      box-sizing: border-box;
    }

    .tf-summary-card {
      flex-shrink: 0;
    }

    .tf-preview-card {
      flex: 1;
      min-height: 0;
      overflow: hidden;
      position: relative;
    }

    .tf-progress-track-thin {
      height: 4px;
      margin-top: 2px;
    }

    .tf-header-status {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 500;
      color: var(--text-2);
      white-space: nowrap;
    }

    .tf-fallback-summary {
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
      color: var(--text-2);
    }

    .tf-back-to-top-btn {
      position: absolute;
      right: 22px;
      bottom: 18px;
      z-index: 6;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 12px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.14);
      transition: border-color 0.15s ease, color 0.15s ease, transform 0.15s ease;
    }

    .tf-back-to-top-btn:hover,
    .tf-back-to-top-btn:focus-visible {
      border-color: var(--accent);
      color: var(--accent-strong);
      transform: translateY(-1px);
      outline: 2px solid var(--accent-soft);
      outline-offset: 2px;
    }

    .tf-summary-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      flex-wrap: wrap;
    }

    .tf-summary-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1;
    }

    .tf-icon-back-btn {
      width: 34px;
      height: 34px;
      border-radius: 10px;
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

    .tf-title-meta {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .tf-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .tf-title {
      margin: 0;
      font-size: 19px;
      font-weight: 700;
      color: var(--text);
    }

    .tf-route-badge {
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent-strong);
      font-size: 12px;
      font-weight: 700;
      font-family: var(--ts-font-mono);
    }

    .tf-fidelity-badge {
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
      color: var(--text-2);
      font-size: 11.5px;
      font-weight: 600;
    }

    .tf-title-inline {
      display: inline-flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 0;
    }

    .tf-title-base-btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      border: none;
      border-radius: 8px;
      background: transparent;
      padding: 2px 6px;
      margin: -2px -6px;
      font: inherit;
      font-weight: 700;
      color: var(--text);
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease;
    }

    .tf-title-full {
      font: inherit;
      color: var(--text);
    }

    .tf-title-edit-ico {
      color: var(--text-3);
      opacity: 0.78;
      flex-shrink: 0;
      transition: opacity 0.15s ease, color 0.15s ease;
    }

    .tf-title-base-btn:hover {
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text);
    }

    .tf-title-base-btn:hover .tf-title-edit-ico {
      opacity: 1;
      color: var(--accent-strong);
    }

    .tf-title-base-input,
    .tf-title-base-input:hover,
    .tf-title-base-input:focus,
    .tf-title-base-input:focus-visible {
      border: 0 !important;
      border-bottom: 1.5px solid var(--accent) !important;
      border-radius: 0 !important;
      outline: none !important;
      outline-width: 0 !important;
      box-shadow: none !important;
      -webkit-appearance: none;
      appearance: none;
      background: transparent !important;
      background-color: transparent !important;
      padding: 0 2px 1px 0;
      margin: 0;
      font: inherit;
      font-weight: 700;
      color: var(--text);
      min-width: 3ch;
      max-width: 44ch;
    }

    .tf-title-ext {
      font: inherit;
      font-weight: 700;
      color: var(--text-2);
      user-select: none;
    }

    .tf-sub-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 12.5px;
      color: var(--text-2);
    }

    .tf-sub {
      margin: 0;
      font-size: 12.5px;
      color: var(--text-2);
    }

    .tf-rename-err {
      font-size: 12px;
      font-weight: 600;
      color: var(--danger, #dc2626);
    }

    .tf-preview-head-left {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .tf-preview-head-right {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .tf-compare-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text-2);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }

    .tf-compare-btn.is-active {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent-strong);
    }

    .tf-page-single-row {
      display: grid;
      grid-template-columns: 1fr;
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      padding: 14px;
      border-radius: 12px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
    }

    .tf-segment-single-row {
      display: grid;
      grid-template-columns: 1fr;
      padding: 14px;
      border-radius: 12px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
    }

    .tf-view-toggle {
      display: inline-flex;
      align-items: center;
      padding: 2px;
      border-radius: 999px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
      gap: 2px;
    }

    .tf-view-btn {
      padding: 3px 10px;
      border-radius: 999px;
      border: none;
      background: transparent;
      color: var(--text-2);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .tf-view-btn.is-active {
      background: var(--accent);
      color: var(--accent-ink);
    }

    .tf-page-pair-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      padding: 14px;
      border-radius: 12px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
    }

    .tf-page-pair-img {
      width: 100%;
      height: auto;
      display: block;
      border-radius: 8px;
      background: #ffffff;
      border: 1px solid var(--border);
    }

    .tf-seg-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .tf-prov-badges {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }

    .tf-prov-tag {
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 6px;
      border-radius: 6px;
      background: var(--ts-surface-raised, var(--shell-card));
      border: 1px solid var(--border);
      color: var(--text-2);
    }

    .tf-val-badge {
      font-size: 10.5px;
      font-weight: 650;
      padding: 2px 6px;
      border-radius: 6px;
    }

    .tf-val-badge.is-ok {
      background: var(--accent-soft);
      color: var(--accent-strong);
    }

    .tf-val-badge.is-warn {
      background: var(--warning-soft);
      color: var(--warning);
    }

    .tf-val-badge.is-bad {
      background: var(--danger-soft);
      color: var(--danger);
    }

    .tf-sub-unused {
      display: none;
    }

    .tf-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .tf-download-btn {
      background: var(--accent);
      color: var(--accent-ink);
      text-decoration: none;
    }

    .tf-openin-btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 36px;
      padding: 0 14px;
      border-radius: 10px;
      border: 1px solid var(--border-subtle, #cbd5e1);
      background: var(--bg-surface, #ffffff);
      color: var(--text-primary, #0f172a);
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
    }

    .tf-openin-btn:hover:not(:disabled) {
      background: var(--bg-subtle, #f1f5f9);
      border-color: var(--border-strong, #94a3b8);
    }

    .tf-openin-btn.is-busy {
      cursor: wait;
      border-color: var(--accent, #2563eb);
      background: color-mix(in srgb, var(--accent, #2563eb) 10%, transparent);
      color: var(--accent, #2563eb);
    }

    .tf-openin-btn.is-done {
      border-color: #16a34a;
      background: color-mix(in srgb, #16a34a 10%, transparent);
      color: #15803d;
    }

    :host-context([data-theme="dark"]) .tf-openin-btn.is-done,
    [data-theme="dark"] .tf-openin-btn.is-done {
      color: #4ade80;
    }

    .tf-openin-btn.is-unconfigured,
    .tf-openin-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .tf-btn-spinner {
      width: 13px;
      height: 13px;
      border: 2px solid color-mix(in srgb, var(--accent, #2563eb) 28%, transparent);
      border-top-color: var(--accent, #2563eb);
      border-radius: 999px;
      animation: tfBtnSpin 0.75s linear infinite;
    }

    @keyframes tfBtnSpin {
      to { transform: rotate(360deg); }
    }

    .tf-consent-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 10px;
      padding: 10px 14px;
      border-radius: 10px;
      border: 1px solid var(--border-subtle, #cbd5e1);
      background: var(--bg-subtle, #f8fafc);
    }

    .tf-consent-text {
      margin: 0;
      font-size: 13px;
      color: var(--text-secondary, #475569);
    }

    .tf-consent-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .tf-progress-wrap {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .tf-progress-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 13px;
    }

    .tf-stage-label {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-weight: 550;
      color: var(--text);
    }

    .tf-stage-swap {
      animation: tfStageSwapIn 0.65s cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    .tf-stage-shimmer-text {
      color: var(--text-2, #52525b);
      background: linear-gradient(
        105deg,
        #4b5563 0%,
        #6b7280 34%,
        #cbd5e1 46%,
        #e5e7eb 50%,
        #cbd5e1 54%,
        #6b7280 66%,
        #4b5563 100%
      );
      background-size: 260% 100%;
      -webkit-background-clip: text;
      background-clip: text;
      -webkit-text-fill-color: transparent;
      animation: tfTextShimmer 2.8s cubic-bezier(0.4, 0, 0.6, 1) infinite;
    }

    :host-context([data-theme="dark"]) .tf-stage-shimmer-text {
      color: #9ca3af;
      background: linear-gradient(
        105deg,
        #9ca3af 0%,
        #b8c0cc 34%,
        #e5e7eb 46%,
        #ffffff 50%,
        #e5e7eb 54%,
        #b8c0cc 66%,
        #9ca3af 100%
      );
      background-size: 260% 100%;
      -webkit-background-clip: text;
      background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    .tf-stage-icon {
      color: var(--accent-strong);
      flex-shrink: 0;
    }

    .tf-progress-meta {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }

    .tf-eta-range {
      font-size: 12px;
      color: var(--text-2);
      font-weight: 500;
    }

    .tf-progress-pct {
      font-size: 12.5px;
      font-weight: 650;
      color: var(--text);
      flex-shrink: 0;
    }

    .tf-pager-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 6px 2px 2px;
    }

    .tf-pager-count {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-2);
    }

    .tf-jump-form {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .tf-jump-label {
      font-size: 12px;
      color: var(--text-3);
      font-weight: 550;
    }

    .tf-jump-input {
      width: 72px;
      padding: 4px 8px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-size: 12.5px;
    }

    .tf-pager-btn {
      padding: 5px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .tf-pager-btn.is-primary {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent-strong);
    }

    .tf-load-more-row {
      display: flex;
      justify-content: center;
      padding: 10px 0 4px;
    }

    .tf-page-img-placeholder {
      min-height: 180px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      background: var(--ts-surface-inset, var(--surface));
      color: var(--text-3);
      font-size: 12.5px;
    }

    .tf-progress-track {
      width: 100%;
      height: 8px;
      border-radius: 9999px;
      background: var(--ts-surface-inset, var(--surface));
      overflow: hidden;
    }

    .tf-progress-fill {
      position: relative;
      height: 100%;
      border-radius: 9999px;
      background: var(--accent);
      overflow: hidden;
      transition: width 0.35s cubic-bezier(0.22, 1, 0.36, 1);
    }

    .tf-progress-fill::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(
        90deg,
        transparent 0%,
        rgba(255, 255, 255, 0.42) 50%,
        transparent 100%
      );
      transform: translateX(-100%);
      animation: tfSheenSweep 1.75s cubic-bezier(0.4, 0, 0.2, 1) infinite;
    }

    .tf-batch-list {
      padding: 12px;
      gap: 8px;
    }

    .tf-batch-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 12px;
      border-radius: 12px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
      cursor: pointer;
    }

    .tf-batch-row.is-active {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .tf-batch-left {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .tf-ext-pill {
      padding: 3px 7px;
      border-radius: 6px;
      background: var(--accent-soft);
      color: var(--accent-strong);
      font-size: 11px;
      font-weight: 700;
      font-family: var(--ts-font-mono);
    }

    .tf-batch-name {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text);
    }

    .tf-batch-lang,
    .tf-status-text {
      font-size: 12.5px;
      color: var(--text-2);
    }

    .tf-dl-link,
    .tf-retry-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12.5px;
      font-weight: 650;
      color: var(--accent-strong);
      text-decoration: none;
      background: transparent;
      border: none;
      cursor: pointer;
    }

    .tf-preview-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .tf-section-title {
      margin: 0;
      font-size: 15px;
      font-weight: 650;
      color: var(--text);
    }

    .tf-ready-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent-strong);
      font-size: 12px;
      font-weight: 600;
    }

    .tf-sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .tf-live-pages-list {
      gap: 14px;
    }

    .tf-live-completed-page {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 16px 18px;
      border-radius: 12px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
    }

    .tf-live-page-blocks {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .tf-page-skeleton-card {
      position: relative;
      width: 100%;
      max-width: 680px;
      margin: 0 auto;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px solid var(--border);
      overflow: hidden;
      pointer-events: none;
      user-select: none;
      flex-shrink: 0;
    }

    :host-context([data-theme="dark"]) .tf-page-skeleton-card {
      background: #171b24;
    }

    .tf-page-skeleton-num {
      position: absolute;
      top: 10px;
      right: 12px;
      font-size: 11px;
      font-weight: 600;
      color: var(--text-3);
      font-family: var(--ts-font-mono);
      z-index: 2;
    }

    .tf-page-skeleton-canvas {
      position: relative;
      width: 100%;
      height: 100%;
    }

    .tf-skel-block {
      position: absolute;
      border-radius: 6px;
      background: #e9eef5;
      overflow: hidden;
    }

    .tf-skel-block.is-image {
      border-radius: 10px;
      background: #e2e8f0;
    }

    .tf-skel-block::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(
        102deg,
        rgba(255, 255, 255, 0) 0%,
        rgba(255, 255, 255, 0.35) 35%,
        rgba(255, 255, 255, 0.8) 50%,
        rgba(255, 255, 255, 0.35) 65%,
        rgba(255, 255, 255, 0) 100%
      );
      transform: translateX(-110%);
      animation: tfSheenSweep 2.4s cubic-bezier(0.37, 0, 0.63, 1) infinite;
    }

    :host-context([data-theme="dark"]) .tf-skel-block {
      background: #232938;
    }

    :host-context([data-theme="dark"]) .tf-skel-block.is-image {
      background: #283042;
    }

    :host-context([data-theme="dark"]) .tf-skel-block::after {
      background: linear-gradient(
        102deg,
        rgba(255, 255, 255, 0) 0%,
        rgba(255, 255, 255, 0.05) 35%,
        rgba(255, 255, 255, 0.12) 50%,
        rgba(255, 255, 255, 0.05) 65%,
        rgba(255, 255, 255, 0) 100%
      );
    }

    @media (prefers-reduced-motion: reduce) {
      .tf-skel-block::after,
      .tf-skel-line::after,
      .tf-stage-shimmer-text,
      .tf-spin {
        animation: none !important;
      }
      .tf-skel-block::after,
      .tf-skel-line::after {
        display: none;
      }
    }

    .tf-live-placeholder {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 6px 0 2px;
      overflow: hidden;
    }

    .tf-live-stage-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      font-size: 14px;
      font-weight: 550;
      color: var(--text);
      padding: 4px 0;
      flex-shrink: 0;
    }

    .tf-skeleton-stack {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .tf-skeleton-pair {
      flex: 1;
      min-height: 60px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }

    .tf-skel-line {
      position: relative;
      overflow: hidden;
      height: 100%;
      min-height: 54px;
      border-radius: 12px;
      background: #f1f5f9;
      border: 1px solid rgba(15, 23, 42, 0.05);
    }

    .tf-skel-line::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(
        102deg,
        rgba(255, 255, 255, 0) 0%,
        rgba(255, 255, 255, 0.35) 28%,
        rgba(255, 255, 255, 0.85) 50%,
        rgba(255, 255, 255, 0.35) 72%,
        rgba(255, 255, 255, 0) 100%
      );
      transform: translateX(-110%);
      animation: tfSheenSweep 2.6s cubic-bezier(0.37, 0, 0.63, 1) infinite;
      animation-delay: inherit;
    }

    :host-context([data-theme="dark"]) .tf-skel-line {
      background: #202530;
      border-color: rgba(255, 255, 255, 0.06);
    }

    :host-context([data-theme="dark"]) .tf-skel-line::after {
      background: linear-gradient(
        102deg,
        rgba(255, 255, 255, 0) 0%,
        rgba(255, 255, 255, 0.04) 28%,
        rgba(255, 255, 255, 0.11) 50%,
        rgba(255, 255, 255, 0.04) 72%,
        rgba(255, 255, 255, 0) 100%
      );
    }

    .tf-segments-list {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
      overflow-y: auto;
      scrollbar-gutter: stable;
      padding-right: 10px;
      margin-right: -4px;
    }

    .tf-segments-list::-webkit-scrollbar {
      width: 10px;
    }

    .tf-segments-list::-webkit-scrollbar-track {
      background: transparent;
    }

    .tf-segments-list::-webkit-scrollbar-thumb {
      background: transparent;
      border-radius: 999px;
      border: 2px solid transparent;
      background-clip: padding-box;
    }

    .tf-segments-list:hover::-webkit-scrollbar-thumb,
    .tf-segments-list:active::-webkit-scrollbar-thumb {
      background: var(--ts-scrollbar-thumb, rgba(148, 163, 184, 0.48));
      border: 2px solid transparent;
      background-clip: padding-box;
    }

    .tf-segments-list {
      scrollbar-width: thin;
      scrollbar-color: transparent transparent;
    }

    .tf-segments-list:hover {
      scrollbar-color: var(--ts-scrollbar-thumb, rgba(148, 163, 184, 0.48)) transparent;
    }

    .tf-segment-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      padding: 14px;
      border-radius: 12px;
      background: var(--ts-surface-inset, var(--surface));
      border: 1px solid var(--border);
    }

    .tf-seg-col {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }

    .tf-seg-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--text-3);
    }

    .tf-seg-text {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.6;
      color: var(--text);
      white-space: pre-wrap;
      word-break: break-word;
    }

    .tf-empty {
      text-align: center;
      color: var(--text-2);
      padding: 28px;
      font-size: 14px;
    }

    .tf-spin {
      animation: tfSpin 1.1s linear infinite;
    }

    @keyframes tfSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    @keyframes tfStageSwapIn {
      from {
        opacity: 0;
        transform: translateY(7px);
        filter: blur(2px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
        filter: blur(0);
      }
    }

    @keyframes tfTextShimmer {
      0% { background-position: 130% 50%; }
      100% { background-position: -130% 50%; }
    }

    @keyframes tfSheenSweep {
      0% { transform: translateX(-110%); }
      100% { transform: translateX(110%); }
    }

    @media (prefers-reduced-motion: reduce) {
      .tf-progress-fill,
      .tf-progress-fill::after,
      .tf-spin,
      .tf-stage-swap,
      .tf-stage-shimmer-text,
      .tf-skel-line::after {
        transition: none;
        animation: none;
      }
      .tf-stage-shimmer-text {
        background: none;
        -webkit-text-fill-color: currentColor;
        color: var(--text);
      }
    }

    @media (max-width: 820px) {
      .tf-output-shell {
        height: auto;
        min-height: 0;
        overflow: visible;
      }
      .tf-preview-card {
        overflow: visible;
      }
      .tf-segments-list {
        overflow-y: visible;
        padding-right: 0;
        margin-right: 0;
      }
      .tf-segment-row,
      .tf-page-pair-row,
      .tf-skeleton-pair {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class TranslateOutputComponent implements OnInit, OnDestroy {
  readonly router = inject(Router);
  readonly route = inject(ActivatedRoute);
  readonly state = inject(TranslateStateService);
  private readonly api = inject(TranslateApiService);
  readonly i18n = inject(ToolI18nService);
  readonly toolAuth = inject(ToolAuthService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly fileTransfer = inject(FileTransferService, { optional: true });

  readonly cloudAuthPrompt = signal<boolean>(false);
  readonly platformStatus = signal<TranslatePlatformStatusResponse>({
    google: { configured: false, connected: false },
  });
  readonly platformBtnState = signal<TranslatePlatformButtonState>('idle');
  readonly pendingPlatformConsent = signal<TranslatePlatformSpec | null>(null);
  private platformStageTimer: ReturnType<typeof setTimeout> | null = null;
  private platformAuthCleanup: (() => void) | null = null;

  readonly isPlatformConfigured = computed<boolean>(() =>
    Boolean(this.platformStatus().google?.configured)
  );
  readonly isPlatformBusy = computed<boolean>(() => {
    const s = this.platformBtnState();
    return s === 'preparing' || s === 'uploading' || s === 'ready_to_launch' || s === 'opening';
  });
  readonly primaryPlatformOption = computed<TranslatePlatformSpec | null>(() => {
    const task = this.primaryTask();
    const file = this.primaryFileItem();
    if (!task || !file) return null;
    const ext = task.outputMode === 'TEXT_ONLY'
      ? (task.textExportFormat || 'txt')
      : (parseOutputFileName(this.resolvedOutputFileName(task)).extension || file.format);
    return resolveCompatiblePlatform(ext);
  });

  readonly Math = Math;
  readonly customOutputFileName = signal<string | null>(null);
  readonly editingOutputName = signal<boolean>(false);
  readonly renameDraft = signal<string>('');
  readonly renameError = signal<string | null>(null);
  readonly previewMode = signal<'text' | 'pages'>('text');
  readonly pageCompareMode = signal<boolean>(false);
  readonly textCompareMode = signal<boolean>(true);
  readonly compareMode = computed(() =>
    this.previewMode() === 'pages' ? this.pageCompareMode() : this.textCompareMode()
  );
  private previewModeManuallySet = false;
  readonly pagesLoading = signal<boolean>(false);
  readonly sourcePageMap = signal<Record<number, string>>({});
  readonly translatedPageMap = signal<Record<number, string>>({});
  readonly visiblePageLimit = signal<number>(12);
  readonly rendererTotalPages = signal<number>(0);
  jumpPageValue: number | null = null;
  private srcRenderer: LazyPdfRenderer | null = null;
  private tgtRenderer: LazyPdfRenderer | null = null;
  private pageRenderToken = 0;
  readonly smoothPercent = signal<number>(6);
  readonly roundedPercent = computed(() => Math.min(100, Math.round(this.smoothPercent())));
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private tickCount = 0;

  readonly primaryTask = computed<TargetTranslationTask | null>(
    () => this.state.activeJob()?.files[0]?.targets[0] ?? null
  );

  readonly primaryFileItem = computed(
    () => this.state.activeJob()?.files[0] ?? null
  );

  readonly defaultOutputFileName = computed(() => {
    const task = this.primaryTask();
    if (task?.outputFileName) return task.outputFileName;
    const f = this.primaryFileItem();
    if (!f) return 'translated-file';
    const parsed = parseOutputFileName(f.sanitizedFileName);
    const tgt = formatLanguageFileTag(task?.targetLanguage || 'out', this.state.languages());
    return `${parsed.base}_${tgt}${parsed.extension}`;
  });

  readonly resolvedNameParts = computed(() => {
    const active = this.customOutputFileName() || this.defaultOutputFileName();
    return parseOutputFileName(active);
  });

  readonly liveBlockCount = computed(() => {
    const active = this.state.selectedPreviewTask();
    const total = active?.totalSegments ?? 0;
    if (total > 0) return total;
    const fileSegs = this.primaryFileItem()?.segmentCount ?? 0;
    if (fileSegs > 0) return fileSegs;
    return active?.previewPairs.length ?? 0;
  });

  readonly supportsPageRenderPreview = computed(() => {
    const file = this.primaryFileItem();
    const active = this.state.selectedPreviewTask();
    return (
      file?.format === 'pdf' &&
      active?.outputMode === 'PRESERVE_LAYOUT' &&
      active?.status === 'DONE' &&
      !!this.state.cachedOutputBlobs()[active.taskId]
    );
  });

  readonly totalOutputPages = computed(() => {
    const rCount = this.rendererTotalPages();
    if (rCount > 0) return rCount;
    return this.primaryTask()?.totalPages ?? this.primaryFileItem()?.pageCount ?? 0;
  });

  readonly showBackToTop = signal<boolean>(false);
  private lastScrollEl: HTMLElement | null = null;

  readonly orderedPreviewPairs = computed(() => {
    const raw = this.state.selectedPreviewTask()?.previewPairs ?? [];
    return [...raw].sort((a, b) => {
      const pa = this.extractPageNumberFromPair(a);
      const pb = this.extractPageNumberFromPair(b);
      if (pa !== pb) return pa - pb;
      return (a.index ?? 0) - (b.index ?? 0);
    });
  });

  private extractPageNumberFromPair(pair: { locationHint?: string; nodeAddress?: string }): number {
    const m = /page\s+(\d+)/i.exec(pair.locationHint || '') || /page=(\d+)/i.exec(pair.nodeAddress || '');
    return m ? Number(m[1]) : 1;
  }

  readonly loadedPageCount = computed(() => {
    const active = this.state.selectedPreviewTask();
    if (active && active.status !== 'DONE') {
      return this.livePageSlots().filter((s) => s.completed).length;
    }
    return Math.min(this.visiblePageLimit(), this.totalOutputPages());
  });

  readonly hasMorePages = computed(() =>
    this.loadedPageCount() < this.totalOutputPages()
  );

  readonly remainingPagesCount = computed(() =>
    Math.max(0, this.totalOutputPages() - this.loadedPageCount())
  );

  readonly pageRenderPairs = computed(() => {
    const srcMap = this.sourcePageMap();
    const tgtMap = this.translatedPageMap();
    const active = this.state.selectedPreviewTask();
    const byPageResult = new Map<number, PageResultSummary>();
    for (const pr of active?.pageResults ?? []) {
      byPageResult.set(pr.pageNumber, pr);
    }
    const maxCount = this.loadedPageCount();
    const pairs: Array<{
      pageNumber: number;
      sourceUrl: string | null;
      translatedUrl: string | null;
      pageResult: PageResultSummary | null;
    }> = [];
    for (let p = 1; p <= maxCount; p++) {
      pairs.push({
        pageNumber: p,
        sourceUrl: srcMap[p] ?? null,
        translatedUrl: tgtMap[p] ?? null,
        pageResult: byPageResult.get(p) ?? null,
      });
    }
    return pairs;
  });

  readonly primaryFileTitle = computed(() => {
    const files = this.state.activeJob()?.files ?? [];
    if (files.length === 0) return 'Translation Results';
    if (files.length === 1) return files[0].sanitizedFileName;
    return `${files.length} Translated Files`;
  });

  readonly primarySourceCode = computed(
    () => this.state.activeJob()?.files[0]?.detectedSourceLanguage ?? 'auto'
  );

  readonly primaryFileMeta = computed(() => {
    const f = this.state.activeJob()?.files[0];
    if (!f) return '';
    return `${f.pageCount} page${f.pageCount === 1 ? '' : 's'} · ${formatBytes(f.fileSizeBytes)}`;
  });

  readonly isSettled = computed(() => {
    const job = this.state.activeJob();
    if (!job) return true;
    return job.files.every((f) =>
      f.targets.every((t) => t.status === 'DONE' || t.status === 'FAILED')
    );
  });

  readonly failedPageWarnings = computed(() =>
    (this.state.selectedPreviewTask()?.qaReport?.warnings ?? []).filter(
      (w) => w.category === 'PAGE_PROCESSING_FAILED'
    )
  );

  private readonly announcedPages = new Set<number>();
  readonly pageAnnouncement = signal<string>('');

  readonly livePageSlots = computed(() => {
    const file = this.primaryFileItem();
    const task = this.state.selectedPreviewTask();
    const total = Math.max(1, task?.totalPages || file?.pageCount || 1);
    const hints = file?.pageLayoutHints ?? [];
    const hintMap = new Map<number, (typeof hints)[number]>();
    for (const h of hints) hintMap.set(h.pageNumber, h);

    const byPagePairs = new Map<number, NonNullable<typeof task>['previewPairs']>();
    for (const pair of task?.previewPairs ?? []) {
      const m = /page\s+(\d+)/i.exec(pair.locationHint || '') || /page=(\d+)/i.exec(pair.nodeAddress || '');
      const pNum = m ? Number(m[1]) : 1;
      const list = byPagePairs.get(pNum) ?? [];
      list.push(pair);
      byPagePairs.set(pNum, list);
    }

    const byPageResult = new Map<number, PageResultSummary>();
    for (const pr of task?.pageResults ?? []) byPageResult.set(pr.pageNumber, pr);

    const fallbackBlocks = [
      { x: 0.08, y: 0.09, w: 0.55, h: 0.045, image: false },
      { x: 0.08, y: 0.18, w: 0.84, h: 0.03, image: false },
      { x: 0.08, y: 0.24, w: 0.78, h: 0.03, image: false },
      { x: 0.08, y: 0.30, w: 0.82, h: 0.03, image: false },
      { x: 0.08, y: 0.40, w: 0.72, h: 0.03, image: false },
      { x: 0.08, y: 0.46, w: 0.80, h: 0.03, image: false },
    ];

    const slots: Array<{
      pageNumber: number;
      aspectRatio: string;
      blocks: typeof fallbackBlocks;
      completed: boolean;
      pairs: NonNullable<typeof task>['previewPairs'];
      pageResult: PageResultSummary | null;
    }> = [];

    // Strict ascending contiguous order: hold page N until page N-1 is completed (or blank/image-only)
    let contiguousAllowed = 0;
    for (let p = 1; p <= total; p++) {
      const hasPairs = (byPagePairs.get(p) ?? []).length > 0;
      const pr = byPageResult.get(p);
      const isBlankOrKept = pr?.classification === 'blank' || pr?.status === 'ORIGINAL_KEPT';
      if (hasPairs || (isBlankOrKept && p <= (task?.completedPages ?? 0))) {
        contiguousAllowed = p;
      } else {
        break;
      }
    }

    for (let p = 1; p <= total; p++) {
      const h = hintMap.get(p);
      const w = h && h.widthPt > 0 ? h.widthPt : 595;
      const ht = h && h.heightPt > 0 ? h.heightPt : 842;
      const pairs = byPagePairs.get(p) ?? [];
      const done = p <= contiguousAllowed && pairs.length > 0;
      slots.push({
        pageNumber: p,
        aspectRatio: `${w} / ${ht}`,
        blocks: h?.blocks && h.blocks.length > 0 ? h.blocks : fallbackBlocks,
        completed: done,
        pairs,
        pageResult: byPageResult.get(p) ?? null,
      });
    }
    return slots;
  });

  readonly failedPageSummary = computed(() =>
    this.failedPageWarnings()
      .map((w) => w.locationHint || w.message)
      .join(' · ')
  );

  readonly liveStage = computed<{ phase: string; icon: string; text: string; spin: boolean }>(() => {
    const job = this.state.activeJob();
    const pct = this.smoothPercent();
    const task = this.primaryTask();
    const file = job?.files[0];
    const tgtName = task?.targetLanguageName || 'target language';
    const fmt = (file?.format || 'document').toUpperCase();
    const completed = task?.completedSegments ?? 0;
    const total = task?.totalSegments ?? 0;
    const completedPages = job?.currentPage || task?.completedPages || 0;
    const totalPages = job?.totalPages || task?.totalPages || file?.pageCount || 0;
    const stage = job?.currentStage;

    if (this.isSettled()) {
      return { phase: 'ready', icon: 'check-circle', text: 'Translation ready', spin: false };
    }
    if (job?.stageMessage && job.stageMessage.trim().length > 0) {
      const shortText =
        stage === 'PAGE_COUNT' || stage === 'DETECTION' || stage === 'QUALITY_GATE' || stage === 'OCR'
          ? 'Reading…'
          : stage === 'PDF_BUILD'
            ? 'Adjusting layout…'
            : stage === 'VERIFICATION'
              ? 'Finishing…'
              : stage === 'TRANSLATION' && totalPages > 0 && completedPages > 0
                ? `Translating page ${Math.min(totalPages, completedPages)} of ${totalPages}…`
                : job.stageMessage;
      const ico =
        stage === 'VERIFICATION'
          ? 'shield'
          : stage === 'PDF_BUILD'
            ? 'sparkles'
            : stage === 'DETECTION' || stage === 'QUALITY_GATE' || stage === 'OCR' || stage === 'PAGE_COUNT'
              ? 'file-text'
              : 'loader';
      // Only the active 'loader' icon rotates; document/shield/sparkles/check icons stay stationary.
      return { phase: (stage || 'translate').toLowerCase(), icon: ico, text: shortText, spin: ico === 'loader' };
    }
    if (pct < 16) {
      return {
        phase: 'inspect',
        icon: 'file-text',
        text: totalPages >= 40
          ? `Reading your document (${totalPages} pages). This is a large file, so it will take a few minutes.`
          : `Inspecting ${fmt} text quality...`,
        spin: false,
      };
    }
    if (pct >= 86) {
      return {
        phase: 'assemble',
        icon: 'sparkles',
        text: totalPages > 1
          ? `Building your file, page ${Math.max(1, completedPages || totalPages)} of ${totalPages}...`
          : 'Almost ready. We are preparing your translated file...',
        spin: false,
      };
    }
    if (totalPages > 1 && completedPages > 0) {
      return {
        phase: 'translate',
        icon: 'loader',
        text: totalPages >= 40
          ? `This is a large file. We are translating page ${completedPages} of ${totalPages} and will notify you when it is ready.`
          : `Translating page ${completedPages} of ${totalPages}...`,
        spin: true,
      };
    }
    if (total > 0 && completed > 0) {
      return {
        phase: 'translate',
        icon: 'loader',
        text: `Translating segment ${completed} of ${total} into ${tgtName}...`,
        spin: true,
      };
    }
    if (pct < 38) {
      return { phase: 'prepare', icon: 'globe', text: `Preparing context & translating into ${tgtName}...`, spin: false };
    }
    return { phase: 'translate', icon: 'loader', text: `Translating content into ${tgtName}...`, spin: true };
  });

  readonly hasFailedTasks = computed(() =>
    this.state.activeJob()?.files.some((f) => f.targets.some((t) => t.status === 'FAILED')) ?? false
  );

  readonly hasDoneTasks = computed(() =>
    this.state.activeJob()?.files.some((f) => f.targets.some((t) => t.status === 'DONE')) ?? false
  );

  constructor() {
    effect(() => {
      const settled = this.isSettled();
      if (settled) {
        this.smoothPercent.set(100);
      }
    });

    effect(() => {
      const task = this.state.selectedPreviewTask();
      const total = Math.max(1, task?.totalPages || this.primaryFileItem()?.pageCount || 1);
      const newlyDone = task?.lastCompletedPageNumber;
      if (newlyDone && newlyDone >= 1 && !this.announcedPages.has(newlyDone)) {
        this.announcedPages.add(newlyDone);
        this.pageAnnouncement.set(`Page ${newlyDone} of ${total} translated.`);
      }
    });

    effect(() => {
      const supported = this.supportsPageRenderPreview();
      if (supported && !this.previewModeManuallySet && this.previewMode() !== 'pages') {
        this.previewMode.set('pages');
      }

      const mode = this.previewMode();
      const active = this.state.selectedPreviewTask();
      const srcFile = this.state.files()[0]?.file;
      const tgtBlob = active ? this.state.cachedOutputBlobs()[active.taskId] : undefined;

      if (mode === 'pages' && supported && tgtBlob) {
        const token = ++this.pageRenderToken;
        void this.initLazyPdfPreview(srcFile ?? null, tgtBlob, token);
      }
    });
  }

  setPreviewMode(mode: 'text' | 'pages'): void {
    this.previewModeManuallySet = true;
    this.previewMode.set(mode);
    const job = this.state.activeJob();
    const task = this.state.selectedPreviewTask();
    if (mode === 'text') {
      logTextPerf('TEXT_VIEW_SWITCH', 'EVENT', {
        mode: job?.outputMode,
        jobId: job?.jobId,
        taskId: task?.taskId,
        pairs: task?.previewPairs?.length ?? 0,
      });
      if (task && (!task.previewPairs || task.previewPairs.length === 0)) {
        this.state.loadTaskPreview(task.taskId);
      }
    } else {
      logFilePerf('PAGES_VIEW_SWITCH', 'EVENT', {
        mode: job?.outputMode,
        jobId: job?.jobId,
        taskId: task?.taskId,
      });
    }
  }

  toggleCompareMode(): void {
    if (this.previewMode() === 'pages') {
      this.pageCompareMode.set(!this.pageCompareMode());
      if (this.pageCompareMode() && this.srcRenderer) {
        void this.renderVisiblePageBatch(1, this.loadedPageCount(), this.pageRenderToken);
      }
    } else {
      this.textCompareMode.set(!this.textCompareMode());
    }
  }

  loadMorePages(): void {
    const total = this.totalOutputPages();
    const cur = this.visiblePageLimit();
    if (cur >= total) return;
    const next = Math.min(total, cur + 12);
    this.visiblePageLimit.set(next);
    void this.renderVisiblePageBatch(cur + 1, next, this.pageRenderToken);
  }

  jumpToPage(event: Event): void {
    event.preventDefault();
    const total = this.totalOutputPages();
    if (!total || this.jumpPageValue == null) return;
    const target = Math.max(1, Math.min(total, Math.floor(Number(this.jumpPageValue))));
    if (target > this.visiblePageLimit()) {
      const startFrom = this.visiblePageLimit() + 1;
      const expanded = Math.min(total, Math.ceil(target / 12) * 12);
      this.visiblePageLimit.set(expanded);
      void this.renderVisiblePageBatch(startFrom, expanded, this.pageRenderToken).then(() => {
        setTimeout(() => {
          document.getElementById(`preview-page-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 40);
      });
      return;
    }
    document.getElementById(`preview-page-${target}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  onPreviewScroll(event: Event): void {
    const el = event.target as HTMLElement | null;
    if (!el) return;
    this.lastScrollEl = el;
    this.showBackToTop.set(el.scrollTop > 220);
    if (this.previewMode() !== 'pages' || this.pagesLoading() || !this.hasMorePages()) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 220) {
      this.loadMorePages();
    }
  }

  scrollPreviewToTop(): void {
    const el = this.lastScrollEl || document.querySelector<HTMLElement>('.tf-segments-list');
    if (el) {
      el.scrollTo({ top: 0, behavior: 'smooth' });
    }
    this.showBackToTop.set(false);
    document.getElementById('tf-preview-heading')?.focus({ preventScroll: true });
  }

  private destroyRenderers(): void {
    this.srcRenderer?.destroy();
    this.srcRenderer = null;
    this.tgtRenderer?.destroy();
    this.tgtRenderer = null;
  }

  private async initLazyPdfPreview(srcFile: File | null, tgtBlob: Blob, token: number): Promise<void> {
    this.pagesLoading.set(true);
    this.destroyRenderers();
    this.sourcePageMap.set({});
    this.translatedPageMap.set({});
    this.visiblePageLimit.set(12);
    try {
      const [srcR, tgtR] = await Promise.all([
        srcFile ? LazyPdfRenderer.open(srcFile, 150) : Promise.resolve(null),
        LazyPdfRenderer.open(tgtBlob, 150),
      ]);
      if (this.pageRenderToken !== token) {
        srcR?.destroy();
        tgtR.destroy();
        return;
      }
      this.srcRenderer = srcR;
      this.tgtRenderer = tgtR;
      this.rendererTotalPages.set(tgtR.totalPagesCount);
      await this.renderVisiblePageBatch(1, Math.min(12, tgtR.totalPagesCount), token);
    } catch {
      if (this.pageRenderToken === token) {
        this.previewMode.set('text');
      }
    } finally {
      if (this.pageRenderToken === token) {
        this.pagesLoading.set(false);
      }
    }
  }

  private async renderVisiblePageBatch(startPage: number, endPage: number, token: number): Promise<void> {
    const tgtR = this.tgtRenderer;
    if (!tgtR || endPage < startPage) return;
    this.pagesLoading.set(true);
    try {
      const srcR = this.compareMode() ? this.srcRenderer : null;
      const [tgtBatch, srcBatch] = await Promise.all([
        tgtR.renderRange(startPage, endPage),
        srcR ? srcR.renderRange(startPage, endPage) : Promise.resolve(new Map<number, string>()),
      ]);
      if (this.pageRenderToken !== token) return;
      const nextTgt = { ...this.translatedPageMap() };
      tgtBatch.forEach((url, pageNum) => {
        nextTgt[pageNum] = url;
      });
      this.translatedPageMap.set(nextTgt);

      if (srcBatch.size > 0) {
        const nextSrc = { ...this.sourcePageMap() };
        srcBatch.forEach((url, pageNum) => {
          nextSrc[pageNum] = url;
        });
        this.sourcePageMap.set(nextSrc);
      }
    } finally {
      if (this.pageRenderToken === token) {
        this.pagesLoading.set(false);
      }
    }
  }

  ngOnInit(): void {
    const queryJobId = this.route.snapshot.queryParamMap.get('jobId');
    this.state.rehydrateJobIfNeeded(queryJobId, () => {
      void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
    });

    this.api.getPlatformStatus().subscribe({
      next: (status) => this.platformStatus.set(status),
      error: () => {
        // Keep unconfigured default if status endpoint is unreachable
      },
    });

    const initial = Math.max(6, this.state.activeJob()?.progress ?? 6);
    this.smoothPercent.set(initial);

    // Smoothly ease displayed progress toward backend checkpoints with low main-thread churn (160ms tick)
    this.tickTimer = setInterval(() => {
      this.tickCount++;
      if (this.isSettled()) {
        if (this.smoothPercent() < 100) this.smoothPercent.set(100);
        return;
      }
      const backendPct = this.state.activeJob()?.progress ?? 0;
      const cur = this.smoothPercent();
      if (cur < backendPct) {
        const step = Math.max(0.8, (backendPct - cur) * 0.28);
        const next = Math.min(backendPct, cur + step);
        if (next - cur >= 0.15 || next === backendPct) {
          this.smoothPercent.set(next);
        }
      }
    }, 160);
  }

  ngOnDestroy(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
    }
    this.clearPlatformStageTimer();
    this.platformAuthCleanup?.();
    this.platformAuthCleanup = null;
    this.state.stopWatchers();
    this.destroyRenderers();
  }

  downloadHref(task: TargetTranslationTask): string {
    return this.state.cachedDownloadUrls()[task.taskId] ?? task.downloadUrl ?? '#';
  }

  zipHref(): string | null {
    return this.state.cachedZipUrl() ?? this.state.activeJob()?.zipDownloadUrl ?? null;
  }

  selectPreview(task: TargetTranslationTask): void {
    this.state.selectedPreviewTaskId.set(task.taskId);
    this.state.highlightedSegmentId.set(null);
    if (task.status === 'DONE' && (!task.previewPairs || task.previewPairs.length === 0)) {
      this.state.loadTaskPreview(task.taskId);
    }
  }

  resolvedOutputFileName(task: TargetTranslationTask): string {
    return this.customOutputFileName() || task.outputFileName || this.defaultOutputFileName();
  }

  beginRename(): void {
    const task = this.primaryTask();
    if (!task) return;
    this.renameError.set(null);
    const parts = this.resolvedNameParts();
    this.renameDraft.set(parts.base);
    this.editingOutputName.set(true);
    setTimeout(() => document.querySelector<HTMLInputElement>('.tf-title-base-input')?.select(), 0);
  }

  commitRename(): void {
    const task = this.primaryTask();
    const defaultName = task?.outputFileName || this.defaultOutputFileName();
    const validation = validateOutputBaseName(this.renameDraft(), defaultName);
    this.editingOutputName.set(false);
    if (!validation.valid) {
      this.customOutputFileName.set(defaultName);
      this.renameError.set(validation.error || 'Invalid file name — reverted to default.');
      return;
    }
    this.renameError.set(null);
    this.customOutputFileName.set(validation.fullName);
  }

  readonly suggestionContext = computed<SuggestionResultContext | null>(() => {
    const task = this.primaryTask();
    const file = this.primaryFileItem();
    if (!task || task.status !== 'DONE' || !file) return null;
    const fmt = (file.format || '').toLowerCase();
    const producedType = task.outputMode === 'TEXT_ONLY'
      ? 'text'
      : fmt === 'pdf'
        ? 'pdf'
        : fmt === 'txt' || fmt === 'md' || fmt === 'csv' || fmt === 'html' || fmt === 'srt' || fmt === 'vtt'
          ? 'text'
          : 'file-any';
    return {
      sourceToolId: 'translate-files',
      producedType,
      outputSizeBytes: task.outputSizeBytes || file.fileSizeBytes,
      pageCount: file.pageCount,
      outputFormat: task.outputMode === 'TEXT_ONLY' ? (task.textExportFormat || 'txt') : fmt,
      completedIntent: 'convert',
    };
  });

  async exportToCloud(provider: 'google' | 'dropbox'): Promise<void> {
    if (!this.toolAuth?.isAuthenticated()) {
      this.cloudAuthPrompt.set(true);
      return;
    }
    this.cloudAuthPrompt.set(false);
    const task = this.primaryTask();
    if (!task || task.status !== 'DONE') return;

    const blob = await this.resolveTaskBlob(task);
    if (!blob) {
      this.state.errorMessage.set('Could not load translated file for cloud export.');
      return;
    }
    const fileName = this.resolvedOutputFileName(task);
    const cloud = provider === 'google' ? this.cloudGoogleDrive : this.cloudDropbox;
    if (!cloud) return;
    await cloud.openExportModal({
      title: provider === 'google' ? this.i18n.t('translateFiles.saveToDrive') : this.i18n.t('translateFiles.saveToDropbox'),
      files: [{ blob, fileName }],
    });
  }

  onSuggestionClicked(_item: ScoredSuggestion): void {
    const task = this.primaryTask();
    if (!task || !this.fileTransfer) return;
    const blob = this.state.cachedOutputBlobs()[task.taskId];
    if (!blob) return;
    const fileName = this.resolvedOutputFileName(task);
    this.fileTransfer.setPendingFiles([
      new File([blob], fileName, { type: blob.type || 'application/octet-stream' }),
    ]);
  }

  private async resolveTaskBlob(task: TargetTranslationTask): Promise<Blob | null> {
    const cached = this.state.cachedOutputBlobs()[task.taskId];
    if (cached) return cached;
    const url = task.downloadUrl;
    if (!url) return null;
    try {
      const resp = await fetch(url, { credentials: 'include' });
      if (!resp.ok) return null;
      return await resp.blob();
    } catch {
      return null;
    }
  }

  cancelRename(): void {
    this.editingOutputName.set(false);
    this.renameError.set(null);
  }

  platformButtonLabel(plat: TranslatePlatformSpec): string {
    const s = this.platformBtnState();
    if (s === 'preparing') return 'Getting ready…';
    if (s === 'uploading') return `Preparing in ${plat.targetName}…`;
    if (s === 'ready_to_launch' || s === 'opening') return 'Ready to launch!';
    if (s === 'opened') return 'Launched';
    return plat.label;
  }

  openInCompatiblePlatform(plat: TranslatePlatformSpec): void {
    if (!this.isPlatformConfigured() || this.isPlatformBusy()) return;
    if (!hasValidPlatformConsent()) {
      this.pendingPlatformConsent.set(plat);
      return;
    }
    void this.executePlatformOpen(plat, false);
  }

  acceptPlatformConsent(): void {
    const plat = this.pendingPlatformConsent();
    savePlatformConsent();
    this.pendingPlatformConsent.set(null);
    if (plat) {
      void this.executePlatformOpen(plat, false);
    }
  }

  cancelPlatformConsent(): void {
    this.pendingPlatformConsent.set(null);
  }

  private clearPlatformStageTimer(): void {
    if (this.platformStageTimer) {
      clearTimeout(this.platformStageTimer);
      this.platformStageTimer = null;
    }
  }

  private async executePlatformOpen(plat: TranslatePlatformSpec, isRetryAfterAuth: boolean): Promise<void> {
    const task = this.primaryTask();
    if (!task || task.status !== 'DONE') return;

    this.clearPlatformStageTimer();
    this.platformBtnState.set('preparing');
    const blob = await this.resolveTaskBlob(task);
    if (!blob) {
      this.platformBtnState.set('failed');
      this.state.errorMessage.set("We couldn't open this file on that service. You can still download it.");
      return;
    }

    const fileName = this.resolvedOutputFileName(task);
    this.platformStageTimer = setTimeout(() => {
      if (this.platformBtnState() === 'preparing') {
        this.platformBtnState.set('uploading');
        this.platformStageTimer = setTimeout(() => {
          if (this.platformBtnState() === 'uploading') {
            this.platformBtnState.set('ready_to_launch');
          }
        }, 1000);
      }
    }, 350);

    this.api.openInPlatformUpload(plat.provider, blob, fileName, plat.id, true).subscribe({
      next: (body) => {
        this.clearPlatformStageTimer();
        if (body?.needsAuth && body.authUrl && !isRetryAfterAuth) {
          this.platformBtnState.set('preparing');
          this.launchPlatformOAuthPopup(plat.provider, body.authUrl, () => {
            void this.executePlatformOpen(plat, true);
          }, () => {
            this.platformBtnState.set('failed');
            this.state.errorMessage.set("We couldn't open this file on that service. You can still download it.");
          });
          return;
        }
        if (body?.url) {
          this.platformBtnState.set('opening');
          if (typeof window !== 'undefined') {
            window.open(body.url, '_blank', 'noopener,noreferrer');
          }
          this.platformBtnState.set('opened');
          this.platformStageTimer = setTimeout(() => {
            if (this.platformBtnState() === 'opened') {
              this.platformBtnState.set('idle');
            }
          }, 900);
          return;
        }
        this.platformBtnState.set('failed');
        this.state.errorMessage.set("We couldn't open this file on that service. You can still download it.");
      },
      error: () => {
        this.clearPlatformStageTimer();
        this.platformBtnState.set('failed');
        this.state.errorMessage.set("We couldn't open this file on that service. You can still download it.");
      },
    });
  }

  private launchPlatformOAuthPopup(
    provider: string,
    authUrl: string,
    onSuccess: () => void,
    onFail: () => void
  ): void {
    if (typeof window === 'undefined') {
      onFail();
      return;
    }
    const popup = window.open(authUrl, 'acklet-platform-auth', 'width=540,height=680,noopener=no');
    if (!popup) {
      onFail();
      return;
    }
    this.platformAuthCleanup?.();
    let settled = false;
    const cleanup = () => {
      window.removeEventListener('message', onMsg);
      clearInterval(pollClosed);
      this.platformAuthCleanup = null;
    };
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === 'acklet-platform-auth' && ev.data?.platform === provider) {
        settled = true;
        cleanup();
        if (ev.data.ok) {
          this.api.getPlatformStatus().subscribe({ next: (s) => this.platformStatus.set(s), error: () => {} });
          onSuccess();
        } else {
          onFail();
        }
      }
    };
    const pollClosed = setInterval(() => {
      if (popup.closed && !settled) {
        settled = true;
        cleanup();
        onFail();
      }
    }, 500);
    window.addEventListener('message', onMsg);
    this.platformAuthCleanup = cleanup;
  }
}
