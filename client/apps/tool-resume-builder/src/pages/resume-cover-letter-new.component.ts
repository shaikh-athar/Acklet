// apps/tool-resume-builder/src/pages/resume-cover-letter-new.component.ts
// Standalone Cover Letter Form page (/cover-letter/new).
// Single column (~640px centered), containing ONLY the form and instructions in the header.
// Always uses the active resume + pasted job description as source data.

import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HlmAlertImports, HlmButtonImports, TsIconComponent } from '@acklet/tool-shell';
import { RESUME_SHARED_STYLES } from '../config/resume-shared.styles';
import type { CoverLetterAnswers } from '../models/resume.models';
import { ResumeStateService } from '../services/resume-state.service';
import { buildCoverLetterFromAnswers } from '../utils/cover-letter.util';

@Component({
  selector: 'app-resume-cover-letter-new',
  standalone: true,
  imports: [CommonModule, FormsModule, HlmAlertImports, HlmButtonImports, TsIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-cl-form-page">
      <div class="rb-cl-top-nav">
        <button type="button" hlmBtn variant="ghost" size="sm" (click)="backToResume()">
          <ts-icon name="arrow-left" [size]="15" tone="inherit" />
          Back to resume
        </button>
      </div>

      <section class="rb-card rb-cl-form-card" aria-labelledby="rb-cl-new-heading">
        <header class="rb-cl-card-header">
          <h1 id="rb-cl-new-heading" class="rb-cl-title">
            Cover letter for {{ state.activeVersion().name }}
          </h1>
          <p class="rb-cl-subtitle">
            Enter the target job description and company details. We write a single-page letter strictly from your resume facts and answers, inserting [brackets] where anything optional is left blank.
          </p>
        </header>

        <form class="rb-cl-form" (ngSubmit)="generate()">
          <!-- 1. Job description (required + character counter) -->
          <div class="rb-field">
            <div class="rb-label-row">
              <label class="rb-field-label" for="rb-cln-jd">
                Job description <span class="rb-req">*</span>
              </label>
              <span class="rb-char-count">{{ jdText().length }} characters</span>
            </div>
            <textarea
              id="rb-cln-jd"
              name="jdText"
              class="rb-textarea"
              rows="5"
              [ngModel]="jdText()"
              (ngModelChange)="onJdChange($event)"
            ></textarea>
            <p class="rb-help-text">Paste the full job posting so we align your cover letter to the role.</p>
          </div>

          <!-- 2. Company name (required) -->
          <div class="rb-field">
            <label class="rb-field-label" for="rb-cln-company">
              Company name <span class="rb-req">*</span>
            </label>
            <input
              id="rb-cln-company"
              name="companyName"
              type="text"
              class="rb-input"
              [ngModel]="companyName()"
              (ngModelChange)="companyName.set($event)"
            />
            <p class="rb-help-text">Official name of the company you are applying to.</p>
          </div>

          <!-- 3. Role title (pre-filled from resume target role, editable) -->
          <div class="rb-field">
            <label class="rb-field-label" for="rb-cln-role">Role title</label>
            <input
              id="rb-cln-role"
              name="roleTitle"
              type="text"
              class="rb-input"
              [ngModel]="roleTitle()"
              (ngModelChange)="roleTitle.set($event)"
            />
            <p class="rb-help-text">Pre-filled from your resume target role; adjust if the posting uses a different title.</p>
          </div>

          <!-- 4. Why this company interests you (optional) -->
          <div class="rb-field">
            <label class="rb-field-label" for="rb-cln-why">Why this company interests you</label>
            <textarea
              id="rb-cln-why"
              name="whyCompany"
              class="rb-textarea"
              rows="2"
              [ngModel]="whyCompany()"
              (ngModelChange)="whyCompany.set($event)"
            ></textarea>
            <p class="rb-help-text">Your own words. Leave blank and we insert a placeholder.</p>
          </div>

          <!-- 5. One thing you know about the company (optional) -->
          <div class="rb-field">
            <label class="rb-field-label" for="rb-cln-fact">One thing you know about the company</label>
            <input
              id="rb-cln-fact"
              name="companyFact"
              type="text"
              class="rb-input"
              [ngModel]="companyFact()"
              (ngModelChange)="companyFact.set($event)"
            />
            <p class="rb-help-text">Optional verified detail such as a product, mission, or launch.</p>
          </div>

          <!-- 6. Hiring manager name (optional) -->
          <div class="rb-field">
            <label class="rb-field-label" for="rb-cln-mgr">Hiring manager name</label>
            <input
              id="rb-cln-mgr"
              name="hiringManager"
              type="text"
              class="rb-input"
              [ngModel]="hiringManager()"
              (ngModelChange)="hiringManager.set($event)"
            />
            <p class="rb-help-text">Optional greeting name; blank inserts a placeholder you can edit later.</p>
          </div>

          <!-- 7. Tone: formal or warm -->
          <div class="rb-field">
            <span class="rb-field-label">Tone</span>
            <div class="rb-tone-toggle" role="group" aria-label="Cover letter tone">
              <button
                type="button"
                class="rb-tone-btn"
                [class.is-active]="tone() === 'formal'"
                (click)="tone.set('formal')"
              >
                Formal
              </button>
              <button
                type="button"
                class="rb-tone-btn"
                [class.is-active]="tone() === 'warm'"
                (click)="tone.set('warm')"
              >
                Warm
              </button>
            </div>
            <p class="rb-help-text">Choose Formal for traditional roles or Warm for startup/product teams.</p>
          </div>

          <div class="rb-submit-area">
            @if (navigationError(); as navErr) {
              <div hlmAlert variant="destructive" role="alert">
                <ts-icon name="alert-triangle" [size]="16" />
                <div class="rb-alert-body">
                  <div hlmAlertTitle>Could not open cover letter view</div>
                  <div hlmAlertDescription>{{ navErr }}</div>
                </div>
              </div>
            }
            <button
              type="submit"
              hlmBtn
              size="default"
              class="rb-gen-btn"
              [disabled]="!canGenerate() || isSubmitting()"
            >
              {{ isSubmitting() ? 'Generating…' : 'Generate' }}
            </button>
            @if (disabledReason(); as reason) {
              <p class="rb-disabled-reason" role="status">{{ reason }}</p>
            }
          </div>
        </form>
      </section>
    </div>
  `,
  styles: [
    RESUME_SHARED_STYLES,
    `
      :host {
        display: block;
        width: 100%;
      }
      .rb-cl-form-page {
        max-width: 640px;
        margin: 0 auto;
        padding: 12px 8px 40px;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .rb-cl-top-nav {
        display: flex;
        align-items: center;
      }
      .rb-cl-form-card {
        padding: 22px 24px;
        border-radius: var(--ts-radius-inner, 16px);
        border: 1px solid var(--border);
        background: var(--shell-card, var(--surface));
        display: flex;
        flex-direction: column;
        gap: 18px;
      }
      .rb-cl-card-header {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-bottom: 14px;
        border-bottom: 1px solid var(--border);
      }
      .rb-cl-title {
        margin: 0;
        font-size: 20px;
        font-weight: 700;
        letter-spacing: -0.02em;
        color: var(--text);
      }
      .rb-cl-subtitle {
        margin: 0;
        font-size: 13px;
        line-height: 1.5;
        color: var(--text-2);
      }
      .rb-cl-form {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .rb-field {
        display: flex;
        flex-direction: column;
        gap: 4px;
      }
      .rb-label-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }
      .rb-field-label {
        font-size: 13px;
        font-weight: 600;
        color: var(--text);
      }
      .rb-req {
        color: var(--danger, #dc2626);
      }
      .rb-char-count {
        font-size: 11.5px;
        color: var(--text-3);
        font-variant-numeric: tabular-nums;
      }
      .rb-help-text {
        margin: 0;
        font-size: 12px;
        line-height: 1.4;
        color: var(--text-3);
      }
      .rb-input,
      .rb-textarea {
        width: 100%;
        box-sizing: border-box;
        padding: 9px 11px;
        border-radius: 9px;
        border: 1px solid var(--border);
        background: var(--ts-surface-inset, var(--surface-2));
        color: var(--text);
        font-size: 13.5px;
        font-family: inherit;
      }
      .rb-input:focus,
      .rb-textarea:focus {
        outline: none;
        border-color: var(--accent);
        background: var(--shell-card, var(--surface));
      }
      .rb-tone-toggle {
        display: inline-flex;
        align-self: flex-start;
        border: 1px solid var(--border);
        border-radius: 9px;
        overflow: hidden;
        background: var(--ts-surface-inset, var(--surface-2));
      }
      .rb-tone-btn {
        padding: 6px 16px;
        border: 0;
        background: transparent;
        color: var(--text-2);
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }
      .rb-tone-btn.is-active {
        background: var(--accent);
        color: #ffffff;
      }
      .rb-submit-area {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-top: 6px;
      }
      .rb-gen-btn {
        align-self: flex-start;
      }
      .rb-disabled-reason {
        margin: 0;
        font-size: 12px;
        color: var(--text-3);
      }
    `,
  ],
})
export class ResumeCoverLetterNewComponent {
  private readonly router = inject(Router);
  readonly state = inject(ResumeStateService);

  private readonly existing = this.state.coverLetterDraft();

  readonly jdText = signal(this.state.jobDescription());
  readonly companyName = signal(this.existing?.answers.companyName ?? '');
  readonly roleTitle = signal(
    this.existing?.answers.roleTitle || this.state.resumeData().personal.targetRole || ''
  );
  readonly whyCompany = signal(this.existing?.answers.whyCompany ?? '');
  readonly companyFact = signal(this.existing?.answers.companyFact ?? '');
  readonly hiringManager = signal(this.existing?.answers.hiringManager ?? '');
  readonly tone = signal<'formal' | 'warm'>(this.existing?.answers.tone ?? 'formal');
  readonly isSubmitting = signal(false);
  readonly navigationError = signal<string | null>(null);

  readonly canGenerate = computed(
    () => this.jdText().trim().length > 0 && this.companyName().trim().length > 0
  );

  readonly disabledReason = computed<string | null>(() => {
    const missingJd = !this.jdText().trim();
    const missingCompany = !this.companyName().trim();
    if (missingJd && missingCompany) {
      return 'Enter a job description and company name to generate.';
    }
    if (missingJd) return 'Enter a job description to generate.';
    if (missingCompany) return 'Enter a company name to generate.';
    return null;
  });

  onJdChange(val: string): void {
    this.jdText.set(val);
    this.state.setJobDescription(val);
  }

  async generate(): Promise<void> {
    if (!this.canGenerate() || this.isSubmitting()) return;
    this.isSubmitting.set(true);
    this.navigationError.set(null);
    try {
      const answers: CoverLetterAnswers = {
        companyName: this.companyName().trim(),
        roleTitle: (this.roleTitle() || this.state.resumeData().personal.targetRole).trim(),
        whyCompany: this.whyCompany().trim(),
        companyFact: this.companyFact().trim(),
        hiringManager: this.hiringManager().trim(),
        tone: this.tone(),
      };
      const ver = this.state.activeVersion();
      const draft = buildCoverLetterFromAnswers(this.state.resumeData(), answers, {
        sourceVersionId: ver.id,
        sourceVersionName: ver.name,
        sourceMode: 'jd-based',
        sourceJobTitleOrSnippet: this.jdText().trim().slice(0, 120),
        resumeNameLabel: this.state.resumeData().personal.fullName.trim() || undefined,
      });
      this.state.setCoverLetterDraft(draft);
      const ok = await this.router.navigateByUrl(
        this.state.buildScreenUrl(this.router, 'cover-letter/result')
      );
      if (!ok) {
        this.navigationError.set(
          'Your cover letter draft was saved locally, but navigation could not complete while offline.'
        );
      }
    } catch {
      this.navigationError.set(
        'Your cover letter draft was saved locally, but navigation failed (you may be offline).'
      );
    } finally {
      this.isSubmitting.set(false);
    }
  }

  backToResume(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'output'));
  }
}
