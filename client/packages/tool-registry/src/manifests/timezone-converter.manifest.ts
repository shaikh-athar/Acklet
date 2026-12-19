// packages/tool-registry/src/manifests/timezone-converter.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const TIMEZONE_CONVERTER_MANIFEST: ToolRegistryItem = {
  id: 'timezone-converter',
  name: 'Time Zone Converter',
  sidebarLabel: 'Time Zone Converter',
  breadcrumbLabel: 'Time Zone Converter',
  slug: 'timezone-converter',
  category: 'Utilities',
  categorySlug: 'utilities',
  shortDescription: 'Convert dates and times across IANA time zones with DST awareness and live local clocks.',
  about: 'Time Zone Converter lets you convert any date and time across global IANA time zones with accurate Daylight Saving Time (DST) handling, multi-zone comparisons, and live local clocks — computed 100% locally in your browser.',
  description: 'Convert dates and times between global IANA time zones without manual offset math. Search by city, zone name, or abbreviation, compare multiple targets at once, toggle 12h/24h formats, and handle DST transitions, date line crossings, and half-hour/45-minute zones reliably.',
  icon: 'clock',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 8,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['text'],
    produces: ['text', 'url', 'file-any'],
    tags: ['timezone', 'time', 'meeting', 'schedule', 'convert'],
    intent: 'convert'
  },
  addedAt: '2026-12-07',
  updatedAt: '2026-12-07',
  accent: 'blue',
  accentHue: 217,
  supports: ['shield-check', 'zap', 'globe'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', system-ui, -apple-system, sans-serif",
      weights: [300, 400, 500, 600, 700],
      fallback: 'system-ui, -apple-system, sans-serif',
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'Database', value: 'IANA Time Zones' },
    { label: 'DST Aware', value: 'Automatic' },
    { label: 'Privacy', value: '100% In-Browser' }
  ],
  highlights: [
    { label: 'IANA Accurate', value: 'Zero Hardcoding', tooltip: 'Uses the browser Intl API and IANA database for exact DST transitions' },
    { label: 'Multi-Target', value: 'Compare Zones', tooltip: 'Convert a single source time to multiple destination time zones at once' },
    { label: 'Edge Cases', value: 'DST & Half-Hours', tooltip: 'Handles 30/45-minute zones, date line crossings, and skipped/repeated hours' }
  ],
  tabs: [
    { id: 'convert', label: 'Convert', icon: 'arrow-left-right' },
    { id: 'clock', label: 'World Clock', icon: 'globe' },
    { id: 'planner', label: 'Meeting Planner', icon: 'calendar' }
  ],
  features: [
    'Searchable IANA time zone picker supporting cities, zone IDs, and abbreviations',
    'Convert a single source date & time into multiple target zones simultaneously',
    'One-click swap between source and target time zones while preserving the date',
    'Automatic Daylight Saving Time (DST) handling and transition detection',
    '12-hour and 24-hour display format toggle',
    'Live local time readout and difference from your own time zone'
  ],
  howTo: [
    'Select your source time zone, date, and time.',
    'Add one or more target time zones to compare.',
    'Review converted times, UTC offsets, day changes, and difference from your local zone.',
    'Copy any converted result to your clipboard with one click.'
  ],
  faqs: [
    {
      id: 'faq-dst',
      question: 'How does Daylight Saving Time (DST) work?',
      answer: 'All conversions evaluate the exact date and time against the browser IANA time zone database, automatically adjusting offsets for DST transitions and flagging skipped or repeated hours.'
    },
    {
      id: 'faq-privacy',
      question: 'Does this tool send any data to a server?',
      answer: 'No. Every time zone lookup and conversion runs locally in your browser memory.'
    }
  ],
  related: ['datalens', 'clipboard', 'urlshortener', 'qr'],
  seo: {
    title: 'Time Zone Converter — DST-Aware World Time Conversion | Acklet',
    description: 'Convert dates and times across global IANA time zones with automatic DST handling, multi-zone targets, and 12h/24h formats.',
    keywords: ['time zone converter', 'world clock', 'dst converter', 'iana time zone', 'ist to est']
  }
};
