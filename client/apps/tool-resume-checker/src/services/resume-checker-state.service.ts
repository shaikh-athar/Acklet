// apps/tool-resume-checker/src/services/resume-checker-state.service.ts
import { Injectable, inject, signal } from '@angular/core';
import type { Router } from '@angular/router';
import { ToolI18nService } from '@acklet/tool-shell';
import {
  CHECKER_COUNTRY_OPTIONS,
  MAX_RESUME_FILE_BYTES,
  ResumeParseError,
  applyDeterministicAtsFixes,
  buildOnboardingSubBars,
  computeKeywordMatch,
  evaluateUploadedResumeAts,
  getCountryRule,
  getOnboardingVerdictHeadline,
  getOnboardingVerdictStatus,
  getTemplatePalette,
  getTemplateSpec,
  getTemplatesForCountry,
  parseUploadedResumeWithDiagnostics,
  renderPdfPagePreviewDataUrls,
  validateResumeFile,
  type CountryCode,
  type OnboardingSubBar,
  type ParsedUploadResult,
  type ResumeAccentId,
  type ResumeCheckerReport,
  type ResumeData,
  type ResumeTemplateId,
} from '@acklet/shared/resume';

export type CheckerFlowScreen = '' | 'analyze' | 'report' | 'position' | 'template' | 'ready';

export interface CheckerPositionOption {
  id: string;
  title: string;
  skills: string[];
  metaTags: string[];
  isCustom?: boolean;
}

export type AnalysisStepId = 'read' | 'structure' | 'essentials' | 'content' | 'jd' | 'prepare';
export type AnalysisStepStatus = 'pending' | 'running' | 'done' | 'failed';

export interface AnalysisStepItem {
  id: AnalysisStepId;
  label: string;
  status: AnalysisStepStatus;
  detail: string;
}

export interface AnalysisFailureState {
  stepId: AnalysisStepId;
  code: string;
  message: string;
  isScannedPdf: boolean;
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

async function waitVisualBeat(startedAtMs: number, minDurationMs: number): Promise<void> {
  await nextPaint();
  if (prefersReducedMotion()) return;
  const elapsed = Date.now() - startedAtMs;
  const remaining = minDurationMs - elapsed;
  if (remaining > 0) {
    await new Promise((resolve) => setTimeout(resolve, remaining));
  }
}

@Injectable({ providedIn: 'root' })
export class ResumeCheckerStateService {
  private readonly i18n = inject(ToolI18nService);

  readonly countryOptions = CHECKER_COUNTRY_OPTIONS;

  readonly selectedFile = signal<File | null>(null);
  readonly selectedFileType = signal<'pdf' | 'docx' | null>(null);
  readonly selectedCountry = signal<CountryCode>('IN');
  readonly jobDescription = signal<string>('');
  readonly focusJdTabAfterAnalyze = signal<boolean>(false);
  readonly inputError = signal<string | null>(null);

  readonly parsedResult = signal<ParsedUploadResult | null>(null);
  readonly report = signal<ResumeCheckerReport | null>(null);
  readonly pdfPreviewUrls = signal<string[]>([]);
  readonly previewLoading = signal<boolean>(false);

  readonly detectedPositions = signal<CheckerPositionOption[]>([]);
  readonly selectedPositionId = signal<string | null>(null);
  readonly selectedTemplateId = signal<ResumeTemplateId>('modern');
  readonly selectedAccentId = signal<ResumeAccentId>('charcoal');
  readonly fixedResumeData = signal<ResumeData | null>(null);

  readonly analysisSteps = signal<AnalysisStepItem[]>([]);
  readonly analysisRunning = signal<boolean>(false);
  readonly analysisFailure = signal<AnalysisFailureState | null>(null);

  private runToken = 0;

  buildLandingUrlFromPath(path: string): string {
    const clean = path.split('?')[0].split('#')[0];
    if (clean.startsWith('/tools/resume-checker')) return '/tools/resume-checker';
    if (clean.startsWith('/resume-checker')) return '/resume-checker';
    return '/';
  }

  buildScreenUrl(router: Router, screen: CheckerFlowScreen): string {
    const base = this.buildLandingUrlFromPath(router.url);
    if (base === '/') return screen ? `/${screen}` : '/';
    return screen ? `${base}/${screen}` : base;
  }

  getOverallScoreNumber(): number {
    return Math.max(0, Math.min(100, this.report()?.overallScore ?? 0));
  }

  getVerdictHeadline(): string {
    return getOnboardingVerdictHeadline(this.getOverallScoreNumber());
  }

  getVerdictStatus(): string {
    return getOnboardingVerdictStatus(this.getOverallScoreNumber());
  }

  getSubBars(): OnboardingSubBar[] {
    const rep = this.report();
    const data = this.parsedResult()?.extractedData;
    if (!rep || !data) return [];
    return buildOnboardingSubBars(rep, null, data);
  }

  getSelectedPositionTitle(): string {
    const id = this.selectedPositionId();
    return this.detectedPositions().find((p) => p.id === id)?.title ?? '';
  }

  selectPosition(id: string): void {
    this.selectedPositionId.set(id);
  }

  addCustomPosition(rawTitle: string): boolean {
    const title = rawTitle.trim();
    if (!title) return false;
    const id = `custom-${Date.now().toString(36)}`;
    const skills = this.parsedResult()?.extractedData.skills.slice(0, 6) ?? [];
    const rule = getCountryRule(this.selectedCountry());
    this.detectedPositions.update((list) => [
      ...list,
      { id, title, skills, metaTags: [rule.name], isCustom: true },
    ]);
    this.selectedPositionId.set(id);
    return true;
  }

  selectTemplate(id: ResumeTemplateId): void {
    this.selectedTemplateId.set(id);
    const palette = getTemplatePalette(id);
    if (!palette.some((p) => p.id === this.selectedAccentId())) {
      this.selectedAccentId.set(palette[0].id);
    }
  }

  selectAccent(id: ResumeAccentId): void {
    this.selectedAccentId.set(id);
  }

  getCountryTemplates() {
    return getTemplatesForCountry(this.selectedCountry());
  }

  getActiveTemplateSpec() {
    return getTemplateSpec(this.selectedTemplateId());
  }

  getActivePalette() {
    return getTemplatePalette(this.selectedTemplateId());
  }

  applyAutoFixesAndPrepare(): void {
    const parsed = this.parsedResult();
    if (!parsed) return;
    const fixed = applyDeterministicAtsFixes(parsed.extractedData, {
      targetRole: this.getSelectedPositionTitle(),
    });
    this.fixedResumeData.set(fixed);
    // Ensure template is valid for current country
    const valid = getTemplatesForCountry(this.selectedCountry());
    if (!valid.some((t) => t.id === this.selectedTemplateId())) {
      this.selectTemplate(valid[0].id);
    }
  }

  async selectFile(file: File): Promise<boolean> {
    this.inputError.set(null);
    const check = validateResumeFile(file, MAX_RESUME_FILE_BYTES);
    if (!check.valid) {
      this.selectedFile.set(null);
      this.selectedFileType.set(null);
      this.inputError.set(check.message);
      return false;
    }

    // Light header verification so unreadable/corrupt/encrypted files surface inline right away
    try {
      const headBytes = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
      if (check.fileType === 'pdf') {
        const ascii = new TextDecoder('ascii', { fatal: false }).decode(headBytes);
        if (!ascii.includes('%PDF-')) {
          this.selectedFile.set(null);
          this.selectedFileType.set(null);
          this.inputError.set('Could not read this PDF. The file header is invalid or corrupted.');
          return false;
        }
      } else {
        if (
          headBytes.length >= 4 &&
          headBytes[0] === 0xd0 &&
          headBytes[1] === 0xcf &&
          headBytes[2] === 0x11 &&
          headBytes[3] === 0xe0
        ) {
          this.selectedFile.set(null);
          this.selectedFileType.set(null);
          this.inputError.set(
            'This DOCX file is password-protected or encrypted. Please upload an unprotected copy.'
          );
          return false;
        }
        if (headBytes.length < 2 || headBytes[0] !== 0x50 || headBytes[1] !== 0x4b) {
          this.selectedFile.set(null);
          this.selectedFileType.set(null);
          this.inputError.set('Could not read this DOCX file. Make sure it is a valid Word (.docx) file.');
          return false;
        }
      }
    } catch {
      this.selectedFile.set(null);
      this.selectedFileType.set(null);
      this.inputError.set('Could not read the selected file from your device.');
      return false;
    }

    this.selectedFile.set(file);
    this.selectedFileType.set(check.fileType);
    this.parsedResult.set(null);
    this.report.set(null);
    this.pdfPreviewUrls.set([]);
    this.analysisFailure.set(null);
    return true;
  }

  clearFile(): void {
    this.selectedFile.set(null);
    this.selectedFileType.set(null);
    this.focusJdTabAfterAnalyze.set(false);
    this.inputError.set(null);
    this.parsedResult.set(null);
    this.report.set(null);
    this.pdfPreviewUrls.set([]);
    this.detectedPositions.set([]);
    this.selectedPositionId.set(null);
    this.fixedResumeData.set(null);
    this.analysisSteps.set([]);
    this.analysisFailure.set(null);
  }

  setCountry(code: CountryCode): void {
    this.selectedCountry.set(code);
    const existingParsed = this.parsedResult();
    const file = this.selectedFile();
    if (existingParsed && this.report()) {
      this.report.set(
        evaluateUploadedResumeAts(existingParsed, {
          country: code,
          jobDescription: this.jobDescription(),
          fileSizeBytes: file?.size ?? 0,
        })
      );
    }
  }

  setJobDescription(jd: string): void {
    this.jobDescription.set(jd);
  }

  reanalyzeWithJobDescription(jd: string): void {
    this.jobDescription.set(jd);
    const parsed = this.parsedResult();
    const file = this.selectedFile();
    if (!parsed) return;
    this.report.set(
      evaluateUploadedResumeAts(parsed, {
        country: this.selectedCountry(),
        jobDescription: jd,
        fileSizeBytes: file?.size ?? 0,
      })
    );
  }

  private buildInitialSteps(hasJd: boolean): AnalysisStepItem[] {
    const steps: AnalysisStepItem[] = [
      { id: 'read', label: this.i18n.t('resumeChecker.analyze.steps.read'), status: 'pending', detail: '' },
      { id: 'structure', label: this.i18n.t('resumeChecker.analyze.steps.structure'), status: 'pending', detail: '' },
      { id: 'essentials', label: this.i18n.t('resumeChecker.analyze.steps.essentials'), status: 'pending', detail: '' },
      { id: 'content', label: this.i18n.t('resumeChecker.analyze.steps.content'), status: 'pending', detail: '' },
    ];
    if (hasJd) {
      steps.push({
        id: 'jd',
        label: this.i18n.t('resumeChecker.analyze.steps.jd'),
        status: 'pending',
        detail: '',
      });
    }
    steps.push({
      id: 'prepare',
      label: this.i18n.t('resumeChecker.analyze.steps.prepare'),
      status: 'pending',
      detail: '',
    });
    return steps;
  }

  private updateStep(id: AnalysisStepId, patch: Partial<AnalysisStepItem>): void {
    this.analysisSteps.update((list) =>
      list.map((step) => (step.id === id ? { ...step, ...patch } : step))
    );
  }

  async runAnalysis(): Promise<boolean> {
    const file = this.selectedFile();
    if (!file) return false;

    const myToken = ++this.runToken;
    const country = this.selectedCountry();
    const jd = this.jobDescription().trim();
    const hasJd = jd.length > 0;

    this.analysisRunning.set(true);
    this.analysisFailure.set(null);
    this.report.set(null);
    this.pdfPreviewUrls.set([]);
    this.analysisSteps.set(this.buildInitialSteps(hasJd));

    let parsed: ParsedUploadResult;

    // 1. Reading your resume
    let t0 = Date.now();
    this.updateStep('read', { status: 'running', detail: 'Extracting text layer and links...' });
    await nextPaint();
    try {
      parsed = await parseUploadedResumeWithDiagnostics(file, {
        maxBytes: MAX_RESUME_FILE_BYTES,
      });
      await waitVisualBeat(t0, 550);
      if (myToken !== this.runToken) return false;
      this.parsedResult.set(parsed);

      const diag = parsed.diagnostics!;
      if (diag.isScannedPdf) {
        this.updateStep('read', {
          status: 'done',
          detail: `Scanned ${diag.pageCount} PDF page(s) — 0 selectable words found.`,
        });
      } else {
        this.updateStep('read', {
          status: 'done',
          detail: `Extracted ${diag.wordCount} words across ${diag.pageCount} page(s) (${parsed.fileType.toUpperCase()}).`,
        });
      }
    } catch (err: unknown) {
      if (myToken !== this.runToken) return false;
      const code = err instanceof ResumeParseError ? err.code : 'UNREADABLE_FILE';
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not read this file. Make sure it is an unlocked PDF or DOCX.';
      this.updateStep('read', { status: 'failed', detail: msg });
      this.analysisFailure.set({ stepId: 'read', code, message: msg, isScannedPdf: false });
      this.analysisRunning.set(false);
      return false;
    }

    const diag = parsed.diagnostics!;

    // 2. Checking structure
    t0 = Date.now();
    this.updateStep('structure', { status: 'running', detail: 'Inspecting headings, columns, and tables...' });
    await waitVisualBeat(t0, 620);
    if (myToken !== this.runToken) return false;

    if (diag.isScannedPdf) {
      const scannedReport = evaluateUploadedResumeAts(parsed, {
        country,
        jobDescription: jd,
        fileSizeBytes: file.size,
      });
      this.report.set(scannedReport);
      const ocrMsg =
        scannedReport.scannedReason ||
        'OCR is needed: no selectable text layer was found, so Structure and Content were not scored on empty text.';
      this.updateStep('structure', { status: 'failed', detail: ocrMsg });
      this.analysisFailure.set({
        stepId: 'structure',
        code: 'SCANNED_PDF',
        message: ocrMsg,
        isScannedPdf: true,
      });
      this.analysisRunning.set(false);
      void this.loadOriginalPreviewsIfPdf(file);
      return false;
    }

    const headingCount = diag.detectedHeadings.length;
    const layoutNote = diag.isSingleColumn ? 'single-column' : 'multi-column detected';
    const tableNote = diag.hasTablesOrTextBoxes ? ' · tables/text boxes flagged' : '';
    this.updateStep('structure', {
      status: 'done',
      detail: `Found ${headingCount} standard heading(s) · ${layoutNote}${tableNote}.`,
    });

    // 3. Checking ATS essentials
    t0 = Date.now();
    this.updateStep('essentials', { status: 'running', detail: 'Checking contact fields, links, and dates...' });
    await waitVisualBeat(t0, 600);
    if (myToken !== this.runToken) return false;

    const contactFound = [
      parsed.extractedData.personal.fullName ? 'name' : '',
      parsed.extractedData.personal.email ? 'email' : '',
      parsed.extractedData.personal.phone ? 'phone' : '',
    ].filter(Boolean);
    this.updateStep('essentials', {
      status: 'done',
      detail: `Parsed ${contactFound.join(', ') || 'limited contact info'} · ${diag.datesConsistent ? 'consistent dates' : 'mixed date formats'}.`,
    });

    // 4. Checking content
    t0 = Date.now();
    this.updateStep('content', { status: 'running', detail: 'Reviewing bullets, metrics, and skills...' });
    await waitVisualBeat(t0, 620);
    if (myToken !== this.runToken) return false;

    const bulletTotal = parsed.extractedData.experience.reduce((s, e) => s + e.bullets.length, 0);
    this.updateStep('content', {
      status: 'done',
      detail: `${bulletTotal} bullet(s) across ${parsed.extractedData.experience.length} role(s) · ${parsed.extractedData.skills.length} skills.`,
    });

    // 5. Matching job description (only if JD given)
    if (hasJd) {
      t0 = Date.now();
      this.updateStep('jd', { status: 'running', detail: 'Comparing against shared synonyms and stop-list...' });
      await waitVisualBeat(t0, 520);
      if (myToken !== this.runToken) return false;

      const kw = computeKeywordMatch(parsed.extractedData, jd);
      this.updateStep('jd', {
        status: 'done',
        detail: kw
          ? `Matched ${kw.matched.length} of ${kw.totalKeywords} JD concepts (${kw.matchPercent}%).`
          : 'No extractable skill keywords found in the pasted job description.',
      });
    }

    // 6. Preparing report
    t0 = Date.now();
    this.updateStep('prepare', { status: 'running', detail: 'Building score breakdown and top 5 fixes...' });
    await waitVisualBeat(t0, 580);
    if (myToken !== this.runToken) return false;

    const finalReport = evaluateUploadedResumeAts(parsed, {
      country,
      jobDescription: jd,
      fileSizeBytes: file.size,
    });
    this.report.set(finalReport);

    // Populate detected target position & skills for Step 2
    const detectedRole =
      parsed.extractedData.personal.targetRole.trim() ||
      parsed.extractedData.experience[0]?.role?.trim() ||
      '';
    const topSkills = parsed.extractedData.skills.slice(0, 6);
    const city = parsed.extractedData.personal.city.trim();
    const countryName = getCountryRule(country).name;
    if (detectedRole) {
      this.detectedPositions.set([
        {
          id: 'detected-primary',
          title: detectedRole,
          skills: topSkills,
          metaTags: [city, countryName].filter(Boolean),
        },
      ]);
      this.selectedPositionId.set('detected-primary');
    } else {
      this.detectedPositions.set([]);
      this.selectedPositionId.set(null);
    }

    // Ensure selected template is valid for country (Rirekisho only for JP)
    const validTemplates = getTemplatesForCountry(country);
    if (!validTemplates.some((t) => t.id === this.selectedTemplateId())) {
      this.selectTemplate(validTemplates[0].id);
    }

    this.updateStep('prepare', {
      status: 'done',
      detail: `Score ${finalReport.overallScore}/100 (${finalReport.label}) ready.`,
    });
    await waitVisualBeat(Date.now(), 480);

    this.analysisRunning.set(false);
    void this.loadOriginalPreviewsIfPdf(file);
    return true;
  }

  async loadOriginalPreviewsIfPdf(file?: File | null): Promise<void> {
    const target = file ?? this.selectedFile();
    if (!target || this.selectedFileType() !== 'pdf' || this.pdfPreviewUrls().length > 0) return;
    this.previewLoading.set(true);
    try {
      const bytes = new Uint8Array(await target.arrayBuffer());
      const urls = await renderPdfPagePreviewDataUrls(bytes, 5);
      this.pdfPreviewUrls.set(urls);
    } catch {
      // Ignore preview canvas errors on unusual PDFs; parsed text view still works
    } finally {
      this.previewLoading.set(false);
    }
  }
}
