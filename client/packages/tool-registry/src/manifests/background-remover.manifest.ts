// packages/tool-registry/src/manifests/background-remover.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const BACKGROUND_REMOVER_MANIFEST: ToolRegistryItem = {
  id: 'background-remover',
  name: 'tools.background-remover.name',
  sidebarLabel: 'tools.background-remover.sidebarLabel',
  breadcrumbLabel: 'tools.background-remover.breadcrumbLabel',
  slug: 'background-remover',
  category: 'Images',
  categorySlug: 'images',
  shortDescription: 'tools.background-remover.shortDescription',
  about: 'tools.background-remover.about',
  description: 'tools.background-remover.description',
  icon: 'eraser',
  version: '1.0.0',
  status: 'live',
  requiresBackend: true,
  badge: 'new',
  featured: true,
  order: 7,
  executionMode: 'cloud',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['image', 'png', 'jpeg', 'webp'],
    produces: ['image', 'png'],
    operations: ['remove-background', 'cutout', 'crop', 'resize'],
    workflowRole: ['transform'],
    sourceHints: ['Edit out busy backgrounds for a crisp transparent PNG cutout'],
    tags: ['image', 'background', 'cutout', 'png', 'remove'],
    intent: 'edit',
  },
  addedAt: '2026-12-17',
  updatedAt: '2026-12-17',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'download'],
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
    { label: 'tools.background-remover.facts.0.label', value: 'tools.background-remover.facts.0.value' },
    { label: 'tools.background-remover.facts.1.label', value: 'tools.background-remover.facts.1.value' },
    { label: 'tools.background-remover.facts.2.label', value: 'tools.background-remover.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.background-remover.highlights.0.label', value: 'tools.background-remover.highlights.0.value', tooltip: 'tools.background-remover.highlights.0.tooltip' },
    { label: 'tools.background-remover.highlights.1.label', value: 'tools.background-remover.highlights.1.value', tooltip: 'tools.background-remover.highlights.1.tooltip' },
    { label: 'tools.background-remover.highlights.2.label', value: 'tools.background-remover.highlights.2.value', tooltip: 'tools.background-remover.highlights.2.tooltip' },
    { label: 'tools.background-remover.highlights.3.label', value: 'tools.background-remover.highlights.3.value', tooltip: 'tools.background-remover.highlights.3.tooltip' }
  ],
  tabs: [
    { id: 'tool', label: 'tools.background-remover.tabs.tool.label', icon: 'eraser' }
  ],
  features: [
    'tools.background-remover.features.0',
    'tools.background-remover.features.1',
    'tools.background-remover.features.2',
    'tools.background-remover.features.3',
    'tools.background-remover.features.4',
    'tools.background-remover.features.5',
    'tools.background-remover.features.6'
  ],
  howTo: [
    'tools.background-remover.howTo.0',
    'tools.background-remover.howTo.1',
    'tools.background-remover.howTo.2',
    'tools.background-remover.howTo.3'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'tools.background-remover.faqs.0.question',
      answer: 'tools.background-remover.faqs.0.answer'
    },
    {
      id: 'precise',
      question: 'tools.background-remover.faqs.1.question',
      answer: 'tools.background-remover.faqs.1.answer'
    },
    {
      id: 'limits',
      question: 'tools.background-remover.faqs.2.question',
      answer: 'tools.background-remover.faqs.2.answer'
    }
  ],
  related: ['watermark-remover', 'image-converter', 'image-compressor', 'passport-photo'],
  suggestedTools: ['watermark-remover', 'image-converter', 'image-compressor'],
  seo: {
    title: 'tools.background-remover.seo.title',
    description: 'tools.background-remover.seo.description',
    keywords: ['background remover', 'remove background', 'transparent png', 'alpha matting', 'birefnet', 'cutout']
  }
};
