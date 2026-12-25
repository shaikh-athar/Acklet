// packages/tool-registry/src/manifests/resume-builder.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const RESUME_BUILDER_MANIFEST: ToolRegistryItem = {
  id: 'resume-builder',
  name: 'Resume Builder',
  sidebarLabel: 'Resume Builder',
  breadcrumbLabel: 'Resume Builder',
  slug: 'resume-builder',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'Build ATS-friendly single-column resume PDFs with selectable text and scoring.',
  about:
    'Resume Builder turns your work history, education, skills, projects, and certifications into a clean, single-column PDF with real selectable text that Applicant Tracking Systems can parse reliably.\n\nEverything stays in your browser with automatic localStorage drafts, multiple role versions, job-description keyword matching, bullet improvement suggestions, and a plain .txt fallback export.',
  description:
    'Create ATS-safe resumes in minutes using four single-column templates, consistent date formatting, live validation, section-level ATS scoring, and selectable-text PDF export.',
  icon: 'file-text',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 12,
  subdomain: 'resume-builder',
  executionMode: 'browser',
  layout: 'fullBleed',
  addedAt: '2026-12-23',
  updatedAt: '2026-12-23',
  accent: 'blue',
  accentHue: 217,
  supports: ['shield-check', 'zap', 'file-text'],
  capabilities: {
    accepts: ['text'],
    produces: ['pdf', 'text'],
    tags: ['resume', 'cv', 'ats', 'pdf', 'job', 'career'],
    intent: 'generate',
  },
  theme: {
    accent: BLUE_ACCENT,
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid',
  },
  facts: [
    { label: 'Privacy', value: '100% In Browser' },
    { label: 'Templates', value: '4 ATS-Safe Layouts' },
    { label: 'Exports', value: 'PDF + Plain .TXT' },
    { label: 'Fonts', value: 'Standard 10–12pt' },
  ],
  related: ['pdf-merge', 'datalens', 'clipboard'],
  suggestedTools: ['pdf-merge', 'pdf-compress', 'clipboard'],
  seo: {
    title: 'ATS Resume PDF Builder — Selectable Text & Live ATS Score | Acklet',
    description:
      'Build an ATS-friendly single-column resume PDF with real selectable text, live ATS scoring, JD keyword matching, and plain .txt fallback export.',
    keywords: ['ats resume builder', 'resume pdf', 'cv', 'selectable text resume', 'ats score checker'],
  },
};
