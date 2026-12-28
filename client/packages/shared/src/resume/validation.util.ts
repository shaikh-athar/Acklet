// apps/tool-resume-builder/src/utils/validation.util.ts
import type {
  CareerStage,
  CountryCode,
  ResumeData,
  ValidationIssue,
  WizardStepId,
} from './resume.models';
import { getCountryRule } from './country-rules.config';
import { isEducationRequired } from './wizard-steps.config';
import { isDateRangeInverted } from './date-format.util';

const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_FORMAT_RE = /^\+?[\d(][\d\s().-]{5,20}\d$/;
const LINKEDIN_URL_RE = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/(?:in|pub)\/[A-Za-z0-9_.-]+\/?$/i;
const PERSON_NAME_RE = /^[\p{L}\s.'-]+$/u;
const CITY_NAME_RE = /^[\p{L}\s.,'-]+$/u;
const ROLE_TITLE_RE = /^[\p{L}\d\s/&,().+'-]+$/u;

const BLOCKED_INTERNAL_HOSTS = ['localhost', 'tools.localhost', 'acklet.com', 'www.acklet.com'];

const PROMPT_PATTERNS: RegExp[] = [
  /\bignore\s+(?:all\s+)?(?:previous|prior)\s+instructions\b/i,
  /\bas\s+an\s+ai(?:\s+(?:language\s+)?model)?\b/i,
  /\b(?:system|user|assistant)\s+prompt\b/i,
  /\bdeliver\s*:\s*a\s+(?:short\s+)?list\b/i,
  /\b(?:the\s+code,\s*file\s+by\s+file|a\s+checklist\s+against\s+the\s+issues|marking\s+each\s+one\s+fixed)\b/i,
  /\bwrite\s+(?:a|an|my)\s+(?:ats\s+)?resume\b/i,
  /\bact\s+as\s+(?:a|an)\s+(?:recruiter|career\s+coach|senior|expert)\b/i,
  /\bwithout\s+touching\s+code\b/i,
  /^\s*(?:\d+\.\s+(?:the\s+code|a\s+checklist|a\s+short\s+note\s+on)|do\s+this\s+all\s+changes)\b/im,
];

export const STRAY_SKILL_WORDS = new Set([
  'nothing', 'none', 'na', 'n/a', 'nil', 'null', 'undefined', 'test', 'testing123',
  'asdf', 'qwerty', 'xyz', 'misc', 'other', 'others', 'things', 'stuff', 'etc',
  'skills', 'skill', 'sample', 'example', 'todo', 'hello', 'world', 'yes', 'no', 'ok',
  'okay', 'idk', 'tbd', 'add', 'more', 'enter',
]);

export const KNOWN_SKILLS_SET = new Set([
  // Languages & Web
  'typescript', 'javascript', 'js', 'ts', 'html', 'html5', 'css', 'css3', 'scss', 'sass', 'less',
  'python', 'java', 'c', 'c++', 'c#', 'go', 'golang', 'rust', 'kotlin', 'swift', 'ruby', 'php', 'r', 'scala',
  'sql', 'nosql', 'bash', 'shell', 'powershell', 'dart', 'elixir', 'perl',
  // Frontend
  'angular', 'react', 'reactjs', 'next.js', 'nextjs', 'vue', 'vuejs', 'nuxt', 'svelte', 'remix',
  'rxjs', 'ngrx', 'redux', 'zustand', 'tailwind', 'tailwind css', 'bootstrap', 'material ui',
  'spartan ui', 'storybook', 'webpack', 'vite', 'rollup', 'esbuild', 'babel', 'pwa',
  'wcag', 'accessibility', 'wcag accessibility', 'a11y', 'web performance', 'core web vitals', 'seo',
  // Backend & APIs
  'node.js', 'nodejs', 'express', 'nestjs', 'fastify', 'spring', 'spring boot', 'hibernate', 'jpa',
  'django', 'flask', 'fastapi', '.net', 'asp.net', 'rails', 'laravel', 'graphql', 'rest', 'rest api',
  'rest apis', 'restful apis', 'grpc', 'websockets', 'microservices', 'oauth', 'oauth2', 'jwt',
  // Data & Storage
  'postgresql', 'postgres', 'mysql', 'mariadb', 'sqlite', 'oracle', 'sql server', 'mssql',
  'mongodb', 'redis', 'elasticsearch', 'dynamodb', 'cassandra', 'firebase', 'supabase', 'prisma',
  'kafka', 'rabbitmq', 'airflow', 'spark', 'hadoop', 'dbt', 'snowflake', 'bigquery', 'etl',
  'pandas', 'numpy', 'scikit-learn', 'pytorch', 'tensorflow', 'machine learning', 'deep learning',
  'nlp', 'llm', 'data analysis', 'data modeling', 'data visualization', 'statistics', 'tableau',
  'power bi', 'excel', 'looker',
  // Cloud, DevOps & Testing
  'aws', 'amazon web services', 'azure', 'gcp', 'google cloud', 'docker', 'kubernetes', 'k8s',
  'terraform', 'ansible', 'helm', 'ci/cd', 'continuous integration', 'continuous delivery',
  'github actions', 'gitlab ci', 'jenkins', 'linux', 'nginx', 'cloudflare', 'vercel', 'netlify',
  'prometheus', 'grafana', 'datadog', 'sentry', 'opentelemetry', 'git', 'github', 'gitlab',
  'playwright', 'cypress', 'selenium', 'puppeteer', 'jest', 'vitest', 'mocha', 'junit', 'pytest',
  'unit testing', 'integration testing', 'e2e testing', 'tdd', 'bdd',
  // Mobile
  'react native', 'flutter', 'ios', 'android', 'jetpack compose', 'swiftui',
  // Design, Product & Engineering Practices
  'figma', 'sketch', 'adobe xd', 'design systems', 'prototyping', 'wireframing', 'user research',
  'ui/ux', 'ux design', 'ui design', 'jira', 'confluence', 'linear', 'notion', 'agile', 'scrum',
  'kanban', 'product management', 'product strategy', 'roadmapping', 'a/b testing', 'analytics',
  'system design', 'distributed systems', 'architecture', 'code review', 'mentoring', 'leadership',
  'communication', 'problem solving', 'project management', 'stakeholder management',
  'financial modeling', 'accounting', 'forecasting', 'sap', 'budgeting', 'compliance', 'auditing',
  'gaap', 'sox', 'fp&a', 'hipaa', 'ehr', 'epic', 'cerner', 'hl7', 'fhir', 'operations management',
  'cybersecurity', 'owasp', 'penetration testing', 'networking', 'tcp/ip', 'dns', 'http',
]);

export type UrlKind = 'linkedin' | 'portfolio' | 'project' | 'certification';

export function isValidEmail(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  return EMAIL_RE.test(trimmed);
}

export function sanitizePhoneInput(raw: string): string {
  const cleaned = raw.replace(/[^+\d\s().-]/g, '');
  let out = '';
  let digits = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '+' && i > 0) continue;
    if (/\d/.test(ch)) {
      if (digits >= 15) continue;
      digits++;
    }
    out += ch;
  }
  return out;
}

export function isValidPhone(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/[a-zA-Z]/.test(trimmed)) return false;
  if (!PHONE_FORMAT_RE.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function looksLikePromptOrInstructions(value: string): boolean {
  const text = (value || '').trim();
  if (!text) return false;
  return PROMPT_PATTERNS.some((re) => re.test(text));
}

function parseHostname(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function isValidUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  const host = parseHostname(trimmed);
  if (!host) return false;
  if (BLOCKED_INTERNAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    return false;
  }
  return /\.[a-z]{2,}$/i.test(host);
}

/**
 * Checks domain correctness by field/link intent so mismatched URLs produce a clear warning.
 */
export function getUrlDomainWarning(value: string, kind: UrlKind): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const host = parseHostname(trimmed);
  if (!host) {
    return 'Enter a valid external URL (e.g. https://example.com).';
  }
  if (BLOCKED_INTERNAL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    return 'Do not link to internal or Resume Builder tool pages.';
  }
  if (!/\.[a-z]{2,}$/i.test(host)) {
    return 'URL must include a valid domain extension.';
  }

  if (kind === 'linkedin') {
    if (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) {
      return 'LinkedIn URL must use the linkedin.com domain.';
    }
    if (!LINKEDIN_URL_RE.test(trimmed)) {
      return 'Use format: linkedin.com/in/your-profile';
    }
    return null;
  }

  if (kind === 'portfolio') {
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      return 'Use your portfolio or GitHub URL here instead of LinkedIn.';
    }
    if (/git[a-z]{0,4}b\./i.test(host) && host !== 'github.com' && !host.endsWith('.github.com')) {
      return 'GitHub links must use github.com.';
    }
    return null;
  }

  if (kind === 'project') {
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      return 'Project URL should link to your repo or live demo, not LinkedIn.';
    }
    if (/git[a-z]{0,4}b\./i.test(host) && host !== 'github.com' && !host.endsWith('.github.com')) {
      return 'GitHub project links must use github.com.';
    }
    return null;
  }

  if (kind === 'certification') {
    if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
      return 'Certification link should point to the credential issuer verification URL.';
    }
    return null;
  }

  return null;
}

export function isValidLinkedInUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return getUrlDomainWarning(trimmed, 'linkedin') === null;
}

export function normalizeUrlForDisplay(value: string): string {
  return value.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

export function normalizeUrlForHref(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || !isValidUrl(trimmed)) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function formatShortLinkLabel(
  rawUrl: string,
  kind: UrlKind,
  projectName?: string,
  showFullUrls = false
): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (showFullUrls) return normalizeUrlForDisplay(trimmed);
  if (kind === 'linkedin') return 'LinkedIn';
  if (kind === 'certification') return 'Link';
  if (kind === 'project') {
    const host = parseHostname(trimmed) ?? '';
    if (host === 'github.com' || host.endsWith('.github.com')) {
      return 'GitHub';
    }
    return 'Project link';
  }
  const host = parseHostname(trimmed) ?? '';
  if (host === 'github.com' || host.endsWith('.github.com')) {
    return 'GitHub';
  }
  return 'Portfolio';
}

export function isKnownSkill(skill: string): boolean {
  const clean = skill.trim().toLowerCase();
  if (!clean) return false;
  if (KNOWN_SKILLS_SET.has(clean)) return true;
  const stripped = clean.replace(/[()]/g, '').trim();
  if (KNOWN_SKILLS_SET.has(stripped)) return true;
  // Multi-word compound phrases that contain a known canonical skill
  for (const known of KNOWN_SKILLS_SET) {
    if (known.length >= 3 && clean.includes(known)) return true;
  }
  return false;
}

export function isStraySkillWord(skill: string): boolean {
  const clean = skill.trim().toLowerCase();
  if (!clean) return true;
  if (STRAY_SKILL_WORDS.has(clean)) return true;
  if (/^\d+$/.test(clean)) return true;
  if (clean.length < 2 && clean !== 'c' && clean !== 'r') return true;
  return looksLikePromptOrInstructions(skill);
}

export function sanitizeSkillsList(skills: string[]): {
  cleaned: string[];
  removedStray: string[];
  unknownSkills: string[];
} {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  const removedStray: string[] = [];
  const unknownSkills: string[] = [];

  for (const raw of skills) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (isStraySkillWord(trimmed)) {
      removedStray.push(trimmed);
      continue;
    }
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
    if (!isKnownSkill(trimmed)) {
      unknownSkills.push(trimmed);
    }
  }
  return { cleaned, removedStray, unknownSkills };
}

export function validateStepFields(
  stepId: WizardStepId,
  data: ResumeData,
  country: CountryCode,
  careerStage: CareerStage,
  skippedSteps: WizardStepId[] = []
): Record<string, string> {
  const errors: Record<string, string> = {};
  const rule = getCountryRule(country);
  const isSkipped = skippedSteps.includes(stepId);

  if (stepId === 'about') {
    const role = data.personal.targetRole.trim();
    if (!role) {
      errors['targetRole'] = 'Target role is required.';
    } else if (looksLikePromptOrInstructions(role)) {
      errors['targetRole'] = 'Enter a job title, not prompt instructions.';
    } else if (role.length < 2 || !/[a-zA-Z]{2,}/.test(role) || !ROLE_TITLE_RE.test(role)) {
      errors['targetRole'] = 'Enter a valid job title using letters (minimum 2 characters).';
    }
    return errors;
  }

  if (stepId === 'personal') {
    const fullName = data.personal.fullName.trim();
    if (rule.personalFields.fullName.visibility === 'required' && !fullName) {
      errors['fullName'] = 'Full name is required.';
    } else if (fullName && (fullName.length < 2 || !PERSON_NAME_RE.test(fullName))) {
      errors['fullName'] = 'Enter a valid full name (letters and spaces only).';
    }

    const email = data.personal.email.trim();
    if (rule.personalFields.email.visibility === 'required' && !email) {
      errors['email'] = 'Email address is required.';
    } else if (email && !isValidEmail(email)) {
      errors['email'] = 'Enter a valid email address (format: name@domain.com).';
    }

    const phone = data.personal.phone.trim();
    if (rule.personalFields.phone.visibility === 'required' && !phone) {
      errors['phone'] = 'Phone number is required.';
    } else if (phone && !isValidPhone(phone)) {
      errors['phone'] = 'Enter 7–15 digits only (optional + prefix).';
    }

    const city = data.personal.city.trim();
    if (rule.personalFields.city.visibility === 'required' && !city) {
      errors['city'] = `${rule.personalFields.city.label} is required.`;
    } else if (city && (city.length < 2 || !CITY_NAME_RE.test(city))) {
      errors['city'] = 'Enter a valid city name (letters only).';
    }

    const liWarn = getUrlDomainWarning(data.personal.linkedin, 'linkedin');
    if (liWarn) errors['linkedin'] = liWarn;

    const portWarn = getUrlDomainWarning(data.personal.portfolio, 'portfolio');
    if (portWarn) errors['portfolio'] = portWarn;

    return errors;
  }

  if (stepId === 'summary' && !isSkipped) {
    if (looksLikePromptOrInstructions(data.summary)) {
      errors['summary'] = 'Remove prompt/instruction text and write your own summary.';
    }
    return errors;
  }

  if (stepId === 'experience' && !isSkipped) {
    data.experience.forEach((exp) => {
      if (!exp.role.trim()) {
        errors[`exp-${exp.id}-role`] = 'Job title is required.';
      }
      if (!exp.company.trim()) {
        errors[`exp-${exp.id}-company`] = 'Company name is required.';
      }
      if (isDateRangeInverted(exp.startDate, exp.endDate, exp.isCurrent)) {
        errors[`exp-${exp.id}-dates`] = 'End date cannot be earlier than start date.';
      }
      if (exp.bullets.some((b) => looksLikePromptOrInstructions(b))) {
        errors[`exp-${exp.id}-bullets`] = 'Bullets appear to contain prompt instructions instead of achievements.';
      }
    });
    return errors;
  }

  if (stepId === 'education') {
    if (isEducationRequired(careerStage) && data.education.length === 0) {
      errors['educationEmpty'] = 'Add at least one education entry to continue.';
      return errors;
    }
    if (!isSkipped) {
      data.education.forEach((edu) => {
        if (!edu.degree.trim()) {
          errors[`edu-${edu.id}-degree`] = 'Degree or program name is required.';
        }
        if (!edu.school.trim()) {
          errors[`edu-${edu.id}-school`] = 'School or university name is required.';
        }
        if (isDateRangeInverted(edu.startDate, edu.endDate, edu.isCurrent)) {
          errors[`edu-${edu.id}-dates`] = 'End date cannot be earlier than start date.';
        }
        const gpaVal = (edu.gpa ?? '').trim();
        const scaleVal = (edu.gpaOutOf ?? '').trim();
        if (gpaVal && !scaleVal) {
          errors[`edu-${edu.id}-outof`] = 'Scale is required when GPA / CGPA is entered (e.g. 4.0 or 10).';
        } else if (gpaVal && scaleVal) {
          const g = Number(gpaVal);
          const s = Number(scaleVal);
          if (Number.isFinite(s) && s <= 0) {
            errors[`edu-${edu.id}-outof`] = 'Scale must be greater than 0.';
          } else if (Number.isFinite(g) && Number.isFinite(s) && g > s) {
            errors[`edu-${edu.id}-outof`] = 'GPA cannot exceed the scale.';
          }
        }
      });
    }
    return errors;
  }

  if (stepId === 'projects' && !isSkipped) {
    data.projects.forEach((proj) => {
      if (!proj.name.trim()) {
        errors[`proj-${proj.id}-name`] = 'Project name is required.';
      }
      const projWarn = getUrlDomainWarning(proj.link, 'project');
      if (projWarn) {
        errors[`proj-${proj.id}-link`] = projWarn;
      }
      if (isDateRangeInverted(proj.startDate, proj.endDate, proj.isCurrent)) {
        errors[`proj-${proj.id}-dates`] = 'End date cannot be earlier than start date.';
      }
      if (proj.bullets.some((b) => looksLikePromptOrInstructions(b))) {
        errors[`proj-${proj.id}-bullets`] = 'Bullets appear to contain prompt instructions instead of outcomes.';
      }
    });
    return errors;
  }

  if (stepId === 'certifications' && !isSkipped) {
    data.certifications.forEach((cert) => {
      if (!cert.name.trim()) {
        errors[`cert-${cert.id}-name`] = 'Certification name is required.';
      }
      const certWarn = getUrlDomainWarning(cert.credentialUrl ?? '', 'certification');
      if (certWarn) {
        errors[`cert-${cert.id}-url`] = certWarn;
      }
    });
    return errors;
  }

  return errors;
}

export function validateResumeData(
  data: ResumeData,
  country: CountryCode = 'US',
  careerStage: CareerStage = 'experienced'
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const rule = getCountryRule(country);

  const personalErrors = validateStepFields('personal', data, country, careerStage);
  for (const [field, message] of Object.entries(personalErrors)) {
    issues.push({ field, message });
  }

  if (looksLikePromptOrInstructions(data.summary)) {
    issues.push({ field: 'summary', message: 'Summary contains prompt/instruction text.' });
  }

  data.experience.forEach((exp, idx) => {
    if (!exp.role.trim()) {
      issues.push({ field: `exp-${exp.id}-role`, message: `Experience #${idx + 1}: Job title is required.` });
    }
    if (!exp.company.trim()) {
      issues.push({ field: `exp-${exp.id}-company`, message: `Experience #${idx + 1}: Company name is required.` });
    }
    if (isDateRangeInverted(exp.startDate, exp.endDate, exp.isCurrent)) {
      issues.push({
        field: `exp-${exp.id}-dates`,
        message: `Experience #${idx + 1}: End date cannot be earlier than start date.`,
      });
    }
    if (exp.bullets.some((b) => looksLikePromptOrInstructions(b))) {
      issues.push({
        field: `exp-${exp.id}-bullets`,
        message: `Experience #${idx + 1}: Bullets contain prompt/instruction text.`,
      });
    }
  });

  if (isEducationRequired(careerStage) && data.education.length === 0) {
    issues.push({
      field: 'education',
      message: `Education is required for ${careerStage === 'student' ? 'Students' : 'Freshers'}.`,
    });
  }

  data.education.forEach((edu, idx) => {
    if (!edu.degree.trim()) {
      issues.push({ field: `edu-${edu.id}-degree`, message: `Education #${idx + 1}: Degree is required.` });
    }
    if (!edu.school.trim()) {
      issues.push({ field: `edu-${edu.id}-school`, message: `Education #${idx + 1}: School name is required.` });
    }
    if (isDateRangeInverted(edu.startDate, edu.endDate, edu.isCurrent)) {
      issues.push({
        field: `edu-${edu.id}-dates`,
        message: `Education #${idx + 1}: End date cannot be earlier than start date.`,
      });
    }
    if ((edu.gpa ?? '').trim() && !(edu.gpaOutOf ?? '').trim()) {
      issues.push({
        field: `edu-${edu.id}-outof`,
        message: `Education #${idx + 1}: Scale is required when GPA is entered.`,
      });
    }
  });

  data.projects.forEach((proj, idx) => {
    if (!proj.name.trim()) {
      issues.push({ field: `proj-${proj.id}-name`, message: `Project #${idx + 1}: Project name is required.` });
    }
    const projWarn = getUrlDomainWarning(proj.link, 'project');
    if (projWarn) {
      issues.push({ field: `proj-${proj.id}-link`, message: `Project #${idx + 1}: ${projWarn}` });
    }
    if (isDateRangeInverted(proj.startDate, proj.endDate, proj.isCurrent)) {
      issues.push({
        field: `proj-${proj.id}-dates`,
        message: `Project #${idx + 1}: End date cannot be earlier than start date.`,
      });
    }
    if (proj.bullets.some((b) => looksLikePromptOrInstructions(b))) {
      issues.push({
        field: `proj-${proj.id}-bullets`,
        message: `Project #${idx + 1}: Bullets contain prompt/instruction text.`,
      });
    }
  });

  data.certifications.forEach((cert, idx) => {
    if (!cert.name.trim()) {
      issues.push({
        field: `cert-${cert.id}-name`,
        message: `Certification #${idx + 1}: Name is required.`,
      });
    }
    const certWarn = getUrlDomainWarning(cert.credentialUrl ?? '', 'certification');
    if (certWarn) {
      issues.push({
        field: `cert-${cert.id}-url`,
        message: `Certification #${idx + 1}: ${certWarn}`,
      });
    }
  });

  if (rule.personalFields.phone.visibility === 'required' && !data.personal.phone.trim()) {
    if (!issues.some((i) => i.field === 'phone')) {
      issues.push({ field: 'phone', message: 'Phone number is required.' });
    }
  }

  return issues;
}
