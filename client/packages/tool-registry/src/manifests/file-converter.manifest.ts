// packages/tool-registry/src/manifests/file-converter.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const FILE_CONVERTER_MANIFEST: ToolRegistryItem = {
  id: 'file-converter',
  name: 'tools.file-converter.name',
  sidebarLabel: 'tools.file-converter.sidebarLabel',
  breadcrumbLabel: 'tools.file-converter.breadcrumbLabel',
  slug: 'file-converter',
  category: 'Converters',
  categorySlug: 'converters',
  shortDescription: 'tools.file-converter.shortDescription',
  about: 'tools.file-converter.about',
  description: 'tools.file-converter.description',
  icon: 'arrow-left-right',
  version: '1.2.0',
  status: 'live',
  requiresBackend: false,
  badge: 'updated',
  featured: true,
  order: 6,
  layout: 'fullBleed',
  capabilities: {
    accepts: ['pdf', 'image', 'png', 'jpeg', 'webp', 'avif', 'heic', 'text', 'code', 'file-any'],
    produces: ['pdf', 'image', 'png', 'jpeg', 'webp', 'avif', 'text', 'file-any'],
    operations: ['convert', 'export'],
    workflowRole: ['transform'],
    sourceHints: ['Convert your file into another document, image, or data format'],
    tags: ['convert', 'document', 'spreadsheet', 'export', 'format'],
    intent: 'convert',
  },
  addedAt: '2026-11-06',
  updatedAt: '2026-11-06',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'lock'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', sans-serif",
      weights: [300, 400, 500, 600, 700],
      fallback: 'sans-serif',
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'tools.file-converter.facts.0.label', value: 'tools.file-converter.facts.0.value' },
    { label: 'tools.file-converter.facts.1.label', value: 'tools.file-converter.facts.1.value' },
    { label: 'tools.file-converter.facts.2.label', value: 'tools.file-converter.facts.2.value' },
    { label: 'tools.file-converter.facts.3.label', value: 'tools.file-converter.facts.3.value' }
  ],
  highlights: [
    { label: 'tools.file-converter.highlights.0.label', value: 'tools.file-converter.highlights.0.value', tooltip: 'tools.file-converter.highlights.0.tooltip' },
    { label: 'tools.file-converter.highlights.1.label', value: 'tools.file-converter.highlights.1.value', tooltip: 'tools.file-converter.highlights.1.tooltip' },
    { label: 'tools.file-converter.highlights.2.label', value: 'tools.file-converter.highlights.2.value', tooltip: 'tools.file-converter.highlights.2.tooltip' },
    { label: 'tools.file-converter.highlights.3.label', value: 'tools.file-converter.highlights.3.value', tooltip: 'tools.file-converter.highlights.3.tooltip' }
  ],
  tabs: [
    { id: 'converter', label: 'tools.file-converter.tabs.converter.label', icon: 'arrow-left-right' }
  ],
  features: [
    'tools.file-converter.features.0',
    'tools.file-converter.features.1',
    'tools.file-converter.features.2',
    'tools.file-converter.features.3',
    'tools.file-converter.features.4',
    'tools.file-converter.features.5',
    'tools.file-converter.features.6',
    'tools.file-converter.features.7',
    'tools.file-converter.features.8',
    'tools.file-converter.features.9',
    'tools.file-converter.features.10',
    'tools.file-converter.features.11',
    'tools.file-converter.features.12'
  ],
  howTo: [
    'tools.file-converter.howTo.0',
    'tools.file-converter.howTo.1',
    'tools.file-converter.howTo.2',
    'tools.file-converter.howTo.3',
    'tools.file-converter.howTo.4'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'tools.file-converter.faqs.0.question',
      answer: 'tools.file-converter.faqs.0.answer'
    },
    {
      id: 'limits',
      question: 'tools.file-converter.faqs.1.question',
      answer: 'tools.file-converter.faqs.1.answer'
    },
    {
      id: 'formats',
      question: 'tools.file-converter.faqs.2.question',
      answer: 'tools.file-converter.faqs.2.answer'
    },
    {
      id: 'transparency',
      question: 'tools.file-converter.faqs.3.question',
      answer: 'tools.file-converter.faqs.3.answer'
    },
    {
      id: 'subtitles',
      question: 'tools.file-converter.faqs.4.question',
      answer: 'tools.file-converter.faqs.4.answer'
    }
  ],
  related: ['clipboard', 'datalens', 'barcode', 'qr', 'temp-email', 'urlshortener'],
  seo: {
    title: 'tools.file-converter.seo.title',
    description: 'tools.file-converter.seo.description',
    keywords: [
      'file converter',
      'universal file converter',
      'image converter',
      'subtitle converter',
      'vcard converter',
      'png to webp',
      'heic to jpg',
      'avif to png',
      'srt to vtt',
      'vcf to csv',
      'free online file converter'
    ]
  }
};

/** Separate, independent manifest for Image Converter */
export const IMAGE_CONVERTER_MANIFEST: ToolRegistryItem = {
  id: 'image-converter',
  name: 'tools.image-converter.name',
  sidebarLabel: 'tools.image-converter.sidebarLabel',
  breadcrumbLabel: 'tools.image-converter.breadcrumbLabel',
  slug: 'image-converter',
  category: 'Media',
  categorySlug: 'media',
  shortDescription: 'tools.image-converter.shortDescription',
  about: 'tools.image-converter.about',
  description: 'tools.image-converter.description',
  icon: 'image',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: false,
  order: 8,
  layout: 'fullBleed',
  capabilities: {
    accepts: ['image', 'png', 'jpeg', 'webp', 'avif', 'heic', 'gif'],
    produces: ['image', 'png', 'jpeg', 'webp', 'avif', 'gif', 'pdf'],
    operations: ['convert', 'resize', 'quality'],
    workflowRole: ['transform'],
    sourceHints: ['Convert image format to WebP, PNG, JPG, AVIF, or PDF'],
    tags: ['image', 'convert', 'format', 'resize', 'webp', 'png', 'jpg'],
    intent: 'convert',
  },
  addedAt: '2026-11-06',
  updatedAt: '2026-11-06',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'lock'],
  features: [
    'tools.image-converter.features.0',
    'tools.image-converter.features.1',
    'tools.image-converter.features.2',
    'tools.image-converter.features.3'
  ],
  howTo: [
    'tools.image-converter.howTo.0',
    'tools.image-converter.howTo.1',
    'tools.image-converter.howTo.2'
  ],
  faqs: [
    {
      id: 'img-privacy',
      question: 'tools.image-converter.faqs.0.question',
      answer: 'tools.image-converter.faqs.0.answer'
    }
  ],
  seo: {
    title: 'tools.image-converter.seo.title',
    description: 'tools.image-converter.seo.description',
    keywords: ['image converter', 'jpg to webp', 'png to webp', 'convert images']
  }
};

export const UNIVERSAL_FILE_CONVERTER_MANIFEST = FILE_CONVERTER_MANIFEST;
