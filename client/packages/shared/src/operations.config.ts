// packages/shared/src/operations.config.ts
import { resolveToolConfig, TOOLS_CONFIG } from './tools.config';
import { getToolsHubUrl, SubdomainConfig } from './subdomain.util';
import { tKey } from './i18n/translate.util';

export type OperationStatus = 'ready' | 'planned' | 'needs-feature' | 'drop';

export interface OperationConfig {
  id: string;
  toolSlug: string;
  operationSlug: string;
  status: OperationStatus;
  prefill: Record<string, unknown>;
  title: string;
  h1: string;
  metaDescription: string;
  keywords: readonly string[];
}

export type OperationPathResolution =
  | { kind: 'hub' }
  | { kind: 'operation'; toolSlug: string; operation: OperationConfig }
  | { kind: 'redirect-to-tool'; toolSlug: string; redirectPath: string }
  | { kind: 'tool'; toolSlug: string }
  | { kind: 'not-found' };

/**
 * Valid internal sub-routes owned by specific tools that should never trigger
 * an "unknown operation -> redirect to base tool" fallback.
 */
const KNOWN_TOOL_SUBPATHS: Readonly<Record<string, ReadonlySet<string>>> = {
  'qr-generator': new Set(['view', 'notes']),
  'barcode-generator': new Set(['verify', 'v']),
  'color-studio': new Set([
    'landing',
    'color-picker',
    'picker',
    'image-extractor',
    'extractor',
    'gradient-generator',
    'gradient',
    'contrast-checker',
    'contrast',
    'palette-generator',
    'palette',
    'vision-simulator',
    'simulator',
  ]),
  'device-studio': new Set([
    'landing',
    'webcam',
    'webcam-test',
    'camera',
    'microphone',
    'mic-test',
    'microphone-test',
    'mic',
    'speaker',
    'speaker-test',
    'audio-test',
    'audio',
    'speed',
    'speed-test',
    'ip',
    'ip-checker',
    'ip-lookup',
    'screen',
    'screen-test',
    'screenshare-test',
    'history',
    'reports',
    'diagnostic-history',
  ]),
  'audio-trimmer': new Set(['audio-converter', 'input', 'output', 'trim', 'convert']),
  'audio-converter': new Set(['audio-trimmer', 'input', 'output', 'trim', 'convert']),
  'file-converter': new Set(['convert']),
  'background-remover': new Set(['upload', 'result']),
  'watermark-remover': new Set(['upload', 'result']),
  'resume-builder': new Set(['templates', 'input', 'output', 'cover-letter', 'start']),
  'resume-checker': new Set(['analyze', 'report', 'position', 'template', 'ready']),
};

/**
 * Single source of truth for Acklet Operation Pages (`/<tool-slug>/<operation-slug>`).
 * Only entries with `status: 'ready'` are routed, prerendered, matched for direct
 * keyword navigation, and included in sitemap.xml.
 *
 * Rules enforced by unit tests:
 * - Browser titles and H1s contain ONLY the operation and tool name (never "Acklet").
 * - English-only keywords.
 * - Unique `(toolSlug, operationSlug)`, `title`, `h1`, and `metaDescription`.
 */
export const OPERATIONS_CONFIG: readonly OperationConfig[] = [
  // =========================================================================
  // BATCH 1 (READY): Image Compressor (11)
  // =========================================================================
  {
    id: 'ic-10kb',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-image-to-10-kb',
    status: 'ready',
    prefill: {
      mode: 'custom',
      targetFileSize: { enabled: true, targetValue: 10, targetUnit: 'KB' },
    },
    title: 'operations.image-compressor.compress-image-to-10-kb.title',
    h1: 'operations.image-compressor.compress-image-to-10-kb.h1',
    metaDescription: 'operations.image-compressor.compress-image-to-10-kb.metaDescription',
    keywords: ['compress image to 10kb', 'compress image to 10 kb', 'reduce image under 10 kb', '10kb photo compressor', 'shrink jpg to 10kb'],
  },
  {
    id: 'ic-20kb',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-image-to-20-kb',
    status: 'ready',
    prefill: {
      mode: 'custom',
      targetFileSize: { enabled: true, targetValue: 20, targetUnit: 'KB' },
    },
    title: 'operations.image-compressor.compress-image-to-20-kb.title',
    h1: 'operations.image-compressor.compress-image-to-20-kb.h1',
    metaDescription: 'operations.image-compressor.compress-image-to-20-kb.metaDescription',
    keywords: ['compress image to 20kb', 'compress image to 20 kb', 'reduce photo 20 kb', '20kb image size reducer', 'compress jpg 20kb'],
  },
  {
    id: 'ic-50kb',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-image-to-50-kb',
    status: 'ready',
    prefill: {
      mode: 'custom',
      targetFileSize: { enabled: true, targetValue: 50, targetUnit: 'KB' },
    },
    title: 'operations.image-compressor.compress-image-to-50-kb.title',
    h1: 'operations.image-compressor.compress-image-to-50-kb.h1',
    metaDescription: 'operations.image-compressor.compress-image-to-50-kb.metaDescription',
    keywords: ['compress image to 50kb', 'compress image to 50 kb', 'resize image 50 kb', '50kb photo compressor', 'reduce jpg under 50kb'],
  },
  {
    id: 'ic-100kb',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-image-to-100-kb',
    status: 'ready',
    prefill: {
      mode: 'custom',
      targetFileSize: { enabled: true, targetValue: 100, targetUnit: 'KB' },
      developerPreset: 'under-100kb',
    },
    title: 'operations.image-compressor.compress-image-to-100-kb.title',
    h1: 'operations.image-compressor.compress-image-to-100-kb.h1',
    metaDescription: 'operations.image-compressor.compress-image-to-100-kb.metaDescription',
    keywords: ['compress image to 100kb', 'compress image to 100 kb', 'under 100 kb image', 'reduce photo 100kb', 'web image under 100kb'],
  },
  {
    id: 'ic-200kb',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-image-to-200-kb',
    status: 'ready',
    prefill: {
      mode: 'custom',
      targetFileSize: { enabled: true, targetValue: 200, targetUnit: 'KB' },
    },
    title: 'operations.image-compressor.compress-image-to-200-kb.title',
    h1: 'operations.image-compressor.compress-image-to-200-kb.h1',
    metaDescription: 'operations.image-compressor.compress-image-to-200-kb.metaDescription',
    keywords: ['compress image to 200kb', 'compress image to 200 kb', 'reduce image under 200 kb', '200kb photo compressor', 'jpg 200kb'],
  },
  {
    id: 'ic-500kb',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-image-to-500-kb',
    status: 'ready',
    prefill: {
      mode: 'custom',
      targetFileSize: { enabled: true, targetValue: 500, targetUnit: 'KB' },
    },
    title: 'operations.image-compressor.compress-image-to-500-kb.title',
    h1: 'operations.image-compressor.compress-image-to-500-kb.h1',
    metaDescription: 'operations.image-compressor.compress-image-to-500-kb.metaDescription',
    keywords: ['compress image to 500kb', 'compress image to 500 kb', 'reduce photo under 500 kb', '500kb image reducer'],
  },
  {
    id: 'ic-1mb',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-image-to-1-mb',
    status: 'ready',
    prefill: {
      mode: 'custom',
      targetFileSize: { enabled: true, targetValue: 1, targetUnit: 'MB' },
    },
    title: 'operations.image-compressor.compress-image-to-1-mb.title',
    h1: 'operations.image-compressor.compress-image-to-1-mb.h1',
    metaDescription: 'operations.image-compressor.compress-image-to-1-mb.metaDescription',
    keywords: ['compress image to 1mb', 'compress image to 1 mb', 'reduce image under 1 mb', 'shrink photo 1mb'],
  },
  {
    id: 'ic-jpg',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-jpg',
    status: 'ready',
    prefill: {
      mode: 'custom',
      outputFormat: 'jpeg',
      quality: 80,
    },
    title: 'operations.image-compressor.compress-jpg.title',
    h1: 'operations.image-compressor.compress-jpg.h1',
    metaDescription: 'operations.image-compressor.compress-jpg.metaDescription',
    keywords: ['compress jpg', 'compress jpeg', 'reduce jpg file size', 'jpg optimizer'],
  },
  {
    id: 'ic-png',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-png',
    status: 'ready',
    prefill: {
      mode: 'custom',
      outputFormat: 'png',
      quality: 85,
    },
    title: 'operations.image-compressor.compress-png.title',
    h1: 'operations.image-compressor.compress-png.h1',
    metaDescription: 'operations.image-compressor.compress-png.metaDescription',
    keywords: ['compress png', 'reduce png size', 'png optimizer', 'lossless png compressor'],
  },
  {
    id: 'ic-webp',
    toolSlug: 'image-compressor',
    operationSlug: 'compress-webp',
    status: 'ready',
    prefill: {
      mode: 'custom',
      outputFormat: 'webp',
      quality: 80,
    },
    title: 'operations.image-compressor.compress-webp.title',
    h1: 'operations.image-compressor.compress-webp.h1',
    metaDescription: 'operations.image-compressor.compress-webp.metaDescription',
    keywords: ['compress webp', 'webp optimizer', 'reduce webp size'],
  },
  {
    id: 'ic-reduce-50',
    toolSlug: 'image-compressor',
    operationSlug: 'reduce-image-50-percent',
    status: 'ready',
    prefill: {
      mode: 'smart',
      developerPreset: 'reduce-50',
    },
    title: 'operations.image-compressor.reduce-image-50-percent.title',
    h1: 'operations.image-compressor.reduce-image-50-percent.h1',
    metaDescription: 'operations.image-compressor.reduce-image-50-percent.metaDescription',
    keywords: ['reduce image size 50%', 'compress image 50 percent', 'half image file size'],
  },

  // =========================================================================
  // BATCH 1 (READY): Image Converter (14)
  // =========================================================================
  {
    id: 'iconv-png-jpg',
    toolSlug: 'image-converter',
    operationSlug: 'png-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'png', targetFormat: 'jpg' },
    title: 'operations.image-converter.png-to-jpg.title',
    h1: 'operations.image-converter.png-to-jpg.h1',
    metaDescription: 'operations.image-converter.png-to-jpg.metaDescription',
    keywords: ['png to jpg', 'convert png to jpg', 'convert png to jpeg', 'png into jpg'],
  },
  {
    id: 'iconv-jpg-png',
    toolSlug: 'image-converter',
    operationSlug: 'jpg-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'jpg', targetFormat: 'png' },
    title: 'operations.image-converter.jpg-to-png.title',
    h1: 'operations.image-converter.jpg-to-png.h1',
    metaDescription: 'operations.image-converter.jpg-to-png.metaDescription',
    keywords: ['jpg to png', 'jpeg to png', 'convert jpg to png'],
  },
  {
    id: 'iconv-jpg-webp',
    toolSlug: 'image-converter',
    operationSlug: 'jpg-to-webp',
    status: 'ready',
    prefill: { sourceFormat: 'jpg', targetFormat: 'webp' },
    title: 'operations.image-converter.jpg-to-webp.title',
    h1: 'operations.image-converter.jpg-to-webp.h1',
    metaDescription: 'operations.image-converter.jpg-to-webp.metaDescription',
    keywords: ['jpg to webp', 'jpeg to webp', 'convert jpg to webp'],
  },
  {
    id: 'iconv-png-webp',
    toolSlug: 'image-converter',
    operationSlug: 'png-to-webp',
    status: 'ready',
    prefill: { sourceFormat: 'png', targetFormat: 'webp' },
    title: 'operations.image-converter.png-to-webp.title',
    h1: 'operations.image-converter.png-to-webp.h1',
    metaDescription: 'operations.image-converter.png-to-webp.metaDescription',
    keywords: ['png to webp', 'convert png to webp', 'transparent webp'],
  },
  {
    id: 'iconv-webp-png',
    toolSlug: 'image-converter',
    operationSlug: 'webp-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'webp', targetFormat: 'png' },
    title: 'operations.image-converter.webp-to-png.title',
    h1: 'operations.image-converter.webp-to-png.h1',
    metaDescription: 'operations.image-converter.webp-to-png.metaDescription',
    keywords: ['webp to png', 'convert webp to png', 'change webp to png'],
  },
  {
    id: 'iconv-webp-jpg',
    toolSlug: 'image-converter',
    operationSlug: 'webp-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'webp', targetFormat: 'jpg' },
    title: 'operations.image-converter.webp-to-jpg.title',
    h1: 'operations.image-converter.webp-to-jpg.h1',
    metaDescription: 'operations.image-converter.webp-to-jpg.metaDescription',
    keywords: ['webp to jpg', 'webp to jpeg', 'convert webp to jpg'],
  },
  {
    id: 'iconv-heic-jpg',
    toolSlug: 'image-converter',
    operationSlug: 'heic-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'heic', targetFormat: 'jpg' },
    title: 'operations.image-converter.heic-to-jpg.title',
    h1: 'operations.image-converter.heic-to-jpg.h1',
    metaDescription: 'operations.image-converter.heic-to-jpg.metaDescription',
    keywords: ['heic to jpg', 'heic to jpeg', 'iphone photo to jpg', 'convert heic'],
  },
  {
    id: 'iconv-heic-png',
    toolSlug: 'image-converter',
    operationSlug: 'heic-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'heic', targetFormat: 'png' },
    title: 'operations.image-converter.heic-to-png.title',
    h1: 'operations.image-converter.heic-to-png.h1',
    metaDescription: 'operations.image-converter.heic-to-png.metaDescription',
    keywords: ['heic to png', 'heif to png', 'convert heic to png'],
  },
  {
    id: 'iconv-avif-png',
    toolSlug: 'image-converter',
    operationSlug: 'avif-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'avif', targetFormat: 'png' },
    title: 'operations.image-converter.avif-to-png.title',
    h1: 'operations.image-converter.avif-to-png.h1',
    metaDescription: 'operations.image-converter.avif-to-png.metaDescription',
    keywords: ['avif to png', 'convert avif to png'],
  },
  {
    id: 'iconv-avif-jpg',
    toolSlug: 'image-converter',
    operationSlug: 'avif-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'avif', targetFormat: 'jpg' },
    title: 'operations.image-converter.avif-to-jpg.title',
    h1: 'operations.image-converter.avif-to-jpg.h1',
    metaDescription: 'operations.image-converter.avif-to-jpg.metaDescription',
    keywords: ['avif to jpg', 'avif to jpeg', 'convert avif to jpg'],
  },
  {
    id: 'iconv-svg-png',
    toolSlug: 'image-converter',
    operationSlug: 'svg-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'svg', targetFormat: 'png' },
    title: 'operations.image-converter.svg-to-png.title',
    h1: 'operations.image-converter.svg-to-png.h1',
    metaDescription: 'operations.image-converter.svg-to-png.metaDescription',
    keywords: ['svg to png', 'convert svg to png', 'rasterize svg'],
  },
  {
    id: 'iconv-png-ico',
    toolSlug: 'image-converter',
    operationSlug: 'png-to-ico',
    status: 'ready',
    prefill: { sourceFormat: 'png', targetFormat: 'ico' },
    title: 'operations.image-converter.png-to-ico.title',
    h1: 'operations.image-converter.png-to-ico.h1',
    metaDescription: 'operations.image-converter.png-to-ico.metaDescription',
    keywords: ['png to ico', 'favicon converter', 'convert png to icon'],
  },
  {
    id: 'iconv-jpg-pdf',
    toolSlug: 'image-converter',
    operationSlug: 'jpg-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'jpg', targetFormat: 'pdf' },
    title: 'operations.image-converter.jpg-to-pdf.title',
    h1: 'operations.image-converter.jpg-to-pdf.h1',
    metaDescription: 'operations.image-converter.jpg-to-pdf.metaDescription',
    keywords: ['jpg to pdf', 'jpeg to pdf', 'image to pdf'],
  },
  {
    id: 'iconv-png-pdf',
    toolSlug: 'image-converter',
    operationSlug: 'png-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'png', targetFormat: 'pdf' },
    title: 'operations.image-converter.png-to-pdf.title',
    h1: 'operations.image-converter.png-to-pdf.h1',
    metaDescription: 'operations.image-converter.png-to-pdf.metaDescription',
    keywords: ['png to pdf', 'convert png to pdf'],
  },

  // =========================================================================
  // BATCH 1 (READY): File Converter (15)
  // =========================================================================
  {
    id: 'fc-pdf-word',
    toolSlug: 'file-converter',
    operationSlug: 'pdf-to-word',
    status: 'ready',
    prefill: { sourceFormat: 'pdf', targetFormat: 'docx' },
    title: 'operations.file-converter.pdf-to-word.title',
    h1: 'operations.file-converter.pdf-to-word.h1',
    metaDescription: 'operations.file-converter.pdf-to-word.metaDescription',
    keywords: ['pdf to word', 'pdf to docx', 'convert pdf to editable word'],
  },
  {
    id: 'fc-word-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'word-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'docx', targetFormat: 'pdf' },
    title: 'operations.file-converter.word-to-pdf.title',
    h1: 'operations.file-converter.word-to-pdf.h1',
    metaDescription: 'operations.file-converter.word-to-pdf.metaDescription',
    keywords: ['word to pdf', 'docx to pdf', 'doc to pdf'],
  },
  {
    id: 'fc-pdf-jpg',
    toolSlug: 'file-converter',
    operationSlug: 'pdf-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'pdf', targetFormat: 'jpg' },
    title: 'operations.file-converter.pdf-to-jpg.title',
    h1: 'operations.file-converter.pdf-to-jpg.h1',
    metaDescription: 'operations.file-converter.pdf-to-jpg.metaDescription',
    keywords: ['pdf to jpg', 'pdf to image', 'convert pdf to jpeg'],
  },
  {
    id: 'fc-excel-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'excel-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'xlsx', targetFormat: 'pdf' },
    title: 'operations.file-converter.excel-to-pdf.title',
    h1: 'operations.file-converter.excel-to-pdf.h1',
    metaDescription: 'operations.file-converter.excel-to-pdf.metaDescription',
    keywords: ['excel to pdf', 'xlsx to pdf', 'spreadsheet to pdf'],
  },
  {
    id: 'fc-excel-csv',
    toolSlug: 'file-converter',
    operationSlug: 'excel-to-csv',
    status: 'ready',
    prefill: { sourceFormat: 'xlsx', targetFormat: 'csv' },
    title: 'operations.file-converter.excel-to-csv.title',
    h1: 'operations.file-converter.excel-to-csv.h1',
    metaDescription: 'operations.file-converter.excel-to-csv.metaDescription',
    keywords: ['excel to csv', 'xlsx to csv', 'convert spreadsheet to csv'],
  },
  {
    id: 'fc-csv-excel',
    toolSlug: 'file-converter',
    operationSlug: 'csv-to-excel',
    status: 'ready',
    prefill: { sourceFormat: 'csv', targetFormat: 'xlsx' },
    title: 'operations.file-converter.csv-to-excel.title',
    h1: 'operations.file-converter.csv-to-excel.h1',
    metaDescription: 'operations.file-converter.csv-to-excel.metaDescription',
    keywords: ['csv to excel', 'csv to xlsx', 'convert csv to excel'],
  },
  {
    id: 'fc-ppt-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'powerpoint-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'pptx', targetFormat: 'pdf' },
    title: 'operations.file-converter.powerpoint-to-pdf.title',
    h1: 'operations.file-converter.powerpoint-to-pdf.h1',
    metaDescription: 'operations.file-converter.powerpoint-to-pdf.metaDescription',
    keywords: ['powerpoint to pdf', 'pptx to pdf', 'slides to pdf'],
  },
  {
    id: 'fc-pdf-excel',
    toolSlug: 'file-converter',
    operationSlug: 'pdf-to-excel',
    status: 'ready',
    prefill: { sourceFormat: 'pdf', targetFormat: 'xlsx' },
    title: 'operations.file-converter.pdf-to-excel.title',
    h1: 'operations.file-converter.pdf-to-excel.h1',
    metaDescription: 'operations.file-converter.pdf-to-excel.metaDescription',
    keywords: ['pdf to excel', 'pdf to xlsx', 'extract pdf table to excel'],
  },
  {
    id: 'fc-pdf-ppt',
    toolSlug: 'file-converter',
    operationSlug: 'pdf-to-powerpoint',
    status: 'ready',
    prefill: { sourceFormat: 'pdf', targetFormat: 'pptx' },
    title: 'operations.file-converter.pdf-to-powerpoint.title',
    h1: 'operations.file-converter.pdf-to-powerpoint.h1',
    metaDescription: 'operations.file-converter.pdf-to-powerpoint.metaDescription',
    keywords: ['pdf to powerpoint', 'pdf to pptx', 'pdf to slides'],
  },
  {
    id: 'fc-md-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'markdown-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'md', targetFormat: 'pdf' },
    title: 'operations.file-converter.markdown-to-pdf.title',
    h1: 'operations.file-converter.markdown-to-pdf.h1',
    metaDescription: 'operations.file-converter.markdown-to-pdf.metaDescription',
    keywords: ['markdown to pdf', 'md to pdf', 'convert markdown'],
  },
  {
    id: 'fc-html-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'html-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'html', targetFormat: 'pdf' },
    title: 'operations.file-converter.html-to-pdf.title',
    h1: 'operations.file-converter.html-to-pdf.h1',
    metaDescription: 'operations.file-converter.html-to-pdf.metaDescription',
    keywords: ['html to pdf', 'webpage file to pdf'],
  },
  {
    id: 'fc-epub-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'epub-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'epub', targetFormat: 'pdf' },
    title: 'operations.file-converter.epub-to-pdf.title',
    h1: 'operations.file-converter.epub-to-pdf.h1',
    metaDescription: 'operations.file-converter.epub-to-pdf.metaDescription',
    keywords: ['epub to pdf', 'ebook to pdf', 'convert epub'],
  },
  {
    id: 'fc-srt-vtt',
    toolSlug: 'file-converter',
    operationSlug: 'srt-to-vtt',
    status: 'ready',
    prefill: { sourceFormat: 'srt', targetFormat: 'vtt' },
    title: 'operations.file-converter.srt-to-vtt.title',
    h1: 'operations.file-converter.srt-to-vtt.h1',
    metaDescription: 'operations.file-converter.srt-to-vtt.metaDescription',
    keywords: ['srt to vtt', 'subtitle converter', 'convert captions'],
  },
  {
    id: 'fc-vcf-csv',
    toolSlug: 'file-converter',
    operationSlug: 'vcard-to-csv',
    status: 'ready',
    prefill: { sourceFormat: 'vcf', targetFormat: 'csv' },
    title: 'operations.file-converter.vcard-to-csv.title',
    h1: 'operations.file-converter.vcard-to-csv.h1',
    metaDescription: 'operations.file-converter.vcard-to-csv.metaDescription',
    keywords: ['vcf to csv', 'vcard to csv', 'export contacts csv'],
  },
  {
    id: 'fc-gpx-geojson',
    toolSlug: 'file-converter',
    operationSlug: 'gpx-to-geojson',
    status: 'ready',
    prefill: { sourceFormat: 'gpx', targetFormat: 'geojson' },
    title: 'operations.file-converter.gpx-to-geojson.title',
    h1: 'operations.file-converter.gpx-to-geojson.h1',
    metaDescription: 'operations.file-converter.gpx-to-geojson.metaDescription',
    keywords: ['gpx to geojson', 'kml to geojson', 'gps track converter'],
  },

  // =========================================================================
  // BATCH 1 (READY): Passport & ID Photo Resizer (12)
  // =========================================================================
  {
    id: 'pp-india-passport',
    toolSlug: 'passport-photo',
    operationSlug: 'india-passport-photo',
    status: 'ready',
    prefill: { presetId: 'india-passport' },
    title: 'operations.passport-photo.india-passport-photo.title',
    h1: 'operations.passport-photo.india-passport-photo.h1',
    metaDescription: 'operations.passport-photo.india-passport-photo.metaDescription',
    keywords: ['india passport photo', 'passport seva photo size', '35x35mm passport photo'],
  },
  {
    id: 'pp-india-oci',
    toolSlug: 'passport-photo',
    operationSlug: 'india-oci-visa-photo',
    status: 'ready',
    prefill: { presetId: 'india-oci-visa' },
    title: 'operations.passport-photo.india-oci-visa-photo.title',
    h1: 'operations.passport-photo.india-oci-visa-photo.h1',
    metaDescription: 'operations.passport-photo.india-oci-visa-photo.metaDescription',
    keywords: ['india oci photo', 'india e-visa photo', '2x2 inch indian visa photo'],
  },
  {
    id: 'pp-india-pan',
    toolSlug: 'passport-photo',
    operationSlug: 'india-pan-card-photo',
    status: 'ready',
    prefill: { presetId: 'india-pan-form' },
    title: 'operations.passport-photo.india-pan-card-photo.title',
    h1: 'operations.passport-photo.india-pan-card-photo.h1',
    metaDescription: 'operations.passport-photo.india-pan-card-photo.metaDescription',
    keywords: ['pan card photo resize', 'nsdl pan photo 50kb', '25x35mm photo size'],
  },
  {
    id: 'pp-india-upsc',
    toolSlug: 'passport-photo',
    operationSlug: 'upsc-ssc-neet-photo',
    status: 'ready',
    prefill: { presetId: 'india-upsc-ssc' },
    title: 'operations.passport-photo.upsc-ssc-neet-photo.title',
    h1: 'operations.passport-photo.upsc-ssc-neet-photo.h1',
    metaDescription: 'operations.passport-photo.upsc-ssc-neet-photo.metaDescription',
    keywords: ['upsc photo size', 'ssc photo resizer', 'neet photo under 50kb', 'jee photo maker'],
  },
  {
    id: 'pp-india-signature',
    toolSlug: 'passport-photo',
    operationSlug: 'india-signature-resizer',
    status: 'ready',
    prefill: { presetId: 'india-signature' },
    title: 'operations.passport-photo.india-signature-resizer.title',
    h1: 'operations.passport-photo.india-signature-resizer.h1',
    metaDescription: 'operations.passport-photo.india-signature-resizer.metaDescription',
    keywords: ['resize signature for pan', 'signature strip 30kb', 'exam form signature size'],
  },
  {
    id: 'pp-us-passport',
    toolSlug: 'passport-photo',
    operationSlug: 'us-passport-photo',
    status: 'ready',
    prefill: { presetId: 'us-passport' },
    title: 'operations.passport-photo.us-passport-photo.title',
    h1: 'operations.passport-photo.us-passport-photo.h1',
    metaDescription: 'operations.passport-photo.us-passport-photo.metaDescription',
    keywords: ['us passport photo', 'ds-160 photo maker', '2x2 us visa photo'],
  },
  {
    id: 'pp-us-dv',
    toolSlug: 'passport-photo',
    operationSlug: 'us-dv-lottery-photo',
    status: 'ready',
    prefill: { presetId: 'us-dv-lottery' },
    title: 'operations.passport-photo.us-dv-lottery-photo.title',
    h1: 'operations.passport-photo.us-dv-lottery-photo.h1',
    metaDescription: 'operations.passport-photo.us-dv-lottery-photo.metaDescription',
    keywords: ['dv lottery photo', 'green card photo 600x600', 'diversity visa photo'],
  },
  {
    id: 'pp-uk-passport',
    toolSlug: 'passport-photo',
    operationSlug: 'uk-passport-photo',
    status: 'ready',
    prefill: { presetId: 'uk-passport' },
    title: 'operations.passport-photo.uk-passport-photo.title',
    h1: 'operations.passport-photo.uk-passport-photo.h1',
    metaDescription: 'operations.passport-photo.uk-passport-photo.metaDescription',
    keywords: ['uk passport photo', 'british passport photo size'],
  },
  {
    id: 'pp-schengen',
    toolSlug: 'passport-photo',
    operationSlug: 'schengen-visa-photo',
    status: 'ready',
    prefill: { presetId: 'schengen-visa' },
    title: 'operations.passport-photo.schengen-visa-photo.title',
    h1: 'operations.passport-photo.schengen-visa-photo.h1',
    metaDescription: 'operations.passport-photo.schengen-visa-photo.metaDescription',
    keywords: ['schengen visa photo', 'europe visa photo 35x45mm'],
  },
  {
    id: 'pp-canada',
    toolSlug: 'passport-photo',
    operationSlug: 'canada-passport-photo',
    status: 'ready',
    prefill: { presetId: 'canada-passport' },
    title: 'operations.passport-photo.canada-passport-photo.title',
    h1: 'operations.passport-photo.canada-passport-photo.h1',
    metaDescription: 'operations.passport-photo.canada-passport-photo.metaDescription',
    keywords: ['canada passport photo', 'canadian visa photo size'],
  },
  {
    id: 'pp-australia',
    toolSlug: 'passport-photo',
    operationSlug: 'australia-passport-photo',
    status: 'ready',
    prefill: { presetId: 'australia-passport' },
    title: 'operations.passport-photo.australia-passport-photo.title',
    h1: 'operations.passport-photo.australia-passport-photo.h1',
    metaDescription: 'operations.passport-photo.australia-passport-photo.metaDescription',
    keywords: ['australia passport photo', 'australian visa photo'],
  },
  {
    id: 'pp-uae',
    toolSlug: 'passport-photo',
    operationSlug: 'uae-visa-photo',
    status: 'ready',
    prefill: { presetId: 'uae-visa' },
    title: 'operations.passport-photo.uae-visa-photo.title',
    h1: 'operations.passport-photo.uae-visa-photo.h1',
    metaDescription: 'operations.passport-photo.uae-visa-photo.metaDescription',
    keywords: ['uae visa photo', 'dubai visa photo size'],
  },

  // =========================================================================
  // BATCH 1 (READY): Photo Metadata Viewer & Remover (3)
  // =========================================================================
  {
    id: 'pm-remove-exif',
    toolSlug: 'photo-metadata',
    operationSlug: 'remove-exif-metadata',
    status: 'ready',
    prefill: { mode: 'all', keepColorProfileAndOrientation: true },
    title: 'operations.photo-metadata.remove-exif-metadata.title',
    h1: 'operations.photo-metadata.remove-exif-metadata.h1',
    metaDescription: 'operations.photo-metadata.remove-exif-metadata.metaDescription',
    keywords: ['remove exif data', 'strip photo metadata', 'delete image metadata', 'clean exif'],
  },
  {
    id: 'pm-remove-gps',
    toolSlug: 'photo-metadata',
    operationSlug: 'remove-gps-location',
    status: 'ready',
    prefill: { mode: 'location-only', keepColorProfileAndOrientation: true, preferredTab: 'overview' },
    title: 'operations.photo-metadata.remove-gps-location.title',
    h1: 'operations.photo-metadata.remove-gps-location.h1',
    metaDescription: 'operations.photo-metadata.remove-gps-location.metaDescription',
    keywords: ['remove gps from photo', 'strip photo location', 'delete geotag exif'],
  },
  {
    id: 'pm-exif-viewer',
    toolSlug: 'photo-metadata',
    operationSlug: 'exif-viewer',
    status: 'ready',
    prefill: { mode: 'all', preferredTab: 'raw' },
    title: 'operations.photo-metadata.exif-viewer.title',
    h1: 'operations.photo-metadata.exif-viewer.h1',
    metaDescription: 'operations.photo-metadata.exif-viewer.metaDescription',
    keywords: ['exif viewer', 'view photo metadata', 'inspect camera exif tags'],
  },

  // =========================================================================
  // BATCH 2 (READY): PDF Merge, PDF Split, PDF Compress, Audio Trimmer, Audio Converter (18)
  // =========================================================================
  {
    id: 'pdf-merge-files',
    toolSlug: 'pdf-merge',
    operationSlug: 'merge-pdf-files',
    status: 'ready',
    prefill: { mergeMode: 'all', orderStrategy: 'keep' },
    title: 'operations.pdf-merge.merge-pdf-files.title',
    h1: 'operations.pdf-merge.merge-pdf-files.h1',
    metaDescription: 'operations.pdf-merge.merge-pdf-files.metaDescription',
    keywords: ['merge pdf', 'merge pdf files', 'combine pdf files', 'join pdfs'],
  },
  {
    id: 'pdf-merge-reorder',
    toolSlug: 'pdf-merge',
    operationSlug: 'reorder-and-merge-pdf',
    status: 'ready',
    prefill: { mergeMode: 'custom', orderStrategy: 'reorder' },
    title: 'operations.pdf-merge.reorder-and-merge-pdf.title',
    h1: 'operations.pdf-merge.reorder-and-merge-pdf.h1',
    metaDescription: 'operations.pdf-merge.reorder-and-merge-pdf.metaDescription',
    keywords: ['reorder merge pdf', 'reorder and merge pdf', 'organize pdf pages before merge'],
  },
  {
    id: 'pdf-split-range',
    toolSlug: 'pdf-split',
    operationSlug: 'extract-pdf-pages',
    status: 'ready',
    prefill: { mode: 'range', range: '1-5' },
    title: 'operations.pdf-split.extract-pdf-pages.title',
    h1: 'operations.pdf-split.extract-pdf-pages.h1',
    metaDescription: 'operations.pdf-split.extract-pdf-pages.metaDescription',
    keywords: ['extract pdf pages', 'extract pages from pdf', 'split pdf page range', 'save selected pdf pages'],
  },
  {
    id: 'pdf-split-every-n',
    toolSlug: 'pdf-split',
    operationSlug: 'split-every-n-pages',
    status: 'ready',
    prefill: { mode: 'every-n', everyN: 10 },
    title: 'operations.pdf-split.split-every-n-pages.title',
    h1: 'operations.pdf-split.split-every-n-pages.h1',
    metaDescription: 'operations.pdf-split.split-every-n-pages.metaDescription',
    keywords: ['split pdf every n pages', 'split pdf in chunks', 'divide large pdf'],
  },
  {
    id: 'pdf-split-each-page',
    toolSlug: 'pdf-split',
    operationSlug: 'split-pdf-each-page',
    status: 'ready',
    prefill: { mode: 'each-page' },
    title: 'operations.pdf-split.split-pdf-each-page.title',
    h1: 'operations.pdf-split.split-pdf-each-page.h1',
    metaDescription: 'operations.pdf-split.split-pdf-each-page.metaDescription',
    keywords: ['split pdf each page', 'split pdf into individual pages', 'separate pdf pages', 'one page per pdf'],
  },
  {
    id: 'pdf-compress-high',
    toolSlug: 'pdf-compress',
    operationSlug: 'compress-pdf-high',
    status: 'ready',
    prefill: { level: 'high' },
    title: 'operations.pdf-compress.compress-pdf-high.title',
    h1: 'operations.pdf-compress.compress-pdf-high.h1',
    metaDescription: 'operations.pdf-compress.compress-pdf-high.metaDescription',
    keywords: ['maximum compress pdf', 'maximum pdf compression', 'smallest pdf size', 'shrink scanned pdf'],
  },
  {
    id: 'pdf-compress-medium',
    toolSlug: 'pdf-compress',
    operationSlug: 'compress-pdf-medium',
    status: 'ready',
    prefill: { level: 'medium' },
    title: 'operations.pdf-compress.compress-pdf-medium.title',
    h1: 'operations.pdf-compress.compress-pdf-medium.h1',
    metaDescription: 'operations.pdf-compress.compress-pdf-medium.metaDescription',
    keywords: ['compress pdf medium', 'balanced pdf compression', 'email size pdf', 'optimize pdf file size'],
  },
  {
    id: 'pdf-compress-low',
    toolSlug: 'pdf-compress',
    operationSlug: 'compress-pdf-low',
    status: 'ready',
    prefill: { level: 'low' },
    title: 'operations.pdf-compress.compress-pdf-low.title',
    h1: 'operations.pdf-compress.compress-pdf-low.h1',
    metaDescription: 'operations.pdf-compress.compress-pdf-low.metaDescription',
    keywords: ['lossless compress pdf', 'keep sharp text pdf', 'light pdf compression'],
  },
  {
    id: 'audio-trim-mp3',
    toolSlug: 'audio-trimmer',
    operationSlug: 'trim-mp3',
    status: 'ready',
    prefill: { format: 'mp3' },
    title: 'operations.audio-trimmer.trim-mp3.title',
    h1: 'operations.audio-trimmer.trim-mp3.h1',
    metaDescription: 'operations.audio-trimmer.trim-mp3.metaDescription',
    keywords: ['trim mp3', 'cut mp3 online', 'mp3 cutter'],
  },
  {
    id: 'audio-trim-iphone-ringtone',
    toolSlug: 'audio-trimmer',
    operationSlug: 'iphone-ringtone-maker',
    status: 'ready',
    prefill: { ringtoneMode: true, ringtonePlatform: 'iphone', format: 'm4r', bitrateKbps: 128 },
    title: 'operations.audio-trimmer.iphone-ringtone-maker.title',
    h1: 'operations.audio-trimmer.iphone-ringtone-maker.h1',
    metaDescription: 'operations.audio-trimmer.iphone-ringtone-maker.metaDescription',
    keywords: ['iphone ringtone maker', 'make 30s iphone m4r ringtone', 'mp3 to m4r ringtone', '30s m4r cutter'],
  },
  {
    id: 'audio-trim-android-ringtone',
    toolSlug: 'audio-trimmer',
    operationSlug: 'android-ringtone-maker',
    status: 'ready',
    prefill: { ringtoneMode: true, ringtonePlatform: 'android', format: 'mp3', bitrateKbps: 128 },
    title: 'operations.audio-trimmer.android-ringtone-maker.title',
    h1: 'operations.audio-trimmer.android-ringtone-maker.h1',
    metaDescription: 'operations.audio-trimmer.android-ringtone-maker.metaDescription',
    keywords: ['android ringtone maker', 'make 30s android mp3 ringtone', '30s mp3 ringtone cutter'],
  },
  {
    id: 'audio-trim-fade',
    toolSlug: 'audio-trimmer',
    operationSlug: 'fade-audio-edges',
    status: 'ready',
    prefill: { fadeIn: true, fadeOut: true },
    title: 'operations.audio-trimmer.fade-audio-edges.title',
    h1: 'operations.audio-trimmer.fade-audio-edges.h1',
    metaDescription: 'operations.audio-trimmer.fade-audio-edges.metaDescription',
    keywords: ['fade in fade out audio', 'trim audio with fade'],
  },
  {
    id: 'audio-conv-mp3',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-mp3',
    status: 'ready',
    prefill: { format: 'mp3', bitrateKbps: 192 },
    title: 'operations.audio-converter.convert-to-mp3.title',
    h1: 'operations.audio-converter.convert-to-mp3.h1',
    metaDescription: 'operations.audio-converter.convert-to-mp3.metaDescription',
    keywords: ['convert to mp3', 'convert audio to mp3', 'wav to mp3', 'flac to mp3', 'm4a to mp3'],
  },
  {
    id: 'audio-conv-wav',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-wav',
    status: 'ready',
    prefill: { format: 'wav', bitDepth: 16, sampleRateHz: 44100 },
    title: 'operations.audio-converter.convert-to-wav.title',
    h1: 'operations.audio-converter.convert-to-wav.h1',
    metaDescription: 'operations.audio-converter.convert-to-wav.metaDescription',
    keywords: ['convert to wav', 'convert audio to wav', 'mp3 to wav', 'lossless wav converter'],
  },
  {
    id: 'audio-conv-flac',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-flac',
    status: 'ready',
    prefill: { format: 'flac', bitDepth: 16, sampleRateHz: 44100 },
    title: 'operations.audio-converter.convert-to-flac.title',
    h1: 'operations.audio-converter.convert-to-flac.h1',
    metaDescription: 'operations.audio-converter.convert-to-flac.metaDescription',
    keywords: ['convert to flac', 'convert audio to flac', 'wav to flac', 'lossless audio converter'],
  },
  {
    id: 'audio-conv-m4a',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-m4a',
    status: 'ready',
    prefill: { format: 'm4a', bitrateKbps: 192 },
    title: 'operations.audio-converter.convert-to-m4a.title',
    h1: 'operations.audio-converter.convert-to-m4a.h1',
    metaDescription: 'operations.audio-converter.convert-to-m4a.metaDescription',
    keywords: ['convert to m4a', 'mp3 to m4a', 'wav to m4a', 'aac converter'],
  },
  {
    id: 'audio-conv-ogg',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-ogg',
    status: 'ready',
    prefill: { format: 'ogg', bitrateKbps: 192 },
    title: 'operations.audio-converter.convert-to-ogg.title',
    h1: 'operations.audio-converter.convert-to-ogg.h1',
    metaDescription: 'operations.audio-converter.convert-to-ogg.metaDescription',
    keywords: ['convert to ogg', 'mp3 to ogg', 'vorbis audio converter'],
  },
  {
    id: 'audio-conv-opus',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-opus',
    status: 'ready',
    prefill: { format: 'opus', bitrateKbps: 192 },
    title: 'operations.audio-converter.convert-to-opus.title',
    h1: 'operations.audio-converter.convert-to-opus.h1',
    metaDescription: 'operations.audio-converter.convert-to-opus.metaDescription',
    keywords: ['convert to opus', 'mp3 to opus', 'opus converter'],
  },

  // =========================================================================
  // BATCH 3 (READY): DataLens, Watermark Remover, QR Generator, Barcode Generator, URL Shortener (30)
  // =========================================================================
  {
    id: 'dl-json-formatter',
    toolSlug: 'datalens',
    operationSlug: 'json-formatter',
    status: 'ready',
    prefill: { activeFormat: 'json', operation: 'format' },
    title: 'operations.datalens.json-formatter.title',
    h1: 'operations.datalens.json-formatter.h1',
    metaDescription: 'operations.datalens.json-formatter.metaDescription',
    keywords: ['json formatter', 'format json', 'beautify json', 'pretty print json'],
  },
  {
    id: 'dl-json-minifier',
    toolSlug: 'datalens',
    operationSlug: 'json-minifier',
    status: 'ready',
    prefill: { activeFormat: 'json', operation: 'minify' },
    title: 'operations.datalens.json-minifier.title',
    h1: 'operations.datalens.json-minifier.h1',
    metaDescription: 'operations.datalens.json-minifier.metaDescription',
    keywords: ['json minifier', 'minify json', 'compact json'],
  },
  {
    id: 'dl-json-validator',
    toolSlug: 'datalens',
    operationSlug: 'json-validator',
    status: 'ready',
    prefill: { activeFormat: 'json', operation: 'validate' },
    title: 'operations.datalens.json-validator.title',
    h1: 'operations.datalens.json-validator.h1',
    metaDescription: 'operations.datalens.json-validator.metaDescription',
    keywords: ['json validator', 'validate json', 'json lint', 'check valid json'],
  },
  {
    id: 'dl-yaml-formatter',
    toolSlug: 'datalens',
    operationSlug: 'yaml-formatter',
    status: 'ready',
    prefill: { activeFormat: 'yaml', operation: 'format' },
    title: 'operations.datalens.yaml-formatter.title',
    h1: 'operations.datalens.yaml-formatter.h1',
    metaDescription: 'operations.datalens.yaml-formatter.metaDescription',
    keywords: ['yaml formatter', 'format yaml', 'yaml validator', 'beautify yaml'],
  },
  {
    id: 'dl-xml-formatter',
    toolSlug: 'datalens',
    operationSlug: 'xml-formatter',
    status: 'ready',
    prefill: { activeFormat: 'xml', operation: 'format' },
    title: 'operations.datalens.xml-formatter.title',
    h1: 'operations.datalens.xml-formatter.h1',
    metaDescription: 'operations.datalens.xml-formatter.metaDescription',
    keywords: ['xml formatter', 'format xml', 'xml viewer', 'minify xml'],
  },
  {
    id: 'dl-json-yaml',
    toolSlug: 'datalens',
    operationSlug: 'json-to-yaml',
    status: 'ready',
    prefill: { activeFormat: 'json', convertTo: 'yaml' },
    title: 'operations.datalens.json-to-yaml.title',
    h1: 'operations.datalens.json-to-yaml.h1',
    metaDescription: 'operations.datalens.json-to-yaml.metaDescription',
    keywords: ['json to yaml', 'convert json to yaml'],
  },
  {
    id: 'dl-json-csv',
    toolSlug: 'datalens',
    operationSlug: 'json-to-csv',
    status: 'ready',
    prefill: { activeFormat: 'json', convertTo: 'csv' },
    title: 'operations.datalens.json-to-csv.title',
    h1: 'operations.datalens.json-to-csv.h1',
    metaDescription: 'operations.datalens.json-to-csv.metaDescription',
    keywords: ['json to csv', 'convert json array to csv', 'convert json to csv'],
  },
  {
    id: 'dl-json-xml',
    toolSlug: 'datalens',
    operationSlug: 'json-to-xml',
    status: 'ready',
    prefill: { activeFormat: 'json', convertTo: 'xml' },
    title: 'operations.datalens.json-to-xml.title',
    h1: 'operations.datalens.json-to-xml.h1',
    metaDescription: 'operations.datalens.json-to-xml.metaDescription',
    keywords: ['json to xml', 'convert json to xml'],
  },
  {
    id: 'dl-json-diff',
    toolSlug: 'datalens',
    operationSlug: 'json-diff',
    status: 'ready',
    prefill: { activeFormat: 'json', inspectorTab: 'diff' },
    title: 'operations.datalens.json-diff.title',
    h1: 'operations.datalens.json-diff.h1',
    metaDescription: 'operations.datalens.json-diff.metaDescription',
    keywords: ['json diff', 'compare json files', 'json compare'],
  },
  {
    id: 'wm-remove-text',
    toolSlug: 'watermark-remover',
    operationSlug: 'remove-text-watermark',
    status: 'ready',
    prefill: { sensitivity: 'high', mode: 'detail-preservation' },
    title: 'operations.watermark-remover.remove-text-watermark.title',
    h1: 'operations.watermark-remover.remove-text-watermark.h1',
    metaDescription: 'operations.watermark-remover.remove-text-watermark.metaDescription',
    keywords: ['remove text watermark', 'erase timestamp from photo', 'clean image text'],
  },
  {
    id: 'wm-remove-logo',
    toolSlug: 'watermark-remover',
    operationSlug: 'remove-logo-watermark',
    status: 'ready',
    prefill: { sensitivity: 'medium', mode: 'high-quality' },
    title: 'operations.watermark-remover.remove-logo-watermark.title',
    h1: 'operations.watermark-remover.remove-logo-watermark.h1',
    metaDescription: 'operations.watermark-remover.remove-logo-watermark.metaDescription',
    keywords: ['remove logo watermark', 'erase stamp from image', 'photo object remover'],
  },
  {
    id: 'qr-wifi',
    toolSlug: 'qr-generator',
    operationSlug: 'wifi-qr-code',
    status: 'ready',
    prefill: { contentType: 'wifi' },
    title: 'operations.qr-generator.wifi-qr-code.title',
    h1: 'operations.qr-generator.wifi-qr-code.h1',
    metaDescription: 'operations.qr-generator.wifi-qr-code.metaDescription',
    keywords: ['wifi qr code', 'create wifi qr code', 'share wifi qr', 'wireless qr generator'],
  },
  {
    id: 'qr-vcard',
    toolSlug: 'qr-generator',
    operationSlug: 'vcard-qr-code',
    status: 'ready',
    prefill: { contentType: 'vcard' },
    title: 'operations.qr-generator.vcard-qr-code.title',
    h1: 'operations.qr-generator.vcard-qr-code.h1',
    metaDescription: 'operations.qr-generator.vcard-qr-code.metaDescription',
    keywords: ['vcard qr code', 'business card qr', 'contact qr generator'],
  },
  {
    id: 'qr-url',
    toolSlug: 'qr-generator',
    operationSlug: 'url-qr-code',
    status: 'ready',
    prefill: { contentType: 'url' },
    title: 'operations.qr-generator.url-qr-code.title',
    h1: 'operations.qr-generator.url-qr-code.h1',
    metaDescription: 'operations.qr-generator.url-qr-code.metaDescription',
    keywords: ['url qr code', 'link qr code generator', 'website qr'],
  },
  {
    id: 'qr-email',
    toolSlug: 'qr-generator',
    operationSlug: 'email-qr-code',
    status: 'ready',
    prefill: { contentType: 'email' },
    title: 'operations.qr-generator.email-qr-code.title',
    h1: 'operations.qr-generator.email-qr-code.h1',
    metaDescription: 'operations.qr-generator.email-qr-code.metaDescription',
    keywords: ['email qr code', 'mailto qr generator'],
  },
  {
    id: 'qr-sms',
    toolSlug: 'qr-generator',
    operationSlug: 'sms-qr-code',
    status: 'ready',
    prefill: { contentType: 'sms' },
    title: 'operations.qr-generator.sms-qr-code.title',
    h1: 'operations.qr-generator.sms-qr-code.h1',
    metaDescription: 'operations.qr-generator.sms-qr-code.metaDescription',
    keywords: ['sms qr code', 'text message qr generator'],
  },
  {
    id: 'qr-event',
    toolSlug: 'qr-generator',
    operationSlug: 'event-qr-code',
    status: 'ready',
    prefill: { contentType: 'event' },
    title: 'operations.qr-generator.event-qr-code.title',
    h1: 'operations.qr-generator.event-qr-code.h1',
    metaDescription: 'operations.qr-generator.event-qr-code.metaDescription',
    keywords: ['calendar qr code', 'event qr code', 'ical qr generator'],
  },
  {
    id: 'qr-location',
    toolSlug: 'qr-generator',
    operationSlug: 'location-qr-code',
    status: 'ready',
    prefill: { contentType: 'geo' },
    title: 'operations.qr-generator.location-qr-code.title',
    h1: 'operations.qr-generator.location-qr-code.h1',
    metaDescription: 'operations.qr-generator.location-qr-code.metaDescription',
    keywords: ['location qr code', 'gps maps qr generator'],
  },
  {
    id: 'bc-code128',
    toolSlug: 'barcode-generator',
    operationSlug: 'code-128-barcode',
    status: 'ready',
    prefill: { format: 'code128', tab: 'content' },
    title: 'operations.barcode-generator.code-128-barcode.title',
    h1: 'operations.barcode-generator.code-128-barcode.h1',
    metaDescription: 'operations.barcode-generator.code-128-barcode.metaDescription',
    keywords: ['code 128 barcode', 'generate code128', 'shipping label barcode'],
  },
  {
    id: 'bc-ean13',
    toolSlug: 'barcode-generator',
    operationSlug: 'ean-13-barcode',
    status: 'ready',
    prefill: { format: 'ean13', tab: 'content' },
    title: 'operations.barcode-generator.ean-13-barcode.title',
    h1: 'operations.barcode-generator.ean-13-barcode.h1',
    metaDescription: 'operations.barcode-generator.ean-13-barcode.metaDescription',
    keywords: ['ean 13 barcode', 'ean-13 barcode', 'ean13 generator', 'retail product barcode'],
  },
  {
    id: 'bc-upca',
    toolSlug: 'barcode-generator',
    operationSlug: 'upc-a-barcode',
    status: 'ready',
    prefill: { format: 'upca', tab: 'content' },
    title: 'operations.barcode-generator.upc-a-barcode.title',
    h1: 'operations.barcode-generator.upc-a-barcode.h1',
    metaDescription: 'operations.barcode-generator.upc-a-barcode.metaDescription',
    keywords: ['upc a barcode', 'upc-a barcode', 'upca generator', 'product upc barcode'],
  },
  {
    id: 'bc-code39',
    toolSlug: 'barcode-generator',
    operationSlug: 'code-39-barcode',
    status: 'ready',
    prefill: { format: 'code39', tab: 'content' },
    title: 'operations.barcode-generator.code-39-barcode.title',
    h1: 'operations.barcode-generator.code-39-barcode.h1',
    metaDescription: 'operations.barcode-generator.code-39-barcode.metaDescription',
    keywords: ['code 39 barcode', 'code39 generator', 'inventory barcode'],
  },
  {
    id: 'bc-itf14',
    toolSlug: 'barcode-generator',
    operationSlug: 'itf-14-barcode',
    status: 'ready',
    prefill: { format: 'itf14', tab: 'content' },
    title: 'operations.barcode-generator.itf-14-barcode.title',
    h1: 'operations.barcode-generator.itf-14-barcode.h1',
    metaDescription: 'operations.barcode-generator.itf-14-barcode.metaDescription',
    keywords: ['itf 14 barcode', 'itf-14 barcode', 'carton barcode generator', 'gtin 14 barcode'],
  },
  {
    id: 'bc-bulk',
    toolSlug: 'barcode-generator',
    operationSlug: 'bulk-barcode-generator',
    status: 'ready',
    prefill: { tab: 'bulk' },
    title: 'operations.barcode-generator.bulk-barcode-generator.title',
    h1: 'operations.barcode-generator.bulk-barcode-generator.h1',
    metaDescription: 'operations.barcode-generator.bulk-barcode-generator.metaDescription',
    keywords: ['bulk barcode generator', 'batch barcode maker', 'generate multiple barcodes'],
  },
  {
    id: 'bc-temporary',
    toolSlug: 'barcode-generator',
    operationSlug: 'temporary-expiring-barcode',
    status: 'ready',
    prefill: { tab: 'temporary' },
    title: 'operations.barcode-generator.temporary-expiring-barcode.title',
    h1: 'operations.barcode-generator.temporary-expiring-barcode.h1',
    metaDescription: 'operations.barcode-generator.temporary-expiring-barcode.metaDescription',
    keywords: ['temporary barcode', 'expiring barcode', 'one-time scan barcode'],
  },
  {
    id: 'us-custom-alias',
    toolSlug: 'url-shortener',
    operationSlug: 'custom-short-link',
    status: 'ready',
    prefill: { showOptions: true, focusField: 'customAlias' },
    title: 'operations.url-shortener.custom-short-link.title',
    h1: 'operations.url-shortener.custom-short-link.h1',
    metaDescription: 'operations.url-shortener.custom-short-link.metaDescription',
    keywords: ['custom short link', 'custom short url', 'custom link alias', 'branded short link'],
  },
  {
    id: 'us-expiring',
    toolSlug: 'url-shortener',
    operationSlug: 'expiring-short-link',
    status: 'ready',
    prefill: { showOptions: true, focusField: 'expiry' },
    title: 'operations.url-shortener.expiring-short-link.title',
    h1: 'operations.url-shortener.expiring-short-link.h1',
    metaDescription: 'operations.url-shortener.expiring-short-link.metaDescription',
    keywords: ['expiring short link', 'expiring url shortener', 'temporary short link', 'self-destruct link'],
  },
  {
    id: 'us-password',
    toolSlug: 'url-shortener',
    operationSlug: 'password-protected-link',
    status: 'ready',
    prefill: { showOptions: true, focusField: 'password' },
    title: 'operations.url-shortener.password-protected-link.title',
    h1: 'operations.url-shortener.password-protected-link.h1',
    metaDescription: 'operations.url-shortener.password-protected-link.metaDescription',
    keywords: ['password protected short link', 'private short url', 'lock url'],
  },
  {
    id: 'us-one-time',
    toolSlug: 'url-shortener',
    operationSlug: 'one-time-short-link',
    status: 'ready',
    prefill: { showOptions: true, formIsOneTime: true },
    title: 'operations.url-shortener.one-time-short-link.title',
    h1: 'operations.url-shortener.one-time-short-link.h1',
    metaDescription: 'operations.url-shortener.one-time-short-link.metaDescription',
    keywords: ['one time short link', 'one time url', 'burn after reading link', 'single use short link'],
  },
  {
    id: 'us-utm',
    toolSlug: 'url-shortener',
    operationSlug: 'utm-link-builder',
    status: 'ready',
    prefill: { showOptions: true, focusField: 'utm' },
    title: 'operations.url-shortener.utm-link-builder.title',
    h1: 'operations.url-shortener.utm-link-builder.h1',
    metaDescription: 'operations.url-shortener.utm-link-builder.metaDescription',
    keywords: ['utm short link', 'campaign link shortener', 'utm url builder'],
  },
  // --- Batch 4: timezone-converter (6 ready) ---
  {
    id: 'tz-est-ist',
    toolSlug: 'timezone-converter',
    operationSlug: 'est-to-ist',
    status: 'ready',
    prefill: { activeTab: 'convert', sourceZone: 'America/New_York', targetZones: ['Asia/Kolkata'] },
    title: 'operations.timezone-converter.est-to-ist.title',
    h1: 'operations.timezone-converter.est-to-ist.h1',
    metaDescription: 'operations.timezone-converter.est-to-ist.metaDescription',
    keywords: ['est to ist', 'convert est to ist', 'est to ist time converter', 'new york to india time'],
  },
  {
    id: 'tz-pst-ist',
    toolSlug: 'timezone-converter',
    operationSlug: 'pst-to-ist',
    status: 'ready',
    prefill: { activeTab: 'convert', sourceZone: 'America/Los_Angeles', targetZones: ['Asia/Kolkata'] },
    title: 'operations.timezone-converter.pst-to-ist.title',
    h1: 'operations.timezone-converter.pst-to-ist.h1',
    metaDescription: 'operations.timezone-converter.pst-to-ist.metaDescription',
    keywords: ['pst to ist', 'convert pst to ist', 'pacific time to ist', 'california to india time'],
  },
  {
    id: 'tz-utc-ist',
    toolSlug: 'timezone-converter',
    operationSlug: 'utc-to-ist',
    status: 'ready',
    prefill: { activeTab: 'convert', sourceZone: 'UTC', targetZones: ['Asia/Kolkata'] },
    title: 'operations.timezone-converter.utc-to-ist.title',
    h1: 'operations.timezone-converter.utc-to-ist.h1',
    metaDescription: 'operations.timezone-converter.utc-to-ist.metaDescription',
    keywords: ['utc to ist', 'convert utc to ist', 'gmt to ist time'],
  },
  {
    id: 'tz-ist-est',
    toolSlug: 'timezone-converter',
    operationSlug: 'ist-to-est',
    status: 'ready',
    prefill: { activeTab: 'convert', sourceZone: 'Asia/Kolkata', targetZones: ['America/New_York'] },
    title: 'operations.timezone-converter.ist-to-est.title',
    h1: 'operations.timezone-converter.ist-to-est.h1',
    metaDescription: 'operations.timezone-converter.ist-to-est.metaDescription',
    keywords: ['ist to est', 'convert ist to est', 'india time to new york time'],
  },
  {
    id: 'tz-world-clock',
    toolSlug: 'timezone-converter',
    operationSlug: 'world-clock',
    status: 'ready',
    prefill: { activeTab: 'clock' },
    title: 'operations.timezone-converter.world-clock.title',
    h1: 'operations.timezone-converter.world-clock.h1',
    metaDescription: 'operations.timezone-converter.world-clock.metaDescription',
    keywords: ['world clock', 'live world time', 'global cities clock'],
  },
  {
    id: 'tz-meeting-planner',
    toolSlug: 'timezone-converter',
    operationSlug: 'meeting-time-planner',
    status: 'ready',
    prefill: { activeTab: 'planner' },
    title: 'operations.timezone-converter.meeting-time-planner.title',
    h1: 'operations.timezone-converter.meeting-time-planner.h1',
    metaDescription: 'operations.timezone-converter.meeting-time-planner.metaDescription',
    keywords: ['meeting planner timezone', 'global meeting time finder', 'team timezone overlap'],
  },
  // --- Batch 4: temp-email (2 ready) ---
  {
    id: 'te-disposable-inbox',
    toolSlug: 'temp-email',
    operationSlug: 'disposable-email-inbox',
    status: 'ready',
    prefill: { showCustomModal: false },
    title: 'operations.temp-email.disposable-email-inbox.title',
    h1: 'operations.temp-email.disposable-email-inbox.h1',
    metaDescription: 'operations.temp-email.disposable-email-inbox.metaDescription',
    keywords: ['disposable email', 'temp mail inbox', 'temporary email generator', 'throwaway email'],
  },
  {
    id: 'te-custom-alias',
    toolSlug: 'temp-email',
    operationSlug: 'custom-temp-email',
    status: 'ready',
    prefill: { showCustomModal: true },
    title: 'operations.temp-email.custom-temp-email.title',
    h1: 'operations.temp-email.custom-temp-email.h1',
    metaDescription: 'operations.temp-email.custom-temp-email.metaDescription',
    keywords: ['custom temp email', 'custom disposable email', 'choose temporary email address'],
  },
  // --- Batch 4: clipboard (2 ready) ---
  {
    id: 'cb-share-text',
    toolSlug: 'clipboard',
    operationSlug: 'share-text-online',
    status: 'ready',
    prefill: { activeTab: 'text' },
    title: 'operations.clipboard.share-text-online.title',
    h1: 'operations.clipboard.share-text-online.h1',
    metaDescription: 'operations.clipboard.share-text-online.metaDescription',
    keywords: ['share text online', 'online text clipboard', 'copy paste between devices'],
  },
  {
    id: 'cb-file-sharing',
    toolSlug: 'clipboard',
    operationSlug: 'online-file-sharing',
    status: 'ready',
    prefill: { activeTab: 'files' },
    title: 'operations.clipboard.online-file-sharing.title',
    h1: 'operations.clipboard.online-file-sharing.h1',
    metaDescription: 'operations.clipboard.online-file-sharing.metaDescription',
    keywords: ['online file sharing', 'send files across devices', 'share files online clipboard'],
  },
  // --- Batch 4: color-studio (5 ready) ---
  {
    id: 'cs-hex-rgb',
    toolSlug: 'color-studio',
    operationSlug: 'hex-to-rgb-converter',
    status: 'ready',
    prefill: { module: 'picker' },
    title: 'operations.color-studio.hex-to-rgb-converter.title',
    h1: 'operations.color-studio.hex-to-rgb-converter.h1',
    metaDescription: 'operations.color-studio.hex-to-rgb-converter.metaDescription',
    keywords: ['hex to rgb', 'rgb to hex', 'color format converter', 'hex color picker'],
  },
  {
    id: 'cs-extract-image',
    toolSlug: 'color-studio',
    operationSlug: 'extract-colors-from-image',
    status: 'ready',
    prefill: { module: 'extractor' },
    title: 'operations.color-studio.extract-colors-from-image.title',
    h1: 'operations.color-studio.extract-colors-from-image.h1',
    metaDescription: 'operations.color-studio.extract-colors-from-image.metaDescription',
    keywords: ['extract colors from image', 'image color palette extractor', 'pick color from image'],
  },
  {
    id: 'cs-css-gradient',
    toolSlug: 'color-studio',
    operationSlug: 'css-gradient-generator',
    status: 'ready',
    prefill: { module: 'gradient' },
    title: 'operations.color-studio.css-gradient-generator.title',
    h1: 'operations.color-studio.css-gradient-generator.h1',
    metaDescription: 'operations.color-studio.css-gradient-generator.metaDescription',
    keywords: ['css gradient generator', 'linear gradient maker', 'gradient css code'],
  },
  {
    id: 'cs-wcag-contrast',
    toolSlug: 'color-studio',
    operationSlug: 'wcag-contrast-checker',
    status: 'ready',
    prefill: { module: 'contrast' },
    title: 'operations.color-studio.wcag-contrast-checker.title',
    h1: 'operations.color-studio.wcag-contrast-checker.h1',
    metaDescription: 'operations.color-studio.wcag-contrast-checker.metaDescription',
    keywords: ['wcag contrast checker', 'color contrast ratio', 'accessibility color checker'],
  },
  {
    id: 'cs-palette-generator',
    toolSlug: 'color-studio',
    operationSlug: 'color-palette-generator',
    status: 'ready',
    prefill: { module: 'palette' },
    title: 'operations.color-studio.color-palette-generator.title',
    h1: 'operations.color-studio.color-palette-generator.h1',
    metaDescription: 'operations.color-studio.color-palette-generator.metaDescription',
    keywords: ['color palette generator', 'color scheme maker', 'design palette generator'],
  },
  // --- Batch 4: device-studio (6 ready) ---
  {
    id: 'ds-webcam',
    toolSlug: 'device-studio',
    operationSlug: 'online-webcam-test',
    status: 'ready',
    prefill: { module: 'webcam' },
    title: 'operations.device-studio.online-webcam-test.title',
    h1: 'operations.device-studio.online-webcam-test.h1',
    metaDescription: 'operations.device-studio.online-webcam-test.metaDescription',
    keywords: ['webcam test', 'online camera test', 'test my webcam'],
  },
  {
    id: 'ds-mic',
    toolSlug: 'device-studio',
    operationSlug: 'online-mic-test',
    status: 'ready',
    prefill: { module: 'microphone' },
    title: 'operations.device-studio.online-mic-test.title',
    h1: 'operations.device-studio.online-mic-test.h1',
    metaDescription: 'operations.device-studio.online-mic-test.metaDescription',
    keywords: ['mic test', 'microphone test online', 'test my microphone'],
  },
  {
    id: 'ds-speaker',
    toolSlug: 'device-studio',
    operationSlug: 'speaker-sound-test',
    status: 'ready',
    prefill: { module: 'speaker' },
    title: 'operations.device-studio.speaker-sound-test.title',
    h1: 'operations.device-studio.speaker-sound-test.h1',
    metaDescription: 'operations.device-studio.speaker-sound-test.metaDescription',
    keywords: ['speaker test', 'headphone left right test', 'audio output test'],
  },
  {
    id: 'ds-speed',
    toolSlug: 'device-studio',
    operationSlug: 'internet-speed-test',
    status: 'ready',
    prefill: { module: 'speed' },
    title: 'operations.device-studio.internet-speed-test.title',
    h1: 'operations.device-studio.internet-speed-test.h1',
    metaDescription: 'operations.device-studio.internet-speed-test.metaDescription',
    keywords: ['internet speed test', 'bandwidth speed test', 'wifi speed checker'],
  },
  {
    id: 'ds-ip',
    toolSlug: 'device-studio',
    operationSlug: 'check-my-ip-address',
    status: 'ready',
    prefill: { module: 'ip' },
    title: 'operations.device-studio.check-my-ip-address.title',
    h1: 'operations.device-studio.check-my-ip-address.h1',
    metaDescription: 'operations.device-studio.check-my-ip-address.metaDescription',
    keywords: ['what is my ip', 'check my ip address', 'public ip lookup'],
  },
  {
    id: 'ds-screen',
    toolSlug: 'device-studio',
    operationSlug: 'screen-share-test',
    status: 'ready',
    prefill: { module: 'screen' },
    title: 'operations.device-studio.screen-share-test.title',
    h1: 'operations.device-studio.screen-share-test.h1',
    metaDescription: 'operations.device-studio.screen-share-test.metaDescription',
    keywords: ['screen share test', 'display resolution test', 'test screen sharing'],
  },

  // =========================================================================
  // PLANNED / DEFERRED / DROPPED (Batch 4 / needs-feature — inactive)
  // =========================================================================
  {
    id: 'pm-edit-exif',
    toolSlug: 'photo-metadata',
    operationSlug: 'edit-exif-data',
    status: 'needs-feature',
    prefill: { action: 'edit' },
    title: 'operations.photo-metadata.edit-exif-data.title',
    h1: 'operations.photo-metadata.edit-exif-data.h1',
    metaDescription: 'operations.photo-metadata.edit-exif-data.metaDescription',
    keywords: ['edit exif metadata', 'modify exif tags'],
  },
  {
    id: 'pdf-compress-100kb',
    toolSlug: 'pdf-compress',
    operationSlug: 'compress-pdf-to-100kb',
    status: 'needs-feature',
    prefill: { targetSizeKb: 100 },
    title: 'operations.pdf-compress.compress-pdf-to-100kb.title',
    h1: 'operations.pdf-compress.compress-pdf-to-100kb.h1',
    metaDescription: 'operations.pdf-compress.compress-pdf-to-100kb.metaDescription',
    keywords: ['compress pdf to 100kb', 'reduce pdf under 100 kb'],
  },
  {
    id: 'pdf-organize-pages',
    toolSlug: 'pdf-organize',
    operationSlug: 'organize-pdf-pages',
    status: 'needs-feature',
    prefill: {},
    title: 'operations.pdf-organize.organize-pdf-pages.title',
    h1: 'operations.pdf-organize.organize-pdf-pages.h1',
    metaDescription: 'operations.pdf-organize.organize-pdf-pages.metaDescription',
    keywords: ['organize pdf pages', 'reorder pdf pages', 'rearrange pdf'],
  },
  {
    id: 'pdf-organize-reverse',
    toolSlug: 'pdf-organize',
    operationSlug: 'reverse-pdf-pages',
    status: 'needs-feature',
    prefill: { action: 'reverse' },
    title: 'operations.pdf-organize.reverse-pdf-pages.title',
    h1: 'operations.pdf-organize.reverse-pdf-pages.h1',
    metaDescription: 'operations.pdf-organize.reverse-pdf-pages.metaDescription',
    keywords: ['reverse pdf pages', 'flip pdf page order', 'reverse order pdf'],
  },
  {
    id: 'pdf-organize-rotate-all',
    toolSlug: 'pdf-organize',
    operationSlug: 'rotate-all-pdf-pages',
    status: 'needs-feature',
    prefill: { action: 'rotate-all-right' },
    title: 'operations.pdf-organize.rotate-all-pdf-pages.title',
    h1: 'operations.pdf-organize.rotate-all-pdf-pages.h1',
    metaDescription: 'operations.pdf-organize.rotate-all-pdf-pages.metaDescription',
    keywords: ['rotate all pdf pages', 'rotate scanned pdf', 'fix sideways pdf pages'],
  },
  {
    id: 'pdf-crop-main',
    toolSlug: 'pdf-crop',
    operationSlug: 'crop-pdf',
    status: 'needs-feature',
    prefill: { section: 'crop' },
    title: 'operations.pdf-crop.crop-pdf.title',
    h1: 'operations.pdf-crop.crop-pdf.h1',
    metaDescription: 'operations.pdf-crop.crop-pdf.metaDescription',
    keywords: ['crop pdf', 'trim pdf pages', 'pdf page cropper'],
  },
  {
    id: 'pdf-crop-margins',
    toolSlug: 'pdf-crop',
    operationSlug: 'crop-pdf-margins',
    status: 'needs-feature',
    prefill: { section: 'crop', equalMarginMm: 10 },
    title: 'operations.pdf-crop.crop-pdf-margins.title',
    h1: 'operations.pdf-crop.crop-pdf-margins.h1',
    metaDescription: 'operations.pdf-crop.crop-pdf-margins.metaDescription',
    keywords: ['crop pdf margins', 'remove pdf borders', 'trim pdf margins'],
  },
  {
    id: 'pdf-crop-rotate-pages',
    toolSlug: 'pdf-crop',
    operationSlug: 'rotate-pdf-pages',
    status: 'needs-feature',
    prefill: { section: 'rotate', rotation: 90 },
    title: 'operations.pdf-crop.rotate-pdf-pages.title',
    h1: 'operations.pdf-crop.rotate-pdf-pages.h1',
    metaDescription: 'operations.pdf-crop.rotate-pdf-pages.metaDescription',
    keywords: ['rotate pdf pages', 'turn pdf pages', 'rotate pdf orientation'],
  },
  {
    id: 'pdf-crop-rotate-90',
    toolSlug: 'pdf-crop',
    operationSlug: 'rotate-pdf-90-degrees',
    status: 'needs-feature',
    prefill: { section: 'rotate', rotation: 90 },
    title: 'operations.pdf-crop.rotate-pdf-90-degrees.title',
    h1: 'operations.pdf-crop.rotate-pdf-90-degrees.h1',
    metaDescription: 'operations.pdf-crop.rotate-pdf-90-degrees.metaDescription',
    keywords: ['rotate pdf 90 degrees', 'rotate pdf clockwise', 'fix sideways pdf'],
  },
  {
    id: 'dl-json-toml',
    toolSlug: 'datalens',
    operationSlug: 'json-to-toml',
    status: 'needs-feature',
    prefill: { activeFormat: 'json', convertTo: 'toml' },
    title: 'operations.datalens.json-to-toml.title',
    h1: 'operations.datalens.json-to-toml.h1',
    metaDescription: 'operations.datalens.json-to-toml.metaDescription',
    keywords: ['json to toml', 'convert json to toml'],
  },
];

export function getReadyOperations(): OperationConfig[] {
  return OPERATIONS_CONFIG.filter(op => {
    if (op.status !== 'ready') return false;
    const tool = resolveToolConfig(op.toolSlug);
    return Boolean(tool);
  });
}

export function getOperationsForTool(toolSlug: string, includePlanned = false): OperationConfig[] {
  const canonicalTool = resolveToolConfig(toolSlug)?.slug || toolSlug.toLowerCase().trim();
  return OPERATIONS_CONFIG.filter(
    op => op.toolSlug === canonicalTool && (op.status === 'ready' || (includePlanned && op.status === 'planned'))
  );
}

export function resolveReadyOperation(
  toolSlugOrAlias: string,
  operationSlug: string
): OperationConfig | undefined {
  const tool = resolveToolConfig(toolSlugOrAlias);
  if (!tool) return undefined;
  const normalizedOp = operationSlug.toLowerCase().trim().replace(/^\/+|\/+$/g, '');
  if (!normalizedOp) return undefined;

  return OPERATIONS_CONFIG.find(
    op => op.toolSlug === tool.slug && op.operationSlug === normalizedOp && op.status === 'ready'
  );
}

/**
 * Resolves a tools-host URL pathname into hub, base tool, valid operation,
 * unknown-operation redirect (under a valid tool), or 404 (unknown tool).
 */
export function resolveOperationRouteFromPath(
  pathname: string
): OperationPathResolution {
  const clean = (pathname || '/').toLowerCase().trim().replace(/^\/+|\/+$/g, '');
  if (!clean) {
    return { kind: 'hub' };
  }

  const rawSegments = clean.split('/').filter(Boolean);
  const segments = rawSegments[0] === 'tools' && rawSegments.length > 1
    ? rawSegments.slice(1)
    : rawSegments;

  const firstSeg = segments[0];
  if (!firstSeg) {
    return { kind: 'hub' };
  }

  // Portal/QR shorthand notes/:code
  if (firstSeg === 'notes') {
    return { kind: 'tool', toolSlug: 'qr-generator' };
  }

  // Online Compiler read-only snippet shorthand /c/:code
  if (firstSeg === 'c' && segments.length >= 2) {
    return { kind: 'tool', toolSlug: 'compiler' };
  }

  // Legacy /convert/<pair> maps to file-converter
  if (firstSeg === 'convert') {
    return { kind: 'tool', toolSlug: 'file-converter' };
  }

  const resolvedTool = resolveToolConfig(firstSeg);
  if (!resolvedTool) {
    return { kind: 'not-found' };
  }

  if (segments.length === 1) {
    return { kind: 'tool', toolSlug: resolvedTool.slug };
  }

  const secondSeg = segments[1];
  const readyOp = resolveReadyOperation(resolvedTool.slug, secondSeg);
  if (readyOp && segments.length === 2) {
    return { kind: 'operation', toolSlug: resolvedTool.slug, operation: readyOp };
  }

  // Preserve valid built-in tool sub-routes (e.g., color-studio/color-picker, qr-generator/view/abc)
  const knownSubpaths = KNOWN_TOOL_SUBPATHS[resolvedTool.slug];
  if (knownSubpaths && knownSubpaths.has(secondSeg)) {
    return { kind: 'tool', toolSlug: resolvedTool.slug };
  }

  // Unknown operation slug under a valid tool -> redirect to base tool page
  return {
    kind: 'redirect-to-tool',
    toolSlug: resolvedTool.slug,
    redirectPath: `/${resolvedTool.slug}`,
  };
}

export function getOperationUrl(op: OperationConfig, config?: SubdomainConfig): string {
  return `${getToolsHubUrl(undefined, config)}/${op.toolSlug}/${op.operationSlug}`;
}

export function getCanonicalOperationUrl(op: OperationConfig): string {
  return `https://tools.acklet.com/${op.toolSlug}/${op.operationSlug}`;
}

export function resolveActiveOperationFromLocation(
  pathname?: string
): OperationConfig | null {
  const path = pathname !== undefined
    ? pathname
    : (typeof window !== 'undefined' ? window.location.pathname : '/');
  const res = resolveOperationRouteFromPath(path);
  return res.kind === 'operation' ? res.operation : null;
}

function upsertMetaTag(doc: Document, attr: 'name' | 'property', key: string, content: string): void {
  let el = doc.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = doc.createElement('meta');
    el.setAttribute(attr, key);
    doc.head?.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Applies operation SEO tags (title, meta description, canonical, Open Graph)
 * strictly from OPERATIONS_CONFIG. Never includes "Acklet".
 */
export function applyOperationSeoTags(op: OperationConfig, doc?: Document | null): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : null);
  if (!targetDoc) return;

  const resolvedTitle = tKey(op.title);
  const resolvedDesc = tKey(op.metaDescription);

  targetDoc.title = resolvedTitle;
  upsertMetaTag(targetDoc, 'name', 'description', resolvedDesc);
  upsertMetaTag(targetDoc, 'property', 'og:title', resolvedTitle);
  upsertMetaTag(targetDoc, 'property', 'og:description', resolvedDesc);

  const canonicalUrl = getCanonicalOperationUrl(op);
  upsertMetaTag(targetDoc, 'property', 'og:url', canonicalUrl);

  let canonicalLink = targetDoc.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!canonicalLink) {
    canonicalLink = targetDoc.createElement('link');
    canonicalLink.setAttribute('rel', 'canonical');
    targetDoc.head?.appendChild(canonicalLink);
  }
  canonicalLink.setAttribute('href', canonicalUrl);
}

/** Ensures every registered tool referenced in OPERATIONS_CONFIG exists in TOOLS_CONFIG. */
export function isKnownOperationToolSlug(slug: string): boolean {
  return TOOLS_CONFIG.some(t => t.slug === slug);
}
