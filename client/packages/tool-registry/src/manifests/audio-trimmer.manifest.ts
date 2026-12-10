// packages/tool-registry/src/manifests/audio-trimmer.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const AUDIO_TRIMMER_MANIFEST: ToolRegistryItem = {
  id: 'audio-trimmer',
  name: 'Audio Trimmer',
  sidebarLabel: 'Audio Trimmer',
  breadcrumbLabel: 'Audio Trimmer',
  slug: 'audio-trimmer',
  category: 'Media',
  categorySlug: 'media',
  shortDescription: 'Trim audio clips on an interactive waveform and export locally in your browser.',
  about: 'Audio Trimmer lets you upload an audio track, inspect its waveform, drag start and end handles with millisecond precision, preview your selection, and export cleanly.\n\nAll decoding, trimming, and encoding run 100% locally in your browser using FFmpeg WebAssembly so your audio never leaves your device.',
  description: 'Trim MP3, WAV, OGG (Vorbis), M4A, AAC, FLAC, AIFF, and Opus audio files directly in your browser with interactive waveform handles and zero server uploads.',
  icon: 'scissors',
  version: '1.0.0',
  status: 'live',
  requiresBackend: false,
  badge: 'new',
  featured: true,
  order: 12,
  executionMode: 'browser',
  layout: 'fullBleed',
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
    { label: 'Input Formats', value: 'MP3, WAV, OGG, M4A, AAC, FLAC, AIFF, Opus' },
    { label: 'Max File Size', value: '100 MB' },
    { label: 'Output Formats', value: 'MP3, OGG, Opus, M4A, M4R, WAV, FLAC, AIFF, ALAC' },
    { label: 'Privacy', value: '100% In-Browser' },
  ],
  highlights: [
    { label: 'Waveform Trim', value: 'Interactive Handles', tooltip: 'Drag start and end handles or type exact mm:ss.ms timestamps' },
    { label: 'Selection Preview', value: 'Stops at End', tooltip: 'Play only the selected region and stop automatically at the end handle' },
    { label: 'In-Browser FFmpeg', value: 'Zero Uploads', tooltip: 'Audio stays on your device using WebAssembly processing' },
  ],
  tabs: [
    { id: 'trimmer', label: 'Audio Trimmer', icon: 'scissors' },
  ],
  features: [
    'Drag-and-drop and file picker upload for MP3, WAV, OGG, M4A, AAC, FLAC, AIFF, and Opus up to 100 MB',
    'Interactive waveform visualization powered by wavesurfer.js',
    'Draggable start and end trim handles synchronized with mm:ss.ms timestamp inputs',
    'Preview playback of the selected region that stops cleanly at the end handle',
    '100% client-side processing via ffmpeg.wasm with zero server uploads',
  ],
  howTo: [
    'Select Trim a clip on the landing page.',
    'Drop an audio file or pick one from your device.',
    'Drag the start and end handles on the waveform or enter exact mm:ss.ms times.',
    'Click Trim & Export and download your trimmed clip (<original>_trimmed.<ext>).',
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'Is my audio uploaded to a server?',
      answer: 'No. Trimming and encoding run directly in your browser using FFmpeg WebAssembly.',
    },
    {
      id: 'formats',
      question: 'Which input and output formats are supported?',
      answer: 'MP3, WAV, OGG (Vorbis), M4A, AAC, FLAC, AIFF, and Opus up to 100 MB.',
    },
  ],
  related: ['audio-converter', 'file-converter', 'image-compressor'],
  suggestedTools: ['audio-converter', 'file-converter', 'image-compressor'],
  seo: {
    title: 'Audio Trimmer | Acklet',
    description: 'Trim audio waveforms and export privately in your browser with zero uploads.',
    keywords: ['audio trimmer', 'mp3 cutter', 'trim audio online', 'cut audio'],
  },
};
