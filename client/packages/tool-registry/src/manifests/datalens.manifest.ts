// packages/tool-registry/src/manifests/datalens.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const DATALENS_MANIFEST: ToolRegistryItem = {
  id: 'datalens',
  name: 'tools.datalens.name',
  slug: 'datalens',
  category: 'Formatters',
  categorySlug: 'formatters',
  shortDescription: 'tools.datalens.shortDescription',
  about: 'tools.datalens.about',
  description: 'tools.datalens.description',
  icon: 'braces',
  version: '1.0.0',
  status: 'live',
  badge: 'updated',
  featured: true,
  order: 3,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['text', 'code', 'file-any'],
    produces: ['text', 'code', 'image', 'png'],
    operations: ['format', 'validate', 'convert', 'diff', 'codegen', 'inspect'],
    workflowRole: ['transform', 'sink'],
    sourceHints: ['Inspect, format, diff, or validate JSON, YAML, CSV, and XML'],
    tags: ['json', 'yaml', 'xml', 'csv', 'format', 'validate', 'diff', 'inspect'],
    intent: 'inspect',
  },
  addedAt: '2026-02-01',
  updatedAt: '2026-10-28',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'download'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', sans-serif",
      fallback: 'system-ui, -apple-system, sans-serif',
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'tools.datalens.facts.0.label', value: 'tools.datalens.facts.0.value' },
    { label: 'tools.datalens.facts.1.label', value: 'tools.datalens.facts.1.value' },
    { label: 'tools.datalens.facts.2.label', value: 'tools.datalens.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.datalens.highlights.0.label', value: 'tools.datalens.highlights.0.value', tooltip: 'tools.datalens.highlights.0.tooltip' },
    { label: 'tools.datalens.highlights.1.label', value: 'tools.datalens.highlights.1.value', tooltip: 'tools.datalens.highlights.1.tooltip' },
    { label: 'tools.datalens.highlights.2.label', value: 'tools.datalens.highlights.2.value', tooltip: 'tools.datalens.highlights.2.tooltip' }
  ],
  tabs: [
    { id: 'format', label: 'tools.datalens.tabs.format.label', icon: 'file-code' },
    { id: 'diff', label: 'tools.datalens.tabs.diff.label', icon: 'git-diff' }
  ],
  navLinks: [
    { id: 'format', label: 'tools.datalens.tabs.format.label' },
    { id: 'diff', label: 'tools.datalens.tabs.diff.label' }
  ],
  features: [
    'tools.datalens.features.0',
    'tools.datalens.features.1',
    'tools.datalens.features.2',
    'tools.datalens.features.3',
    'tools.datalens.features.4',
    'tools.datalens.features.5',
    'tools.datalens.features.6'
  ],
  howTo: [
    'tools.datalens.howTo.0',
    'tools.datalens.howTo.1',
    'tools.datalens.howTo.2',
    'tools.datalens.howTo.3'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'tools.datalens.faqs.0.question',
      answer: 'tools.datalens.faqs.0.answer'
    },
    {
      id: 'formats',
      question: 'tools.datalens.faqs.1.question',
      answer: 'tools.datalens.faqs.1.answer'
    }
  ],
  related: ['clipboard', 'qr', 'barcode', 'image-converter'],
  seo: {
    title: 'tools.datalens.seo.title',
    description: 'tools.datalens.seo.description',
    keywords: ['json formatter', 'json validator', 'beautify json', 'yaml to json', 'xml to json', 'json diff']
  }
};
