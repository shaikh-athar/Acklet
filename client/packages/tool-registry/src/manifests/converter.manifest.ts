// packages/tool-registry/src/manifests/converter.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const CONVERTER_MANIFEST: ToolRegistryItem = {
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
  icon: 'file-text',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 7,
  executionMode: 'cloud',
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
  supports: ['shield-check', 'zap', 'download'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', system-ui, -apple-system, sans-serif",
      fallback: 'system-ui, -apple-system, sans-serif',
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
    { label: 'tools.file-converter.highlights.2.label', value: 'tools.file-converter.highlights.2.value', tooltip: 'tools.file-converter.highlights.2.tooltip' }
  ],
  features: [
    'tools.file-converter.features.0',
    'tools.file-converter.features.1',
    'tools.file-converter.features.2',
    'tools.file-converter.features.3',
    'tools.file-converter.features.4',
    'tools.file-converter.features.5'
  ],
  howTo: [
    'tools.file-converter.howTo.0',
    'tools.file-converter.howTo.1',
    'tools.file-converter.howTo.2'
  ],
  faqs: [
    {
      id: 'formats',
      question: 'tools.file-converter.faqs.0.question',
      answer: 'tools.file-converter.faqs.0.answer'
    },
    {
      id: 'structure-check',
      question: 'tools.file-converter.faqs.1.question',
      answer: 'tools.file-converter.faqs.1.answer'
    },
    {
      id: 'retention',
      question: 'tools.file-converter.faqs.2.question',
      answer: 'tools.file-converter.faqs.2.answer'
    }
  ],
  related: ['clipboard', 'datalens', 'qr'],
  seo: {
    title: 'tools.file-converter.seo.title',
    description: 'tools.file-converter.seo.description',
    keywords: ['file converter', 'docx to pdf', 'xlsx to pdf', 'document conversion', 'office converter']
  }
};
