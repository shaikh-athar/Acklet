// packages/tool-registry/src/manifests/device-studio.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const DEVICE_STUDIO_MANIFEST: ToolRegistryItem = {
  id: 'devicestudio',
  name: 'tools.device-studio.name',
  slug: 'device-studio',
  category: 'Diagnostics',
  categorySlug: 'diagnostics',
  shortDescription: 'tools.device-studio.shortDescription',
  about: 'tools.device-studio.about',
  description: 'tools.device-studio.description',
  icon: 'activity',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 5,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['none'],
    produces: ['image', 'png', 'audio', 'text', 'code'],
    operations: ['inspect', 'record-audio', 'capture-frame', 'copy'],
    workflowRole: ['source'],
    sourceHints: ['Inspect camera, microphone, speaker, screen, and speed diagnostics'],
    tags: ['diagnostics', 'webcam', 'microphone', 'speaker', 'speed', 'network'],
    intent: 'inspect',
  },
  addedAt: '2026-11-12',
  updatedAt: '2026-11-12',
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
    { label: 'tools.device-studio.facts.0.label', value: 'tools.device-studio.facts.0.value' },
    { label: 'tools.device-studio.facts.1.label', value: 'tools.device-studio.facts.1.value' },
    { label: 'tools.device-studio.facts.2.label', value: 'tools.device-studio.facts.2.value' },
    { label: 'tools.device-studio.facts.3.label', value: 'tools.device-studio.facts.3.value' }
  ],
  highlights: [
    { label: 'tools.device-studio.highlights.0.label', value: 'tools.device-studio.highlights.0.value', tooltip: 'tools.device-studio.highlights.0.tooltip' },
    { label: 'tools.device-studio.highlights.1.label', value: 'tools.device-studio.highlights.1.value', tooltip: 'tools.device-studio.highlights.1.tooltip' },
    { label: 'tools.device-studio.highlights.2.label', value: 'tools.device-studio.highlights.2.value', tooltip: 'tools.device-studio.highlights.2.tooltip' }
  ],
  tabs: [
    { id: 'webcam', label: 'tools.device-studio.tabs.webcam.label', icon: 'camera' },
    { id: 'microphone', label: 'tools.device-studio.tabs.microphone.label', icon: 'mic' },
    { id: 'speaker', label: 'tools.device-studio.tabs.speaker.label', icon: 'headphones' },
    { id: 'speed', label: 'tools.device-studio.tabs.speed.label', icon: 'speed' },
    { id: 'ip', label: 'tools.device-studio.tabs.ip.label', icon: 'globe' },
    { id: 'screen', label: 'tools.device-studio.tabs.screen.label', icon: 'screen' }
  ],
  subItems: [
    { id: 'webcam', label: 'tools.device-studio.subItems.webcam.label', path: '/webcam', icon: 'camera' },
    { id: 'microphone', label: 'tools.device-studio.subItems.microphone.label', path: '/microphone', icon: 'mic' },
    { id: 'speaker', label: 'tools.device-studio.subItems.speaker.label', path: '/speaker', icon: 'headphones' },
    { id: 'speed', label: 'tools.device-studio.subItems.speed.label', path: '/speed', icon: 'speed' },
    { id: 'ip', label: 'tools.device-studio.subItems.ip.label', path: '/ip', icon: 'globe' },
    { id: 'screen', label: 'tools.device-studio.subItems.screen.label', path: '/screen', icon: 'screen' }
  ],
  features: [
    'tools.device-studio.features.0',
    'tools.device-studio.features.1',
    'tools.device-studio.features.2',
    'tools.device-studio.features.3',
    'tools.device-studio.features.4',
    'tools.device-studio.features.5',
    'tools.device-studio.features.6',
    'tools.device-studio.features.7'
  ],
  howTo: [
    'tools.device-studio.howTo.0',
    'tools.device-studio.howTo.1',
    'tools.device-studio.howTo.2',
    'tools.device-studio.howTo.3'
  ],
  howItWorks: [
    'tools.device-studio.howItWorks.0',
    'tools.device-studio.howItWorks.1',
    'tools.device-studio.howItWorks.2',
    'tools.device-studio.howItWorks.3'
  ],
  faqs: [
    {
      id: 'faq-privacy',
      question: 'tools.device-studio.faqs.0.question',
      answer: 'tools.device-studio.faqs.0.answer'
    },
    {
      id: 'faq-permissions',
      question: 'tools.device-studio.faqs.1.question',
      answer: 'tools.device-studio.faqs.1.answer'
    },
    {
      id: 'faq-speed-accuracy',
      question: 'tools.device-studio.faqs.2.question',
      answer: 'tools.device-studio.faqs.2.answer'
    },
    {
      id: 'faq-loopback',
      question: 'tools.device-studio.faqs.3.question',
      answer: 'tools.device-studio.faqs.3.answer'
    }
  ]
};

