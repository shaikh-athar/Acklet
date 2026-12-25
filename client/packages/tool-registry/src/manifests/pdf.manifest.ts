// packages/tool-registry/src/manifests/pdf.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

const SHARED_PDF_THEME = {
  accent: BLUE_ACCENT,
  font: {
    family: 'Scoutie Sans',
    fontFamily: "'Scoutie Sans', sans-serif",
    weights: [400, 500, 600, 700],
    fallback: 'sans-serif',
    source: 'google' as const
  },
  radius: '16px',
  density: 'default' as const,
  surfaceStyle: 'solid' as const
};

export const PDF_MERGE_MANIFEST: ToolRegistryItem = {
  id: 'pdf-merge',
  name: 'tools.pdf-merge.name',
  sidebarLabel: 'tools.pdf-merge.sidebarLabel',
  breadcrumbLabel: 'tools.pdf-merge.breadcrumbLabel',
  slug: 'pdf-merge',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'tools.pdf-merge.shortDescription',
  description: 'tools.pdf-merge.description',
  icon: 'merge',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 10,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf'],
    produces: ['pdf'],
    operations: ['merge', 'combine'],
    workflowRole: ['transform'],
    sourceHints: ['Combine multiple PDFs into one ordered document'],
    tags: ['pdf', 'merge', 'combine', 'organize'],
    intent: 'edit',
  },
  addedAt: '2026-12-06',
  updatedAt: '2026-12-06',
  accent: 'blue',
  accentHue: 221,
  theme: SHARED_PDF_THEME,
  navLinks: [
    { id: 'tool', label: 'Tool' }
  ],
  related: ['pdf-split', 'pdf-compress', 'file-converter'],
  suggestedTools: ['pdf-split', 'pdf-compress', 'file-converter'],
  seo: {
    title: 'tools.pdf-merge.seo.title',
    description: 'tools.pdf-merge.seo.description',
    keywords: ['pdf merge', 'merge pdf', 'combine pdf', 'join pdf files']
  }
};

export const PDF_SPLIT_MANIFEST: ToolRegistryItem = {
  id: 'pdf-split',
  name: 'tools.pdf-split.name',
  sidebarLabel: 'tools.pdf-split.sidebarLabel',
  breadcrumbLabel: 'tools.pdf-split.breadcrumbLabel',
  slug: 'pdf-split',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'tools.pdf-split.shortDescription',
  description: 'tools.pdf-split.description',
  icon: 'scissors',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 11,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf'],
    produces: ['pdf', 'file-any'],
    operations: ['split', 'extract-pages'],
    workflowRole: ['transform'],
    sourceHints: ['Extract specific pages or split your PDF into separate files'],
    tags: ['pdf', 'split', 'extract', 'pages'],
    intent: 'extract',
  },
  addedAt: '2026-12-06',
  updatedAt: '2026-12-06',
  accent: 'blue',
  accentHue: 221,
  theme: SHARED_PDF_THEME,
  navLinks: [
    { id: 'tool', label: 'Tool' }
  ],
  related: ['pdf-merge', 'pdf-compress', 'file-converter'],
  suggestedTools: ['pdf-merge', 'pdf-compress', 'file-converter'],
  seo: {
    title: 'tools.pdf-split.seo.title',
    description: 'tools.pdf-split.seo.description',
    keywords: ['pdf split', 'split pdf', 'extract pdf pages', 'pdf page extractor']
  }
};

export const PDF_COMPRESS_MANIFEST: ToolRegistryItem = {
  id: 'pdf-compress',
  name: 'tools.pdf-compress.name',
  sidebarLabel: 'tools.pdf-compress.sidebarLabel',
  breadcrumbLabel: 'tools.pdf-compress.breadcrumbLabel',
  slug: 'pdf-compress',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'tools.pdf-compress.shortDescription',
  description: 'tools.pdf-compress.description',
  icon: 'minimize-2',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 12,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf'],
    produces: ['pdf'],
    operations: ['compress', 'optimize'],
    workflowRole: ['transform'],
    sourceHints: ['Compress your PDF size while preserving sharp text and pages'],
    tags: ['pdf', 'compress', 'optimize', 'shrink'],
    intent: 'compress',
  },
  addedAt: '2026-12-06',
  updatedAt: '2026-12-06',
  accent: 'blue',
  accentHue: 221,
  theme: SHARED_PDF_THEME,
  navLinks: [
    { id: 'tool', label: 'Tool' }
  ],
  related: ['pdf-merge', 'pdf-split', 'file-converter'],
  suggestedTools: ['pdf-merge', 'pdf-split', 'file-converter'],
  seo: {
    title: 'tools.pdf-compress.seo.title',
    description: 'tools.pdf-compress.seo.description',
    keywords: ['pdf compress', 'compress pdf', 'reduce pdf size', 'shrink pdf']
  }
};

export const PDF_ORGANIZE_MANIFEST: ToolRegistryItem = {
  id: 'pdf-organize',
  name: 'tools.pdf-organize.name',
  sidebarLabel: 'tools.pdf-organize.sidebarLabel',
  breadcrumbLabel: 'tools.pdf-organize.breadcrumbLabel',
  slug: 'pdf-organize',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'tools.pdf-organize.shortDescription',
  description: 'tools.pdf-organize.description',
  icon: 'pdf-organize',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 13,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf'],
    produces: ['pdf'],
    operations: ['organize', 'reorder', 'rotate', 'delete-pages'],
    workflowRole: ['transform'],
    sourceHints: ['Edit page order, rotate spreads, or remove unwanted pages'],
    tags: ['pdf', 'organize', 'reorder', 'rotate', 'delete'],
    intent: 'edit',
  },
  addedAt: '2026-12-17',
  updatedAt: '2026-12-17',
  accent: 'blue',
  accentHue: 221,
  theme: SHARED_PDF_THEME,
  about: 'tools.pdf-organize.about',
  howTo: [
    'tools.pdf-organize.howTo.0',
    'tools.pdf-organize.howTo.1',
    'tools.pdf-organize.howTo.2'
  ],
  faqs: [
    {
      id: 'organize-upload',
      question: 'tools.pdf-organize.faqs.0.question',
      answer: 'tools.pdf-organize.faqs.0.answer'
    },
    {
      id: 'organize-undo',
      question: 'tools.pdf-organize.faqs.1.question',
      answer: 'tools.pdf-organize.faqs.1.answer'
    },
    {
      id: 'organize-original',
      question: 'tools.pdf-organize.faqs.2.question',
      answer: 'tools.pdf-organize.faqs.2.answer'
    },
    {
      id: 'organize-missing',
      question: 'tools.pdf-organize.faqs.3.question',
      answer: 'tools.pdf-organize.faqs.3.answer'
    }
  ],
  related: ['pdf-merge', 'pdf-split', 'pdf-compress'],
  suggestedTools: ['pdf-merge', 'pdf-split', 'pdf-compress'],
  seo: {
    title: 'tools.pdf-organize.seo.title',
    description: 'tools.pdf-organize.seo.description',
    keywords: ['pdf organize', 'organize pdf pages', 'reorder pdf pages', 'rotate pdf pages', 'delete pdf pages']
  }
};

export const PDF_CROP_MANIFEST: ToolRegistryItem = {
  id: 'pdf-crop',
  name: 'tools.pdf-crop.name',
  sidebarLabel: 'tools.pdf-crop.sidebarLabel',
  breadcrumbLabel: 'tools.pdf-crop.breadcrumbLabel',
  slug: 'pdf-crop',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'tools.pdf-crop.shortDescription',
  description: 'tools.pdf-crop.description',
  icon: 'pdf-crop',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 14,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf'],
    produces: ['pdf'],
    operations: ['crop', 'rotate', 'trim-margins'],
    workflowRole: ['transform'],
    sourceHints: ['Edit and trim page margins uniformly across PDF pages'],
    tags: ['pdf', 'crop', 'rotate', 'margins', 'trim'],
    intent: 'edit',
  },
  addedAt: '2026-12-17',
  updatedAt: '2026-12-17',
  accent: 'blue',
  accentHue: 221,
  theme: SHARED_PDF_THEME,
  about: 'tools.pdf-crop.about',
  howTo: [
    'tools.pdf-crop.howTo.0',
    'tools.pdf-crop.howTo.1',
    'tools.pdf-crop.howTo.2'
  ],
  faqs: [
    {
      id: 'crop-delete-content',
      question: 'tools.pdf-crop.faqs.0.question',
      answer: 'tools.pdf-crop.faqs.0.answer'
    },
    {
      id: 'crop-rotate-original',
      question: 'tools.pdf-crop.faqs.1.question',
      answer: 'tools.pdf-crop.faqs.1.answer'
    },
    {
      id: 'crop-viewers',
      question: 'tools.pdf-crop.faqs.2.question',
      answer: 'tools.pdf-crop.faqs.2.answer'
    },
    {
      id: 'crop-some-pages',
      question: 'tools.pdf-crop.faqs.3.question',
      answer: 'tools.pdf-crop.faqs.3.answer'
    }
  ],
  related: ['pdf-organize', 'pdf-compress', 'pdf-split'],
  suggestedTools: ['pdf-organize', 'pdf-compress', 'pdf-split'],
  seo: {
    title: 'tools.pdf-crop.seo.title',
    description: 'tools.pdf-crop.seo.description',
    keywords: ['pdf crop', 'crop pdf', 'trim pdf margins', 'rotate pdf pages', 'crop pdf online']
  }
};
