// packages/tool-registry/src/tools.manifest.ts
import type { ToolRegistryItem } from './models';
import { CLIPBOARD_MANIFEST } from './manifests/clipboard.manifest';
import { QR_MANIFEST } from './manifests/qr.manifest';
import { DATALENS_MANIFEST } from './manifests/datalens.manifest';
import { BARCODE_MANIFEST } from './manifests/barcode.manifest';
import { TEMP_EMAIL_MANIFEST } from './manifests/temp-email.manifest';
import { IMAGE_CONVERTER_MANIFEST, FILE_CONVERTER_MANIFEST } from './manifests/file-converter.manifest';
import { IMAGE_COMPRESSOR_MANIFEST } from './manifests/image-compressor.manifest';
import { CONVERTER_MANIFEST } from './manifests/converter.manifest';
import { COLOR_STUDIO_MANIFEST } from './manifests/color-studio.manifest';
import { TIMEZONE_CONVERTER_MANIFEST } from './manifests/timezone-converter.manifest';
import { AMBER_ACCENT, BLUE_ACCENT, ROSE_ACCENT, VIOLET_ACCENT, EMERALD_ACCENT, INDIGO_ACCENT, ORANGE_ACCENT, STEEL_BLUE_ACCENT, OLIVE_ACCENT } from './accent-presets';
import { DEVICE_STUDIO_MANIFEST } from './manifests/device-studio.manifest';
import { BACKGROUND_REMOVER_MANIFEST } from './manifests/background-remover.manifest';
import { WATERMARK_REMOVER_MANIFEST } from './manifests/watermark-remover.manifest';
import {
  PDF_MERGE_MANIFEST,
  PDF_SPLIT_MANIFEST,
  PDF_COMPRESS_MANIFEST,
  PDF_ORGANIZE_MANIFEST,
  PDF_CROP_MANIFEST
} from './manifests/pdf.manifest';
import { PASSPORT_PHOTO_MANIFEST } from './manifests/passport-photo.manifest';
import { PHOTO_METADATA_MANIFEST } from './manifests/photo-metadata.manifest';
import { AUDIO_TRIMMER_MANIFEST } from './manifests/audio-trimmer.manifest';
import { AUDIO_CONVERTER_MANIFEST } from './manifests/audio-converter.manifest';
import { TRANSLATE_FILES_MANIFEST } from './manifests/translate-files.manifest';
import { COMPILER_MANIFEST } from './manifests/compiler.manifest';
import { RESUME_BUILDER_MANIFEST } from './manifests/resume-builder.manifest';
import { RESUME_CHECKER_MANIFEST } from './manifests/resume-checker.manifest';

export { CLIPBOARD_MANIFEST } from './manifests/clipboard.manifest';
export { QR_MANIFEST } from './manifests/qr.manifest';
export { DATALENS_MANIFEST } from './manifests/datalens.manifest';
export { BARCODE_MANIFEST } from './manifests/barcode.manifest';
export { TEMP_EMAIL_MANIFEST } from './manifests/temp-email.manifest';
export { IMAGE_CONVERTER_MANIFEST, FILE_CONVERTER_MANIFEST } from './manifests/file-converter.manifest';
export { IMAGE_COMPRESSOR_MANIFEST } from './manifests/image-compressor.manifest';
export { CONVERTER_MANIFEST } from './manifests/converter.manifest';
export { COLOR_STUDIO_MANIFEST } from './manifests/color-studio.manifest';
export { TIMEZONE_CONVERTER_MANIFEST } from './manifests/timezone-converter.manifest';
export { ORANGE_ACCENT, STEEL_BLUE_ACCENT, OLIVE_ACCENT } from './accent-presets';
export { DEVICE_STUDIO_MANIFEST } from './manifests/device-studio.manifest';
export { BACKGROUND_REMOVER_MANIFEST } from './manifests/background-remover.manifest';
export { WATERMARK_REMOVER_MANIFEST } from './manifests/watermark-remover.manifest';
export {
  PDF_MERGE_MANIFEST,
  PDF_SPLIT_MANIFEST,
  PDF_COMPRESS_MANIFEST,
  PDF_ORGANIZE_MANIFEST,
  PDF_CROP_MANIFEST
} from './manifests/pdf.manifest';
export { PASSPORT_PHOTO_MANIFEST } from './manifests/passport-photo.manifest';
export { PHOTO_METADATA_MANIFEST } from './manifests/photo-metadata.manifest';
export { AUDIO_TRIMMER_MANIFEST } from './manifests/audio-trimmer.manifest';
export { AUDIO_CONVERTER_MANIFEST } from './manifests/audio-converter.manifest';
export { TRANSLATE_FILES_MANIFEST } from './manifests/translate-files.manifest';
export { COMPILER_MANIFEST } from './manifests/compiler.manifest';
export { RESUME_BUILDER_MANIFEST } from './manifests/resume-builder.manifest';
export { RESUME_CHECKER_MANIFEST } from './manifests/resume-checker.manifest';

export const URL_SHORTENER_MANIFEST: ToolRegistryItem = {
  id: 'urlshortener',
  name: 'tools.url-shortener.name',
  slug: 'url-shortener',
  category: 'Links/Web',
  categorySlug: 'links-web',
  shortDescription: 'tools.url-shortener.shortDescription',
  about: 'tools.url-shortener.about',
  description: 'tools.url-shortener.description',
  icon: 'link',
  version: '1.0.0',
  status: 'live',
  badge: 'new',
  featured: true,
  order: 7,
  subItems: [
    { id: 'links', label: 'tools.url-shortener.subItems.links.label', path: '/links', icon: 'history' }
  ],
  executionMode: 'browser',
  layout: 'fullBleed',
  capabilities: {
    accepts: ['url'],
    produces: ['url'],
    tags: ['url', 'link', 'shorten', 'share', 'alias'],
    intent: 'share'
  },
  addedAt: '2026-10-28',
  updatedAt: '2026-10-28',
  accent: 'blue',
  accentHue: 221,
  supports: ['shield-check', 'zap', 'lock'],
  facts: [
    { label: 'tools.url-shortener.facts.0.label', value: 'tools.url-shortener.facts.0.value' },
    { label: 'tools.url-shortener.facts.1.label', value: 'tools.url-shortener.facts.1.value' },
    { label: 'tools.url-shortener.facts.2.label', value: 'tools.url-shortener.facts.2.value' }
  ],
  highlights: [
    { label: 'tools.url-shortener.highlights.0.label', value: 'tools.url-shortener.highlights.0.value', tooltip: 'tools.url-shortener.highlights.0.tooltip' },
    { label: 'tools.url-shortener.highlights.1.label', value: 'tools.url-shortener.highlights.1.value', tooltip: 'tools.url-shortener.highlights.1.tooltip' },
    { label: 'tools.url-shortener.highlights.2.label', value: 'tools.url-shortener.highlights.2.value', tooltip: 'tools.url-shortener.highlights.2.tooltip' },
    { label: 'tools.url-shortener.highlights.3.label', value: 'tools.url-shortener.highlights.3.value', tooltip: 'tools.url-shortener.highlights.3.tooltip' }
  ],
  features: [
    'tools.url-shortener.features.0',
    'tools.url-shortener.features.1',
    'tools.url-shortener.features.2',
    'tools.url-shortener.features.3',
    'tools.url-shortener.features.4',
    'tools.url-shortener.features.5',
    'tools.url-shortener.features.6',
    'tools.url-shortener.features.7'
  ],
  howTo: [
    'tools.url-shortener.howTo.0',
    'tools.url-shortener.howTo.1',
    'tools.url-shortener.howTo.2',
    'tools.url-shortener.howTo.3'
  ],
  howItWorks: [
    'tools.url-shortener.howItWorks.0',
    'tools.url-shortener.howItWorks.1',
    'tools.url-shortener.howItWorks.2',
    'tools.url-shortener.howItWorks.3'
  ],
  faqs: [
    {
      id: 'faq-tracking',
      question: 'tools.url-shortener.faqs.0.question',
      answer: 'tools.url-shortener.faqs.0.answer'
    },
    {
      id: 'faq-alias',
      question: 'tools.url-shortener.faqs.1.question',
      answer: 'tools.url-shortener.faqs.1.answer'
    },
    {
      id: 'faq-expiry',
      question: 'tools.url-shortener.faqs.2.question',
      answer: 'tools.url-shortener.faqs.2.answer'
    },
    {
      id: 'faq-preview',
      question: 'tools.url-shortener.faqs.3.question',
      answer: 'tools.url-shortener.faqs.3.answer'
    },
    {
      id: 'faq-qr',
      question: 'tools.url-shortener.faqs.4.question',
      answer: 'tools.url-shortener.faqs.4.answer'
    }
  ],
  related: ['qr-generator', 'clipboard', 'image-converter', 'datalens'],
  suggestedTools: ['qr-generator', 'clipboard', 'image-converter', 'datalens'],
  seo: {
    title: 'tools.url-shortener.seo.title',
    description: 'tools.url-shortener.seo.description',
    keywords: ['url shortener', 'link shortener', 'custom alias', 'safe preview', 'qr link']
  }
};

export const TOOL_REGISTRY: Record<string, ToolRegistryItem> = {
  'translate-files': TRANSLATE_FILES_MANIFEST,
  'file-translator': TRANSLATE_FILES_MANIFEST,
  'resume-builder': RESUME_BUILDER_MANIFEST,
  'resume': RESUME_BUILDER_MANIFEST,
  'ats-resume-builder': RESUME_BUILDER_MANIFEST,
  'resume-checker': RESUME_CHECKER_MANIFEST,
  'ats-checker': RESUME_CHECKER_MANIFEST,
  'resume-ats-checker': RESUME_CHECKER_MANIFEST,
  'audio-trimmer': AUDIO_TRIMMER_MANIFEST,
  'audio-converter': AUDIO_CONVERTER_MANIFEST,
  'trim-audio': AUDIO_TRIMMER_MANIFEST,
  'timezone-converter': TIMEZONE_CONVERTER_MANIFEST,
  'timezone': TIMEZONE_CONVERTER_MANIFEST,
  'photo-metadata': PHOTO_METADATA_MANIFEST,
  'photo-metadata-viewer': PHOTO_METADATA_MANIFEST,
  'metadata-remover': PHOTO_METADATA_MANIFEST,
  'exif-remover': PHOTO_METADATA_MANIFEST,
  'passport-photo': PASSPORT_PHOTO_MANIFEST,
  'passport': PASSPORT_PHOTO_MANIFEST,
  'passport-resizer': PASSPORT_PHOTO_MANIFEST,
  'devicestudio': DEVICE_STUDIO_MANIFEST,
  'device-studio': DEVICE_STUDIO_MANIFEST,
  'background-remover': BACKGROUND_REMOVER_MANIFEST,
  'remove-bg': BACKGROUND_REMOVER_MANIFEST,
  'watermark-remover': WATERMARK_REMOVER_MANIFEST,
  'watermark': WATERMARK_REMOVER_MANIFEST,
  'pdf-merge': PDF_MERGE_MANIFEST,
  'pdf-split': PDF_SPLIT_MANIFEST,
  'pdf-compress': PDF_COMPRESS_MANIFEST,
  'pdf-organize': PDF_ORGANIZE_MANIFEST,
  'organize-pdf': PDF_ORGANIZE_MANIFEST,
  'pdf-crop': PDF_CROP_MANIFEST,
  'crop-pdf': PDF_CROP_MANIFEST,
  'colorstudio': COLOR_STUDIO_MANIFEST,
  'color-studio': COLOR_STUDIO_MANIFEST,
  'file-converter': CONVERTER_MANIFEST,
  'converter': CONVERTER_MANIFEST,
  'document-converter': CONVERTER_MANIFEST,
  'image-converter': IMAGE_CONVERTER_MANIFEST,
  'img-converter': IMAGE_CONVERTER_MANIFEST,
  'clipboard': CLIPBOARD_MANIFEST,
  'qr': QR_MANIFEST,
  'qr-generator': QR_MANIFEST,
  'barcode': BARCODE_MANIFEST,
  'barcode-generator': BARCODE_MANIFEST,
  'datalens': DATALENS_MANIFEST,
  'json-formatter': DATALENS_MANIFEST,
  'temp-email': TEMP_EMAIL_MANIFEST,
  'temp-mail': TEMP_EMAIL_MANIFEST,
  'image-compressor': IMAGE_COMPRESSOR_MANIFEST,
  'imagecompressor': IMAGE_COMPRESSOR_MANIFEST,
  'img-compressor': IMAGE_COMPRESSOR_MANIFEST,
  'url-shortener': URL_SHORTENER_MANIFEST,
  'urlshortener': URL_SHORTENER_MANIFEST,
  'short': URL_SHORTENER_MANIFEST,
  'compiler': COMPILER_MANIFEST,
  'online-compiler': COMPILER_MANIFEST
};

export function getAllTools(): ToolRegistryItem[] {
  const seen = new Set<string>();
  const list: ToolRegistryItem[] = [];
  for (const tool of Object.values(TOOL_REGISTRY)) {
    if (!seen.has(tool.id)) {
      seen.add(tool.id);
      list.push(tool);
    }
  }
  return list.sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

export function getToolsByCategory(category: string, excludeSlug?: string): ToolRegistryItem[] {
  const seen = new Set<string>();
  const list: ToolRegistryItem[] = [];
  for (const tool of Object.values(TOOL_REGISTRY)) {
    if (!seen.has(tool.id) && tool.category.toLowerCase() === category.toLowerCase() && tool.slug !== excludeSlug) {
      seen.add(tool.id);
      list.push(tool);
    }
  }
  return list;
}

export function getToolBySlug(slug: string): ToolRegistryItem | undefined {
  return TOOL_REGISTRY[slug];
}
