// packages/tool-registry/src/manifests/passport-photo.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const PASSPORT_PHOTO_MANIFEST: ToolRegistryItem = {
  id: 'passport-photo',
  name: 'Passport & ID Photo Resizer',
  sidebarLabel: 'Passport Photo',
  breadcrumbLabel: 'Passport Photo',
  slug: 'passport-photo',
  category: 'Images',
  categorySlug: 'images',
  shortDescription: 'Crop, resize, and compress passport or government form photos directly in your browser.',
  about: 'Passport & ID Photo Resizer helps you prepare compliant passport, visa, exam form, stamp, and signature photos in seconds without uploading anything to a server.\n\nSelect from 34 country or document presets (or enter custom dimensions), position your face inside the alignment guide, adjust zoom, flip, or rotation, and export either a single digital file or a 4×6 inch printable multi-photo sheet at exact pixel dimensions and 300 DPI.',
  description: 'Prepare passport, visa, exam form, stamp, and ID photos directly in your browser. Includes 34+ presets (India Passport, UPSC/SSC/NEET, PAN, Stamp & Signature, US Passport & Green Card DV Lottery, UK, Schengen, Canada, UAE, Indonesia, Vietnam/Thailand, Turkey, Hong Kong, Bangladesh, Pakistan, Philippines, and more) with locked aspect-ratio cropping, horizontal flip, face alignment guides, 4×6 print sheets, 300 DPI metadata, and automatic file-size compression.',
  icon: 'crop',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 10,
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['image'],
    produces: ['image', 'pdf'],
    tags: ['image', 'crop', 'resize', 'passport', 'id-photo', 'print'],
    intent: 'edit'
  },
  addedAt: '2026-12-05',
  updatedAt: '2026-12-05',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'download'],
  theme: {
    accent: BLUE_ACCENT,
    font: {
      family: 'Scoutie Sans',
      fontFamily: "'Scoutie Sans', sans-serif",
      weights: [300, 400, 500, 600, 700],
      fallback: 'sans-serif',
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'Privacy', value: '100% In-Browser' },
    { label: 'Default DPI', value: '300 DPI' },
    { label: 'Formats', value: 'JPG, PNG, WebP' }
  ],
  highlights: [
    { label: 'Zero Uploads', value: '100% Private', tooltip: 'Photos never leave your device memory' },
    { label: 'Country Presets', value: '34 + Custom', tooltip: 'India, US, UK, Schengen, Canada, UAE, SEA, Turkey, Africa & custom sizes' },
    { label: 'Print Ready', value: '4×6 Sheet & DPI', tooltip: 'Single digital file or 4×6 multi-photo printable sheet with exact DPI' },
    { label: 'Size Limiter', value: 'Auto Compress', tooltip: 'Iteratively fits output under government portal KB limits' }
  ],
  tabs: [
    { id: 'editor', label: 'Photo Resizer', icon: 'crop' }
  ],
  features: [
    '100% local in-browser processing with zero server uploads',
    '34 built-in presets covering India (Passport, OCI, PAN, UPSC/SSC/NEET, Stamp, Signature), US (Passport & DV Green Card), UK, Schengen, Canada, UAE, Indonesia, Vietnam, Hong Kong, Turkey, Pakistan, Bangladesh, Philippines, Nigeria, South Africa, and more',
    'Custom dimensions in mm, cm, inches, or pixels with quick DPI presets (72, 150, 300, 600) and custom max KB',
    'Interactive aspect-locked crop box with face-alignment oval guide, horizontal mirror flip, 90° rotation, and low-resolution blur warning',
    'Built-in 4×6 inch multi-photo printable sheet generator alongside single digital photo download',
    'Automatic JPEG compression loop to meet strict portal file-size limits',
    'Embeds exact DPI metadata (JFIF & pHYs) into exported JPG and PNG files'
  ],
  howTo: [
    'Upload a portrait photo (JPG, PNG, WebP, or browser-supported HEIC).',
    'Search or choose your country/document preset, or configure custom dimensions.',
    'Frame your subject with zoom, rotation, or horizontal flip using the oval guide.',
    'Click Next and download either the single digital file or a 4×6 printable sheet.'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'Are my passport photos uploaded to any server?',
      answer: 'No. Every step — loading, cropping, resizing, 4×6 sheet tiling, DPI embedding, and compression — runs locally in your browser. Your photos never leave your device.'
    },
    {
      id: 'presets',
      question: 'Which passport, visa, and form sizes are included?',
      answer: '34 built-in presets are included across India (Passport 35×35 mm, OCI 2×2 in, PAN 25×35 mm, UPSC/SSC/NEET 35×45 mm, Stamp 20×25 mm, Signature 50×20 mm), US (Passport 2×2 in & DV Green Card 600×600 px), UK, Schengen, Canada, UAE, Singapore, Malaysia, Indonesia, Vietnam/Thailand, Philippines, Hong Kong, China, Japan, Germany, France, Ireland, South Korea, Saudi Arabia, Turkey, Pakistan, Bangladesh, New Zealand, Brazil, Nigeria, South Africa, Standard ID, plus Custom Size.'
    },
    {
      id: 'filesize',
      question: 'How does the max file size limit work?',
      answer: 'When exporting as JPG, the tool automatically adjusts JPEG quality to keep the final file under your target KB limit while preserving as much detail as possible.'
    },
    {
      id: 'dpi',
      question: 'Is 300 DPI metadata written into the file?',
      answer: 'Yes. Exported JPG files include JFIF DPI headers and PNG files include a pHYs resolution chunk matching your selected DPI.'
    }
  ],
  related: ['image-compressor', 'watermark-remover', 'image-converter', 'file-converter'],
  suggestedTools: ['image-compressor', 'watermark-remover', 'image-converter'],
  seo: {
    title: 'Passport & ID Photo Resizer — Crop, Resize & Compress | Acklet',
    description: 'Resize and crop passport, visa, and government form photos to exact mm/inch dimensions, 300 DPI, and target KB size directly in your browser.',
    keywords: [
      'passport photo resizer',
      'visa photo maker',
      '35x35 mm photo',
      '2x2 inch photo',
      'us dv lottery photo 600x600',
      'upsc ssc neet photo resizer',
      'india stamp size photo',
      '4x6 passport photo print sheet',
      'govt form photo resize',
      'compress passport photo'
    ]
  }
};
