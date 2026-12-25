// packages/tool-registry/src/manifests/timezone-converter.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const TIMEZONE_CONVERTER_MANIFEST: ToolRegistryItem = {
  id: 'timezone-converter',
  name: 'tools.timezone-converter.name',
  sidebarLabel: 'tools.timezone-converter.sidebarLabel',
  breadcrumbLabel: 'tools.timezone-converter.breadcrumbLabel',
  slug: 'timezone-converter',
  category: 'Utilities',
  categorySlug: 'utilities',
  shortDescription: 'tools.timezone-converter.shortDescription',
  about: 'tools.timezone-converter.about',
  description: 'tools.timezone-converter.description',
  icon: 'clock',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 8,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['text'],
    produces: ['text', 'url', 'file-any'],
    operations: ['convert', 'schedule', 'copy'],
    workflowRole: ['source', 'transform'],
    sourceHints: ['Convert meeting times across global zones and export calendar invites'],
    tags: ['timezone', 'time', 'meeting', 'schedule', 'convert'],
    intent: 'convert',
  },
  addedAt: '2026-12-07',
  updatedAt: '2026-12-07',
  accent: 'blue',
  accentHue: 217,
  supports: ['shield-check', 'zap', 'globe'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', system-ui, -apple-system, sans-serif",
      weights: [300, 400, 500, 600, 700],
      fallback: 'system-ui, -apple-system, sans-serif',
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'tools.timezone-converter.facts.0.label', value: 'tools.timezone-converter.facts.0.value' },
    { label: 'tools.timezone-converter.facts.1.label', value: 'tools.timezone-converter.facts.1.value' },
    { label: 'tools.timezone-converter.facts.2.label', value: 'tools.timezone-converter.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.timezone-converter.highlights.0.label', value: 'tools.timezone-converter.highlights.0.value', tooltip: 'tools.timezone-converter.highlights.0.tooltip' },
    { label: 'tools.timezone-converter.highlights.1.label', value: 'tools.timezone-converter.highlights.1.value', tooltip: 'tools.timezone-converter.highlights.1.tooltip' },
    { label: 'tools.timezone-converter.highlights.2.label', value: 'tools.timezone-converter.highlights.2.value', tooltip: 'tools.timezone-converter.highlights.2.tooltip' }
  ],
  tabs: [
    { id: 'convert', label: 'tools.timezone-converter.tabs.convert.label', icon: 'arrow-left-right' },
    { id: 'clock', label: 'tools.timezone-converter.tabs.clock.label', icon: 'globe' },
    { id: 'planner', label: 'tools.timezone-converter.tabs.planner.label', icon: 'calendar' }
  ],
  features: [
    'tools.timezone-converter.features.0',
    'tools.timezone-converter.features.1',
    'tools.timezone-converter.features.2',
    'tools.timezone-converter.features.3',
    'tools.timezone-converter.features.4',
    'tools.timezone-converter.features.5'
  ],
  howTo: [
    'tools.timezone-converter.howTo.0',
    'tools.timezone-converter.howTo.1',
    'tools.timezone-converter.howTo.2',
    'tools.timezone-converter.howTo.3'
  ],
  faqs: [
    {
      id: 'faq-dst',
      question: 'tools.timezone-converter.faqs.0.question',
      answer: 'tools.timezone-converter.faqs.0.answer'
    },
    {
      id: 'faq-privacy',
      question: 'tools.timezone-converter.faqs.1.question',
      answer: 'tools.timezone-converter.faqs.1.answer'
    }
  ],
  related: ['datalens', 'clipboard', 'urlshortener', 'qr'],
  seo: {
    title: 'tools.timezone-converter.seo.title',
    description: 'tools.timezone-converter.seo.description',
    keywords: ['time zone converter', 'world clock', 'dst converter', 'iana time zone', 'ist to est']
  }
};
