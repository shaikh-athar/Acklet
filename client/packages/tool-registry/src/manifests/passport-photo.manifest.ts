// packages/tool-registry/src/manifests/passport-photo.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const PASSPORT_PHOTO_MANIFEST: ToolRegistryItem = {
  id: 'passport-photo',
  name: 'tools.passport-photo.name',
  sidebarLabel: 'tools.passport-photo.sidebarLabel',
  breadcrumbLabel: 'tools.passport-photo.breadcrumbLabel',
  slug: 'passport-photo',
  category: 'Images',
  categorySlug: 'images',
  shortDescription: 'tools.passport-photo.shortDescription',
  about: 'tools.passport-photo.about',
  description: 'tools.passport-photo.description',
  icon: 'crop',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 10,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['image', 'png', 'jpeg', 'webp'],
    produces: ['image', 'jpeg', 'png', 'pdf'],
    operations: ['crop', 'resize', 'layout-sheet'],
    workflowRole: ['transform'],
    sourceHints: ['Edit and crop portrait photos to official passport dimensions'],
    tags: ['image', 'crop', 'resize', 'passport', 'id-photo', 'print'],
    intent: 'edit',
  },
  addedAt: '2026-12-05',
  updatedAt: '2026-12-05',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'download'],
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
    { label: 'tools.passport-photo.facts.0.label', value: 'tools.passport-photo.facts.0.value' },
    { label: 'tools.passport-photo.facts.1.label', value: 'tools.passport-photo.facts.1.value' },
    { label: 'tools.passport-photo.facts.2.label', value: 'tools.passport-photo.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.passport-photo.highlights.0.label', value: 'tools.passport-photo.highlights.0.value', tooltip: 'tools.passport-photo.highlights.0.tooltip' },
    { label: 'tools.passport-photo.highlights.1.label', value: 'tools.passport-photo.highlights.1.value', tooltip: 'tools.passport-photo.highlights.1.tooltip' },
    { label: 'tools.passport-photo.highlights.2.label', value: 'tools.passport-photo.highlights.2.value', tooltip: 'tools.passport-photo.highlights.2.tooltip' },
    { label: 'tools.passport-photo.highlights.3.label', value: 'tools.passport-photo.highlights.3.value', tooltip: 'tools.passport-photo.highlights.3.tooltip' }
  ],
  tabs: [
    { id: 'editor', label: 'tools.passport-photo.tabs.editor.label', icon: 'crop' }
  ],
  features: [
    'tools.passport-photo.features.0',
    'tools.passport-photo.features.1',
    'tools.passport-photo.features.2',
    'tools.passport-photo.features.3',
    'tools.passport-photo.features.4',
    'tools.passport-photo.features.5',
    'tools.passport-photo.features.6'
  ],
  howTo: [
    'tools.passport-photo.howTo.0',
    'tools.passport-photo.howTo.1',
    'tools.passport-photo.howTo.2',
    'tools.passport-photo.howTo.3'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'tools.passport-photo.faqs.0.question',
      answer: 'tools.passport-photo.faqs.0.answer'
    },
    {
      id: 'presets',
      question: 'tools.passport-photo.faqs.1.question',
      answer: 'tools.passport-photo.faqs.1.answer'
    },
    {
      id: 'filesize',
      question: 'tools.passport-photo.faqs.2.question',
      answer: 'tools.passport-photo.faqs.2.answer'
    },
    {
      id: 'dpi',
      question: 'tools.passport-photo.faqs.3.question',
      answer: 'tools.passport-photo.faqs.3.answer'
    }
  ],
  related: ['image-compressor', 'watermark-remover', 'image-converter', 'file-converter'],
  suggestedTools: ['image-compressor', 'watermark-remover', 'image-converter'],
  seo: {
    title: 'tools.passport-photo.seo.title',
    description: 'tools.passport-photo.seo.description',
    keywords: [
      'passport photo resizer',
      'visa photo maker',
      '35x35 mm photo',
      '2x2 inch photo',
      'us dv lottery photo 600x600',
      'upsc ssc neet photo resizer',
      'india stamp size photo',
      '4x6 passport photo print sheet',
      'govt form photo resize',
      'compress passport photo'
    ]
  }
};
