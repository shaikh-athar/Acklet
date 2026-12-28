// apps/tool-resume-builder/src/utils/resume-builder.spec.ts
import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import {
  LANDING_CONFIG,
  buildLandingPresetChipGroups,
  getLandingHeadlines,
  getVisibleLandingOptions,
  resolveTemplateIdForOption,
} from '../config/landing-config.util';
import {
  RESUME_TEMPLATES,
  SAMPLE_JOB_DESCRIPTION,
  buildOnboardingSubBars,
  createEmptyResumeData,
  createSampleResumeData,
  formatEducationSummary,
  getAccentSpec,
  getOnboardingVerdictHeadline,
  getTemplatePalette,
  getTemplateSpec,
  getTemplatesForCountry,
} from '../config/templates.config';
import {
  COUNTRY_RULES,
  getCountryRule,
  getCountrySectionHeading,
  getLengthGuidanceMessage,
  getRecommendedMaxPages,
  shouldRenderPhoto,
} from '../config/country-rules.config';
import {
  getCareerStageSectionOrder,
  getEstimatedMinutesLeft,
  getFlowStepIds,
  getSuggestedSkillsForRole,
  isEducationRequired,
  isProjectsDefaultShown,
} from '../config/wizard-steps.config';
import { formatDateRange, formatMonthYear, formatRelativeSavedTime, isDateRangeInverted } from './date-format.util';
import {
  formatShortLinkLabel,
  getUrlDomainWarning,
  isValidPhone,
  looksLikePromptOrInstructions,
  sanitizePhoneInput,
  sanitizeSkillsList,
  validateResumeData,
  validateStepFields,
} from './validation.util';
import { mergePersistedWorkspaces } from '../services/resume-state.service';
import type { ResumeVersion } from '../models/resume.models';
import {
  ATS_RUBRIC,
  analyzeResumeAts,
  buildBulletSuggestions,
  computeKeywordMatch,
  extractJobKeywords,
  findMatchedKeywordEvidence,
} from './ats-analyzer.util';
import { buildResumeLayout } from './resume-layout.util';
import { buildAtsParseViewReport, extractAtsParseViewFromPdf } from './ats-parse-view.util';
import { buildCoverLetterFromAnswers } from './cover-letter.util';
import { extractPdfTextLayerPages, parseResumeTextToStructuredData } from './resume-parser.util';
import { buildTruthLockedTailoring, validateTailoredAgainstProfile } from './tailor.util';
import {
  buildHtmlResume,
  buildPlainTextResume,
  buildResumeFileSlug,
  describeExportLoss,
} from './txt-exporter.util';
import { generateCoverLetterDocx, generateResumeDocx } from './docx-exporter.util';
import { generateCoverLetterPdf, generateResumePdf } from './pdf-exporter.util';
import {
  buildPrintableCoverLetterHtml,
  buildPrintableResumeHtml,
} from './print-document.util';
import { findUnusualCharacters, sanitizeForPdf } from './text-sanitize.util';

describe('Landing config', () => {
  it('loads editable rotating headlines, sorted visible presets, and template mappings from landing-config.json', () => {
    const headlines = getLandingHeadlines();
    expect(headlines.length).toBeGreaterThanOrEqual(2);
    expect(LANDING_CONFIG.hero.primaryButtonLabel).toBe('Start building');

    const options = getVisibleLandingOptions();
    expect(options.length).toBe(18);
    expect(options.slice(0, 6).map((o) => o.id)).toEqual([
      'classic',
      'modern',
      'tech',
      'fresher',
      'product',
      'data',
    ]);
    expect(resolveTemplateIdForOption(options[4])).toBe('modern');

    const groups = buildLandingPresetChipGroups(LANDING_CONFIG, 6);
    expect(groups.length).toBe(3);
    expect(groups[0].length).toBe(6);
    expect(groups[1].length).toBe(6);
    expect(groups[2].length).toBe(6);

    const hidden = getVisibleLandingOptions({
      ...LANDING_CONFIG,
      popularSection: {
        ...LANDING_CONFIG.popularSection,
        options: LANDING_CONFIG.popularSection.options.map((o) =>
          o.id === 'tech' ? { ...o, visible: false } : o
        ),
      },
    });
    expect(hidden.some((o) => o.id === 'tech')).toBe(false);
  });
});

describe('Date formatting & validation', () => {
  it('formats dates consistently as MMM YYYY and flags inverted ranges', () => {
    expect(formatMonthYear('2022-01')).toBe('Jan 2022');
    expect(formatDateRange('2022-01', '2024-03', false)).toBe('Jan 2022 \u2013 Mar 2024');
    expect(formatDateRange('2023-02', '', true)).toBe('Feb 2023 \u2013 Present');
    expect(isDateRangeInverted('2024-05', '2023-01', false)).toBe(true);
    expect(isDateRangeInverted('2024-05', '2023-01', true)).toBe(false);

    const baseNow = Date.parse('2026-12-24T12:50:00Z');
    expect(formatRelativeSavedTime('2026-12-24T12:49:40Z', baseNow)).toBe('just now');
    expect(formatRelativeSavedTime('2026-12-24T12:49:00Z', baseNow)).toBe('1 min ago');
    expect(formatRelativeSavedTime('2026-12-24T12:45:00Z', baseNow)).toBe('5 mins ago');
    expect(formatRelativeSavedTime('2026-12-24T11:50:00Z', baseNow)).toBe('1 hr ago');
  });

  it('validates required fields, email, phone, URL, and date order', () => {
    const empty = createEmptyResumeData();
    const emptyIssues = validateResumeData(empty);
    expect(emptyIssues.some((i) => i.field === 'fullName')).toBe(true);
    expect(emptyIssues.some((i) => i.field === 'email')).toBe(true);

    const bad = createSampleResumeData();
    bad.personal.email = 'not-an-email';
    bad.personal.phone = 'abc';
    bad.personal.linkedin = 'not a url';
    bad.experience[1].startDate = '2024-06';
    bad.experience[1].endDate = '2023-01';
    const badIssues = validateResumeData(bad);
    expect(badIssues.some((i) => i.field === 'email')).toBe(true);
    expect(badIssues.some((i) => i.field === 'phone')).toBe(true);
    expect(badIssues.some((i) => i.field === 'linkedin')).toBe(true);
    expect(badIssues.some((i) => i.field.endsWith('-dates'))).toBe(true);
  });
});

describe('ATS Analyzer & Differentiators', () => {
  it('scores a complete sample resume strongly with section breakdown and JD keyword matching', () => {
    const sample = createSampleResumeData();
    const report = analyzeResumeAts(sample, SAMPLE_JOB_DESCRIPTION);

    expect(report.overallScore).toBeGreaterThanOrEqual(75);
    expect(report.sectionScores.length).toBe(9);
    expect(report.estimatedPages).toBeLessThanOrEqual(2);
    expect(report.keywordMatch).not.toBeNull();
    expect(report.keywordMatch!.matched.length).toBeGreaterThan(5);
    expect(report.keywordMatch!.missing.length).toBeGreaterThan(0);
  });

  it('flags weak bullets (passive opener / missing metrics) and detects unusual characters', () => {
    const sample = createSampleResumeData();
    sample.summary += ' 🚀';
    const report = analyzeResumeAts(sample, SAMPLE_JOB_DESCRIPTION);

    expect(findUnusualCharacters(sample.summary)).toContain('🚀');
    expect(report.unusualCharacters).toContain('🚀');

    const suggestions = buildBulletSuggestions(sample);
    expect(
      suggestions.some((s) => s.issues.some((iss) => iss.toLowerCase().includes('responsible for')))
    ).toBe(true);

    const kw = computeKeywordMatch(sample, 'TypeScript, Angular, Kubernetes');
    expect(kw?.matched.map((k) => k.toLowerCase())).toContain('typescript');
    expect(kw?.missing.map((k) => k.toLowerCase())).toContain('kubernetes');
  });

  it('sanitizes unsupported Unicode glyphs cleanly for WinAnsi PDF export', () => {
    expect(sanitizeForPdf('Hello 🚀 — world’s best')).toContain('world');
    expect(sanitizeForPdf('Hello 🚀 — world’s best')).not.toContain('🚀');
  });
});

describe('Exporters (TXT & selectable-text PDF)', () => {
  it('exports ATS-safe plain .txt with standard headings and consistent dates', () => {
    const sample = createSampleResumeData();
    const txt = buildPlainTextResume(sample, getTemplateSpec('classic'));

    expect(txt).toContain('ALEX SAMPLE');
    expect(txt).toContain('SUMMARY');
    expect(txt).toContain('EXPERIENCE');
    expect(txt).toContain('EDUCATION');
    expect(txt).toContain('SKILLS');
    expect(txt).toContain('PROJECTS');
    expect(txt).toContain('CERTIFICATIONS');
    expect(txt).toContain('Feb 2023 \u2013 Present');
    expect(buildResumeFileSlug('Maya Patel', 'pdf')).toBe('Maya_Patel_Resume.pdf');
    expect(buildResumeFileSlug('Maya O\'Connor-Patel!', 'pdf')).toBe('Maya_OConnorPatel_Resume.pdf');
    expect(buildResumeFileSlug('', 'pdf')).toBe('Resume.pdf');
    expect(buildResumeFileSlug('Maya Patel', 'txt')).toBe('Maya_Patel_Resume.txt');
  });

  it('generates PDFs whose page counts match buildResumeLayout and preserves short clickable links without mailto/tel', async () => {
    const sample = createSampleResumeData();

    for (const tplId of ['classic', 'modern', 'tech', 'fresher'] as const) {
      const tpl = getTemplateSpec(tplId);
      const accent = getAccentSpec('navy');
      const layout = buildResumeLayout(sample, tpl, accent, 'letter', { country: 'US' });
      const { bytes, pageCount } = await generateResumePdf(sample, tpl, accent, 'letter', {
        country: 'US',
      });
      expect(bytes.byteLength).toBeGreaterThan(1000);
      expect(pageCount).toBe(layout.totalPages);

      const header = new TextDecoder('ascii').decode(bytes.slice(0, 5));
      expect(header).toBe('%PDF-');

      const reloaded = await PDFDocument.load(bytes);
      expect(reloaded.getPageCount()).toBe(layout.totalPages);
      expect(reloaded.getTitle()).toContain('Alex Sample');
      const annots = reloaded.getPage(0).node.Annots();
      expect(annots?.size()).toBeGreaterThan(0);
    }

    const docxBytes = await generateResumeDocx(
      sample,
      getTemplateSpec('modern'),
      getAccentSpec('navy'),
      'a4',
      { country: 'IN' }
    );
    expect(docxBytes.byteLength).toBeGreaterThan(500);
    expect(docxBytes[0]).toBe(0x50);
    expect(docxBytes[1]).toBe(0x4b);

    // Email & phone stay plain text; external links use short labels by default unless showFullUrls is true
    const htmlDefault = buildHtmlResume(sample, getTemplateSpec('modern'), getAccentSpec('navy'));
    expect(htmlDefault).not.toContain('href="mailto:');
    expect(htmlDefault).not.toContain('href="tel:');
    expect(htmlDefault).toContain('>LinkedIn</a>');
    expect(htmlDefault).toContain('>Portfolio</a>');
    expect(htmlDefault).toContain('>GitHub</a>');
    expect(htmlDefault).toContain('>Link</a>');

    const htmlFull = buildHtmlResume(
      sample,
      getTemplateSpec('modern'),
      getAccentSpec('navy'),
      undefined,
      'US',
      true
    );
    expect(htmlFull).toContain('>github.com/alex-sample/pulsemetrics</a>');
    expect(formatShortLinkLabel('https://github.com/rohan', 'portfolio', undefined, false)).toBe('GitHub');
  });

  it('uses actual layout page count and drops score on page-limit, link, stray-word, and prompt warnings', () => {
    const sample = createSampleResumeData();
    const cleanReport = analyzeResumeAts(sample, SAMPLE_JOB_DESCRIPTION, {
      templateId: 'modern',
      pageSize: 'letter',
    });
    expect(cleanReport.estimatedPages).toBe(1);

    // Exceed 1-page limit + inject mismatched links + stray words -> overall ATS score drops meaningfully
    const dirty = createSampleResumeData();
    dirty.experience.push(
      ...Array.from({ length: 6 }, (_, i) => ({
        ...dirty.experience[0],
        id: `extra-${i}`,
      }))
    );
    dirty.personal.linkedin = 'https://evil-domain.com/in/fake';
    dirty.skills.push('nothing', 'asdfword');
    const dirtyReport = analyzeResumeAts(dirty, SAMPLE_JOB_DESCRIPTION, {
      templateId: 'fresher',
      careerStage: 'fresher',
      pageSize: 'a4',
    });
    expect(dirtyReport.estimatedPages).toBeGreaterThan(1);
    expect(dirtyReport.mismatchedLinks.length).toBeGreaterThan(0);
    expect(dirtyReport.unknownSkills).toContain('nothing');
    expect(dirtyReport.overallScore).toBeLessThan(cleanReport.overallScore);
  });

  it('filters generic JD stop-words, groups synonyms, validates domains, blocks prompts, and requires GPA scale', () => {
    const kws = extractJobKeywords(
      'We are hiring a Senior Engineer to work on our team. Must will build CI/CD and accessibility (WCAG).'
    );
    expect(kws).not.toContain('hiring');
    expect(kws).not.toContain('senior');
    expect(kws).not.toContain('engineer');
    expect(kws).toContain('CI/CD');
    expect(kws).toContain('WCAG / Accessibility');

    const empty = createEmptyResumeData();
    empty.summary = 'Built continuous integration pipelines and accessible a11y interfaces.';
    const match = computeKeywordMatch(empty, 'Require CI/CD and WCAG accessibility.');
    expect(match?.matched).toContain('CI/CD');
    expect(match?.matched).toContain('WCAG / Accessibility');

    expect(getUrlDomainWarning('https://google.com/in/test', 'linkedin')).toBeTruthy();
    expect(getUrlDomainWarning('https://githb.com/user/repo', 'portfolio')).toBeTruthy();
    expect(getUrlDomainWarning('http://tools.localhost:4200/resume-builder', 'project')).toBeTruthy();

    expect(looksLikePromptOrInstructions('Deliver: a short list of files changed')).toBe(true);
    expect(sanitizeSkillsList(['TypeScript', 'nothing', 'customtool']).removedStray).toEqual(['nothing']);

    const eduCheck = createEmptyResumeData();
    eduCheck.education.push({
      id: 'e1',
      degree: 'B.Tech',
      school: 'IIT',
      location: 'Mumbai',
      startDate: '2020-08',
      endDate: '2024-05',
      isCurrent: false,
      gpa: '8.9',
      gpaOutOf: '',
      details: '',
    });
    expect(validateStepFields('education', eduCheck, 'IN', 'fresher')['edu-e1-outof']).toBeTruthy();
    eduCheck.education[0].gpaOutOf = '10';
    expect(validateStepFields('education', eduCheck, 'IN', 'fresher')['edu-e1-outof']).toBeUndefined();
  });
});

describe('Country rules & guided flow config', () => {
  it('hides photo for US, UK, CA, AU and makes it optional for India, DE, SG, Other; hides DOB/marital everywhere', () => {
    expect(getCountryRule('US').photo.visibility).toBe('hidden');
    expect(getCountryRule('GB').photo.visibility).toBe('hidden');
    expect(getCountryRule('CA').photo.visibility).toBe('hidden');
    expect(getCountryRule('AU').photo.visibility).toBe('hidden');
    expect(getCountryRule('IN').photo.visibility).toBe('optional');
    expect(getCountryRule('DE').photo.visibility).toBe('optional');
    expect(getCountryRule('OTHER').photo.visibility).toBe('optional');
    expect(getCountryRule('OTHER').isGenericFallback).toBe(true);

    for (const code of ['IN', 'US', 'GB', 'CA', 'AU', 'DE', 'SG', 'AE', 'NL', 'FR', 'JP', 'OTHER'] as const) {
      expect(COUNTRY_RULES[code].personalFields.dateOfBirth.visibility).toBe('hidden');
      expect(COUNTRY_RULES[code].personalFields.maritalStatus.visibility).toBe('hidden');
    }

    expect(getFlowStepIds('experienced', 'US')).not.toContain('photo');
    expect(getFlowStepIds('experienced', 'IN')).toContain('photo');
    expect(getCountrySectionHeading('GB', 'experience')).toBe('Employment History');
  });

  it('adapts step order, final resume section order, and length guidance by career stage', () => {
    const studentSteps = getFlowStepIds('student', 'US');
    expect(studentSteps.indexOf('education')).toBeLessThan(studentSteps.indexOf('experience'));
    expect(isEducationRequired('student')).toBe(true);
    expect(isEducationRequired('fresher')).toBe(true);
    expect(isEducationRequired('experienced')).toBe(false);
    expect(isProjectsDefaultShown('student')).toBe(true);
    expect(isProjectsDefaultShown('experienced')).toBe(false);

    const expSteps = getFlowStepIds('experienced', 'US');
    expect(expSteps.indexOf('experience')).toBeLessThan(expSteps.indexOf('education'));
    expect(getEstimatedMinutesLeft(expSteps, 'about')).toBeGreaterThan(0);

    const studentOrder = getCareerStageSectionOrder('student', getTemplateSpec('classic').sectionOrder);
    expect(studentOrder.indexOf('education')).toBeLessThan(studentOrder.indexOf('experience'));
    expect(studentOrder.indexOf('projects')).toBeLessThan(studentOrder.indexOf('experience'));

    const expOrder = getCareerStageSectionOrder('experienced', getTemplateSpec('classic').sectionOrder);
    expect(expOrder.indexOf('experience')).toBeLessThan(expOrder.indexOf('education'));

    expect(getRecommendedMaxPages('US', 'student', 'under-10')).toBe(1);
    expect(getRecommendedMaxPages('US', 'experienced', 'under-10')).toBe(1);
    expect(getRecommendedMaxPages('US', 'experienced', '10-plus')).toBe(2);
    expect(getLengthGuidanceMessage('US', 'experienced', '10-plus')).toContain('2 pages');
  });

  it('validates per-step required fields according to country and career stage', () => {
    const empty = createEmptyResumeData();
    expect(validateStepFields('about', empty, 'US', 'experienced')['targetRole']).toBeTruthy();

    const inErrors = validateStepFields('personal', empty, 'IN', 'fresher');
    expect(inErrors['phone']).toBeTruthy();
    expect(inErrors['city']).toBeTruthy();

    const usErrors = validateStepFields('personal', empty, 'US', 'fresher');
    expect(usErrors['phone']).toBeUndefined();
    expect(usErrors['city']).toBeUndefined();

    expect(validateStepFields('education', empty, 'US', 'student')['educationEmpty']).toBeTruthy();
    expect(validateStepFields('education', empty, 'US', 'experienced')['educationEmpty']).toBeUndefined();
    expect(getSuggestedSkillsForRole('Data Analyst')).toContain('SQL');
  });

  it('sanitizes phone input and enforces 7–15 digit numeric phone pattern without letters', () => {
    expect(sanitizePhoneInput('+91 9875abc192829')).toBe('+91 9875192829');
    expect(isValidPhone('+91 9875192829')).toBe(true);
    expect(isValidPhone('+91 9875192829gjsdk')).toBe(false);
    expect(isValidPhone('123456')).toBe(false);
    expect(isValidPhone('1234567890123456')).toBe(false);

    const data = createEmptyResumeData();
    data.personal.fullName = 'Alex Jordan';
    data.personal.email = 'alex@example.com';
    data.personal.city = 'Austin';
    data.personal.phone = '+91 9875192829abc';
    expect(validateStepFields('personal', data, 'IN', 'experienced')['phone']).toBeTruthy();

    data.personal.phone = '+91 9875192829';
    expect(validateStepFields('personal', data, 'IN', 'experienced')['phone']).toBeUndefined();

    expect(
      formatEducationSummary({ gpa: '9.1', gpaOutOf: '10', details: 'Distinction' })
    ).toBe('GPA: 9.1 / 10 \u00B7 Distinction');

    data.certifications.push({
      id: 'c1',
      name: 'AWS Dev',
      issuer: 'AWS',
      issueDate: '2024-02',
      credentialId: 'ID-1',
      credentialUrl: 'not a valid url',
    });
    expect(validateStepFields('certifications', data, 'IN', 'experienced')['cert-c1-url']).toBeTruthy();

    data.certifications[0].credentialUrl = 'https://aws.amazon.com/verify';
    expect(validateStepFields('certifications', data, 'IN', 'experienced')['cert-c1-url']).toBeUndefined();
    expect(buildPlainTextResume(data, getTemplateSpec('classic'))).toContain('aws.amazon.com/verify');
  });
});

describe('Phase 2 & 3: Tailoring, Upload rebuild, ATS parse view, Topics, Cover letter, Export loss', () => {
  it('reorders truth-locked tailoring with change log, 3-bucket gap report, and blocks invented facts', () => {
    const sample = createSampleResumeData();
    const res = buildTruthLockedTailoring(
      sample,
      'Require Playwright, Kubernetes, Angular, and GraphQL.'
    );
    expect(res.validation.valid).toBe(true);
    expect(res.tailoredData.skills.length).toBe(sample.skills.length);
    expect(res.gapReport.haveIt.length).toBeGreaterThan(0);
    expect(res.gapReport.missing.some((m) => m.requirement === 'Kubernetes')).toBe(true);
    expect(res.tailoredData.skills).not.toContain('Kubernetes');

    const corrupted = structuredClone(sample);
    corrupted.skills.push('InventedFramework');
    corrupted.experience[0].company = 'FakeCorp';
    corrupted.experience[0].bullets[0] = 'Improved load speed by 99%.';
    const check = validateTailoredAgainstProfile(sample, corrupted);
    expect(check.valid).toBe(false);
    expect(check.offendingItems.some((o) => o.includes('InventedFramework'))).toBe(true);
    expect(check.offendingItems.some((o) => o.includes('FakeCorp'))).toBe(true);
    expect(check.offendingItems.some((o) => o.includes('99%'))).toBe(true);
  });

  it('parses uploaded resume text with confidence notes and surfaces unreadable lines cleanly', () => {
    const raw = `
Rohan Deshmukh
rohan@example.com | +91 98204 51738
SUMMARY
Full-stack engineer with Angular and Java.
SKILLS
TypeScript, Angular, nothing
EXPERIENCE
Unclear single role line
- Built REST APIs handling 10k requests.
Bad\uFFFDText line
    `;
    const parsed = parseResumeTextToStructuredData(raw, 'resume.pdf', 'pdf');
    expect(parsed.extractedData.personal.fullName).toBe('Rohan Deshmukh');
    expect(parsed.extractedData.personal.email).toBe('rohan@example.com');
    expect(parsed.extractedData.skills).toEqual(['TypeScript', 'Angular']);
    expect(parsed.confidences.length).toBe(4);
    expect(parsed.unreadableItems.length).toBeGreaterThan(0);
  });

  it('builds ATS parse view and Japan Rirekisho fields when JP preset is selected', () => {
    const sample = createSampleResumeData();
    sample.rirekisho = {
      furiganaName: 'マヤ・パテル',
      nearestStation: 'Shibuya Station',
      commuteTime: '25 mins',
      motivation: 'Interested in platform accessibility.',
    };
    const jpLayout = buildResumeLayout(
      sample,
      getTemplateSpec('classic'),
      getAccentSpec('charcoal'),
      'a4',
      { country: 'JP' }
    );
    const parse = buildAtsParseViewReport(sample, jpLayout);
    expect(parse.extractedText).toContain('RIREKISHO NOTES');
    expect(parse.extractedText).toContain('Shibuya Station');
  });

  it('uses [add metric] in bullet coach when numbers are missing', () => {
    const sample = createEmptyResumeData();
    sample.experience.push({
      id: 'e1',
      role: 'Developer',
      company: 'Acme',
      location: 'NY',
      startDate: '2022-01',
      endDate: '2024-01',
      isCurrent: false,
      bullets: ['Helped build dashboard workflows for internal teams'],
    });
    const sugs = buildBulletSuggestions(sample);
    expect(sugs.length).toBe(1);
    expect(sugs[0].suggested).toContain('[add metric]');
  });

  it('drafts fact-locked cover letters with [placeholders] for skipped fields and describes DOCX/TXT export losses', () => {
    const sample = createSampleResumeData();
    const cl = buildCoverLetterFromAnswers(sample, {
      companyName: 'Northwind Labs',
      roleTitle: '',
      whyCompany: '',
      companyFact: '',
      hiringManager: '',
      tone: 'formal',
    });
    expect(cl.paragraphs.join('\n')).toContain('Northwind Labs');
    expect(cl.placeholdersUsed).toContain('[Hiring Manager Name]');
    expect(cl.placeholdersUsed).toContain('[add why this company interests you]');
    expect(cl.accepted).toBeNull();

    expect(describeExportLoss('docx', true).lostOrChanged.some((l) => l.includes('Photo box'))).toBe(true);
    expect(describeExportLoss('txt', false).lostOrChanged.some((l) => l.includes('Plain')) || describeExportLoss('txt', false).summary.includes('Plain')).toBe(true);
  });
});

describe('Phase 1-3 Audit Fixes: Single Rules Source, Rubric=100, Real PDF Parse View, Keyword Determinism & Country Parity', () => {
  const TINY_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  it('propagates a single COUNTRY_RULES change across layout, PDF MediaBox, Print HTML, and ATS check', async () => {
    const sample = createSampleResumeData();
    const tpl = getTemplateSpec('classic');
    const accent = getAccentSpec('charcoal');
    const originalPageSize = COUNTRY_RULES.US.defaultPageSize;

    try {
      COUNTRY_RULES.US.defaultPageSize = 'a4';

      const layout = buildResumeLayout(sample, tpl, accent, undefined, { country: 'US' });
      expect(layout.pageSize).toBe('a4');
      expect(Math.round(layout.pageWidthPt)).toBe(595);

      const pdf = await generateResumePdf(sample, tpl, accent, undefined, { country: 'US' });
      const loaded = await PDFDocument.load(pdf.bytes);
      const box = loaded.getPage(0).getMediaBox();
      expect(Math.round(box.width)).toBe(595);
      expect(Math.round(box.height)).toBe(842);

      const printHtml = buildPrintableResumeHtml(sample, tpl, accent, undefined, { country: 'US' });
      expect(printHtml).toContain('@page { size: A4 portrait; margin: 0; }');

      const ats = analyzeResumeAts(sample, '', { country: 'US' });
      expect(ats.estimatedPages).toBe(layout.totalPages);
    } finally {
      COUNTRY_RULES.US.defaultPageSize = originalPageSize;
    }
  });

  it('exports ATS_RUBRIC summing to exactly 100 points and enforces matching category caps', () => {
    expect(ATS_RUBRIC.totalMaxPoints).toBe(100);
    const categorySum = ATS_RUBRIC.categories.reduce((sum, c) => sum + c.maxPoints, 0);
    expect(categorySum).toBe(100);

    for (const cat of ATS_RUBRIC.categories) {
      const checkSum = cat.checks.reduce((sum, chk) => sum + chk.maxPoints, 0);
      expect(checkSum).toBe(cat.maxPoints);
    }

    const sample = createSampleResumeData();
    const report = analyzeResumeAts(sample, SAMPLE_JOB_DESCRIPTION);
    const reportMaxSum = report.sectionScores.reduce((sum, s) => sum + s.max, 0);
    expect(reportMaxSum).toBe(100);
    expect(report.sectionScores.map((s) => [s.section, s.max])).toEqual(
      ATS_RUBRIC.categories.map((c) => [c.section, c.maxPoints])
    );

    const noJdReport = analyzeResumeAts(sample, '');
    expect(noJdReport.sectionScores.reduce((sum, s) => sum + s.max, 0)).toBe(100);
  });

  it('extracts real PDF text layer via pdfjs-dist and detects headings, contact, dates, order, and stripped symbols', async () => {
    const sample = createSampleResumeData();
    const tpl = getTemplateSpec('classic');
    const accent = getAccentSpec('charcoal');

    const parseRes = await extractAtsParseViewFromPdf(sample, tpl, accent, 'letter', {
      country: 'US',
    });
    expect(parseRes.verification?.source).toBe('pdf-layer');
    expect(parseRes.verification?.readingOrderOk).toBe(true);
    expect(parseRes.verification?.contactDetected.email).toBe(true);
    expect(parseRes.verification?.contactDetected.phone).toBe(true);
    expect(parseRes.verification?.contactDetected.links).toBe(true);
    expect(parseRes.verification?.parsedDatesCount).toBeGreaterThan(0);
    expect(parseRes.verification?.detectedHeadings).toContain('EXPERIENCE');
    expect(parseRes.extractedText).toContain('Alex Sample');
    expect(parseRes.extractedText).toContain('Feb 2023');

    const withEmoji = createSampleResumeData();
    withEmoji.summary += ' 🚀';
    const emojiParse = await extractAtsParseViewFromPdf(withEmoji, tpl, accent, 'letter', {
      country: 'US',
    });
    expect(emojiParse.warnings.some((w) => w.code === 'unusual-chars')).toBe(true);
    expect(emojiParse.verification?.droppedOrGarbledTokens).toContain('🚀');
  });

  it('extracts JD keywords deterministically, fixes term-suffix regex, and matches C++/C#/.NET/Node.js cleanly', () => {
    const jd =
      'Seeking engineer with C++, C#, .NET, Node.js, FastAPI, CustomSQL, and GraphQL experience.';
    const run1 = extractJobKeywords(jd);
    const run2 = extractJobKeywords(jd);
    expect(run1).toEqual(run2);
    expect(run1).toContain('C++');
    expect(run1).toContain('C#');
    expect(run1).toContain('.NET');
    expect(run1).toContain('Node.js');
    expect(run1).toContain('GraphQL');
    expect(run1).toContain('fastapi');
    expect(run1).toContain('customsql');

    const resume = createEmptyResumeData();
    resume.skills = ['C++', 'C#', '.NET', 'Node.js', 'GraphQL', 'FastAPI', 'CustomSQL', 'SQL'];
    const match1 = computeKeywordMatch(resume, jd);
    const match2 = computeKeywordMatch(resume, jd);
    expect(match1).toEqual(match2);
    expect(match1?.matched).toEqual(expect.arrayContaining(['C++', 'C#', '.NET', 'Node.js', 'GraphQL']));

    const cOnly = createEmptyResumeData();
    cOnly.skills = ['C'];
    const cOnlyMatch = computeKeywordMatch(cOnly, 'Require C++ and C# experience');
    expect(cOnlyMatch?.matched).not.toContain('C++');
    expect(cOnlyMatch?.matched).not.toContain('C#');
  });

  it('enforces GB/DE/IN/JP length guidance without 1-page template clamping, formats country dates, and maintains photo + Rirekisho parity', async () => {
    // GB & DE length guidance & no template clamping
    expect(getRecommendedMaxPages('GB', 'fresher', 'under-10')).toBe(2);
    expect(getRecommendedMaxPages('DE', 'student', 'under-10')).toBe(1);
    expect(getRecommendedMaxPages('DE', 'fresher', 'under-10')).toBe(1);
    expect(getRecommendedMaxPages('DE', 'experienced', 'under-10')).toBe(2);
    expect(getRecommendedMaxPages('IN', 'fresher', 'under-10')).toBe(1);
    expect(getRecommendedMaxPages('IN', 'experienced', '10-plus')).toBe(2);

    const sample = createSampleResumeData();
    expect(
      analyzeResumeAts(sample, '', { country: 'GB', careerStage: 'fresher', templateId: 'modern' })
        .recommendedMaxPages
    ).toBe(2);
    expect(
      analyzeResumeAts(sample, '', { country: 'DE', careerStage: 'experienced', templateId: 'modern' })
        .recommendedMaxPages
    ).toBe(2);
    expect(
      analyzeResumeAts(sample, '', { country: 'US', careerStage: 'experienced', experienceTenure: '10-plus', templateId: 'modern' })
        .recommendedMaxPages
    ).toBe(2);

    // Country-driven date formatting
    expect(formatDateRange('2022-01', '2024-03', false, 'DE')).toBe('01/2022 \u2013 03/2024');
    expect(formatDateRange('2022-01', '', true, 'JP')).toBe('2022/01 \u2013 Present');
    expect(formatDateRange('2022-01', '2024-03', false, 'GB')).toBe('Jan 2022 \u2013 Mar 2024');

    // Photo parity & non-overlap on DE, skipped placeholder removal on JP without photo
    expect(shouldRenderPhoto(getCountryRule('DE'), TINY_PNG_DATA_URL)).toBe(true);
    expect(shouldRenderPhoto(getCountryRule('US'), TINY_PNG_DATA_URL)).toBe(false);
    expect(shouldRenderPhoto(getCountryRule('JP'), '')).toBe(false);

    const deLayoutWithPhoto = buildResumeLayout(
      sample,
      getTemplateSpec('modern'),
      getAccentSpec('navy'),
      'a4',
      { country: 'DE', photoDataUrl: TINY_PNG_DATA_URL }
    );
    expect(deLayoutWithPhoto.photoBox).toBeDefined();
    const headerName = deLayoutWithPhoto.pages[0].elements.find((e) => e.kind === 'header-name');
    const divider = deLayoutWithPhoto.pages[0].elements.find((e) => e.kind === 'divider');
    expect(headerName && 'widthPt' in headerName ? headerName.widthPt : 999).toBeLessThan(
      deLayoutWithPhoto.photoBox!.leftPt - deLayoutWithPhoto.marginXPt
    );
    expect(divider!.topPt).toBeGreaterThanOrEqual(
      deLayoutWithPhoto.photoBox!.topPt + deLayoutWithPhoto.photoBox!.heightPt
    );

    const dePdfNoPhoto = await generateResumePdf(
      sample,
      getTemplateSpec('modern'),
      getAccentSpec('navy'),
      'a4',
      { country: 'DE' }
    );
    const dePdfWithPhoto = await generateResumePdf(
      sample,
      getTemplateSpec('modern'),
      getAccentSpec('navy'),
      'a4',
      { country: 'DE', photoDataUrl: TINY_PNG_DATA_URL }
    );
    expect(dePdfWithPhoto.bytes.byteLength).toBeGreaterThan(dePdfNoPhoto.bytes.byteLength);

    const deDocxBytes = await generateResumeDocx(
      sample,
      getTemplateSpec('modern'),
      getAccentSpec('navy'),
      'a4',
      { country: 'DE', photoDataUrl: TINY_PNG_DATA_URL }
    );
    const deDocxZip = await JSZip.loadAsync(deDocxBytes);
    expect(deDocxZip.file('word/media/photo.png')).not.toBeNull();
    const deDocXml = await deDocxZip.file('word/document.xml')!.async('text');
    expect(deDocXml).toContain('02/2023');

    const jpPrintNoPhoto = buildPrintableResumeHtml(
      sample,
      getTemplateSpec('classic'),
      getAccentSpec('charcoal'),
      'a4',
      { country: 'JP', photoDataUrl: '' }
    );
    expect(jpPrintNoPhoto).not.toContain('Photo<br/>(3x4 cm)');

    // Rirekisho export parity across DOCX, HTML, and TXT
    sample.rirekisho = {
      furiganaName: 'Maya Patel',
      nearestStation: 'Shibuya Station',
      commuteTime: '25 mins',
      motivation: 'Accessibility engineering.',
    };
    const jpTxt = buildPlainTextResume(sample, getTemplateSpec('classic'), undefined, 'JP');
    const jpHtml = buildHtmlResume(sample, getTemplateSpec('classic'), getAccentSpec('charcoal'), undefined, 'JP');
    const jpDocxBytes = await generateResumeDocx(
      sample,
      getTemplateSpec('classic'),
      getAccentSpec('charcoal'),
      'a4',
      { country: 'JP' }
    );
    const jpDocxXml = await (await JSZip.loadAsync(jpDocxBytes)).file('word/document.xml')!.async('text');
    expect(jpTxt).toContain('RIREKISHO NOTES');
    expect(jpTxt).toContain('Shibuya Station');
    expect(jpHtml).toContain('RIREKISHO NOTES');
    expect(jpHtml).toContain('Shibuya Station');
    expect(jpDocxXml).toContain('RIREKISHO NOTES');
    expect(jpDocxXml).toContain('Shibuya Station');
  });

  it('accepts parenthesized US phone numbers like (415) 555-0194 and passes sample resume validation', () => {
    expect(isValidPhone('(415) 555-0194')).toBe(true);
    expect(isValidPhone('+(415) 555-0194')).toBe(true);
    expect(isValidPhone('(415) 555-0194abc')).toBe(false);
    expect(validateResumeData(createSampleResumeData(), 'US', 'experienced')).toEqual([]);
  });

  it('extracts Finance, Healthcare, and Go domain keywords without matching lowercase prose "go"', () => {
    const domainJd =
      'Hiring backend and ops leads to go fast with Go, SAP, HIPAA, auditing, forecasting, budgeting, accounting, and compliance.';
    const kws = extractJobKeywords(domainJd);
    expect(kws).toEqual(
      expect.arrayContaining([
        'Go',
        'SAP',
        'HIPAA',
        'Auditing',
        'Forecasting',
        'Budgeting',
        'Accounting',
        'Compliance',
      ])
    );

    const proseOnly = 'We go to market quickly and go beyond expectations every day.';
    expect(extractJobKeywords(proseOnly)).not.toContain('Go');
  });

  it('embeds bullet markers inline with bullet text in PDFs so pdfjs extracts contiguous "• ..." lines', async () => {
    const sample = createSampleResumeData();
    const pdf = await generateResumePdf(
      sample,
      getTemplateSpec('classic'),
      getAccentSpec('charcoal'),
      'letter',
      { country: 'US' }
    );
    const pages = await extractPdfTextLayerPages(pdf.bytes);
    const joined = pages.join('\n');
    expect(joined).toContain('\u2022 Led migration of 14 legacy dashboards');
  });

  it('merges non-conflicting 2-tab version edits and detects same-version conflicts cleanly', () => {
    const makeVer = (id: string, role: string, updatedAt: string): ResumeVersion => ({
      id,
      name: id,
      status: 'Draft',
      updatedAt,
      careerStage: 'experienced',
      country: 'US',
      experienceTenure: 'under-10',
      photoDataUrl: '',
      includeProjects: true,
      skippedSteps: [],
      currentStepId: 'about',
      templateId: 'classic',
      accentId: 'charcoal',
      pageSize: 'letter',
      jobDescription: '',
      data: {
        ...createSampleResumeData(),
        personal: { ...createSampleResumeData().personal, targetRole: role },
      },
    });

    const baseV1 = makeVer('ver-1', 'Role A', '2026-12-26T01:00:00Z');
    const baseV2 = makeVer('ver-2', 'Role B', '2026-12-26T01:00:00Z');
    const snapshots = new Map<string, string>([
      ['ver-1', JSON.stringify(baseV1)],
      ['ver-2', JSON.stringify(baseV2)],
    ]);

    const tabBLocal = {
      activeVersionId: 'ver-2',
      versions: [baseV1, makeVer('ver-2', 'Role B2', '2026-12-26T01:01:00Z')],
    };
    const tabAExternal = {
      activeVersionId: 'ver-1',
      versions: [makeVer('ver-1', 'Role A2', '2026-12-26T01:00:30Z'), baseV2],
    };
    const nonConflict = mergePersistedWorkspaces(tabBLocal, tabAExternal, {
      activeVersionId: 'ver-2',
      dirtyVersionIds: new Set(['ver-2']),
      deletedVersionIds: new Set(),
      lastSyncedSnapshots: snapshots,
    });
    expect(nonConflict.sameVersionConflict).toBe(false);
    expect(nonConflict.externalUpdatesApplied).toBe(true);
    expect(
      nonConflict.merged.versions.find((v) => v.id === 'ver-1')?.data.personal.targetRole
    ).toBe('Role A2');
    expect(
      nonConflict.merged.versions.find((v) => v.id === 'ver-2')?.data.personal.targetRole
    ).toBe('Role B2');

    const sameTabBLocal = {
      activeVersionId: 'ver-1',
      versions: [makeVer('ver-1', 'Role B-Edit', '2026-12-26T01:02:00Z')],
    };
    const sameTabAExternal = {
      activeVersionId: 'ver-1',
      versions: [makeVer('ver-1', 'Role A-Edit', '2026-12-26T01:01:30Z')],
    };
    const conflict = mergePersistedWorkspaces(sameTabBLocal, sameTabAExternal, {
      activeVersionId: 'ver-1',
      dirtyVersionIds: new Set(['ver-1']),
      deletedVersionIds: new Set(),
      lastSyncedSnapshots: snapshots,
    });
    expect(conflict.sameVersionConflict).toBe(true);
    expect(
      conflict.merged.versions.find((v) => v.id === 'ver-1')?.data.personal.targetRole
    ).toBe('Role A-Edit');
  });
});

describe('Output redesign acceptance checks (Phase 1-5)', () => {
  it('separates Certification & Project link warnings out of Contact with what/why/fix/jumpStep metadata', () => {
    const data = createSampleResumeData();
    data.certifications = [
      {
        id: 'c1',
        name: 'AWS Solutions Architect',
        issuer: 'Amazon',
        issueDate: '2025-01',
        credentialId: 'AWS-123',
        credentialUrl: 'http://tools.localhost:4200/resume-builder/output',
      },
    ];
    data.projects = [
      {
        id: 'p1',
        name: 'Portal Tool',
        techStack: 'Angular',
        link: 'http://tools.localhost:4200/resume-builder/input',
        startDate: '2025-01',
        endDate: '',
        isCurrent: true,
        bullets: ['Built UI'],
      },
    ];

    const report = analyzeResumeAts(data, SAMPLE_JOB_DESCRIPTION, {
      country: 'IN',
      pageSize: 'a4',
      templateId: 'classic',
    });

    const contactSec = report.sectionScores.find((s) => s.section === 'Contact');
    const certSec = report.sectionScores.find((s) => s.section === 'Certifications');
    const projSec = report.sectionScores.find((s) => s.section === 'Projects');

    expect(contactSec?.checks.every((c) => !c.title.toLowerCase().includes('certification'))).toBe(true);
    const certWarn = certSec?.checks.find((c) => c.severity !== 'pass');
    expect(certWarn).toBeTruthy();
    expect(certWarn?.whatFound).toBeTruthy();
    expect(certWarn?.whyItHurts).toBeTruthy();
    expect(certWarn?.exactFix).toBeTruthy();
    expect(certWarn?.jumpStep).toBe('certifications');
    expect(['Must fix', 'Should fix', 'Nice to have']).toContain(certWarn?.severityGroup);

    const projWarn = projSec?.checks.find((c) => c.severity !== 'pass');
    expect(projWarn?.jumpStep).toBe('projects');
  });

  it('prevents footer overlap across 1-page & 2-page India (A4) and US (Letter) layouts and PDFs', async () => {
    const onePage = createSampleResumeData();
    const inRule = getCountryRule('IN');
    const oneLayoutIn = buildResumeLayout(
      onePage,
      getTemplateSpec('classic'),
      getAccentSpec('charcoal'),
      inRule.defaultPageSize,
      { country: 'IN' }
    );
    expect(oneLayoutIn.pages.length).toBe(1);
    expect(oneLayoutIn.pages[0].marginBottomPt).toBe(60);
    expect(oneLayoutIn.pages[0].footerTopPt).toBeGreaterThan(780);
    expect(Math.round(oneLayoutIn.pageWidthPt)).toBe(595);

    const twoPage = createSampleResumeData();
    twoPage.experience.push(
      ...Array.from({ length: 5 }, (_, idx) => ({
        ...twoPage.experience[0],
        id: `exp-2p-${idx}`,
        role: `Staff Engineer ${idx + 1}`,
      }))
    );
    const usRule = getCountryRule('US');
    const twoLayoutUs = buildResumeLayout(
      twoPage,
      getTemplateSpec('modern'),
      getAccentSpec('navy'),
      usRule.defaultPageSize,
      { country: 'US' }
    );
    expect(twoLayoutUs.totalPages).toBeGreaterThanOrEqual(2);
    expect(twoLayoutUs.pageWidthPt).toBe(612);
    for (const page of twoLayoutUs.pages) {
      expect(page.footerTopPt).toBeLessThan(twoLayoutUs.pageHeightPt);
      for (const el of page.elements) {
        const lineHeight = 'lineHeightPt' in el ? el.lineHeightPt : 12;
        expect(el.topPt + lineHeight).toBeLessThanOrEqual(page.footerTopPt);
      }
    }

    const pdfRes = await generateResumePdf(
      twoPage,
      getTemplateSpec('modern'),
      getAccentSpec('navy'),
      usRule.defaultPageSize,
      { country: 'US' }
    );
    expect(pdfRes.pageCount).toBe(twoLayoutUs.totalPages);
  });

  it('finds keyword evidence and concept matches across Software and Finance JDs', () => {
    const sw = createSampleResumeData();
    const swEvidence = findMatchedKeywordEvidence(sw, 'Angular');
    expect(swEvidence.length).toBeGreaterThan(0);

    const finProfile = createEmptyResumeData();
    finProfile.personal.fullName = 'Priya Nair';
    finProfile.personal.targetRole = 'Senior Financial Analyst';
    finProfile.skills = ['Financial Modeling', 'GAAP', 'FP&A', 'Excel', 'SOX Auditing'];
    finProfile.experience = [
      {
        id: 'fin1',
        role: 'Financial Analyst',
        company: 'Meridian Capital',
        location: 'Mumbai',
        startDate: '2021-04',
        endDate: '2025-02',
        isCurrent: false,
        bullets: [
          'Built quarterly DCF financial modeling and variance analysis packs in Excel, cutting month-end close time by 22%.',
          'Supported GAAP general ledger reconciliations and SOX compliance audits across 4 business units.',
        ],
      },
    ];
    const finJd =
      'Hiring a Senior FP&A Analyst with strong Financial Modeling, GAAP reconciliation, budgeting, Excel, and SOX regulatory compliance skills.';
    const finTailor = buildTruthLockedTailoring(finProfile, finJd);
    expect(finTailor.validation.valid).toBe(true);
    expect(finTailor.gapReport.haveIt.length + finTailor.gapReport.partlyHaveIt.length).toBeGreaterThan(0);
    expect(findMatchedKeywordEvidence(finProfile, 'GAAP').toLowerCase()).toContain('gaap');
  });

  it('links cover letter drafts to resume version/source mode and exports selectable PDF + editable DOCX', async () => {
    const sample = createSampleResumeData();
    const cl = buildCoverLetterFromAnswers(
      sample,
      {
        companyName: 'Stripe',
        roleTitle: 'Frontend Systems Engineer',
        whyCompany: 'Strong developer tooling culture',
        companyFact: 'global payment APIs',
        hiringManager: '',
        tone: 'warm',
      },
      {
        sourceVersionId: 'ver-1',
        sourceVersionName: 'Senior Frontend v2',
        sourceMode: 'jd-based',
        sourceJobTitleOrSnippet: 'TypeScript & Angular role',
      }
    );
    expect(cl.sourceVersionName).toBe('Senior Frontend v2');
    expect(cl.sourceMode).toBe('jd-based');

    const clPdf = await generateCoverLetterPdf(
      sample,
      cl,
      getTemplateSpec('modern'),
      getAccentSpec('charcoal'),
      'a4'
    );
    expect(clPdf.pageCount).toBeGreaterThanOrEqual(1);
    const parsed = await PDFDocument.load(clPdf.bytes);
    expect(parsed.getTitle()).toContain('Cover Letter');

    const clDocx = await generateCoverLetterDocx(
      sample,
      cl,
      getTemplateSpec('modern'),
      getAccentSpec('charcoal'),
      'a4'
    );
    expect(clDocx.byteLength).toBeGreaterThan(500);
  });

  it('builds isolated print-only HTML for multi-page resumes and cover letters without Acklet UI chrome', () => {
    const twoPage = createSampleResumeData();
    twoPage.experience.push(
      ...Array.from({ length: 5 }, (_, idx) => ({
        ...twoPage.experience[0],
        id: `exp-print-${idx}`,
        role: `Principal Engineer ${idx + 1}`,
      }))
    );
    const tpl = getTemplateSpec('classic');
    const accent = getAccentSpec('charcoal');
    const resumeHtml = buildPrintableResumeHtml(twoPage, tpl, accent, 'a4', { country: 'IN' });
    const sheetCount = (resumeHtml.match(/class="sheet"/g) ?? []).length;
    expect(sheetCount).toBeGreaterThanOrEqual(2);
    expect(resumeHtml).toContain('@page { size: A4 portrait; margin: 0; }');
    expect(resumeHtml).toContain('Page 1 of');
    expect(resumeHtml).not.toContain('Download PDF');

    const cl = buildCoverLetterFromAnswers(twoPage, {
      companyName: 'Vercel',
      roleTitle: 'Staff Engineer',
      whyCompany: 'Developer workflow craft',
      companyFact: 'Next.js infrastructure',
      hiringManager: '',
      tone: 'formal',
    });
    const clHtml = buildPrintableCoverLetterHtml(twoPage, cl, tpl, accent, 'letter');
    expect(clHtml).toContain('@page { size: letter portrait; margin: 0; }');
    expect(clHtml).toContain('class="cl-sheet"');
    expect(clHtml).toContain('Vercel');
    expect(clHtml).not.toContain('Section breakdown');
  });

  it('supports onboarding 7 templates, Japan-only Rirekisho filtering, 5 ATS-safe palettes, verdicts, and 6 sub-bars', () => {
    expect(RESUME_TEMPLATES.length).toBe(7);

    const inTemplates = getTemplatesForCountry('IN');
    expect(inTemplates.length).toBe(6);
    expect(inTemplates.some((t) => t.id === 'rirekisho')).toBe(false);

    const usTemplates = getTemplatesForCountry('US');
    expect(usTemplates.some((t) => t.id === 'rirekisho')).toBe(false);

    const jpTemplates = getTemplatesForCountry('JP');
    expect(jpTemplates.length).toBe(7);
    expect(jpTemplates.some((t) => t.id === 'rirekisho')).toBe(true);

    for (const tpl of RESUME_TEMPLATES) {
      const palette = getTemplatePalette(tpl.id);
      expect(palette.length).toBe(5);
      expect([
        'ATS-safe',
        'Creative, may not parse well',
        'Formal form, not ATS-safe',
      ]).toContain(tpl.atsBadge);
      expect(tpl.cardArtUrl).toMatch(/^\/assets\/resume-onboarding\/art-/);
      expect(tpl.page.marginXPt).toBeGreaterThanOrEqual(40);
      expect(tpl.bullets.alignment).toBe('left');
      expect(tpl.entries.dateAlignment).toBe('right');
    }

    expect(getOnboardingVerdictHeadline(85)).toBe('Looks strong!');
    expect(getOnboardingVerdictHeadline(84)).toBe("Pretty good! But there's still potential!");
    expect(getOnboardingVerdictHeadline(70)).toBe("Pretty good! But there's still potential!");
    expect(getOnboardingVerdictHeadline(69)).toBe("Good start. Let's make it stronger.");

    const sample = createSampleResumeData();
    const bars = buildOnboardingSubBars(null, null, sample);
    expect(bars.map((b) => b.label)).toEqual([
      'Structure',
      'Content',
      'Formatting',
      'Keywords',
      'Education',
      'Skills',
    ]);
  });
});
