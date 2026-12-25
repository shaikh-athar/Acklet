// packages/tool-registry/src/manifests/barcode.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const BARCODE_MANIFEST: ToolRegistryItem = {
  id: 'barcode',
  name: 'tools.barcode-generator.name',
  slug: 'barcode-generator',
  category: 'Utilities',
  categorySlug: 'utilities',
  shortDescription: 'tools.barcode-generator.shortDescription',
  about: 'tools.barcode-generator.about',
  description: 'tools.barcode-generator.description',
  icon: 'barcode',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 3,
  layout: 'fullBleed',
  capabilities: {
    accepts: ['text', 'url', 'file-any'],
    produces: ['image', 'png', 'pdf', 'url'],
    operations: ['generate', 'encode-barcode', 'bulk-export', 'copy'],
    workflowRole: ['source', 'transform'],
    sourceHints: ['Generate printable scannable barcodes or PDF label sheets'],
    tags: ['barcode', 'labels', 'print', 'generate', 'bulk'],
    intent: 'generate',
  },
  addedAt: '2026-10-30',
  updatedAt: '2026-10-30',
  accent: 'blue',
  accentHue: 217,
  supports: ['shield-check', 'zap', 'download'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', sans-serif",
      weights: [400, 500, 600, 700],
      fallback: 'sans-serif',
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'tools.barcode-generator.facts.0.label', value: 'tools.barcode-generator.facts.0.value' },
    { label: 'tools.barcode-generator.facts.1.label', value: 'tools.barcode-generator.facts.1.value' },
    { label: 'tools.barcode-generator.facts.2.label', value: 'tools.barcode-generator.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.barcode-generator.highlights.0.label', value: 'tools.barcode-generator.highlights.0.value', tooltip: 'tools.barcode-generator.highlights.0.tooltip' },
    { label: 'tools.barcode-generator.highlights.1.label', value: 'tools.barcode-generator.highlights.1.value', tooltip: 'tools.barcode-generator.highlights.1.tooltip' },
    { label: 'tools.barcode-generator.highlights.2.label', value: 'tools.barcode-generator.highlights.2.value', tooltip: 'tools.barcode-generator.highlights.2.tooltip' }
  ],
  tabs: [
    { id: 'create', label: 'tools.barcode-generator.tabs.create.label', icon: 'barcode' }
  ],
  navLinks: [
    { id: 'create', label: 'tools.barcode-generator.tabs.create.label' }
  ],
  features: [
    'tools.barcode-generator.features.0',
    'tools.barcode-generator.features.1',
    'tools.barcode-generator.features.2',
    'tools.barcode-generator.features.3',
    'tools.barcode-generator.features.4',
    'tools.barcode-generator.features.5',
    'tools.barcode-generator.features.6',
    'tools.barcode-generator.features.7'
  ],
  howTo: [
    'tools.barcode-generator.howTo.0',
    'tools.barcode-generator.howTo.1',
    'tools.barcode-generator.howTo.2',
    'tools.barcode-generator.howTo.3'
  ],
  howItWorks: [
    'tools.barcode-generator.howItWorks.0',
    'tools.barcode-generator.howItWorks.1',
    'tools.barcode-generator.howItWorks.2',
    'tools.barcode-generator.howItWorks.3'
  ],
  faqs: [
    {
      id: 'faq-format-choice',
      question: 'tools.barcode-generator.faqs.0.question',
      answer: 'tools.barcode-generator.faqs.0.answer'
    },
    {
      id: 'faq-ean-vs-upc',
      question: 'tools.barcode-generator.faqs.1.question',
      answer: 'tools.barcode-generator.faqs.1.answer'
    },
    {
      id: 'faq-gs1-prefix',
      question: 'tools.barcode-generator.faqs.2.question',
      answer: 'tools.barcode-generator.faqs.2.answer'
    },
    {
      id: 'faq-check-digit',
      question: 'tools.barcode-generator.faqs.3.question',
      answer: 'tools.barcode-generator.faqs.3.answer'
    },
    {
      id: 'faq-scanning-issues',
      question: 'tools.barcode-generator.faqs.4.question',
      answer: 'tools.barcode-generator.faqs.4.answer'
    },
    {
      id: 'faq-print-size',
      question: 'tools.barcode-generator.faqs.5.question',
      answer: 'tools.barcode-generator.faqs.5.answer'
    },
    {
      id: 'faq-colors',
      question: 'tools.barcode-generator.faqs.6.question',
      answer: 'tools.barcode-generator.faqs.6.answer'
    },
    {
      id: 'faq-bulk',
      question: 'tools.barcode-generator.faqs.7.question',
      answer: 'tools.barcode-generator.faqs.7.answer'
    },
    {
      id: 'faq-privacy',
      question: 'tools.barcode-generator.faqs.8.question',
      answer: 'tools.barcode-generator.faqs.8.answer'
    },
    {
      id: 'faq-barcode-vs-qr',
      question: 'tools.barcode-generator.faqs.9.question',
      answer: 'tools.barcode-generator.faqs.9.answer'
    }
  ],
  related: ['qr', 'clipboard', 'datalens'],
  suggestedTools: ['qr', 'clipboard', 'datalens'],
  seo: {
    title: 'tools.barcode-generator.seo.title',
    description: 'tools.barcode-generator.seo.description',
    keywords: ['barcode generator', 'code 128 generator', 'ean-13 generator', 'upc-a generator', 'isbn barcode', 'free barcode maker', 'svg barcode']
  }
};
