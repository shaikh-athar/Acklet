// packages/tool-registry/src/manifests/qr.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const QR_MANIFEST: ToolRegistryItem = {
  id: 'qr',
  name: 'tools.qr-generator.name',
  slug: 'qr-generator',
  category: 'Utilities',
  categorySlug: 'utilities',
  shortDescription: 'tools.qr-generator.shortDescription',
  about: 'tools.qr-generator.about',
  description: 'tools.qr-generator.description',
  icon: 'qr-code',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 2,
  layout: 'fullBleed',
  capabilities: {
    accepts: ['url', 'text', 'image', 'png', 'jpeg'],
    produces: ['image', 'png', 'jpeg', 'url'],
    operations: ['generate', 'encode-qr', 'copy', 'download'],
    workflowRole: ['transform', 'sink'],
    sourceHints: ['Generate a custom scannable QR code for mobile handoff'],
    tags: ['qr', 'share', 'scan', 'code', 'generate'],
    intent: 'generate',
  },
  addedAt: '2026-10-20',
  updatedAt: '2026-10-20',
  accent: 'blue',
  accentHue: 217,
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
    { label: 'tools.qr-generator.facts.0.label', value: 'tools.qr-generator.facts.0.value' },
    { label: 'tools.qr-generator.facts.1.label', value: 'tools.qr-generator.facts.1.value' },
    { label: 'tools.qr-generator.facts.2.label', value: 'tools.qr-generator.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.qr-generator.highlights.0.label', value: 'tools.qr-generator.highlights.0.value', tooltip: 'tools.qr-generator.highlights.0.tooltip' },
    { label: 'tools.qr-generator.highlights.1.label', value: 'tools.qr-generator.highlights.1.value', tooltip: 'tools.qr-generator.highlights.1.tooltip' },
    { label: 'tools.qr-generator.highlights.2.label', value: 'tools.qr-generator.highlights.2.value', tooltip: 'tools.qr-generator.highlights.2.tooltip' }
  ],
  tabs: [
    { id: 'create', label: 'tools.qr-generator.tabs.create.label', icon: 'qr-code' }
  ],
  features: [
    'tools.qr-generator.features.0',
    'tools.qr-generator.features.1',
    'tools.qr-generator.features.2',
    'tools.qr-generator.features.3',
    'tools.qr-generator.features.4'
  ],
  howTo: [
    'tools.qr-generator.howTo.0',
    'tools.qr-generator.howTo.1',
    'tools.qr-generator.howTo.2',
    'tools.qr-generator.howTo.3'
  ],
  howItWorks: [
    'tools.qr-generator.howItWorks.0',
    'tools.qr-generator.howItWorks.1',
    'tools.qr-generator.howItWorks.2',
    'tools.qr-generator.howItWorks.3'
  ],
  faqs: [
    {
      id: 'faq-privacy',
      question: 'tools.qr-generator.faqs.0.question',
      answer: 'tools.qr-generator.faqs.0.answer'
    },
    {
      id: 'faq-formats',
      question: 'tools.qr-generator.faqs.1.question',
      answer: 'tools.qr-generator.faqs.1.answer'
    },
    {
      id: 'faq-commercial',
      question: 'tools.qr-generator.faqs.2.question',
      answer: 'tools.qr-generator.faqs.2.answer'
    }
  ],
  related: ['clipboard', 'json-formatter', 'image-converter', 'barcode'],
  suggestedTools: ['clipboard', 'json-formatter', 'image-converter', 'barcode'],
  seo: {
    title: 'tools.qr-generator.seo.title',
    description: 'tools.qr-generator.seo.description',
    keywords: ['qr generator', 'qr code maker', 'client-side qr', 'free qr code', 'private qr code']
  }
};
