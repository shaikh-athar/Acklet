// packages/tool-registry/src/manifests/compiler.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const COMPILER_MANIFEST: ToolRegistryItem = {
  id: 'compiler',
  name: 'Online Compiler',
  slug: 'compiler',
  category: 'Developer Tools',
  categorySlug: 'developer-tools',
  shortDescription: 'Write, run, format, save, and share code in Python, JavaScript, Java, C, and C++ right in the browser.',
  about: 'A fast, dual-theme online code editor and sandboxed compiler powered by Monaco Editor.',
  description: 'Browser-based multi-language online code editor and compiler with syntax highlighting, autocomplete, formatting, stdin/stdout, and shareable links.',
  icon: 'code',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 20,
  executionMode: 'cloud',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['text'],
    produces: ['text'],
    tags: ['compiler', 'code', 'editor', 'monaco', 'python', 'javascript', 'java', 'c', 'cpp', 'ide'],
    intent: 'inspect'
  },
  addedAt: '2026-12-29',
  updatedAt: '2026-12-29',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'download'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', sans-serif",
      fallback: 'system-ui, -apple-system, sans-serif',
      source: 'google'
    },
    radius: '12px',
    density: 'compact',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'Languages', value: '5 active MVP (Python, JS, Java, C, C++)' },
    { label: 'Limits', value: '10s CPU · 256 MB RAM · 64 KB output' },
    { label: 'Editor', value: 'Monaco Editor (lazy-loaded)' }
  ],
  highlights: [
    { label: 'Sandboxed', value: 'Isolated containers', tooltip: 'User code never executes on the app server.' },
    { label: 'Dual-Theme', value: 'Light & Dark', tooltip: 'Synced with Acklet theme preferences.' },
    { label: 'Shortcuts', value: 'Ctrl/Cmd+Enter', tooltip: 'Run and format code directly from the keyboard.' }
  ],
  features: [
    'Monaco Editor with syntax highlighting, bracket matching, multi-cursor, find/replace, and folding',
    'Toggleable autocomplete and 2/4-space indentation',
    'Draggable split pane persisted per user',
    'Sandboxed execution with stdin/stdout and error line highlighting',
    'Shareable read-only snippet links and project zip download'
  ],
  howTo: [
    'Select an active language from the left sidebar',
    'Write or paste your code in the Monaco editor',
    'Press Run (or Ctrl/Cmd+Enter) to execute in the isolated sandbox',
    'Share a read-only link or download your project from the top bar'
  ],
  faqs: [
    {
      id: 'sandbox',
      question: 'Where does my code execute?',
      answer: 'All code executes inside isolated, non-root sandbox containers with no network or host filesystem access.'
    },
    {
      id: 'persistence',
      question: 'Is my code saved if I refresh?',
      answer: 'Drafts auto-save locally to your browser, and logged-in users can save versioned snippets to their account.'
    }
  ],
  related: ['datalens', 'clipboard'],
  seo: {
    title: 'Online Compiler — Write, Run & Share Code | Acklet',
    description: 'Run Python, JavaScript, Java, C, and C++ code online in a fast, sandboxed Monaco-powered code editor.',
    keywords: ['online compiler', 'code editor', 'python online compiler', 'javascript runner', 'java compiler', 'c++ compiler']
  }
};
