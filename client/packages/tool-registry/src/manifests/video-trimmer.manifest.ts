// packages/tool-registry/src/manifests/video-trimmer.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const VIDEO_TRIMMER_MANIFEST: ToolRegistryItem = {
  id: 'video-trimmer',
  name: 'Video Editor',
  sidebarLabel: 'Video Editor',
  breadcrumbLabel: 'Video Editor',
  slug: 'video-trimmer',
  category: 'Utilities',
  categorySlug: 'utilities',
  shortDescription: 'Trim, crop, change speed, mute, or frame-grab MP4, MOV & WebM videos.',
  about:
    'Video Editor lets you open an MP4, MOV, or WebM video, scrub frame thumbnails with exact start and end handles, apply 16:9, 9:16, 1:1, or 4:5 crop guides, change playback speed (0.5x to 2x), strip audio, grab instant PNG frames, and export clean MP4 or WebM clips.\n\nAll decoding, trimming, cropping, and encoding happen directly in your browser using ffmpeg.wasm so your videos stay private.',
  description:
    'Trim MP4, MOV, and WebM videos in your browser with aspect-ratio crops, speed scaling, mute control, fade transitions, and instant PNG frame grabs.',
  icon: 'video-trimmer',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 13,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['video'],
    produces: ['video', 'audio', 'png', 'image'],
    operations: ['trim', 'crop', 'resize', 'rotate', 'flip', 'speed', 'volume', 'fade', 'merge', 'extract-audio', 'extract-frame'],
    workflowRole: ['transform'],
    sourceHints: ['Edit, trim, resize, merge, or extract audio and PNG frames from video'],
    tags: ['video', 'editor', 'trim', 'cut', 'crop', 'speed', 'mp4', 'mov', 'webm'],
    intent: 'edit',
  },
  addedAt: '2026-12-23',
  updatedAt: '2026-12-24',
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
    { label: 'Input Formats', value: 'MP4, MOV, WebM' },
    { label: 'Max File Size', value: '150 MB / 3 Min' },
    { label: 'Controls', value: 'Trim, Crop, Speed, Mute' },
    { label: 'Privacy', value: '100% In-Browser' },
  ],
  highlights: [
    {
      label: 'Filmstrip Timeline',
      value: 'Frame Shortcuts',
      tooltip: 'Scrub video thumbnails or press I, O, Space, and arrow keys.',
    },
    {
      label: 'Crop & Speed',
      value: '9:16, 1:1 & 0.5x–2x',
      tooltip: 'Preview Reels, Shorts, and Square crops live and scale playback speed.',
    },
    {
      label: 'Fast Browser Trim',
      value: 'MP4, WebM & PNG Frame',
      tooltip: 'Lossless stream copy when uncropped, plus instant PNG frame snapshots.',
    },
  ],
  tabs: [{ id: 'editor', label: 'Video Editor', icon: 'video-trimmer' }],
  features: [
    'Video filmstrip timeline with draggable start and end trim handles',
    'Live crop guide overlay and export for 16:9, 9:16 Vertical, 1:1 Square, and 4:5 Portrait',
    'Playback speed scaling (0.5x slow-mo to 2x fast) and one-click Mute audio toggle',
    'Smooth audio/video fade-in/out transitions and MP4 or WebM container export',
    'One-click high-resolution PNG frame snapshot at the current playhead',
    'Keyboard shortcuts: I and O for in/out points, Space for play/pause, arrows to step frames',
  ],
  howTo: [
    'Select a preset chip or click Select files (drag-and-drop or Ctrl/Cmd+V also works).',
    'Adjust start and end handles, aspect crop, speed, or audio options.',
    'Click Process to export your trimmed clip, or grab an instant PNG frame.',
    'Preview the result and click Download or press Ctrl/Cmd+C to copy.',
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'Are my videos uploaded to a server?',
      answer: 'No. All trimming, cropping, and encoding run locally in your browser using ffmpeg.wasm.',
    },
    {
      id: 'formats',
      question: 'Which video formats are supported?',
      answer: 'MP4, MOV, and WebM files up to 150 MB and 3 minutes in duration.',
    },
  ],
  seo: {
    title: 'Video Editor — Trim, Crop & Speed | Acklet',
    description:
      'Trim, crop aspect ratios, change playback speed, mute audio, and convert MP4, MOV, and WebM videos in your browser.',
    keywords: ['video editor', 'video trimmer', 'crop video 9:16', 'change video speed', 'trim mp4'],
  },
};
