// packages/tool-registry/src/manifests/photo-metadata.manifest.ts
import type { ToolRegistryItem } from '../models';
import { BLUE_ACCENT } from '../accent-presets';

export const PHOTO_METADATA_MANIFEST: ToolRegistryItem = {
  id: 'photo-metadata',
  name: 'Photo Metadata Viewer & Remover',
  sidebarLabel: 'Photo Metadata',
  breadcrumbLabel: 'Photo Metadata',
  slug: 'photo-metadata',
  category: 'Media',
  categorySlug: 'media',
  shortDescription: 'View hidden camera, date, and GPS location data in photos and remove it losslessly in your browser.',
  about: 'Photo Metadata Viewer & Remover lets you inspect hidden EXIF, XMP, IPTC, and comment data inside JPEG, PNG, and WebP photos and remove it cleanly without re-encoding your picture.\n\nEverything runs 100% locally in your browser. Your original files are never uploaded or modified, and cleaned downloads are re-verified automatically to confirm no hidden metadata remains.',
  description: 'Inspect camera, exposure, date, software, and GPS location metadata in JPEG, PNG, and WebP images directly in your browser. Remove all metadata or strip location only while preserving color profiles and image pixels losslessly.',
  icon: 'shield-check',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 11,
  subdomain: 'photo-metadata',
  executionMode: 'browser',
  layout: 'fullBleed',
  addedAt: '2026-12-06',
  updatedAt: '2026-12-06',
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
      source: 'google'
    },
    radius: '16px',
    density: 'default',
    surfaceStyle: 'solid'
  },
  facts: [
    { label: 'Formats', value: 'JPEG, PNG, WebP' },
    { label: 'Max File Size', value: '25 MB / File' },
    { label: 'Processing', value: 'Lossless · In-Browser' },
    { label: 'Privacy', value: 'Zero Uploads' }
  ],
  highlights: [
    { label: 'Lossless Cleaning', value: 'Zero Re-encode', tooltip: 'Removes metadata segments directly without altering pixel data' },
    { label: 'Plain Language', value: '7 Clear Groups', tooltip: 'Camera, Exposure, Date & Time, Image Info, Location, Software, and Other' },
    { label: 'GPS Detection', value: 'Location Warning', tooltip: 'Highlights embedded coordinates with a direct OpenStreetMap link' },
    { label: 'Verified Output', value: 'Double-Checked', tooltip: 'Re-reads every cleaned file to confirm EXIF, XMP, and IPTC are gone' }
  ],
  tabs: [
    { id: 'inspector', label: 'Metadata Viewer & Remover', icon: 'shield-check' }
  ],
  features: [
    'Drag-and-drop and multi-file upload for JPEG, PNG, and WebP photos (up to 25 MB each)',
    'Plain-language metadata grouping: Camera & Device, Exposure, Date & Time, Image Info, Location, Software, and Other',
    'Automatic GPS location detection with latitude, longitude, altitude, warning alert, and OpenStreetMap link',
    'Searchable full technical tag table for inspecting raw EXIF, XMP, IPTC, and chunk details',
    'Lossless metadata segment removal without re-encoding image pixels',
    'Choose between "Remove all metadata" or "Remove location only"',
    'Option to keep ICC color profile and orientation',
    'Automatic post-clean verification before offering single-file or batch ZIP downloads'
  ],
  howTo: [
    'Drag and drop one or more JPEG, PNG, or WebP photos, or click Select Photos.',
    'Review the plain-language summary, location warnings, or searchable All Tags table.',
    'Choose "Remove all metadata" or "Remove location only", and whether to keep the color profile.',
    'Click Remove Metadata to verify and download your clean photo or ZIP archive.'
  ],
  faqs: [
    {
      id: 'privacy',
      question: 'Are my photos uploaded to any server?',
      answer: 'No. All metadata inspection, segment removal, verification, and ZIP packaging happen 100% locally in your browser. Nothing leaves your device or is stored after your session ends.'
    },
    {
      id: 'lossless',
      question: 'Does removing metadata reduce image quality?',
      answer: 'No. By default, metadata segments and chunks are removed directly at the binary level without decoding or re-encoding the image pixels.'
    },
    {
      id: 'verification',
      question: 'How do I know the metadata is really gone?',
      answer: 'After cleaning each file, the tool automatically re-reads the output file from scratch to confirm no EXIF, XMP, IPTC, or GPS tags remain before letting you download it.'
    },
    {
      id: 'formats',
      question: 'Which image formats and file sizes are supported?',
      answer: 'JPEG (.jpg, .jpeg), PNG (.png), and WebP (.webp) files up to 25 MB per file are supported.'
    }
  ],
  related: ['image-compressor', 'image-converter', 'passport-photo', 'file-converter'],
  suggestedTools: ['image-compressor', 'image-converter', 'passport-photo'],
  seo: {
    title: 'Photo Metadata Viewer & Remover — View & Strip EXIF Privately | Acklet',
    description: 'Inspect camera, date, and GPS location metadata in JPEG, PNG, and WebP photos and remove it losslessly in your browser with zero server uploads.',
    keywords: [
      'photo metadata viewer',
      'exif remover',
      'remove gps from photo',
      'strip exif data',
      'clean photo metadata',
      'remove iptc xmp exif',
      'private exif viewer'
    ]
  }
};
