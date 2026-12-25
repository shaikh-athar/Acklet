// packages/tool-registry/src/manifests/temp-email.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const TEMP_EMAIL_MANIFEST: ToolRegistryItem = {
  id: 'temp-email',
  name: 'tools.temp-email.name',
  slug: 'temp-email',
  category: 'Utilities',
  categorySlug: 'utilities',
  shortDescription: 'tools.temp-email.shortDescription',
  about: 'tools.temp-email.about',
  description: 'tools.temp-email.description',
  icon: 'mail',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 5,
  layout: 'fullBleed',
  capabilities: {
    accepts: ['none'],
    produces: ['text', 'url', 'file-any'],
    operations: ['generate', 'extract-text', 'extract-link', 'copy'],
    workflowRole: ['source'],
    sourceHints: ['Generate disposable inbox addresses and capture OTPs or links'],
    tags: ['email', 'otp', 'disposable', 'inbox', 'privacy'],
    intent: 'generate',
  },
  addedAt: '2026-11-04',
  updatedAt: '2026-11-04',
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
    { label: 'tools.temp-email.facts.0.label', value: 'tools.temp-email.facts.0.value' },
    { label: 'tools.temp-email.facts.1.label', value: 'tools.temp-email.facts.1.value' },
    { label: 'tools.temp-email.facts.2.label', value: 'tools.temp-email.facts.2.value' },
    { label: 'tools.temp-email.facts.3.label', value: 'tools.temp-email.facts.3.value' }
  ],
  highlights: [
    { label: 'tools.temp-email.highlights.0.label', value: 'tools.temp-email.highlights.0.value', tooltip: 'tools.temp-email.highlights.0.tooltip' },
    { label: 'tools.temp-email.highlights.1.label', value: 'tools.temp-email.highlights.1.value', tooltip: 'tools.temp-email.highlights.1.tooltip' },
    { label: 'tools.temp-email.highlights.2.label', value: 'tools.temp-email.highlights.2.value', tooltip: 'tools.temp-email.highlights.2.tooltip' },
    { label: 'tools.temp-email.highlights.3.label', value: 'tools.temp-email.highlights.3.value', tooltip: 'tools.temp-email.highlights.3.tooltip' }
  ],
  tabs: [
    { id: 'inbox', label: 'tools.temp-email.tabs.inbox.label', icon: 'mail' }
  ],
  features: [
    'tools.temp-email.features.0',
    'tools.temp-email.features.1',
    'tools.temp-email.features.2',
    'tools.temp-email.features.3',
    'tools.temp-email.features.4',
    'tools.temp-email.features.5',
    'tools.temp-email.features.6',
    'tools.temp-email.features.7',
    'tools.temp-email.features.8',
    'tools.temp-email.features.9',
    'tools.temp-email.features.10',
    'tools.temp-email.features.11'
  ],
  howTo: [
    'tools.temp-email.howTo.0',
    'tools.temp-email.howTo.1',
    'tools.temp-email.howTo.2',
    'tools.temp-email.howTo.3',
    'tools.temp-email.howTo.4'
  ],
  faqs: [
    {
      id: 'faq-what-is-temp-email',
      question: 'tools.temp-email.faqs.0.question',
      answer: 'tools.temp-email.faqs.0.answer'
    },
    {
      id: 'faq-how-long-active',
      question: 'tools.temp-email.faqs.1.question',
      answer: 'tools.temp-email.faqs.1.answer'
    },
    {
      id: 'faq-can-i-send-email',
      question: 'tools.temp-email.faqs.2.question',
      answer: 'tools.temp-email.faqs.2.answer'
    },
    {
      id: 'faq-otp-detection',
      question: 'tools.temp-email.faqs.3.question',
      answer: 'tools.temp-email.faqs.3.answer'
    },
    {
      id: 'faq-privacy-security',
      question: 'tools.temp-email.faqs.4.question',
      answer: 'tools.temp-email.faqs.4.answer'
    },
    {
      id: 'faq-multiple-inboxes',
      question: 'tools.temp-email.faqs.5.question',
      answer: 'tools.temp-email.faqs.5.answer'
    }
  ],
  related: ['clipboard', 'qr', 'barcode', 'urlshortener'],
  suggestedTools: ['clipboard', 'qr', 'urlshortener'],
  seo: {
    title: 'tools.temp-email.seo.title',
    description: 'tools.temp-email.seo.description',
    keywords: [
      'temporary email',
      'temp mail',
      'disposable email',
      'fake email generator',
      '10 minute mail',
      'otp extractor',
      'throwaway email',
      'anonymous email inbox'
    ]
  }
};

