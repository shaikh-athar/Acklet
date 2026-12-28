// apps/tool-resume-builder/src/config/templates.config.ts
import type {
  CountryCode,
  EducationEntry,
  ResumeAccentId,
  ResumeAccentSpec,
  ResumeData,
  ResumeSectionKey,
  ResumeTemplateId,
  ResumeTemplateSpec,
} from './resume.models';

/**
 * Combines optional GPA / Out-of scale and coursework/details into a single deduplicated ATS line.
 */
export function formatEducationSummary(edu: Pick<EducationEntry, 'gpa' | 'gpaOutOf' | 'details'>): string {
  const gpa = (edu.gpa ?? '').trim();
  const outOf = (edu.gpaOutOf ?? '').trim();
  let gpaPart = gpa ? (outOf ? `GPA: ${gpa} / ${outOf}` : `GPA: ${gpa}`) : '';
  let detailsPart = (edu.details ?? '').trim();

  if (detailsPart) {
    // Strip embedded duplicate GPA tokens (with or without scale) from details
    const embeddedGpa = /\b(?:c?gpa)\s*[:\-]?\s*([0-9.]+)(?:\s*\/\s*([0-9.]+))?/gi;
    if (!gpaPart) {
      const m = embeddedGpa.exec(detailsPart);
      if (m) {
        gpaPart = m[2] ? `GPA: ${m[1]} / ${m[2]}` : `GPA: ${m[1]}`;
      }
    }
    detailsPart = detailsPart
      .replace(/\b(?:c?gpa)\s*[:\-]?\s*[0-9.]+(?:\s*\/\s*[0-9.]+)?/gi, '')
      .replace(/^[·|,;\-\s]+|[·|,;\-\s]+$/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return [gpaPart, detailsPart].filter(Boolean).join(' \u00B7 ');
}

export const STANDARD_SECTION_HEADINGS: Record<ResumeSectionKey, string> = {
  summary: 'Summary',
  experience: 'Experience',
  education: 'Education',
  skills: 'Skills',
  projects: 'Projects',
  certifications: 'Certifications',
};

const DEFAULT_PALETTE_IDS: readonly ResumeAccentId[] = [
  'charcoal',
  'navy',
  'slate',
  'forest',
  'burgundy',
];

export const RESUME_TEMPLATES: readonly ResumeTemplateSpec[] = [
  {
    id: 'classic',
    name: 'Classic',
    tagline: 'Serif typography, centered header with thin rule, uppercase headings.',
    countries: 'ALL',
    atsSafe: true,
    atsBadge: 'ATS-safe',
    layoutKind: 'single-column',
    columns: 1,
    page: { marginXPt: 48, marginTopPt: 44, marginBottomPt: 60 },
    header: {
      alignment: 'center',
      style: 'name-rule',
      photoSlot: 'none',
      photoShape: 'rect',
      photoDefaultEnabled: false,
      nameSizePt: 21,
      titleStyle: 'regular',
      dividerStyle: 'thin',
    },
    sections: {
      headingStyle: 'rule-below',
      order: ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'],
      skillsStyle: 'plain-comma',
      gapPt: 10,
    },
    entries: {
      roleTitleWeight: 'bold',
      dateAlignment: 'right',
      companyLineStyle: 'italic-muted',
    },
    bullets: {
      alignment: 'left',
      indentPt: 6,
      hangingIndentPt: 16,
      marker: '\u2022',
    },
    typography: {
      fontFamilyCss: '"Times New Roman", Times, Georgia, serif',
      fontFamilyLabel: 'Times New Roman / Serif',
      pdfFontStyle: 'serif',
      bodySizePt: 10.5,
      lineHeightMultiplier: 1.38,
      maxRecommendedPages: 2,
    },
    fontFamilyCss: '"Times New Roman", Times, Georgia, serif',
    fontFamilyLabel: 'Times New Roman / Serif',
    pdfFontStyle: 'serif',
    bodySizePt: 10.5,
    maxRecommendedPages: 2,
    headerAlign: 'center',
    sectionOrder: ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'],
    headingStyle: 'rule-below',
    paletteIds: DEFAULT_PALETTE_IDS,
    cardArtUrl: '/assets/resume-onboarding/art-peach.svg',
  },
  {
    id: 'modern',
    name: 'Modern Minimal',
    tagline: 'Left-aligned sans-serif, left accent bars, optional top-right circle photo.',
    countries: 'ALL',
    atsSafe: true,
    atsBadge: 'ATS-safe',
    layoutKind: 'single-column',
    columns: 1,
    page: { marginXPt: 48, marginTopPt: 42, marginBottomPt: 60 },
    header: {
      alignment: 'left',
      style: 'plain',
      photoSlot: 'top-right-circle',
      photoShape: 'circle',
      photoDefaultEnabled: false,
      nameSizePt: 20,
      titleStyle: 'muted',
      dividerStyle: 'accent',
    },
    sections: {
      headingStyle: 'accent-left',
      order: ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'],
      skillsStyle: 'plain-comma',
      gapPt: 10,
    },
    entries: {
      roleTitleWeight: 'bold',
      dateAlignment: 'right',
      companyLineStyle: 'italic-muted',
    },
    bullets: {
      alignment: 'left',
      indentPt: 6,
      hangingIndentPt: 16,
      marker: '\u2022',
    },
    typography: {
      fontFamilyCss: 'Arial, Helvetica, sans-serif',
      fontFamilyLabel: 'Arial / Sans-serif',
      pdfFontStyle: 'sans',
      bodySizePt: 10,
      lineHeightMultiplier: 1.36,
      maxRecommendedPages: 1,
    },
    fontFamilyCss: 'Arial, Helvetica, sans-serif',
    fontFamilyLabel: 'Arial / Sans-serif',
    pdfFontStyle: 'sans',
    bodySizePt: 10,
    maxRecommendedPages: 1,
    headerAlign: 'left',
    sectionOrder: ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'],
    headingStyle: 'accent-left',
    paletteIds: ['navy', 'charcoal', 'slate', 'forest', 'burgundy'],
    cardArtUrl: '/assets/resume-onboarding/art-sky.svg',
  },
  {
    id: 'tech',
    name: 'Tech & Engineering',
    tagline: 'Dark header band, plain comma skills line, clean uppercase headings.',
    countries: 'ALL',
    atsSafe: true,
    atsBadge: 'ATS-safe',
    layoutKind: 'single-column',
    columns: 1,
    page: { marginXPt: 44, marginTopPt: 40, marginBottomPt: 60 },
    header: {
      alignment: 'left',
      style: 'dark-band',
      photoSlot: 'in-band',
      photoShape: 'circle',
      photoDefaultEnabled: false,
      nameSizePt: 19,
      titleStyle: 'muted',
      dividerStyle: 'none',
      bandBgHex: '#0F172A',
      bandTextHex: '#F8FAFC',
      bandMutedHex: '#CBD5E1',
    },
    sections: {
      headingStyle: 'uppercase-bar',
      order: ['summary', 'skills', 'experience', 'projects', 'education', 'certifications'],
      skillsStyle: 'plain-comma',
      gapPt: 9,
    },
    entries: {
      roleTitleWeight: 'bold',
      dateAlignment: 'right',
      companyLineStyle: 'italic-muted',
    },
    bullets: {
      alignment: 'left',
      indentPt: 6,
      hangingIndentPt: 16,
      marker: '\u2022',
    },
    typography: {
      fontFamilyCss: 'Arial, Helvetica, sans-serif',
      fontFamilyLabel: 'Arial / Sans-serif',
      pdfFontStyle: 'sans',
      bodySizePt: 10,
      lineHeightMultiplier: 1.34,
      maxRecommendedPages: 2,
    },
    fontFamilyCss: 'Arial, Helvetica, sans-serif',
    fontFamilyLabel: 'Arial / Sans-serif',
    pdfFontStyle: 'sans',
    bodySizePt: 10,
    maxRecommendedPages: 2,
    headerAlign: 'left',
    sectionOrder: ['summary', 'skills', 'experience', 'projects', 'education', 'certifications'],
    headingStyle: 'uppercase-bar',
    paletteIds: ['slate', 'navy', 'charcoal', 'forest', 'burgundy'],
    cardArtUrl: '/assets/resume-onboarding/art-sage.svg',
  },
  {
    id: 'fresher',
    name: 'Fresher & Graduate',
    tagline: 'Education placed before experience with compact sans-serif rhythm.',
    countries: 'ALL',
    atsSafe: true,
    atsBadge: 'ATS-safe',
    layoutKind: 'single-column',
    columns: 1,
    page: { marginXPt: 42, marginTopPt: 38, marginBottomPt: 56 },
    header: {
      alignment: 'center',
      style: 'plain',
      photoSlot: 'none',
      photoShape: 'rect',
      photoDefaultEnabled: false,
      nameSizePt: 19,
      titleStyle: 'muted',
      dividerStyle: 'thin',
    },
    sections: {
      headingStyle: 'subtle-caps',
      order: ['summary', 'education', 'skills', 'projects', 'experience', 'certifications'],
      skillsStyle: 'plain-comma',
      gapPt: 7,
    },
    entries: {
      roleTitleWeight: 'bold',
      dateAlignment: 'right',
      companyLineStyle: 'italic-muted',
    },
    bullets: {
      alignment: 'left',
      indentPt: 5,
      hangingIndentPt: 14,
      marker: '\u2022',
    },
    typography: {
      fontFamilyCss: 'Calibri, Arial, Helvetica, sans-serif',
      fontFamilyLabel: 'Calibri / Sans-serif',
      pdfFontStyle: 'sans',
      bodySizePt: 10,
      lineHeightMultiplier: 1.30,
      maxRecommendedPages: 1,
    },
    fontFamilyCss: 'Calibri, Arial, Helvetica, sans-serif',
    fontFamilyLabel: 'Calibri / Sans-serif',
    pdfFontStyle: 'sans',
    bodySizePt: 10,
    maxRecommendedPages: 1,
    headerAlign: 'center',
    sectionOrder: ['summary', 'education', 'skills', 'projects', 'experience', 'certifications'],
    headingStyle: 'subtle-caps',
    paletteIds: ['navy', 'charcoal', 'forest', 'slate', 'burgundy'],
    cardArtUrl: '/assets/resume-onboarding/art-peach.svg',
  },
  {
    id: 'executive',
    name: 'Executive',
    tagline: 'Serif name with a single gold rule, wider margins, senior hierarchy.',
    countries: 'ALL',
    atsSafe: true,
    atsBadge: 'ATS-safe',
    layoutKind: 'single-column',
    columns: 1,
    page: { marginXPt: 58, marginTopPt: 48, marginBottomPt: 62 },
    header: {
      alignment: 'left',
      style: 'name-rule',
      photoSlot: 'none',
      photoShape: 'rect',
      photoDefaultEnabled: false,
      nameSizePt: 22,
      nameRuleOnly: true,
      fixedRuleHex: '#B45309',
      titleStyle: 'uppercase-subtle',
      dividerStyle: 'accent',
    },
    sections: {
      headingStyle: 'rule-below',
      order: ['summary', 'experience', 'skills', 'education', 'certifications', 'projects'],
      skillsStyle: 'plain-comma',
      gapPt: 11,
    },
    entries: {
      roleTitleWeight: 'bold',
      dateAlignment: 'right',
      companyLineStyle: 'italic-muted',
    },
    bullets: {
      alignment: 'left',
      indentPt: 6,
      hangingIndentPt: 16,
      marker: '\u2022',
    },
    typography: {
      fontFamilyCss: '"Times New Roman", Times, Georgia, serif',
      fontFamilyLabel: 'Times New Roman / Serif',
      pdfFontStyle: 'serif',
      bodySizePt: 10.5,
      lineHeightMultiplier: 1.40,
      maxRecommendedPages: 2,
    },
    fontFamilyCss: '"Times New Roman", Times, Georgia, serif',
    fontFamilyLabel: 'Times New Roman / Serif',
    pdfFontStyle: 'serif',
    bodySizePt: 10.5,
    maxRecommendedPages: 2,
    headerAlign: 'left',
    sectionOrder: ['summary', 'experience', 'skills', 'education', 'certifications', 'projects'],
    headingStyle: 'rule-below',
    paletteIds: ['charcoal', 'navy', 'burgundy', 'slate', 'forest'],
    cardArtUrl: '/assets/resume-onboarding/art-sky.svg',
  },
  {
    id: 'academic',
    name: 'Academic',
    tagline: 'Sans-serif CV ordering publications after education with compact bullets.',
    countries: 'ALL',
    atsSafe: false,
    atsBadge: 'Creative, may not parse well',
    layoutKind: 'two-column',
    columns: 2,
    page: { marginXPt: 44, marginTopPt: 40, marginBottomPt: 58 },
    header: {
      alignment: 'center',
      style: 'plain',
      photoSlot: 'none',
      photoShape: 'rect',
      photoDefaultEnabled: false,
      nameSizePt: 19,
      titleStyle: 'muted',
      dividerStyle: 'thin',
    },
    sections: {
      headingStyle: 'subtle-caps',
      order: ['summary', 'education', 'projects', 'experience', 'certifications', 'skills'],
      skillsStyle: 'plain-comma',
      gapPt: 7,
      publicationsAfterEducation: true,
    },
    entries: {
      roleTitleWeight: 'bold',
      dateAlignment: 'right',
      companyLineStyle: 'italic-muted',
    },
    bullets: {
      alignment: 'left',
      indentPt: 5,
      hangingIndentPt: 14,
      marker: '\u2022',
    },
    typography: {
      fontFamilyCss: 'Arial, Helvetica, sans-serif',
      fontFamilyLabel: 'Arial / Sans-serif',
      pdfFontStyle: 'sans',
      bodySizePt: 10,
      lineHeightMultiplier: 1.28,
      maxRecommendedPages: 2,
    },
    fontFamilyCss: 'Arial, Helvetica, sans-serif',
    fontFamilyLabel: 'Arial / Sans-serif',
    pdfFontStyle: 'sans',
    bodySizePt: 10,
    maxRecommendedPages: 2,
    headerAlign: 'center',
    sectionOrder: ['summary', 'education', 'projects', 'experience', 'certifications', 'skills'],
    headingStyle: 'subtle-caps',
    paletteIds: ['burgundy', 'charcoal', 'navy', 'slate', 'forest'],
    cardArtUrl: '/assets/resume-onboarding/art-amber.svg',
  },
  {
    id: 'rirekisho',
    name: 'Japan Rirekisho',
    tagline: 'Fixed JIS grid form preview with ATS-safe linear text PDF export.',
    countries: ['JP'],
    countryOnly: 'JP',
    atsSafe: false,
    atsBadge: 'Formal form, not ATS-safe',
    layoutKind: 'two-column',
    columns: 2,
    page: { marginXPt: 42, marginTopPt: 38, marginBottomPt: 58 },
    header: {
      alignment: 'left',
      style: 'boxed-grid',
      photoSlot: 'top-right-circle',
      photoShape: 'rect',
      photoDefaultEnabled: true,
      nameSizePt: 18,
      titleStyle: 'muted',
      dividerStyle: 'none',
    },
    sections: {
      headingStyle: 'boxed-header',
      order: ['education', 'experience', 'certifications', 'skills', 'summary', 'projects'],
      skillsStyle: 'plain-comma',
      gapPt: 8,
    },
    entries: {
      roleTitleWeight: 'bold',
      dateAlignment: 'right',
      companyLineStyle: 'regular-muted',
    },
    bullets: {
      alignment: 'left',
      indentPt: 5,
      hangingIndentPt: 14,
      marker: '\u2022',
    },
    typography: {
      fontFamilyCss: 'Arial, Helvetica, sans-serif',
      fontFamilyLabel: 'Sans-serif / Rirekisho',
      pdfFontStyle: 'sans',
      bodySizePt: 10,
      lineHeightMultiplier: 1.32,
      maxRecommendedPages: 2,
    },
    fontFamilyCss: 'Arial, Helvetica, sans-serif',
    fontFamilyLabel: 'Sans-serif / Rirekisho',
    pdfFontStyle: 'sans',
    bodySizePt: 10,
    maxRecommendedPages: 2,
    headerAlign: 'left',
    sectionOrder: ['education', 'experience', 'certifications', 'skills', 'summary', 'projects'],
    headingStyle: 'boxed-header',
    paletteIds: ['charcoal', 'navy', 'slate', 'forest', 'burgundy'],
    cardArtUrl: '/assets/resume-onboarding/art-amber.svg',
  },
];

export const RESUME_ACCENTS: readonly ResumeAccentSpec[] = [
  { id: 'charcoal', label: 'Charcoal', hex: '#111827', textHex: '#18181B', mutedHex: '#475569', ruleHex: '#CBD5E1' },
  { id: 'navy', label: 'Navy', hex: '#1E3A5F', textHex: '#18181B', mutedHex: '#475569', ruleHex: '#CBD5E1' },
  { id: 'slate', label: 'Slate', hex: '#334155', textHex: '#18181B', mutedHex: '#475569', ruleHex: '#CBD5E1' },
  { id: 'forest', label: 'Forest', hex: '#14532D', textHex: '#18181B', mutedHex: '#475569', ruleHex: '#CBD5E1' },
  { id: 'burgundy', label: 'Burgundy', hex: '#6B1D2F', textHex: '#18181B', mutedHex: '#475569', ruleHex: '#CBD5E1' },
];

export function getTemplatesForCountry(country: CountryCode): ResumeTemplateSpec[] {
  return RESUME_TEMPLATES.filter((t) =>
    t.countries === 'ALL' ? true : t.countries.includes(country)
  );
}

export function getTemplatePalette(templateId: ResumeTemplateId): ResumeAccentSpec[] {
  const spec = getTemplateSpec(templateId);
  return spec.paletteIds
    .map((id) => RESUME_ACCENTS.find((a) => a.id === id))
    .filter((a): a is ResumeAccentSpec => Boolean(a));
}

import { stripLeadingBullet } from './text-sanitize.util';
import { sanitizeSkillsList } from './validation.util';

export const RESUME_BUILDER_HANDOFF_KEY = 'acklet.resume-builder.handoff.v1';

export interface ResumeBuilderHandoffPayload {
  data: ResumeData;
  templateId: ResumeTemplateId;
  accentId: ResumeAccentId;
  country: CountryCode;
  createdAt: string;
}

const WEAK_OPENER_REWRITES: ReadonlyArray<[RegExp, string]> = [
  [/^(?:was\s+)?responsible for\s+/i, ''],
  [/^duties included\s+/i, ''],
  [/^tasked with\s+/i, ''],
  [/^helped\s+(?:to\s+)?/i, 'Supported '],
  [/^worked on\s+/i, 'Delivered '],
  [/^assisted\s+(?:in|with)\s+/i, 'Supported '],
];

const PLACEHOLDER_STRIP_RE = /(?:\[add\s+metric\]|\[insert[^\]]*\]|lorem ipsum|tbd|todo)/gi;

function cleanBulletForAts(raw: string): string {
  let line = stripLeadingBullet(raw).replace(PLACEHOLDER_STRIP_RE, '').replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of WEAK_OPENER_REWRITES) {
    if (pattern.test(line)) {
      line = line.replace(pattern, replacement).trim();
      break;
    }
  }
  // Remove leading first-person "I " / "My " opener if present
  line = line.replace(/^(?:I|We)\s+(?:built|led|developed|created|designed|managed|worked|improved)\b/i, (m) =>
    m.replace(/^(?:I|We)\s+/i, '')
  );
  if (!line) return '';
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * Applies deterministic, truth-preserving ATS cleanup to parsed resume data
 * (role header, cleaned bullets, placeholders removed, sanitized skills)
 * without fabricating companies, metrics, or credentials.
 */
export function applyDeterministicAtsFixes(
  source: ResumeData,
  options?: { targetRole?: string }
): ResumeData {
  const copy = structuredClone(source);
  const role = (options?.targetRole ?? copy.personal.targetRole ?? '').trim();
  if (role) {
    copy.personal.targetRole = role;
  }

  copy.summary = copy.summary.replace(PLACEHOLDER_STRIP_RE, '').replace(/\s+/g, ' ').trim();

  copy.experience = copy.experience.map((exp) => ({
    ...exp,
    role: exp.role.trim() || role || exp.role,
    bullets: exp.bullets.map(cleanBulletForAts).filter(Boolean),
  }));

  copy.projects = copy.projects.map((proj) => ({
    ...proj,
    bullets: proj.bullets.map(cleanBulletForAts).filter(Boolean),
  }));

  copy.skills = sanitizeSkillsList(copy.skills).cleaned;
  return copy;
}

export function getTemplateSpec(id: ResumeTemplateId): ResumeTemplateSpec {
  return RESUME_TEMPLATES.find((t) => t.id === id) ?? RESUME_TEMPLATES[0];
}

export interface OnboardingSubBar {
  id: 'structure' | 'content' | 'formatting' | 'keywords' | 'education' | 'skills';
  label: string;
  percent: number;
}

export function getOnboardingVerdictHeadline(score: number): string {
  if (score >= 85) return 'Looks strong!';
  if (score >= 70) return "Pretty good! But there's still potential!";
  return "Good start. Let's make it stronger.";
}

export function getOnboardingVerdictStatus(score: number): string {
  if (score >= 85) return 'Strong ATS foundation';
  if (score >= 70) return 'Good, but not optimized';
  return 'Needs structure & impact fixes';
}

export function buildOnboardingSubBars(
  checker: { subScores: Array<{ id: string; percent: number }> } | null,
  builder: { sectionScores: Array<{ section: string; percent: number }> } | null,
  data: ResumeData
): OnboardingSubBar[] {
  const findCheckerPct = (id: string, fallback: number): number =>
    checker?.subScores.find((s) => s.id === id)?.percent ?? fallback;
  const findBuilderPct = (section: string, fallback: number): number =>
    builder?.sectionScores.find((s) => s.section === section)?.percent ?? fallback;

  const structurePct = findCheckerPct('structure', findBuilderPct('Formatting', 0));
  const contentPct = findCheckerPct('content', findBuilderPct('Experience', 0));
  const formattingPct = findCheckerPct('ats-essentials', findBuilderPct('Formatting', 0));

  const skillsPct = findBuilderPct(
    'Skills',
    data.skills.length >= 6 ? 88 : data.skills.length > 0 ? 60 : 0
  );
  const educationPct = findBuilderPct(
    'Education',
    data.education.length > 0 ? 90 : 0
  );
  const keywordsFallback =
    data.skills.length >= 10 ? 90 : data.skills.length >= 5 ? 72 : data.skills.length > 0 ? 50 : 25;
  const keywordsPct = findBuilderPct('Keywords', keywordsFallback);

  return [
    { id: 'structure', label: 'Structure', percent: Math.round(structurePct) },
    { id: 'content', label: 'Content', percent: Math.round(contentPct) },
    { id: 'formatting', label: 'Formatting', percent: Math.round(formattingPct) },
    { id: 'keywords', label: 'Keywords', percent: Math.round(keywordsPct) },
    { id: 'education', label: 'Education', percent: Math.round(educationPct) },
    { id: 'skills', label: 'Skills', percent: Math.round(skillsPct) },
  ];
}

export function getAccentSpec(id: ResumeAccentId): ResumeAccentSpec {
  return RESUME_ACCENTS.find((a) => a.id === id) ?? RESUME_ACCENTS[0];
}

export function createEmptyResumeData(): ResumeData {
  return {
    personal: {
      fullName: '',
      targetRole: '',
      email: '',
      phone: '',
      city: '',
      linkedin: '',
      portfolio: '',
    },
    summary: '',
    experience: [],
    education: [],
    skills: [],
    projects: [],
    certifications: [],
    rirekisho: {
      furiganaName: '',
      nearestStation: '',
      commuteTime: '',
      motivation: '',
    },
  };
}

/**
 * Single consistent sample profile used across template thumbnails and test fixtures.
 * Explicitly labeled as sample data and never uses a real applicant's identity.
 */
export function createSampleResumeData(): ResumeData {
  return {
    personal: {
      fullName: 'Alex Sample',
      targetRole: 'Senior Frontend Engineer (Sample)',
      email: 'alex.sample@example.com',
      phone: '(415) 555-0194',
      city: 'San Francisco, CA',
      linkedin: 'https://linkedin.com/in/alex-sample',
      portfolio: 'https://alexsample.example.com',
    },
    summary:
      'Frontend Engineer with 6+ years building accessible TypeScript and Angular web applications. Focused on web performance, design systems, and automated testing for high-traffic SaaS products serving over 1.2M monthly users.',
    experience: [
      {
        id: 'exp-1',
        role: 'Senior Frontend Engineer',
        company: 'Northstar Analytics',
        location: 'San Francisco, CA',
        startDate: '2023-02',
        endDate: '',
        isCurrent: true,
        bullets: [
          'Led migration of 14 legacy dashboards to Angular standalone components, cutting initial JS bundle size by 38% and improving LCP from 3.4s to 1.8s.',
          'Built a reusable accessible component library adopted by 5 product squads, reducing duplicate UI code by 45% across 2 releases.',
          'Automated end-to-end Playwright checks in CI/CD, lowering production UI regressions by 62% year over year.',
        ],
      },
      {
        id: 'exp-2',
        role: 'Frontend Engineer',
        company: 'HarborPay Systems',
        location: 'Austin, TX',
        startDate: '2020-06',
        endDate: '2023-01',
        isCurrent: false,
        bullets: [
          'Developed checkout and invoice flows in TypeScript and REST APIs handling $18M in monthly payment volume with 99.98% uptime.',
          'Responsible for optimizing form validation and error recovery, which reduced checkout abandonment by 14%.',
          'Mentored 3 junior engineers through weekly code reviews and pair debugging sessions.',
        ],
      },
    ],
    education: [
      {
        id: 'edu-1',
        degree: 'B.S. in Computer Science',
        school: 'University of Texas at Austin',
        location: 'Austin, TX',
        startDate: '2016-08',
        endDate: '2020-05',
        isCurrent: false,
        gpa: '3.8',
        gpaOutOf: '4.0',
        details: 'Coursework: Data Structures, Databases, Human-Computer Interaction',
      },
    ],
    skills: [
      'TypeScript',
      'JavaScript',
      'Angular',
      'React',
      'HTML5',
      'CSS3',
      'Tailwind CSS',
      'Node.js',
      'REST APIs',
      'GraphQL',
      'Playwright',
      'Vitest',
      'Git',
      'CI/CD',
      'WCAG Accessibility',
      'Web Performance',
    ],
    projects: [
      {
        id: 'proj-1',
        name: 'PulseMetrics Open Source Dashboard',
        techStack: 'TypeScript, Angular, Web Workers',
        link: 'https://github.com/alex-sample/pulsemetrics',
        startDate: '2024-01',
        endDate: '2024-04',
        isCurrent: false,
        bullets: [
          'Engineered a zero-dependency CSV parser in Web Workers processing 250,000 rows in under 1.2 seconds.',
          'Published accessible keyboard-first data grid patterns referenced by 900+ developers on GitHub.',
        ],
      },
    ],
    certifications: [
      {
        id: 'cert-1',
        name: 'AWS Certified Cloud Practitioner',
        issuer: 'Amazon Web Services',
        issueDate: '2024-03',
        credentialId: 'AWS-CCP-88412',
        credentialUrl: 'https://aws.amazon.com/verification',
      },
    ],
  };
}

/**
 * Placeholder sample person strictly for template thumbnails.
 * Uses the unified Alex Sample identity so thumbnails match previews consistently.
 */
export function createTemplateThumbnailSampleData(): ResumeData {
  return createSampleResumeData();
}

export const SAMPLE_JOB_DESCRIPTION = `We are seeking a Senior Frontend Engineer experienced with TypeScript, Angular, React, HTML5, CSS3, REST APIs, and GraphQL. You will architect accessible (WCAG) design systems, optimize Core Web Vitals and web performance, collaborate with product and backend teams using Git and CI/CD, and maintain automated tests with Playwright and Vitest. Experience with Docker, Kubernetes, or SQL is a plus. Strong communication and mentoring skills required.`;
