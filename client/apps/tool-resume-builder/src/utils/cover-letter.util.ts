// apps/tool-resume-builder/src/utils/cover-letter.util.ts
// Generates a strict one-page, fact-locked cover letter strictly from the user's
// resume profile and their guided answers — unknown facts become explicit [placeholders].

import type {
  CoverLetterAnswers,
  CoverLetterDraft,
  ResumeData,
} from '../models/resume.models';
import { stripLeadingBullet } from './text-sanitize.util';

export interface CoverLetterSourceMeta {
  sourceVersionId?: string;
  sourceVersionName?: string;
  sourceMode?: 'jd-based' | 'info-based';
  sourceJobTitleOrSnippet?: string;
  resumeNameLabel?: string;
}

export function buildCoverLetterFromAnswers(
  profile: ResumeData,
  answers: CoverLetterAnswers,
  meta?: CoverLetterSourceMeta
): CoverLetterDraft {
  const placeholdersUsed: string[] = [];

  const company = answers.companyName.trim() || '[Company Name]';
  const role = answers.roleTitle.trim() || profile.personal.targetRole.trim() || '[Target Role]';
  const manager = answers.hiringManager.trim() || '[Hiring Manager Name]';
  const whyCompany = answers.whyCompany.trim();
  const companyFact = answers.companyFact.trim();

  if (!answers.companyName.trim()) placeholdersUsed.push('[Company Name]');
  if (!answers.roleTitle.trim() && !profile.personal.targetRole.trim()) {
    placeholdersUsed.push('[Target Role]');
  }
  if (!answers.hiringManager.trim()) placeholdersUsed.push('[Hiring Manager Name]');
  if (!whyCompany) placeholdersUsed.push('[add why this company interests you]');
  if (!companyFact) placeholdersUsed.push('[add a verified detail about the company]');

  const isWarm = answers.tone === 'warm';
  const greeting = answers.hiringManager.trim()
    ? `Dear ${manager},`
    : isWarm
      ? `Hello ${company} Hiring Team,`
      : `Dear ${manager},`;

  // Ground intro & proof strictly in existing profile facts
  const latestRole = profile.experience[0];
  const topProof = latestRole?.bullets.map(stripLeadingBullet).find(Boolean)
    ?? profile.projects[0]?.bullets.map(stripLeadingBullet).find(Boolean)
    ?? '';
  const topSkills = profile.skills.slice(0, 6).join(', ');

  const openSentence = isWarm
    ? `I'm excited to apply for the ${role} role at ${company}.`
    : `I am writing to express my interest in the ${role} position at ${company}.`;

  const motivationSentence = whyCompany
    ? whyCompany.endsWith('.') ? whyCompany : `${whyCompany}.`
    : 'I am drawn to this opportunity because [add why this company interests you].';

  const companySentence = companyFact
    ? companyFact.endsWith('.') ? `In particular, ${companyFact}` : `In particular, ${companyFact}.`
    : 'I especially appreciate [add a verified detail about the company].';

  const p1 = `${openSentence} ${motivationSentence} ${companySentence}`.trim();

  const backgroundParts: string[] = [];
  if (latestRole?.role && latestRole?.company) {
    backgroundParts.push(
      `Most recently as ${latestRole.role} at ${latestRole.company}, I worked across ${topSkills || '[add relevant skills]'}.`
    );
  } else if (profile.summary.trim()) {
    backgroundParts.push(profile.summary.trim());
  } else {
    placeholdersUsed.push('[add brief background from your profile]');
    backgroundParts.push('My background includes [add brief background from your profile].');
  }

  if (topProof) {
    backgroundParts.push(`For example: ${topProof}`);
  }
  const p2 = backgroundParts.join(' ');

  const closingLine = isWarm
    ? `Thank you for considering my application. I would welcome the chance to discuss how my experience fits the ${role} team at ${company}.`
    : `Thank you for your time and consideration. I welcome the opportunity to discuss how my background aligns with the ${role} role at ${company}.`;

  const signOffName = profile.personal.fullName.trim() || '[Your Name]';
  if (!profile.personal.fullName.trim()) placeholdersUsed.push('[Your Name]');

  return {
    id: `cl-${Date.now().toString(36)}`,
    createdAt: new Date().toISOString(),
    sourceVersionId: meta?.sourceVersionId,
    sourceVersionName: meta?.sourceVersionName,
    sourceMode: meta?.sourceMode ?? 'info-based',
    sourceJobTitleOrSnippet: meta?.sourceJobTitleOrSnippet,
    resumeNameLabel: meta?.resumeNameLabel ?? (profile.personal.fullName.trim() || undefined),
    answers: { ...answers },
    paragraphs: [greeting, p1, p2, closingLine, `Sincerely,\n${signOffName}`],
    placeholdersUsed: [...new Set(placeholdersUsed)],
    accepted: null,
  };
}
