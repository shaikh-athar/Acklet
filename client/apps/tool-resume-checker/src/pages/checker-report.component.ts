// apps/tool-resume-checker/src/pages/checker-report.component.ts
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  AdaptiveDropdownComponent,
  HlmBadgeImports,
  HlmButtonImports,
  ToastService,
  ToolI18nService,
  TsErrorBannerComponent,
  TsIconComponent,
  TsProgressBarComponent,
} from '@acklet/tool-shell';
import {
  CHECKER_RUBRIC,
  type CheckerPreviewRef,
  type CountryCode,
} from '@acklet/shared/resume';
import { ResumeCheckerStateService } from '../services/resume-checker-state.service';
import {
  buildCheckerSummaryText,
  generateCheckerReportPdf,
} from '../utils/checker-report-export.util';

@Component({
  selector: 'app-checker-report',
  standalone: true,
  imports: [
    CommonModule,
    AdaptiveDropdownComponent,
    HlmBadgeImports,
    HlmButtonImports,
    TsErrorBannerComponent,
    TsIconComponent,
    TsProgressBarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rc-report-page">
      @if (!report(); as repFallback) {
        <section class="rc-card rc-empty-report">
          <h1 tabindex="-1" class="rc-page-title">{{ i18n.t('resumeChecker.report.noReportTitle') }}</h1>
          <p class="rc-sub">{{ i18n.t('resumeChecker.report.noReportSubtitle') }}</p>
          <div>
            <button type="button" hlmBtn (click)="checkAnother()">
              <ts-icon name="upload" [size]="15" />
              <span>{{ i18n.t('resumeChecker.report.checkAnother') }}</span>
            </button>
          </div>
        </section>
      } @else {
        @let rep = report()!;
        <header class="rc-report-topbar">
          <div class="rc-topbar-id">
            <h1 tabindex="-1" class="rc-page-title">{{ rep.fileName }}</h1>
            <p class="rc-sub">
              {{ rep.fileType.toUpperCase() }} · {{ rep.pageCount }} p · {{ rep.wordCount }} w · {{ rep.countryNotes.countryName }}
            </p>
          </div>

          <div class="rc-topbar-controls">
            <ts-adaptive-dropdown
              [(isOpen)]="countryMenuOpen"
              [ariaLabel]="i18n.t('resumeChecker.input.countryAria')"
              align="right"
              menuWidth="240px"
            >
              <button
                trigger
                type="button"
                hlmBtn
                variant="outline"
                size="sm"
                aria-haspopup="listbox"
                [attr.aria-expanded]="countryMenuOpen()"
              >
                <ts-icon name="globe" [size]="14" />
                <span>{{ rep.countryNotes.countryName }}</span>
                <ts-icon name="chevron-down" [size]="14" />
              </button>

              <div class="rc-menu-list" role="listbox" [attr.aria-label]="i18n.t('resumeChecker.input.countryAria')">
                @for (opt of state.countryOptions; track opt.code) {
                  <button
                    type="button"
                    role="option"
                    class="rc-menu-option"
                    [class.is-active]="state.selectedCountry() === opt.code"
                    [attr.aria-selected]="state.selectedCountry() === opt.code"
                    (click)="switchCountry(opt.code)"
                  >
                    <span>{{ opt.label }}</span>
                    @if (state.selectedCountry() === opt.code) {
                      <ts-icon name="check" [size]="14" />
                    }
                  </button>
                }
              </div>
            </ts-adaptive-dropdown>
          </div>
        </header>

        <div class="rc-report-grid">
          <!-- LEFT PANEL (sticky on desktop, scrolls with page on mobile) -->
          <aside class="rc-left-col" [attr.aria-label]="i18n.t('resumeChecker.report.overallTitle')">
            <div class="rc-sticky-panel">
              <section class="rc-card rc-score-card">
                <div class="rc-score-top">
                  <span class="rc-kicker">{{ i18n.t('resumeChecker.report.overallTitle') }}</span>
                  <span
                    hlmBadge
                    [variant]="rep.overallScore !== null && rep.overallScore >= 80 ? 'default' : rep.overallScore !== null && rep.overallScore >= 60 ? 'secondary' : 'destructive'"
                  >
                    {{ rep.label }}
                  </span>
                </div>

                <!-- Semicircular SVG Gauge -->
                <div class="rc-gauge-wrap">
                  <svg
                    viewBox="0 0 200 118"
                    class="rc-gauge-svg"
                    role="img"
                    [attr.aria-label]="i18n.t('resumeChecker.report.overallTitle') + ': ' + (rep.overallScore ?? 0) + '/100'"
                  >
                    <path
                      d="M 20 100 A 80 80 0 0 1 180 100"
                      fill="none"
                      stroke="var(--border-strong, #303744)"
                      stroke-width="16"
                      stroke-linecap="round"
                    />
                    <path
                      d="M 20 100 A 80 80 0 0 1 180 100"
                      fill="none"
                      [attr.stroke]="gaugeStrokeColor()"
                      stroke-width="16"
                      stroke-linecap="round"
                      [attr.stroke-dasharray]="gaugeArcLength"
                      [attr.stroke-dashoffset]="gaugeDashOffset()"
                    />
                  </svg>
                  <div class="rc-gauge-readout">
                    @if (rep.overallScore !== null) {
                      <strong class="rc-gauge-number">{{ rep.overallScore }}</strong>
                      <span class="rc-gauge-max">/100</span>
                    } @else {
                      <strong class="rc-gauge-ocr">{{ i18n.t('resumeChecker.report.ocrFallbackScore') }}</strong>
                    }
                  </div>
                </div>

                <p class="rc-weights-line">
                  {{ i18n.t('resumeChecker.report.weightsLabel') }}:
                  @for (sub of rep.subScores; track sub.id; let last = $last) {
                    <span>{{ sub.label }} {{ sub.weightPercent }}%</span>@if (!last) {<span> · </span>}
                  }
                </p>

                <!-- Four sub-scores with bars -->
                <div class="rc-subscore-list">
                  @for (sub of rep.subScores; track sub.id) {
                    <div class="rc-subscore-item">
                      <div class="rc-subscore-head">
                        <span class="rc-subscore-label">
                          {{ sub.label }}
                          <small class="rc-weight-tag">({{ sub.weightPercent }}%)</small>
                        </span>
                        @if (sub.id === 'job-match' && !rep.hasJobDescription) {
                          <span class="rc-subscore-muted">—</span>
                        } @else if (rep.isScannedBlocked && sub.id !== 'ats-essentials') {
                          <span class="rc-subscore-muted">—</span>
                        } @else {
                          <span class="rc-subscore-val">{{ sub.earned }}/{{ sub.max }}</span>
                        }
                      </div>

                      @if (sub.id === 'job-match' && !rep.hasJobDescription) {
                        <p class="rc-jd-missing-note">{{ i18n.t('resumeChecker.report.addJdPrompt') }}</p>
                        @if (!jdEditorOpen()) {
                          <button
                            type="button"
                            hlmBtn
                            variant="outline"
                            size="xs"
                            (click)="openJdEditor()"
                          >
                            <ts-icon name="plus" [size]="13" />
                            <span>{{ i18n.t('resumeChecker.report.addJdButton') }}</span>
                          </button>
                        }
                      } @else if (rep.isScannedBlocked && sub.id !== 'ats-essentials') {
                        <p class="rc-jd-missing-note">{{ sub.unavailableReason }}</p>
                      } @else {
                        <ts-progress-bar
                          [value]="sub.percent"
                          [showPercent]="false"
                          [ariaLabel]="sub.label"
                        />
                      }
                    </div>
                  }
                </div>

                @if (jdEditorOpen()) {
                  <div class="rc-inline-jd">
                    <textarea
                      class="rc-textarea"
                      rows="4"
                      [value]="jdDraft()"
                      [placeholder]="i18n.t('resumeChecker.input.jdPlaceholder')"
                      [attr.aria-label]="i18n.t('resumeChecker.input.jdLabel')"
                      (input)="jdDraft.set($any($event.target).value)"
                    ></textarea>
                    <div class="rc-inline-jd-actions">
                      <button type="button" hlmBtn size="xs" (click)="applyJdDraft()">
                        <span>{{ i18n.t('resumeChecker.report.updateJdButton') }}</span>
                      </button>
                      <button type="button" hlmBtn variant="ghost" size="xs" (click)="jdEditorOpen.set(false)">
                        <span>{{ i18n.t('resumeChecker.report.cancelJdButton') }}</span>
                      </button>
                    </div>
                  </div>
                }

                <!-- Action Buttons -->
                <div class="rc-left-actions">
                  <button
                    type="button"
                    hlmBtn
                    class="rc-action-full"
                    [disabled]="downloadingPdf()"
                    (click)="downloadPdfReport()"
                  >
                    <ts-icon name="download-cloud" [size]="15" />
                    <span>
                      {{ downloadingPdf() ? i18n.t('resumeChecker.report.downloadingPdf') : i18n.t('resumeChecker.report.downloadPdf') }}
                    </span>
                  </button>

                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    class="rc-action-full"
                    (click)="copySummary()"
                  >
                    <ts-icon name="copy" [size]="15" />
                    <span>{{ i18n.t('resumeChecker.report.copySummary') }}</span>
                  </button>

                  <button
                    type="button"
                    hlmBtn
                    variant="ghost"
                    class="rc-action-full"
                    (click)="checkAnother()"
                  >
                    <ts-icon name="rotate-ccw" [size]="15" />
                    <span>{{ i18n.t('resumeChecker.report.checkAnother') }}</span>
                  </button>
                </div>
              </section>
            </div>
          </aside>

          <!-- RIGHT COLUMN: Improve, Missing, Detailed Results, Parsed Text / Original Preview, Country Notes, Rubric -->
          <main class="rc-right-col">
            @if (rep.isScannedBlocked && rep.scannedReason) {
              <ts-error-banner
                variant="error"
                [title]="i18n.t('resumeChecker.report.ocrBannerTitle')"
                [message]="rep.scannedReason"
                [dismissible]="false"
                [showErrorReport]="false"
              />
            }

            <!-- IMPROVE SECTION (Top 5 biggest score impact first) -->
            <section class="rc-card" [attr.aria-label]="i18n.t('resumeChecker.report.improveTitle')">
              <div class="rc-sec-head">
                <div>
                  <h2 class="rc-sec-title">{{ i18n.t('resumeChecker.report.improveTitle') }}</h2>
                  <p class="rc-sec-sub">{{ i18n.t('resumeChecker.report.improveSubtitle') }}</p>
                </div>
              </div>

              @if (rep.topImprovements.length === 0) {
                <p class="rc-all-good">{{ i18n.t('resumeChecker.report.improveAllClear') }}</p>
              } @else {
                <ol class="rc-improve-list">
                  @for (imp of rep.topImprovements; track imp.id) {
                    <li class="rc-improve-item">
                      <span class="rc-rank-pill">{{ imp.rank }}</span>
                      <div class="rc-improve-body">
                        <div class="rc-improve-top">
                          <strong class="rc-improve-title">{{ imp.title }}</strong>
                          <div class="rc-improve-badges">
                            <span hlmBadge variant="secondary">{{ imp.subScoreLabel }}</span>
                            @if (imp.potentialGain > 0) {
                              <span class="rc-gain-pill">+{{ imp.potentialGain }} {{ i18n.t('resumeChecker.report.pointsUnit') }}</span>
                            }
                          </div>
                        </div>
                        <p class="rc-improve-fix">{{ imp.exactFix }}</p>
                        @if (imp.previewRef; as pref) {
                          <button
                            type="button"
                            class="rc-jump-btn rc-interactive"
                            (click)="jumpToPreview(pref)"
                          >
                            <ts-icon name="arrow-down" [size]="13" />
                            <span>
                              {{ i18n.t('resumeChecker.report.jumpToPreview') }}
                              @if (pref.lineNumber) {
                                (#{{ pref.lineNumber }})
                              }
                            </span>
                          </button>
                        }
                      </div>
                    </li>
                  }
                </ol>
              }
            </section>

            <!-- MISSING SECTION -->
            <section class="rc-card" [attr.aria-label]="i18n.t('resumeChecker.report.missingTitle')">
              <div class="rc-sec-head">
                <div>
                  <h2 class="rc-sec-title">{{ i18n.t('resumeChecker.report.missingTitle') }}</h2>
                  <p class="rc-sec-sub">{{ i18n.t('resumeChecker.report.missingSubtitle') }}</p>
                </div>
              </div>

              @if (rep.missingItems.length === 0) {
                <p class="rc-all-good">{{ i18n.t('resumeChecker.report.missingNone') }}</p>
              } @else {
                <ul class="rc-missing-list">
                  @for (m of rep.missingItems; track m.id) {
                    <li class="rc-missing-item">
                      <div class="rc-missing-top">
                        <strong>{{ m.item }}</strong>
                        <span hlmBadge variant="outline">{{ m.source }}</span>
                      </div>
                      <p class="rc-missing-why">{{ m.whyExpected }}</p>
                    </li>
                  }
                </ul>
              }
            </section>

            <!-- DETAILED RESULTS GROUPED BY SUB-SCORE -->
            <section class="rc-card" [attr.aria-label]="i18n.t('resumeChecker.report.detailsTitle')">
              <h2 class="rc-sec-title">{{ i18n.t('resumeChecker.report.detailsTitle') }}</h2>

              <div class="rc-detail-groups">
                @for (sub of rep.subScores; track sub.id) {
                  <div class="rc-detail-group">
                    <div class="rc-detail-group-head">
                      <div class="rc-detail-group-title">
                        <h3>{{ sub.label }}</h3>
                        <span class="rc-weight-tag">{{ sub.weightPercent }}%</span>
                      </div>
                      @if (sub.id === 'job-match' && !rep.hasJobDescription) {
                        <span hlmBadge variant="secondary">{{ i18n.t('resumeChecker.report.addJdPrompt') }}</span>
                      } @else if (rep.isScannedBlocked && sub.id !== 'ats-essentials') {
                        <span hlmBadge variant="destructive">{{ i18n.t('resumeChecker.report.ocrFallbackScore') }}</span>
                      } @else {
                        <span
                          class="rc-score-pill"
                          [class.is-pass]="sub.status === 'pass'"
                          [class.is-warn]="sub.status === 'warn'"
                          [class.is-fail]="sub.status === 'fail'"
                        >
                          {{ sub.earned }}/{{ sub.max }}
                        </span>
                      }
                    </div>

                    @if (sub.id === 'job-match' && rep.keywordMatch; as km) {
                      <div class="rc-kw-grid">
                        <div class="rc-kw-box">
                          <strong class="rc-kw-heading">
                            {{ i18n.t('resumeChecker.report.matchedKeywords') }} ({{ km.matched.length }})
                          </strong>
                          <div class="rc-kw-chips">
                            @for (kw of km.matched; track kw) {
                              <span class="rc-kw-chip is-matched">{{ kw }}</span>
                            }
                          </div>
                        </div>
                        <div class="rc-kw-box">
                          <strong class="rc-kw-heading">
                            {{ i18n.t('resumeChecker.report.missingKeywords') }} ({{ km.missing.length }})
                          </strong>
                          <div class="rc-kw-chips">
                            @for (kw of km.missing; track kw) {
                              <span class="rc-kw-chip is-missing">{{ kw }}</span>
                            }
                          </div>
                        </div>
                      </div>
                    }

                    @if (sub.checks.length > 0) {
                      <div class="rc-checks-stack">
                        @for (chk of sub.checks; track chk.id) {
                          <article
                            class="rc-check-card"
                            [class.is-pass]="chk.severity === 'pass'"
                            [class.is-warn]="chk.severity === 'warn'"
                            [class.is-fail]="chk.severity === 'fail'"
                          >
                            <div class="rc-check-top">
                              <div class="rc-check-title-wrap">
                                <span class="rc-sev-dot" [class]="'is-' + chk.severity" aria-hidden="true"></span>
                                <strong class="rc-check-title">{{ chk.title }}</strong>
                              </div>
                              @if (chk.pointsMax > 0) {
                                <span class="rc-check-pts">{{ chk.pointsEarned }}/{{ chk.pointsMax }}</span>
                              } @else if (chk.pointsLost > 0) {
                                <span class="rc-check-pts is-lost">-{{ chk.pointsLost }} {{ i18n.t('resumeChecker.report.pointsUnit') }}</span>
                              }
                            </div>

                            <dl class="rc-check-dl">
                              <div class="rc-check-row">
                                <dt>{{ i18n.t('resumeChecker.report.whatWeFound') }}</dt>
                                <dd>{{ chk.whatWeFound }}</dd>
                              </div>
                              <div class="rc-check-row">
                                <dt>{{ i18n.t('resumeChecker.report.whyItMatters') }}</dt>
                                <dd>{{ chk.whyItMatters }}</dd>
                              </div>
                              @if (chk.severity !== 'pass') {
                                <div class="rc-check-row">
                                  <dt>{{ i18n.t('resumeChecker.report.exactFix') }}</dt>
                                  <dd class="rc-fix-dd">{{ chk.exactFix }}</dd>
                                </div>
                              }
                            </dl>

                            @if (chk.previewRef; as pref) {
                              <button
                                type="button"
                                class="rc-jump-btn rc-interactive"
                                (click)="jumpToPreview(pref)"
                              >
                                <ts-icon name="file-text" [size]="13" />
                                <span>
                                  {{ i18n.t('resumeChecker.report.jumpToPreview') }}
                                  @if (pref.lineNumber) {
                                    ({{ pref.sectionHeading }} · #{{ pref.lineNumber }})
                                  }
                                </span>
                              </button>
                            }
                          </article>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            </section>

            <!-- PARSED TEXT / ORIGINAL PREVIEW -->
            <section id="rc-preview-section" class="rc-card" [attr.aria-label]="i18n.t('resumeChecker.report.previewTitle')">
              <div class="rc-preview-head">
                <div>
                  <h2 class="rc-sec-title">{{ i18n.t('resumeChecker.report.previewTitle') }}</h2>
                  <p class="rc-sec-sub">{{ i18n.t('resumeChecker.report.parsedTextHint') }}</p>
                </div>

                <div class="rc-pane-tabs" role="tablist" [attr.aria-label]="i18n.t('resumeChecker.report.previewTitle')">
                  <button
                    type="button"
                    role="tab"
                    class="rc-pane-tab rc-interactive"
                    [class.is-active]="previewTab() === 'parsed'"
                    [attr.aria-selected]="previewTab() === 'parsed'"
                    (click)="previewTab.set('parsed')"
                  >
                    {{ i18n.t('resumeChecker.report.tabParsedText') }}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    class="rc-pane-tab rc-interactive"
                    [class.is-active]="previewTab() === 'original'"
                    [attr.aria-selected]="previewTab() === 'original'"
                    (click)="switchToOriginalPreview()"
                  >
                    {{ i18n.t('resumeChecker.report.tabOriginalPreview') }}
                  </button>
                </div>
              </div>

              @if (previewTab() === 'parsed') {
                @if (rep.diagnostics.lines.length === 0) {
                  <p class="rc-sub">{{ rep.scannedReason || rep.diagnostics.rawExtractedText }}</p>
                } @else {
                  <div class="rc-parsed-lines" role="region" [attr.aria-label]="i18n.t('resumeChecker.report.tabParsedText')">
                    @for (line of rep.diagnostics.lines; track line.lineNumber) {
                      <div
                        [id]="'rc-line-' + line.lineNumber"
                        class="rc-parsed-line"
                        [class.is-highlighted]="highlightedLine() === line.lineNumber"
                      >
                        <span class="rc-line-num">{{ line.lineNumber }}</span>
                        <span class="rc-line-sec">{{ line.section }}</span>
                        <span class="rc-line-text">{{ line.text }}</span>
                      </div>
                    }
                  </div>
                }
              } @else {
                @if (rep.fileType === 'pdf') {
                  @if (state.previewLoading()) {
                    <p class="rc-sub">{{ i18n.t('resumeChecker.report.originalPreviewLoading') }}</p>
                  } @else if (state.pdfPreviewUrls().length > 0) {
                    <div class="rc-pdf-pages">
                      @for (url of state.pdfPreviewUrls(); track $index) {
                        <img
                          [src]="url"
                          [alt]="rep.fileName + ' page ' + ($index + 1)"
                          class="rc-pdf-page-img"
                        />
                      }
                    </div>
                  } @else {
                    <pre class="rc-docx-preview">{{ rep.diagnostics.rawExtractedText }}</pre>
                  }
                } @else {
                  <p class="rc-sub">{{ i18n.t('resumeChecker.report.originalPreviewDocxNote') }}</p>
                  <div class="rc-docx-sheet">
                    @for (line of rep.diagnostics.lines; track line.lineNumber) {
                      <p class="rc-docx-line" [class.is-heading]="isSectionLine(line.text, line.section)">
                        {{ line.text }}
                      </p>
                    }
                  </div>
                }
              }
            </section>

            <!-- COUNTRY NOTES -->
            <section class="rc-card" [attr.aria-label]="i18n.t('resumeChecker.report.countryNotesTitle')">
              <h2 class="rc-sec-title">
                {{ i18n.t('resumeChecker.report.countryNotesTitle') }} — {{ rep.countryNotes.countryName }}
              </h2>
              <div class="rc-country-grid">
                @for (item of rep.countryNotes.items; track item.label) {
                  <article class="rc-country-item">
                    <div class="rc-country-top">
                      <strong>{{ item.label }}</strong>
                      <a
                        [href]="item.sourceUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="rc-source-link"
                      >
                        <span>{{ item.sourceLabel }}</span>
                        <ts-icon name="external-link" [size]="12" />
                      </a>
                    </div>
                    <p class="rc-country-val">{{ item.value }}</p>
                  </article>
                }
              </div>
            </section>

            <!-- PUBLISHED RUBRIC -->
            <section class="rc-card" [attr.aria-label]="i18n.t('resumeChecker.report.rubricTitle')">
              <button
                type="button"
                class="rc-rubric-toggle rc-interactive"
                [attr.aria-expanded]="rubricOpen()"
                (click)="rubricOpen.set(!rubricOpen())"
              >
                <span class="rc-sec-title">{{ i18n.t('resumeChecker.report.rubricTitle') }}</span>
                <span class="rc-toggle-pill">
                  {{ rubricOpen() ? i18n.t('resumeChecker.report.rubricToggleHide') : i18n.t('resumeChecker.report.rubricToggleShow') }}
                </span>
              </button>

              @if (rubricOpen()) {
                <div class="rc-rubric-grid">
                  @for (cat of rubric.categories; track cat.id) {
                    <div class="rc-rubric-cat">
                      <div class="rc-rubric-cat-head">
                        <strong>{{ cat.label }}</strong>
                        <span hlmBadge variant="secondary">{{ cat.weightPercent }}%</span>
                      </div>
                      <p class="rc-sub">{{ cat.description }}</p>
                      <ul class="rc-rubric-checks">
                        @for (c of cat.checks; track c.id) {
                          <li>
                            <strong>{{ c.title }}@if (c.maxPoints > 0) { ({{ c.maxPoints }} {{ i18n.t('resumeChecker.report.pointsUnit') }})}</strong>
                            <div>{{ i18n.t('resumeChecker.report.passCondition') }}: {{ c.passCondition }}</div>
                            <div>{{ i18n.t('resumeChecker.report.failCondition') }}: {{ c.failCondition }}</div>
                          </li>
                        }
                      </ul>
                    </div>
                  }
                </div>
              }
            </section>
          </main>
        </div>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .rc-report-page {
      max-width: 1260px;
      margin: 0 auto;
      padding: 6px 4px 36px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .rc-report-topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .rc-page-title {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
      outline: none;
      word-break: break-word;
    }

    .rc-sub {
      margin: 3px 0 0;
      font-size: 13px;
      color: var(--text-2);
    }

    .rc-report-grid {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    @media (min-width: 1024px) {
      .rc-report-grid {
        display: grid;
        grid-template-columns: 320px minmax(0, 1fr);
        gap: 18px;
        align-items: start;
      }

      .rc-sticky-panel {
        position: sticky;
        top: 12px;
      }
    }

    .rc-right-col {
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-width: 0;
    }

    .rc-card {
      padding: 18px;
      border-radius: var(--ts-radius-card, 20px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      box-shadow: var(--shell-card-shadow);
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .rc-empty-report {
      max-width: 560px;
      margin: 32px auto;
      text-align: center;
      align-items: center;
      padding: 32px 24px;
    }

    .rc-score-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .rc-kicker {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-2);
    }

    .rc-gauge-wrap {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding-top: 4px;
    }

    .rc-gauge-svg {
      width: 190px;
      height: 112px;
      display: block;
    }

    .rc-gauge-readout {
      margin-top: -34px;
      display: flex;
      align-items: baseline;
      gap: 2px;
    }

    .rc-gauge-number {
      font-size: 36px;
      line-height: 1;
      font-weight: 800;
      color: var(--text);
    }

    .rc-gauge-max {
      font-size: 14px;
      font-weight: 600;
      color: var(--text-2);
    }

    .rc-gauge-ocr {
      font-size: 22px;
      font-weight: 700;
      color: var(--danger);
    }

    .rc-weights-line {
      margin: 4px 0 0;
      text-align: center;
      font-size: 11.5px;
      color: var(--text-2);
      line-height: 1.45;
    }

    .rc-subscore-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding-top: 6px;
      border-top: 1px solid var(--border);
    }

    .rc-subscore-item {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .rc-subscore-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
    }

    .rc-subscore-label {
      font-weight: 600;
      color: var(--text);
    }

    .rc-weight-tag {
      font-size: 11.5px;
      font-weight: 500;
      color: var(--text-2);
    }

    .rc-subscore-val {
      font-weight: 700;
      color: var(--text);
      font-variant-numeric: tabular-nums;
    }

    .rc-subscore-muted {
      color: var(--text-3);
      font-weight: 600;
    }

    .rc-jd-missing-note {
      margin: 0;
      font-size: 12px;
      color: var(--text-2);
    }

    .rc-inline-jd {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rc-inline-jd-actions {
      display: flex;
      gap: 8px;
    }

    .rc-left-actions {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }

    .rc-action-full {
      width: 100%;
      justify-content: center;
    }

    .rc-sec-title {
      margin: 0;
      font-size: 16.5px;
      font-weight: 700;
      color: var(--text);
    }

    .rc-sec-sub {
      margin: 2px 0 0;
      font-size: 12.5px;
      color: var(--text-2);
    }

    .rc-all-good {
      margin: 0;
      font-size: 13.5px;
      font-weight: 500;
      color: var(--success);
    }

    .rc-improve-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rc-improve-item {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 12px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
    }

    .rc-rank-pill {
      width: 26px;
      height: 26px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--accent);
      color: var(--accent-ink);
      font-size: 12.5px;
      font-weight: 700;
      flex-shrink: 0;
    }

    .rc-improve-body {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rc-improve-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .rc-improve-title {
      font-size: 14px;
      font-weight: 600;
      color: var(--text);
    }

    .rc-improve-badges {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .rc-gain-pill {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      background: var(--warning-soft);
      color: var(--warning);
      border: 1px solid var(--warning-border);
    }

    .rc-improve-fix {
      margin: 0;
      font-size: 13px;
      color: var(--text-2);
      line-height: 1.45;
    }

    .rc-missing-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rc-missing-item {
      padding: 10px 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rc-missing-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13.5px;
      color: var(--text);
    }

    .rc-missing-why {
      margin: 0;
      font-size: 12.5px;
      color: var(--text-2);
    }

    .rc-detail-groups {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .rc-detail-group {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 12px;
      border-top: 1px solid var(--border);
    }

    .rc-detail-group:first-child {
      padding-top: 0;
      border-top: 0;
    }

    .rc-detail-group-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .rc-detail-group-title {
      display: inline-flex;
      align-items: baseline;
      gap: 8px;
    }

    .rc-detail-group-title h3 {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
    }

    .rc-score-pill {
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      border: 1px solid var(--border);
    }

    .rc-score-pill.is-pass {
      background: var(--success-soft);
      color: var(--success);
      border-color: var(--success-border);
    }

    .rc-score-pill.is-warn {
      background: var(--warning-soft);
      color: var(--warning);
      border-color: var(--warning-border);
    }

    .rc-score-pill.is-fail {
      background: var(--danger-soft);
      color: var(--danger);
      border-color: var(--danger-border);
    }

    .rc-kw-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }

    .rc-kw-box {
      padding: 10px 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rc-kw-heading {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text);
    }

    .rc-kw-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rc-kw-chip {
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
    }

    .rc-kw-chip.is-matched {
      background: var(--success-soft);
      color: var(--success);
      border: 1px solid var(--success-border);
    }

    .rc-kw-chip.is-missing {
      background: var(--warning-soft);
      color: var(--warning);
      border: 1px solid var(--warning-border);
    }

    .rc-checks-stack {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rc-check-card {
      padding: 12px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rc-check-card.is-fail {
      border-color: var(--danger-border);
    }

    .rc-check-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .rc-check-title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .rc-sev-dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
      flex-shrink: 0;
    }

    .rc-sev-dot.is-pass { background: var(--success); }
    .rc-sev-dot.is-warn { background: var(--warning); }
    .rc-sev-dot.is-fail { background: var(--danger); }

    .rc-check-title {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text);
    }

    .rc-check-pts {
      font-size: 12px;
      font-weight: 700;
      color: var(--text-2);
      flex-shrink: 0;
    }

    .rc-check-pts.is-lost {
      color: var(--danger);
    }

    .rc-check-dl {
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rc-check-row {
      display: grid;
      grid-template-columns: 128px minmax(0, 1fr);
      gap: 8px;
      font-size: 12.5px;
      line-height: 1.45;
    }

    @media (max-width: 600px) {
      .rc-check-row {
        grid-template-columns: 1fr;
        gap: 2px;
      }
    }

    .rc-check-row dt {
      font-weight: 600;
      color: var(--text-2);
    }

    .rc-check-row dd {
      margin: 0;
      color: var(--text);
    }

    .rc-fix-dd {
      font-weight: 500;
      color: var(--accent-strong, var(--accent));
    }

    .rc-jump-btn {
      align-self: flex-start;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 8px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--surface));
      color: var(--accent-strong, var(--accent));
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .rc-jump-btn:hover {
      background: var(--accent-soft);
      border-color: var(--accent-border);
    }

    .rc-preview-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .rc-pane-tabs {
      display: inline-flex;
      gap: 4px;
      padding: 4px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
    }

    .rc-pane-tab {
      padding: 6px 12px;
      border-radius: 8px;
      border: 0;
      background: transparent;
      color: var(--text-2);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .rc-pane-tab.is-active {
      background: var(--ts-surface-raised, var(--surface));
      color: var(--accent-strong, var(--accent));
      box-shadow: var(--ts-shadow-sm);
    }

    .rc-parsed-lines {
      max-height: 460px;
      overflow-y: auto;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      font-family: var(--ts-font-mono);
      font-size: 12px;
    }

    .rc-parsed-line {
      display: grid;
      grid-template-columns: 38px 92px minmax(0, 1fr);
      gap: 8px;
      padding: 5px 10px;
      border-bottom: 1px solid var(--border);
      align-items: baseline;
    }

    .rc-parsed-line:last-child {
      border-bottom: 0;
    }

    .rc-parsed-line.is-highlighted {
      background: var(--accent-soft);
      outline: 1px solid var(--accent-border);
    }

    .rc-line-num {
      color: var(--text-3);
      text-align: right;
      user-select: none;
    }

    .rc-line-sec {
      color: var(--accent-strong, var(--accent));
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .rc-line-text {
      color: var(--text);
      word-break: break-word;
    }

    .rc-pdf-pages {
      display: flex;
      flex-direction: column;
      gap: 12px;
      align-items: center;
      padding: 12px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--ts-surface-inset, var(--surface-2));
      border: 1px solid var(--border);
    }

    .rc-pdf-page-img {
      max-width: 100%;
      height: auto;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: #ffffff;
    }

    .rc-docx-preview {
      margin: 0;
      padding: 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      white-space: pre-wrap;
      font-size: 12.5px;
      color: var(--text);
    }

    .rc-docx-sheet {
      padding: 18px 20px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rc-docx-line {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--text);
    }

    .rc-docx-line.is-heading {
      margin-top: 8px;
      font-size: 14px;
      font-weight: 700;
      color: var(--accent-strong, var(--accent));
      border-bottom: 1px solid var(--border);
      padding-bottom: 3px;
    }

    .rc-country-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }

    .rc-country-item {
      padding: 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rc-country-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
      color: var(--text);
    }

    .rc-source-link {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-strong, var(--accent));
      text-decoration: none;
    }

    .rc-source-link:hover {
      text-decoration: underline;
    }

    .rc-country-val {
      margin: 0;
      font-size: 12.5px;
      color: var(--text-2);
      line-height: 1.45;
    }

    .rc-rubric-toggle {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
      text-align: left;
    }

    .rc-toggle-pill {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid var(--border);
      color: var(--accent-strong, var(--accent));
      background: var(--accent-soft);
    }

    .rc-rubric-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 12px;
    }

    .rc-rubric-cat {
      padding: 12px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rc-rubric-cat-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 14px;
      color: var(--text);
    }

    .rc-rubric-checks {
      margin: 0;
      padding-left: 16px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      font-size: 12px;
      color: var(--text-2);
      line-height: 1.4;
    }

    .rc-rubric-checks strong {
      color: var(--text);
    }
  `],
})
export class CheckerReportComponent {
  readonly state = inject(ResumeCheckerStateService);
  readonly i18n = inject(ToolI18nService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService, { optional: true });

  readonly rubric = CHECKER_RUBRIC;
  readonly report = this.state.report;

  readonly countryMenuOpen = signal(false);
  readonly jdEditorOpen = signal(false);
  readonly jdDraft = signal('');
  readonly previewTab = signal<'parsed' | 'original'>('parsed');
  readonly highlightedLine = signal<number | null>(null);
  readonly rubricOpen = signal(false);
  readonly downloadingPdf = signal(false);

  // Semicircle path length for radius 80: pi * 80 ≈ 251.33
  readonly gaugeArcLength = 251.33;

  readonly gaugeDashOffset = computed(() => {
    const score = this.report()?.overallScore;
    if (score === null || score === undefined) return this.gaugeArcLength;
    const clamped = Math.max(0, Math.min(100, score));
    return this.gaugeArcLength * (1 - clamped / 100);
  });

  readonly gaugeStrokeColor = computed(() => {
    const score = this.report()?.overallScore;
    if (score === null || score === undefined) return 'var(--danger)';
    if (score >= 80) return 'var(--success)';
    if (score >= 60) return 'var(--warning)';
    return 'var(--danger)';
  });

  switchCountry(code: CountryCode): void {
    this.state.setCountry(code);
    this.countryMenuOpen.set(false);
  }

  openJdEditor(): void {
    this.jdDraft.set(this.state.jobDescription());
    this.jdEditorOpen.set(true);
  }

  applyJdDraft(): void {
    this.state.reanalyzeWithJobDescription(this.jdDraft());
    this.jdEditorOpen.set(false);
  }

  switchToOriginalPreview(): void {
    this.previewTab.set('original');
    void this.state.loadOriginalPreviewsIfPdf();
  }

  jumpToPreview(pref: CheckerPreviewRef): void {
    this.previewTab.set('parsed');
    if (pref.lineNumber) {
      this.highlightedLine.set(pref.lineNumber);
    }
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        const el =
          (pref.lineNumber && document.getElementById(`rc-line-${pref.lineNumber}`)) ||
          document.getElementById('rc-preview-section');
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 40);
    }
  }

  isSectionLine(text: string, section: string): boolean {
    return text.trim().toLowerCase() === section.trim().toLowerCase();
  }

  async copySummary(): Promise<void> {
    const rep = this.report();
    if (!rep) return;
    const text = buildCheckerSummaryText(rep);
    try {
      await navigator.clipboard.writeText(text);
      this.toast?.success(this.i18n.t('resumeChecker.report.copiedSummaryToast'));
    } catch {
      this.toast?.info(text);
    }
  }

  async downloadPdfReport(): Promise<void> {
    const rep = this.report();
    if (!rep || this.downloadingPdf()) return;
    this.downloadingPdf.set(true);
    try {
      const bytes = await generateCheckerReportPdf(rep);
      const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stem = rep.fileName.replace(/\.(pdf|docx)$/i, '') || 'resume';
      a.href = url;
      a.download = `${stem}-ats-report.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      this.downloadingPdf.set(false);
    }
  }

  checkAnother(): void {
    this.state.clearFile();
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, ''));
  }
}
