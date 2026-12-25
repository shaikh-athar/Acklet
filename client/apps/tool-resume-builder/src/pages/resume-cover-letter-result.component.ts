// apps/tool-resume-builder/src/pages/resume-cover-letter-result.component.ts
// Standalone Cover Letter Result page (/cover-letter/result).
// Shows ONLY the generated cover letter in a centered A4-width card with top bar actions,
// Download PDF + DOCX dropdown (PDF default), distinct version naming on Regenerate,
// delete action for saved drafts, and clickable inline [placeholder] editing.

import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  AdaptiveDropdownComponent,
  HlmBadgeImports,
  HlmButtonImports,
  ToastService,
  TsIconComponent,
} from '@acklet/tool-shell';
import { RESUME_SHARED_STYLES } from '../config/resume-shared.styles';
import type { CoverLetterDraft } from '../models/resume.models';
import { ResumeStateService } from '../services/resume-state.service';
import { buildCoverLetterFromAnswers } from '../utils/cover-letter.util';
import { generateCoverLetterDocx } from '../utils/docx-exporter.util';
import { generateCoverLetterPdf } from '../utils/pdf-exporter.util';
import { printCoverLetterDocument } from '../utils/print-document.util';
import { buildResumeFileSlug, downloadBinaryFile } from '../utils/txt-exporter.util';

interface ParagraphSegment {
  text: string;
  isPlaceholder: boolean;
}

@Component({
  selector: 'app-resume-cover-letter-result',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    AdaptiveDropdownComponent,
    HlmButtonImports,
    HlmBadgeImports,
    TsIconComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rb-cl-res-page">
      <!-- TOP ACTION BAR -->
      <header class="rb-cl-top-bar rb-no-print">
        <div class="rb-top-left">
          <button type="button" hlmBtn variant="ghost" size="sm" (click)="backToResume()">
            <ts-icon name="arrow-left" [size]="15" tone="inherit" />
            Back to resume
          </button>
          @if (draft()) {
            <span class="rb-saved-note">
              Cover letter saved to <strong>{{ state.activeVersion().name }}</strong>
            </span>
          }
        </div>

        @if (draft(); as active) {
          <div class="rb-top-actions">
            <button type="button" hlmBtn variant="outline" size="sm" (click)="editForm()">
              <ts-icon name="pencil" [size]="14" tone="inherit" />
              Edit
            </button>
            <button type="button" hlmBtn variant="outline" size="sm" (click)="regenerate(active)">
              Regenerate
            </button>
            <button type="button" hlmBtn variant="outline" size="sm" (click)="copyText(active)">
              {{ copied() ? 'Copied' : 'Copy' }}
            </button>
            <button type="button" hlmBtn variant="outline" size="sm" (click)="printCl(active)">
              <ts-icon name="printer" [size]="14" tone="inherit" />
              Print
            </button>

            <div class="rb-dl-group">
              <button
                type="button"
                hlmBtn
                size="sm"
                [disabled]="exportingPdf() || exportingDocx()"
                (click)="downloadPdf(active)"
              >
                <ts-icon name="download-cloud" [size]="15" tone="inherit" />
                {{ exportingPdf() ? 'Generating…' : 'Download PDF' }}
              </button>

              <ts-adaptive-dropdown
                [(isOpen)]="downloadMenuOpen"
                ariaLabel="Cover letter download formats"
                align="right"
                menuWidth="220px"
              >
                <button
                  trigger
                  type="button"
                  hlmBtn
                  variant="outline"
                  size="sm"
                  aria-haspopup="menu"
                  aria-label="Choose download format"
                  [attr.aria-expanded]="downloadMenuOpen()"
                >
                  <ts-icon name="chevron-down" [size]="14" tone="inherit" />
                </button>

                <div class="rb-menu-list">
                  <button
                    type="button"
                    role="menuitem"
                    class="rb-menu-option"
                    (click)="downloadPdf(active)"
                  >
                    <span class="rb-export-row">
                      <ts-icon name="download-cloud" [size]="15" tone="inherit" />
                      <span>Download PDF (default)</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    class="rb-menu-option"
                    (click)="downloadDocx(active)"
                  >
                    <span class="rb-export-row">
                      <ts-icon name="file-text" [size]="15" tone="inherit" />
                      <span>Download DOCX</span>
                    </span>
                  </button>
                  <div class="rb-menu-divider"></div>
                  <button
                    type="button"
                    role="menuitem"
                    class="rb-menu-option"
                    (click)="printCl(active)"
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
        }
      </header>

      <!-- SAVED COVER LETTERS FOR THIS RESUME (distinct labels + delete button) -->
      @if (state.coverLetterList().length > 0) {
        <nav class="rb-cl-list-bar rb-no-print" aria-label="Saved cover letters for this resume">
          <span class="rb-list-label">Cover letters for {{ state.activeVersion().name }}:</span>
          <div class="rb-list-pills">
            @for (item of displayDrafts(); track item.draft.id) {
              <div class="rb-list-pill" [class.is-active]="item.draft.id === draft()?.id">
                <button
                  type="button"
                  class="rb-pill-select"
                  (click)="state.selectCoverLetterDraft(item.draft.id)"
                >
                  {{ item.displayName }}
                </button>
                <button
                  type="button"
                  class="rb-pill-del"
                  aria-label="Delete cover letter"
                  (click)="deleteDraft(item.draft.id)"
                >
                  <ts-icon name="x" [size]="12" tone="inherit" />
                </button>
              </div>
            }
          </div>
        </nav>
      }

      @if (!draft()) {
        <section class="rb-cl-a4-card rb-cl-empty">
          <p>No cover letter draft yet for <strong>{{ state.activeVersion().name }}</strong>.</p>
          <button type="button" hlmBtn size="sm" (click)="editForm()">
            Create cover letter
          </button>
        </section>
      } @else if (draft(); as active) {
        <div class="rb-cl-source-line rb-no-print">
          Based on <strong>{{ active.sourceVersionName || state.activeVersion().name }}</strong> and the job description. Placeholders in [brackets] need your input.
        </div>

        @if (activePlaceholder(); as editingToken) {
          <form class="rb-inline-editor rb-no-print" (ngSubmit)="savePlaceholder()">
            <label for="rb-ph-input" class="rb-inline-label">
              Fill <strong>{{ editingToken }}</strong>:
            </label>
            <input
              id="rb-ph-input"
              name="placeholderValue"
              type="text"
              class="rb-inline-input"
              placeholder="Enter real detail..."
              [ngModel]="placeholderInput()"
              (ngModelChange)="placeholderInput.set($event)"
            />
            <button type="submit" hlmBtn size="xs" [disabled]="!placeholderInput().trim()">
              Save
            </button>
            <button type="button" hlmBtn variant="ghost" size="xs" (click)="cancelPlaceholder()">
              Cancel
            </button>
          </form>
        }

        <!-- SINGLE CENTERED A4-WIDTH LETTER CARD -->
        <article
          class="rb-cl-a4-card"
          [style.--rb-accent]="state.accentSpec().hex"
          [style.font-family]="state.templateSpec().fontFamilyCss"
        >
          <header class="rb-letter-head">
            <h1 class="rb-letter-name" [style.color]="state.accentSpec().hex">
              {{ state.resumeData().personal.fullName || 'Your Name' }}
            </h1>
            <p class="rb-letter-contact">{{ contactLine() }}</p>
          </header>

          <div class="rb-letter-body">
            @for (para of active.paragraphs; track $index) {
              <p class="rb-letter-para">
                @for (seg of splitPlaceholders(para); track $index) {
                  @if (seg.isPlaceholder) {
                    <button
                      type="button"
                      class="rb-placeholder-chip"
                      (click)="openPlaceholderEditor(seg.text)"
                    >{{ seg.text }}</button>
                  } @else {
                    <span>{{ seg.text }}</span>
                  }
                }
              </p>
            }
          </div>
        </article>
      }
    </div>
  `,
  styles: [
    RESUME_SHARED_STYLES,
    `
      :host {
        display: block;
        width: 100%;
      }
      .rb-cl-res-page {
        max-width: 960px;
        margin: 0 auto;
        padding: 12px 10px 44px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 14px;
      }
      .rb-cl-top-bar {
        width: 100%;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .rb-top-left,
      .rb-top-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .rb-dl-group {
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .rb-export-row {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 13px;
        font-weight: 500;
      }
      .rb-saved-note {
        font-size: 12.5px;
        color: var(--success, #16a34a);
      }
      .rb-cl-list-bar {
        width: 100%;
        max-width: 794px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
        border-radius: 10px;
        border: 1px solid var(--border);
        background: var(--shell-card, var(--surface));
      }
      .rb-list-label {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-2);
      }
      .rb-list-pills {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .rb-list-pill {
        display: inline-flex;
        align-items: center;
        border-radius: 999px;
        border: 1px solid var(--border);
        background: var(--ts-surface-inset, var(--surface-2));
        color: var(--text);
        overflow: hidden;
      }
      .rb-list-pill.is-active {
        border-color: var(--accent);
        background: var(--accent-soft);
        color: var(--accent-strong, var(--accent));
      }
      .rb-pill-select {
        padding: 4px 8px 4px 11px;
        border: 0;
        background: transparent;
        color: inherit;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }
      .rb-list-pill.is-active .rb-pill-select {
        font-weight: 600;
      }
      .rb-pill-del {
        display: grid;
        place-items: center;
        padding: 4px 8px 4px 4px;
        border: 0;
        background: transparent;
        color: var(--text-3);
        cursor: pointer;
      }
      .rb-pill-del:hover {
        color: var(--danger, #dc2626);
      }
      .rb-cl-source-line {
        width: 100%;
        max-width: 794px;
        font-size: 12.5px;
        color: var(--text-2);
      }
      .rb-inline-editor {
        width: 100%;
        max-width: 794px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 10px;
        border: 1px solid var(--accent);
        background: var(--accent-soft);
      }
      .rb-inline-label {
        font-size: 12.5px;
        color: var(--text);
      }
      .rb-inline-input {
        flex: 1 1 220px;
        min-width: 0;
        padding: 6px 10px;
        border-radius: 7px;
        border: 1px solid var(--border);
        background: var(--shell-card, var(--surface));
        color: var(--text);
        font-size: 13px;
      }
      .rb-cl-a4-card {
        width: 100%;
        max-width: 794px;
        box-sizing: border-box;
        background: #ffffff;
        color: #18181b;
        border-radius: 8px;
        border: 1px solid rgba(15, 23, 42, 0.14);
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.1);
        padding: 46px 52px;
        display: flex;
        flex-direction: column;
        gap: 20px;
      }
      .rb-cl-empty {
        align-items: flex-start;
        gap: 12px;
      }
      .rb-letter-head {
        border-bottom: 1.5px solid var(--rb-accent, #1e293b);
        padding-bottom: 10px;
      }
      .rb-letter-name {
        margin: 0;
        font-size: 21px;
        font-weight: 700;
      }
      .rb-letter-contact {
        margin: 4px 0 0;
        font-size: 12px;
        color: #475569;
      }
      .rb-letter-body {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .rb-letter-para {
        margin: 0;
        font-size: 14px;
        line-height: 1.65;
        white-space: pre-wrap;
        color: #18181b;
      }
      .rb-placeholder-chip {
        display: inline;
        padding: 1px 6px;
        margin: 0 1px;
        border-radius: 5px;
        border: 1px dashed #d97706;
        background: #fef3c7;
        color: #92400e;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }
      .rb-placeholder-chip:hover {
        background: #fde68a;
      }
      @media (max-width: 640px) {
        .rb-cl-a4-card {
          padding: 24px 20px;
        }
      }
      @media print {
        .rb-cl-res-page {
          padding: 0;
        }
        .rb-cl-a4-card {
          border: 0;
          box-shadow: none;
          padding: 24px;
        }
      }
    `,
  ],
})
export class ResumeCoverLetterResultComponent {
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService, { optional: true });
  readonly state = inject(ResumeStateService);

  readonly draft = computed(() => this.state.coverLetterDraft());
  readonly copied = signal(false);
  readonly exportingPdf = signal(false);
  readonly exportingDocx = signal(false);
  readonly downloadMenuOpen = signal(false);
  readonly activePlaceholder = signal<string | null>(null);
  readonly placeholderInput = signal('');

  // Guarantee distinct display names even across legacy drafts without explicit `label`
  readonly displayDrafts = computed(() => {
    const list = this.state.coverLetterList();
    const seen = new Map<string, number>();
    return list.map((d) => {
      const company = d.answers.companyName.trim() || 'Draft';
      const role = d.answers.roleTitle.trim() || 'Role';
      const toneTag = d.answers.tone === 'warm' ? 'Warm' : 'Formal';
      let name = d.label?.trim() || `${company} · ${role} (${toneTag})`;
      const count = (seen.get(name) ?? 0) + 1;
      seen.set(name, count);
      if (count > 1) {
        name = `${company} · ${role} · v${count} (${toneTag})`;
      }
      return { draft: d, displayName: name };
    });
  });

  readonly contactLine = computed(() => {
    const p = this.state.resumeData().personal;
    return [p.targetRole, p.email, p.phone, p.city].filter(Boolean).join('  |  ');
  });

  splitPlaceholders(paragraph: string): ParagraphSegment[] {
    return paragraph
      .split(/(\[[^\]]+\])/g)
      .filter((chunk) => chunk.length > 0)
      .map((chunk) => ({
        text: chunk,
        isPlaceholder: /^\[[^\]]+\]$/.test(chunk),
      }));
  }

  openPlaceholderEditor(token: string): void {
    this.activePlaceholder.set(token);
    this.placeholderInput.set('');
  }

  savePlaceholder(): void {
    const token = this.activePlaceholder();
    const val = this.placeholderInput().trim();
    if (!token || !val) return;
    this.state.replaceCoverLetterPlaceholder(token, val);
    this.activePlaceholder.set(null);
    this.placeholderInput.set('');
    this.toast?.success('Updated placeholder in cover letter.');
  }

  cancelPlaceholder(): void {
    this.activePlaceholder.set(null);
    this.placeholderInput.set('');
  }

  backToResume(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'output'));
  }

  editForm(): void {
    void this.router.navigateByUrl(this.state.buildScreenUrl(this.router, 'cover-letter/new'));
  }

  regenerate(active: CoverLetterDraft): void {
    const ver = this.state.activeVersion();
    const next = buildCoverLetterFromAnswers(this.state.resumeData(), active.answers, {
      sourceVersionId: ver.id,
      sourceVersionName: ver.name,
      sourceMode: 'jd-based',
      sourceJobTitleOrSnippet: active.sourceJobTitleOrSnippet,
      resumeNameLabel: this.state.resumeData().personal.fullName.trim() || undefined,
    });
    this.state.setCoverLetterDraft(next);
    this.toast?.success('Regenerated cover letter with a distinct version name.');
  }

  deleteDraft(id: string): void {
    this.state.deleteCoverLetterDraft(id);
    this.toast?.success('Deleted cover letter.');
  }

  printCl(active: CoverLetterDraft): void {
    this.downloadMenuOpen.set(false);
    printCoverLetterDocument(
      this.state.resumeData(),
      active,
      this.state.templateSpec(),
      this.state.accentSpec(),
      this.state.pageSize()
    );
  }

  async copyText(active: CoverLetterDraft): Promise<void> {
    try {
      await navigator.clipboard.writeText(active.paragraphs.join('\n\n'));
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    } catch {
      this.toast?.error('Clipboard copy unavailable.');
    }
  }

  async downloadPdf(active: CoverLetterDraft): Promise<void> {
    if (this.exportingPdf()) return;
    this.downloadMenuOpen.set(false);
    this.exportingPdf.set(true);
    try {
      const { bytes } = await generateCoverLetterPdf(
        this.state.resumeData(),
        active,
        this.state.templateSpec(),
        this.state.accentSpec(),
        this.state.pageSize()
      );
      const baseSlug = buildResumeFileSlug(this.state.resumeData().personal.fullName, 'pdf').replace(
        /_Resume\.pdf$/i,
        '_Cover_Letter.pdf'
      );
      const filename = baseSlug === 'Resume.pdf' ? 'Cover_Letter.pdf' : baseSlug;
      downloadBinaryFile(bytes, filename, 'application/pdf');
      this.toast?.success(`Downloaded ${filename}.`);
    } catch {
      this.toast?.error('Could not generate Cover Letter PDF.');
    } finally {
      this.exportingPdf.set(false);
    }
  }

  async downloadDocx(active: CoverLetterDraft): Promise<void> {
    if (this.exportingDocx()) return;
    this.downloadMenuOpen.set(false);
    this.exportingDocx.set(true);
    try {
      const bytes = await generateCoverLetterDocx(
        this.state.resumeData(),
        active,
        this.state.templateSpec(),
        this.state.accentSpec(),
        this.state.pageSize()
      );
      const baseSlug = buildResumeFileSlug(this.state.resumeData().personal.fullName, 'docx').replace(
        /_Resume\.docx$/i,
        '_Cover_Letter.docx'
      );
      const filename = baseSlug === 'Resume.docx' ? 'Cover_Letter.docx' : baseSlug;
      downloadBinaryFile(
        bytes,
        filename,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      this.toast?.success(`Downloaded ${filename}.`);
    } catch {
      this.toast?.error('Could not generate Cover Letter DOCX.');
    } finally {
      this.exportingDocx.set(false);
    }
  }
}
