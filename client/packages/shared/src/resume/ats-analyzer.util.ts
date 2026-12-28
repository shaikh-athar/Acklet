// apps/tool-resume-builder/src/utils/ats-analyzer.util.ts
import type {
  AtsCheckItem,
  AtsReport,
  AtsSectionScore,
  AtsSeverity,
  BulletSuggestion,
  CareerStage,
  CountryCode,
  ExperienceTenure,
  KeywordMatchResult,
  ResumeAccentId,
  ResumeData,
  ResumePageSize,
  ResumeSectionKey,
  ResumeTemplateId,
} from './resume.models';
import { getCountryRule, getRecommendedMaxPages } from './country-rules.config';
import { getAccentSpec, getTemplateSpec } from './templates.config';
import { getCareerStageSectionOrder } from './wizard-steps.config';
import { buildResumeLayout, wrapLayoutLines } from './resume-layout.util';
import { findUnusualCharacters, stripLeadingBullet } from './text-sanitize.util';
import {
  KNOWN_SKILLS_SET,
  getUrlDomainWarning,
  isValidEmail,
  isValidPhone,
  looksLikePromptOrInstructions,
  sanitizeSkillsList,
} from './validation.util';

export interface AtsRubricCheckSpec {
  id: string;
  title: string;
  maxPoints: number;
  scoringRule: string;
}

export interface AtsRubricCategorySpec {
  section: AtsCheckItem['section'];
  maxPoints: number;
  description: string;
  checks: readonly AtsRubricCheckSpec[];
}

export interface AtsRubricSpec {
  totalMaxPoints: number;
  overallLabels: {
    strongMin: number;
    goodMin: number;
  };
  sectionStatusThresholds: {
    passRatio: number;
    warnRatio: number;
  };
  categories: readonly AtsRubricCategorySpec[];
}

export const ATS_RUBRIC: AtsRubricSpec = {
  totalMaxPoints: 100,
  overallLabels: {
    strongMin: 80,
    goodMin: 60,
  },
  sectionStatusThresholds: {
    passRatio: 0.85,
    warnRatio: 0.5,
  },
  categories: [
    {
      section: 'Contact',
      maxPoints: 15,
      description: 'Valid header name, email, country-required phone/city, and verified profile links.',
      checks: [
        {
          id: 'contact-core',
          title: 'Core contact details',
          maxPoints: 11,
          scoringRule: 'Name (4) + valid email (4) + phone (3 if valid, 2 if optional & omitted).',
        },
        {
          id: 'contact-links',
          title: 'City & profile links',
          maxPoints: 4,
          scoringRule: '0 if LinkedIn/Portfolio domain warning; else city (2) + valid LinkedIn/GitHub link (2).',
        },
      ],
    },
    {
      section: 'Summary',
      maxPoints: 10,
      description: 'Concise 2–3 sentence career overview without prompt text.',
      checks: [
        {
          id: 'summary-length',
          title: 'Summary quality & length',
          maxPoints: 10,
          scoringRule: '0 if empty or prompt text; 10 for 80–520 chars; 6 otherwise.',
        },
      ],
    },
    {
      section: 'Experience',
      maxPoints: 25,
      description: 'Complete timeline dates, measurable outcomes, and scannable bullet length.',
      checks: [
        {
          id: 'exp-dates',
          title: 'Role dates complete',
          maxPoints: 10,
          scoringRule: 'Proportional to roles with start and end/current dates.',
        },
        {
          id: 'exp-impact',
          title: 'Quantified impact bullets',
          maxPoints: 10,
          scoringRule: '10 if >=45% bullets include metrics; 7 if >=20%; 4 if >0 bullets; 0 if empty.',
        },
        {
          id: 'exp-bullet-length',
          title: 'Concise bullet wrapping',
          maxPoints: 5,
          scoringRule: '5 if all bullets wrap <=2 lines and >=35 chars; 4 if <=2 lines; 1 if any 3+ line bullet.',
        },
      ],
    },
    {
      section: 'Education',
      maxPoints: 10,
      description: 'Degree entries with completion dates and explicit GPA/CGPA scales.',
      checks: [
        {
          id: 'edu-check',
          title: 'Education & GPA scale',
          maxPoints: 10,
          scoringRule: '10 if dated & GPA scale present; 7 if missing dates; 5 if GPA lacks scale; 0 if empty.',
        },
      ],
    },
    {
      section: 'Skills',
      maxPoints: 10,
      description: 'Recognized, role-relevant tools without filler or stray tokens.',
      checks: [
        {
          id: 'skills-count',
          title: 'Skills coverage & hygiene',
          maxPoints: 10,
          scoringRule: '10 for >=8 skills (7 for >=4, 4 for >=1), minus 2 pts per unrecognized token.',
        },
      ],
    },
    {
      section: 'Projects',
      maxPoints: 3,
      description: 'Optional hands-on projects with valid repository or demo URLs.',
      checks: [
        {
          id: 'projects-check',
          title: 'Projects & valid URLs',
          maxPoints: 3,
          scoringRule: '3 if valid projects present; 2 if none added; 1 if a project URL has a warning.',
        },
      ],
    },
    {
      section: 'Certifications',
      maxPoints: 2,
      description: 'Optional licenses/certifications with valid issuer verification links.',
      checks: [
        {
          id: 'certifications-check',
          title: 'Certifications & issuer links',
          maxPoints: 2,
          scoringRule: '2 if valid certifications present; 1 if none added; 0 if a credential URL is invalid.',
        },
      ],
    },
    {
      section: 'Formatting',
      maxPoints: 15,
      description: 'WinAnsi-safe plain text, country/stage page target adherence, and clean external URLs.',
      checks: [
        {
          id: 'fmt-chars',
          title: 'ATS-safe plain text',
          maxPoints: 5,
          scoringRule: '0 if prompt text; else 5 minus 2 per unusual symbol and 3 if unknown skills exist.',
        },
        {
          id: 'fmt-length',
          title: 'Target page length',
          maxPoints: 5,
          scoringRule: '5 if rendered pages <= country/stage recommended limit; 0 if exceeded.',
        },
        {
          id: 'fmt-links',
          title: 'External link validity',
          maxPoints: 5,
          scoringRule: '5 if zero domain/URL warnings across all sections; 0 otherwise.',
        },
      ],
    },
    {
      section: 'Keywords',
      maxPoints: 10,
      description: 'Alignment against extracted Job Description concepts and synonyms.',
      checks: [
        {
          id: 'kw-jd-match',
          title: 'JD keyword alignment',
          maxPoints: 10,
          scoringRule: '5/10 neutral baseline when no JD is pasted; otherwise round((matchPercent/100) * 10).',
        },
      ],
    },
  ],
};

const SHORT_BULLET_CHARS = 35;

export const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'at', 'by', 'for', 'with',
  'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
  'to', 'from', 'up', 'down', 'in', 'out', 'on', 'off', 'over', 'under', 'again', 'further', 'once',
  'here', 'there', 'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such',
  'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 's', 't', 'can', 'will',
  'just', 'don', 'should', 'now', 'we', 'you', 'your', 'our', 'are', 'is', 'was', 'were', 'be',
  'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'that', 'this', 'these', 'those',
  'as', 'of', 'it', 'its', 'they', 'their', 'them', 'who', 'what', 'which', 'would', 'could',
  'may', 'might', 'must', 'shall', 'hiring', 'seeking', 'looking', 'role', 'team', 'teams', 'work',
  'working', 'experience', 'experienced', 'years', 'year', 'plus', 'strong', 'skills', 'skill',
  'required', 'preferred', 'bonus', 'ideal', 'ability', 'knowledge', 'familiarity', 'proficiency',
  'understanding', 'using', 'used', 'via', 'including', 'across', 'within', 'well', 'also', 'build',
  'building', 'create', 'creating', 'develop', 'developing', 'design', 'designing', 'implement',
  'implementing', 'maintain', 'maintaining', 'collaborate', 'responsible', 'duties', 'job',
  'position', 'candidate', 'company', 'great', 'good', 'excellent', 'fast', 'new', 'high',
  'senior', 'junior', 'lead', 'staff', 'principal', 'engineer', 'developer', 'manager',
  'architect', 'analyst', 'specialist', 'core', 'standards', 'similar', 'product', 'scalable',
  'scale', 'ensure', 'deliver', 'help', 'join', 'remote', 'hybrid', 'onsite', 'full-time',
]);

export interface SynonymGroup {
  label: string;
  terms: string[];
  caseSensitiveTerms?: string[];
}

export const SYNONYM_GROUPS: SynonymGroup[] = [
  { label: 'WCAG / Accessibility', terms: ['wcag', 'accessibility', 'a11y', 'aria'] },
  {
    label: 'CI/CD',
    terms: ['ci/cd', 'continuous integration', 'continuous delivery', 'github actions', 'gitlab ci', 'jenkins'],
  },
  { label: 'TypeScript', terms: ['typescript', 'ts'] },
  { label: 'JavaScript', terms: ['javascript', 'js', 'ecmascript'] },
  { label: 'PostgreSQL', terms: ['postgresql', 'postgres', 'psql'] },
  { label: 'Kubernetes', terms: ['kubernetes', 'k8s'] },
  { label: 'REST APIs', terms: ['rest apis', 'rest api', 'restful apis', 'restful'] },
  { label: 'AWS', terms: ['aws', 'amazon web services'] },
  { label: 'GCP', terms: ['gcp', 'google cloud platform', 'google cloud'] },
  { label: 'Azure', terms: ['azure', 'microsoft azure'] },
  { label: 'Automated Testing', terms: ['playwright', 'cypress', 'jest', 'vitest', 'e2e testing', 'unit testing'] },
  { label: 'Design Systems', terms: ['design systems', 'design system', 'component library'] },
  { label: 'Microservices', terms: ['microservices', 'microservice'] },
  { label: 'Agile / Scrum', terms: ['agile', 'scrum', 'kanban'] },
  { label: 'Web Performance', terms: ['web performance', 'core web vitals', 'lighthouse'] },
  { label: 'HTML5', terms: ['html5', 'html'] },
  { label: 'CSS3', terms: ['css3', 'css'] },
  { label: 'Tailwind CSS', terms: ['tailwind css', 'tailwind'] },
  { label: 'Node.js', terms: ['node.js', 'nodejs'] },
  { label: 'C++', terms: ['c++'] },
  { label: 'C#', terms: ['c#'] },
  { label: '.NET', terms: ['.net', 'asp.net', 'dotnet'] },
  { label: 'Go', terms: ['golang'], caseSensitiveTerms: ['Go'] },
  { label: 'React', terms: ['react', 'reactjs'] },
  { label: 'Angular', terms: ['angular'] },
  { label: 'Java', terms: ['java'] },
  { label: 'Spring Boot', terms: ['spring boot', 'spring'] },
  { label: 'Python', terms: ['python'] },
  { label: 'Docker', terms: ['docker'] },
  { label: 'Redis', terms: ['redis'] },
  { label: 'GraphQL', terms: ['graphql'] },
  { label: 'Terraform', terms: ['terraform'] },
  { label: 'Git', terms: ['git'] },
  { label: 'SQL', terms: ['sql'] },
  { label: 'Figma', terms: ['figma'] },
  { label: 'Tableau', terms: ['tableau'] },
  { label: 'Power BI', terms: ['power bi'] },
  { label: 'Excel', terms: ['excel'] },
  { label: 'SAP', terms: ['sap'] },
  { label: 'HIPAA', terms: ['hipaa'] },
  { label: 'Auditing', terms: ['auditing', 'audit', 'audits', 'sox auditing'] },
  { label: 'Forecasting', terms: ['forecasting', 'forecast', 'financial forecasting'] },
  { label: 'Budgeting', terms: ['budgeting', 'budget', 'budgets'] },
  { label: 'Accounting', terms: ['accounting', 'gaap', 'general ledger'] },
  { label: 'Compliance', terms: ['compliance', 'regulatory compliance'] },
  { label: 'Financial Modeling', terms: ['financial modeling', 'dcf', 'variance analysis'] },
  { label: 'Operations Management', terms: ['operations management', 'operational excellence'] },
  { label: 'EHR / EMR', terms: ['ehr', 'emr', 'epic', 'cerner', 'hl7', 'fhir'] },
];

const NON_SKILL_UPPER = new Set([
  'US', 'UK', 'GB', 'IN', 'DE', 'JP', 'CA', 'AU', 'SG', 'AE', 'NL', 'FR',
  'IS', 'OR', 'ON', 'AT', 'TO', 'BY', 'WE', 'NO', 'SO', 'IF', 'AS', 'OF',
  'AM', 'AN', 'BE', 'DO', 'HE', 'ME', 'MY', 'UP', 'OK', 'TV', 'ID', 'HR',
  'VP', 'CEO', 'CTO', 'COO', 'CFO', 'LLC', 'INC', 'USA', 'THE', 'AND', 'FOR',
]);

export const WEAK_OPENERS: Array<{ pattern: RegExp; replacement: string; label: string }> = [
  { pattern: /^responsible for\s+/i, replacement: 'Led ', label: 'Passive opener ("responsible for")' },
  { pattern: /^was responsible for\s+/i, replacement: 'Led ', label: 'Passive opener ("was responsible for")' },
  { pattern: /^helped (?:to\s+|with\s+)?/i, replacement: 'Supported ', label: 'Weak opener ("helped")' },
  { pattern: /^assisted (?:in\s+|with\s+)?/i, replacement: 'Contributed to ', label: 'Weak opener ("assisted")' },
  { pattern: /^worked on\s+/i, replacement: 'Delivered ', label: 'Vague opener ("worked on")' },
  { pattern: /^tasked with\s+/i, replacement: 'Executed ', label: 'Passive opener ("tasked with")' },
  { pattern: /^handled\s+/i, replacement: 'Managed ', label: 'Generic opener ("handled")' },
  { pattern: /^did\s+/i, replacement: 'Executed ', label: 'Weak opener ("did")' },
  { pattern: /^made\s+/i, replacement: 'Built ', label: 'Weak opener ("made")' },
  { pattern: /^involved in\s+/i, replacement: 'Collaborated on ', label: 'Passive opener ("involved in")' },
];

const METRIC_RE = /\d+\s*(?:%|\+|x|k|m|b|ms|s|sec|seconds|min|hours|days|users|customers|clients|engineers|teams|projects|tickets|rows|pages|endpoints)?/i;
const PASSIVE_RE = /\b(?:was|were|been|being)\s+[a-z]+ed\b/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function termAppearsInText(text: string, term: string, caseSensitive = false): boolean {
  const prefixBoundary = term.startsWith('.') ? '(?<![a-z0-9])' : '(?<![a-z0-9+#.])';
  const suffixBoundary = '(?![a-z0-9+#])';
  const flags = caseSensitive ? '' : 'i';
  const re = new RegExp(`${prefixBoundary}${escapeRegex(term)}${suffixBoundary}`, flags);
  return re.test(text);
}

function synonymGroupMatches(text: string, group: SynonymGroup): boolean {
  if (group.terms.some((t) => termAppearsInText(text, t))) return true;
  if (group.caseSensitiveTerms?.some((t) => termAppearsInText(text, t, true))) return true;
  return false;
}

export function collectResumePlainText(data: ResumeData): string {
  const parts: string[] = [
    data.personal.fullName,
    data.personal.targetRole,
    data.personal.email,
    data.personal.phone,
    data.personal.city,
    data.personal.linkedin,
    data.personal.portfolio,
    data.summary,
    ...data.skills,
  ];

  for (const exp of data.experience) {
    parts.push(exp.role, exp.company, exp.location, ...exp.bullets);
  }
  for (const edu of data.education) {
    parts.push(edu.degree, edu.school, edu.location, edu.gpa ?? '', edu.gpaOutOf ?? '', edu.details);
  }
  for (const proj of data.projects) {
    parts.push(proj.name, proj.techStack, proj.link, ...proj.bullets);
  }
  for (const cert of data.certifications) {
    parts.push(cert.name, cert.issuer, cert.credentialId, cert.credentialUrl ?? '');
  }
  return parts.filter(Boolean).join('\n');
}

export function estimateWordCount(data: ResumeData): number {
  const text = collectResumePlainText(data).trim();
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * Extracts grouped, deduplicated keywords from a job description while removing generic stop words.
 */
export function extractJobKeywords(jobDescription: string): string[] {
  const jd = jobDescription.trim();
  if (!jd) return [];
  const lower = jd.toLowerCase();
  const seen = new Set<string>();
  const keywords: string[] = [];

  for (const group of SYNONYM_GROUPS) {
    if (synonymGroupMatches(jd, group)) {
      seen.add(group.label.toLowerCase());
      keywords.push(group.label);
    }
  }

  const coveredTerms = new Set(
    SYNONYM_GROUPS.flatMap((g) => [...g.terms, ...(g.caseSensitiveTerms ?? []).map((t) => t.toLowerCase())])
  );
  const uppercaseAcronyms = new Set(
    (jd.match(/\b[A-Z][A-Z0-9]{1,5}\b/g) ?? [])
      .filter((tok) => !NON_SKILL_UPPER.has(tok))
      .map((tok) => tok.toLowerCase())
  );
  const tokens = lower.match(/(?:[a-z][a-z0-9+#./-]{1,}|\.[a-z][a-z0-9+#/-]{2,})/g) ?? [];
  const freq = new Map<string, number>();

  for (const raw of tokens) {
    const cleaned = raw.replace(/[.,;:()]+$/g, '');
    const isSymbolSkill = /[+#]/.test(cleaned) || cleaned.startsWith('.');
    if (
      (!isSymbolSkill && cleaned.length < 3) ||
      cleaned.length < 2 ||
      STOP_WORDS.has(cleaned) ||
      coveredTerms.has(cleaned) ||
      seen.has(cleaned)
    ) {
      continue;
    }
    freq.set(cleaned, (freq.get(cleaned) ?? 0) + 1);
  }

  const extras = [...freq.entries()]
    .filter(
      ([term, count]) =>
        count >= 2 ||
        /(?:js|api|sql|db|ops|ui|ux|ml|ai|cdk)$/i.test(term) ||
        KNOWN_SKILLS_SET.has(term) ||
        uppercaseAcronyms.has(term)
    )
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.max(0, 18 - keywords.length));

  for (const [term] of extras) {
    if (keywords.length >= 18) break;
    if (seen.has(term)) continue;
    seen.add(term);
    keywords.push(term);
  }

  return keywords;
}

export function computeKeywordMatch(
  data: ResumeData,
  jobDescription: string
): KeywordMatchResult | null {
  const keywords = extractJobKeywords(jobDescription);
  if (keywords.length === 0) return null;

  const haystack = collectResumePlainText(data);
  const matched: string[] = [];
  const missing: string[] = [];

  for (const kw of keywords) {
    const group = SYNONYM_GROUPS.find((g) => g.label === kw);
    const matchesAny = group
      ? synonymGroupMatches(haystack, group)
      : termAppearsInText(haystack, kw);

    if (matchesAny) {
      matched.push(kw);
    } else {
      missing.push(kw);
    }
  }

  const matchPercent = Math.round((matched.length / keywords.length) * 100);
  return {
    totalKeywords: keywords.length,
    matched,
    missing,
    matchPercent,
  };
}

/**
 * Finds the proving resume bullet or profile line for a matched keyword.
 */
export function findMatchedKeywordEvidence(data: ResumeData, keyword: string): string {
  const group = SYNONYM_GROUPS.find((g) => g.label === keyword);
  const bullets = [
    ...data.experience.flatMap((e) =>
      e.bullets.map(stripLeadingBullet).filter(Boolean).map((b) => `${e.role || 'Experience'}: ${b}`)
    ),
    ...data.projects.flatMap((p) =>
      p.bullets.map(stripLeadingBullet).filter(Boolean).map((b) => `${p.name || 'Project'}: ${b}`)
    ),
  ];
  const matchesTarget = (text: string) =>
    group ? synonymGroupMatches(text, group) : termAppearsInText(text, keyword.toLowerCase());
  const proof = bullets.find(matchesTarget);
  if (proof) return proof;
  if (matchesTarget(data.skills.join(' '))) {
    return 'Listed in Skills (consider proving in a bullet)';
  }
  return 'Mentioned in Summary';
}

export function buildBulletSuggestions(data: ResumeData): BulletSuggestion[] {
  const suggestions: BulletSuggestion[] = [];

  const inspectList = (
    entryType: 'experience' | 'project',
    entryId: string,
    entryTitle: string,
    bullets: string[]
  ) => {
    bullets.forEach((raw, idx) => {
      const clean = stripLeadingBullet(raw);
      if (clean.length < 12 || looksLikePromptOrInstructions(clean)) return;

      const issues: string[] = [];
      let rewritten = clean;

      for (const opener of WEAK_OPENERS) {
        if (opener.pattern.test(rewritten)) {
          issues.push(opener.label);
          rewritten = rewritten.replace(opener.pattern, opener.replacement);
          break;
        }
      }

      if (issues.length === 0 && PASSIVE_RE.test(clean)) {
        issues.push('Passive voice detected');
        rewritten = rewritten.replace(/\b(?:was|were)\s+([a-z]+ed)\s+by\b/i, 'Led');
      }

      if (!METRIC_RE.test(clean)) {
        issues.push('No measurable number or outcome');
        const trimmedEnd = rewritten.replace(/[.]+$/, '');
        rewritten = `${trimmedEnd}, improving efficiency by [add metric].`;
      } else if (issues.length > 0 && !rewritten.endsWith('.')) {
        rewritten += '.';
      }

      if (issues.length > 0 && rewritten !== clean) {
        rewritten = rewritten.charAt(0).toUpperCase() + rewritten.slice(1);
        suggestions.push({
          id: `${entryType}-${entryId}-${idx}`,
          entryType,
          entryId,
          entryTitle: entryTitle || (entryType === 'experience' ? 'Experience' : 'Project'),
          bulletIndex: idx,
          original: clean,
          issues,
          suggested: rewritten,
        });
      }
    });
  };

  for (const exp of data.experience) {
    inspectList('experience', exp.id, `${exp.role}${exp.company ? ' — ' + exp.company : ''}`, exp.bullets);
  }
  for (const proj of data.projects) {
    inspectList('project', proj.id, proj.name, proj.bullets);
  }

  return suggestions;
}

function severityFromRatio(earned: number, max: number): AtsSeverity {
  if (max === 0) return 'pass';
  const ratio = earned / max;
  if (ratio >= ATS_RUBRIC.sectionStatusThresholds.passRatio) return 'pass';
  if (ratio >= ATS_RUBRIC.sectionStatusThresholds.warnRatio) return 'warn';
  return 'fail';
}

export function analyzeResumeAts(
  data: ResumeData,
  jobDescription = '',
  options?: {
    country?: CountryCode;
    careerStage?: CareerStage;
    experienceTenure?: ExperienceTenure;
    templateId?: ResumeTemplateId;
    accentId?: ResumeAccentId;
    pageSize?: ResumePageSize;
    sectionOrder?: ResumeSectionKey[];
    showFullUrls?: boolean;
    photoDataUrl?: string;
  }
): AtsReport {
  const country = options?.country ?? 'US';
  const careerStage = options?.careerStage ?? 'experienced';
  const experienceTenure = options?.experienceTenure ?? 'under-10';
  const template = getTemplateSpec(options?.templateId ?? 'classic');
  const accent = getAccentSpec(options?.accentId ?? 'charcoal');
  const rule = getCountryRule(country);
  const pageSize = options?.pageSize ?? rule.defaultPageSize;
  const sectionOrder =
    options?.sectionOrder ?? getCareerStageSectionOrder(careerStage, template.sectionOrder);

  const layout = buildResumeLayout(data, template, accent, pageSize, {
    country,
    sectionOrder,
    showFullUrls: options?.showFullUrls,
    photoDataUrl: options?.photoDataUrl,
  });
  const estimatedPages = layout.totalPages;
  const recommendedMaxPages = getRecommendedMaxPages(country, careerStage, experienceTenure);

  const checks: AtsCheckItem[] = [];
  const plainText = collectResumePlainText(data);
  const wordCount = estimateWordCount(data);
  const unusualCharacters = findUnusualCharacters(plainText);

  // Separate link validation strictly per originating section (fixes Bug 1.4: Cert warnings stay out of Contact)
  const liWarn = getUrlDomainWarning(data.personal.linkedin, 'linkedin');
  const portWarn = getUrlDomainWarning(data.personal.portfolio, 'portfolio');
  const contactLinkWarnings: string[] = [];
  if (liWarn) contactLinkWarnings.push(`LinkedIn: ${liWarn}`);
  if (portWarn) contactLinkWarnings.push(`Portfolio / GitHub: ${portWarn}`);

  const projectLinkWarnings: Array<{ title: string; warning: string }> = [];
  for (const proj of data.projects) {
    const pWarn = getUrlDomainWarning(proj.link, 'project');
    if (pWarn) projectLinkWarnings.push({ title: proj.name || 'Project', warning: pWarn });
  }

  const certLinkWarnings: Array<{ title: string; warning: string }> = [];
  for (const cert of data.certifications) {
    const cWarn = getUrlDomainWarning(cert.credentialUrl ?? '', 'certification');
    if (cWarn) certLinkWarnings.push({ title: cert.name || 'Certification', warning: cWarn });
  }

  const mismatchedLinks = [
    ...contactLinkWarnings,
    ...projectLinkWarnings.map((p) => `${p.title}: ${p.warning}`),
    ...certLinkWarnings.map((c) => `${c.title}: ${c.warning}`),
  ];

  const skillAudit = sanitizeSkillsList(data.skills);
  const unknownSkills = [...skillAudit.removedStray, ...skillAudit.unknownSkills];

  const hasPromptText =
    looksLikePromptOrInstructions(data.personal.targetRole) ||
    looksLikePromptOrInstructions(data.summary) ||
    data.experience.some((e) => e.bullets.some((b) => looksLikePromptOrInstructions(b))) ||
    data.projects.some((p) => p.bullets.some((b) => looksLikePromptOrInstructions(b)));

  // ── CONTACT (15 pts — only checks Contact fields & LinkedIn/GitHub domain)
  const hasName = data.personal.fullName.trim().length >= 2;
  const hasEmail = isValidEmail(data.personal.email);
  const phoneNeeded = rule.personalFields.phone.visibility === 'required';
  const hasPhone = data.personal.phone.trim().length > 0 && isValidPhone(data.personal.phone);
  const cityNeeded = rule.personalFields.city.visibility === 'required';
  const hasCity = data.personal.city.trim().length > 0;
  const hasProfileLink =
    (data.personal.linkedin.trim().length > 0 && !liWarn) ||
    (data.personal.portfolio.trim().length > 0 && !portWarn);

  const coreContactOk = hasName && hasEmail && (!phoneNeeded || hasPhone) && (!cityNeeded || hasCity);
  checks.push({
    id: 'contact-core',
    section: 'Contact',
    severity: coreContactOk ? 'pass' : 'fail',
    severityGroup: coreContactOk ? 'Nice to have' : 'Must fix',
    title: coreContactOk ? 'Core contact details complete' : 'Missing required contact details',
    whatFound: coreContactOk
      ? 'Name, email, and required contact details are present.'
      : `Required fields for ${rule.name} are incomplete (name, valid email${phoneNeeded ? ', phone' : ''}${cityNeeded ? ', city' : ''}).`,
    whyItHurts: 'ATS systems reject or misfile applications when header name, email, or country-required phone/city cannot be parsed.',
    exactFix: 'Fill in all required Personal details cleanly without special formatting.',
    jumpStep: 'personal',
    jumpLabel: 'Go to Personal details',
    tip: coreContactOk
      ? 'Name, email, and country-required contact info are ready.'
      : 'Complete missing required contact fields.',
    pointsEarned: (hasName ? 4 : 0) + (hasEmail ? 4 : 0) + (hasPhone ? 3 : phoneNeeded ? 0 : 2),
    pointsMax: 11,
  });

  const linkPoints =
    contactLinkWarnings.length > 0 ? 0 : (hasCity ? 2 : 0) + (hasProfileLink ? 2 : 0);
  checks.push({
    id: 'contact-links',
    section: 'Contact',
    severity: contactLinkWarnings.length > 0 ? 'fail' : hasCity && hasProfileLink ? 'pass' : 'warn',
    severityGroup:
      contactLinkWarnings.length > 0 ? 'Must fix' : !hasProfileLink ? 'Nice to have' : 'Nice to have',
    title:
      contactLinkWarnings.length > 0
        ? 'LinkedIn or GitHub/Portfolio link issue'
        : hasCity && hasProfileLink
          ? 'Location & valid profile links included'
          : 'Add city or LinkedIn / GitHub link',
    whatFound:
      contactLinkWarnings.length > 0
        ? `Contact is ${linkPoints}/4 because ${contactLinkWarnings[0]}`
        : 'City and clickable linkedin.com / github.com profile URLs help recruiters verify your identity.',
    whyItHurts: 'Broken or mismatched profile URLs fail domain checks and prevent recruiters from opening your work.',
    exactFix:
      contactLinkWarnings.length > 0
        ? 'Update LinkedIn to linkedin.com/in/... and Portfolio/GitHub to your real domain.'
        : 'Add your city and a valid LinkedIn or GitHub URL in Personal details.',
    jumpStep: 'personal',
    jumpLabel: 'Check links',
    tip: contactLinkWarnings[0] || 'Include city and valid LinkedIn/GitHub URL.',
    pointsEarned: linkPoints,
    pointsMax: 4,
  });

  // ── SUMMARY (10 pts)
  const summaryLen = data.summary.trim().length;
  const summaryPrompt = looksLikePromptOrInstructions(data.summary);
  const summaryScore = summaryPrompt ? 0 : summaryLen >= 80 && summaryLen <= 520 ? 10 : summaryLen > 0 ? 6 : 0;
  checks.push({
    id: 'summary-length',
    section: 'Summary',
    severity: summaryScore === 10 ? 'pass' : summaryScore > 0 ? 'warn' : 'fail',
    severityGroup: summaryScore === 0 ? 'Must fix' : 'Should fix',
    title: summaryPrompt
      ? 'Prompt instructions detected in Summary'
      : summaryScore === 10
        ? 'Focused professional summary'
        : summaryLen === 0
          ? 'Summary is empty'
          : 'Summary length needs tuning',
    whatFound: summaryPrompt
      ? 'Your Summary contains pasted instruction or prompt text instead of career background.'
      : summaryLen === 0
        ? 'No professional summary is included at the top of your resume.'
        : `Summary is ${summaryLen} characters (ideal target is 80–520 characters).`,
    whyItHurts: 'A short factual intro gives ATS keyword context and helps recruiters understand your target role within 5 seconds.',
    exactFix: 'Write 2–3 concise sentences covering your role, years of experience, and primary impact.',
    jumpStep: 'summary',
    jumpLabel: 'Go to Summary',
    tip: 'Keep summary between 80 and 520 characters.',
    pointsEarned: summaryScore,
    pointsMax: 10,
  });

  // ── EXPERIENCE (25 pts)
  const expCount = data.experience.length;
  const expWithDates = data.experience.filter(
    (e) => Boolean(e.startDate.trim()) && (e.isCurrent || Boolean(e.endDate.trim()))
  ).length;
  const allBullets = data.experience.flatMap((e) => e.bullets.map(stripLeadingBullet).filter(Boolean));
  const bulletsWithMetrics = allBullets.filter((b) => METRIC_RE.test(b)).length;

  const bulletMaxWidthPt = layout.pageWidthPt - layout.marginXPt * 2 - 16;
  const longBullets = [
    ...allBullets,
    ...data.projects.flatMap((p) => p.bullets.map(stripLeadingBullet).filter(Boolean)),
  ].filter((b) => wrapLayoutLines(b, bulletMaxWidthPt, template.pdfFontStyle, template.bodySizePt).length > 2);
  const shortBullets = allBullets.filter((b) => b.length > 0 && b.length < SHORT_BULLET_CHARS);

  // Identify longest experience role for concrete fix messages
  const longestRole = [...data.experience].sort((a, b) => b.bullets.length - a.bullets.length)[0];
  const longestRoleName = longestRole?.role.trim() || 'your oldest role';

  checks.push({
    id: 'exp-dates',
    section: 'Experience',
    severity: expCount > 0 && expWithDates === expCount ? 'pass' : expCount > 0 ? 'warn' : 'fail',
    severityGroup: expCount === 0 || expWithDates < expCount ? 'Must fix' : 'Nice to have',
    title:
      expCount === 0
        ? 'No experience entries added'
        : expWithDates === expCount
          ? 'All experience dates complete'
          : `${expCount - expWithDates} experience role lacks dates`,
    whatFound:
      expCount === 0
        ? 'Experience has 0 entries added.'
        : `${expCount - expWithDates} of ${expCount} experience entries are missing a Start or End date.`,
    whyItHurts: 'ATS timeline calculators cannot determine years of experience without valid start and end dates.',
    exactFix: 'Add Start and End months (or check "I currently work here") on every role.',
    jumpStep: 'experience',
    jumpLabel: 'Go to Experience',
    tip: `Include consistent ${rule.dateFormatStyle === 'mm-yyyy' ? 'MM/YYYY' : rule.dateFormatStyle === 'yyyy-mm' ? 'YYYY/MM' : 'MMM YYYY'} start/end dates on every role.`,
    pointsEarned: expCount === 0 ? 0 : Math.round((expWithDates / expCount) * 10),
    pointsMax: 10,
  });

  const metricRatio = allBullets.length > 0 ? bulletsWithMetrics / allBullets.length : 0;
  const metricPoints =
    allBullets.length === 0 ? 0 : metricRatio >= 0.45 ? 10 : metricRatio >= 0.2 ? 7 : 4;
  checks.push({
    id: 'exp-impact',
    section: 'Experience',
    severity: metricPoints === 10 ? 'pass' : metricPoints >= 6 ? 'warn' : 'fail',
    severityGroup: metricPoints < 6 ? 'Must fix' : 'Should fix',
    title:
      allBullets.length === 0
        ? 'Add achievement bullets to Experience'
        : `${bulletsWithMetrics} of ${allBullets.length} bullets include metrics`,
    whatFound: `Only ${bulletsWithMetrics} of ${allBullets.length} experience bullets show a measurable number or outcome.`,
    whyItHurts: 'Recruiters and scoring rubrics prioritize measurable outcomes (%, latency, users, revenue) over generic job duties.',
    exactFix: `Add real numbers where known (or review [add metric] prompts in ${longestRoleName}).`,
    jumpStep: 'experience',
    jumpLabel: 'Go to Experience',
    tip: 'Include measurable outcomes in at least half of your bullets.',
    pointsEarned: metricPoints,
    pointsMax: 10,
  });

  const bulletLenPoints = longBullets.length === 0 && shortBullets.length === 0 ? 5 : longBullets.length === 0 ? 4 : 1;
  checks.push({
    id: 'exp-bullet-length',
    section: 'Experience',
    severity: longBullets.length === 0 ? 'pass' : 'warn',
    severityGroup: longBullets.length > 0 ? 'Should fix' : 'Nice to have',
    title:
      longBullets.length === 0
        ? 'Bullets stay within 2 lines'
        : `${longBullets.length} bullet${longBullets.length === 1 ? '' : 's'} exceed 2 wrapped lines`,
    whatFound: `${longBullets.length} bullet${longBullets.length === 1 ? ' wraps' : 's wrap'} onto 3+ lines in the rendered PDF layout.`,
    whyItHurts: 'Dense multi-line paragraphs push content onto a second page and hide key results during 6-second scans.',
    exactFix: `Trim or split long bullets in ${longestRoleName} to 1–2 crisp lines.`,
    jumpStep: 'experience',
    jumpLabel: 'Go to Experience',
    tip: 'Keep each bullet within 2 wrapped lines.',
    pointsEarned: bulletLenPoints,
    pointsMax: 5,
  });

  // ── EDUCATION (10 pts)
  const eduCount = data.education.length;
  const eduWithDates = data.education.filter((e) => Boolean(e.endDate.trim() || e.startDate.trim() || e.isCurrent)).length;
  const eduMissingScale = data.education.some((e) => Boolean((e.gpa ?? '').trim()) && !(e.gpaOutOf ?? '').trim());
  const eduPoints = eduCount === 0 ? 0 : eduMissingScale ? 5 : eduWithDates === eduCount ? 10 : 7;
  checks.push({
    id: 'edu-check',
    section: 'Education',
    severity: eduPoints === 10 ? 'pass' : eduCount > 0 ? 'warn' : 'fail',
    severityGroup: eduCount === 0 || eduMissingScale ? 'Must fix' : 'Should fix',
    title:
      eduCount === 0
        ? 'Education section is empty'
        : eduMissingScale
          ? 'GPA / CGPA is missing its scale'
          : eduWithDates === eduCount
            ? 'Education details complete'
            : 'Missing date in Education',
    whatFound:
      eduCount === 0
        ? 'No degree or school is listed.'
        : eduMissingScale
          ? 'A GPA or CGPA number is entered without an "Out of" scale (e.g. 4.0 or 10).'
          : 'Education entry lacks a start or graduation date.',
    whyItHurts: 'A score like 8.5 is ambiguous without its scale (/10 vs /4.0) and dates help verify degree completion.',
    exactFix: eduMissingScale
      ? 'Enter the scale in "Out of" next to GPA / CGPA.'
      : 'Add your degree, school, and start/end dates.',
    jumpStep: 'education',
    jumpLabel: 'Go to Education',
    tip: 'Include dates and a GPA scale whenever GPA is shown.',
    pointsEarned: eduPoints,
    pointsMax: 10,
  });

  // ── SKILLS (10 pts)
  const validSkillsCount = skillAudit.cleaned.length - skillAudit.unknownSkills.length;
  const rawSkillPenalty = unknownSkills.length * 2;
  const baseSkillPoints =
    skillAudit.cleaned.length >= 8 ? 10 : skillAudit.cleaned.length >= 4 ? 7 : skillAudit.cleaned.length > 0 ? 4 : 0;
  const skillPoints = Math.max(0, baseSkillPoints - rawSkillPenalty);
  checks.push({
    id: 'skills-count',
    section: 'Skills',
    severity: unknownSkills.length > 0 ? 'warn' : skillPoints === 10 ? 'pass' : skillPoints > 0 ? 'warn' : 'fail',
    severityGroup: skillAudit.cleaned.length === 0 ? 'Must fix' : unknownSkills.length > 0 ? 'Should fix' : 'Should fix',
    title:
      unknownSkills.length > 0
        ? `${unknownSkills.length} unrecognized word${unknownSkills.length === 1 ? '' : 's'} in Skills`
        : validSkillsCount >= 8
          ? `${validSkillsCount} recognized skills listed`
          : `Only ${skillAudit.cleaned.length} skill${skillAudit.cleaned.length === 1 ? '' : 's'} listed`,
    whatFound:
      unknownSkills.length > 0
        ? `Skills list contains unrecognized or filler terms (${unknownSkills.slice(0, 4).join(', ')}).`
        : `Only ${skillAudit.cleaned.length} skills listed (target 8–18 relevant tools/skills).`,
    whyItHurts: 'Stray or non-standard words add noise to ATS keyword matching and lower skill-density quality.',
    exactFix:
      unknownSkills.length > 0
        ? `Remove non-skill words (${unknownSkills.slice(0, 3).join(', ')}) from Skills.`
        : 'Add verified tools and frameworks you actually use.',
    jumpStep: 'skills',
    jumpLabel: 'Go to Skills',
    tip: 'List 8–18 recognized, role-relevant skills.',
    pointsEarned: skillPoints,
    pointsMax: 10,
  });

  // ── PROJECTS (3 pts — project link issues belong strictly to Projects)
  const projCount = data.projects.length;
  const projPoints = projCount === 0 ? 2 : projectLinkWarnings.length > 0 ? 1 : 3;
  checks.push({
    id: 'projects-check',
    section: 'Projects',
    severity: projectLinkWarnings.length > 0 ? 'fail' : projCount > 0 ? 'pass' : 'warn',
    severityGroup: projectLinkWarnings.length > 0 ? 'Must fix' : 'Nice to have',
    title:
      projectLinkWarnings.length > 0
        ? `${projectLinkWarnings[0].title} link needs attention`
        : projCount > 0
          ? `${projCount} project${projCount === 1 ? '' : 's'} included`
          : 'Consider adding a project',
    whatFound:
      projectLinkWarnings.length > 0
        ? `Project link error: ${projectLinkWarnings[0].warning}`
        : 'No hands-on projects added yet.',
    whyItHurts: 'Links pointing to internal pages or wrong domains cannot be opened by recruiters reviewing your work.',
    exactFix:
      projectLinkWarnings.length > 0
        ? 'Update or remove the invalid project URL.'
        : 'Add 1–2 relevant projects with measurable outcomes if helpful.',
    jumpStep: 'projects',
    jumpLabel: 'Go to Projects',
    tip: 'Ensure any project URL uses your real repository or live domain.',
    pointsEarned: projPoints,
    pointsMax: 3,
  });

  // ── CERTIFICATIONS (2 pts — certification link issues belong strictly to Certifications, NOT Contact!)
  const certCount = data.certifications.length;
  const certPoints = certLinkWarnings.length > 0 ? 0 : certCount > 0 ? 2 : 1;
  checks.push({
    id: 'certifications-check',
    section: 'Certifications',
    severity: certLinkWarnings.length > 0 ? 'fail' : certCount > 0 ? 'pass' : 'warn',
    severityGroup: certLinkWarnings.length > 0 ? 'Must fix' : 'Nice to have',
    title:
      certLinkWarnings.length > 0
        ? `${certLinkWarnings[0].title} link is invalid`
        : certCount > 0
          ? `${certCount} certification${certCount === 1 ? '' : 's'} verified`
          : 'Certifications optional',
    whatFound:
      certLinkWarnings.length > 0
        ? `Your ${certLinkWarnings[0].title} certification link is invalid (${certLinkWarnings[0].warning}).`
        : 'No licenses or certifications added.',
    whyItHurts: 'ATS and recruiters cannot verify credentials if the link points to an internal page or invalid domain.',
    exactFix:
      certLinkWarnings.length > 0
        ? 'Remove the link or enter the real credential URL.'
        : 'Add relevant industry certifications if you hold any.',
    jumpStep: 'certifications',
    jumpLabel: 'Go to Certifications',
    tip: 'Use the official issuer verification URL.',
    pointsEarned: certPoints,
    pointsMax: 2,
  });

  // ── FORMATTING (15 pts — actual page count limit, text hygiene, domain validity)
  const hygieneOk = unusualCharacters.length === 0 && !hasPromptText && unknownSkills.length === 0;
  const hygienePoints = hasPromptText
    ? 0
    : Math.max(0, 5 - unusualCharacters.length * 2 - (unknownSkills.length > 0 ? 3 : 0));
  checks.push({
    id: 'fmt-chars',
    section: 'Formatting',
    severity: hygieneOk ? 'pass' : hasPromptText || unusualCharacters.length > 0 ? 'fail' : 'warn',
    severityGroup: hasPromptText || unusualCharacters.length > 0 ? 'Must fix' : 'Should fix',
    title: hasPromptText
      ? 'Prompt or instruction text found'
      : unusualCharacters.length > 0
        ? `Unsupported symbols found (${unusualCharacters.slice(0, 3).join(' ')})`
        : unknownSkills.length > 0
          ? `Unknown words flagged (${unknownSkills.slice(0, 3).join(', ')})`
          : 'Clean ATS-safe plain text',
    whatFound: hasPromptText
      ? 'One or more fields contain instruction or prompt text.'
      : unusualCharacters.length > 0
        ? `Found decorative symbols/emojis (${unusualCharacters.slice(0, 4).join(' ')}) that may garble in PDF.`
        : `Unknown words found in Skills: ${unknownSkills.slice(0, 4).join(', ')}.`,
    whyItHurts: 'Non-standard glyphs, prompts, and stray tokens fail WinAnsi PDF encoding and confuse ATS parsers.',
    exactFix: hasPromptText
      ? 'Replace prompt text with your actual achievements.'
      : unusualCharacters.length > 0
        ? 'Remove emojis or fancy glyphs and use plain punctuation.'
        : 'Remove stray tokens from Skills.',
    jumpStep: hasPromptText ? 'experience' : unknownSkills.length > 0 ? 'skills' : 'summary',
    jumpLabel: unknownSkills.length > 0 ? 'Go to Skills' : 'Review text',
    tip: 'Keep all resume copy clean, factual, and symbol-free.',
    pointsEarned: hygienePoints,
    pointsMax: 5,
  });

  const withinPageLimit = estimatedPages <= recommendedMaxPages;
  const lengthPoints = withinPageLimit ? 5 : 0;
  checks.push({
    id: 'fmt-length',
    section: 'Formatting',
    severity: withinPageLimit ? 'pass' : 'fail',
    severityGroup: withinPageLimit ? 'Nice to have' : 'Must fix',
    title: withinPageLimit
      ? `Fits ${recommendedMaxPages}-page template target (${estimatedPages} page${estimatedPages === 1 ? '' : 's'})`
      : `Exceeds ${recommendedMaxPages}-page template limit (${estimatedPages} pages)`,
    whatFound: `Your resume is ${estimatedPages} page${estimatedPages === 1 ? '' : 's'}, while ${template.name} targets ${recommendedMaxPages} page${recommendedMaxPages === 1 ? '' : 's'}. Longest part: Experience (${expCount} roles, ${allBullets.length} bullets).`,
    whyItHurts: 'Over-length early-career resumes dilute recent impact and often get truncated by hiring reviewers.',
    exactFix: `Shorten ${longestRoleName}'s bullets or remove one older bullet to fit on ${recommendedMaxPages} page.`,
    jumpStep: 'experience',
    jumpLabel: 'Go to Experience',
    tip: `Target ${recommendedMaxPages} page${recommendedMaxPages === 1 ? '' : 's'} for ${template.name}.`,
    pointsEarned: lengthPoints,
    pointsMax: 5,
  });

  const linkFormattingPoints = mismatchedLinks.length === 0 ? 5 : 0;
  checks.push({
    id: 'fmt-links',
    section: 'Formatting',
    severity: mismatchedLinks.length === 0 ? 'pass' : 'fail',
    severityGroup: mismatchedLinks.length === 0 ? 'Nice to have' : 'Must fix',
    title:
      mismatchedLinks.length === 0
        ? 'All external links valid'
        : `${mismatchedLinks.length} invalid or mismatched URL${mismatchedLinks.length === 1 ? '' : 's'}`,
    whatFound: `Invalid link detected: ${mismatchedLinks[0] || ''}`,
    whyItHurts: 'ATS and recruiters cannot open internal, localhost, or mistyped domain URLs.',
    exactFix: 'Fix or remove the invalid URL in its section.',
    jumpStep:
      certLinkWarnings.length > 0
        ? 'certifications'
        : projectLinkWarnings.length > 0
          ? 'projects'
          : 'personal',
    jumpLabel:
      certLinkWarnings.length > 0
        ? 'Go to Certifications'
        : projectLinkWarnings.length > 0
          ? 'Go to Projects'
          : 'Check links',
    tip: mismatchedLinks[0] || 'All URLs verified.',
    pointsEarned: linkFormattingPoints,
    pointsMax: 5,
  });

  // ── KEYWORDS (10 pts)
  const keywordMatch = computeKeywordMatch(data, jobDescription);
  if (!keywordMatch) {
    checks.push({
      id: 'kw-jd-missing',
      section: 'Keywords',
      severity: 'warn',
      severityGroup: 'Nice to have',
      title: 'No job description pasted yet',
      whatFound: 'Paste a job description below to measure keyword alignment for a target role.',
      whyItHurts: 'Without comparing against a job posting, ATS keyword coverage uses general defaults.',
      exactFix: 'Paste a job description in the Tailor or JD Match tab below.',
      tip: 'Optional: paste a job description to score role alignment.',
      pointsEarned: 5,
      pointsMax: 10,
    });
  } else {
    const kwPoints = Math.round((keywordMatch.matchPercent / 100) * 10);
    checks.push({
      id: 'kw-jd-match',
      section: 'Keywords',
      severity: keywordMatch.matchPercent >= 70 ? 'pass' : keywordMatch.matchPercent >= 45 ? 'warn' : 'fail',
      severityGroup: keywordMatch.matchPercent >= 70 ? 'Nice to have' : 'Should fix',
      title: `Matched ${keywordMatch.matched.length} of ${keywordMatch.totalKeywords} JD keywords (${keywordMatch.matchPercent}%)`,
      whatFound: `Matched ${keywordMatch.matched.length}/${keywordMatch.totalKeywords} JD concepts (${keywordMatch.matchPercent}%). Missing: ${keywordMatch.missing.slice(0, 4).join(', ') || 'none'}.`,
      whyItHurts: 'Applicant Tracking Systems rank resumes higher when verified job skills and synonyms appear clearly.',
      exactFix: 'Add missing skills manually in Skills or Experience only if true for you.',
      jumpStep: 'skills',
      jumpLabel: 'Go to Skills',
      tip: `Add missing keywords only if true: ${keywordMatch.missing.slice(0, 5).join(', ')}`,
      pointsEarned: kwPoints,
      pointsMax: 10,
    });
  }

  const sectionOrderList: AtsCheckItem['section'][] = [
    'Contact',
    'Summary',
    'Experience',
    'Education',
    'Skills',
    'Projects',
    'Certifications',
    'Formatting',
    'Keywords',
  ];

  const sectionScores: AtsSectionScore[] = sectionOrderList.map((section) => {
    const sectionChecks = checks.filter((c) => c.section === section);
    const earned = sectionChecks.reduce((sum, c) => sum + c.pointsEarned, 0);
    const max = sectionChecks.reduce((sum, c) => sum + c.pointsMax, 0);
    const percent = max > 0 ? Math.round((earned / max) * 100) : 100;
    return {
      section,
      earned,
      max,
      percent,
      status: severityFromRatio(earned, max),
      checks: sectionChecks,
    };
  });

  const totalEarned = checks.reduce((sum, c) => sum + c.pointsEarned, 0);
  const totalMax = checks.reduce((sum, c) => sum + c.pointsMax, 0);
  const overallScore = totalMax > 0 ? Math.round((totalEarned / totalMax) * 100) : 0;

  return {
    overallScore,
    label:
      overallScore >= ATS_RUBRIC.overallLabels.strongMin
        ? 'Strong'
        : overallScore >= ATS_RUBRIC.overallLabels.goodMin
          ? 'Good'
          : 'Needs work',
    estimatedPages,
    recommendedMaxPages,
    wordCount,
    checks,
    sectionScores,
    keywordMatch,
    unusualCharacters,
    unknownSkills,
    mismatchedLinks,
    longBulletCount: longBullets.length,
    bulletSuggestions: buildBulletSuggestions(data),
  };
}
