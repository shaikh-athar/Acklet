// apps/tool-resume-builder/src/pages/resume-output.component.ts
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import {
  AdaptiveDropdownComponent,
  HlmAlertImports,
  HlmBadgeImports,
  HlmButtonImports,
  ToastService,
  TsIconComponent,
  TsProgressBarComponent,
} from '@acklet/tool-shell';
import { ResumePreviewComponent } from '../components/resume-preview.component';
import { ResumeTemplateGalleryComponent } from '../components/resume-template-gallery.component';
import { RESUME_SHARED_STYLES } from '../config/resume-shared.styles';
import { RESUME_ACCENTS } from '../config/templates.config';
import type {
  AtsCheckItem,
  AtsParseViewReport,
  BulletSuggestion,
  ResumeAccentId,
  ResumePageSize,
  ResumeTemplateId,
  TailoringChangeItem,
  WizardStepId,
} from '../models/resume.models';
import { ResumeStateService } from '../services/resume-state.service';
import { ATS_RUBRIC } from '../utils/ats-analyzer.util';
import {
  buildAtsParseViewReport,
  extractAtsParseViewFromPdf,
} from '../utils/ats-parse-view.util';
import { generateResumeDocx } from '../utils/docx-exporter.util';
import { generateResumePdf } from '../utils/pdf-exporter.util';
import { printResumeDocument } from '../utils/print-document.util';
import { buildResumeLayout } from '../utils/resume-layout.util';
import { buildTruthLockedTailoring } from '../utils/tailor.util';
import {
  buildHtmlResume,
  buildPlainTextResume,
  buildResumeFileSlug,
  downloadBinaryFile,
  downloadTextFile,
} from '../utils/txt-exporter.util';

@Component({
  selector: 'app-resume-output',
  standalone: true,
  imports: [
    CommonModule,
    AdaptiveDropdownComponent,
    HlmAlertImports,
    HlmButtonImports,
    HlmBadgeImports,
    TsIconComponent,
    TsProgressBarComponent,
    ResumePreviewComponent,
    ResumeTemplateGalleryComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-output-page">
      <!-- REDESIGNED OUTPUT TOOLBAR HEADER (clean, no Step 11 kicker) -->
      <header class="rb-out-header rb-no-print">
        <div class="rb-out-left">
          <button type="button" hlmBtn variant="ghost" size="sm" (click)="goReview()">
            <ts-icon name="arrow-left" [size]="15" tone="inherit" />
            Back
          </button>
          <div class="rb-out-identity">
            <h1 id="resume-output-heading" tabindex="-1" class="rb-page-title">
              {{ state.resumeData().personal.fullName || 'Your ATS Resume' }}
            </h1>
            <p class="rb-sub-line">
              {{ state.templateSpec().name }} · {{ state.countryRule().name }} ·
              {{ state.pageSize() === 'a4' ? 'A4' : 'US Letter' }}
            </p>
          </div>
        </div>

        <div class="rb-out-actions">
          <button
            type="button"
            hlmBtn
            variant="outline"
            size="sm"
            (click)="goEdit()"
          >
            <ts-icon name="pencil" [size]="14" tone="inherit" />
            Edit details
          </button>
          <button
            type="button"
            hlmBtn
            [variant]="templateDrawerOpen() ? 'secondary' : 'outline'"
            size="sm"
            [attr.aria-expanded]="templateDrawerOpen()"
            (click)="toggleTemplateDrawer()"
          >
            <ts-icon name="palette" [size]="14" tone="inherit" />
            Customize
          </button>

          <button
            type="button"
            hlmBtn
            variant="outline"
            size="sm"
            (click)="goCoverLetter()"
          >
            <ts-icon name="file-text" [size]="14" tone="inherit" />
            {{ state.coverLetterDraft() ? 'Cover Letter ✓' : 'Create Cover Letter' }}
          </button>

          <div class="rb-export-group">
            <button
              type="button"
              hlmBtn
              size="sm"
              [disabled]="downloadingPdf()"
              (click)="exportPdf()"
            >
              <ts-icon name="download-cloud" [size]="15" tone="inherit" />
              {{ downloadingPdf() ? 'Generating…' : 'Download PDF' }}
            </button>

            <ts-adaptive-dropdown
              [(isOpen)]="exportMenuOpen"
              ariaLabel="More download formats"
              align="right"
              menuWidth="268px"
            >
              <button
                trigger
                type="button"
                hlmBtn
                variant="outline"
                size="sm"
                aria-haspopup="menu"
                [attr.aria-expanded]="exportMenuOpen()"
              >
                <span>Export</span>
                <ts-icon name="chevron-down" [size]="14" tone="inherit" />
              </button>

              <div class="rb-menu-list">
                <button
                  type="button"
                  role="menuitem"
                  class="rb-menu-option"
                  (click)="exportPdf()"
                >
                  <span class="rb-export-row">
                    <ts-icon name="download-cloud" [size]="15" tone="inherit" />
                    <span>PDF Document (.pdf)</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="rb-menu-option"
                  (click)="exportDocx()"
                >
                  <span class="rb-export-row">
                    <ts-icon name="file-text" [size]="15" tone="inherit" />
                    <span>Word Document (.docx)</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="rb-menu-option"
                  (click)="exportTxt()"
                >
                  <span class="rb-export-row">
                    <ts-icon name="file-text" [size]="15" tone="inherit" />
                    <span>Plain Text (.txt)</span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  class="rb-menu-option"
                  (click)="exportHtml()"
                >
                  <span class="rb-export-row">
                    <ts-icon name="file-code" [size]="15" tone="inherit" />
                    <span>Web Resume (.html)</span>
                  </span>
                </button>
                <div class="rb-menu-divider"></div>
                <button
                  type="button"
                  role="menuitem"
                  class="rb-menu-option"
                  (click)="printResume()"
                >
                  <span class="rb-export-row">
                    <ts-icon name="printer" [size]="15" tone="inherit" />
                    <span>Print / Save via Browser</span>
                  </span>
                </button>
              </div>
            </ts-adaptive-dropdown>
          </div>
        </div>
      </header>

      <!-- INLINE TEMPLATE & ACCENT SWITCHER (CUSTOMIZE) -->
      @if (templateDrawerOpen()) {
        <section class="rb-card rb-switcher rb-no-print" aria-label="Switch template or accent">
          <div class="rb-switcher-meta">
            <div class="rb-inline-group">
              <span class="rb-label-sm">Accent:</span>
              @for (accent of accents; track accent.id) {
                <button
                  type="button"
                  class="rb-dot-btn rb-interactive"
                  [class.is-active]="state.accentId() === accent.id"
                  [style.--dot]="accent.hex"
                  [attr.aria-label]="accent.label"
                  (click)="setAccent(accent.id)"
                >
                  <span class="rb-dot"></span>
                  <span>{{ accent.label }}</span>
                </button>
              }
            </div>
            <div class="rb-inline-group">
              <span class="rb-label-sm">Page size:</span>
              <button
                type="button"
                class="rb-dot-btn rb-interactive"
                [class.is-active]="state.pageSize() === 'letter'"
                (click)="setPageSize('letter')"
              >
                Letter
              </button>
              <button
                type="button"
                class="rb-dot-btn rb-interactive"
                [class.is-active]="state.pageSize() === 'a4'"
                (click)="setPageSize('a4')"
              >
                A4
              </button>
              <label class="rb-url-toggle">
                <input
                  type="checkbox"
                  [checked]="state.showFullUrls()"
                  (change)="state.setShowFullUrls($any($event.target).checked)"
                />
                <span>Show full URLs</span>
              </label>
            </div>
          </div>

          <app-resume-template-gallery
            [compact]="true"
            [hideHeader]="true"
            (templateApplied)="onCustomizeTemplateApplied($event)"
          />
        </section>
      }

      @if (state.storageConflictNotice(); as conflictMsg) {
        <div hlmAlert variant="destructive" class="rb-no-print" role="alert">
          <ts-icon name="alert-triangle" [size]="16" />
          <div class="rb-alert-body">
            <div hlmAlertTitle>Updated in another tab</div>
            <div hlmAlertDescription>{{ conflictMsg }}</div>
          </div>
          <div class="rb-linked-cl-actions">
            <button type="button" hlmBtn variant="outline" size="sm" (click)="state.reloadFromExternalStorage()">
              Reload from storage
            </button>
            <button type="button" hlmBtn size="sm" (click)="state.keepLocalEditsAndOverwriteStorage()">
              Keep my edits
            </button>
          </div>
        </div>
      }

      <!-- SAVED COVER LETTERS BAR (links cleanly to /cover-letter/result or /cover-letter/new) -->
      @if (state.coverLetterList().length > 0) {
        <div class="rb-linked-cl-bar rb-no-print" role="region" aria-label="Saved cover letters">
          <div class="rb-linked-cl-info">
            <span hlmBadge variant="secondary">Cover Letters ({{ state.coverLetterList().length }})</span>
            <span>
              Saved for <strong>{{ state.activeVersion().name }}</strong>
              @if (state.coverLetterDraft(); as linkedCl) {
                @if (linkedCl.answers.companyName) {
                  · Latest: {{ linkedCl.answers.companyName }}
                }
              }
            </span>
          </div>
          <div class="rb-linked-cl-actions">
            <button type="button" hlmBtn variant="outline" size="xs" (click)="goCoverLetterResult()">
              View Cover Letter
            </button>
            <button type="button" hlmBtn size="xs" (click)="goCoverLetter()">
              Create new
            </button>
          </div>
        </div>
      }

      <div class="rb-top-row">
        <!-- LEFT: FULL-HEIGHT PAGINATED PREVIEW OR ATS TEXT LAYER (NO NESTED SCROLL) -->
        <section class="rb-preview-pane" aria-label="Formatted resume preview">
          <div class="rb-preview-controls rb-no-print">
            <div class="rb-pane-tabs" role="tablist" aria-label="Preview mode">
              <button
                type="button"
                role="tab"
                class="rb-pane-tab"
                [class.is-active]="previewMode() === 'visual'"
                [attr.aria-selected]="previewMode() === 'visual'"
                (click)="previewMode.set('visual')"
              >
                Live Pages
              </button>
              <button
                type="button"
                role="tab"
                class="rb-pane-tab"
                [class.is-active]="previewMode() === 'parse'"
                [attr.aria-selected]="previewMode() === 'parse'"
                (click)="previewMode.set('parse')"
              >
                ATS Parse View
              </button>
            </div>

            @if (previewMode() === 'visual') {
              <div class="rb-pane-tabs" role="group" aria-label="Preview zoom">
                <button
                  type="button"
                  class="rb-pane-tab"
                  [class.is-active]="zoomMode() === 'fit'"
                  (click)="zoomMode.set('fit')"
                >
                  Fit width
                </button>
                <button
                  type="button"
                  class="rb-pane-tab"
                  [class.is-active]="zoomMode() === 1"
                  (click)="zoomMode.set(1)"
                >
                  100%
                </button>
                <button
                  type="button"
                  class="rb-pane-tab"
                  [class.is-active]="zoomMode() === 0.75"
                  (click)="zoomMode.set(0.75)"
                >
                  75%
                </button>
              </div>
            }
          </div>

          <div class="rb-preview-body">
            @if (previewMode() === 'visual') {
              <app-resume-preview
                [data]="state.resumeData()"
                [template]="state.templateSpec()"
                [accent]="state.accentSpec()"
                [pageSize]="state.pageSize()"
                [country]="state.country()"
                [sectionOrder]="state.effectiveSectionOrder()"
                [photoDataUrl]="state.photoDataUrl()"
                [showFullUrls]="state.showFullUrls()"
                [zoomMode]="zoomMode()"
              />
            } @else {
              <section class="rb-card rb-parse-panel" aria-label="Plain text extracted by ATS">
                <div class="rb-score-header">
                  <h2 class="rb-panel-title">Extracted PDF text layer</h2>
                  <span class="rb-label-sm">
                    @if (parsingPdf()) {
                      Extracting PDF text layer…
                    } @else {
                      {{ parseView().pageTexts.length }} page(s)
                      @if (parseView().verification?.source === 'pdf-layer') {
                        · pdfjs-dist verified
                      }
                    }
                  </span>
                </div>
                @if (parseView().verification; as v) {
                  @if (v.source === 'pdf-layer') {
                    <div class="rb-parse-meta-pills" aria-label="PDF text verification summary">
                      <span class="rb-sec-pill is-pass">{{ v.detectedHeadings.length }} headings</span>
                      <span class="rb-sec-pill" [class.is-pass]="v.contactDetected.email && v.contactDetected.phone && v.contactDetected.links" [class.is-fail]="!(v.contactDetected.email && v.contactDetected.phone && v.contactDetected.links)">
                        Contact {{ v.contactDetected.email && v.contactDetected.phone && v.contactDetected.links ? 'OK' : 'gap' }}
                      </span>
                      <span class="rb-sec-pill is-pass">{{ v.parsedDatesCount }} dates</span>
                      <span class="rb-sec-pill" [class.is-pass]="v.readingOrderOk" [class.is-warn]="!v.readingOrderOk">
                        Order {{ v.readingOrderOk ? 'OK' : 'check' }}
                      </span>
                    </div>
                  }
                }
                <div class="rb-parse-warnings">
                  @for (w of parseView().warnings; track w.code) {
                    <div
                      class="rb-parse-warn-row"
                      [class.is-pass]="w.severity === 'pass'"
                      [class.is-warn]="w.severity === 'warn'"
                      [class.is-fail]="w.severity === 'fail'"
                    >
                      {{ w.message }}
                    </div>
                  }
                </div>
                <pre class="rb-parse-pre">{{ parseView().extractedText }}</pre>
              </section>
            }
          </div>
        </section>

        <!-- RIGHT: HEIGHT-MATCHED SCROLLABLE SCORE PANEL (40% DESKTOP) -->
        <aside class="rb-score-col rb-no-print" aria-label="ATS score and deductions">
          <div class="rb-score-panel">
            <section class="rb-card">
              <div class="rb-score-header">
                <div>
                  <p class="rb-kicker">ATS Compatibility Score</p>
                  <div class="rb-big-score">
                    {{ report().overallScore }}<span class="rb-score-of">/100</span>
                  </div>
                </div>
                <span
                  hlmBadge
                  [variant]="report().overallScore >= 80 ? 'default' : report().overallScore >= 60 ? 'secondary' : 'destructive'"
                >
                  {{ report().label }}
                </span>
              </div>
              <ts-progress-bar
                [value]="report().overallScore"
                [showPercent]="false"
                ariaLabel="ATS compatibility score"
              />
              <p class="rb-meta-stats">
                Resume length: {{ report().estimatedPages }} page{{ report().estimatedPages === 1 ? '' : 's' }}.
                Target for this template: {{ report().recommendedMaxPages }} page{{ report().recommendedMaxPages === 1 ? '' : 's' }}.
              </p>
            </section>

            <section class="rb-card rb-collapsible-card">
              <button
                type="button"
                class="rb-collapse-header"
                [attr.aria-expanded]="deductionsExpanded()"
                (click)="toggleDeductions()"
              >
                <span class="rb-collapse-left">
                  <span class="rb-panel-title">Score deductions &amp; fixes</span>
                  <span
                    class="rb-sec-pill"
                    [class.is-pass]="totalDeductionCount() === 0"
                    [class.is-warn]="totalDeductionCount() > 0"
                  >
                    {{ totalDeductionCount() === 0 ? 'All clear' : totalDeductionCount() + ' fixes' }}
                  </span>
                </span>
                <ts-icon
                  name="chevron-down"
                  [size]="16"
                  class="rb-chevron"
                  [class.is-open]="deductionsExpanded()"
                />
              </button>

              @if (deductionsExpanded()) {
                @if (deductionGroups().length === 0) {
                  <p class="rb-all-clear">
                    All baseline ATS checks passed. Ready for export or JD tailoring below.
                  </p>
                } @else {
                  <div class="rb-deduction-groups">
                    @for (grp of deductionGroups(); track grp.severityLabel) {
                      <details class="rb-severity-group" [open]="grp.severityLabel === 'Must fix'">
                        <summary class="rb-severity-head">
                          <span
                            class="rb-sev-badge"
                            [class.is-must]="grp.severityLabel === 'Must fix'"
                            [class.is-should]="grp.severityLabel === 'Should fix'"
                            [class.is-nice]="grp.severityLabel === 'Nice to have'"
                          >
                            {{ grp.severityLabel }}
                          </span>
                          <span class="rb-label-sm">{{ grp.totalCount }}</span>
                        </summary>

                        <div class="rb-severity-body">
                          @for (secGroup of grp.sections; track secGroup.section) {
                            <div class="rb-sec-ded-block">
                              <div class="rb-sec-ded-title">{{ secGroup.section }}</div>
                              @for (chk of secGroup.items; track chk.id) {
                                <article class="rb-deduction-item">
                                  <div class="rb-ded-summary">
                                    <span class="rb-ded-line">{{ chk.whatFound || chk.title }}</span>
                                    <span class="rb-ded-fix">{{ chk.exactFix || chk.tip }}</span>
                                  </div>
                                  <div class="rb-ded-actions">
                                    <button
                                      type="button"
                                      class="rb-inline-link"
                                      [attr.aria-expanded]="isWhyExpanded(chk.id)"
                                      (click)="toggleWhy(chk.id)"
                                    >
                                      {{ isWhyExpanded(chk.id) ? 'Hide why' : 'Why?' }}
                                    </button>
                                    @if (chk.jumpStep; as step) {
                                      <button
                                        type="button"
                                        class="rb-inline-link is-goto"
                                        (click)="jumpToStep(step)"
                                      >
                                        {{ chk.jumpLabel || ('Go to ' + secGroup.section) }}
                                      </button>
                                    }
                                  </div>
                                  @if (isWhyExpanded(chk.id)) {
                                    <p class="rb-why-box">{{ chk.whyItHurts || chk.tip }}</p>
                                  }
                                </article>
                              }
                            </div>
                          }
                        </div>
                      </details>
                    }
                  </div>
                }
              }
            </section>

            @if (report().bulletSuggestions.length > 0) {
              <section class="rb-card">
                <h2 class="rb-panel-title">
                  Bullet improver ({{ report().bulletSuggestions.length }})
                </h2>
                <p class="rb-meta-stats">
                  Runs locally in your browser. Accept a rewrite or reject to keep your wording.
                </p>
                <div class="rb-suggestion-list">
                  @for (item of report().bulletSuggestions; track item.id) {
                    <article class="rb-suggestion-card">
                      <div class="rb-sug-meta">
                        <strong>{{ item.entryTitle }}</strong>
                        <span>{{ item.issues.join(' · ') }}</span>
                      </div>
                      <p class="rb-sug-orig">{{ item.original }}</p>
                      <p class="rb-sug-new">→ {{ item.suggested }}</p>
                      <div class="rb-sug-actions">
                        <button type="button" hlmBtn size="xs" (click)="acceptSuggestion(item)">
                          Accept
                        </button>
                        <button
                          type="button"
                          hlmBtn
                          variant="ghost"
                          size="xs"
                          (click)="dismissSuggestion(item.id)"
                        >
                          Reject
                        </button>
                      </div>
                    </article>
                  }
                </div>
              </section>
            }

            <section class="rb-card">
              <h2 class="rb-panel-title">Section breakdown</h2>
              <div class="rb-section-list">
                @for (sec of report().sectionScores; track sec.section) {
                  <details class="rb-sec-item">
                    <summary class="rb-sec-summary">
                      <span class="rb-sec-name">{{ sec.section }}</span>
                      <span
                        class="rb-sec-pill"
                        [class.is-pass]="sec.status === 'pass'"
                        [class.is-warn]="sec.status === 'warn'"
                        [class.is-fail]="sec.status === 'fail'"
                      >
                        {{ sec.earned }}/{{ sec.max }}
                      </span>
                    </summary>
                    <div class="rb-sec-checks">
                      @for (chk of sec.checks; track chk.id) {
                        <div class="rb-check-row-item">
                          <span
                            class="rb-check-dot"
                            [class.is-pass]="chk.severity === 'pass'"
                            [class.is-warn]="chk.severity === 'warn'"
                            [class.is-fail]="chk.severity === 'fail'"
                            aria-hidden="true"
                          ></span>
                          <div>
                            <div class="rb-check-title">{{ chk.whatFound || chk.title }}</div>
                            <div class="rb-check-tip">{{ chk.exactFix || chk.tip }}</div>
                          </div>
                        </div>
                      }
                    </div>
                  </details>
                }
              </div>
            </section>

            <section class="rb-card rb-collapsible-card" aria-label="Tailor resume for job description">
              <button
                type="button"
                class="rb-collapse-header"
                [attr.aria-expanded]="tailorExpanded()"
                (click)="toggleTailor()"
              >
                <span class="rb-collapse-left">
                  <span class="rb-panel-title">Tailor for a job</span>
                  @if (state.tailoringResult(); as tailor) {
                    <span
                      class="rb-sec-pill"
                      [class.is-pass]="tailor.changeLog.length === 0"
                      [class.is-warn]="tailor.changeLog.length > 0"
                    >
                      {{ tailor.changeLog.length === 0 ? 'Synced' : tailor.changeLog.length + ' suggested' }}
                    </span>
                  } @else {
                    <span class="rb-sec-pill is-pass">Truth-locked</span>
                  }
                </span>
                <ts-icon
                  name="chevron-down"
                  [size]="16"
                  class="rb-chevron"
                  [class.is-open]="tailorExpanded()"
                />
              </button>

              @if (tailorExpanded()) {
                <p class="rb-meta-stats">
                  Reorders existing skills and bullets to match the job description. Never invents experience; nothing applies unless you click Accept.
                </p>

                <div class="rb-tailor-box">
                  <label for="rb-tailor-jd" class="rb-field-label">Target job description</label>
                  <textarea
                    id="rb-tailor-jd"
                    rows="3"
                    class="rb-textarea rb-tailor-jd"
                    placeholder="Paste a job description to compare requirements and reorder matching bullets…"
                    [value]="tailorDraftJd()"
                    (input)="updateTailorJd($any($event.target).value)"
                  ></textarea>
                  <div class="rb-sug-actions">
                    <button
                      type="button"
                      hlmBtn
                      size="sm"
                      [disabled]="!tailorDraftJd().trim()"
                      (click)="runTailoring()"
                    >
                      Tailor resume
                    </button>
                    @if (state.tailoringResult()) {
                      <button type="button" hlmBtn variant="ghost" size="sm" (click)="clearTailoring()">
                        Clear
                      </button>
                    }
                  </div>
                </div>

                @if (state.tailoringResult(); as tailor) {
                  <div class="rb-tailor-gaps" aria-label="Job requirement coverage">
                    <div class="rb-tailor-gap-row">
                      <span class="rb-sec-pill is-pass">Have it ({{ tailor.gapReport.haveIt.length }})</span>
                      <span class="rb-sec-pill is-warn">Partly ({{ tailor.gapReport.partlyHaveIt.length }})</span>
                      <span class="rb-sec-pill is-fail">Missing ({{ tailor.gapReport.missing.length }})</span>
                    </div>
                    @if (tailor.gapReport.missing.length > 0) {
                      <p class="rb-meta-stats">
                        Missing keywords (shown as gaps only, never added):
                        {{ missingRequirementLabels(tailor.gapReport.missing).join(', ') }}
                      </p>
                    }
                  </div>

                  @if (tailor.changeLog.length === 0) {
                    <p class="rb-all-clear">
                      No pending bullet or skill reorders remaining.
                    </p>
                  } @else {
                    <div class="rb-suggestion-list">
                      @for (chg of tailor.changeLog; track chg.id) {
                        <article class="rb-suggestion-card" [attr.data-tailor-change-id]="chg.id">
                          <div class="rb-sug-meta">
                            <strong>{{ chg.section }} · {{ chg.entryTitle }}</strong>
                            <span>{{ chg.reason }}</span>
                          </div>
                          <p class="rb-sug-orig">{{ chg.beforeText }}</p>
                          <p class="rb-sug-new">→ {{ chg.afterText }}</p>
                          <div class="rb-sug-actions">
                            <button type="button" hlmBtn size="xs" (click)="acceptTailorChange(chg)">
                              Accept
                            </button>
                            <button
                              type="button"
                              hlmBtn
                              variant="ghost"
                              size="xs"
                              (click)="rejectTailorChange(chg.id)"
                            >
                              Reject
                            </button>
                          </div>
                        </article>
                      }
                    </div>
                  }
                }
              }
            </section>

            <section class="rb-card rb-collapsible-card" aria-label="ATS scoring rubric">
              <button
                type="button"
                class="rb-collapse-header"
                [attr.aria-expanded]="rubricExpanded()"
                (click)="toggleRubric()"
              >
                <span class="rb-collapse-left">
                  <span class="rb-panel-title">Scoring rubric</span>
                  <span class="rb-sec-pill is-pass">{{ rubric.totalMaxPoints }} pts</span>
                </span>
                <ts-icon
                  name="chevron-down"
                  [size]="16"
                  class="rb-chevron"
                  [class.is-open]="rubricExpanded()"
                />
              </button>

              @if (rubricExpanded()) {
                <p class="rb-meta-stats">
                  Strong: {{ rubric.overallLabels.strongMin }}–100 ·
                  Good: {{ rubric.overallLabels.goodMin }}–{{ rubric.overallLabels.strongMin - 1 }} ·
                  Needs work: &lt;{{ rubric.overallLabels.goodMin }}.
                </p>
                <div class="rb-rubric-list">
                  @for (cat of rubric.categories; track cat.section) {
                    <div class="rb-rubric-row">
                      <div class="rb-rubric-top">
                        <strong>{{ cat.section }}</strong>
                        <span class="rb-rubric-pts">{{ cat.maxPoints }} pts</span>
                      </div>
                      <p class="rb-rubric-desc">{{ cat.description }}</p>
                      <ul class="rb-rubric-checks">
                        @for (chk of cat.checks; track chk.id) {
                          <li>
                            <span>{{ chk.title }} ({{ chk.maxPoints }}):</span> {{ chk.scoringRule }}
                          </li>
                        }
                      </ul>
                    </div>
                  }
                </div>
              }
            </section>
          </div>
        </aside>
      </div>

      <!-- MOBILE / TABLET STICKY SUMMARY BAR (<1200px) -->
      <div class="rb-mobile-sticky-bar rb-no-print" role="region" aria-label="Quick score and download">
        <span class="rb-sticky-score">Score: {{ report().overallScore }}</span>
        <button
          type="button"
          hlmBtn
          size="sm"
          [disabled]="downloadingPdf()"
          (click)="exportPdf()"
        >
          <ts-icon name="download-cloud" [size]="15" tone="inherit" />
          {{ downloadingPdf() ? 'Generating…' : 'Download PDF' }}
        </button>
      </div>
    </div>
  `,
  styles: [RESUME_SHARED_STYLES, `
    :host {
      display: block;
      width: 100%;
    }

    .rb-output-page {
      max-width: 1280px;
      margin: 0 auto;
      padding: var(--ts-space-8, 8px) var(--ts-space-4, 4px) var(--ts-space-32, 32px);
      display: flex;
      flex-direction: column;
      gap: var(--ts-space-12, 12px);
    }

    .rb-out-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 4px 0;
    }

    .rb-out-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }

    .rb-out-identity {
      min-width: 0;
    }

    .rb-page-title {
      margin: 0;
      font-size: 19px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text);
      outline: none;
    }

    .rb-sub-line {
      margin: 2px 0 0;
      font-size: 12.5px;
      color: var(--text-2);
    }

    .rb-out-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .rb-export-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .rb-export-row {
      display: inline-flex;
      align-items: center;
      gap: 9px;
      font-size: 13px;
      font-weight: 500;
    }

    .rb-card {
      padding: var(--ts-space-16, 16px);
      border-radius: var(--ts-radius-inner, 16px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      display: flex;
      flex-direction: column;
      gap: var(--ts-space-12, 12px);
    }

    .rb-switcher-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--ts-space-12, 12px);
      padding-top: var(--ts-space-4, 4px);
    }

    .rb-inline-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .rb-label-sm {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
    }

    .rb-dot-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: var(--ts-radius-full, 9999px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text);
      font-size: 12px;
      cursor: pointer;
    }

    .rb-dot-btn.is-active {
      border-color: var(--accent);
      background: var(--accent-soft);
      font-weight: 600;
    }

    .rb-dot {
      width: 10px;
      height: 10px;
      border-radius: 999px;
      background: var(--dot);
    }

    .rb-url-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-left: 8px;
      font-size: 12px;
      color: var(--text-2);
      cursor: pointer;
    }

    .rb-limit-warn {
      margin: 0;
      font-size: 12px;
      font-weight: 600;
      color: #dc2626;
    }

    :host-context([data-theme="dark"]) .rb-limit-warn {
      color: #f87171;
    }

    .rb-linked-cl-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 12px;
      border-radius: 10px;
      border: 1px solid var(--accent);
      background: var(--accent-soft);
      font-size: 12.5px;
      color: var(--text);
    }

    .rb-linked-cl-info {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .rb-linked-cl-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rb-top-row {
      display: flex;
      flex-direction: column;
      gap: var(--ts-space-12, 12px);
    }

    .rb-preview-pane {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }

    .rb-preview-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .rb-preview-body {
      width: 100%;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior: contain;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }

    .rb-preview-body::-webkit-scrollbar {
      display: none;
    }

    .rb-score-col {
      min-width: 0;
    }

    .rb-score-panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }

    .rb-score-panel::-webkit-scrollbar {
      display: none;
    }

    .rb-score-panel .rb-card {
      padding: 12px 14px;
    }

    @media (min-width: 1200px) {
      .rb-top-row {
        display: grid;
        grid-template-columns: minmax(0, 60fr) minmax(0, 40fr);
        gap: var(--ts-space-12, 12px);
        align-items: stretch;
      }

      .rb-preview-pane,
      .rb-score-col {
        height: min(820px, calc(100dvh - 150px));
        min-height: 0;
      }

      .rb-preview-body {
        flex: 1;
        min-height: 0;
      }

      .rb-score-col {
        position: relative;
      }

      .rb-score-panel {
        position: absolute;
        inset: 0;
        max-height: 100%;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding-right: 4px;
      }
    }

    .rb-collapsible-card {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rb-collapse-header {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
      color: var(--text);
      text-align: left;
    }

    .rb-collapse-left {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .rb-chevron {
      transition: transform 160ms ease;
      color: var(--text-2);
    }

    .rb-chevron.is-open {
      transform: rotate(180deg);
    }

    .rb-pane-tabs {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 4px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      align-self: flex-start;
    }

    .rb-pane-tab {
      padding: 6px 11px;
      border-radius: 8px;
      border: 0;
      background: transparent;
      color: var(--text-2);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .rb-pane-tab.is-active {
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
    }

    /* Deductions grouped by severity & section */
    .rb-all-clear {
      margin: 0;
      font-size: 12.5px;
      color: var(--success);
      font-weight: 500;
    }

    .rb-deduction-groups {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .rb-severity-group {
      border: 1px solid var(--border);
      border-radius: 9px;
      padding: 7px 9px;
      background: var(--ts-surface-inset, var(--surface-2));
    }

    .rb-severity-head {
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      cursor: pointer;
    }

    .rb-severity-body {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }

    .rb-sev-badge {
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }

    .rb-sev-badge.is-must {
      background: var(--danger-soft, rgba(220, 38, 38, 0.12));
      color: var(--danger, #dc2626);
    }

    .rb-sev-badge.is-should {
      background: var(--warning-soft);
      color: var(--warning);
    }

    .rb-sev-badge.is-nice {
      background: var(--accent-soft);
      color: var(--accent);
    }

    .rb-sec-ded-block {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-sec-ded-title {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-2);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .rb-deduction-item {
      padding: 9px 11px;
      border-radius: var(--ts-radius-control, 10px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-ded-summary {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .rb-ded-line {
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text);
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .rb-ded-fix {
      font-size: 12px;
      color: var(--text-2);
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    .rb-ded-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }

    .rb-inline-link {
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text-2);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .rb-inline-link.is-goto {
      color: var(--accent-strong, var(--accent));
    }

    .rb-why-box {
      margin: 0;
      padding: 7px 9px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      font-size: 12px;
      line-height: 1.45;
      color: var(--text-2);
    }

    .rb-output-footer {
      text-align: center;
      font-size: 12px;
      color: var(--text-3);
      padding: 4px 0 12px;
    }

    /* Mobile / tablet sticky footer bar (<1200px) */
    .rb-mobile-sticky-bar {
      position: sticky;
      bottom: 10px;
      z-index: 25;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
    }

    .rb-sticky-score {
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
    }

    @media (min-width: 1200px) {
      .rb-mobile-sticky-bar {
        display: none;
      }
    }

    .rb-parse-warnings {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-parse-warn-row {
      padding: 8px 10px;
      border-radius: 8px;
      font-size: 12px;
      border: 1px solid var(--border);
    }

    .rb-parse-warn-row.is-pass {
      background: var(--success-soft);
      color: var(--success);
      border-color: var(--success-border);
    }

    .rb-parse-warn-row.is-warn {
      background: var(--warning-soft);
      color: var(--warning);
      border-color: var(--warning-border);
    }

    .rb-parse-warn-row.is-fail {
      background: color-mix(in srgb, var(--danger) 10%, transparent);
      color: var(--danger);
      border-color: color-mix(in srgb, var(--danger) 35%, transparent);
    }

    .rb-parse-pre {
      margin: 0;
      padding: 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 70vh;
      overflow-y: auto;
    }

    .rb-score-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .rb-kicker {
      margin: 0;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-2);
    }

    .rb-big-score {
      font-size: 34px;
      font-weight: 700;
      line-height: 1.1;
      color: var(--text);
    }

    .rb-score-of {
      font-size: 15px;
      font-weight: 500;
      color: var(--text-3);
    }

    .rb-meta-stats {
      margin: 0;
      font-size: 12px;
      color: var(--text-2);
      line-height: 1.45;
    }

    .rb-panel-title {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-section-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-sec-item {
      border: 1px solid var(--border);
      border-radius: var(--ts-radius-control, 12px);
      background: var(--ts-surface-inset, var(--surface-2));
      padding: 8px 10px;
    }

    .rb-sec-summary {
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
    }

    .rb-sec-pill {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
    }

    .rb-sec-pill.is-pass {
      background: var(--success-soft);
      color: var(--success);
    }

    .rb-sec-pill.is-warn {
      background: var(--warning-soft);
      color: var(--warning);
    }

    .rb-sec-pill.is-fail {
      background: var(--danger-soft);
      color: var(--danger);
    }

    .rb-sec-checks {
      display: flex;
      flex-direction: column;
      gap: 8px;
      margin-top: 8px;
      padding-top: 8px;
      border-top: 1px solid var(--border);
    }

    .rb-check-row-item {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }

    .rb-check-dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      margin-top: 5px;
      flex-shrink: 0;
    }

    .rb-check-dot.is-pass {
      background: var(--success);
    }

    .rb-check-dot.is-warn {
      background: var(--warning);
    }

    .rb-check-dot.is-fail {
      background: var(--danger);
    }

    .rb-check-title {
      font-size: 12px;
      font-weight: 600;
      color: var(--text);
    }

    .rb-check-tip {
      font-size: 12px;
      color: var(--text-2);
      line-height: 1.4;
    }

    .rb-kw-heading {
      margin: 6px 0 4px;
      font-size: 12px;
      font-weight: 600;
      color: var(--text-2);
    }

    .rb-kw-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rb-kw-chip {
      padding: 3px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 500;
    }

    .rb-kw-chip.is-missing {
      background: var(--warning-soft);
      color: var(--warning);
      border: 1px solid var(--warning-border);
    }

    .rb-kw-chip.is-matched {
      background: var(--success-soft);
      color: var(--success);
      border: 1px solid var(--success-border);
    }

    .rb-suggestion-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rb-suggestion-card {
      padding: 10px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-sug-meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 11px;
      color: var(--text-2);
    }

    .rb-sug-meta strong {
      color: var(--text);
      font-size: 12px;
    }

    .rb-sug-orig {
      margin: 0;
      font-size: 12px;
      color: var(--text-2);
    }

    .rb-sug-new {
      margin: 0;
      font-size: 12px;
      font-weight: 600;
      color: var(--text);
    }

    .rb-sug-actions {
      display: flex;
      gap: 6px;
    }

    .rb-parse-meta-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .rb-rubric-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .rb-rubric-row {
      padding: 9px 10px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .rb-rubric-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12.5px;
      color: var(--text);
    }

    .rb-rubric-pts {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      color: var(--text);
    }

    .rb-rubric-desc {
      margin: 0;
      font-size: 11.5px;
      color: var(--text-2);
      line-height: 1.4;
    }

    .rb-rubric-checks {
      margin: 2px 0 0 16px;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 11px;
      color: var(--text-2);
      line-height: 1.4;
    }

    .rb-rubric-checks li span {
      font-weight: 600;
      color: var(--text);
    }

    .rb-tailor-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-tailor-jd {
      width: 100%;
      min-height: 76px;
      padding: 8px 10px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      color: var(--text);
      font: inherit;
      font-size: 12px;
      line-height: 1.45;
      resize: vertical;
    }

    .rb-tailor-gaps {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .rb-tailor-gap-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    @media print {
      .rb-output-page {
        padding: 0;
      }

      .rb-top-row {
        display: block;
      }
    }
  `],
})
export class ResumeOutputComponent {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService, { optional: true });
  readonly state = inject(ResumeStateService);

  readonly accents = RESUME_ACCENTS;
  readonly rubric = ATS_RUBRIC;
  readonly report = this.state.atsReport;

  readonly templateDrawerOpen = signal(false);
  readonly exportMenuOpen = signal(false);
  readonly downloadingPdf = signal(false);
  readonly downloadingDocx = signal(false);
  readonly previewMode = signal<'visual' | 'parse'>('visual');
  readonly zoomMode = signal<'fit' | 1 | 0.75>('fit');
  readonly expandedWhyIds = signal<Set<string>>(new Set());
  readonly deductionsExpanded = signal(true);
  readonly tailorExpanded = signal(Boolean(this.state.tailoringResult()));
  readonly tailorDraftJd = signal<string>(this.state.jobDescription());
  readonly rubricExpanded = signal(false);
  readonly parsingPdf = signal(false);
  private readonly pdfParseView = signal<AtsParseViewReport | null>(null);
  private parseRevision = 0;

  constructor() {
    effect(() => {
      if (this.previewMode() !== 'parse') return;
      const data = this.state.resumeData();
      const template = this.state.templateSpec();
      const accent = this.state.accentSpec();
      const pageSize = this.state.pageSize();
      const country = this.state.country();
      const sectionOrder = this.state.effectiveSectionOrder();
      const showFullUrls = this.state.showFullUrls();
      const photoDataUrl = this.state.photoDataUrl();

      const rev = ++this.parseRevision;
      this.parsingPdf.set(true);
      void extractAtsParseViewFromPdf(data, template, accent, pageSize, {
        country,
        sectionOrder,
        showFullUrls,
        photoDataUrl,
      })
        .then((res) => {
          if (rev === this.parseRevision) {
            this.pdfParseView.set(res);
          }
        })
        .catch(() => {
          if (rev === this.parseRevision) {
            this.pdfParseView.set(null);
          }
        })
        .finally(() => {
          if (rev === this.parseRevision) {
            this.parsingPdf.set(false);
          }
        });
    });
  }

  readonly totalDeductionCount = computed(() =>
    this.deductionGroups().reduce((acc, g) => acc + g.totalCount, 0)
  );

  readonly deductionGroups = computed(() => {
    const order: Array<'Must fix' | 'Should fix' | 'Nice to have'> = [
      'Must fix',
      'Should fix',
      'Nice to have',
    ];
    const allChecks = this.report().sectionScores.flatMap((sec) =>
      sec.checks
        .filter((chk) => chk.severity !== 'pass')
        .map((chk) => ({ section: sec.section as string, chk }))
    );

    return order
      .map((sev) => {
        const matching = allChecks.filter(({ chk }) => {
          if (chk.severityGroup) return chk.severityGroup === sev;
          if (sev === 'Must fix') return chk.severity === 'fail';
          if (sev === 'Should fix') return chk.severity === 'warn';
          return false;
        });
        if (matching.length === 0) return null;

        const bySection = new Map<string, AtsCheckItem[]>();
        for (const item of matching) {
          const list = bySection.get(item.section) ?? [];
          list.push(item.chk);
          bySection.set(item.section, list);
        }

        return {
          severityLabel: sev,
          totalCount: matching.length,
          sections: Array.from(bySection.entries()).map(([section, items]) => ({
            section,
            items,
          })),
        };
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
  });

  readonly syncParseView = computed(() => {
    const layout = buildResumeLayout(
      this.state.resumeData(),
      this.state.templateSpec(),
      this.state.accentSpec(),
      this.state.pageSize(),
      {
        country: this.state.country(),
        sectionOrder: this.state.effectiveSectionOrder(),
        showFullUrls: this.state.showFullUrls(),
        photoDataUrl: this.state.photoDataUrl(),
      }
    );
    return buildAtsParseViewReport(this.state.resumeData(), layout, {
      country: this.state.country(),
    });
  });

  readonly parseView = computed(() => this.pdfParseView() ?? this.syncParseView());

  toggleDeductions(): void {
    this.deductionsExpanded.update((v) => !v);
  }

  toggleTailor(): void {
    this.tailorExpanded.update((v) => !v);
  }

  updateTailorJd(value: string): void {
    this.tailorDraftJd.set(value);
    this.state.setJobDescription(value);
  }

  runTailoring(): void {
    const jd = this.tailorDraftJd().trim();
    if (!jd) return;
    const result = buildTruthLockedTailoring(this.state.resumeData(), jd);
    this.state.setTailoringResult(result);
    this.tailorExpanded.set(true);
    this.toast?.success(
      result.changeLog.length > 0
        ? `Prepared ${result.changeLog.length} truth-locked suggestion(s). Accept or reject each below.`
        : 'Checked job match. No bullet or skill reorders needed.'
    );
  }

  clearTailoring(): void {
    this.state.setTailoringResult(null);
  }

  acceptTailorChange(change: TailoringChangeItem): void {
    if (this.state.acceptTailoringChange(change)) {
      this.toast?.success('Applied tailored change.');
    } else {
      this.toast?.warning('Skipped change because validation flagged an unverified edit.');
    }
  }

  rejectTailorChange(changeId: string): void {
    this.state.rejectTailoringChange(changeId);
  }

  missingRequirementLabels(items: Array<{ requirement: string }>): string[] {
    return items.slice(0, 8).map((item) => item.requirement);
  }

  toggleRubric(): void {
    this.rubricExpanded.update((v) => !v);
  }

  goCoverLetter(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'cover-letter/new'));
  }

  goCoverLetterResult(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'cover-letter/result'));
  }

  isWhyExpanded(id: string): boolean {
    return this.expandedWhyIds().has(id);
  }

  toggleWhy(id: string): void {
    this.expandedWhyIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  jumpToStep(stepId: WizardStepId): void {
    this.state.setCurrentStep(stepId);
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  toggleTemplateDrawer(): void {
    this.templateDrawerOpen.update((v) => !v);
  }

  onCustomizeTemplateApplied(_id: ResumeTemplateId): void {
    this.toast?.success(`Applied ${this.state.templateSpec().name} template.`);
  }

  setAccent(id: ResumeAccentId): void {
    this.state.setAccent(id);
  }

  setPageSize(size: ResumePageSize): void {
    this.state.setPageSize(size);
  }

  acceptSuggestion(item: BulletSuggestion): void {
    this.state.acceptBulletSuggestion(item);
    this.toast?.success('Updated bullet wording.');
  }

  dismissSuggestion(id: string): void {
    this.state.dismissBulletSuggestion(id);
  }

  goReview(): void {
    this.state.setCurrentStep('review');
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  goEdit(): void {
    this.state.setCurrentStep('about');
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'input'));
  }

  async exportPdf(): Promise<void> {
    if (this.downloadingPdf()) return;
    this.downloadingPdf.set(true);
    try {
      const { bytes, pageCount } = await generateResumePdf(
        this.state.resumeData(),
        this.state.templateSpec(),
        this.state.accentSpec(),
        this.state.pageSize(),
        {
          sectionOrder: this.state.effectiveSectionOrder(),
          country: this.state.country(),
          showFullUrls: this.state.showFullUrls(),
          photoDataUrl: this.state.photoDataUrl(),
        }
      );
      const filename = buildResumeFileSlug(this.state.resumeData().personal.fullName, 'pdf');
      downloadBinaryFile(bytes, filename, 'application/pdf');
      if (pageCount > this.state.recommendedMaxPages()) {
        this.toast?.warning(
          `PDF downloaded (${pageCount} pages). ${this.state.lengthGuidanceMessage()}`
        );
      } else {
        this.toast?.success(
          `Downloaded ${filename} (${pageCount} page${pageCount === 1 ? '' : 's'}, selectable text).`
        );
      }
    } catch (err) {
      console.error('[ResumeBuilder PDF Error]', err);
      this.toast?.error('Could not generate PDF. Try exporting .txt or removing unusual symbols.');
    } finally {
      this.downloadingPdf.set(false);
    }
  }

  async exportDocx(): Promise<void> {
    if (this.downloadingDocx()) return;
    this.downloadingDocx.set(true);
    try {
      const bytes = await generateResumeDocx(
        this.state.resumeData(),
        this.state.templateSpec(),
        this.state.accentSpec(),
        this.state.pageSize(),
        {
          sectionOrder: this.state.effectiveSectionOrder(),
          country: this.state.country(),
          showFullUrls: this.state.showFullUrls(),
          photoDataUrl: this.state.photoDataUrl(),
        }
      );
      const filename = buildResumeFileSlug(this.state.resumeData().personal.fullName, 'docx');
      downloadBinaryFile(
        bytes,
        filename,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      this.toast?.success(`Downloaded ${filename} with clickable links.`);
    } catch (err) {
      console.error('[ResumeBuilder DOCX Error]', err);
      this.toast?.error('Could not generate Word file.');
    } finally {
      this.downloadingDocx.set(false);
    }
  }

  exportTxt(): void {
    const text = buildPlainTextResume(
      this.state.resumeData(),
      this.state.templateSpec(),
      this.state.effectiveSectionOrder(),
      this.state.country()
    );
    const filename = buildResumeFileSlug(this.state.resumeData().personal.fullName, 'txt');
    downloadTextFile(text, filename);
    this.toast?.success(`Downloaded ATS-safe fallback ${filename}.`);
  }

  exportHtml(): void {
    const html = buildHtmlResume(
      this.state.resumeData(),
      this.state.templateSpec(),
      this.state.accentSpec(),
      this.state.effectiveSectionOrder(),
      this.state.country(),
      this.state.showFullUrls(),
      this.state.photoDataUrl()
    );
    const filename = buildResumeFileSlug(this.state.resumeData().personal.fullName, 'html');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      anchor.remove();
    }, 500);
    this.toast?.success(`Downloaded ${filename} with clickable links.`);
  }

  printResume(): void {
    this.exportMenuOpen.set(false);
    printResumeDocument(
      this.state.resumeData(),
      this.state.templateSpec(),
      this.state.accentSpec(),
      this.state.pageSize(),
      {
        sectionOrder: this.state.effectiveSectionOrder(),
        country: this.state.country(),
        showFullUrls: this.state.showFullUrls(),
        photoDataUrl: this.state.photoDataUrl(),
      }
    );
  }
}
