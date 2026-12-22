// packages/tool-registry/src/manifests/audio-converter.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const AUDIO_CONVERTER_MANIFEST: ToolRegistryItem = {
  id: 'audio-converter',
  name: 'tools.audio-converter.name',
  sidebarLabel: 'tools.audio-converter.sidebarLabel',
  breadcrumbLabel: 'tools.audio-converter.breadcrumbLabel',
  slug: 'audio-converter',
  category: 'Media',
  categorySlug: 'media',
  shortDescription: 'tools.audio-converter.shortDescription',
  about: 'tools.audio-converter.about',
  description: 'tools.audio-converter.description',
  icon: 'arrow-left-right',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 13,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['audio'],
    produces: ['audio'],
    tags: ['audio', 'convert', 'transcode', 'format', 'bitrate'],
    intent: 'convert',
  },
  addedAt: '2026-12-08',
  updatedAt: '2026-12-08',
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
      source: 'google',
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid',
  },
  facts: [
    { label: 'tools.audio-converter.facts.0.label', value: 'tools.audio-converter.facts.0.value' },
    { label: 'tools.audio-converter.facts.1.label', value: 'tools.audio-converter.facts.1.value' },
    { label: 'tools.audio-converter.facts.2.label', value: 'tools.audio-converter.facts.2.value' },
    { label: 'tools.audio-converter.facts.3.label', value: 'tools.audio-converter.facts.3.value' },
  ],
  highlights: [
    { label: 'tools.audio-converter.highlights.0.label', value: 'tools.audio-converter.highlights.0.value', tooltip: 'tools.audio-converter.highlights.0.tooltip' },
    { label: 'tools.audio-converter.highlights.1.label', value: 'tools.audio-converter.highlights.1.value', tooltip: 'tools.audio-converter.highlights.1.tooltip' },
    { label: 'tools.audio-converter.highlights.2.label', value: 'tools.audio-converter.highlights.2.value', tooltip: 'tools.audio-converter.highlights.2.tooltip' },
  ],
  tabs: [
    { id: 'converter', label: 'tools.audio-converter.tabs.converter.label', icon: 'arrow-left-right' },
  ],
  features: [
    'tools.audio-converter.features.0',
    'tools.audio-converter.features.1',
    'tools.audio-converter.features.2',
    'tools.audio-converter.features.3',
  ],
  howTo: [
    'tools.audio-converter.howTo.0',
    'tools.audio-converter.howTo.1',
    'tools.audio-converter.howTo.2',
    'tools.audio-converter.howTo.3',
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'tools.audio-converter.faqs.0.question',
      answer: 'tools.audio-converter.faqs.0.answer',
    },
    {
      id: 'formats',
      question: 'tools.audio-converter.faqs.1.question',
      answer: 'tools.audio-converter.faqs.1.answer',
    },
  ],
  related: ['audio-trimmer', 'file-converter', 'image-converter'],
  suggestedTools: ['audio-trimmer', 'file-converter', 'image-converter'],
  seo: {
    title: 'tools.audio-converter.seo.title',
    description: 'tools.audio-converter.seo.description',
    keywords: ['audio converter', 'mp3 to wav', 'wav to mp3', 'flac converter', 'opus converter'],
  },
};
