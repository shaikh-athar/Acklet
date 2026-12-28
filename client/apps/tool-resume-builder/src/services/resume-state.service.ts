// apps/tool-resume-builder/src/services/resume-state.service.ts
import { DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import type { Router } from '@angular/router';
import type {
  BulletSuggestion,
  CareerStage,
  CertificationEntry,
  CountryCode,
  CoverLetterDraft,
  EducationEntry,
  ExperienceEntry,
  ExperienceTenure,
  PersonalInfo,
  ProjectEntry,
  ResumeAccentId,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateId,
  ResumeVersion,
  RirekishoFields,
  TailoringChangeItem,
  TailoringResult,
  VersionStatus,
  WizardStepId,
} from '../models/resume.models';
import {
  COUNTRY_RULES,
  RESUME_BUILDER_HANDOFF_KEY,
  type ResumeBuilderHandoffPayload,
  getCountryRule,
  getLengthGuidanceMessage,
  getRecommendedMaxPages,
} from '../config/country-rules.config';
import {
  createEmptyResumeData,
  getAccentSpec,
  getTemplateSpec,
} from '../config/templates.config';
import {
  getCareerStageSectionOrder,
  getEstimatedMinutesLeft,
  getFlowStepIds,
  isEducationRequired,
  isProjectsDefaultShown,
} from '../config/wizard-steps.config';
import { analyzeResumeAts } from '../utils/ats-analyzer.util';
import { validateTailoredAgainstProfile } from '../utils/tailor.util';
import {
  sanitizeSkillsList,
  validateResumeData,
  validateStepFields,
} from '../utils/validation.util';

const STORAGE_KEY = 'acklet.resume-builder.v1';

export interface PersistedWorkspace {
  activeVersionId: string;
  versions: ResumeVersion[];
}

export interface WorkspaceMergeResult {
  merged: PersistedWorkspace;
  sameVersionConflict: boolean;
  externalUpdatesApplied: boolean;
}

/**
 * Merges a local workspace with an external workspace from another browser tab:
 * - Non-conflicting edits to other versions and newly added versions are preserved.
 * - Concurrent edits to the same active version flag `sameVersionConflict` without silently clobbering external data.
 */
export function mergePersistedWorkspaces(
  local: PersistedWorkspace,
  external: PersistedWorkspace | null,
  options: {
    activeVersionId: string;
    dirtyVersionIds: ReadonlySet<string>;
    deletedVersionIds: ReadonlySet<string>;
    lastSyncedSnapshots: ReadonlyMap<string, string>;
  }
): WorkspaceMergeResult {
  if (!external || !Array.isArray(external.versions) || external.versions.length === 0) {
    return { merged: local, sameVersionConflict: false, externalUpdatesApplied: false };
  }

  const localById = new Map(local.versions.map((v) => [v.id, v]));
  const externalById = new Map(external.versions.map((v) => [v.id, v]));
  const mergedVersions: ResumeVersion[] = [];
  let sameVersionConflict = false;
  let externalUpdatesApplied = false;

  for (const localVer of local.versions) {
    const extVer = externalById.get(localVer.id);
    if (!extVer) {
      mergedVersions.push(localVer);
      continue;
    }

    const lastSnap = options.lastSyncedSnapshots.get(localVer.id);
    const extSnap = JSON.stringify(extVer);
    const externalChanged = lastSnap !== undefined ? extSnap !== lastSnap : extVer.updatedAt > localVer.updatedAt;

    if (!externalChanged) {
      mergedVersions.push(localVer);
      continue;
    }

    const isDirty = options.dirtyVersionIds.has(localVer.id);
    if (!isDirty) {
      mergedVersions.push(extVer);
      externalUpdatesApplied = true;
    } else if (localVer.id === options.activeVersionId) {
      sameVersionConflict = true;
      // Preserve external copy in storage until the user explicitly chooses Keep vs Reload
      mergedVersions.push(extVer);
    } else {
      const winner = extVer.updatedAt > localVer.updatedAt ? extVer : localVer;
      if (winner === extVer) externalUpdatesApplied = true;
      mergedVersions.push(winner);
    }
  }

  for (const extVer of external.versions) {
    if (!localById.has(extVer.id) && !options.deletedVersionIds.has(extVer.id)) {
      mergedVersions.push(extVer);
      externalUpdatesApplied = true;
    }
  }

  return {
    merged: {
      activeVersionId: local.activeVersionId,
      versions: mergedVersions,
    },
    sameVersionConflict,
    externalUpdatesApplied,
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createVersion(
  name: string,
  data: ResumeData,
  templateId: ResumeTemplateId = 'classic',
  accentId: ResumeAccentId = 'charcoal',
  jobDescription = '',
  careerStage: CareerStage = 'experienced',
  country: CountryCode = 'US'
): ResumeVersion {
  const rule = getCountryRule(country);
  return {
    id: makeId('ver'),
    name: name.trim() || 'Default Resume',
    status: 'Draft',
    updatedAt: new Date().toISOString(),
    careerStage,
    country,
    experienceTenure: 'under-10',
    photoDataUrl: '',
    includeProjects: isProjectsDefaultShown(careerStage),
    showFullUrls: false,
    skippedSteps: [],
    currentStepId: 'about',
    templateId,
    accentId,
    pageSize: rule.defaultPageSize,
    jobDescription,
    tailoring: null,
    coverLetter: null,
    data: structuredClone(data),
  };
}

function moveItem<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) return list;
  const copy = [...list];
  const [item] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, item);
  return copy;
}

@Injectable({ providedIn: 'root' })
export class ResumeStateService {
  private readonly destroyRef = inject(DestroyRef, { optional: true });
  private readonly defaultVersion = createVersion('Default Resume', createEmptyResumeData());

  readonly versions = signal<ResumeVersion[]>([this.defaultVersion]);
  readonly activeVersionId = signal<string>(this.defaultVersion.id);
  readonly lastSavedAt = signal<string | null>(null);
  readonly dismissedSuggestionIds = signal<Set<string>>(new Set());
  readonly storageConflictNotice = signal<string | null>(null);

  private readonly dirtyVersionIds = new Set<string>();
  private readonly deletedVersionIds = new Set<string>();
  private readonly lastSyncedSnapshots = new Map<string, string>();
  private suppressNextSave = false;

  readonly activeVersion = computed<ResumeVersion>(() => {
    const id = this.activeVersionId();
    return this.versions().find((v) => v.id === id) ?? this.versions()[0];
  });

  readonly resumeData = computed<ResumeData>(() => this.activeVersion().data);
  readonly careerStage = computed<CareerStage>(() => this.activeVersion().careerStage);
  readonly country = computed<CountryCode>(() => this.activeVersion().country);
  readonly experienceTenure = computed<ExperienceTenure>(
    () => this.activeVersion().experienceTenure
  );
  readonly photoDataUrl = computed<string>(() => this.activeVersion().photoDataUrl);
  readonly includeProjects = computed<boolean>(() => this.activeVersion().includeProjects);
  readonly showFullUrls = computed<boolean>(() => Boolean(this.activeVersion().showFullUrls));
  readonly versionStatus = computed<VersionStatus>(() => this.activeVersion().status ?? 'Draft');
  readonly tailoringResult = computed<TailoringResult | null>(() => this.activeVersion().tailoring ?? null);
  readonly coverLetterDraft = computed<CoverLetterDraft | null>(() => this.activeVersion().coverLetter ?? null);
  readonly coverLetterList = computed<CoverLetterDraft[]>(() => {
    const v = this.activeVersion();
    if (v.coverLetters && v.coverLetters.length > 0) return v.coverLetters;
    return v.coverLetter ? [v.coverLetter] : [];
  });
  readonly skippedSteps = computed<WizardStepId[]>(() => this.activeVersion().skippedSteps);

  readonly countryRule = computed(() => getCountryRule(this.country()));
  readonly flowSteps = computed<WizardStepId[]>(() =>
    getFlowStepIds(this.careerStage(), this.country())
  );
  readonly currentStepId = computed<WizardStepId>(() => {
    const steps = this.flowSteps();
    const cur = this.activeVersion().currentStepId;
    return steps.includes(cur) ? cur : steps[0];
  });
  readonly currentStepIndex = computed<number>(() =>
    Math.max(0, this.flowSteps().indexOf(this.currentStepId()))
  );
  readonly estimatedMinutesLeft = computed<number>(() =>
    getEstimatedMinutesLeft(this.flowSteps(), this.currentStepId())
  );

  readonly templateId = computed<ResumeTemplateId>(() => this.activeVersion().templateId);
  readonly pendingImportFile = signal<File | null>(null);
  readonly importPanelRequested = signal<boolean>(false);
  readonly accentId = computed<ResumeAccentId>(() => this.activeVersion().accentId);
  readonly pageSize = computed<ResumePageSize>(() => this.activeVersion().pageSize);
  readonly jobDescription = computed<string>(() => this.activeVersion().jobDescription);

  readonly templateSpec = computed(() => getTemplateSpec(this.templateId()));
  readonly accentSpec = computed(() => getAccentSpec(this.accentId()));

  readonly effectiveSectionOrder = computed<ResumeSectionKey[]>(() =>
    getCareerStageSectionOrder(this.careerStage(), this.templateSpec().sectionOrder)
  );

  readonly recommendedMaxPages = computed<number>(() =>
    getRecommendedMaxPages(
      this.country(),
      this.careerStage(),
      this.experienceTenure()
    )
  );

  readonly lengthGuidanceMessage = computed<string>(() =>
    getLengthGuidanceMessage(this.country(), this.careerStage(), this.experienceTenure())
  );

  readonly validationIssues = computed(() =>
    validateResumeData(this.resumeData(), this.country(), this.careerStage())
  );

  readonly isValidForExport = computed(
    () =>
      this.resumeData().personal.fullName.trim().length > 0 &&
      this.resumeData().personal.email.trim().length > 0 &&
      this.validationIssues().length === 0
  );

  readonly atsReport = computed(() => {
    const report = analyzeResumeAts(this.resumeData(), this.jobDescription(), {
      country: this.country(),
      careerStage: this.careerStage(),
      experienceTenure: this.experienceTenure(),
      templateId: this.templateId(),
      accentId: this.accentId(),
      pageSize: this.pageSize(),
      sectionOrder: this.effectiveSectionOrder(),
      showFullUrls: this.showFullUrls(),
      photoDataUrl: this.photoDataUrl(),
    });
    const dismissed = this.dismissedSuggestionIds();
    if (dismissed.size === 0) return report;
    return {
      ...report,
      bulletSuggestions: report.bulletSuggestions.filter((s) => !dismissed.has(s.id)),
    };
  });

  private initialized = false;

  constructor() {
    this.loadFromStorage();
    if (this.lastSyncedSnapshots.size === 0) {
      for (const v of this.versions()) {
        this.lastSyncedSnapshots.set(v.id, this.snapshotVersion(v));
      }
    }
    this.initialized = true;

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const onStorage = (event: StorageEvent) => {
        if (event.key === STORAGE_KEY) {
          this.handleExternalStorageEvent();
        }
      };
      window.addEventListener('storage', onStorage);
      this.destroyRef?.onDestroy(() => window.removeEventListener('storage', onStorage));
    }

    effect(() => {
      const payload: PersistedWorkspace = {
        activeVersionId: this.activeVersionId(),
        versions: this.versions(),
      };
      if (!this.initialized) return;
      this.saveToStorage(payload);
    });
  }

  buildScreenUrl(
    router: Router,
    screen:
      | ''
      | 'templates'
      | 'input'
      | 'output'
      | 'cover-letter'
      | 'cover-letter/new'
      | 'cover-letter/result'
      | 'start'
      | 'start/score'
      | 'start/position'
      | 'start/template'
      | 'start/celebrate'
      | 'start/editor'
  ): string {
    const current = router.url.split('?')[0].split('#')[0];
    if (current.startsWith('/tools/resume-builder')) {
      return screen ? `/tools/resume-builder/${screen}` : '/tools/resume-builder';
    }
    if (current.startsWith('/resume-builder')) {
      return screen ? `/resume-builder/${screen}` : '/resume-builder';
    }
    return screen ? `/${screen}` : '/';
  }

  queueDroppedImportFile(file: File): void {
    this.pendingImportFile.set(file);
    this.importPanelRequested.set(true);
  }

  consumePendingImportFile(): File | null {
    const file = this.pendingImportFile();
    if (file) {
      this.pendingImportFile.set(null);
    }
    return file;
  }

  consumeImportPanelRequest(): boolean {
    const requested = this.importPanelRequested();
    if (requested) {
      this.importPanelRequested.set(false);
    }
    return requested;
  }

  // ── Wizard step navigation & state
  setCurrentStep(stepId: WizardStepId): void {
    this.patchActiveVersion((v) => ({ ...v, currentStepId: stepId }));
  }

  setCareerStage(careerStage: CareerStage): void {
    this.patchActiveVersion((v) => ({
      ...v,
      careerStage,
      includeProjects:
        isProjectsDefaultShown(careerStage) || v.data.projects.length > 0 ? true : v.includeProjects,
      experienceTenure:
        careerStage === 'experienced' ? v.experienceTenure : 'under-10',
    }));
  }

  setCountry(country: CountryCode): void {
    const rule = getCountryRule(country);
    this.patchActiveVersion((v) => ({
      ...v,
      country,
      pageSize: rule.defaultPageSize,
    }));
  }

  setExperienceTenure(experienceTenure: ExperienceTenure): void {
    this.patchActiveVersion((v) => ({ ...v, experienceTenure }));
  }

  setPhotoDataUrl(photoDataUrl: string): void {
    this.patchActiveVersion((v) => ({ ...v, photoDataUrl }));
  }

  setIncludeProjects(includeProjects: boolean): void {
    this.patchActiveVersion((v) => {
      const skipped = includeProjects
        ? v.skippedSteps.filter((s) => s !== 'projects')
        : v.skippedSteps;
      return { ...v, includeProjects, skippedSteps: skipped };
    });
  }

  setShowFullUrls(showFullUrls: boolean): void {
    this.patchActiveVersion((v) => ({ ...v, showFullUrls }));
  }

  markStepSkipped(stepId: WizardStepId, skipped: boolean): void {
    this.patchActiveVersion((v) => {
      const set = new Set<WizardStepId>(v.skippedSteps);
      if (skipped) set.add(stepId);
      else set.delete(stepId);
      return { ...v, skippedSteps: [...set] };
    });
  }

  validateStep(stepId: WizardStepId): Record<string, string> {
    return validateStepFields(
      stepId,
      this.resumeData(),
      this.country(),
      this.careerStage(),
      this.skippedSteps()
    );
  }

  isStepCompleted(stepId: WizardStepId): boolean {
    const d = this.resumeData();
    switch (stepId) {
      case 'about':
        return Boolean(d.personal.targetRole.trim());
      case 'personal':
        return Object.keys(this.validateStep('personal')).length === 0 && Boolean(d.personal.fullName.trim());
      case 'photo':
        return Boolean(this.photoDataUrl());
      case 'summary':
        return Boolean(d.summary.trim());
      case 'experience':
        return d.experience.length > 0 && Object.keys(this.validateStep('experience')).length === 0;
      case 'education':
        return d.education.length > 0 && Object.keys(this.validateStep('education')).length === 0;
      case 'skills':
        return d.skills.length > 0;
      case 'projects':
        return d.projects.length > 0 && Object.keys(this.validateStep('projects')).length === 0;
      case 'certifications':
        return d.certifications.length > 0 && Object.keys(this.validateStep('certifications')).length === 0;
      case 'review':
      case 'preview':
        return this.isValidForExport();
    }
  }

  isStepSkipped(stepId: WizardStepId): boolean {
    if (stepId === 'photo' && this.countryRule().photo.visibility === 'hidden') return true;
    if (stepId === 'education' && isEducationRequired(this.careerStage())) return false;
    return this.skippedSteps().includes(stepId) && !this.isStepCompleted(stepId);
  }

  // ── Version management (multiple role versions from one profile)
  selectVersion(id: string): void {
    if (this.versions().some((v) => v.id === id)) {
      this.activeVersionId.set(id);
      this.dismissedSuggestionIds.set(new Set());
    }
  }

  duplicateActiveVersion(name: string): void {
    const src = this.activeVersion();
    const copy = createVersion(
      name || `${src.name} (Copy)`,
      src.data,
      src.templateId,
      src.accentId,
      src.jobDescription,
      src.careerStage,
      src.country
    );
    copy.experienceTenure = src.experienceTenure;
    copy.photoDataUrl = src.photoDataUrl;
    copy.includeProjects = src.includeProjects;
    copy.skippedSteps = [...src.skippedSteps];
    copy.currentStepId = src.currentStepId;
    copy.pageSize = src.pageSize;
    copy.status = 'Draft';
    copy.tailoring = src.tailoring ? structuredClone(src.tailoring) : null;
    copy.coverLetter = src.coverLetter ? structuredClone(src.coverLetter) : null;
    this.dirtyVersionIds.add(copy.id);
    this.versions.update((list) => [...list, copy]);
    this.activeVersionId.set(copy.id);
    this.dismissedSuggestionIds.set(new Set());
  }

  setVersionStatus(status: VersionStatus): void {
    this.patchActiveVersion((v) => ({ ...v, status }));
  }

  renameActiveVersion(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.patchActiveVersion((v) => ({ ...v, name: trimmed }));
  }

  deleteVersion(id: string): void {
    if (this.versions().length <= 1) return;
    this.deletedVersionIds.add(id);
    this.dirtyVersionIds.delete(id);
    const remaining = this.versions().filter((v) => v.id !== id);
    this.versions.set(remaining);
    if (this.activeVersionId() === id) {
      this.activeVersionId.set(remaining[0].id);
    }
  }

  resetActiveDraft(): void {
    this.patchActiveVersion((v) => ({
      ...v,
      photoDataUrl: '',
      skippedSteps: [],
      currentStepId: 'about',
      includeProjects: isProjectsDefaultShown(v.careerStage),
      data: createEmptyResumeData(),
      jobDescription: '',
      tailoring: null,
      coverLetter: null,
      coverLetters: [],
    }));
    this.dismissedSuggestionIds.set(new Set());
  }

  importParsedResume(parsed: ResumeData): void {
    this.patchActiveVersion((v) => ({
      ...v,
      data: structuredClone(parsed),
      includeProjects: parsed.projects.length > 0 || v.includeProjects,
      skippedSteps: [],
      tailoring: null,
    }));
    this.dismissedSuggestionIds.set(new Set());
  }

  setTailoringResult(tailoring: TailoringResult | null): void {
    this.patchActiveVersion((v) => ({ ...v, tailoring }));
  }

  applyTailoredResume(tailoring: TailoringResult): void {
    if (!tailoring.validation.valid) return;
    this.patchActiveVersion((v) => ({
      ...v,
      data: structuredClone(tailoring.tailoredData),
      tailoring,
      jobDescription: tailoring.sourceJobDescription || v.jobDescription,
    }));
  }

  acceptTailoringChange(change: TailoringChangeItem): boolean {
    const t = this.tailoringResult();
    if (!t || !t.validation.valid) return false;
    const current = structuredClone(this.resumeData());

    if (change.section === 'Skills') {
      current.skills = structuredClone(t.tailoredData.skills);
    } else if (change.section === 'Experience') {
      const targetExp = current.experience.find((e) =>
        change.id.startsWith(`exp-${e.id}-`)
      );
      const sourceExp = targetExp
        ? t.tailoredData.experience.find((e) => e.id === targetExp.id)
        : undefined;
      if (targetExp && sourceExp) {
        if (change.id.endsWith('-order')) {
          targetExp.bullets = structuredClone(sourceExp.bullets);
        } else {
          const idx = targetExp.bullets.findIndex(
            (b) => b.replace(/^[•\-\s]+/, '').trim() === change.beforeText.trim()
          );
          if (idx !== -1) {
            targetExp.bullets[idx] = change.afterText;
          }
        }
      }
    }

    const check = validateTailoredAgainstProfile(this.resumeData(), current);
    if (!check.valid) return false;

    const remaining = t.changeLog.filter((c) => c.id !== change.id);
    this.patchActiveVersion((v) => ({
      ...v,
      data: current,
      tailoring: { ...t, changeLog: remaining },
    }));
    return true;
  }

  rejectTailoringChange(changeId: string): void {
    const t = this.tailoringResult();
    if (!t) return;
    this.patchActiveVersion((v) => ({
      ...v,
      tailoring: { ...t, changeLog: t.changeLog.filter((c) => c.id !== changeId) },
    }));
  }

  setCoverLetterDraft(coverLetter: CoverLetterDraft | null): void {
    this.patchActiveVersion((v) => {
      if (!coverLetter) {
        return { ...v, coverLetter: null };
      }
      const existing = v.coverLetters && v.coverLetters.length > 0
        ? v.coverLetters
        : v.coverLetter
          ? [v.coverLetter]
          : [];
      const others = existing.filter((item) => item.id !== coverLetter.id);
      const company = coverLetter.answers.companyName.trim() || 'Draft';
      const role = coverLetter.answers.roleTitle.trim() || 'Role';
      const toneLabel = coverLetter.answers.tone === 'warm' ? 'Warm' : 'Formal';
      const baseLabel = `${company} · ${role}`;

      const takenLabels = new Set(others.map((item) => this.resolveCoverLetterLabel(item)));
      let resolvedLabel = `${baseLabel} (${toneLabel})`;
      if (takenLabels.has(resolvedLabel) || others.some((item) => this.resolveCoverLetterLabel(item).startsWith(baseLabel))) {
        let rev = existing.filter((item) => {
          const c = item.answers.companyName.trim() || 'Draft';
          const r = item.answers.roleTitle.trim() || 'Role';
          return `${c} · ${r}` === baseLabel;
        }).length + 1;
        resolvedLabel = `${baseLabel} · v${rev} (${toneLabel})`;
        while (takenLabels.has(resolvedLabel)) {
          rev += 1;
          resolvedLabel = `${baseLabel} · v${rev} (${toneLabel})`;
        }
      }

      const stamped: CoverLetterDraft = {
        ...coverLetter,
        label: coverLetter.label && !takenLabels.has(coverLetter.label) ? coverLetter.label : resolvedLabel,
      };
      const nextList = [stamped, ...others].slice(0, 15);
      return {
        ...v,
        coverLetter: stamped,
        coverLetters: nextList,
      };
    });
  }

  private resolveCoverLetterLabel(draft: CoverLetterDraft): string {
    if (draft.label?.trim()) return draft.label.trim();
    const company = draft.answers.companyName.trim() || 'Draft';
    const role = draft.answers.roleTitle.trim() || 'Role';
    const toneLabel = draft.answers.tone === 'warm' ? 'Warm' : 'Formal';
    return `${company} · ${role} (${toneLabel})`;
  }

  deleteCoverLetterDraft(id: string): void {
    this.patchActiveVersion((v) => {
      const existing = v.coverLetters ?? (v.coverLetter ? [v.coverLetter] : []);
      const remaining = existing.filter((c) => c.id !== id);
      const nextActive = v.coverLetter?.id === id ? (remaining[0] ?? null) : v.coverLetter;
      return {
        ...v,
        coverLetter: nextActive,
        coverLetters: remaining,
      };
    });
  }

  selectCoverLetterDraft(id: string): void {
    this.patchActiveVersion((v) => {
      const list = v.coverLetters ?? (v.coverLetter ? [v.coverLetter] : []);
      const found = list.find((c) => c.id === id);
      return found ? { ...v, coverLetter: found } : v;
    });
  }

  replaceCoverLetterPlaceholder(placeholderToken: string, replacementValue: string): void {
    const cleanVal = replacementValue.trim();
    if (!cleanVal) return;
    this.patchActiveVersion((v) => {
      const active = v.coverLetter;
      if (!active) return v;
      const updatedParagraphs = active.paragraphs.map((p) =>
        p.split(placeholderToken).join(cleanVal)
      );
      const remainingPlaceholders = active.placeholdersUsed.filter((t) =>
        updatedParagraphs.some((p) => p.includes(t))
      );
      const updated: CoverLetterDraft = {
        ...active,
        paragraphs: updatedParagraphs,
        placeholdersUsed: remainingPlaceholders,
      };
      const existing = v.coverLetters ?? [active];
      return {
        ...v,
        coverLetter: updated,
        coverLetters: existing.map((item) => (item.id === updated.id ? updated : item)),
      };
    });
  }

  setCoverLetterDecision(accepted: boolean): void {
    this.patchActiveVersion((v) => ({
      ...v,
      coverLetter: v.coverLetter ? { ...v.coverLetter, accepted } : null,
    }));
  }

  setCoverLetterParagraphDecision(index: number, accepted: boolean): void {
    this.patchActiveVersion((v) => {
      if (!v.coverLetter) return v;
      const decisions = { ...(v.coverLetter.paragraphDecisions ?? {}), [index]: accepted };
      return {
        ...v,
        coverLetter: { ...v.coverLetter, paragraphDecisions: decisions },
      };
    });
  }

  updateRirekisho(patch: Partial<RirekishoFields>): void {
    this.updateData((d) => ({
      ...d,
      rirekisho: {
        furiganaName: d.rirekisho?.furiganaName ?? '',
        nearestStation: d.rirekisho?.nearestStation ?? '',
        commuteTime: d.rirekisho?.commuteTime ?? '',
        motivation: d.rirekisho?.motivation ?? '',
        ...patch,
      },
    }));
  }

  // ── Appearance & metadata
  setTemplate(templateId: ResumeTemplateId): void {
    this.patchActiveVersion((v) => ({ ...v, templateId }));
  }

  setAccent(accentId: ResumeAccentId): void {
    this.patchActiveVersion((v) => ({ ...v, accentId }));
  }

  setPageSize(pageSize: ResumePageSize): void {
    this.patchActiveVersion((v) => ({ ...v, pageSize }));
  }

  setJobDescription(jobDescription: string): void {
    this.patchActiveVersion((v) => ({ ...v, jobDescription }));
  }

  // ── Personal & Summary
  updatePersonal<K extends keyof PersonalInfo>(field: K, value: PersonalInfo[K]): void {
    this.updateData((d) => ({
      ...d,
      personal: { ...d.personal, [field]: value },
    }));
  }

  updateSummary(summary: string): void {
    this.updateData((d) => ({ ...d, summary }));
  }

  // ── Experience
  addExperience(): string {
    const entry: ExperienceEntry = {
      id: makeId('exp'),
      role: '',
      company: '',
      location: '',
      startDate: '',
      endDate: '',
      isCurrent: false,
      bullets: [''],
    };
    this.patchActiveVersion((v) => ({
      ...v,
      skippedSteps: v.skippedSteps.filter((s) => s !== 'experience'),
      data: { ...v.data, experience: [...v.data.experience, entry] },
    }));
    return entry.id;
  }

  updateExperience(id: string, patch: Partial<ExperienceEntry>): void {
    this.updateData((d) => ({
      ...d,
      experience: d.experience.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }

  removeExperience(id: string): void {
    this.updateData((d) => ({
      ...d,
      experience: d.experience.filter((item) => item.id !== id),
    }));
  }

  moveExperience(index: number, direction: -1 | 1): void {
    this.updateData((d) => ({
      ...d,
      experience: moveItem(d.experience, index, index + direction),
    }));
  }

  // ── Education
  addEducation(): string {
    const entry: EducationEntry = {
      id: makeId('edu'),
      degree: '',
      school: '',
      location: '',
      startDate: '',
      endDate: '',
      isCurrent: false,
      gpa: '',
      gpaOutOf: '',
      details: '',
    };
    this.patchActiveVersion((v) => ({
      ...v,
      skippedSteps: v.skippedSteps.filter((s) => s !== 'education'),
      data: { ...v.data, education: [...v.data.education, entry] },
    }));
    return entry.id;
  }

  updateEducation(id: string, patch: Partial<EducationEntry>): void {
    this.updateData((d) => ({
      ...d,
      education: d.education.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }

  removeEducation(id: string): void {
    this.updateData((d) => ({
      ...d,
      education: d.education.filter((item) => item.id !== id),
    }));
  }

  moveEducation(index: number, direction: -1 | 1): void {
    this.updateData((d) => ({
      ...d,
      education: moveItem(d.education, index, index + direction),
    }));
  }

  // ── Skills
  addSkillsFromText(raw: string): number {
    return this.addSkillsValidated(raw).added;
  }

  addSkillsValidated(raw: string): {
    added: number;
    removedStray: string[];
    unknownSkills: string[];
  } {
    const parts = raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) {
      return { added: 0, removedStray: [], unknownSkills: [] };
    }

    const audit = sanitizeSkillsList(parts);
    let added = 0;
    const addedUnknown: string[] = [];

    if (audit.cleaned.length > 0) {
      this.patchActiveVersion((v) => {
        const existingLower = new Set(v.data.skills.map((s) => s.toLowerCase()));
        const next = [...v.data.skills];
        for (const skill of audit.cleaned) {
          if (!existingLower.has(skill.toLowerCase())) {
            existingLower.add(skill.toLowerCase());
            next.push(skill);
            added++;
            if (audit.unknownSkills.includes(skill)) {
              addedUnknown.push(skill);
            }
          }
        }
        return {
          ...v,
          skippedSteps: v.skippedSteps.filter((s) => s !== 'skills'),
          data: { ...v.data, skills: next },
        };
      });
    }

    return {
      added,
      removedStray: audit.removedStray,
      unknownSkills: addedUnknown,
    };
  }

  removeSkill(skill: string): void {
    this.updateData((d) => ({
      ...d,
      skills: d.skills.filter((s) => s !== skill),
    }));
  }

  moveSkill(index: number, direction: -1 | 1): void {
    this.updateData((d) => ({
      ...d,
      skills: moveItem(d.skills, index, index + direction),
    }));
  }

  // ── Projects
  addProject(): string {
    const entry: ProjectEntry = {
      id: makeId('proj'),
      name: '',
      techStack: '',
      link: '',
      startDate: '',
      endDate: '',
      isCurrent: false,
      bullets: [''],
    };
    this.patchActiveVersion((v) => ({
      ...v,
      includeProjects: true,
      skippedSteps: v.skippedSteps.filter((s) => s !== 'projects'),
      data: { ...v.data, projects: [...v.data.projects, entry] },
    }));
    return entry.id;
  }

  updateProject(id: string, patch: Partial<ProjectEntry>): void {
    this.updateData((d) => ({
      ...d,
      projects: d.projects.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  }

  removeProject(id: string): void {
    this.updateData((d) => ({
      ...d,
      projects: d.projects.filter((item) => item.id !== id),
    }));
  }

  moveProject(index: number, direction: -1 | 1): void {
    this.updateData((d) => ({
      ...d,
      projects: moveItem(d.projects, index, index + direction),
    }));
  }

  // ── Certifications
  addCertification(): string {
    const entry: CertificationEntry = {
      id: makeId('cert'),
      name: '',
      issuer: '',
      issueDate: '',
      credentialId: '',
      credentialUrl: '',
    };
    this.patchActiveVersion((v) => ({
      ...v,
      skippedSteps: v.skippedSteps.filter((s) => s !== 'certifications'),
      data: { ...v.data, certifications: [...v.data.certifications, entry] },
    }));
    return entry.id;
  }

  updateCertification(id: string, patch: Partial<CertificationEntry>): void {
    this.updateData((d) => ({
      ...d,
      certifications: d.certifications.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  }

  removeCertification(id: string): void {
    this.updateData((d) => ({
      ...d,
      certifications: d.certifications.filter((item) => item.id !== id),
    }));
  }

  moveCertification(index: number, direction: -1 | 1): void {
    this.updateData((d) => ({
      ...d,
      certifications: moveItem(d.certifications, index, index + direction),
    }));
  }

  // ── Bullet improver accept / reject
  acceptBulletSuggestion(suggestion: BulletSuggestion): void {
    if (suggestion.entryType === 'experience') {
      this.updateData((d) => ({
        ...d,
        experience: d.experience.map((exp) => {
          if (exp.id !== suggestion.entryId) return exp;
          const bullets = [...exp.bullets];
          bullets[suggestion.bulletIndex] = suggestion.suggested;
          return { ...exp, bullets };
        }),
      }));
    } else {
      this.updateData((d) => ({
        ...d,
        projects: d.projects.map((proj) => {
          if (proj.id !== suggestion.entryId) return proj;
          const bullets = [...proj.bullets];
          bullets[suggestion.bulletIndex] = suggestion.suggested;
          return { ...proj, bullets };
        }),
      }));
    }
    this.dismissBulletSuggestion(suggestion.id);
  }

  dismissBulletSuggestion(id: string): void {
    this.dismissedSuggestionIds.update((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }

  reloadFromExternalStorage(): void {
    this.dirtyVersionIds.clear();
    this.deletedVersionIds.clear();
    this.storageConflictNotice.set(null);
    this.suppressNextSave = true;
    this.loadFromStorage();
  }

  keepLocalEditsAndOverwriteStorage(): void {
    this.storageConflictNotice.set(null);
    if (typeof window === 'undefined' || !window.localStorage) return;
    const rawPayload: PersistedWorkspace = {
      activeVersionId: this.activeVersionId(),
      versions: this.versions(),
    };
    const payload = this.sanitizeWorkspace(rawPayload) ?? rawPayload;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      this.lastSyncedSnapshots.clear();
      for (const v of payload.versions) {
        this.lastSyncedSnapshots.set(v.id, this.snapshotVersion(v));
      }
      this.dirtyVersionIds.clear();
      this.lastSavedAt.set(new Date().toISOString());
    } catch {
      // Quota or private-mode restriction
    }
  }

  // ── Internal helpers
  private snapshotVersion(v: ResumeVersion): string {
    const canonical = this.sanitizeWorkspace({ activeVersionId: v.id, versions: [v] })?.versions[0] ?? v;
    return JSON.stringify(canonical);
  }

  private updateData(updater: (current: ResumeData) => ResumeData): void {
    this.patchActiveVersion((v) => ({
      ...v,
      data: updater(v.data),
    }));
  }

  private patchActiveVersion(updater: (current: ResumeVersion) => ResumeVersion): void {
    const targetId = this.activeVersionId();
    const now = new Date().toISOString();
    this.dirtyVersionIds.add(targetId);
    this.versions.update((list) =>
      list.map((v) => (v.id === targetId ? { ...updater(v), updatedAt: now } : v))
    );
  }

  private sanitizeWorkspace(parsed: Partial<PersistedWorkspace>): PersistedWorkspace | null {
    if (!Array.isArray(parsed.versions) || parsed.versions.length === 0) return null;
    const sanitized = parsed.versions.map((v) => {
      const careerStage: CareerStage =
        v.careerStage === 'student' ||
        v.careerStage === 'fresher' ||
        v.careerStage === 'experienced' ||
        v.careerStage === 'career-switcher'
          ? v.careerStage
          : 'experienced';
      const country: CountryCode =
        v.country && v.country in COUNTRY_RULES ? (v.country as CountryCode) : 'US';
      return {
        id: v.id || makeId('ver'),
        name: v.name || 'Default Resume',
        status:
          v.status === 'Applied' ||
          v.status === 'Interview' ||
          v.status === 'Rejected' ||
          v.status === 'Offer'
            ? v.status
            : 'Draft',
        updatedAt: v.updatedAt || new Date().toISOString(),
        careerStage,
        country,
        experienceTenure: v.experienceTenure === '10-plus' ? '10-plus' : 'under-10',
        photoDataUrl: typeof v.photoDataUrl === 'string' ? v.photoDataUrl : '',
        includeProjects:
          typeof v.includeProjects === 'boolean'
            ? v.includeProjects
            : isProjectsDefaultShown(careerStage),
        showFullUrls: Boolean(v.showFullUrls),
        skippedSteps: Array.isArray(v.skippedSteps) ? v.skippedSteps : [],
        currentStepId: v.currentStepId || 'about',
        templateId: v.templateId || 'classic',
        accentId: v.accentId || 'charcoal',
        pageSize: v.pageSize === 'a4' ? 'a4' : 'letter',
        jobDescription: typeof v.jobDescription === 'string' ? v.jobDescription : '',
        tailoring: v.tailoring ?? null,
        coverLetter: v.coverLetter ?? null,
        coverLetters: Array.isArray(v.coverLetters) ? v.coverLetters : undefined,
        data: {
          ...createEmptyResumeData(),
          ...(v.data ?? {}),
          personal: {
            ...createEmptyResumeData().personal,
            ...(v.data?.personal ?? {}),
          },
          rirekisho: {
            ...createEmptyResumeData().rirekisho!,
            ...(v.data?.rirekisho ?? {}),
          },
          experience: Array.isArray(v.data?.experience) ? v.data.experience : [],
          education: Array.isArray(v.data?.education) ? v.data.education : [],
          skills: Array.isArray(v.data?.skills) ? sanitizeSkillsList(v.data.skills).cleaned : [],
          projects: Array.isArray(v.data?.projects) ? v.data.projects : [],
          certifications: Array.isArray(v.data?.certifications) ? v.data.certifications : [],
        },
      };
    }) as ResumeVersion[];

    const validActive = sanitized.some((v) => v.id === parsed.activeVersionId)
      ? (parsed.activeVersionId as string)
      : sanitized[0].id;
    return { activeVersionId: validActive, versions: sanitized };
  }

  private readExternalStorage(): PersistedWorkspace | null {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return this.sanitizeWorkspace(JSON.parse(raw) as Partial<PersistedWorkspace>);
    } catch {
      return null;
    }
  }

  private handleExternalStorageEvent(): void {
    const external = this.readExternalStorage();
    if (!external) return;
    const local: PersistedWorkspace = {
      activeVersionId: this.activeVersionId(),
      versions: this.versions(),
    };
    const result = mergePersistedWorkspaces(local, external, {
      activeVersionId: this.activeVersionId(),
      dirtyVersionIds: this.dirtyVersionIds,
      deletedVersionIds: this.deletedVersionIds,
      lastSyncedSnapshots: this.lastSyncedSnapshots,
    });

    if (result.sameVersionConflict) {
      this.storageConflictNotice.set(
        'Another browser tab updated this resume. Reload those changes or keep editing your copy.'
      );
    }

    if (result.externalUpdatesApplied) {
      this.suppressNextSave = true;
      const activeId = this.activeVersionId();
      const nextVersions = result.sameVersionConflict
        ? result.merged.versions.map((v) =>
            v.id === activeId ? (local.versions.find((lv) => lv.id === activeId) ?? v) : v
          )
        : result.merged.versions;
      this.versions.set(nextVersions);
      for (const v of result.merged.versions) {
        if (!(result.sameVersionConflict && v.id === activeId)) {
          this.lastSyncedSnapshots.set(v.id, this.snapshotVersion(v));
        }
      }
      if (!result.sameVersionConflict) {
        this.storageConflictNotice.set(null);
      }
      this.lastSavedAt.set(new Date().toISOString());
    }
  }

  private loadFromStorage(): void {
    const workspace = this.readExternalStorage();
    if (workspace) {
      this.versions.set(workspace.versions);
      this.activeVersionId.set(workspace.activeVersionId);
      this.lastSyncedSnapshots.clear();
      for (const v of workspace.versions) {
        this.lastSyncedSnapshots.set(v.id, this.snapshotVersion(v));
      }
      this.lastSavedAt.set(new Date().toISOString());
    }
    this.consumeCheckerHandoff();
  }

  private consumeCheckerHandoff(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const raw = window.localStorage.getItem(RESUME_BUILDER_HANDOFF_KEY);
      if (!raw) return;
      window.localStorage.removeItem(RESUME_BUILDER_HANDOFF_KEY);
      const payload = JSON.parse(raw) as Partial<ResumeBuilderHandoffPayload>;
      if (!payload?.data) return;

      const labelName =
        (payload.data.personal?.targetRole || payload.data.personal?.fullName || 'ATS Fixed Resume').trim();
      const handoffVersion: ResumeVersion = {
        ...createVersion(
          `${labelName} (ATS Fixed)`,
          payload.data,
          payload.templateId ?? 'modern',
          payload.accentId ?? 'charcoal',
          '',
          'experienced',
          payload.country ?? 'IN'
        ),
        currentStepId: 'personal',
      };
      this.versions.update((list) => [handoffVersion, ...list]);
      this.activeVersionId.set(handoffVersion.id);
      this.dirtyVersionIds.add(handoffVersion.id);
    } catch {
      // Ignore malformed handoff payload
    }
  }

  private saveToStorage(payload: PersistedWorkspace): void {
    if (this.suppressNextSave) {
      this.suppressNextSave = false;
      return;
    }
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const canonicalPayload = this.sanitizeWorkspace(payload) ?? payload;
      const external = this.readExternalStorage();
      const result = mergePersistedWorkspaces(canonicalPayload, external, {
        activeVersionId: this.activeVersionId(),
        dirtyVersionIds: this.dirtyVersionIds,
        deletedVersionIds: this.deletedVersionIds,
        lastSyncedSnapshots: this.lastSyncedSnapshots,
      });

      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(result.merged));
      const activeId = this.activeVersionId();

      if (result.sameVersionConflict) {
        this.storageConflictNotice.set(
          'Another browser tab updated this resume. Reload those changes or keep editing your copy.'
        );
      } else {
        this.storageConflictNotice.set(null);
      }

      for (const v of result.merged.versions) {
        if (!(result.sameVersionConflict && v.id === activeId)) {
          this.lastSyncedSnapshots.set(v.id, this.snapshotVersion(v));
          this.dirtyVersionIds.delete(v.id);
        }
      }

      if (result.externalUpdatesApplied) {
        this.suppressNextSave = true;
        const nextInMemory = result.sameVersionConflict
          ? result.merged.versions.map((v) =>
              v.id === activeId ? (canonicalPayload.versions.find((lv) => lv.id === activeId) ?? v) : v
            )
          : result.merged.versions;
        this.versions.set(nextInMemory);
      }

      this.lastSavedAt.set(new Date().toISOString());
    } catch {
      // Quota or private-mode restriction
    }
  }
}
