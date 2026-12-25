// apps/tool-resume-builder/src/components/resume-review-step.component.ts
import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  HlmAlertImports,
  HlmBadgeImports,
  HlmButtonImports,
  TsIconComponent,
  TsProgressBarComponent,
} from '@acklet/tool-shell';
import { RESUME_SHARED_STYLES } from '../config/resume-shared.styles';
import { RESUME_ACCENTS, RESUME_TEMPLATES, getAccentSpec } from '../config/templates.config';
import { WIZARD_STEP_META } from '../config/wizard-steps.config';
import type { ResumeAccentId, ResumeTemplateId, WizardStepId } from '../models/resume.models';
import { ResumeStateService } from '../services/resume-state.service';

@Component({
  selector: 'app-resume-review-step',
  standalone: true,
  imports: [
    CommonModule,
    HlmAlertImports,
    HlmBadgeImports,
    HlmButtonImports,
    TsIconComponent,
    TsProgressBarComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-review-wrap">
      @if (state.isSampleDataActive()) {
        <div hlmAlert variant="destructive">
          <ts-icon name="alert-triangle" [size]="16" />
          <div class="rb-alert-body">
            <div hlmAlertTitle>Sample resume active</div>
            <div hlmAlertDescription>
              Please replace the sample details with your own original information before exporting.
            </div>
          </div>
        </div>
      }

      <!-- SECTION CHECKLIST (2-column compact grid, numbered steps, soft blue states) -->
      <section class="rb-review-card" aria-labelledby="rb-checklist-title">
        <div class="rb-review-head">
          <h2 id="rb-checklist-title" class="rb-review-title">Section checklist</h2>
          <span class="rb-muted-note">Click any section to review or edit</span>
        </div>

        <ul class="rb-checklist">
          @for (stepId of editableSteps(); track stepId; let idx = $index) {
            @let done = state.isStepCompleted(stepId);
            @let skipped = state.isStepSkipped(stepId);
            <li
              class="rb-check-row"
              [class.is-done]="done"
              [class.is-skipped]="skipped && !done"
            >
              <div class="rb-check-info">
                <span class="rb-check-num" aria-hidden="true">{{ idx + 1 }}</span>
                <div class="rb-check-text">
                  <div class="rb-check-name">{{ stepTitle(stepId) }}</div>
                  <div class="rb-check-detail">{{ stepSummary(stepId) }}</div>
                </div>
              </div>

              <div class="rb-check-right">
                <span
                  hlmBadge
                  [variant]="done ? 'default' : 'secondary'"
                >
                  {{ done ? 'Done' : skipped ? 'Skipped' : 'Pending' }}
                </span>
                <button
                  type="button"
                  hlmBtn
                  variant="ghost"
                  size="sm"
                  (click)="jumpToStep.emit(stepId)"
                >
                  Edit
                </button>
              </div>
            </li>
          }
        </ul>
      </section>

      <!-- LIVE ATS SCORE (shown only on Review & Output) -->
      <section class="rb-review-card" aria-labelledby="rb-review-ats-title">
        <div class="rb-score-top">
          <div>
            <p class="rb-kicker">Live ATS Score</p>
            <div id="rb-review-ats-title" class="rb-score-num">
              {{ state.atsReport().overallScore }}<span>/100</span>
            </div>
          </div>
          <span
            hlmBadge
            [variant]="
              state.atsReport().overallScore >= 80
                ? 'default'
                : state.atsReport().overallScore >= 60
                  ? 'secondary'
                  : 'destructive'
            "
          >
            {{ state.atsReport().label }}
          </span>
        </div>

        <ts-progress-bar
          [value]="state.atsReport().overallScore"
          [showPercent]="false"
          ariaLabel="Live ATS score"
        />

        <p class="rb-muted-note">
          Layout: {{ state.atsReport().estimatedPages }} of {{ state.recommendedMaxPages() }} max
          page{{ state.recommendedMaxPages() === 1 ? '' : 's' }} ·
          {{ state.atsReport().wordCount }} words · {{ state.lengthGuidanceMessage() }}
        </p>

        @if (state.atsReport().estimatedPages > state.recommendedMaxPages()) {
          <div hlmAlert variant="destructive">
            <ts-icon name="alert-triangle" [size]="16" />
            <div class="rb-alert-body">
              <div hlmAlertTitle>
                Exceeds {{ state.recommendedMaxPages() }}-page limit (rendered {{ state.atsReport().estimatedPages }} pages)
              </div>
              <div hlmAlertDescription>{{ state.lengthGuidanceMessage() }}</div>
            </div>
          </div>
        }

        <div class="rb-score-breakdown" aria-label="Score breakdown by section">
          @for (sec of state.atsReport().sectionScores; track sec.section) {
            <div class="rb-breakdown-pill" [class.is-warn]="sec.status === 'warn'" [class.is-fail]="sec.status === 'fail'">
              <span>{{ sec.section }}</span>
              <strong>{{ sec.earned }}/{{ sec.max }}</strong>
            </div>
          }
        </div>
      </section>

      <!-- TEMPLATE & ACCENT PICKER -->
      <section class="rb-review-card" aria-labelledby="rb-review-tpl-title">
        <div class="rb-review-head">
          <div>
            <h2 id="rb-review-tpl-title" class="rb-review-title">Choose template &amp; accent</h2>
            <p class="rb-muted-note">Single-column ATS layouts with real selectable text and dark accent rules.</p>
          </div>
          <span hlmBadge variant="secondary">{{ activeTemplateName() }}</span>
        </div>

        <div class="rb-tpl-grid">
          @for (tpl of templates; track tpl.id) {
            @let selected = state.templateId() === tpl.id;
            @let recommended = isRecommendedTemplate(tpl.id);
            <button
              type="button"
              class="rb-tpl-option rb-interactive"
              [class.is-selected]="selected"
              [attr.aria-pressed]="selected"
              (click)="selectTemplate(tpl.id)"
            >
              <!-- Miniature ATS Page Thumbnail -->
              <div class="rb-tpl-thumb" [class.is-serif]="tpl.pdfFontStyle === 'serif'" aria-hidden="true">
                <div class="rb-thumb-top" [class.is-center]="tpl.id === 'classic'">
                  <span class="rb-thumb-name"></span>
                  <span class="rb-thumb-sub"></span>
                </div>
                <span class="rb-thumb-rule" [style.background]="activeAccentHex()"></span>

                @if (tpl.id === 'tech') {
                  <div class="rb-thumb-pills">
                    <span></span><span></span><span></span>
                  </div>
                  <div class="rb-thumb-block">
                    <span class="rb-bar-60"></span>
                    <span class="rb-bar-100"></span>
                    <span class="rb-bar-85"></span>
                  </div>
                } @else if (tpl.id === 'fresher') {
                  <div class="rb-thumb-block">
                    <span class="rb-thumb-h" [style.background]="activeAccentHex()"></span>
                    <span class="rb-bar-90"></span>
                    <span class="rb-bar-75"></span>
                  </div>
                  <div class="rb-thumb-block">
                    <span class="rb-bar-60"></span>
                    <span class="rb-bar-100"></span>
                  </div>
                } @else {
                  <div class="rb-thumb-block">
                    <span class="rb-bar-100"></span>
                    <span class="rb-bar-85"></span>
                  </div>
                  <div class="rb-thumb-block">
                    <span class="rb-thumb-h" [style.background]="activeAccentHex()"></span>
                    <span class="rb-bar-90"></span>
                    <span class="rb-bar-75"></span>
                  </div>
                }
              </div>

              <!-- Template Details -->
              <div class="rb-tpl-meta">
                <div class="rb-tpl-title-row">
                  <strong>{{ tpl.name }}</strong>
                  @if (selected) {
                    <span class="rb-tpl-pill is-active">
                      <ts-icon name="check" [size]="11" tone="inherit" />
                      Selected
                    </span>
                  } @else if (recommended) {
                    <span class="rb-tpl-pill">Recommended</span>
                  }
                </div>
                <span class="rb-tpl-font">{{ tpl.fontFamilyLabel }} · {{ tpl.bodySizePt }}pt · Max {{ tpl.maxRecommendedPages }}p</span>
                <small>{{ tpl.tagline }}</small>
              </div>
            </button>
          }
        </div>

        <div class="rb-accent-block">
          <div class="rb-accent-head">
            <span class="rb-field-label">Accent color</span>
            <span class="rb-muted-note">ATS-safe dark ink on white page</span>
          </div>
          <div class="rb-accent-row">
            @for (accent of accents; track accent.id) {
              @let isAccent = state.accentId() === accent.id;
              <button
                type="button"
                class="rb-swatch rb-interactive"
                [class.is-selected]="isAccent"
                [style.--swatch]="accent.hex"
                [attr.aria-pressed]="isAccent"
                [attr.aria-label]="accent.label + ' accent'"
                (click)="selectAccent(accent.id)"
              >
                <span class="rb-swatch-dot" aria-hidden="true">
                  @if (isAccent) {
                    <ts-icon name="check" [size]="10" tone="inherit" />
                  }
                </span>
                <span>{{ accent.label }}</span>
              </button>
            }
          </div>
        </div>

        <div class="rb-jd-block">
          <label for="rb-review-jd" class="rb-field-label">Target job description (optional)</label>
          <textarea
            id="rb-review-jd"
            rows="3"
            class="rb-textarea"
            placeholder="Paste a job description to check keyword match before downloading."
            [value]="state.jobDescription()"
            (input)="state.setJobDescription($any($event.target).value)"
          ></textarea>
          @if (state.atsReport().keywordMatch; as kw) {
            <div class="rb-jd-summary">
              <p class="rb-muted-note">
                Keyword match: <strong>{{ kw.matchPercent }}%</strong>
                ({{ kw.matched.length }}/{{ kw.totalKeywords }} matched)
              </p>
              @if (kw.missing.length > 0) {
                <p class="rb-jd-missing">
                  Missing top terms: {{ kw.missing.slice(0, 6).join(', ') }}
                </p>
              }
            </div>
          }
        </div>
      </section>
    </div>
  `,
  styles: [RESUME_SHARED_STYLES, `
    :host {
      display: block;
      width: 100%;
    }

    .rb-review-wrap {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .rb-review-card {
      padding: 14px 16px;
      border-radius: var(--ts-radius-inner, 16px);
      border: 1px solid var(--border);
      background: var(--ts-surface-inset, var(--surface-2));
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .rb-review-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-review-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
    }

    .rb-muted-note {
      margin: 0;
      font-size: 12px;
      color: var(--text-2);
    }

    .rb-checklist {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .rb-check-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      min-width: 0;
    }

    .rb-check-row.is-done {
      border-color: var(--accent-border);
    }

    .rb-check-info {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      flex: 1;
    }

    .rb-check-num {
      width: 24px;
      height: 24px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      background: var(--ts-surface-inset, var(--surface-2));
      border: 1px solid var(--border);
      color: var(--text-2);
    }

    .rb-check-row.is-done .rb-check-num {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent-strong, var(--accent));
    }

    .rb-check-text {
      min-width: 0;
      flex: 1;
    }

    .rb-check-name {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .rb-check-detail {
      font-size: 11.5px;
      color: var(--text-2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .rb-check-right {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .rb-score-top {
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

    .rb-score-num {
      font-size: 30px;
      font-weight: 700;
      line-height: 1.1;
      color: var(--text);
    }

    .rb-score-num span {
      font-size: 15px;
      font-weight: 500;
      color: var(--text-3);
    }

    .rb-score-breakdown {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 6px;
      margin-top: 4px;
    }

    .rb-breakdown-pill {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 4px;
      padding: 5px 8px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--shell-card, var(--surface));
      font-size: 11px;
      color: var(--text-2);
    }

    .rb-breakdown-pill strong {
      font-size: 11px;
      color: var(--text);
    }

    .rb-breakdown-pill.is-warn {
      border-color: var(--warning-border);
      background: var(--warning-soft);
    }

    .rb-breakdown-pill.is-fail {
      border-color: rgba(220, 38, 38, 0.35);
      background: rgba(220, 38, 38, 0.06);
    }

    @media (max-width: 720px) {
      .rb-score-breakdown {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    .rb-tpl-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }

    .rb-tpl-option {
      text-align: left;
      padding: 12px;
      border-radius: 14px;
      border: 1.5px solid var(--border);
      background: var(--shell-card, var(--surface));
      color: var(--text);
      display: flex;
      align-items: flex-start;
      gap: 12px;
      cursor: pointer;
      transition: border-color 160ms ease, background-color 160ms ease, box-shadow 160ms ease, transform 160ms ease;
    }

    .rb-tpl-option:hover {
      border-color: var(--border-strong, var(--accent-border));
      transform: translateY(-1px);
    }

    .rb-tpl-option.is-selected {
      border-color: var(--accent);
      background: var(--accent-soft);
      box-shadow: 0 4px 14px rgba(37, 99, 235, 0.1);
    }

    /* Miniature white ATS paper preview */
    .rb-tpl-thumb {
      width: 48px;
      height: 64px;
      flex-shrink: 0;
      overflow: hidden;
      background: #ffffff;
      border: 1px solid #d4d4d8;
      border-radius: 6px;
      padding: 6px 5px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
    }

    .rb-tpl-option.is-selected .rb-tpl-thumb {
      border-color: var(--accent);
    }

    .rb-thumb-top {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .rb-thumb-top.is-center {
      align-items: center;
    }

    .rb-thumb-name {
      display: block;
      width: 68%;
      height: 4px;
      border-radius: 2px;
      background: #18181b;
    }

    .rb-thumb-sub {
      display: block;
      width: 48%;
      height: 2px;
      border-radius: 2px;
      background: #a1a1aa;
    }

    .rb-thumb-rule {
      display: block;
      width: 100%;
      height: 2px;
      border-radius: 2px;
      opacity: 0.85;
    }

    .rb-thumb-pills {
      display: flex;
      gap: 2px;
    }

    .rb-thumb-pills span {
      flex: 1;
      height: 3px;
      border-radius: 999px;
      background: #e4e4e7;
    }

    .rb-thumb-block {
      display: flex;
      flex-direction: column;
      gap: 2.5px;
      margin-top: 1px;
    }

    .rb-thumb-h {
      width: 42%;
      height: 2.5px;
      border-radius: 2px;
      opacity: 0.8;
    }

    .rb-thumb-block .rb-bar-100 { width: 100%; height: 2px; border-radius: 2px; background: #d4d4d8; }
    .rb-thumb-block .rb-bar-90 { width: 90%; height: 2px; border-radius: 2px; background: #d4d4d8; }
    .rb-thumb-block .rb-bar-85 { width: 85%; height: 2px; border-radius: 2px; background: #e4e4e7; }
    .rb-thumb-block .rb-bar-75 { width: 75%; height: 2px; border-radius: 2px; background: #e4e4e7; }
    .rb-thumb-block .rb-bar-60 { width: 60%; height: 2.5px; border-radius: 2px; background: #52525b; }

    .rb-tpl-meta {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      flex: 1;
    }

    .rb-tpl-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      flex-wrap: wrap;
    }

    .rb-tpl-option strong {
      font-size: 13px;
      font-weight: 700;
    }

    .rb-tpl-pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 10.5px;
      font-weight: 600;
      background: var(--ts-surface-inset, var(--surface-2));
      color: var(--text-2);
      border: 1px solid var(--border);
    }

    .rb-tpl-pill.is-active {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }

    .rb-tpl-font {
      font-size: 11.5px;
      font-weight: 500;
      color: var(--text-2);
    }

    .rb-tpl-option small {
      font-size: 11.5px;
      color: var(--text-3);
      line-height: 1.35;
    }

    .rb-accent-block,
    .rb-jd-block {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding-top: 4px;
    }

    .rb-accent-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .rb-field-label {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
    }

    .rb-accent-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .rb-swatch {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 12px;
      border-radius: 10px;
      border: 1.5px solid var(--border);
      background: var(--shell-card, var(--surface));
      color: var(--text);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease;
    }

    .rb-swatch:hover {
      border-color: var(--border-strong, var(--border));
    }

    .rb-swatch.is-selected {
      border-color: var(--accent);
      background: var(--accent-soft);
      font-weight: 600;
      box-shadow: 0 0 0 2px var(--accent-soft);
    }

    .rb-swatch-dot {
      width: 16px;
      height: 16px;
      border-radius: 999px;
      background: var(--swatch);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25);
    }

    .rb-jd-summary {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px;
    }

    .rb-jd-missing {
      margin: 0;
      font-size: 12px;
      color: var(--text-3);
    }

    @media (max-width: 720px) {
      .rb-checklist,
      .rb-tpl-grid {
        grid-template-columns: 1fr;
      }
    }
  `],
})
export class ResumeReviewStepComponent {
  readonly state = inject(ResumeStateService);
  readonly jumpToStep = output<WizardStepId>();

  readonly templates = RESUME_TEMPLATES;
  readonly accents = RESUME_ACCENTS;
  readonly activeAccentHex = computed(() => getAccentSpec(this.state.accentId()).hex);
  readonly activeTemplateName = computed(
    () => this.templates.find((t) => t.id === this.state.templateId())?.name ?? 'Template'
  );

  isRecommendedTemplate(id: ResumeTemplateId): boolean {
    const stage = this.state.careerStage();
    if (stage === 'student' || stage === 'fresher') {
      return id === 'fresher';
    }
    const role = this.state.resumeData().personal.targetRole.toLowerCase();
    if (/(engineer|developer|devops|cloud|data|software|qa|frontend|backend)/.test(role)) {
      return id === 'tech';
    }
    return id === 'modern';
  }

  editableSteps(): WizardStepId[] {
    return this.state
      .flowSteps()
      .filter((id) => id !== 'review' && id !== 'preview');
  }

  stepTitle(id: WizardStepId): string {
    return WIZARD_STEP_META[id].title;
  }

  stepSummary(id: WizardStepId): string {
    const d = this.state.resumeData();
    switch (id) {
      case 'about':
        return `${this.state.countryRule().name} · ${d.personal.targetRole || 'No role set'}`;
      case 'personal':
        return d.personal.fullName ? `${d.personal.fullName} · ${d.personal.email}` : 'Missing name or email';
      case 'photo':
        return this.state.photoDataUrl() ? 'Photo attached' : 'No photo (optional)';
      case 'summary':
        return d.summary.trim() ? `${d.summary.trim().length} characters` : 'Skipped';
      case 'experience':
        return d.experience.length ? `${d.experience.length} role(s)` : 'Skipped';
      case 'education':
        return d.education.length ? `${d.education.length} entry(ies)` : 'Not added yet';
      case 'skills':
        return d.skills.length ? `${d.skills.length} skill(s)` : 'Skipped';
      case 'projects':
        return d.projects.length ? `${d.projects.length} project(s)` : 'Skipped';
      case 'certifications':
        return d.certifications.length ? `${d.certifications.length} certification(s)` : 'Skipped';
      default:
        return '';
    }
  }

  selectTemplate(id: ResumeTemplateId): void {
    this.state.setTemplate(id);
  }

  selectAccent(id: ResumeAccentId): void {
    this.state.setAccent(id);
  }
}
