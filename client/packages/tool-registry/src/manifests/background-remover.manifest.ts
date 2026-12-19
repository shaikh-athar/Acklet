// packages/tool-registry/src/manifests/background-remover.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const BACKGROUND_REMOVER_MANIFEST: ToolRegistryItem = {
  id: 'background-remover',
  name: 'Background Remover',
  sidebarLabel: 'Background Remover',
  breadcrumbLabel: 'Background Remover',
  slug: 'background-remover',
  category: 'Images',
  categorySlug: 'images',
  shortDescription: 'Remove image backgrounds automatically with AI segmentation, hair alpha matting, and custom backgrounds.',
  about: 'Background Remover isolates foreground subjects cleanly at full original resolution using BiRefNet and U2-Net ONNX segmentation.\n\nSwitch between Fast mode for instant cutouts and Precise mode with boundary alpha matting for hair, fur, and semi-transparent edges. Refine edges with erosion, feathering, and color defringing, then download transparent PNGs or apply custom colors, gradients, and background images.',
  description: 'Upload JPG, PNG, or WebP images up to 8000 px on the longest side. Automatic ONNX segmentation removes backgrounds cleanly, with Fast and Precise alpha-matting modes, edge cleanup, batch ZIP export, immediate server file purge, and local browser IndexedDB persistence.',
  icon: 'eraser',
  version: '1.0.0',
  status: 'live',
  requiresBackend: true,
  badge: 'new',
  featured: true,
  order: 7,
  executionMode: 'cloud',
  layout: 'fullBleed',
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
    { label: 'Models', value: 'BiRefNet + U2-Net' },
    { label: 'Max Resolution', value: '8000 px / 25 MB' },
    { label: 'Retention', value: 'Purged immediately after processing' }
  ],
  highlights: [
    { label: 'Quality Modes', value: 'Fast & Precise', tooltip: 'Precise mode runs boundary alpha matting for hair, fur, and glass' },
    { label: 'Edge Cleanup', value: 'Erode + Defringe', tooltip: 'Remove background color halos and feather edges cleanly' },
    { label: 'Custom Backgrounds', value: 'Color, Gradient, Image', tooltip: 'Export transparent PNG or composite onto any backdrop' },
    { label: 'Batch ZIP', value: 'Up to 20 Images', tooltip: 'Process multiple images and download a single ZIP archive' }
  ],
  tabs: [
    { id: 'tool', label: 'Background Remover', icon: 'eraser' }
  ],
  features: [
    'Drag-and-drop and file picker upload for JPG, PNG, and WebP up to 25 MB and 8000 px',
    'BiRefNet ONNX segmentation with U2-Net fallback and EXIF/ICC preservation',
    'Fast single-pass mode and Precise alpha-matting mode for hair and fur',
    'Edge cleanup slider (erosion, feathering) and background color defringing',
    'Replace background with transparent PNG, solid color, gradient, or custom image',
    'Interactive before/after comparison slider and batch ZIP export',
    'Privacy-first: server temp files are deleted immediately after local download and results persist locally in IndexedDB'
  ],
  howTo: [
    'Upload one or more JPG, PNG, or WebP images on the landing page.',
    'Choose Fast or Precise mode, adjust edge cleanup, and optionally pick a custom background.',
    'Click Remove Background to process at full original resolution.',
    'Inspect with the before/after slider, fine-tune the backdrop, and download PNG or batch ZIP.'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'Are uploaded images stored on the server?',
      answer: 'No. As soon as your cutout is generated and fetched into your browser (stored locally in IndexedDB), temporary job files are deleted immediately from the server.'
    },
    {
      id: 'precise',
      question: 'When should I use Precise mode instead of Fast mode?',
      answer: 'Use Precise mode for portraits with stray hair, pet fur, or semi-transparent edges where boundary alpha matting improves cutout smoothness.'
    },
    {
      id: 'limits',
      question: 'What are the file size and resolution limits?',
      answer: 'Up to 25 MB per image and 8000 px on the longest side (JPG, PNG, or WebP), with up to 20 images per batch.'
    }
  ],
  related: ['watermark-remover', 'image-converter', 'image-compressor', 'passport-photo'],
  suggestedTools: ['watermark-remover', 'image-converter', 'image-compressor'],
  seo: {
    title: 'AI Background Remover — Transparent PNG & Alpha Matting | Acklet',
    description: 'Remove image backgrounds automatically with BiRefNet ONNX segmentation, alpha matting for hair, edge defringing, custom backgrounds, and batch ZIP export.',
    keywords: ['background remover', 'remove background', 'transparent png', 'alpha matting', 'birefnet', 'cutout']
  }
};
