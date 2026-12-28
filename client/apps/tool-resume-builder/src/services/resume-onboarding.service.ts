// apps/tool-resume-builder/src/services/resume-onboarding.service.ts
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import {
  CHECKER_COUNTRY_OPTIONS,
  MAX_RESUME_FILE_BYTES,
  analyzeResumeAts,
  buildOnboardingSubBars,
  evaluateUploadedResumeAts,
  getCountryRule,
  getOnboardingVerdictHeadline,
  getOnboardingVerdictStatus,
  getTemplatePalette,
  getTemplateSpec,
  getTemplatesForCountry,
  parseUploadedResumeWithDiagnostics,
  validateResumeFile,
  type AtsReport,
  type CountryCode,
  type OnboardingSubBar,
  type ParsedUploadResult,
  type ResumeAccentId,
  type ResumeCheckerReport,
  type ResumeTemplateId,
} from '@acklet/shared/resume';
import { ResumeStateService } from './resume-state.service';

export type OnboardingParseStage =
  | 'idle'
  | 'reading'
  | 'sections'
  | 'format'
  | 'done'
  | 'error';

export type { OnboardingSubBar };

export interface OnboardingPositionOption {
  id: string;
  title: string;
  skills: string[];
  metaTags: string[];
  isCustom?: boolean;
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

@Injectable({ providedIn: 'root' })
export class ResumeOnboardingService {
  private readonly state = inject(ResumeStateService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef, { optional: true });

  readonly currentPath = signal<string>(this.router.url);

  readonly countryOptions = CHECKER_COUNTRY_OPTIONS;

  // Country defaults to India per onboarding specification, synced to Resume Builder profile
  readonly country = signal<CountryCode>('IN');
  readonly uploadedFile = signal<File | null>(null);
  readonly parsedResult = signal<ParsedUploadResult | null>(null);
  readonly checkerReport = signal<ResumeCheckerReport | null>(null);
  readonly builderReport = signal<AtsReport | null>(null);

  readonly parseStage = signal<OnboardingParseStage>('idle');
  readonly parseError = signal<string | null>(null);

  readonly detectedPositions = signal<OnboardingPositionOption[]>([]);
  readonly selectedPositionId = signal<string | null>(null);
  readonly celebrationDone = signal<boolean>(false);

  private runToken = 0;

  readonly hasParsedResume = computed(() => this.parsedResult() !== null && this.checkerReport() !== null);

  readonly countryRule = computed(() => getCountryRule(this.country()));

  readonly availableTemplates = computed(() => getTemplatesForCountry(this.country()));

  readonly activeTemplate = computed(() => getTemplateSpec(this.state.templateId()));

  readonly activePalette = computed(() => getTemplatePalette(this.state.templateId()));

  readonly overallScore = computed<number>(() => {
    const checkerScore = this.checkerReport()?.overallScore;
    if (typeof checkerScore === 'number') return checkerScore;
    return this.builderReport()?.overallScore ?? 0;
  });

  readonly verdictHeadline = computed(() => getOnboardingVerdictHeadline(this.overallScore()));

  readonly verdictStatus = computed(() => getOnboardingVerdictStatus(this.overallScore()));

  readonly subBars = computed<OnboardingSubBar[]>(() =>
    buildOnboardingSubBars(this.checkerReport(), this.builderReport(), this.state.resumeData())
  );

  readonly selectedPosition = computed<OnboardingPositionOption | null>(() => {
    const id = this.selectedPositionId();
    return this.detectedPositions().find((p) => p.id === id) ?? null;
  });

  readonly parseStepLabel = computed<string>(() => {
    switch (this.parseStage()) {
      case 'reading':
        return 'Reading your resume';
      case 'sections':
        return 'Finding your sections';
      case 'format':
        return 'Checking the format';
      default:
        return '';
    }
  });

  readonly currentStepIndex = computed<number>(() => {
    const url = this.currentPath().split('?')[0].split('#')[0];
    if (url.endsWith('/start/editor')) return 6;
    if (url.endsWith('/start/celebrate')) return 5;
    if (url.endsWith('/start/template')) return 4;
    if (url.endsWith('/start/position')) return 3;
    if (url.endsWith('/start/score')) return 2;
    return 1;
  });

  constructor() {
    if (typeof window !== 'undefined' && window.localStorage?.getItem('acklet.resume-builder.v1')) {
      this.country.set(this.state.country());
    }
    const sub = this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.currentPath.set(e.urlAfterRedirects || e.url);
      });
    this.destroyRef?.onDestroy(() => sub.unsubscribe());
  }

  readonly progressPercent = computed<number>(() =>
    Math.round((this.currentStepIndex() / 6) * 100)
  );

  startUrl(step: '' | 'score' | 'position' | 'template' | 'celebrate' | 'editor' = ''): string {
    const screen = step ? (`start/${step}` as const) : ('start' as const);
    return this.state.buildScreenUrl(this.router, screen);
  }

  backUrlForCurrentStep(): string | null {
    switch (this.currentStepIndex()) {
      case 6:
        return this.startUrl('template');
      case 5:
        return this.startUrl('template');
      case 4:
        return this.startUrl('position');
      case 3:
        return this.startUrl('score');
      case 2:
        return this.startUrl('');
      default:
        return null;
    }
  }

  setCountry(code: CountryCode): void {
    this.country.set(code);
    this.state.setCountry(code);
    // Ensure current template remains valid for country (e.g. leaving Japan clears JP-only Rirekisho)
    const valid = getTemplatesForCountry(code);
    if (!valid.some((t) => t.id === this.state.templateId())) {
      this.state.setTemplate(valid[0].id);
    }
  }

  selectTemplate(id: ResumeTemplateId): void {
    this.state.setTemplate(id);
    const palette = getTemplatePalette(id);
    if (!palette.some((p) => p.id === this.state.accentId())) {
      this.state.setAccent(palette[0].id);
    }
  }

  selectAccent(id: ResumeAccentId): void {
    this.state.setAccent(id);
  }

  selectPosition(id: string): void {
    this.selectedPositionId.set(id);
    const opt = this.detectedPositions().find((p) => p.id === id);
    if (opt) {
      this.state.updatePersonal('targetRole', opt.title);
    }
  }

  addCustomPosition(rawTitle: string): boolean {
    const title = rawTitle.trim();
    if (!title) return false;
    const id = `custom-${Date.now().toString(36)}`;
    const skills = this.state.resumeData().skills.slice(0, 5);
    const newOpt: OnboardingPositionOption = {
      id,
      title,
      skills,
      metaTags: [this.countryRule().name],
      isCustom: true,
    };
    this.detectedPositions.update((list) => [...list, newOpt]);
    this.selectPosition(id);
    return true;
  }

  resetUpload(): void {
    this.runToken++;
    this.uploadedFile.set(null);
    this.parsedResult.set(null);
    this.checkerReport.set(null);
    this.builderReport.set(null);
    this.parseStage.set('idle');
    this.parseError.set(null);
  }

  async runUploadAndParse(file: File): Promise<boolean> {
    this.parseError.set(null);

    const check = validateResumeFile(file, MAX_RESUME_FILE_BYTES);
    if (!check.valid) {
      this.parseError.set(check.message);
      this.parseStage.set('error');
      return false;
    }

    const token = ++this.runToken;
    this.uploadedFile.set(file);
    this.parsedResult.set(null);
    this.checkerReport.set(null);
    this.builderReport.set(null);

    // Stage 1: Reading your resume (real file read + PDF/DOCX extraction)
    this.parseStage.set('reading');
    await nextPaint();
    let parsed: ParsedUploadResult;
    try {
      parsed = await parseUploadedResumeWithDiagnostics(file, {
        maxBytes: MAX_RESUME_FILE_BYTES,
      });
    } catch (err: unknown) {
      if (token !== this.runToken) return false;
      this.parseStage.set('error');
      this.parseError.set(
        err instanceof Error && err.message
          ? err.message
          : 'Could not read this file. Upload a valid PDF or DOCX resume.'
      );
      return false;
    }
    if (token !== this.runToken) return false;

    if (parsed.diagnostics?.isScannedPdf) {
      this.parseStage.set('error');
      this.parseError.set(
        'This PDF looks scanned (no selectable text layer). Upload a text-based PDF or DOCX.'
      );
      return false;
    }

    // Stage 2: Finding your sections (real structured extraction + role/skill discovery)
    this.parseStage.set('sections');
    await nextPaint();
    if (token !== this.runToken) return false;

    this.parsedResult.set(parsed);
    const activeCountry = this.country();
    this.state.setCountry(activeCountry);
    this.state.importParsedResume(parsed.extractedData);

    const detectedRole =
      parsed.extractedData.personal.targetRole.trim() ||
      parsed.extractedData.experience[0]?.role?.trim() ||
      '';
    const topSkills = parsed.extractedData.skills.slice(0, 6);
    const city = parsed.extractedData.personal.city.trim();

    if (detectedRole) {
      const opt: OnboardingPositionOption = {
        id: 'detected-primary',
        title: detectedRole,
        skills: topSkills,
        metaTags: [city, getCountryRule(activeCountry).name].filter(Boolean),
      };
      this.detectedPositions.set([opt]);
      this.selectedPositionId.set(opt.id);
      this.state.updatePersonal('targetRole', opt.title);
    } else {
      this.detectedPositions.set([]);
      this.selectedPositionId.set(null);
    }

    // Stage 3: Checking the format (real ATS scoring using the exact shared rubric)
    this.parseStage.set('format');
    await nextPaint();
    if (token !== this.runToken) return false;

    const checker = evaluateUploadedResumeAts(parsed, {
      country: activeCountry,
      jobDescription: this.state.jobDescription(),
      fileSizeBytes: file.size,
    });
    const builder = analyzeResumeAts(parsed.extractedData, this.state.jobDescription(), {
      country: activeCountry,
      careerStage: this.state.careerStage(),
      experienceTenure: this.state.experienceTenure(),
      templateId: this.state.templateId(),
      accentId: this.state.accentId(),
      pageSize: this.state.pageSize(),
      sectionOrder: this.state.effectiveSectionOrder(),
    });

    this.checkerReport.set(checker);
    this.builderReport.set(builder);
    this.parseStage.set('done');
    return true;
  }
}
