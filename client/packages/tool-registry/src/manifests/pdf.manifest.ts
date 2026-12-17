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
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf'],
    produces: ['pdf'],
    tags: ['pdf', 'merge', 'combine', 'organize'],
    intent: 'edit'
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
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf'],
    produces: ['pdf', 'file-any'],
    tags: ['pdf', 'split', 'extract', 'pages'],
    intent: 'extract'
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
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf'],
    produces: ['pdf'],
    tags: ['pdf', 'compress', 'optimize', 'shrink'],
    intent: 'compress'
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
    title: 'PDF Compress — Make PDFs Smaller | Acklet',
    description: 'Make your PDFs smaller with Low, Medium, or High compression and see before-and-after file sizes in your browser.',
    keywords: ['pdf compress', 'compress pdf', 'reduce pdf size', 'shrink pdf']
  }
};

export const PDF_ORGANIZE_MANIFEST: ToolRegistryItem = {
  id: 'pdf-organize',
  name: 'PDF Organize',
  sidebarLabel: 'PDF Organize',
  breadcrumbLabel: 'PDF Organize',
  slug: 'pdf-organize',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'Reorder, rotate, and delete PDF pages in a visual grid.',
  description: 'Reorder, rotate, and delete pages in your PDF directly in your browser without uploading files.',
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
    tags: ['pdf', 'organize', 'reorder', 'rotate', 'delete'],
    intent: 'edit'
  },
  addedAt: '2026-12-17',
  updatedAt: '2026-12-17',
  accent: 'blue',
  accentHue: 221,
  theme: SHARED_PDF_THEME,
  about: 'PDF Organize lets you visually rearrange, rotate, and remove pages inside any PDF document directly in your browser without uploading confidential files to a server.',
  howTo: [
    'Select or drop a single PDF file (up to 500 pages, 50 MB).',
    'Drag pages to reorder them, rotate individual or all pages, or delete unwanted pages with per-card undo.',
    'Click Organize PDF to build your updated document, preview the result, and download.'
  ],
  faqs: [
    {
      id: 'organize-upload',
      question: 'Does it upload my file?',
      answer: 'No. Page thumbnails, edits, and PDF assembly run 100% locally in your browser memory—your file never leaves your device.'
    },
    {
      id: 'organize-undo',
      question: 'Can I undo?',
      answer: 'Yes. Deleted pages remain visible in the grid with an Undo button on each card, and Reset edits restores the original page order and orientation.'
    },
    {
      id: 'organize-original',
      question: 'Does it change the original?',
      answer: 'No. Your original file bytes are never modified. All changes live in a non-destructive edit plan and produce a new organized PDF.'
    },
    {
      id: 'organize-missing',
      question: 'Why is a page missing?',
      answer: 'Deleted pages are removed from the output only. Any page marked as deleted in the grid is omitted when generating the organized PDF.'
    }
  ],
  related: ['pdf-merge', 'pdf-split', 'pdf-compress'],
  suggestedTools: ['pdf-merge', 'pdf-split', 'pdf-compress'],
  seo: {
    title: 'PDF Organize — Reorder, Rotate & Delete PDF Pages | Acklet',
    description: 'Reorder, rotate, and delete pages in your PDF in a visual grid directly in your browser.',
    keywords: ['pdf organize', 'organize pdf pages', 'reorder pdf pages', 'rotate pdf pages', 'delete pdf pages']
  }
};

export const PDF_CROP_MANIFEST: ToolRegistryItem = {
  id: 'pdf-crop',
  name: 'PDF Crop',
  sidebarLabel: 'PDF Crop',
  breadcrumbLabel: 'PDF Crop',
  slug: 'pdf-crop',
  category: 'Documents',
  categorySlug: 'documents',
  shortDescription: 'Crop PDF margins visually or by mm/% and rotate pages in your browser.',
  description: 'Crop PDF page margins and rotate pages directly in your browser without uploading files.',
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
    tags: ['pdf', 'crop', 'rotate', 'margins', 'trim'],
    intent: 'edit'
  },
  addedAt: '2026-12-17',
  updatedAt: '2026-12-17',
  accent: 'blue',
  accentHue: 221,
  theme: SHARED_PDF_THEME,
  about: 'PDF Crop lets you trim unwanted margins visually or with exact millimeter and percentage measurements, and rotate pages cleanly inside your browser without uploading files.',
  howTo: [
    'Upload or drop a single PDF file (up to 500 pages, 50 MB).',
    'Drag the crop box handles or enter Top, Right, Bottom, and Left margins in mm or %, and optionally choose pages or a 90°/180° rotation in the Rotate tab.',
    'Click Crop PDF to update the page boxes, compare the before-and-after preview, and download.'
  ],
  faqs: [
    {
      id: 'crop-delete-content',
      question: 'Does cropping delete content?',
      answer: 'No. Content outside the crop box is hidden rather than removed. Note that viewers that ignore CropBox may still show it, though PDF Crop sets both CropBox and MediaBox.'
    },
    {
      id: 'crop-rotate-original',
      question: 'Does rotate change the original?',
      answer: 'No. Your original file bytes are never modified—rotations and crops are written only to the newly downloaded PDF.'
    },
    {
      id: 'crop-viewers',
      question: 'Why do some viewers show the full page?',
      answer: 'PDF files store multiple page boxes (MediaBox and CropBox). Some lightweight viewers ignore CropBox; PDF Crop updates both CropBox and MediaBox to match so modern browsers and desktop viewers show the cropped region.'
    },
    {
      id: 'crop-some-pages',
      question: 'Can I crop only some pages?',
      answer: 'Yes. Switch the scope selector to Selected pages to pick specific pages or enter a page range for cropping or rotation.'
    }
  ],
  related: ['pdf-organize', 'pdf-compress', 'pdf-split'],
  suggestedTools: ['pdf-organize', 'pdf-compress', 'pdf-split'],
  seo: {
    title: 'PDF Crop — Trim Margins & Rotate PDF Pages | Acklet',
    description: 'Crop PDF margins visually or by exact measurements and rotate pages directly in your browser.',
    keywords: ['pdf crop', 'crop pdf', 'trim pdf margins', 'rotate pdf pages', 'crop pdf online']
  }
};
