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
  name: 'PDF Merge',
  sidebarLabel: 'PDF Merge',
  breadcrumbLabel: 'PDF Merge',
  slug: 'pdf-merge',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'Combine up to 20 PDF files in the order you choose.',
  description: 'Combine up to 20 PDF files in the order you choose directly in your browser.',
  icon: 'merge',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 10,
  subdomain: 'pdf-merge',
  executionMode: 'browser',
  layout: 'fullBleed',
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
    title: 'PDF Merge — Combine PDFs in Order | Acklet',
    description: 'Combine up to 20 PDF files in the order you choose directly in your browser.',
    keywords: ['pdf merge', 'merge pdf', 'combine pdf', 'join pdf files']
  }
};

export const PDF_SPLIT_MANIFEST: ToolRegistryItem = {
  id: 'pdf-split',
  name: 'PDF Split',
  sidebarLabel: 'PDF Split',
  breadcrumbLabel: 'PDF Split',
  slug: 'pdf-split',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'Extract page ranges, split every N pages, or save each page separately.',
  description: 'Extract page ranges, split every N pages, or save each page separately directly in your browser.',
  icon: 'scissors',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 11,
  subdomain: 'pdf-split',
  executionMode: 'browser',
  layout: 'fullBleed',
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
    title: 'PDF Split — Extract & Split PDF Pages | Acklet',
    description: 'Extract page ranges, split every N pages, or save each page separately directly in your browser.',
    keywords: ['pdf split', 'split pdf', 'extract pdf pages', 'pdf page extractor']
  }
};

export const PDF_COMPRESS_MANIFEST: ToolRegistryItem = {
  id: 'pdf-compress',
  name: 'PDF Compress',
  sidebarLabel: 'PDF Compress',
  breadcrumbLabel: 'PDF Compress',
  slug: 'pdf-compress',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'Choose a compression level and see the size before and after.',
  description: 'Choose a compression level and see the size before and after directly in your browser.',
  icon: 'minimize-2',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 12,
  subdomain: 'pdf-compress',
  executionMode: 'browser',
  layout: 'fullBleed',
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
    title: 'PDF Compress — Make PDFs Smaller | Acklet',
    description: 'Make your PDFs smaller with Low, Medium, or High compression and see before-and-after file sizes in your browser.',
    keywords: ['pdf compress', 'compress pdf', 'reduce pdf size', 'shrink pdf']
  }
};
