// packages/tool-registry/src/manifests/gif-maker.manifest.ts
import type { ToolRegistryItem } from '../models';
import { VIOLET_ACCENT } from '../accent-presets';

export const GIF_MAKER_MANIFEST: ToolRegistryItem = {
  id: 'gif-maker',
  name: 'GIF Maker',
  sidebarLabel: 'GIF Maker',
  breadcrumbLabel: 'GIF Maker',
  slug: 'gif-maker',
  category: 'Utilities',
  categorySlug: 'utilities',
  shortDescription: 'Convert MP4, MOV & WebM clips into crisp looping or boomerang GIFs.',
  about:
    'GIF Maker turns MP4, MOV, and WebM video clips into sharp, lightweight animated GIFs with live frame and file-size estimates.\n\nChoose Forward, Reverse, or seamless Boomerang playback, add optional meme captions, pick palette dithering quality for UI text or photography, crop aspect ratios, and auto-optimize to hit target MB limits for Discord, Slack, X, or Email.',
  description:
    'Convert MP4, MOV, and WebM videos into palette-optimized, boomerang, or captioned GIFs in your browser with live file-size estimation and target MB fitting.',
  icon: 'gif-maker',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 14,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['video'],
    produces: ['gif', 'image', 'video', 'png'],
    operations: ['convert-to-gif', 'convert-to-mp4', 'boomerang', 'reverse', 'crop', 'resize', 'frame-drop', 'caption'],
    workflowRole: ['transform'],
    sourceHints: ['Convert trimmed clips into lightweight looping GIFs or MP4s'],
    tags: ['gif', 'gif maker', 'mp4 to gif', 'boomerang gif', 'reverse gif', 'compress gif'],
    intent: 'convert',
  },
  addedAt: '2026-12-24',
  updatedAt: '2026-12-24',
  accent: 'violet',
  accentHue: 263,
  supports: ['shield-check', 'zap', 'lock'],
  theme: {
    accent: VIOLET_ACCENT,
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
    { label: 'Input Formats', value: 'MP4, MOV, WebM' },
    { label: 'Playback Modes', value: 'Normal, Reverse, Boomerang' },
    { label: 'Palette Engine', value: 'Per-Frame Diff + Dither' },
    { label: 'Privacy', value: '100% In-Browser' },
  ],
  highlights: [
    {
      label: 'Boomerang & Speed',
      value: 'Ping-Pong Loops',
      tooltip: 'Create seamless boomerang loops, reverse clips, or speed up to 2x.',
    },
    {
      label: 'Sharp Palette Engine',
      value: 'Sierra & Bayer Dither',
      tooltip: 'Choose Sharp Text/UI or Compact dithering with live size estimation.',
    },
    {
      label: 'Target Size Auto-Fit',
      value: 'Under 1–8 MB Presets',
      tooltip: 'Preview estimated MB live and auto-optimize palette & dimensions to fit.',
    },
  ],
  tabs: [{ id: 'gif-maker', label: 'GIF Maker', icon: 'gif-maker' }],
  features: [
    'Convert MP4, MOV, and WebM clips to looping animated GIFs right in your browser',
    'Play direction modes: Normal, Reverse, and seamless Boomerang (ping-pong loop)',
    'Per-frame diff palette generation with selectable dithering (Sharp Text, Balanced, Compact)',
    'Playback speed multiplier (0.5x–2x) and sticker aspect-ratio crops (1:1, 16:9, 4:5)',
    'Optional meme / label text caption overlay composited cleanly onto every frame',
    'Live estimated frame count and MB readout with automatic Fit-to-Target compression',
  ],
  howTo: [
    'Select a popular GIF preset chip or click Select files (drag-and-drop or Ctrl/Cmd+V works too).',
    'Adjust start and end handles, FPS, width, boomerang direction, or optional caption.',
    'Click Process to render the palette-optimized GIF directly in your browser.',
    'Download the GIF or press Ctrl/Cmd+C to copy.',
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'Are my videos sent to a server to make a GIF?',
      answer: 'No. Decoding, palette generation, and GIF encoding run 100% locally via ffmpeg.wasm.',
    },
    {
      id: 'size',
      question: 'How does target file size optimization work?',
      answer:
        'You can preview estimated frame count and file size live, click Fit to target before encoding, or let GIF Maker automatically optimize palette colors and dimensions if your output exceeds the target MB.',
    },
  ],
  seo: {
    title: 'GIF Maker — Boomerang, Reverse & Compress Video to GIF | Acklet',
    description:
      'Convert MP4, MOV, and WebM videos to sharp, compressed, boomerang, or captioned GIFs in your browser.',
    keywords: ['gif maker', 'mp4 to gif', 'video to gif', 'boomerang gif', 'compress gif'],
  },
};
