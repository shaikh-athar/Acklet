// packages/shared/src/operations.config.ts
import { resolveToolConfig, TOOLS_CONFIG } from './tools.config';
import { getToolsHubUrl, SubdomainConfig } from './subdomain.util';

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
    title: 'Compress Image to 10 KB | Image Compressor',
    h1: 'Compress Image to 10 KB',
    metaDescription: 'Reduce image file size to 10 KB online while keeping clear visual detail for portals and forms.',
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
    title: 'Compress Image to 20 KB | Image Compressor',
    h1: 'Compress Image to 20 KB',
    metaDescription: 'Shrink photos to an exact 20 KB limit for online exam forms, ID uploads, and web applications.',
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
    title: 'Compress Image to 50 KB | Image Compressor',
    h1: 'Compress Image to 50 KB',
    metaDescription: 'Compress JPG, PNG, and WebP images to 50 KB or less right in your browser with zero server uploads.',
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
    title: 'Compress Image to 100 KB | Image Compressor',
    h1: 'Compress Image to 100 KB',
    metaDescription: 'Optimize images under 100 KB for fast page loads, email attachments, and web performance budgets.',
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
    title: 'Compress Image to 200 KB | Image Compressor',
    h1: 'Compress Image to 200 KB',
    metaDescription: 'Shrink high-resolution photos under 200 KB for passport uploads, forms, and fast web delivery.',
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
    title: 'Compress Image to 500 KB | Image Compressor',
    h1: 'Compress Image to 500 KB',
    metaDescription: 'Reduce large images to 500 KB cleanly while maintaining sharp photography and print clarity.',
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
    title: 'Compress Image to 1 MB | Image Compressor',
    h1: 'Compress Image to 1 MB',
    metaDescription: 'Compress oversized multi-megabyte photos down to 1 MB cleanly for uploads and portfolios.',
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
    title: 'Compress JPG Images | Image Compressor',
    h1: 'Compress JPG Images',
    metaDescription: 'Compress JPEG and JPG photos with MozJPEG quality controls directly in your browser.',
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
    title: 'Compress PNG Images | Image Compressor',
    h1: 'Compress PNG Images',
    metaDescription: 'Optimize PNG graphics and screenshots using Oxipng lossless and palette compression.',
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
    title: 'Compress WebP Images | Image Compressor',
    h1: 'Compress WebP Images',
    metaDescription: 'Reduce WebP image file sizes for faster websites and lower bandwidth usage.',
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
    title: 'Reduce Image Size by 50% | Image Compressor',
    h1: 'Reduce Image Size by 50%',
    metaDescription: 'Cut image weight roughly in half using balanced quality compression for crisp visuals.',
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
    title: 'Convert PNG to JPG | Image Converter',
    h1: 'Convert PNG to JPG',
    metaDescription: 'Convert PNG images to compact JPG format locally with custom quality control.',
    keywords: ['png to jpg', 'convert png to jpg', 'convert png to jpeg', 'png into jpg'],
  },
  {
    id: 'iconv-jpg-png',
    toolSlug: 'image-converter',
    operationSlug: 'jpg-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'jpg', targetFormat: 'png' },
    title: 'Convert JPG to PNG | Image Converter',
    h1: 'Convert JPG to PNG',
    metaDescription: 'Turn JPG photos into lossless PNG files directly in your browser without uploads.',
    keywords: ['jpg to png', 'jpeg to png', 'convert jpg to png'],
  },
  {
    id: 'iconv-jpg-webp',
    toolSlug: 'image-converter',
    operationSlug: 'jpg-to-webp',
    status: 'ready',
    prefill: { sourceFormat: 'jpg', targetFormat: 'webp' },
    title: 'Convert JPG to WebP | Image Converter',
    h1: 'Convert JPG to WebP',
    metaDescription: 'Convert JPG photos into lightweight WebP images for faster web pages and smaller downloads.',
    keywords: ['jpg to webp', 'jpeg to webp', 'convert jpg to webp'],
  },
  {
    id: 'iconv-png-webp',
    toolSlug: 'image-converter',
    operationSlug: 'png-to-webp',
    status: 'ready',
    prefill: { sourceFormat: 'png', targetFormat: 'webp' },
    title: 'Convert PNG to WebP | Image Converter',
    h1: 'Convert PNG to WebP',
    metaDescription: 'Convert PNG files to modern WebP images while preserving sharp edges and transparency.',
    keywords: ['png to webp', 'convert png to webp', 'transparent webp'],
  },
  {
    id: 'iconv-webp-png',
    toolSlug: 'image-converter',
    operationSlug: 'webp-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'webp', targetFormat: 'png' },
    title: 'Convert WebP to PNG | Image Converter',
    h1: 'Convert WebP to PNG',
    metaDescription: 'Convert WebP images to universally compatible PNG files with transparency intact.',
    keywords: ['webp to png', 'convert webp to png', 'change webp to png'],
  },
  {
    id: 'iconv-webp-jpg',
    toolSlug: 'image-converter',
    operationSlug: 'webp-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'webp', targetFormat: 'jpg' },
    title: 'Convert WebP to JPG | Image Converter',
    h1: 'Convert WebP to JPG',
    metaDescription: 'Convert WebP graphics into standard JPG files for broad app and device support.',
    keywords: ['webp to jpg', 'webp to jpeg', 'convert webp to jpg'],
  },
  {
    id: 'iconv-heic-jpg',
    toolSlug: 'image-converter',
    operationSlug: 'heic-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'heic', targetFormat: 'jpg' },
    title: 'Convert HEIC to JPG | Image Converter',
    h1: 'Convert HEIC to JPG',
    metaDescription: 'Convert iPhone HEIC and HEIF photos to standard JPG files in your browser.',
    keywords: ['heic to jpg', 'heic to jpeg', 'iphone photo to jpg', 'convert heic'],
  },
  {
    id: 'iconv-heic-png',
    toolSlug: 'image-converter',
    operationSlug: 'heic-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'heic', targetFormat: 'png' },
    title: 'Convert HEIC to PNG | Image Converter',
    h1: 'Convert HEIC to PNG',
    metaDescription: 'Convert Apple HEIC images to lossless PNG format with zero server upload.',
    keywords: ['heic to png', 'heif to png', 'convert heic to png'],
  },
  {
    id: 'iconv-avif-png',
    toolSlug: 'image-converter',
    operationSlug: 'avif-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'avif', targetFormat: 'png' },
    title: 'Convert AVIF to PNG | Image Converter',
    h1: 'Convert AVIF to PNG',
    metaDescription: 'Convert AVIF images to lossless PNG files cleanly and quickly in-browser.',
    keywords: ['avif to png', 'convert avif to png'],
  },
  {
    id: 'iconv-avif-jpg',
    toolSlug: 'image-converter',
    operationSlug: 'avif-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'avif', targetFormat: 'jpg' },
    title: 'Convert AVIF to JPG | Image Converter',
    h1: 'Convert AVIF to JPG',
    metaDescription: 'Turn AVIF images into widely supported JPG photographs in one click.',
    keywords: ['avif to jpg', 'avif to jpeg', 'convert avif to jpg'],
  },
  {
    id: 'iconv-svg-png',
    toolSlug: 'image-converter',
    operationSlug: 'svg-to-png',
    status: 'ready',
    prefill: { sourceFormat: 'svg', targetFormat: 'png' },
    title: 'Convert SVG to PNG | Image Converter',
    h1: 'Convert SVG to PNG',
    metaDescription: 'Render vector SVG graphics into high-resolution PNG images instantly.',
    keywords: ['svg to png', 'convert svg to png', 'rasterize svg'],
  },
  {
    id: 'iconv-png-ico',
    toolSlug: 'image-converter',
    operationSlug: 'png-to-ico',
    status: 'ready',
    prefill: { sourceFormat: 'png', targetFormat: 'ico' },
    title: 'Convert PNG to ICO | Image Converter',
    h1: 'Convert PNG to ICO',
    metaDescription: 'Create Windows icons and website favicons by converting PNG files to ICO.',
    keywords: ['png to ico', 'favicon converter', 'convert png to icon'],
  },
  {
    id: 'iconv-jpg-pdf',
    toolSlug: 'image-converter',
    operationSlug: 'jpg-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'jpg', targetFormat: 'pdf' },
    title: 'Convert JPG to PDF | Image Converter',
    h1: 'Convert JPG to PDF',
    metaDescription: 'Package one or more JPG images into a clean PDF document locally.',
    keywords: ['jpg to pdf', 'jpeg to pdf', 'image to pdf'],
  },
  {
    id: 'iconv-png-pdf',
    toolSlug: 'image-converter',
    operationSlug: 'png-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'png', targetFormat: 'pdf' },
    title: 'Convert PNG to PDF | Image Converter',
    h1: 'Convert PNG to PDF',
    metaDescription: 'Convert PNG screenshots and scans into printable PDF files in seconds.',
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
    title: 'Convert PDF to Word | File Converter',
    h1: 'Convert PDF to Word',
    metaDescription: 'Convert PDF documents into editable Microsoft Word (.docx) files with layout fidelity options.',
    keywords: ['pdf to word', 'pdf to docx', 'convert pdf to editable word'],
  },
  {
    id: 'fc-word-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'word-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'docx', targetFormat: 'pdf' },
    title: 'Convert Word to PDF | File Converter',
    h1: 'Convert Word to PDF',
    metaDescription: 'Turn DOCX, DOC, ODT, and RTF documents into clean, print-ready PDF files.',
    keywords: ['word to pdf', 'docx to pdf', 'doc to pdf'],
  },
  {
    id: 'fc-pdf-jpg',
    toolSlug: 'file-converter',
    operationSlug: 'pdf-to-jpg',
    status: 'ready',
    prefill: { sourceFormat: 'pdf', targetFormat: 'jpg' },
    title: 'Convert PDF to JPG | File Converter',
    h1: 'Convert PDF to JPG',
    metaDescription: 'Export PDF pages as crisp JPG images ready for sharing and previews.',
    keywords: ['pdf to jpg', 'pdf to image', 'convert pdf to jpeg'],
  },
  {
    id: 'fc-excel-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'excel-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'xlsx', targetFormat: 'pdf' },
    title: 'Convert Excel to PDF | File Converter',
    h1: 'Convert Excel to PDF',
    metaDescription: 'Convert XLSX, XLS, and ODS spreadsheets cleanly into formatted PDF documents.',
    keywords: ['excel to pdf', 'xlsx to pdf', 'spreadsheet to pdf'],
  },
  {
    id: 'fc-excel-csv',
    toolSlug: 'file-converter',
    operationSlug: 'excel-to-csv',
    status: 'ready',
    prefill: { sourceFormat: 'xlsx', targetFormat: 'csv' },
    title: 'Convert Excel to CSV | File Converter',
    h1: 'Convert Excel to CSV',
    metaDescription: 'Extract Excel workbook sheets into clean comma-separated CSV files.',
    keywords: ['excel to csv', 'xlsx to csv', 'convert spreadsheet to csv'],
  },
  {
    id: 'fc-csv-excel',
    toolSlug: 'file-converter',
    operationSlug: 'csv-to-excel',
    status: 'ready',
    prefill: { sourceFormat: 'csv', targetFormat: 'xlsx' },
    title: 'Convert CSV to Excel | File Converter',
    h1: 'Convert CSV to Excel',
    metaDescription: 'Convert structured CSV datasets into formatted Excel (.xlsx) workbooks.',
    keywords: ['csv to excel', 'csv to xlsx', 'convert csv to excel'],
  },
  {
    id: 'fc-ppt-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'powerpoint-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'pptx', targetFormat: 'pdf' },
    title: 'Convert PowerPoint to PDF | File Converter',
    h1: 'Convert PowerPoint to PDF',
    metaDescription: 'Convert PPTX, PPT, and ODP slide decks into universally viewable PDFs.',
    keywords: ['powerpoint to pdf', 'pptx to pdf', 'slides to pdf'],
  },
  {
    id: 'fc-pdf-excel',
    toolSlug: 'file-converter',
    operationSlug: 'pdf-to-excel',
    status: 'ready',
    prefill: { sourceFormat: 'pdf', targetFormat: 'xlsx' },
    title: 'Convert PDF to Excel | File Converter',
    h1: 'Convert PDF to Excel',
    metaDescription: 'Extract tables and numeric data from PDF documents into Excel (.xlsx) spreadsheets.',
    keywords: ['pdf to excel', 'pdf to xlsx', 'extract pdf table to excel'],
  },
  {
    id: 'fc-pdf-ppt',
    toolSlug: 'file-converter',
    operationSlug: 'pdf-to-powerpoint',
    status: 'ready',
    prefill: { sourceFormat: 'pdf', targetFormat: 'pptx' },
    title: 'Convert PDF to PowerPoint | File Converter',
    h1: 'Convert PDF to PowerPoint',
    metaDescription: 'Turn PDF pages and decks back into editable PowerPoint (.pptx) presentations.',
    keywords: ['pdf to powerpoint', 'pdf to pptx', 'pdf to slides'],
  },
  {
    id: 'fc-md-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'markdown-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'md', targetFormat: 'pdf' },
    title: 'Convert Markdown to PDF | File Converter',
    h1: 'Convert Markdown to PDF',
    metaDescription: 'Render Markdown (.md) notes and documentation into clean, styled PDF files.',
    keywords: ['markdown to pdf', 'md to pdf', 'convert markdown'],
  },
  {
    id: 'fc-html-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'html-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'html', targetFormat: 'pdf' },
    title: 'Convert HTML to PDF | File Converter',
    h1: 'Convert HTML to PDF',
    metaDescription: 'Convert HTML pages and markup documents into crisp PDF files.',
    keywords: ['html to pdf', 'webpage file to pdf'],
  },
  {
    id: 'fc-epub-pdf',
    toolSlug: 'file-converter',
    operationSlug: 'epub-to-pdf',
    status: 'ready',
    prefill: { sourceFormat: 'epub', targetFormat: 'pdf' },
    title: 'Convert EPUB to PDF | File Converter',
    h1: 'Convert EPUB to PDF',
    metaDescription: 'Convert EPUB ebooks into standard printable PDF documents.',
    keywords: ['epub to pdf', 'ebook to pdf', 'convert epub'],
  },
  {
    id: 'fc-srt-vtt',
    toolSlug: 'file-converter',
    operationSlug: 'srt-to-vtt',
    status: 'ready',
    prefill: { sourceFormat: 'srt', targetFormat: 'vtt' },
    title: 'Convert SRT to VTT | File Converter',
    h1: 'Convert SRT to VTT',
    metaDescription: 'Convert SubRip (.srt) caption tracks to WebVTT (.vtt) format for HTML5 video players.',
    keywords: ['srt to vtt', 'subtitle converter', 'convert captions'],
  },
  {
    id: 'fc-vcf-csv',
    toolSlug: 'file-converter',
    operationSlug: 'vcard-to-csv',
    status: 'ready',
    prefill: { sourceFormat: 'vcf', targetFormat: 'csv' },
    title: 'Convert vCard to CSV | File Converter',
    h1: 'Convert vCard to CSV',
    metaDescription: 'Export VCF address book contacts into spreadsheet-ready CSV columns.',
    keywords: ['vcf to csv', 'vcard to csv', 'export contacts csv'],
  },
  {
    id: 'fc-gpx-geojson',
    toolSlug: 'file-converter',
    operationSlug: 'gpx-to-geojson',
    status: 'ready',
    prefill: { sourceFormat: 'gpx', targetFormat: 'geojson' },
    title: 'Convert GPX to GeoJSON | File Converter',
    h1: 'Convert GPX to GeoJSON',
    metaDescription: 'Transform GPS Exchange (GPX) and KML routes into standard GeoJSON FeatureCollections.',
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
    title: 'India Passport Photo Maker | Passport & ID Photo Resizer',
    h1: 'India Passport Photo Maker',
    metaDescription: 'Crop and resize your photo to 35x35 mm on a white background under 200 KB for Passport Seva.',
    keywords: ['india passport photo', 'passport seva photo size', '35x35mm passport photo'],
  },
  {
    id: 'pp-india-oci',
    toolSlug: 'passport-photo',
    operationSlug: 'india-oci-visa-photo',
    status: 'ready',
    prefill: { presetId: 'india-oci-visa' },
    title: 'India OCI & e-Visa Photo Maker | Passport & ID Photo Resizer',
    h1: 'India OCI & e-Visa Photo Maker',
    metaDescription: 'Resize photos to exact 2x2 inch square dimensions under 300 KB for India OCI and e-Visa portals.',
    keywords: ['india oci photo', 'india e-visa photo', '2x2 inch indian visa photo'],
  },
  {
    id: 'pp-india-pan',
    toolSlug: 'passport-photo',
    operationSlug: 'india-pan-card-photo',
    status: 'ready',
    prefill: { presetId: 'india-pan-form' },
    title: 'India PAN Card Photo Resizer | Passport & ID Photo Resizer',
    h1: 'India PAN Card Photo Resizer',
    metaDescription: 'Resize PAN application photos to 25x35 mm and under 50 KB for NSDL and UTIITSL portals.',
    keywords: ['pan card photo resize', 'nsdl pan photo 50kb', '25x35mm photo size'],
  },
  {
    id: 'pp-india-upsc',
    toolSlug: 'passport-photo',
    operationSlug: 'upsc-ssc-neet-photo',
    status: 'ready',
    prefill: { presetId: 'india-upsc-ssc' },
    title: 'UPSC, SSC & NEET Photo Resizer | Passport & ID Photo Resizer',
    h1: 'UPSC, SSC & NEET Photo Resizer',
    metaDescription: 'Format exam portal photos to 35x45 mm on white background under 50 KB for UPSC, SSC, NEET, and JEE.',
    keywords: ['upsc photo size', 'ssc photo resizer', 'neet photo under 50kb', 'jee photo maker'],
  },
  {
    id: 'pp-india-signature',
    toolSlug: 'passport-photo',
    operationSlug: 'india-signature-resizer',
    status: 'ready',
    prefill: { presetId: 'india-signature' },
    title: 'Exam Form Signature Resizer | Passport & ID Photo Resizer',
    h1: 'Exam Form Signature Resizer',
    metaDescription: 'Resize scanned signatures to 50x20 mm under 30 KB for PAN, SSC, UPSC, and exam portals.',
    keywords: ['resize signature for pan', 'signature strip 30kb', 'exam form signature size'],
  },
  {
    id: 'pp-us-passport',
    toolSlug: 'passport-photo',
    operationSlug: 'us-passport-photo',
    status: 'ready',
    prefill: { presetId: 'us-passport' },
    title: 'US Passport & Visa Photo Maker | Passport & ID Photo Resizer',
    h1: 'US Passport & Visa Photo Maker',
    metaDescription: 'Prepare 2x2 inch US Passport and DS-160 visa photos on a white background under 240 KB.',
    keywords: ['us passport photo', 'ds-160 photo maker', '2x2 us visa photo'],
  },
  {
    id: 'pp-us-dv',
    toolSlug: 'passport-photo',
    operationSlug: 'us-dv-lottery-photo',
    status: 'ready',
    prefill: { presetId: 'us-dv-lottery' },
    title: 'US Green Card DV Lottery Photo | Passport & ID Photo Resizer',
    h1: 'US Green Card DV Lottery Photo',
    metaDescription: 'Create 600x600 px US Diversity Visa lottery photos meeting official dimension and file size limits.',
    keywords: ['dv lottery photo', 'green card photo 600x600', 'diversity visa photo'],
  },
  {
    id: 'pp-uk-passport',
    toolSlug: 'passport-photo',
    operationSlug: 'uk-passport-photo',
    status: 'ready',
    prefill: { presetId: 'uk-passport' },
    title: 'UK Passport Photo Maker | Passport & ID Photo Resizer',
    h1: 'UK Passport Photo Maker',
    metaDescription: 'Crop digital and printable UK passport photos matching official UK size and background rules.',
    keywords: ['uk passport photo', 'british passport photo size'],
  },
  {
    id: 'pp-schengen',
    toolSlug: 'passport-photo',
    operationSlug: 'schengen-visa-photo',
    status: 'ready',
    prefill: { presetId: 'schengen-visa' },
    title: 'Schengen Visa Photo Maker | Passport & ID Photo Resizer',
    h1: 'Schengen Visa Photo Maker',
    metaDescription: 'Size and format biometric photos matching European Schengen visa embassy requirements.',
    keywords: ['schengen visa photo', 'europe visa photo 35x45mm'],
  },
  {
    id: 'pp-canada',
    toolSlug: 'passport-photo',
    operationSlug: 'canada-passport-photo',
    status: 'ready',
    prefill: { presetId: 'canada-passport' },
    title: 'Canada Passport Photo Maker | Passport & ID Photo Resizer',
    h1: 'Canada Passport Photo Maker',
    metaDescription: 'Crop official Canadian passport and PR card photos with guided framing and white backdrop.',
    keywords: ['canada passport photo', 'canadian visa photo size'],
  },
  {
    id: 'pp-australia',
    toolSlug: 'passport-photo',
    operationSlug: 'australia-passport-photo',
    status: 'ready',
    prefill: { presetId: 'australia-passport' },
    title: 'Australia Passport Photo Maker | Passport & ID Photo Resizer',
    h1: 'Australia Passport Photo Maker',
    metaDescription: 'Create Australian passport and visa photos with accurate dimensions and head-framing guides.',
    keywords: ['australia passport photo', 'australian visa photo'],
  },
  {
    id: 'pp-uae',
    toolSlug: 'passport-photo',
    operationSlug: 'uae-visa-photo',
    status: 'ready',
    prefill: { presetId: 'uae-visa' },
    title: 'UAE & Dubai Visa Photo Maker | Passport & ID Photo Resizer',
    h1: 'UAE & Dubai Visa Photo Maker',
    metaDescription: 'Format photos matching UAE and Dubai visa dimensions on a clean white background.',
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
    title: 'Remove EXIF Metadata from Photos | Photo Metadata Viewer & Remover',
    h1: 'Remove EXIF Metadata from Photos',
    metaDescription: 'Strip hidden EXIF, XMP, IPTC, and camera tags losslessly while keeping pixels unchanged.',
    keywords: ['remove exif data', 'strip photo metadata', 'delete image metadata', 'clean exif'],
  },
  {
    id: 'pm-remove-gps',
    toolSlug: 'photo-metadata',
    operationSlug: 'remove-gps-location',
    status: 'ready',
    prefill: { mode: 'location-only', keepColorProfileAndOrientation: true, preferredTab: 'overview' },
    title: 'Remove GPS Location from Photos | Photo Metadata Viewer & Remover',
    h1: 'Remove GPS Location from Photos',
    metaDescription: 'Erase GPS coordinates and location tags from photos before sharing while keeping color profiles.',
    keywords: ['remove gps from photo', 'strip photo location', 'delete geotag exif'],
  },
  {
    id: 'pm-exif-viewer',
    toolSlug: 'photo-metadata',
    operationSlug: 'exif-viewer',
    status: 'ready',
    prefill: { mode: 'all', preferredTab: 'raw' },
    title: 'Online EXIF & Metadata Viewer | Photo Metadata Viewer & Remover',
    h1: 'Online EXIF & Metadata Viewer',
    metaDescription: 'Inspect camera model, exposure settings, color profiles, and raw EXIF tags offline in your browser.',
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
    title: 'Merge PDF Files Online | PDF Merge',
    h1: 'Merge PDF Files Online',
    metaDescription: 'Combine up to 20 PDF documents into a single ordered PDF directly in your browser.',
    keywords: ['merge pdf', 'merge pdf files', 'combine pdf files', 'join pdfs'],
  },
  {
    id: 'pdf-merge-reorder',
    toolSlug: 'pdf-merge',
    operationSlug: 'reorder-and-merge-pdf',
    status: 'ready',
    prefill: { mergeMode: 'custom', orderStrategy: 'reorder' },
    title: 'Reorder and Merge PDF Pages | PDF Merge',
    h1: 'Reorder and Merge PDF Pages',
    metaDescription: 'Arrange PDF files and combine contracts, reports, or chapters in your chosen sequence.',
    keywords: ['reorder merge pdf', 'reorder and merge pdf', 'organize pdf pages before merge'],
  },
  {
    id: 'pdf-split-range',
    toolSlug: 'pdf-split',
    operationSlug: 'extract-pdf-pages',
    status: 'ready',
    prefill: { mode: 'range', range: '1-5' },
    title: 'Extract Pages from PDF | PDF Split',
    h1: 'Extract Pages from PDF',
    metaDescription: 'Pull specific pages or page ranges from any PDF into a clean standalone document.',
    keywords: ['extract pdf pages', 'extract pages from pdf', 'split pdf page range', 'save selected pdf pages'],
  },
  {
    id: 'pdf-split-every-n',
    toolSlug: 'pdf-split',
    operationSlug: 'split-every-n-pages',
    status: 'ready',
    prefill: { mode: 'every-n', everyN: 10 },
    title: 'Split PDF Every N Pages | PDF Split',
    h1: 'Split PDF Every N Pages',
    metaDescription: 'Divide large PDFs evenly every 2, 5, 10, or custom pages and download as a ZIP archive.',
    keywords: ['split pdf every n pages', 'split pdf in chunks', 'divide large pdf'],
  },
  {
    id: 'pdf-split-each-page',
    toolSlug: 'pdf-split',
    operationSlug: 'split-pdf-each-page',
    status: 'ready',
    prefill: { mode: 'each-page' },
    title: 'Split PDF into Individual Pages | PDF Split',
    h1: 'Split PDF into Individual Pages',
    metaDescription: 'Separate every page of a PDF into its own individual PDF file packaged in one ZIP.',
    keywords: ['split pdf each page', 'split pdf into individual pages', 'separate pdf pages', 'one page per pdf'],
  },
  {
    id: 'pdf-compress-high',
    toolSlug: 'pdf-compress',
    operationSlug: 'compress-pdf-high',
    status: 'ready',
    prefill: { level: 'high' },
    title: 'Maximum PDF Compression | PDF Compress',
    h1: 'Maximum PDF Compression',
    metaDescription: 'Shrink large or scanned PDFs aggressively with high compression for strict portal upload limits.',
    keywords: ['maximum compress pdf', 'maximum pdf compression', 'smallest pdf size', 'shrink scanned pdf'],
  },
  {
    id: 'pdf-compress-medium',
    toolSlug: 'pdf-compress',
    operationSlug: 'compress-pdf-medium',
    status: 'ready',
    prefill: { level: 'medium' },
    title: 'Balanced PDF Compression | PDF Compress',
    h1: 'Balanced PDF Compression',
    metaDescription: 'Reduce PDF file size for email sharing and web uploads while preserving readable text and graphics.',
    keywords: ['compress pdf medium', 'balanced pdf compression', 'email size pdf', 'optimize pdf file size'],
  },
  {
    id: 'pdf-compress-low',
    toolSlug: 'pdf-compress',
    operationSlug: 'compress-pdf-low',
    status: 'ready',
    prefill: { level: 'low' },
    title: 'Light Lossless PDF Compression | PDF Compress',
    h1: 'Light Lossless PDF Compression',
    metaDescription: 'Gently repack and optimize PDFs while keeping sharp text and maximum visual fidelity.',
    keywords: ['lossless compress pdf', 'keep sharp text pdf', 'light pdf compression'],
  },
  {
    id: 'audio-trim-mp3',
    toolSlug: 'audio-trimmer',
    operationSlug: 'trim-mp3',
    status: 'ready',
    prefill: { format: 'mp3' },
    title: 'Trim MP3 Audio Online | Audio Trimmer',
    h1: 'Trim MP3 Audio Online',
    metaDescription: 'Cut MP3 tracks with sample-accurate waveform handles cleanly in your browser.',
    keywords: ['trim mp3', 'cut mp3 online', 'mp3 cutter'],
  },
  {
    id: 'audio-trim-iphone-ringtone',
    toolSlug: 'audio-trimmer',
    operationSlug: 'iphone-ringtone-maker',
    status: 'ready',
    prefill: { ringtoneMode: true, ringtonePlatform: 'iphone', format: 'm4r', bitrateKbps: 128 },
    title: 'Make 30s iPhone M4R Ringtone | Audio Trimmer',
    h1: 'Make 30s iPhone M4R Ringtone',
    metaDescription: 'Trim any song or clip to 30 seconds and export an iPhone-ready M4R ringtone file.',
    keywords: ['iphone ringtone maker', 'make 30s iphone m4r ringtone', 'mp3 to m4r ringtone', '30s m4r cutter'],
  },
  {
    id: 'audio-trim-android-ringtone',
    toolSlug: 'audio-trimmer',
    operationSlug: 'android-ringtone-maker',
    status: 'ready',
    prefill: { ringtoneMode: true, ringtonePlatform: 'android', format: 'mp3', bitrateKbps: 128 },
    title: 'Make 30s Android MP3 Ringtone | Audio Trimmer',
    h1: 'Make 30s Android MP3 Ringtone',
    metaDescription: 'Clip audio to 30 seconds at 128 kbps MP3 for Android ringtones and alerts.',
    keywords: ['android ringtone maker', 'make 30s android mp3 ringtone', '30s mp3 ringtone cutter'],
  },
  {
    id: 'audio-trim-fade',
    toolSlug: 'audio-trimmer',
    operationSlug: 'fade-audio-edges',
    status: 'ready',
    prefill: { fadeIn: true, fadeOut: true },
    title: 'Trim Audio with Fade In & Out | Audio Trimmer',
    h1: 'Trim Audio with Fade In & Out',
    metaDescription: 'Cut audio clips with smooth fade-in and fade-out transitions at both trim handles.',
    keywords: ['fade in fade out audio', 'trim audio with fade'],
  },
  {
    id: 'audio-conv-mp3',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-mp3',
    status: 'ready',
    prefill: { format: 'mp3', bitrateKbps: 192 },
    title: 'Convert Audio to MP3 | Audio Converter',
    h1: 'Convert Audio to MP3',
    metaDescription: 'Convert WAV, FLAC, M4A, OGG, AAC, and Opus audio files to MP3 locally via FFmpeg WASM.',
    keywords: ['convert to mp3', 'convert audio to mp3', 'wav to mp3', 'flac to mp3', 'm4a to mp3'],
  },
  {
    id: 'audio-conv-wav',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-wav',
    status: 'ready',
    prefill: { format: 'wav', bitDepth: 16, sampleRateHz: 44100 },
    title: 'Convert Audio to WAV | Audio Converter',
    h1: 'Convert Audio to WAV',
    metaDescription: 'Convert MP3, FLAC, M4A, and OGG tracks into uncompressed 16-bit PCM WAV files.',
    keywords: ['convert to wav', 'convert audio to wav', 'mp3 to wav', 'lossless wav converter'],
  },
  {
    id: 'audio-conv-flac',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-flac',
    status: 'ready',
    prefill: { format: 'flac', bitDepth: 16, sampleRateHz: 44100 },
    title: 'Convert Audio to FLAC | Audio Converter',
    h1: 'Convert Audio to FLAC',
    metaDescription: 'Encode audio tracks to lossless FLAC with custom bit depth and sample rate controls.',
    keywords: ['convert to flac', 'convert audio to flac', 'wav to flac', 'lossless audio converter'],
  },
  {
    id: 'audio-conv-m4a',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-m4a',
    status: 'ready',
    prefill: { format: 'm4a', bitrateKbps: 192 },
    title: 'Convert Audio to M4A AAC | Audio Converter',
    h1: 'Convert Audio to M4A AAC',
    metaDescription: 'Transcode audio tracks to compact Apple M4A (AAC) files in-browser.',
    keywords: ['convert to m4a', 'mp3 to m4a', 'wav to m4a', 'aac converter'],
  },
  {
    id: 'audio-conv-ogg',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-ogg',
    status: 'ready',
    prefill: { format: 'ogg', bitrateKbps: 192 },
    title: 'Convert Audio to OGG Vorbis | Audio Converter',
    h1: 'Convert Audio to OGG Vorbis',
    metaDescription: 'Convert audio files to open-source OGG Vorbis format locally with zero server upload.',
    keywords: ['convert to ogg', 'mp3 to ogg', 'vorbis audio converter'],
  },
  {
    id: 'audio-conv-opus',
    toolSlug: 'audio-converter',
    operationSlug: 'convert-to-opus',
    status: 'ready',
    prefill: { format: 'opus', bitrateKbps: 192 },
    title: 'Convert Audio to Opus | Audio Converter',
    h1: 'Convert Audio to Opus',
    metaDescription: 'Compress voice and music tracks to high-efficiency Opus audio locally.',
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
    title: 'Format & Beautify JSON | DataLens',
    h1: 'Format & Beautify JSON',
    metaDescription: 'Pretty-print, validate, and inspect JSON with instant line-level syntax error recovery.',
    keywords: ['json formatter', 'format json', 'beautify json', 'pretty print json'],
  },
  {
    id: 'dl-json-minifier',
    toolSlug: 'datalens',
    operationSlug: 'json-minifier',
    status: 'ready',
    prefill: { activeFormat: 'json', operation: 'minify' },
    title: 'Minify JSON | DataLens',
    h1: 'Minify JSON',
    metaDescription: 'Strip unnecessary whitespace from JSON payloads to minimize API request and file size.',
    keywords: ['json minifier', 'minify json', 'compact json'],
  },
  {
    id: 'dl-json-validator',
    toolSlug: 'datalens',
    operationSlug: 'json-validator',
    status: 'ready',
    prefill: { activeFormat: 'json', operation: 'validate' },
    title: 'Validate JSON Syntax | DataLens',
    h1: 'Validate JSON Syntax',
    metaDescription: 'Validate JSON structure, find duplicate keys, and jump straight to syntax errors.',
    keywords: ['json validator', 'validate json', 'json lint', 'check valid json'],
  },
  {
    id: 'dl-yaml-formatter',
    toolSlug: 'datalens',
    operationSlug: 'yaml-formatter',
    status: 'ready',
    prefill: { activeFormat: 'yaml', operation: 'format' },
    title: 'Format & Validate YAML | DataLens',
    h1: 'Format & Validate YAML',
    metaDescription: 'Format YAML configs, expand anchors/aliases, and fix tab indentation issues cleanly.',
    keywords: ['yaml formatter', 'format yaml', 'yaml validator', 'beautify yaml'],
  },
  {
    id: 'dl-xml-formatter',
    toolSlug: 'datalens',
    operationSlug: 'xml-formatter',
    status: 'ready',
    prefill: { activeFormat: 'xml', operation: 'format' },
    title: 'Format & Minify XML | DataLens',
    h1: 'Format & Minify XML',
    metaDescription: 'Pretty-print, minify, sort attributes, and inspect XML documents in-browser.',
    keywords: ['xml formatter', 'format xml', 'xml viewer', 'minify xml'],
  },
  {
    id: 'dl-json-yaml',
    toolSlug: 'datalens',
    operationSlug: 'json-to-yaml',
    status: 'ready',
    prefill: { activeFormat: 'json', convertTo: 'yaml' },
    title: 'Convert JSON to YAML | DataLens',
    h1: 'Convert JSON to YAML',
    metaDescription: 'Convert JSON objects and configs into clean YAML format instantly.',
    keywords: ['json to yaml', 'convert json to yaml'],
  },
  {
    id: 'dl-json-csv',
    toolSlug: 'datalens',
    operationSlug: 'json-to-csv',
    status: 'ready',
    prefill: { activeFormat: 'json', convertTo: 'csv' },
    title: 'Convert JSON to CSV | DataLens',
    h1: 'Convert JSON to CSV',
    metaDescription: 'Flatten JSON arrays into clean tabular CSV output ready for download.',
    keywords: ['json to csv', 'convert json array to csv', 'convert json to csv'],
  },
  {
    id: 'dl-json-xml',
    toolSlug: 'datalens',
    operationSlug: 'json-to-xml',
    status: 'ready',
    prefill: { activeFormat: 'json', convertTo: 'xml' },
    title: 'Convert JSON to XML | DataLens',
    h1: 'Convert JSON to XML',
    metaDescription: 'Convert structured JSON documents into formatted XML markup locally.',
    keywords: ['json to xml', 'convert json to xml'],
  },
  {
    id: 'dl-json-diff',
    toolSlug: 'datalens',
    operationSlug: 'json-diff',
    status: 'ready',
    prefill: { activeFormat: 'json', inspectorTab: 'diff' },
    title: 'Compare & Diff JSON | DataLens',
    h1: 'Compare & Diff JSON',
    metaDescription: 'Compare two JSON payloads side by side to highlight added, removed, and changed keys.',
    keywords: ['json diff', 'compare json files', 'json compare'],
  },
  {
    id: 'wm-remove-text',
    toolSlug: 'watermark-remover',
    operationSlug: 'remove-text-watermark',
    status: 'ready',
    prefill: { sensitivity: 'high', mode: 'detail-preservation' },
    title: 'Remove Text Watermark from Images | Watermark Remover',
    h1: 'Remove Text Watermark from Images',
    metaDescription: 'Brush or select text overlays and timestamps to cleanly inpaint images in-browser.',
    keywords: ['remove text watermark', 'erase timestamp from photo', 'clean image text'],
  },
  {
    id: 'wm-remove-logo',
    toolSlug: 'watermark-remover',
    operationSlug: 'remove-logo-watermark',
    status: 'ready',
    prefill: { sensitivity: 'medium', mode: 'high-quality' },
    title: 'Remove Logo Watermark from Images | Watermark Remover',
    h1: 'Remove Logo Watermark from Images',
    metaDescription: 'Mask logos and corner stamps on JPG, PNG, and WebP photos using private local inpainting.',
    keywords: ['remove logo watermark', 'erase stamp from image', 'photo object remover'],
  },
  {
    id: 'qr-wifi',
    toolSlug: 'qr-generator',
    operationSlug: 'wifi-qr-code',
    status: 'ready',
    prefill: { contentType: 'wifi' },
    title: 'Create Wi-Fi QR Code | QR Code Generator',
    h1: 'Create Wi-Fi QR Code',
    metaDescription: 'Generate customizable WPA/WEP Wi-Fi QR codes so guests connect with one camera scan.',
    keywords: ['wifi qr code', 'create wifi qr code', 'share wifi qr', 'wireless qr generator'],
  },
  {
    id: 'qr-vcard',
    toolSlug: 'qr-generator',
    operationSlug: 'vcard-qr-code',
    status: 'ready',
    prefill: { contentType: 'vcard' },
    title: 'Create vCard Contact QR Code | QR Code Generator',
    h1: 'Create vCard Contact QR Code',
    metaDescription: 'Build scannable vCard 3.0 digital business card QR codes for mobile contacts.',
    keywords: ['vcard qr code', 'business card qr', 'contact qr generator'],
  },
  {
    id: 'qr-url',
    toolSlug: 'qr-generator',
    operationSlug: 'url-qr-code',
    status: 'ready',
    prefill: { contentType: 'url' },
    title: 'Create Website URL QR Code | QR Code Generator',
    h1: 'Create Website URL QR Code',
    metaDescription: 'Generate styled static or dynamic QR codes linking to any webpage or landing page.',
    keywords: ['url qr code', 'link qr code generator', 'website qr'],
  },
  {
    id: 'qr-email',
    toolSlug: 'qr-generator',
    operationSlug: 'email-qr-code',
    status: 'ready',
    prefill: { contentType: 'email' },
    title: 'Create Email Draft QR Code | QR Code Generator',
    h1: 'Create Email Draft QR Code',
    metaDescription: 'Generate QR codes that open pre-addressed email drafts with subject and message text.',
    keywords: ['email qr code', 'mailto qr generator'],
  },
  {
    id: 'qr-sms',
    toolSlug: 'qr-generator',
    operationSlug: 'sms-qr-code',
    status: 'ready',
    prefill: { contentType: 'sms' },
    title: 'Create SMS Message QR Code | QR Code Generator',
    h1: 'Create SMS Message QR Code',
    metaDescription: 'Create QR codes that prefill a recipient phone number and SMS text on scan.',
    keywords: ['sms qr code', 'text message qr generator'],
  },
  {
    id: 'qr-event',
    toolSlug: 'qr-generator',
    operationSlug: 'event-qr-code',
    status: 'ready',
    prefill: { contentType: 'event' },
    title: 'Create Calendar Event QR Code | QR Code Generator',
    h1: 'Create Calendar Event QR Code',
    metaDescription: 'Generate iCalendar event QR codes for conferences, invitations, and reminders.',
    keywords: ['calendar qr code', 'event qr code', 'ical qr generator'],
  },
  {
    id: 'qr-location',
    toolSlug: 'qr-generator',
    operationSlug: 'location-qr-code',
    status: 'ready',
    prefill: { contentType: 'geo' },
    title: 'Create GPS Location QR Code | QR Code Generator',
    h1: 'Create GPS Location QR Code',
    metaDescription: 'Encode latitude and longitude coordinates into scannable map location QR codes.',
    keywords: ['location qr code', 'gps maps qr generator'],
  },
  {
    id: 'bc-code128',
    toolSlug: 'barcode-generator',
    operationSlug: 'code-128-barcode',
    status: 'ready',
    prefill: { format: 'code128', tab: 'content' },
    title: 'Code 128 Barcode Generator | Barcode Generator',
    h1: 'Code 128 Barcode Generator',
    metaDescription: 'Generate high-density ASCII Code 128 linear barcodes with verified PNG, SVG, and PDF export.',
    keywords: ['code 128 barcode', 'generate code128', 'shipping label barcode'],
  },
  {
    id: 'bc-ean13',
    toolSlug: 'barcode-generator',
    operationSlug: 'ean-13-barcode',
    status: 'ready',
    prefill: { format: 'ean13', tab: 'content' },
    title: 'EAN-13 Retail Barcode Generator | Barcode Generator',
    h1: 'EAN-13 Retail Barcode Generator',
    metaDescription: 'Create GS1-compliant 13-digit EAN-13 retail product barcodes with check-digit validation.',
    keywords: ['ean 13 barcode', 'ean-13 barcode', 'ean13 generator', 'retail product barcode'],
  },
  {
    id: 'bc-upca',
    toolSlug: 'barcode-generator',
    operationSlug: 'upc-a-barcode',
    status: 'ready',
    prefill: { format: 'upca', tab: 'content' },
    title: 'UPC-A Product Barcode Generator | Barcode Generator',
    h1: 'UPC-A Product Barcode Generator',
    metaDescription: 'Generate valid 12-digit UPC-A barcodes for North American retail packaging.',
    keywords: ['upc a barcode', 'upc-a barcode', 'upca generator', 'product upc barcode'],
  },
  {
    id: 'bc-code39',
    toolSlug: 'barcode-generator',
    operationSlug: 'code-39-barcode',
    status: 'ready',
    prefill: { format: 'code39', tab: 'content' },
    title: 'Code 39 Barcode Generator | Barcode Generator',
    h1: 'Code 39 Barcode Generator',
    metaDescription: 'Create alphanumeric Code 39 barcodes for inventory, manufacturing, and warehouse labels.',
    keywords: ['code 39 barcode', 'code39 generator', 'inventory barcode'],
  },
  {
    id: 'bc-itf14',
    toolSlug: 'barcode-generator',
    operationSlug: 'itf-14-barcode',
    status: 'ready',
    prefill: { format: 'itf14', tab: 'content' },
    title: 'ITF-14 Carton Barcode Generator | Barcode Generator',
    h1: 'ITF-14 Carton Barcode Generator',
    metaDescription: 'Build GS1 ITF-14 shipping carton barcodes for outer-case logistics labels.',
    keywords: ['itf 14 barcode', 'itf-14 barcode', 'carton barcode generator', 'gtin 14 barcode'],
  },
  {
    id: 'bc-bulk',
    toolSlug: 'barcode-generator',
    operationSlug: 'bulk-barcode-generator',
    status: 'ready',
    prefill: { tab: 'bulk' },
    title: 'Bulk Barcode Generator | Barcode Generator',
    h1: 'Bulk Barcode Generator',
    metaDescription: 'Generate and export batches of sequential or CSV barcodes together in one pass.',
    keywords: ['bulk barcode generator', 'batch barcode maker', 'generate multiple barcodes'],
  },
  {
    id: 'bc-temporary',
    toolSlug: 'barcode-generator',
    operationSlug: 'temporary-expiring-barcode',
    status: 'ready',
    prefill: { tab: 'temporary' },
    title: 'Temporary Expiring Barcode | Barcode Generator',
    h1: 'Temporary Expiring Barcode',
    metaDescription: 'Create short-lived verification barcodes and scan codes with automatic expiration times.',
    keywords: ['temporary barcode', 'expiring barcode', 'one-time scan barcode'],
  },
  {
    id: 'us-custom-alias',
    toolSlug: 'url-shortener',
    operationSlug: 'custom-short-link',
    status: 'ready',
    prefill: { showOptions: true, focusField: 'customAlias' },
    title: 'Custom Branded Short Link | URL Shortener',
    h1: 'Custom Branded Short Link',
    metaDescription: 'Shorten long URLs with a memorable custom alias and instant availability check.',
    keywords: ['custom short link', 'custom short url', 'custom link alias', 'branded short link'],
  },
  {
    id: 'us-expiring',
    toolSlug: 'url-shortener',
    operationSlug: 'expiring-short-link',
    status: 'ready',
    prefill: { showOptions: true, focusField: 'expiry' },
    title: 'Expiring Short Link | URL Shortener',
    h1: 'Expiring Short Link',
    metaDescription: 'Create temporary short links that automatically deactivate after a chosen date or click count.',
    keywords: ['expiring short link', 'expiring url shortener', 'temporary short link', 'self-destruct link'],
  },
  {
    id: 'us-password',
    toolSlug: 'url-shortener',
    operationSlug: 'password-protected-link',
    status: 'ready',
    prefill: { showOptions: true, focusField: 'password' },
    title: 'Password-Protected Short Link | URL Shortener',
    h1: 'Password-Protected Short Link',
    metaDescription: 'Lock shortened URLs behind a passphrase before redirecting visitors to your destination.',
    keywords: ['password protected short link', 'private short url', 'lock url'],
  },
  {
    id: 'us-one-time',
    toolSlug: 'url-shortener',
    operationSlug: 'one-time-short-link',
    status: 'ready',
    prefill: { showOptions: true, formIsOneTime: true },
    title: 'One-Time Burn-After-Click Link | URL Shortener',
    h1: 'One-Time Burn-After-Click Link',
    metaDescription: 'Generate single-use short URLs that expire immediately after the first visitor opens them.',
    keywords: ['one time short link', 'one time url', 'burn after reading link', 'single use short link'],
  },
  {
    id: 'us-utm',
    toolSlug: 'url-shortener',
    operationSlug: 'utm-link-builder',
    status: 'ready',
    prefill: { showOptions: true, focusField: 'utm' },
    title: 'Short Link with UTM Builder | URL Shortener',
    h1: 'Short Link with UTM Builder',
    metaDescription: 'Append campaign UTM source, medium, and name parameters automatically when shortening URLs.',
    keywords: ['utm short link', 'campaign link shortener', 'utm url builder'],
  },
  // --- Batch 4: timezone-converter (6 ready) ---
  {
    id: 'tz-est-ist',
    toolSlug: 'timezone-converter',
    operationSlug: 'est-to-ist',
    status: 'ready',
    prefill: { activeTab: 'convert', sourceZone: 'America/New_York', targetZones: ['Asia/Kolkata'] },
    title: 'EST to IST Converter | Time Zone Converter',
    h1: 'Convert EST to IST',
    metaDescription: 'Convert Eastern Time (EST/EDT) to India Standard Time (IST) live with daylight saving awareness and a slider.',
    keywords: ['est to ist', 'convert est to ist', 'est to ist time converter', 'new york to india time'],
  },
  {
    id: 'tz-pst-ist',
    toolSlug: 'timezone-converter',
    operationSlug: 'pst-to-ist',
    status: 'ready',
    prefill: { activeTab: 'convert', sourceZone: 'America/Los_Angeles', targetZones: ['Asia/Kolkata'] },
    title: 'PST to IST Converter | Time Zone Converter',
    h1: 'Convert PST to IST',
    metaDescription: 'Convert Pacific Time (PST/PDT) to India Standard Time (IST) accurately for calls and remote schedules.',
    keywords: ['pst to ist', 'convert pst to ist', 'pacific time to ist', 'california to india time'],
  },
  {
    id: 'tz-utc-ist',
    toolSlug: 'timezone-converter',
    operationSlug: 'utc-to-ist',
    status: 'ready',
    prefill: { activeTab: 'convert', sourceZone: 'UTC', targetZones: ['Asia/Kolkata'] },
    title: 'UTC to IST Converter | Time Zone Converter',
    h1: 'Convert UTC to IST',
    metaDescription: 'Translate Coordinated Universal Time (UTC) timestamps and logs cleanly into India Standard Time (IST).',
    keywords: ['utc to ist', 'convert utc to ist', 'gmt to ist time'],
  },
  {
    id: 'tz-ist-est',
    toolSlug: 'timezone-converter',
    operationSlug: 'ist-to-est',
    status: 'ready',
    prefill: { activeTab: 'convert', sourceZone: 'Asia/Kolkata', targetZones: ['America/New_York'] },
    title: 'IST to EST Converter | Time Zone Converter',
    h1: 'Convert IST to EST',
    metaDescription: 'Convert India Standard Time (IST) to US Eastern Time (EST/EDT) with instant working-hour comparison.',
    keywords: ['ist to est', 'convert ist to est', 'india time to new york time'],
  },
  {
    id: 'tz-world-clock',
    toolSlug: 'timezone-converter',
    operationSlug: 'world-clock',
    status: 'ready',
    prefill: { activeTab: 'clock' },
    title: 'Live World Clock | Time Zone Converter',
    h1: 'Live World Clock',
    metaDescription: 'Track live local times, UTC offsets, and daylight saving status across major global cities.',
    keywords: ['world clock', 'live world time', 'global cities clock'],
  },
  {
    id: 'tz-meeting-planner',
    toolSlug: 'timezone-converter',
    operationSlug: 'meeting-time-planner',
    status: 'ready',
    prefill: { activeTab: 'planner' },
    title: 'Meeting Time Zone Planner | Time Zone Converter',
    h1: 'Time Zone Meeting Planner',
    metaDescription: 'Find overlapping business hours across global teams to schedule international meetings effortlessly.',
    keywords: ['meeting planner timezone', 'global meeting time finder', 'team timezone overlap'],
  },
  // --- Batch 4: temp-email (2 ready) ---
  {
    id: 'te-disposable-inbox',
    toolSlug: 'temp-email',
    operationSlug: 'disposable-email-inbox',
    status: 'ready',
    prefill: { showCustomModal: false },
    title: 'Disposable Temporary Email Inbox | Temp Email',
    h1: 'Disposable Temporary Email Inbox',
    metaDescription: 'Generate an instant anonymous disposable email address with live inbox refresh and automatic expiry.',
    keywords: ['disposable email', 'temp mail inbox', 'temporary email generator', 'throwaway email'],
  },
  {
    id: 'te-custom-alias',
    toolSlug: 'temp-email',
    operationSlug: 'custom-temp-email',
    status: 'ready',
    prefill: { showCustomModal: true },
    title: 'Create Custom Temporary Email | Temp Email',
    h1: 'Create Custom Temporary Email',
    metaDescription: 'Pick a custom username and domain for a private temporary email inbox without registration.',
    keywords: ['custom temp email', 'custom disposable email', 'choose temporary email address'],
  },
  // --- Batch 4: clipboard (2 ready) ---
  {
    id: 'cb-share-text',
    toolSlug: 'clipboard',
    operationSlug: 'share-text-online',
    status: 'ready',
    prefill: { activeTab: 'text' },
    title: 'Share Text & Snippets Online | Online Clipboard',
    h1: 'Share Text & Snippets Online',
    metaDescription: 'Paste and sync encrypted text notes, links, and code snippets across devices via a short code or QR.',
    keywords: ['share text online', 'online text clipboard', 'copy paste between devices'],
  },
  {
    id: 'cb-file-sharing',
    toolSlug: 'clipboard',
    operationSlug: 'online-file-sharing',
    status: 'ready',
    prefill: { activeTab: 'files' },
    title: 'Instant Cross-Device File Sharing | Online Clipboard',
    h1: 'Instant Cross-Device File Sharing',
    metaDescription: 'Send photos, archives, and documents directly between phone and desktop using an instant clipboard code.',
    keywords: ['online file sharing', 'send files across devices', 'share files online clipboard'],
  },
  // --- Batch 4: color-studio (5 ready) ---
  {
    id: 'cs-hex-rgb',
    toolSlug: 'color-studio',
    operationSlug: 'hex-to-rgb-converter',
    status: 'ready',
    prefill: { module: 'picker' },
    title: 'HEX to RGB Color Converter | Color Studio',
    h1: 'HEX to RGB Color Converter',
    metaDescription: 'Convert HEX, RGB, HSL, HSV, and CMYK color values live with precision swatches and CSS copy buttons.',
    keywords: ['hex to rgb', 'rgb to hex', 'color format converter', 'hex color picker'],
  },
  {
    id: 'cs-extract-image',
    toolSlug: 'color-studio',
    operationSlug: 'extract-colors-from-image',
    status: 'ready',
    prefill: { module: 'extractor' },
    title: 'Extract Colors from Image | Color Studio',
    h1: 'Extract Colors from Image',
    metaDescription: 'Sample dominant colors and build balanced palettes directly from any uploaded photo or illustration.',
    keywords: ['extract colors from image', 'image color palette extractor', 'pick color from image'],
  },
  {
    id: 'cs-css-gradient',
    toolSlug: 'color-studio',
    operationSlug: 'css-gradient-generator',
    status: 'ready',
    prefill: { module: 'gradient' },
    title: 'CSS Gradient Generator | Color Studio',
    h1: 'CSS Gradient Generator',
    metaDescription: 'Design smooth linear and radial multi-stop CSS gradients with live angle control and instant code export.',
    keywords: ['css gradient generator', 'linear gradient maker', 'gradient css code'],
  },
  {
    id: 'cs-wcag-contrast',
    toolSlug: 'color-studio',
    operationSlug: 'wcag-contrast-checker',
    status: 'ready',
    prefill: { module: 'contrast' },
    title: 'WCAG Color Contrast Checker | Color Studio',
    h1: 'WCAG Color Contrast Checker',
    metaDescription: 'Test foreground and background color contrast ratios against WCAG AA and AAA accessibility thresholds.',
    keywords: ['wcag contrast checker', 'color contrast ratio', 'accessibility color checker'],
  },
  {
    id: 'cs-palette-generator',
    toolSlug: 'color-studio',
    operationSlug: 'color-palette-generator',
    status: 'ready',
    prefill: { module: 'palette' },
    title: 'Color Palette Generator | Color Studio',
    h1: 'Color Palette Generator',
    metaDescription: 'Create cohesive harmonious color palettes with lockable swatches and CSS variable exports.',
    keywords: ['color palette generator', 'color scheme maker', 'design palette generator'],
  },
  // --- Batch 4: device-studio (6 ready) ---
  {
    id: 'ds-webcam',
    toolSlug: 'device-studio',
    operationSlug: 'online-webcam-test',
    status: 'ready',
    prefill: { module: 'webcam' },
    title: 'Online Webcam & Camera Test | Device Studio',
    h1: 'Online Webcam & Camera Test',
    metaDescription: 'Verify webcam video clarity, resolution, frame rate, and snapshots right inside your browser.',
    keywords: ['webcam test', 'online camera test', 'test my webcam'],
  },
  {
    id: 'ds-mic',
    toolSlug: 'device-studio',
    operationSlug: 'online-mic-test',
    status: 'ready',
    prefill: { module: 'microphone' },
    title: 'Online Microphone Test | Device Studio',
    h1: 'Online Microphone Test',
    metaDescription: 'Check microphone input levels, live waveform feedback, and loopback playback before joining calls.',
    keywords: ['mic test', 'microphone test online', 'test my microphone'],
  },
  {
    id: 'ds-speaker',
    toolSlug: 'device-studio',
    operationSlug: 'speaker-sound-test',
    status: 'ready',
    prefill: { module: 'speaker' },
    title: 'Speaker & Headphone Audio Test | Device Studio',
    h1: 'Speaker & Headphone Audio Test',
    metaDescription: 'Test left/right stereo channels, frequency sweep tones, and headphone output directly in the browser.',
    keywords: ['speaker test', 'headphone left right test', 'audio output test'],
  },
  {
    id: 'ds-speed',
    toolSlug: 'device-studio',
    operationSlug: 'internet-speed-test',
    status: 'ready',
    prefill: { module: 'speed' },
    title: 'Internet Speed Test | Device Studio',
    h1: 'Internet Speed Test',
    metaDescription: 'Measure real-time download throughput, upload bandwidth, latency, and connection jitter.',
    keywords: ['internet speed test', 'bandwidth speed test', 'wifi speed checker'],
  },
  {
    id: 'ds-ip',
    toolSlug: 'device-studio',
    operationSlug: 'check-my-ip-address',
    status: 'ready',
    prefill: { module: 'ip' },
    title: 'Public IP Address Lookup | Device Studio',
    h1: 'Public IP Address Lookup',
    metaDescription: 'View your current public IPv4 or IPv6 address, ISP details, and browser network diagnostics.',
    keywords: ['what is my ip', 'check my ip address', 'public ip lookup'],
  },
  {
    id: 'ds-screen',
    toolSlug: 'device-studio',
    operationSlug: 'screen-share-test',
    status: 'ready',
    prefill: { module: 'screen' },
    title: 'Screen Sharing & Display Test | Device Studio',
    h1: 'Screen Sharing & Display Test',
    metaDescription: 'Preview screen capture permissions, display resolution, and frame rate before presenting online.',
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
    title: 'Edit Photo EXIF Metadata | Photo Metadata Viewer & Remover',
    h1: 'Edit Photo EXIF Metadata',
    metaDescription: 'Edit camera and author EXIF fields directly on photos before export.',
    keywords: ['edit exif metadata', 'modify exif tags'],
  },
  {
    id: 'pdf-compress-100kb',
    toolSlug: 'pdf-compress',
    operationSlug: 'compress-pdf-to-100kb',
    status: 'needs-feature',
    prefill: { targetSizeKb: 100 },
    title: 'Compress PDF to 100 KB | PDF Compress',
    h1: 'Compress PDF to 100 KB',
    metaDescription: 'Reduce PDF file size to a strict 100 KB target budget.',
    keywords: ['compress pdf to 100kb', 'reduce pdf under 100 kb'],
  },
  {
    id: 'pdf-organize-pages',
    toolSlug: 'pdf-organize',
    operationSlug: 'organize-pdf-pages',
    status: 'needs-feature',
    prefill: {},
    title: 'Organize PDF Pages Online | PDF Organize',
    h1: 'Organize PDF Pages Online',
    metaDescription: 'Reorder, rotate, and delete pages inside any PDF document directly in your browser.',
    keywords: ['organize pdf pages', 'reorder pdf pages', 'rearrange pdf'],
  },
  {
    id: 'pdf-organize-reverse',
    toolSlug: 'pdf-organize',
    operationSlug: 'reverse-pdf-pages',
    status: 'needs-feature',
    prefill: { action: 'reverse' },
    title: 'Reverse PDF Page Order | PDF Organize',
    h1: 'Reverse PDF Page Order',
    metaDescription: 'Flip the page sequence of any PDF from last page to first in one click.',
    keywords: ['reverse pdf pages', 'flip pdf page order', 'reverse order pdf'],
  },
  {
    id: 'pdf-organize-rotate-all',
    toolSlug: 'pdf-organize',
    operationSlug: 'rotate-all-pdf-pages',
    status: 'needs-feature',
    prefill: { action: 'rotate-all-right' },
    title: 'Rotate All PDF Pages | PDF Organize',
    h1: 'Rotate All PDF Pages',
    metaDescription: 'Rotate every page or selected pages of a scanned PDF cleanly in your browser.',
    keywords: ['rotate all pdf pages', 'rotate scanned pdf', 'fix sideways pdf pages'],
  },
  {
    id: 'pdf-crop-main',
    toolSlug: 'pdf-crop',
    operationSlug: 'crop-pdf',
    status: 'needs-feature',
    prefill: { section: 'crop' },
    title: 'Crop PDF Online | PDF Crop',
    h1: 'Crop PDF Online',
    metaDescription: 'Trim PDF page margins visually or by millimeter/percentage values directly in your browser.',
    keywords: ['crop pdf', 'trim pdf pages', 'pdf page cropper'],
  },
  {
    id: 'pdf-crop-margins',
    toolSlug: 'pdf-crop',
    operationSlug: 'crop-pdf-margins',
    status: 'needs-feature',
    prefill: { section: 'crop', equalMarginMm: 10 },
    title: 'Crop PDF Margins | PDF Crop',
    h1: 'Crop PDF Margins',
    metaDescription: 'Remove excess white borders or scanner margins from PDF pages with precision.',
    keywords: ['crop pdf margins', 'remove pdf borders', 'trim pdf margins'],
  },
  {
    id: 'pdf-crop-rotate-pages',
    toolSlug: 'pdf-crop',
    operationSlug: 'rotate-pdf-pages',
    status: 'needs-feature',
    prefill: { section: 'rotate', rotation: 90 },
    title: 'Rotate PDF Pages | PDF Crop',
    h1: 'Rotate PDF Pages',
    metaDescription: 'Rotate all, selected, odd, even, or landscape PDF pages by 90 or 180 degrees in your browser.',
    keywords: ['rotate pdf pages', 'turn pdf pages', 'rotate pdf orientation'],
  },
  {
    id: 'pdf-crop-rotate-90',
    toolSlug: 'pdf-crop',
    operationSlug: 'rotate-pdf-90-degrees',
    status: 'needs-feature',
    prefill: { section: 'rotate', rotation: 90 },
    title: 'Rotate PDF 90 Degrees | PDF Crop',
    h1: 'Rotate PDF 90 Degrees',
    metaDescription: 'Turn sideways PDF pages 90 degrees left or right cleanly without uploading files.',
    keywords: ['rotate pdf 90 degrees', 'rotate pdf clockwise', 'fix sideways pdf'],
  },
  {
    id: 'dl-json-toml',
    toolSlug: 'datalens',
    operationSlug: 'json-to-toml',
    status: 'needs-feature',
    prefill: { activeFormat: 'json', convertTo: 'toml' },
    title: 'Convert JSON to TOML | DataLens',
    h1: 'Convert JSON to TOML',
    metaDescription: 'Convert JSON objects cleanly into TOML configuration syntax.',
    keywords: ['json to toml', 'convert json to toml'],
  },
];

export function getReadyOperations(includeAirvault = false): OperationConfig[] {
  return OPERATIONS_CONFIG.filter(op => {
    if (op.status !== 'ready') return false;
    const tool = resolveToolConfig(op.toolSlug, includeAirvault);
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
  operationSlug: string,
  includeAirvault = false
): OperationConfig | undefined {
  const tool = resolveToolConfig(toolSlugOrAlias, includeAirvault);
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
  pathname: string,
  includeAirvault = false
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

  // Legacy /convert/<pair> maps to file-converter
  if (firstSeg === 'convert') {
    return { kind: 'tool', toolSlug: 'file-converter' };
  }

  const resolvedTool = resolveToolConfig(firstSeg, includeAirvault);
  if (!resolvedTool) {
    return { kind: 'not-found' };
  }

  if (segments.length === 1) {
    return { kind: 'tool', toolSlug: resolvedTool.slug };
  }

  const secondSeg = segments[1];
  const readyOp = resolveReadyOperation(resolvedTool.slug, secondSeg, includeAirvault);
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
  pathname?: string,
  includeAirvault = false
): OperationConfig | null {
  const path = pathname !== undefined
    ? pathname
    : (typeof window !== 'undefined' ? window.location.pathname : '/');
  const res = resolveOperationRouteFromPath(path, includeAirvault);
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

  targetDoc.title = op.title;
  upsertMetaTag(targetDoc, 'name', 'description', op.metaDescription);
  upsertMetaTag(targetDoc, 'property', 'og:title', op.title);
  upsertMetaTag(targetDoc, 'property', 'og:description', op.metaDescription);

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
