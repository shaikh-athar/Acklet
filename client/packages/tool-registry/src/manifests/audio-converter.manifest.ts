// packages/tool-registry/src/manifests/audio-converter.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const AUDIO_CONVERTER_MANIFEST: ToolRegistryItem = {
  id: 'audio-converter',
  name: 'Audio Converter',
  sidebarLabel: 'Audio Converter',
  breadcrumbLabel: 'Audio Converter',
  slug: 'audio-converter',
  category: 'Media',
  categorySlug: 'media',
  shortDescription: 'Convert audio between MP3, OGG (Vorbis), Opus, M4A, WAV, FLAC, and AIFF privately in your browser.',
  about: 'Audio Converter transforms audio files between popular lossy and lossless formats directly in your browser.\n\nChoose 128, 192, or 320 kbps bitrates for MP3, OGG (Vorbis), Opus, and M4A (AAC), or configure 16-bit/24-bit depth and 44.1/48 kHz sample rates for WAV, FLAC, AIFF, and M4A (ALAC). All processing runs locally via FFmpeg WebAssembly.',
  description: 'Convert MP3, WAV, OGG (Vorbis), Opus, M4A, AAC, FLAC, and AIFF audio files directly in your browser with zero server uploads.',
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
    { label: 'Input Formats', value: 'MP3, WAV, OGG, M4A, AAC, FLAC, AIFF, Opus' },
    { label: 'Max File Size', value: '100 MB' },
    { label: 'Output Formats', value: 'MP3, OGG, Opus, M4A, WAV, FLAC, AIFF, ALAC' },
    { label: 'Privacy', value: '100% In-Browser' },
  ],
  highlights: [
    { label: 'Lossy & Lossless', value: '8 Output Formats', tooltip: 'Convert cleanly between lossy and uncompressed/lossless codecs' },
    { label: 'Quality Controls', value: 'Format-Aware', tooltip: 'Bitrate presets for lossy formats; bit depth and sample rate for lossless' },
    { label: 'In-Browser FFmpeg', value: 'Zero Uploads', tooltip: 'Audio stays on your device using WebAssembly processing' },
  ],
  tabs: [
    { id: 'converter', label: 'Audio Converter', icon: 'arrow-left-right' },
  ],
  features: [
    'Drag-and-drop and file picker upload for MP3, WAV, OGG, M4A, AAC, FLAC, AIFF, and Opus up to 100 MB',
    'Lossy export to MP3, OGG (Vorbis), Opus, and M4A (AAC) with 128 / 192 / 320 kbps options',
    'Lossless export to WAV, FLAC, AIFF, and M4A (ALAC) with 16/24-bit and 44.1/48 kHz options',
    '100% client-side processing via ffmpeg.wasm with zero server uploads',
  ],
  howTo: [
    'Select Audio on the landing page.',
    'Upload an audio file (up to 100 MB).',
    'Choose your target output format and quality settings, then click Convert.',
    'Download your converted file (<original>_converted.<ext>).',
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'Is my audio uploaded to a server?',
      answer: 'No. Audio conversion runs 100% locally in your browser using FFmpeg WebAssembly.',
    },
    {
      id: 'formats',
      question: 'Which output formats are supported?',
      answer: 'MP3, OGG (Vorbis), Opus, M4A (AAC), WAV, FLAC, AIFF, and M4A (ALAC).',
    },
  ],
  related: ['audio-trimmer', 'file-converter', 'image-converter'],
  suggestedTools: ['audio-trimmer', 'file-converter', 'image-converter'],
  seo: {
    title: 'Audio Converter | Acklet',
    description: 'Convert MP3, WAV, OGG (Vorbis), Opus, M4A, FLAC, and AIFF audio files privately in your browser.',
    keywords: ['audio converter', 'mp3 to wav', 'wav to mp3', 'flac converter', 'opus converter'],
  },
};
