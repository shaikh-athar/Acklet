// apps/tool-resume-builder/src/utils/tailor.util.ts
// Truth-locked resume tailoring: ONLY reorders or rewords existing user facts,
// produces a diff change log, classifies JD gaps (Have it / Partly have it / Missing),
// and strictly validates outputs against the original profile.

import type {
  ResumeData,
  TailoringChangeItem,
  TailoringGapReport,
  TailoringResult,
} from '../models/resume.models';
import { collectResumePlainText, computeKeywordMatch, extractJobKeywords } from './ats-analyzer.util';
import { stripLeadingBullet } from './text-sanitize.util';

const WEAK_OPENER_REWRITES: Array<{ pattern: RegExp; replacement: string; label: string }> = [
  { pattern: /^responsible for\s+/i, replacement: 'Led ', label: 'Replaced passive "responsible for"' },
  { pattern: /^was responsible for\s+/i, replacement: 'Led ', label: 'Replaced passive "was responsible for"' },
  { pattern: /^helped (?:to\s+|with\s+)?/i, replacement: 'Supported ', label: 'Replaced weak opener "helped"' },
  { pattern: /^assisted (?:in\s+|with\s+)?/i, replacement: 'Contributed to ', label: 'Replaced weak opener "assisted"' },
  { pattern: /^worked on\s+/i, replacement: 'Delivered ', label: 'Replaced vague opener "worked on"' },
  { pattern: /^tasked with\s+/i, replacement: 'Executed ', label: 'Replaced passive "tasked with"' },
];

const NUMBER_TOKEN_RE = /\b\d+(?:[.,]\d+)?%?/g;

function extractNumbers(text: string): string[] {
  return text.match(NUMBER_TOKEN_RE) ?? [];
}

function scoreRelevance(text: string, jdKeywords: string[]): number {
  const lower = text.toLowerCase();
  let score = 0;
  for (const kw of jdKeywords) {
    const clean = kw.toLowerCase().split('/')[0].trim();
    if (clean && lower.includes(clean)) {
      score += 2;
    }
  }
  if (NUMBER_TOKEN_RE.test(text)) score += 1;
  return score;
}

/**
 * Verifies every skill, number, company, and date in tailoredData already existed in source profile.
 */
export function validateTailoredAgainstProfile(
  profile: ResumeData,
  tailored: ResumeData
): { valid: boolean; offendingItems: string[] } {
  const offendingItems: string[] = [];

  const profileSkillsLower = new Set(profile.skills.map((s) => s.trim().toLowerCase()));
  for (const skill of tailored.skills) {
    if (!profileSkillsLower.has(skill.trim().toLowerCase())) {
      offendingItems.push(`Invented skill: ${skill}`);
    }
  }

  const profileCompanies = new Set(
    profile.experience.map((e) => e.company.trim().toLowerCase()).filter(Boolean)
  );
  const profileDates = new Set(
    [
      ...profile.experience.flatMap((e) => [e.startDate.trim(), e.endDate.trim()]),
      ...profile.education.flatMap((e) => [e.startDate.trim(), e.endDate.trim()]),
      ...profile.projects.flatMap((p) => [p.startDate.trim(), p.endDate.trim()]),
    ].filter(Boolean)
  );

  for (const exp of tailored.experience) {
    if (exp.company.trim() && !profileCompanies.has(exp.company.trim().toLowerCase())) {
      offendingItems.push(`Invented employer: ${exp.company}`);
    }
    if (exp.startDate.trim() && !profileDates.has(exp.startDate.trim())) {
      offendingItems.push(`Invented start date: ${exp.startDate}`);
    }
    if (!exp.isCurrent && exp.endDate.trim() && !profileDates.has(exp.endDate.trim())) {
      offendingItems.push(`Invented end date: ${exp.endDate}`);
    }
  }

  const profileNumbers = new Set(extractNumbers(collectResumePlainText(profile)));
  const tailoredNumbers = extractNumbers(collectResumePlainText(tailored));
  for (const num of tailoredNumbers) {
    if (!profileNumbers.has(num)) {
      offendingItems.push(`Invented number: ${num}`);
    }
  }

  return {
    valid: offendingItems.length === 0,
    offendingItems: [...new Set(offendingItems)],
  };
}

/**
 * Generates a truth-locked tailored copy + diff change log + gap report.
 * Missing JD requirements are never added silently to the resume.
 */
export function buildTruthLockedTailoring(
  profile: ResumeData,
  jobDescription: string
): TailoringResult {
  const tailoredData: ResumeData = structuredClone(profile);
  const changeLog: TailoringChangeItem[] = [];
  const jdKeywords = extractJobKeywords(jobDescription);
  const kwMatch = computeKeywordMatch(profile, jobDescription);

  // 1. Reorder existing skills to bubble JD-matched skills first (zero additions)
  if (profile.skills.length > 1 && jdKeywords.length > 0) {
    const scored = profile.skills.map((skill, idx) => ({
      skill,
      idx,
      relevance: scoreRelevance(skill, jdKeywords),
    }));
    const reordered = [...scored]
      .sort((a, b) => b.relevance - a.relevance || a.idx - b.idx)
      .map((s) => s.skill);

    if (reordered.join('|') !== profile.skills.join('|')) {
      tailoredData.skills = reordered;
      changeLog.push({
        id: 'skills-reorder',
        section: 'Skills',
        entryTitle: 'Skills order',
        reason: 'Placed job-relevant skills first without adding unverified skills.',
        beforeText: profile.skills.join(', '),
        afterText: reordered.join(', '),
      });
    }
  }

  // 2. Reorder & optionally strengthen weak openers in existing bullets (preserving facts)
  tailoredData.experience = profile.experience.map((exp) => {
    const bullets = exp.bullets.map(stripLeadingBullet).filter(Boolean);
    if (bullets.length === 0) return { ...exp };

    const rewrittenBullets = bullets.map((orig) => {
      let next = orig;
      let reason = '';

      for (const rule of WEAK_OPENER_REWRITES) {
        if (rule.pattern.test(next)) {
          next = next.replace(rule.pattern, rule.replacement);
          reason = rule.label;
          break;
        }
      }

      if (next !== orig) {
        next = next.charAt(0).toUpperCase() + next.slice(1);
        changeLog.push({
          id: `exp-${exp.id}-opener-${changeLog.length}`,
          section: 'Experience',
          entryTitle: `${exp.role || 'Role'}${exp.company ? ' — ' + exp.company : ''}`,
          reason,
          beforeText: orig,
          afterText: next,
        });
      }

      return next;
    });

    const sorted = [...rewrittenBullets]
      .map((text, idx) => ({ text, idx, rel: scoreRelevance(text, jdKeywords) }))
      .sort((a, b) => b.rel - a.rel || a.idx - b.idx)
      .map((x) => x.text);

    if (sorted.join('\n') !== rewrittenBullets.join('\n')) {
      changeLog.push({
        id: `exp-${exp.id}-order`,
        section: 'Experience',
        entryTitle: `${exp.role || 'Role'}${exp.company ? ' — ' + exp.company : ''}`,
        reason: 'Moved bullets matching job keywords to the top of this role.',
        beforeText: rewrittenBullets.join('\n'),
        afterText: sorted.join('\n'),
      });
    }

    return { ...exp, bullets: sorted };
  });

  // 3. Build 3-bucket gap report: Have it / Partly have it / Missing
  const allBulletsAndProjects = [
    ...profile.experience.flatMap((e) =>
      e.bullets.map((b) => ({ source: `${e.role || 'Role'}: ${stripLeadingBullet(b)}`, text: b }))
    ),
    ...profile.projects.flatMap((p) =>
      p.bullets.map((b) => ({ source: `${p.name || 'Project'}: ${stripLeadingBullet(b)}`, text: b }))
    ),
  ];
  const skillsSetLower = new Set(profile.skills.map((s) => s.trim().toLowerCase()));
  const gapReport: TailoringGapReport = {
    haveIt: [],
    partlyHaveIt: [],
    missing: [],
  };

  if (kwMatch) {
    for (const matched of kwMatch.matched) {
      const cleanToken = matched.toLowerCase().split('/')[0].trim();
      const bulletProof = allBulletsAndProjects.find((item) =>
        item.text.toLowerCase().includes(cleanToken)
      );
      if (bulletProof) {
        gapReport.haveIt.push({ requirement: matched, evidence: bulletProof.source });
      } else if (skillsSetLower.has(cleanToken) || profile.summary.toLowerCase().includes(cleanToken)) {
        gapReport.partlyHaveIt.push({
          requirement: matched,
          note: 'Listed in Skills or Summary, but no experience/project bullet proves hands-on use yet.',
        });
      } else {
        gapReport.partlyHaveIt.push({
          requirement: matched,
          note: 'Mentioned in profile via related synonym; consider adding concrete bullet proof if true.',
        });
      }
    }

    for (const missingKw of kwMatch.missing) {
      gapReport.missing.push({ requirement: missingKw });
    }
  }

  const validation = validateTailoredAgainstProfile(profile, tailoredData);
  return {
    generatedAt: new Date().toISOString(),
    sourceJobDescription: jobDescription,
    tailoredData,
    changeLog,
    gapReport,
    validation,
  };
}
