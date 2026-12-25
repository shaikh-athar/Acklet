// apps/tool-resume-builder/src/config/wizard-steps.config.ts
import type {
  CareerStage,
  CountryCode,
  ResumeSectionKey,
  WizardStepId,
} from './resume.models';
import { getCountryRule } from './country-rules.config';

export interface WizardStepMeta {
  id: WizardStepId;
  title: string;
  encouragement: string;
  estimatedMinutes: number;
  optional: boolean;
}

export const CAREER_STAGE_OPTIONS: ReadonlyArray<{
  id: CareerStage;
  label: string;
  hint: string;
}> = [
  { id: 'student', label: 'Student', hint: 'Currently studying · Education & projects first' },
  { id: 'fresher', label: 'Fresher (0–1 years)', hint: 'Recent graduate or early career' },
  { id: 'experienced', label: 'Experienced (1+ years)', hint: 'Work history highlighted first' },
  { id: 'career-switcher', label: 'Career switcher', hint: 'Transferable skills & experience first' },
];

export const WIZARD_STEP_META: Record<WizardStepId, WizardStepMeta> = {
  about: {
    id: 'about',
    title: 'About you',
    encouragement: "Let's start with the basics.",
    estimatedMinutes: 0.5,
    optional: false,
  },
  personal: {
    id: 'personal',
    title: 'Personal details',
    encouragement: 'Only the details employers in your country expect.',
    estimatedMinutes: 0.5,
    optional: false,
  },
  photo: {
    id: 'photo',
    title: 'Profile photo',
    encouragement: 'You can change or remove this anytime.',
    estimatedMinutes: 0.5,
    optional: true,
  },
  summary: {
    id: 'summary',
    title: 'Summary',
    encouragement: 'A quick 2–3 sentence intro works best.',
    estimatedMinutes: 1,
    optional: true,
  },
  experience: {
    id: 'experience',
    title: 'Experience',
    encouragement: 'Focus on one role at a time — measurable results stand out.',
    estimatedMinutes: 1.5,
    optional: true, // Required check skipped if user chooses "no experience yet" or is Student/Fresher
  },
  education: {
    id: 'education',
    title: 'Education',
    encouragement: "You're making great progress.",
    estimatedMinutes: 0.5,
    optional: false, // Dynamically optional for Experienced / Career switcher
  },
  skills: {
    id: 'skills',
    title: 'Skills',
    encouragement: "You're halfway there — tap suggestions or add your own.",
    estimatedMinutes: 0.5,
    optional: true,
  },
  projects: {
    id: 'projects',
    title: 'Projects',
    encouragement: 'Great way to show hands-on proof.',
    estimatedMinutes: 1,
    optional: true,
  },
  certifications: {
    id: 'certifications',
    title: 'Certifications',
    encouragement: 'Almost done — add licenses or skip for now.',
    estimatedMinutes: 0.5,
    optional: true,
  },
  review: {
    id: 'review',
    title: 'Review & template',
    encouragement: 'Pick your ATS-safe look and review your score.',
    estimatedMinutes: 0.5,
    optional: false,
  },
  preview: {
    id: 'preview',
    title: 'Preview & download',
    encouragement: 'Ready to export selectable-text PDF or plain .txt.',
    estimatedMinutes: 0,
    optional: false,
  },
};

export function isEducationRequired(stage: CareerStage): boolean {
  return stage === 'student' || stage === 'fresher';
}

export function isProjectsDefaultShown(stage: CareerStage): boolean {
  return stage === 'student' || stage === 'fresher';
}

export function getFlowStepIds(stage: CareerStage, country: CountryCode): WizardStepId[] {
  const rule = getCountryRule(country);
  const steps: WizardStepId[] = ['about', 'personal'];

  if (rule.photo.visibility !== 'hidden') {
    steps.push('photo');
  }

  steps.push('summary');

  if (stage === 'student' || stage === 'fresher') {
    steps.push('education', 'experience');
  } else {
    steps.push('experience', 'education');
  }

  steps.push('skills', 'projects', 'certifications', 'review', 'preview');
  return steps;
}

export function getEstimatedMinutesLeft(
  stepIds: WizardStepId[],
  currentStepId: WizardStepId
): number {
  const idx = stepIds.indexOf(currentStepId);
  if (idx === -1) return 0;
  const remaining = stepIds
    .slice(idx)
    .reduce((sum, id) => sum + WIZARD_STEP_META[id].estimatedMinutes, 0);
  return Math.max(0, Math.ceil(remaining));
}

export function getSummaryExampleForStage(stage: CareerStage, role: string): string {
  const roleTitle = role.trim() || 'Software Engineer';
  if (stage === 'student' || stage === 'fresher') {
    return `Motivated ${roleTitle} graduate with hands-on academic and personal project experience in modern web technologies, clean code, and collaborative delivery. Eager to contribute measurable impact on a fast-moving product team.`;
  }
  if (stage === 'career-switcher') {
    return `Detail-oriented ${roleTitle} transitioning with proven analytical, stakeholder communication, and problem-solving experience. Combining practical technical projects with domain expertise to deliver reliable user outcomes.`;
  }
  return `Results-driven ${roleTitle} with proven experience building reliable, accessible products and leading cross-functional delivery. Focused on measurable performance, clean architecture, and customer impact.`;
}

export function getSuggestedSkillsForRole(targetRole: string): string[] {
  const lower = targetRole.toLowerCase();
  if (/data|analyst|analytics|ml|ai|scientist/.test(lower)) {
    return ['Python', 'SQL', 'Excel', 'Tableau', 'Power BI', 'Statistics', 'Data Modeling', 'Git'];
  }
  if (/product|pm|manager/.test(lower)) {
    return ['Product Strategy', 'Roadmapping', 'SQL', 'User Research', 'A/B Testing', 'Jira', 'Agile', 'Analytics'];
  }
  if (/design|ux|ui/.test(lower)) {
    return ['Figma', 'Design Systems', 'Prototyping', 'User Research', 'Wireframing', 'WCAG Accessibility', 'HTML5', 'CSS3'];
  }
  if (/finance|account|audit|tax/.test(lower)) {
    return ['Financial Modeling', 'Excel', 'Accounting', 'Forecasting', 'SAP', 'SQL', 'Budgeting', 'Compliance'];
  }
  return [
    'TypeScript',
    'JavaScript',
    'Angular',
    'React',
    'HTML5',
    'CSS3',
    'Node.js',
    'SQL',
    'Git',
    'REST APIs',
    'Testing',
    'Communication',
  ];
}

/**
 * Determines final resume section order from career stage & template:
 * - Student & Fresher: Education and Projects before Experience
 * - Experienced: Experience first
 * - Career switcher: Summary -> Skills -> Experience -> Education -> Projects -> Certifications
 */
export function getCareerStageSectionOrder(
  stage: CareerStage,
  templateOrder: ResumeSectionKey[]
): ResumeSectionKey[] {
  if (stage === 'student' || stage === 'fresher') {
    return ['summary', 'education', 'projects', 'skills', 'experience', 'certifications'];
  }
  if (stage === 'career-switcher') {
    return ['summary', 'skills', 'experience', 'projects', 'education', 'certifications'];
  }
  // Experienced uses Experience before Education/Projects (respecting template variation like tech skills-first)
  return templateOrder.includes('experience')
    ? templateOrder
    : ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'];
}
