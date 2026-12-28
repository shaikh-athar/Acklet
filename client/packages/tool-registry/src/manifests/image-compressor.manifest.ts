// packages/tool-registry/src/manifests/image-compressor.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const IMAGE_COMPRESSOR_MANIFEST: ToolRegistryItem = {
  id: 'image-compressor',
  name: 'tools.image-compressor.name',
  sidebarLabel: 'tools.image-compressor.sidebarLabel',
  breadcrumbLabel: 'tools.image-compressor.breadcrumbLabel',
  slug: 'image-compressor',
  category: 'Media',
  categorySlug: 'media',
  shortDescription: 'tools.image-compressor.shortDescription',
  about: 'tools.image-compressor.about',
  description: 'tools.image-compressor.description',
  icon: 'minimize-2',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 9,
  layout: 'fullBleed',
  capabilities: {
    accepts: ['image', 'png', 'jpeg', 'webp', 'avif', 'gif'],
    produces: ['image', 'png', 'jpeg', 'webp', 'avif'],
    operations: ['compress', 'optimize', 'resize'],
    workflowRole: ['transform'],
    sourceHints: ['Compress image or GIF file size with high visual quality'],
    tags: ['image', 'compress', 'optimize', 'shrink', 'size'],
    intent: 'compress',
  },
  addedAt: '2026-11-11',
  updatedAt: '2026-11-11',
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
    { label: 'tools.image-compressor.facts.0.label', value: 'tools.image-compressor.facts.0.value' },
    { label: 'tools.image-compressor.facts.1.label', value: 'tools.image-compressor.facts.1.value' },
    { label: 'tools.image-compressor.facts.2.label', value: 'tools.image-compressor.facts.2.value' },
    { label: 'tools.image-compressor.facts.3.label', value: 'tools.image-compressor.facts.3.value' }
  ],
  highlights: [
    { label: 'tools.image-compressor.highlights.0.label', value: 'tools.image-compressor.highlights.0.value', tooltip: 'tools.image-compressor.highlights.0.tooltip' },
    { label: 'tools.image-compressor.highlights.1.label', value: 'tools.image-compressor.highlights.1.value', tooltip: 'tools.image-compressor.highlights.1.tooltip' },
    { label: 'tools.image-compressor.highlights.2.label', value: 'tools.image-compressor.highlights.2.value', tooltip: 'tools.image-compressor.highlights.2.tooltip' },
    { label: 'tools.image-compressor.highlights.3.label', value: 'tools.image-compressor.highlights.3.value', tooltip: 'tools.image-compressor.highlights.3.tooltip' }
  ],
  tabs: [
    { id: 'compressor', label: 'tools.image-compressor.tabs.compressor.label', icon: 'minimize-2' }
  ],
  features: [
    'tools.image-compressor.features.0',
    'tools.image-compressor.features.1',
    'tools.image-compressor.features.2',
    'tools.image-compressor.features.3',
    'tools.image-compressor.features.4',
    'tools.image-compressor.features.5',
    'tools.image-compressor.features.6',
    'tools.image-compressor.features.7',
    'tools.image-compressor.features.8',
    'tools.image-compressor.features.9'
  ],
  howTo: [
    'tools.image-compressor.howTo.0',
    'tools.image-compressor.howTo.1',
    'tools.image-compressor.howTo.2',
    'tools.image-compressor.howTo.3',
    'tools.image-compressor.howTo.4'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'tools.image-compressor.faqs.0.question',
      answer: 'tools.image-compressor.faqs.0.answer'
    },
    {
      id: 'quality',
      question: 'tools.image-compressor.faqs.1.question',
      answer: 'tools.image-compressor.faqs.1.answer'
    },
    {
      id: 'limits',
      question: 'tools.image-compressor.faqs.2.question',
      answer: 'tools.image-compressor.faqs.2.answer'
    },
    {
      id: 'formats',
      question: 'tools.image-compressor.faqs.3.question',
      answer: 'tools.image-compressor.faqs.3.answer'
    },
    {
      id: 'overrides',
      question: 'tools.image-compressor.faqs.4.question',
      answer: 'tools.image-compressor.faqs.4.answer'
    }
  ],
  related: ['image-converter', 'file-converter', 'qr', 'datalens'],
  suggestedTools: ['image-converter', 'file-converter', 'qr', 'datalens'],
  seo: {
    title: 'tools.image-compressor.seo.title',
    description: 'tools.image-compressor.seo.description',
    keywords: ['image compressor', 'make images smaller', 'compress images online', 'reduce image file size', 'free image compressor', 'private image compressor', 'batch image compression']
  }
};

