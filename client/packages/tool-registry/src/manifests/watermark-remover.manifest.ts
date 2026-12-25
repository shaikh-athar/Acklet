// packages/tool-registry/src/manifests/watermark-remover.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const WATERMARK_REMOVER_MANIFEST: ToolRegistryItem = {
  id: 'watermark-remover',
  name: 'tools.watermark-remover.name',
  sidebarLabel: 'tools.watermark-remover.sidebarLabel',
  breadcrumbLabel: 'tools.watermark-remover.breadcrumbLabel',
  slug: 'watermark-remover',
  category: 'Images',
  categorySlug: 'images',
  shortDescription: 'tools.watermark-remover.shortDescription',
  about: 'tools.watermark-remover.about',
  description: 'tools.watermark-remover.description',
  icon: 'wand-2',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 8,
  executionMode: 'cloud',
  requiresBackend: true,
  layout: 'fullBleed',
  capabilities: {
    accepts: ['image', 'png', 'jpeg', 'webp'],
    produces: ['image', 'png', 'jpeg', 'webp'],
    operations: ['remove-watermark', 'inpaint', 'clean'],
    workflowRole: ['transform'],
    sourceHints: ['Edit and clean unwanted stamps, logos, or overlays from images'],
    tags: ['image', 'watermark', 'clean', 'inpaint', 'remove'],
    intent: 'edit',
  },
  addedAt: '2026-11-13',
  updatedAt: '2026-12-18',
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
    { label: 'tools.watermark-remover.facts.0.label', value: 'tools.watermark-remover.facts.0.value' },
    { label: 'tools.watermark-remover.facts.1.label', value: 'tools.watermark-remover.facts.1.value' },
    { label: 'tools.watermark-remover.facts.2.label', value: 'tools.watermark-remover.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.watermark-remover.highlights.0.label', value: 'tools.watermark-remover.highlights.0.value', tooltip: 'tools.watermark-remover.highlights.0.tooltip' },
    { label: 'tools.watermark-remover.highlights.1.label', value: 'tools.watermark-remover.highlights.1.value', tooltip: 'tools.watermark-remover.highlights.1.tooltip' },
    { label: 'tools.watermark-remover.highlights.2.label', value: 'tools.watermark-remover.highlights.2.value', tooltip: 'tools.watermark-remover.highlights.2.tooltip' },
    { label: 'tools.watermark-remover.highlights.3.label', value: 'tools.watermark-remover.highlights.3.value', tooltip: 'tools.watermark-remover.highlights.3.tooltip' }
  ],
  tabs: [
    { id: 'editor', label: 'tools.watermark-remover.tabs.editor.label', icon: 'wand-2' }
  ],
  navLinks: [
    { id: 'editor', label: 'tools.watermark-remover.tabs.editor.label' }
  ],
  features: [
    'tools.watermark-remover.features.0',
    'tools.watermark-remover.features.1',
    'tools.watermark-remover.features.2',
    'tools.watermark-remover.features.3',
    'tools.watermark-remover.features.4',
    'tools.watermark-remover.features.5',
    'tools.watermark-remover.features.6'
  ],
  howTo: [
    'tools.watermark-remover.howTo.0',
    'tools.watermark-remover.howTo.1',
    'tools.watermark-remover.howTo.2',
    'tools.watermark-remover.howTo.3'
  ],
  howItWorks: [
    'tools.watermark-remover.howItWorks.0',
    'tools.watermark-remover.howItWorks.1',
    'tools.watermark-remover.howItWorks.2',
    'tools.watermark-remover.howItWorks.3',
    'tools.watermark-remover.howItWorks.4'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'tools.watermark-remover.faqs.0.question',
      answer: 'tools.watermark-remover.faqs.0.answer'
    },
    {
      id: 'formats',
      question: 'tools.watermark-remover.faqs.1.question',
      answer: 'tools.watermark-remover.faqs.1.answer'
    },
    {
      id: 'quality',
      question: 'tools.watermark-remover.faqs.2.question',
      answer: 'tools.watermark-remover.faqs.2.answer'
    },
    {
      id: 'selection',
      question: 'tools.watermark-remover.faqs.3.question',
      answer: 'tools.watermark-remover.faqs.3.answer'
    }
  ],
  related: ['image-converter', 'colorstudio', 'file-converter', 'datalens'],
  suggestedTools: ['image-converter', 'colorstudio', 'file-converter'],
  seo: {
    title: 'tools.watermark-remover.seo.title',
    description: 'tools.watermark-remover.seo.description',
    keywords: ['watermark remover', 'ai watermark remover', 'remove watermark from photo', 'image inpainting', 'remove logo from image', 'clean image online']
  }
};

