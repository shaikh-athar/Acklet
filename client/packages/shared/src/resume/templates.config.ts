// apps/tool-resume-builder/src/config/templates.config.ts
import type {
  EducationEntry,
  ResumeAccentId,
  ResumeAccentSpec,
  ResumeData,
  ResumeSectionKey,
  ResumeTemplateId,
  ResumeTemplateSpec,
} from './resume.models';

/**
 * Combines optional GPA / Out-of scale and coursework/details into a single ATS line.
 */
export function formatEducationSummary(edu: Pick<EducationEntry, 'gpa' | 'gpaOutOf' | 'details'>): string {
  const gpa = (edu.gpa ?? '').trim();
  const outOf = (edu.gpaOutOf ?? '').trim();
  const gpaPart = gpa ? (outOf ? `GPA: ${gpa} / ${outOf}` : `GPA: ${gpa}`) : '';
  const detailsPart = (edu.details ?? '').trim();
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

export const RESUME_TEMPLATES: readonly ResumeTemplateSpec[] = [
  {
    id: 'classic',
    name: 'Single Column Classic',
    tagline: 'Timeless serif hierarchy with crisp horizontal dividers.',
    fontFamilyCss: 'Georgia, "Times New Roman", Times, serif',
    fontFamilyLabel: 'Times New Roman / Serif',
    pdfFontStyle: 'serif',
    bodySizePt: 10.5,
    maxRecommendedPages: 2,
    headerAlign: 'center',
    sectionOrder: ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'],
    headingStyle: 'rule-below',
  },
  {
    id: 'modern',
    name: 'Modern Minimal',
    tagline: 'Clean sans-serif spacing with a sharp dark accent rule.',
    fontFamilyCss: 'Arial, Helvetica, sans-serif',
    fontFamilyLabel: 'Arial / Sans-serif',
    pdfFontStyle: 'sans',
    bodySizePt: 10,
    maxRecommendedPages: 1,
    headerAlign: 'left',
    sectionOrder: ['summary', 'experience', 'education', 'skills', 'projects', 'certifications'],
    headingStyle: 'accent-left',
  },
  {
    id: 'tech',
    name: 'Tech & Engineering',
    tagline: 'Skills-first order highlighting stack, systems, and projects.',
    fontFamilyCss: 'Arial, Helvetica, sans-serif',
    fontFamilyLabel: 'Arial / Sans-serif',
    pdfFontStyle: 'sans',
    bodySizePt: 10,
    maxRecommendedPages: 2,
    headerAlign: 'left',
    sectionOrder: ['summary', 'skills', 'experience', 'projects', 'education', 'certifications'],
    headingStyle: 'uppercase-bar',
  },
  {
    id: 'fresher',
    name: 'Fresher & Graduate',
    tagline: 'Education-first layout for students and early-career roles.',
    fontFamilyCss: 'Calibri, Arial, Helvetica, sans-serif',
    fontFamilyLabel: 'Calibri / Sans-serif',
    pdfFontStyle: 'sans',
    bodySizePt: 10.5,
    maxRecommendedPages: 1,
    headerAlign: 'center',
    sectionOrder: ['summary', 'education', 'skills', 'projects', 'experience', 'certifications'],
    headingStyle: 'subtle-caps',
  },
];

export const RESUME_ACCENTS: readonly ResumeAccentSpec[] = [
  { id: 'charcoal', label: 'Charcoal', hex: '#111827' },
  { id: 'navy', label: 'Navy', hex: '#1E3A5F' },
  { id: 'slate', label: 'Slate', hex: '#334155' },
  { id: 'forest', label: 'Forest', hex: '#14532D' },
  { id: 'burgundy', label: 'Burgundy', hex: '#6B1D2F' },
];

export function getTemplateSpec(id: ResumeTemplateId): ResumeTemplateSpec {
  return RESUME_TEMPLATES.find((t) => t.id === id) ?? RESUME_TEMPLATES[0];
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

export function createSampleResumeData(): ResumeData {
  return {
    personal: {
      fullName: 'Maya Patel',
      targetRole: 'Senior Frontend Engineer',
      email: 'maya.patel@example.com',
      phone: '(415) 555-0194',
      city: 'San Francisco, CA',
      linkedin: 'https://linkedin.com/in/maya-patel-dev',
      portfolio: 'https://mayapatel.dev',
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
        link: 'https://github.com/mayapatel/pulsemetrics',
        startDate: '2024-01',
        endDate: '2024-04',
        isCurrent: false,
        bullets: [
          'Engineered a zero-dependency CSV parser in Web Workers capable of processing 250,000 rows in under 1.2 seconds.',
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

export const SAMPLE_JOB_DESCRIPTION = `We are seeking a Senior Frontend Engineer experienced with TypeScript, Angular, React, HTML5, CSS3, REST APIs, and GraphQL. You will architect accessible (WCAG) design systems, optimize Core Web Vitals and web performance, collaborate with product and backend teams using Git and CI/CD, and maintain automated tests with Playwright and Vitest. Experience with Docker, Kubernetes, or SQL is a plus. Strong communication and mentoring skills required.`;
