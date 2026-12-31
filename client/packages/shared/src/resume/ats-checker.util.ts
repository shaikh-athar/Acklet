// packages/shared/src/resume/ats-checker.util.ts
// Deterministic ATS Checker scoring, missing-item analysis, top-5 improvements,
// and line-level preview linking built directly on the shared Resume Builder rubric and parser.

import {
  ATS_RUBRIC,
  STOP_WORDS,
  SYNONYM_GROUPS,
  analyzeResumeAts,
  computeKeywordMatch,
  extractJobKeywords,
} from './ats-analyzer.util';
import {
  getCountryCheckerNotes,
  getCountryRule,
  getRecommendedMaxPages,
} from './country-rules.config';
import type {
  AtsSeverity,
  CareerStage,
  CheckerCheckItem,
  CheckerImproveItem,
  CheckerMissingItem,
  CheckerPreviewRef,
  CheckerRubricSpec,
  CheckerSubScore,
  CountryCode,
  ExperienceTenure,
  ParsedUploadResult,
  ResumeCheckerReport,
  ResumeData,
  UploadedFileDiagnostics,
} from './resume.models';

export { ATS_RUBRIC, STOP_WORDS, SYNONYM_GROUPS, extractJobKeywords, computeKeywordMatch };

export const CHECKER_RUBRIC: CheckerRubricSpec = {
  totalMaxPoints: 100,
  categories: [
    {
      id: 'content',
      label: 'Content',
      weightPercent: 45,
      description:
        'Role bullets, measurable numbers, concise line wrapping, summary focus, education completeness, and recognized skills.',
      checks: [
        {
          id: 'summary-length',
          title: 'Focused professional summary',
          maxPoints: 10,
          passCondition: 'Summary is 80–520 characters without prompt/instruction text.',
          failCondition: 'Summary is missing, contains prompt text, or is outside target length.',
        },
        {
          id: 'exp-impact',
          title: 'Quantified impact in bullets',
          maxPoints: 10,
          passCondition: 'At least 45% of experience bullets include numbers or measurable outcomes.',
          failCondition: 'Under 20% of bullets include metrics (softly flagged, 4/10 when >0 bullets).',
        },
        {
          id: 'exp-bullet-length',
          title: 'Concise bullet length (flag > 3 lines)',
          maxPoints: 5,
          passCondition: 'Bullets stay scannable (<= 2 lines, >= 35 chars) with zero >3-line paragraphs.',
          failCondition: 'One or more bullets wrap onto 3+ lines.',
        },
        {
          id: 'edu-check',
          title: 'Education & GPA scale',
          maxPoints: 10,
          passCondition: 'Education entries list degree, school, dates, and explicit scale if GPA shown.',
          failCondition: 'Education missing or GPA entered without its /4.0 or /10 scale.',
        },
        {
          id: 'skills-count',
          title: 'Recognized skills coverage',
          maxPoints: 10,
          passCondition: 'At least 8 recognized tools/skills with zero stray filler words.',
          failCondition: 'Fewer than 4 skills or unrecognized filler tokens present.',
        },
        {
          id: 'cnt-quality-guards',
          title: 'Bullet hygiene (verbs, pronouns, placeholders)',
          maxPoints: 0,
          passCondition: 'Every role has bullets, no repeated weak opening verbs, no first-person pronouns, and no placeholder text.',
          failCondition: 'Deductions up to -10 if roles lack bullets, repeat weak openers, use I/me/my/we/our, or leave placeholder text like "lorem" or "[add metric]".',
        },
      ],
    },
    {
      id: 'ats-essentials',
      label: 'ATS Essentials',
      weightPercent: 30,
      description:
        'Parser-readable contact details, valid links, consistent dates, text-based PDF, clean characters, and country page target.',
      checks: [
        {
          id: 'contact-core',
          title: 'Contact details parsed',
          maxPoints: 11,
          passCondition: 'Parser finds full name (>= 2 chars), valid email, and country-required phone.',
          failCondition: 'Name, valid email, or country-required phone could not be parsed.',
        },
        {
          id: 'contact-links',
          title: 'Location & profile links',
          maxPoints: 4,
          passCondition: 'City/location present and LinkedIn/GitHub links use valid domains.',
          failCondition: 'Invalid domain on profile URL or missing location/profile link.',
        },
        {
          id: 'fmt-links',
          title: 'Readable, valid external links',
          maxPoints: 5,
          passCondition: 'Links have readable anchor text or URLs and valid external domains.',
          failCondition: 'Broken, localhost, or mismatched link domain detected.',
        },
        {
          id: 'fmt-chars',
          title: 'No garbled or unknown characters',
          maxPoints: 5,
          passCondition: 'Zero replacement glyphs (\uFFFD), icon-font PUA symbols, or unusual Unicode.',
          failCondition: 'Garbled encoding glyphs or unsupported symbols found in extracted text.',
        },
        {
          id: 'fmt-length',
          title: 'Length within country target',
          maxPoints: 5,
          passCondition: 'Page count is within the target country and career-stage limit (1–2 pages).',
          failCondition: 'Resume exceeds the recommended page limit for the selected country.',
        },
        {
          id: 'ats-file-hygiene',
          title: 'Text PDF, consistent dates & no image-text',
          maxPoints: 0,
          passCondition: 'File has a real text layer (not scanned), uses one date format across roles, and does not trap text in images/icons.',
          failCondition: 'Scanned PDFs block Structure/Content scoring; mixed date formats (-3) or image/icon text risks (-3) deduct points.',
        },
      ],
    },
    {
      id: 'structure',
      label: 'Structure',
      weightPercent: 15,
      description:
        'Standard headings in logical order, single-column text layout without tables/text boxes, complete role dates, and supporting sections.',
      checks: [
        {
          id: 'exp-dates',
          title: 'Role dates complete',
          maxPoints: 10,
          passCondition: 'All experience entries include start and end (or Present) dates.',
          failCondition: 'Experience missing or roles lack start/end dates.',
        },
        {
          id: 'projects-check',
          title: 'Projects section',
          maxPoints: 3,
          passCondition: 'Relevant projects included with valid links (2/3 baseline when omitted).',
          failCondition: 'Invalid project URL.',
        },
        {
          id: 'certifications-check',
          title: 'Certifications section',
          maxPoints: 2,
          passCondition: 'Relevant certifications included with valid issuer links (1/2 baseline when omitted).',
          failCondition: 'Invalid credential URL.',
        },
        {
          id: 'str-layout-guards',
          title: 'Headings, order, single column & no tables/text boxes',
          maxPoints: 0,
          passCondition: 'Standard headings in logical order, single-column reading flow, and zero layout tables or text boxes.',
          failCondition: 'Missing/misordered headings (-3), tables/text boxes (-5), or multi-column layout (-5).',
        },
      ],
    },
    {
      id: 'job-match',
      label: 'Job match',
      weightPercent: 10,
      description:
        'Keyword alignment against the target job description using shared stop-words and synonym groups.',
      checks: [
        {
          id: 'kw-jd-match',
          title: 'JD keyword alignment',
          maxPoints: 10,
          passCondition: 'At least 70% of extracted JD concepts and synonyms appear in the resume (5/10 neutral baseline when no JD is given).',
          failCondition: 'Under 45% of target JD concepts matched.',
        },
      ],
    },
  ],
};

function severityFromRatio(earned: number, max: number): AtsSeverity {
  if (max === 0) return 'pass';
  const ratio = earned / max;
  if (ratio >= ATS_RUBRIC.sectionStatusThresholds.passRatio) return 'pass';
  if (ratio >= ATS_RUBRIC.sectionStatusThresholds.warnRatio) return 'warn';
  return 'fail';
}

function inferStageAndTenure(data: ResumeData): {
  careerStage: CareerStage;
  experienceTenure: ExperienceTenure;
} {
  if (data.experience.length === 0) {
    return { careerStage: 'fresher', experienceTenure: 'under-10' };
  }
  const years = data.experience
    .map((e) => Number(e.startDate.slice(0, 4)))
    .filter((y) => Number.isFinite(y) && y >= 1970 && y <= 2100);
  if (years.length > 0) {
    const minYear = Math.min(...years);
    const currentYear = new Date().getFullYear();
    if (currentYear - minYear >= 10) {
      return { careerStage: 'experienced', experienceTenure: '10-plus' };
    }
  }
  return { careerStage: 'experienced', experienceTenure: 'under-10' };
}

function findLineRef(
  diagnostics: UploadedFileDiagnostics,
  predicate: (line: UploadedFileDiagnostics['lines'][number]) => boolean,
  fallbackSection?: string
): CheckerPreviewRef | undefined {
  const found = diagnostics.lines.find(predicate);
  if (found) {
    return {
      lineNumber: found.lineNumber,
      sectionHeading: found.section,
      snippet: found.text.slice(0, 80),
    };
  }
  if (fallbackSection) {
    const secLine = diagnostics.lines.find(
      (l) => l.section.toLowerCase() === fallbackSection.toLowerCase()
    );
    if (secLine) {
      return {
        lineNumber: secLine.lineNumber,
        sectionHeading: secLine.section,
        snippet: secLine.text.slice(0, 80),
      };
    }
  }
  return diagnostics.lines[0]
    ? {
        lineNumber: diagnostics.lines[0].lineNumber,
        sectionHeading: diagnostics.lines[0].section,
        snippet: diagnostics.lines[0].text.slice(0, 80),
      }
    : undefined;
}

function roleExpectsCertifications(data: ResumeData, jobDescription: string): boolean {
  const combined = `${data.personal.targetRole} ${jobDescription}`.toLowerCase();
  return /\b(certif|aws|azure|gcp|cloud|security|cissp|cisa|cpa|cfa|pmp|scrum|hipaa|nursing|rn|medical|clinical|devops|kubernetes|cka|salesforce|sap)\b/.test(
    combined
  );
}

/**
 * Evaluates a parsed PDF/DOCX upload deterministically against the shared ATS_RUBRIC
 * and file-level structural/ATS/content checks.
 */
export function evaluateUploadedResumeAts(
  parsed: ParsedUploadResult,
  options?: {
    country?: CountryCode;
    jobDescription?: string;
    fileSizeBytes?: number;
  }
): ResumeCheckerReport {
  const country = options?.country ?? 'US';
  const jobDescription = (options?.jobDescription ?? '').trim();
  const hasJobDescription = jobDescription.length > 0;
  const rule = getCountryRule(country);
  const countryNotes = getCountryCheckerNotes(country);
  const diagnostics: UploadedFileDiagnostics = parsed.diagnostics ?? {
    fileName: parsed.fileName,
    fileType: parsed.fileType,
    fileSizeBytes: options?.fileSizeBytes ?? 0,
    pageCount: 1,
    wordCount: 0,
    isScannedPdf: false,
    rawExtractedText: '',
    pageTexts: [],
    lines: [],
    detectedHeadings: [],
    headingsInLogicalOrder: false,
    hasTablesOrTextBoxes: false,
    tableOrTextBoxReason: '',
    isSingleColumn: true,
    columnLayoutNote: 'Single-column layout.',
    hasImagesOrIconsWithText: false,
    imageOrIconReason: '',
    dateFormatsFound: [],
    datesConsistent: true,
    readableLinks: [],
    garbledTokens: [],
    rolesWithoutBullets: [],
    overThreeLineBullets: [],
    repeatedWeakOpeners: [],
    firstPersonPronouns: [],
    placeholderMatches: [],
  };

  // Scanned PDF guard: do not score Structure or Content on empty text
  if (diagnostics.isScannedPdf) {
    const scannedReason =
      'This PDF has no selectable text layer (it looks like a scanned image). OCR is needed before an ATS can read it, so Structure and Content were not scored on empty text.';
    const scannedCheck: CheckerCheckItem = {
      id: 'ats-scanned-pdf',
      subScoreId: 'ats-essentials',
      title: 'File is a text PDF (OCR check)',
      severity: 'fail',
      pointsEarned: 0,
      pointsMax: 30,
      pointsLost: 30,
      whatWeFound: '0 selectable words were extracted from the PDF text layer.',
      whyItMatters:
        'Applicant Tracking Systems read the embedded text stream. Image-only scanned PDFs appear blank unless OCR is run first.',
      exactFix:
        'Export directly from Word/Google Docs as a text PDF, or run OCR on the PDF and upload the searchable copy.',
      previewRef: { lineNumber: 1, sectionHeading: 'Header', snippet: parsed.fileName },
    };

    const subScores: CheckerSubScore[] = [
      {
        id: 'content',
        label: 'Content',
        weightPercent: 45,
        earned: 0,
        max: 45,
        percent: 0,
        status: 'fail',
        unavailableReason: 'Not scored because the PDF has no selectable text (OCR needed).',
        checks: [],
      },
      {
        id: 'structure',
        label: 'Structure',
        weightPercent: 15,
        earned: 0,
        max: 15,
        percent: 0,
        status: 'fail',
        unavailableReason: 'Not scored because the PDF has no selectable text (OCR needed).',
        checks: [],
      },
      {
        id: 'ats-essentials',
        label: 'ATS Essentials',
        weightPercent: 30,
        earned: 0,
        max: 30,
        percent: 0,
        status: 'fail',
        checks: [scannedCheck],
      },
      {
        id: 'job-match',
        label: 'Job match',
        weightPercent: 10,
        earned: 0,
        max: 10,
        percent: 0,
        status: 'fail',
        unavailableReason: hasJobDescription
          ? 'Not scored because no text could be extracted (OCR needed).'
          : 'Add a job description to see this',
        checks: [],
      },
    ];

    return {
      fileName: parsed.fileName,
      fileType: parsed.fileType,
      country,
      hasJobDescription,
      isScannedBlocked: true,
      scannedReason,
      overallScore: null,
      label: 'OCR needed',
      subScores,
      missingItems: [
        {
          id: 'missing-text-layer',
          item: 'Selectable PDF text layer',
          source: 'ATS baseline',
          whyExpected: 'ATS parsers require machine-readable text; scanned images require OCR first.',
        },
      ],
      topImprovements: [
        {
          id: 'imp-ocr',
          rank: 1,
          subScoreId: 'ats-essentials',
          subScoreLabel: 'ATS Essentials',
          title: 'Convert scanned PDF to selectable text',
          potentialGain: 30,
          exactFix: scannedCheck.exactFix,
          whyItMatters: scannedCheck.whyItMatters,
        },
      ],
      keywordMatch: null,
      countryNotes,
      diagnostics,
      extractedData: parsed.extractedData,
      sharedBuilderReport: null,
      pageCount: diagnostics.pageCount,
      recommendedMaxPages: getRecommendedMaxPages(country, 'experienced', 'under-10'),
      wordCount: 0,
    };
  }

  const data = parsed.extractedData;
  const { careerStage, experienceTenure } = inferStageAndTenure(data);
  const recommendedMaxPages = getRecommendedMaxPages(country, careerStage, experienceTenure);

  // Run the EXACT shared Resume Builder analyzer
  const builderReport = analyzeResumeAts(data, jobDescription, {
    country,
    careerStage,
    experienceTenure,
    pageSize: rule.defaultPageSize,
    showFullUrls: false,
  });

  const findCheck = (id: string) => builderReport.checks.find((c) => c.id === id);

  // ── 1. CONTENT (45 pts / 45%) ──
  const contentChecks: CheckerCheckItem[] = [];

  const summaryChk = findCheck('summary-length');
  if (summaryChk) {
    contentChecks.push({
      id: summaryChk.id,
      subScoreId: 'content',
      title: summaryChk.title,
      severity: summaryChk.severity,
      pointsEarned: summaryChk.pointsEarned,
      pointsMax: summaryChk.pointsMax,
      pointsLost: summaryChk.pointsMax - summaryChk.pointsEarned,
      whatWeFound: summaryChk.whatFound || summaryChk.title,
      whyItMatters: summaryChk.whyItHurts || summaryChk.tip,
      exactFix: summaryChk.exactFix || summaryChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Summary', 'Summary'),
    });
  }

  const impactChk = findCheck('exp-impact');
  if (impactChk) {
    contentChecks.push({
      id: impactChk.id,
      subScoreId: 'content',
      title: impactChk.title,
      severity: impactChk.severity,
      pointsEarned: impactChk.pointsEarned,
      pointsMax: impactChk.pointsMax,
      pointsLost: impactChk.pointsMax - impactChk.pointsEarned,
      whatWeFound: impactChk.whatFound || impactChk.title,
      whyItMatters: impactChk.whyItHurts || impactChk.tip,
      exactFix: impactChk.exactFix || impactChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Experience', 'Experience'),
    });
  }

  const bulletLenChk = findCheck('exp-bullet-length');
  if (bulletLenChk) {
    const overThreeCount = diagnostics.overThreeLineBullets.length;
    const firstOverThree = diagnostics.overThreeLineBullets[0];
    contentChecks.push({
      id: bulletLenChk.id,
      subScoreId: 'content',
      title:
        overThreeCount > 0
          ? `${overThreeCount} bullet${overThreeCount === 1 ? '' : 's'} exceed 3 lines`
          : bulletLenChk.title,
      severity: overThreeCount > 0 ? 'warn' : bulletLenChk.severity,
      pointsEarned: bulletLenChk.pointsEarned,
      pointsMax: bulletLenChk.pointsMax,
      pointsLost: bulletLenChk.pointsMax - bulletLenChk.pointsEarned,
      whatWeFound:
        overThreeCount > 0
          ? `${overThreeCount} bullet(s) exceed 3 lines (~${firstOverThree?.estimatedLines ?? 4} lines).`
          : bulletLenChk.whatFound || bulletLenChk.title,
      whyItMatters: bulletLenChk.whyItHurts || bulletLenChk.tip,
      exactFix:
        overThreeCount > 0
          ? `Split or tighten "${firstOverThree?.text.slice(0, 48)}..." into 1–2 concise lines.`
          : bulletLenChk.exactFix || bulletLenChk.tip,
      previewRef: firstOverThree?.lineNumber
        ? {
            lineNumber: firstOverThree.lineNumber,
            sectionHeading: 'Experience',
            snippet: firstOverThree.text.slice(0, 80),
          }
        : findLineRef(diagnostics, (l) => l.section === 'Experience', 'Experience'),
    });
  }

  const eduChk = findCheck('edu-check');
  if (eduChk) {
    contentChecks.push({
      id: eduChk.id,
      subScoreId: 'content',
      title: eduChk.title,
      severity: eduChk.severity,
      pointsEarned: eduChk.pointsEarned,
      pointsMax: eduChk.pointsMax,
      pointsLost: eduChk.pointsMax - eduChk.pointsEarned,
      whatWeFound: eduChk.whatFound || eduChk.title,
      whyItMatters: eduChk.whyItHurts || eduChk.tip,
      exactFix: eduChk.exactFix || eduChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Education', 'Education'),
    });
  }

  const skillsChk = findCheck('skills-count');
  if (skillsChk) {
    contentChecks.push({
      id: skillsChk.id,
      subScoreId: 'content',
      title: skillsChk.title,
      severity: skillsChk.severity,
      pointsEarned: skillsChk.pointsEarned,
      pointsMax: skillsChk.pointsMax,
      pointsLost: skillsChk.pointsMax - skillsChk.pointsEarned,
      whatWeFound: skillsChk.whatFound || skillsChk.title,
      whyItMatters: skillsChk.whyItHurts || skillsChk.tip,
      exactFix: skillsChk.exactFix || skillsChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Skills', 'Skills'),
    });
  }

  // Additional file-level Content hygiene guards (zero penalty when clean)
  let contentPenalty = 0;

  if (diagnostics.rolesWithoutBullets.length > 0) {
    contentPenalty += 3;
    const first = diagnostics.rolesWithoutBullets[0];
    contentChecks.push({
      id: 'cnt-role-bullets',
      subScoreId: 'content',
      title: `${diagnostics.rolesWithoutBullets.length} role lacks achievement bullets`,
      severity: 'fail',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 3,
      whatWeFound: `"${first.title}" has no bullet points underneath it.`,
      whyItMatters: 'Roles without bullets give ATS keyword matchers and recruiters zero evidence of your work.',
      exactFix: `Add 2–4 concise achievement bullets under "${first.title}".`,
      previewRef: first.lineNumber
        ? { lineNumber: first.lineNumber, sectionHeading: 'Experience', snippet: first.title }
        : findLineRef(diagnostics, (l) => l.section === 'Experience', 'Experience'),
    });
  } else if (data.experience.length > 0) {
    contentChecks.push({
      id: 'cnt-role-bullets',
      subScoreId: 'content',
      title: 'Every role has bullets',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound: `All ${data.experience.length} experience roles include bullet points.`,
      whyItMatters: 'Structured bullets help both ATS keyword scoring and quick recruiter scanning.',
      exactFix: 'Keep 2–5 focused bullets per recent role.',
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Experience', 'Experience'),
    });
  }

  if (diagnostics.repeatedWeakOpeners.length > 0) {
    contentPenalty += 2;
    const rep = diagnostics.repeatedWeakOpeners[0];
    const lineNum = rep.lineNumbers[0];
    contentChecks.push({
      id: 'cnt-weak-openers',
      subScoreId: 'content',
      title: `Repeated weak opening verb ("${rep.verb}")`,
      severity: 'warn',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 2,
      whatWeFound: `Weak opener "${rep.verb}" appears ${rep.count} times across bullets.`,
      whyItMatters: 'Repeating passive phrases like "responsible for" or "helped" hides ownership and impact.',
      exactFix: `Replace "${rep.verb}" with stronger action verbs (e.g., Led, Built, Reduced, Automated).`,
      previewRef: lineNum
        ? { lineNumber: lineNum, sectionHeading: 'Experience', snippet: rep.verb }
        : findLineRef(diagnostics, (l) => l.text.toLowerCase().includes(rep.verb), 'Experience'),
    });
  } else {
    contentChecks.push({
      id: 'cnt-weak-openers',
      subScoreId: 'content',
      title: 'No weak opening verbs repeated across roles',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound: 'No weak opening verb is repeated across multiple roles.',
      whyItMatters: 'Varied action verbs make achievements scannable and impactful.',
      exactFix: 'Continue starting bullets with specific action verbs.',
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Experience', 'Experience'),
    });
  }

  if (diagnostics.firstPersonPronouns.length > 0) {
    contentPenalty += 2;
    const first = diagnostics.firstPersonPronouns[0];
    contentChecks.push({
      id: 'cnt-first-person',
      subScoreId: 'content',
      title: `First-person pronouns found (${diagnostics.firstPersonPronouns.length})`,
      severity: 'warn',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 2,
      whatWeFound: `Found "${first.word}" on line ${first.lineNumber} ("${first.text.slice(0, 60)}").`,
      whyItMatters: 'Standard resumes omit I/me/my/we/our in favor of direct action-verb phrasing.',
      exactFix: 'Remove I/me/my/we/our and start sentences directly with verbs or your title.',
      previewRef: {
        lineNumber: first.lineNumber,
        sectionHeading: 'Experience',
        snippet: first.text.slice(0, 80),
      },
    });
  } else {
    contentChecks.push({
      id: 'cnt-first-person',
      subScoreId: 'content',
      title: 'No first-person pronouns',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound: 'No first-person pronouns (I, me, my, we, our) detected in resume body.',
      whyItMatters: 'Impersonal action-first phrasing matches standard ATS resume style.',
      exactFix: 'Keep bullets free of first-person pronouns.',
    });
  }

  if (diagnostics.placeholderMatches.length > 0) {
    contentPenalty += 3;
    const first = diagnostics.placeholderMatches[0];
    contentChecks.push({
      id: 'cnt-placeholders',
      subScoreId: 'content',
      title: `Placeholder text left in (${diagnostics.placeholderMatches.length})`,
      severity: 'fail',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 3,
      whatWeFound: `Found placeholder "${first.token}" on line ${first.lineNumber}.`,
      whyItMatters: 'Unreplaced template placeholders like "lorem" or "[add metric]" signal an unfinished resume.',
      exactFix: `Replace "${first.token}" on line ${first.lineNumber} with real details or remove it.`,
      previewRef: {
        lineNumber: first.lineNumber,
        sectionHeading: 'Experience',
        snippet: first.text.slice(0, 80),
      },
    });
  } else {
    contentChecks.push({
      id: 'cnt-placeholders',
      subScoreId: 'content',
      title: 'No placeholder text left in',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound: 'No template placeholders ("lorem", "[add metric]", "TBD") detected.',
      whyItMatters: 'Clean, finished copy prevents instant recruiter rejection.',
      exactFix: 'All text appears finalized.',
    });
  }

  const contentBaseEarned =
    (summaryChk?.pointsEarned ?? 0) +
    (impactChk?.pointsEarned ?? 0) +
    (bulletLenChk?.pointsEarned ?? 0) +
    (eduChk?.pointsEarned ?? 0) +
    (skillsChk?.pointsEarned ?? 0);
  const contentMax = 45;
  const contentEarned = Math.max(0, contentBaseEarned - contentPenalty);

  // ── 2. STRUCTURE (15 pts / 15%) ──
  const structureChecks: CheckerCheckItem[] = [];
  const expDatesChk = findCheck('exp-dates');
  const projChk = findCheck('projects-check');
  const certChk = findCheck('certifications-check');

  if (expDatesChk) {
    structureChecks.push({
      id: expDatesChk.id,
      subScoreId: 'structure',
      title: expDatesChk.title,
      severity: expDatesChk.severity,
      pointsEarned: expDatesChk.pointsEarned,
      pointsMax: expDatesChk.pointsMax,
      pointsLost: expDatesChk.pointsMax - expDatesChk.pointsEarned,
      whatWeFound: expDatesChk.whatFound || expDatesChk.title,
      whyItMatters: expDatesChk.whyItHurts || expDatesChk.tip,
      exactFix: expDatesChk.exactFix || expDatesChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Experience', 'Experience'),
    });
  }
  if (projChk) {
    structureChecks.push({
      id: projChk.id,
      subScoreId: 'structure',
      title: projChk.title,
      severity: projChk.severity,
      pointsEarned: projChk.pointsEarned,
      pointsMax: projChk.pointsMax,
      pointsLost: projChk.pointsMax - projChk.pointsEarned,
      whatWeFound: projChk.whatFound || projChk.title,
      whyItMatters: projChk.whyItHurts || projChk.tip,
      exactFix: projChk.exactFix || projChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Projects', 'Projects'),
    });
  }
  if (certChk) {
    structureChecks.push({
      id: certChk.id,
      subScoreId: 'structure',
      title: certChk.title,
      severity: certChk.severity,
      pointsEarned: certChk.pointsEarned,
      pointsMax: certChk.pointsMax,
      pointsLost: certChk.pointsMax - certChk.pointsEarned,
      whatWeFound: certChk.whatFound || certChk.title,
      whyItMatters: certChk.whyItHurts || certChk.tip,
      exactFix: certChk.exactFix || certChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Certifications', 'Certifications'),
    });
  }

  let structurePenalty = 0;

  const coreHeadingsPresent = ['experience', 'education', 'skills'].filter((h) =>
    diagnostics.detectedHeadings.includes(h)
  );
  const headingsOk = coreHeadingsPresent.length >= 3 && diagnostics.headingsInLogicalOrder;
  if (!headingsOk) {
    structurePenalty += 3;
    const missingCore = ['summary', 'experience', 'education', 'skills'].filter(
      (h) => !diagnostics.detectedHeadings.includes(h)
    );
    structureChecks.push({
      id: 'str-headings',
      subScoreId: 'structure',
      title: 'Standard headings & logical order',
      severity: 'warn',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 3,
      whatWeFound:
        missingCore.length > 0
          ? `Detected headings: ${diagnostics.detectedHeadings.join(', ') || 'none'}. Missing standard heading(s): ${missingCore.join(', ')}.`
          : `Detected headings (${diagnostics.detectedHeadings.join(' → ')}) appear out of standard ATS order.`,
      whyItMatters: 'ATS parsers use standard headings (Summary, Experience, Education, Skills) to route text into the right profile fields.',
      exactFix: 'Use plain text headings like Summary, Experience, Education, Skills, Projects, and Certifications in logical top-to-bottom order.',
      previewRef: diagnostics.lines[0]
        ? { lineNumber: diagnostics.lines[0].lineNumber, sectionHeading: diagnostics.lines[0].section }
        : undefined,
    });
  } else {
    structureChecks.push({
      id: 'str-headings',
      subScoreId: 'structure',
      title: 'Standard headings in logical order',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound: `Detected standard headings in order: ${diagnostics.detectedHeadings.join(' → ')}.`,
      whyItMatters: 'Predictable headings let ATS parsers map every section reliably.',
      exactFix: 'Keep using clear, standard section headings.',
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Experience', 'Experience'),
    });
  }

  if (diagnostics.hasTablesOrTextBoxes) {
    structurePenalty += 5;
    structureChecks.push({
      id: 'str-tables',
      subScoreId: 'structure',
      title: 'Tables or text boxes detected',
      severity: 'fail',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 5,
      whatWeFound: diagnostics.tableOrTextBoxReason || 'Sections appear inside tables or floating text boxes.',
      whyItMatters: 'Legacy ATS parsers often skip text boxes or scramble table cells across lines.',
      exactFix: 'Move content out of tables and text boxes into normal single-column paragraphs.',
      previewRef: diagnostics.lines[0]
        ? { lineNumber: diagnostics.lines[0].lineNumber, sectionHeading: diagnostics.lines[0].section }
        : undefined,
    });
  } else {
    structureChecks.push({
      id: 'str-tables',
      subScoreId: 'structure',
      title: 'No tables or text boxes',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound: 'Sections are stored as normal flow text without layout tables or text boxes.',
      whyItMatters: 'Plain flow text avoids scrambled cell extraction in older ATS systems.',
      exactFix: 'Keep sections out of tables and floating frames.',
    });
  }

  if (!diagnostics.isSingleColumn) {
    structurePenalty += 5;
    structureChecks.push({
      id: 'str-single-column',
      subScoreId: 'structure',
      title: 'Multi-column layout detected',
      severity: 'fail',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 5,
      whatWeFound: diagnostics.columnLayoutNote || 'Text coordinates show two or more side-by-side columns.',
      whyItMatters: 'Multi-column layouts frequently interleave left sidebar skills with right-side job descriptions when parsed.',
      exactFix: 'Use a single-column layout from top to bottom so reading order stays linear.',
      previewRef: diagnostics.lines[0]
        ? { lineNumber: diagnostics.lines[0].lineNumber, sectionHeading: diagnostics.lines[0].section }
        : undefined,
    });
  } else {
    structureChecks.push({
      id: 'str-single-column',
      subScoreId: 'structure',
      title: 'Single-column text layout',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound: diagnostics.columnLayoutNote,
      whyItMatters: 'Single-column resumes preserve exact top-to-bottom reading order in every ATS.',
      exactFix: 'Keep your resume single-column.',
    });
  }

  const structureBaseEarned =
    (expDatesChk?.pointsEarned ?? 0) + (projChk?.pointsEarned ?? 0) + (certChk?.pointsEarned ?? 0);
  const structureMax = 15;
  const structureEarned = Math.max(0, structureBaseEarned - structurePenalty);

  // ── 3. ATS ESSENTIALS (30 pts / 30%) ──
  const atsChecks: CheckerCheckItem[] = [];
  const contactCoreChk = findCheck('contact-core');
  const contactLinksChk = findCheck('contact-links');
  const fmtLinksChk = findCheck('fmt-links');
  const fmtCharsChk = findCheck('fmt-chars');
  const fmtLengthChk = findCheck('fmt-length');

  if (contactCoreChk) {
    atsChecks.push({
      id: contactCoreChk.id,
      subScoreId: 'ats-essentials',
      title: contactCoreChk.title,
      severity: contactCoreChk.severity,
      pointsEarned: contactCoreChk.pointsEarned,
      pointsMax: contactCoreChk.pointsMax,
      pointsLost: contactCoreChk.pointsMax - contactCoreChk.pointsEarned,
      whatWeFound: contactCoreChk.whatFound || contactCoreChk.title,
      whyItMatters: contactCoreChk.whyItHurts || contactCoreChk.tip,
      exactFix: contactCoreChk.exactFix || contactCoreChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Header', 'Header'),
    });
  }

  if (contactLinksChk) {
    atsChecks.push({
      id: contactLinksChk.id,
      subScoreId: 'ats-essentials',
      title: contactLinksChk.title,
      severity: contactLinksChk.severity,
      pointsEarned: contactLinksChk.pointsEarned,
      pointsMax: contactLinksChk.pointsMax,
      pointsLost: contactLinksChk.pointsMax - contactLinksChk.pointsEarned,
      whatWeFound: contactLinksChk.whatFound || contactLinksChk.title,
      whyItMatters: contactLinksChk.whyItHurts || contactLinksChk.tip,
      exactFix: contactLinksChk.exactFix || contactLinksChk.tip,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Header', 'Header'),
    });
  }

  if (fmtLinksChk) {
    const unreadableLinks = diagnostics.readableLinks.filter((l) => !l.isReadableText);
    const linksOk = fmtLinksChk.severity === 'pass' && unreadableLinks.length === 0;
    atsChecks.push({
      id: fmtLinksChk.id,
      subScoreId: 'ats-essentials',
      title: linksOk ? 'Links are readable text & valid' : fmtLinksChk.title,
      severity: linksOk ? 'pass' : fmtLinksChk.severity,
      pointsEarned: fmtLinksChk.pointsEarned,
      pointsMax: fmtLinksChk.pointsMax,
      pointsLost: fmtLinksChk.pointsMax - fmtLinksChk.pointsEarned,
      whatWeFound:
        unreadableLinks.length > 0
          ? `${unreadableLinks.length} link(s) lacked readable anchor text.`
          : fmtLinksChk.severity === 'pass'
            ? `Verified ${diagnostics.readableLinks.length} readable link(s) with valid domains.`
            : fmtLinksChk.whatFound || fmtLinksChk.title,
      whyItMatters: fmtLinksChk.whyItHurts || fmtLinksChk.tip,
      exactFix: fmtLinksChk.exactFix || fmtLinksChk.tip,
      previewRef: findLineRef(diagnostics, (l) => /http|linkedin|github/i.test(l.text), 'Header'),
    });
  }

  if (fmtCharsChk) {
    const extraGarbled = diagnostics.garbledTokens.length > 0 && fmtCharsChk.severity === 'pass';
    const charsEarned = extraGarbled ? Math.max(0, fmtCharsChk.pointsMax - 2) : fmtCharsChk.pointsEarned;
    atsChecks.push({
      id: fmtCharsChk.id,
      subScoreId: 'ats-essentials',
      title: extraGarbled
        ? `Garbled or unknown characters found (${diagnostics.garbledTokens.slice(0, 3).join(' ')})`
        : fmtCharsChk.title,
      severity: extraGarbled ? 'warn' : fmtCharsChk.severity,
      pointsEarned: charsEarned,
      pointsMax: fmtCharsChk.pointsMax,
      pointsLost: fmtCharsChk.pointsMax - charsEarned,
      whatWeFound: extraGarbled
        ? `Extracted text contains unusual/unknown tokens: ${diagnostics.garbledTokens.slice(0, 4).join(' ')}.`
        : fmtCharsChk.severity === 'pass'
          ? 'No garbled or unknown characters detected in extracted text.'
          : fmtCharsChk.whatFound || fmtCharsChk.title,
      whyItMatters: fmtCharsChk.whyItHurts || fmtCharsChk.tip,
      exactFix: fmtCharsChk.exactFix || fmtCharsChk.tip,
      previewRef: findLineRef(
        diagnostics,
        (l) => /[\uFFFD\uE000-\uF8FF]/.test(l.text),
        'Header'
      ),
    });
  }

  // Length check uses actual uploaded PDF pageCount (for PDFs) or max(pageCount, layout estimate)
  const actualPageCount =
    parsed.fileType === 'pdf'
      ? diagnostics.pageCount
      : Math.max(diagnostics.pageCount, builderReport.estimatedPages);
  const withinCountryTarget = actualPageCount <= recommendedMaxPages;
  const lengthPoints = withinCountryTarget ? 5 : 0;
  atsChecks.push({
    id: 'fmt-length',
    subScoreId: 'ats-essentials',
    title: withinCountryTarget
      ? `Fits ${rule.name} ${recommendedMaxPages}-page target (${actualPageCount} page${actualPageCount === 1 ? '' : 's'})`
      : `Exceeds ${rule.name} ${recommendedMaxPages}-page target (${actualPageCount} pages)`,
    severity: withinCountryTarget ? 'pass' : 'fail',
    pointsEarned: lengthPoints,
    pointsMax: 5,
    pointsLost: 5 - lengthPoints,
    whatWeFound: `Uploaded file is ${actualPageCount} page${actualPageCount === 1 ? '' : 's'}; target for ${rule.name} is ${recommendedMaxPages} page${recommendedMaxPages === 1 ? '' : 's'}.`,
    whyItMatters:
      fmtLengthChk?.whyItHurts ||
      'Over-length resumes dilute recent impact and exceed country recruiter norms.',
    exactFix: withinCountryTarget
      ? `Length matches ${rule.name} norms.`
      : `Tighten older bullets or trim low-impact lines to fit within ${recommendedMaxPages} page${recommendedMaxPages === 1 ? '' : 's'}.`,
    previewRef: diagnostics.lines[diagnostics.lines.length - 1]
      ? {
          lineNumber: diagnostics.lines[diagnostics.lines.length - 1].lineNumber,
          sectionHeading: diagnostics.lines[diagnostics.lines.length - 1].section,
        }
      : undefined,
  });

  // File-level ATS checks
  let atsPenalty = 0;

  atsChecks.push({
    id: 'ats-text-layer',
    subScoreId: 'ats-essentials',
    title:
      parsed.fileType === 'pdf'
        ? 'Selectable text PDF verified'
        : 'DOCX XML reading order verified',
    severity: 'pass',
    pointsEarned: 0,
    pointsMax: 0,
    pointsLost: 0,
    whatWeFound: `Extracted ${diagnostics.wordCount} readable words across ${actualPageCount} page(s).`,
    whyItMatters: 'ATS parsers require real selectable text rather than scanned images.',
    exactFix: 'File is machine-readable.',
    previewRef: diagnostics.lines[0]
      ? { lineNumber: 1, sectionHeading: diagnostics.lines[0].section }
      : undefined,
  });

  if (!diagnostics.datesConsistent) {
    atsPenalty += 3;
    const formatsList = [...new Set(diagnostics.dateFormatsFound.map((d) => d.format))].join(' and ');
    const secondSample = diagnostics.dateFormatsFound[1];
    atsChecks.push({
      id: 'ats-date-consistency',
      subScoreId: 'ats-essentials',
      title: 'Inconsistent date formats across roles',
      severity: 'warn',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 3,
      whatWeFound: `Mixed date styles detected (${formatsList}).`,
      whyItMatters: 'Mixing formats (e.g. Jan 2022 vs 05/2023) breaks timeline parsers and tenure calculations.',
      exactFix: `Standardize all dates to one format (${rule.dateFormatStyle === 'mm-yyyy' ? 'MM/YYYY' : rule.dateFormatStyle === 'yyyy-mm' ? 'YYYY/MM' : 'MMM YYYY'}).`,
      previewRef: secondSample
        ? { lineNumber: secondSample.lineNumber, sectionHeading: 'Experience', snippet: secondSample.sample }
        : findLineRef(diagnostics, (l) => l.section === 'Experience', 'Experience'),
    });
  } else {
    atsChecks.push({
      id: 'ats-date-consistency',
      subScoreId: 'ats-essentials',
      title: 'Dates consistent across roles',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound:
        diagnostics.dateFormatsFound.length > 0
          ? `All ${diagnostics.dateFormatsFound.length} role/education date tokens use one consistent format (${diagnostics.dateFormatsFound[0].format}).`
          : 'No conflicting date formats detected.',
      whyItMatters: 'Consistent dates keep automated career-timeline calculations accurate.',
      exactFix: 'Keep one consistent date format throughout.',
      previewRef: diagnostics.dateFormatsFound[0]
        ? {
            lineNumber: diagnostics.dateFormatsFound[0].lineNumber,
            sectionHeading: 'Experience',
            snippet: diagnostics.dateFormatsFound[0].sample,
          }
        : undefined,
    });
  }

  if (diagnostics.hasImagesOrIconsWithText) {
    atsPenalty += 3;
    atsChecks.push({
      id: 'ats-image-text',
      subScoreId: 'ats-essentials',
      title: 'Images or icons detected in document',
      severity: 'warn',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 3,
      whatWeFound:
        diagnostics.imageOrIconReason ||
        'Embedded images or icon graphics found; text inside images is invisible to ATS.',
      whyItMatters: 'ATS systems cannot read contact icons, skill bars, or text embedded in graphics.',
      exactFix: 'Replace icon/graphic labels (like phone/mail icons or skill charts) with plain text.',
      previewRef: diagnostics.lines[0]
        ? { lineNumber: 1, sectionHeading: 'Header' }
        : undefined,
    });
  } else {
    atsChecks.push({
      id: 'ats-image-text',
      subScoreId: 'ats-essentials',
      title: 'No images or icons carrying text',
      severity: 'pass',
      pointsEarned: 0,
      pointsMax: 0,
      pointsLost: 0,
      whatWeFound: 'No multi-graphic or icon-only text containers detected.',
      whyItMatters: 'Plain text labels guarantee contact details and headings are parsed.',
      exactFix: 'Keep text free of graphic skill bars or icon-only labels.',
    });
  }

  const charsEarnedVal = atsChecks.find((c) => c.id === 'fmt-chars')?.pointsEarned ?? (fmtCharsChk?.pointsEarned ?? 0);
  const atsBaseEarned =
    (contactCoreChk?.pointsEarned ?? 0) +
    (contactLinksChk?.pointsEarned ?? 0) +
    (fmtLinksChk?.pointsEarned ?? 0) +
    charsEarnedVal +
    lengthPoints;
  const atsMax = 30;
  const atsEarned = Math.max(0, atsBaseEarned - atsPenalty);

  // ── 4. JOB MATCH (10 pts / 10%) ──
  const keywordMatch = hasJobDescription ? computeKeywordMatch(data, jobDescription) : null;
  const jobMatchChecks: CheckerCheckItem[] = [];
  let jobEarned = 5;
  const jobMax = 10;

  if (!hasJobDescription || !keywordMatch) {
    jobEarned = 5; // Matches Resume Builder neutral baseline (kw-jd-missing: 5/10)
    jobMatchChecks.push({
      id: 'kw-jd-missing',
      subScoreId: 'job-match',
      title: 'Add a job description to see this',
      severity: 'warn',
      pointsEarned: 5,
      pointsMax: 10,
      pointsLost: 5,
      whatWeFound: 'No target job description was provided (using 5/10 neutral baseline).',
      whyItMatters: 'ATS ranking compares your resume keywords and synonyms directly against the job posting.',
      exactFix: 'Paste a job description to see matched and missing keywords.',
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Skills', 'Skills'),
    });
  } else {
    jobEarned = Math.round((keywordMatch.matchPercent / 100) * 10);
    const kwSeverity: AtsSeverity =
      keywordMatch.matchPercent >= 70 ? 'pass' : keywordMatch.matchPercent >= 45 ? 'warn' : 'fail';
    jobMatchChecks.push({
      id: 'kw-jd-match',
      subScoreId: 'job-match',
      title: `Matched ${keywordMatch.matched.length} of ${keywordMatch.totalKeywords} JD keywords (${keywordMatch.matchPercent}%)`,
      severity: kwSeverity,
      pointsEarned: jobEarned,
      pointsMax: 10,
      pointsLost: 10 - jobEarned,
      whatWeFound: `Matched ${keywordMatch.matched.length}/${keywordMatch.totalKeywords} concepts. Missing: ${keywordMatch.missing.slice(0, 6).join(', ') || 'none'}.`,
      whyItMatters: 'Applicant Tracking Systems score resumes higher when verified job skills and recognized synonyms appear in context.',
      exactFix:
        keywordMatch.missing.length > 0
          ? `Add missing skills that you genuinely have (${keywordMatch.missing.slice(0, 4).join(', ')}) to Skills or Experience bullets.`
          : 'Strong keyword alignment with the target job description.',
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Skills', 'Skills'),
    });
  }

  const subScores: CheckerSubScore[] = [
    {
      id: 'content',
      label: 'Content',
      weightPercent: 45,
      earned: contentEarned,
      max: contentMax,
      percent: Math.round((contentEarned / contentMax) * 100),
      status: severityFromRatio(contentEarned, contentMax),
      checks: contentChecks,
    },
    {
      id: 'structure',
      label: 'Structure',
      weightPercent: 15,
      earned: structureEarned,
      max: structureMax,
      percent: Math.round((structureEarned / structureMax) * 100),
      status: severityFromRatio(structureEarned, structureMax),
      checks: structureChecks,
    },
    {
      id: 'ats-essentials',
      label: 'ATS Essentials',
      weightPercent: 30,
      earned: atsEarned,
      max: atsMax,
      percent: Math.round((atsEarned / atsMax) * 100),
      status: severityFromRatio(atsEarned, atsMax),
      checks: atsChecks,
    },
    {
      id: 'job-match',
      label: 'Job match',
      weightPercent: 10,
      earned: jobEarned,
      max: jobMax,
      percent: Math.round((jobEarned / jobMax) * 100),
      status: hasJobDescription ? severityFromRatio(jobEarned, jobMax) : 'warn',
      unavailableReason: hasJobDescription ? undefined : 'Add a job description to see this',
      checks: jobMatchChecks,
    },
  ];

  // Overall score = weighted sum of sub-scores (exact 0–100 matching ATS_RUBRIC)
  const overallScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (contentEarned / contentMax) * 45 +
          (structureEarned / structureMax) * 15 +
          (atsEarned / atsMax) * 30 +
          (jobEarned / jobMax) * 10
      )
    )
  );

  // ── MISSING SECTION (country standard + JD expectations, never inventing content) ──
  const missingItems: CheckerMissingItem[] = [];

  if (!data.personal.linkedin.trim()) {
    missingItems.push({
      id: 'miss-linkedin',
      item: 'LinkedIn profile link',
      source: 'ATS baseline',
      whyExpected: 'Most ATS profiles and recruiters expect a clickable linkedin.com/in/... link in your contact header.',
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Header', 'Header'),
    });
  }
  if (!data.personal.phone.trim() && rule.personalFields.phone.visibility === 'required') {
    missingItems.push({
      id: 'miss-phone',
      item: `Phone number (${rule.name} standard)`,
      source: 'Country standard',
      whyExpected: `${rule.name} applications typically require a reachable phone number in the contact header.`,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Header', 'Header'),
    });
  }
  if (!data.personal.city.trim() && rule.personalFields.city.visibility === 'required') {
    missingItems.push({
      id: 'miss-city',
      item: `${rule.personalFields.city.label} (${rule.name} standard)`,
      source: 'Country standard',
      whyExpected: `${rule.name} employers expect your city/location in the header for location screening.`,
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Header', 'Header'),
    });
  }

  for (const exp of data.experience) {
    if (!exp.startDate || (!exp.isCurrent && !exp.endDate)) {
      missingItems.push({
        id: `miss-date-${exp.id}`,
        item: `Complete dates on "${exp.role || exp.company || 'role'}"`,
        source: 'ATS baseline',
        whyExpected: 'ATS tenure calculators expect a clear start and end (or Present) date on every role.',
        previewRef: findLineRef(
          diagnostics,
          (l) => Boolean(exp.role && l.text.includes(exp.role)),
          'Experience'
        ),
      });
    }
  }

  if (!data.summary.trim()) {
    missingItems.push({
      id: 'miss-summary',
      item: `${rule.summaryHeadingLabel} section`,
      source: 'Country standard',
      whyExpected: `A short 2–3 sentence ${rule.summaryHeadingLabel.toLowerCase()} gives ATS and recruiters immediate role context.`,
    });
  }
  if (data.skills.length === 0) {
    missingItems.push({
      id: 'miss-skills',
      item: 'Skills section',
      source: 'ATS baseline',
      whyExpected: 'A dedicated Skills list improves exact keyword extraction across ATS parsers.',
    });
  }
  if (data.certifications.length === 0 && roleExpectsCertifications(data, jobDescription)) {
    missingItems.push({
      id: 'miss-certs',
      item: 'Certifications section',
      source: hasJobDescription ? 'Job description' : 'ATS baseline',
      whyExpected: 'Your target role or job description mentions certifications/credentials that hiring teams commonly verify.',
    });
  }
  if (hasJobDescription && keywordMatch && keywordMatch.missing.length > 0) {
    missingItems.push({
      id: 'miss-jd-keywords',
      item: `Missing JD keywords: ${keywordMatch.missing.slice(0, 6).join(', ')}`,
      source: 'Job description',
      whyExpected: 'These terms appear in the target job description; add only the ones you genuinely possess.',
      previewRef: findLineRef(diagnostics, (l) => l.section === 'Skills', 'Skills'),
    });
  }

  // ── IMPROVE SECTION (Top 5 changes ordered by biggest score impact first) ──
  const allChecks = subScores.flatMap((s) =>
    s.checks.map((chk) => ({ chk, subScoreLabel: s.label }))
  );
  const improvable = allChecks
    .filter(({ chk }) => chk.id !== 'kw-jd-missing' && (chk.pointsLost > 0 || chk.severity !== 'pass'))
    .sort((a, b) => {
      if (b.chk.pointsLost !== a.chk.pointsLost) return b.chk.pointsLost - a.chk.pointsLost;
      const sevRank = { fail: 2, warn: 1, pass: 0 };
      return sevRank[b.chk.severity] - sevRank[a.chk.severity];
    })
    .slice(0, 5);

  const topImprovements: CheckerImproveItem[] = improvable.map(({ chk, subScoreLabel }, idx) => ({
    id: `imp-${chk.id}`,
    rank: idx + 1,
    subScoreId: chk.subScoreId,
    subScoreLabel,
    title: chk.title,
    potentialGain: chk.pointsLost,
    exactFix: chk.exactFix,
    whyItMatters: chk.whyItMatters,
    previewRef: chk.previewRef,
  }));

  return {
    fileName: parsed.fileName,
    fileType: parsed.fileType,
    country,
    hasJobDescription,
    isScannedBlocked: false,
    overallScore,
    label:
      overallScore >= ATS_RUBRIC.overallLabels.strongMin
        ? 'Strong'
        : overallScore >= ATS_RUBRIC.overallLabels.goodMin
          ? 'Good'
          : 'Needs work',
    subScores,
    missingItems,
    topImprovements,
    keywordMatch,
    countryNotes,
    diagnostics,
    extractedData: data,
    sharedBuilderReport: builderReport,
    pageCount: actualPageCount,
    recommendedMaxPages,
    wordCount: diagnostics.wordCount,
  };
}
