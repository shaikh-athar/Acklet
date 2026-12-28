// packages/tool-registry/src/manifests/color-studio.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const COLOR_STUDIO_MANIFEST: ToolRegistryItem = {
  id: 'colorstudio',
  name: 'tools.color-studio.name',
  slug: 'color-studio',
  category: 'Design',
  categorySlug: 'design',
  shortDescription: 'tools.color-studio.shortDescription',
  about: 'tools.color-studio.about',
  description: 'tools.color-studio.description',
  icon: 'palette',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 4,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['color', 'image', 'png', 'jpeg', 'webp'],
    produces: ['color', 'code', 'text', 'image', 'png'],
    operations: ['pick-color', 'extract-color', 'generate-palette', 'check-contrast', 'generate-gradient'],
    workflowRole: ['source', 'transform'],
    sourceHints: ['Inspect and extract brand color palettes or WCAG contrast'],
    tags: ['color', 'palette', 'contrast', 'gradient', 'wcag', 'extract'],
    intent: 'inspect',
  },
  addedAt: '2026-11-08',
  updatedAt: '2026-11-09',
  accent: 'blue',
  accentHue: 217,
  supports: ['shield-check', 'zap', 'copy'],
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
    { label: 'tools.color-studio.facts.0.label', value: 'tools.color-studio.facts.0.value' },
    { label: 'tools.color-studio.facts.1.label', value: 'tools.color-studio.facts.1.value' },
    { label: 'tools.color-studio.facts.2.label', value: 'tools.color-studio.facts.2.value' },
    { label: 'tools.color-studio.facts.3.label', value: 'tools.color-studio.facts.3.value' }
  ],
  highlights: [
    { label: 'tools.color-studio.highlights.0.label', value: 'tools.color-studio.highlights.0.value', tooltip: 'tools.color-studio.highlights.0.tooltip' },
    { label: 'tools.color-studio.highlights.1.label', value: 'tools.color-studio.highlights.1.value', tooltip: 'tools.color-studio.highlights.1.tooltip' },
    { label: 'tools.color-studio.highlights.2.label', value: 'tools.color-studio.highlights.2.value', tooltip: 'tools.color-studio.highlights.2.tooltip' }
  ],
  tabs: [
    { id: 'picker', label: 'tools.color-studio.tabs.picker.label', icon: 'pipette' },
    { id: 'extractor', label: 'tools.color-studio.tabs.extractor.label', icon: 'image' },
    { id: 'gradient', label: 'tools.color-studio.tabs.gradient.label', icon: 'layers' },
    { id: 'contrast', label: 'tools.color-studio.tabs.contrast.label', icon: 'check-circle' },
    { id: 'palette', label: 'tools.color-studio.tabs.palette.label', icon: 'palette' },
    { id: 'simulator', label: 'tools.color-studio.tabs.simulator.label', icon: 'eye' }
  ],
  subItems: [
    { id: 'picker', label: 'tools.color-studio.subItems.picker.label', path: '/color-picker', icon: 'pipette' },
    { id: 'extractor', label: 'tools.color-studio.subItems.extractor.label', path: '/image-extractor', icon: 'image' },
    { id: 'gradient', label: 'tools.color-studio.subItems.gradient.label', path: '/gradient-generator', icon: 'layers' },
    { id: 'contrast', label: 'tools.color-studio.subItems.contrast.label', path: '/contrast-checker', icon: 'check-circle' },
    { id: 'palette', label: 'tools.color-studio.subItems.palette.label', path: '/palette-generator', icon: 'palette' },
    { id: 'simulator', label: 'tools.color-studio.subItems.simulator.label', path: '/vision-simulator', icon: 'eye' }
  ],
  features: [
    'tools.color-studio.features.0',
    'tools.color-studio.features.1',
    'tools.color-studio.features.2',
    'tools.color-studio.features.3',
    'tools.color-studio.features.4',
    'tools.color-studio.features.5',
    'tools.color-studio.features.6',
    'tools.color-studio.features.7'
  ],
  howTo: [
    'tools.color-studio.howTo.0',
    'tools.color-studio.howTo.1',
    'tools.color-studio.howTo.2',
    'tools.color-studio.howTo.3'
  ],
  howItWorks: [
    'tools.color-studio.howItWorks.0',
    'tools.color-studio.howItWorks.1',
    'tools.color-studio.howItWorks.2',
    'tools.color-studio.howItWorks.3'
  ],
  faqs: [
    {
      id: 'faq-privacy',
      question: 'tools.color-studio.faqs.0.question',
      answer: 'tools.color-studio.faqs.0.answer'
    },
    {
      id: 'faq-wcag',
      question: 'tools.color-studio.faqs.1.question',
      answer: 'tools.color-studio.faqs.1.answer'
    },
    {
      id: 'faq-sharing',
      question: 'tools.color-studio.faqs.2.question',
      answer: 'tools.color-studio.faqs.2.answer'
    }
  ],
  related: ['datalens', 'barcode', 'qr'],
  suggestedTools: ['datalens', 'barcode', 'qr'],
  seo: {
    title: 'tools.color-studio.seo.title',
    description: 'tools.color-studio.seo.description',
    keywords: ['color studio', 'color picker', 'image color extractor', 'css gradient generator', 'contrast checker', 'wcag contrast', 'palette generator', 'color blindness simulator']
  }
};

