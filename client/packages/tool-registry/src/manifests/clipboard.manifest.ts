// packages/tool-registry/src/manifests/clipboard.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const CLIPBOARD_MANIFEST: ToolRegistryItem = {
  id: 'clipboard',
  name: 'tools.clipboard.name',
  slug: 'clipboard',
  category: 'Utilities',
  categorySlug: 'utilities',
  shortDescription: 'tools.clipboard.shortDescription',
  about: 'tools.clipboard.about',
  description: 'tools.clipboard.description',
  icon: 'clipboard',
  version: '1.0.0',
  status: 'live',
  badge: 'updated',
  featured: true,
  order: 1,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['clipboard-item', 'pdf', 'image', 'png', 'jpeg', 'webp', 'avif', 'heic', 'gif', 'video', 'audio', 'text', 'url', 'code', 'file-any'],
    produces: ['clipboard-item', 'text', 'url', 'file-any'],
    operations: ['share', 'upload', 'copy', 'sync'],
    workflowRole: ['source', 'sink'],
    sourceHints: ['Share or send this output across devices with a 5-digit code'],
    tags: ['share', 'transfer', 'sync', 'clipboard', 'cross-device'],
    intent: 'share',
  },
  addedAt: '2026-01-15',
  updatedAt: '2026-10-07',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'lock'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', sans-serif",
      fallback: 'sans-serif',
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'tools.clipboard.facts.0.label', value: 'tools.clipboard.facts.0.value' },
    { label: 'tools.clipboard.facts.1.label', value: 'tools.clipboard.facts.1.value' },
    { label: 'tools.clipboard.facts.2.label', value: 'tools.clipboard.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.clipboard.highlights.0.label', value: 'tools.clipboard.highlights.0.value', tooltip: 'tools.clipboard.highlights.0.tooltip' },
    { label: 'tools.clipboard.highlights.1.label', value: 'tools.clipboard.highlights.1.value', tooltip: 'tools.clipboard.highlights.1.tooltip' },
    { label: 'tools.clipboard.highlights.2.label', value: 'tools.clipboard.highlights.2.value', tooltip: 'tools.clipboard.highlights.2.tooltip' },
    { label: 'tools.clipboard.highlights.3.label', value: 'tools.clipboard.highlights.3.value', tooltip: 'tools.clipboard.highlights.3.tooltip' }
  ],
  tabs: [
    { id: 'text', label: 'tools.clipboard.tabs.text.label', icon: 'file-text' },
    { id: 'files', label: 'tools.clipboard.tabs.files.label', icon: 'folder' }
  ],
  features: [
    'tools.clipboard.features.0',
    'tools.clipboard.features.1',
    'tools.clipboard.features.2',
    'tools.clipboard.features.3',
    'tools.clipboard.features.4',
    'tools.clipboard.features.5'
  ],
  howTo: [
    'tools.clipboard.howTo.0',
    'tools.clipboard.howTo.1',
    'tools.clipboard.howTo.2',
    'tools.clipboard.howTo.3'
  ],
  howItWorks: [
    'tools.clipboard.howItWorks.0',
    'tools.clipboard.howItWorks.1',
    'tools.clipboard.howItWorks.2',
    'tools.clipboard.howItWorks.3',
    'tools.clipboard.howItWorks.4'
  ],
  faqs: [
    {
      id: 'faq-free',
      question: 'tools.clipboard.faqs.0.question',
      answer: 'tools.clipboard.faqs.0.answer'
    },
    {
      id: 'faq-privacy',
      question: 'tools.clipboard.faqs.1.question',
      answer: 'tools.clipboard.faqs.1.answer'
    },
    {
      id: 'faq-max-size',
      question: 'tools.clipboard.faqs.2.question',
      answer: 'tools.clipboard.faqs.2.answer'
    },
    {
      id: 'faq-retention',
      question: 'tools.clipboard.faqs.3.question',
      answer: 'tools.clipboard.faqs.3.answer'
    },
    {
      id: 'faq-devices',
      question: 'tools.clipboard.faqs.4.question',
      answer: 'tools.clipboard.faqs.4.answer'
    }
  ],
  related: ['json-formatter', 'image-converter', 'qr', 'temp-email'],
  suggestedTools: ['json-formatter', 'image-converter', 'qr', 'temp-email'],
  seo: {
    title: 'tools.clipboard.seo.title',
    description: 'tools.clipboard.seo.description',
    keywords: ['online clipboard', 'share files', 'cross-device clipboard', 'send files', 'temporary file share', 'text sharing']
  }
};
