// packages/tool-registry/src/manifests/photo-metadata.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const PHOTO_METADATA_MANIFEST: ToolRegistryItem = {
  id: 'photo-metadata',
  name: 'tools.photo-metadata.name',
  sidebarLabel: 'tools.photo-metadata.sidebarLabel',
  breadcrumbLabel: 'tools.photo-metadata.breadcrumbLabel',
  slug: 'photo-metadata',
  category: 'Media',
  categorySlug: 'media',
  shortDescription: 'tools.photo-metadata.shortDescription',
  about: 'tools.photo-metadata.about',
  description: 'tools.photo-metadata.description',
  icon: 'shield-check',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 11,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['image', 'jpeg', 'png', 'webp', 'heic'],
    produces: ['image', 'jpeg', 'png', 'webp', 'text'],
    operations: ['inspect-exif', 'strip-metadata'],
    workflowRole: ['transform', 'sink'],
    sourceHints: ['Inspect hidden EXIF/GPS camera data or strip metadata privately'],
    tags: ['image', 'exif', 'metadata', 'privacy', 'gps', 'strip', 'inspect'],
    intent: 'inspect',
  },
  addedAt: '2026-12-06',
  updatedAt: '2026-12-06',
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
    { label: 'tools.photo-metadata.facts.0.label', value: 'tools.photo-metadata.facts.0.value' },
    { label: 'tools.photo-metadata.facts.1.label', value: 'tools.photo-metadata.facts.1.value' },
    { label: 'tools.photo-metadata.facts.2.label', value: 'tools.photo-metadata.facts.2.value' },
    { label: 'tools.photo-metadata.facts.3.label', value: 'tools.photo-metadata.facts.3.value' }
  ],
  highlights: [
    { label: 'tools.photo-metadata.highlights.0.label', value: 'tools.photo-metadata.highlights.0.value', tooltip: 'tools.photo-metadata.highlights.0.tooltip' },
    { label: 'tools.photo-metadata.highlights.1.label', value: 'tools.photo-metadata.highlights.1.value', tooltip: 'tools.photo-metadata.highlights.1.tooltip' },
    { label: 'tools.photo-metadata.highlights.2.label', value: 'tools.photo-metadata.highlights.2.value', tooltip: 'tools.photo-metadata.highlights.2.tooltip' },
    { label: 'tools.photo-metadata.highlights.3.label', value: 'tools.photo-metadata.highlights.3.value', tooltip: 'tools.photo-metadata.highlights.3.tooltip' }
  ],
  tabs: [
    { id: 'inspector', label: 'tools.photo-metadata.tabs.inspector.label', icon: 'shield-check' }
  ],
  features: [
    'tools.photo-metadata.features.0',
    'tools.photo-metadata.features.1',
    'tools.photo-metadata.features.2',
    'tools.photo-metadata.features.3',
    'tools.photo-metadata.features.4',
    'tools.photo-metadata.features.5',
    'tools.photo-metadata.features.6',
    'tools.photo-metadata.features.7'
  ],
  howTo: [
    'tools.photo-metadata.howTo.0',
    'tools.photo-metadata.howTo.1',
    'tools.photo-metadata.howTo.2',
    'tools.photo-metadata.howTo.3'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'tools.photo-metadata.faqs.0.question',
      answer: 'tools.photo-metadata.faqs.0.answer'
    },
    {
      id: 'lossless',
      question: 'tools.photo-metadata.faqs.1.question',
      answer: 'tools.photo-metadata.faqs.1.answer'
    },
    {
      id: 'verification',
      question: 'tools.photo-metadata.faqs.2.question',
      answer: 'tools.photo-metadata.faqs.2.answer'
    },
    {
      id: 'formats',
      question: 'tools.photo-metadata.faqs.3.question',
      answer: 'tools.photo-metadata.faqs.3.answer'
    }
  ],
  related: ['image-compressor', 'image-converter', 'passport-photo', 'file-converter'],
  suggestedTools: ['image-compressor', 'image-converter', 'passport-photo'],
  seo: {
    title: 'tools.photo-metadata.seo.title',
    description: 'tools.photo-metadata.seo.description',
    keywords: [
      'photo metadata viewer',
      'exif remover',
      'remove gps from photo',
      'strip exif data',
      'clean photo metadata',
      'remove iptc xmp exif',
      'private exif viewer'
    ]
  }
};
