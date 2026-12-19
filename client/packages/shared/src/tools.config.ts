// packages/shared/src/tools.config.ts

export type CentralToolStatus = 'live' | 'beta' | 'hidden';

export interface SubToolRouteConfig {
  slug: string;
  route: string;
  title: string;
  aliases?: readonly string[];
}

export interface ToolRouteConfig {
  id: string;
  slug: string;
  route: string;
  title: string;
  category: string;
  status: CentralToolStatus;
  aliases: readonly string[];
  subTools?: readonly SubToolRouteConfig[];
}

/**
 * Single source of truth for all Acklet tool slugs, routes, titles, and statuses.
 * Canonical slugs are lowercase and hyphenated and map to:
 * - Production: https://tools.acklet.com/<slug>
 * - Local dev:  http://tools.localhost:4200/<slug>
 */
export const TOOLS_CONFIG: readonly ToolRouteConfig[] = [
  {
    id: 'clipboard',
    slug: 'clipboard',
    route: '/clipboard',
    title: 'Online Clipboard',
    category: 'Utilities',
    status: 'live',
    aliases: ['online-clipboard'],
  },
  {
    id: 'qr',
    slug: 'qr-generator',
    route: '/qr-generator',
    title: 'QR Code Generator',
    category: 'Utilities',
    status: 'live',
    aliases: ['qr'],
  },
  {
    id: 'datalens',
    slug: 'datalens',
    route: '/datalens',
    title: 'DataLens',
    category: 'Developer',
    status: 'live',
    aliases: ['data-lens', 'json-formatter'],
  },
  {
    id: 'barcode',
    slug: 'barcode-generator',
    route: '/barcode-generator',
    title: 'Barcode Generator',
    category: 'Utilities',
    status: 'live',
    aliases: ['barcode'],
  },
  {
    id: 'colorstudio',
    slug: 'color-studio',
    route: '/color-studio',
    title: 'Color Studio',
    category: 'Design',
    status: 'live',
    aliases: ['colorstudio'],
    subTools: [
      { slug: 'color-picker', route: '/color-studio/color-picker', title: 'Color Picker', aliases: ['picker'] },
      { slug: 'image-extractor', route: '/color-studio/image-extractor', title: 'Image Extractor', aliases: ['extractor'] },
      { slug: 'gradient-generator', route: '/color-studio/gradient-generator', title: 'Gradient Generator', aliases: ['gradient'] },
      { slug: 'contrast-checker', route: '/color-studio/contrast-checker', title: 'Contrast Checker', aliases: ['contrast'] },
      { slug: 'palette-generator', route: '/color-studio/palette-generator', title: 'Palette Generator', aliases: ['palette'] },
      { slug: 'vision-simulator', route: '/color-studio/vision-simulator', title: 'Vision Simulator', aliases: ['simulator'] },
    ],
  },
  {
    id: 'devicestudio',
    slug: 'device-studio',
    route: '/device-studio',
    title: 'Device Studio',
    category: 'Diagnostics',
    status: 'live',
    aliases: ['devicestudio'],
    subTools: [
      { slug: 'webcam', route: '/device-studio/webcam', title: 'Webcam Test', aliases: ['webcam-test', 'camera'] },
      { slug: 'microphone', route: '/device-studio/microphone', title: 'Microphone Test', aliases: ['mic-test', 'microphone-test', 'mic'] },
      { slug: 'speaker', route: '/device-studio/speaker', title: 'Speaker & Audio', aliases: ['speaker-test', 'audio-test', 'audio'] },
      { slug: 'speed', route: '/device-studio/speed', title: 'Internet Speed', aliases: ['speed-test'] },
      { slug: 'ip', route: '/device-studio/ip', title: 'Public IP Lookup', aliases: ['ip-lookup', 'ip-checker'] },
      { slug: 'screen', route: '/device-studio/screen', title: 'Screen Sharing', aliases: ['screen-test', 'screenshare-test'] },
      { slug: 'history', route: '/device-studio/history', title: 'Diagnostic History & Reports', aliases: ['reports', 'diagnostic-history'] },
    ],
  },
  {
    id: 'temp-email',
    slug: 'temp-email',
    route: '/temp-email',
    title: 'Temporary Email',
    category: 'Utilities',
    status: 'live',
    aliases: ['temp-mail', 'tempmail', 'mail'],
  },
  {
    id: 'urlshortener',
    slug: 'url-shortener',
    route: '/url-shortener',
    title: 'URL Shortener',
    category: 'Links/Web',
    status: 'live',
    aliases: ['urlshortener', 'short'],
  },
  {
    id: 'timezone-converter',
    slug: 'timezone-converter',
    route: '/timezone-converter',
    title: 'Time Zone Converter',
    category: 'Utilities',
    status: 'live',
    aliases: ['timezone', 'tz'],
  },
  {
    id: 'file-converter',
    slug: 'file-converter',
    route: '/file-converter',
    title: 'File Converter',
    category: 'Converters',
    status: 'live',
    aliases: ['converter', 'document-converter'],
  },
  {
    id: 'image-converter',
    slug: 'image-converter',
    route: '/image-converter',
    title: 'Image Converter',
    category: 'Converters',
    status: 'live',
    aliases: ['img-converter'],
  },
  {
    id: 'image-compressor',
    slug: 'image-compressor',
    route: '/image-compressor',
    title: 'Image Compressor',
    category: 'Media',
    status: 'live',
    aliases: ['imagecompressor', 'img-compressor'],
  },
  {
    id: 'watermark-remover',
    slug: 'watermark-remover',
    route: '/watermark-remover',
    title: 'Watermark Remover',
    category: 'Media',
    status: 'live',
    aliases: ['watermark'],
  },
  {
    id: 'passport-photo',
    slug: 'passport-photo',
    route: '/passport-photo',
    title: 'Passport & ID Photo Resizer',
    category: 'Images & Media',
    status: 'live',
    aliases: ['passport', 'passport-resizer'],
  },
  {
    id: 'photo-metadata',
    slug: 'photo-metadata',
    route: '/photo-metadata',
    title: 'Photo Metadata Viewer & Remover',
    category: 'Images & Media',
    status: 'live',
    aliases: ['photo-metadata-viewer', 'metadata-remover', 'exif-remover'],
  },
  {
    id: 'pdf-merge',
    slug: 'pdf-merge',
    route: '/pdf-merge',
    title: 'PDF Merge',
    category: 'Documents',
    status: 'live',
    aliases: ['merge-pdf'],
  },
  {
    id: 'pdf-split',
    slug: 'pdf-split',
    route: '/pdf-split',
    title: 'PDF Split',
    category: 'Documents',
    status: 'live',
    aliases: ['split-pdf'],
  },
  {
    id: 'pdf-compress',
    slug: 'pdf-compress',
    route: '/pdf-compress',
    title: 'PDF Compress',
    category: 'Documents',
    status: 'live',
    aliases: ['compress-pdf'],
  },
  {
    id: 'pdf-organize',
    slug: 'pdf-organize',
    route: '/pdf-organize',
    title: 'PDF Organize',
    category: 'Documents',
    status: 'live',
    aliases: ['organize-pdf'],
  },
  {
    id: 'pdf-crop',
    slug: 'pdf-crop',
    route: '/pdf-crop',
    title: 'PDF Crop',
    category: 'Documents',
    status: 'live',
    aliases: ['crop-pdf'],
  },
  {
    id: 'audio-trimmer',
    slug: 'audio-trimmer',
    route: '/audio-trimmer',
    title: 'Audio Trimmer',
    category: 'Audio & Media',
    status: 'live',
    aliases: ['trim-audio'],
  },
  {
    id: 'audio-converter',
    slug: 'audio-converter',
    route: '/audio-converter',
    title: 'Audio Converter',
    category: 'Audio & Media',
    status: 'live',
    aliases: [],
  },
];

/** Soft-disabled legacy tool config (excluded unless AIRVAULT_ENABLED is true). */
export const AIRVAULT_TOOL_CONFIG: ToolRouteConfig = {
  id: 'airvault',
  slug: 'airvault',
  route: '/airvault',
  title: 'AirVault',
  category: 'Productivity',
  status: 'hidden',
  aliases: ['air-vault'],
};

export function getActiveToolsConfig(includeAirvault = false): readonly ToolRouteConfig[] {
  return includeAirvault ? [...TOOLS_CONFIG, AIRVAULT_TOOL_CONFIG] : TOOLS_CONFIG;
}

export function resolveToolConfig(slugOrAlias: string, includeAirvault = false): ToolRouteConfig | undefined {
  const normalized = slugOrAlias.toLowerCase().trim().replace(/^\/+|\/+$/g, '');
  if (!normalized) return undefined;

  const list = getActiveToolsConfig(includeAirvault);
  for (const tool of list) {
    if (
      tool.slug === normalized ||
      tool.id === normalized ||
      tool.aliases.includes(normalized)
    ) {
      return tool;
    }
  }
  return undefined;
}

export function getCanonicalToolSlug(slugOrAlias: string, includeAirvault = false): string | undefined {
  return resolveToolConfig(slugOrAlias, includeAirvault)?.slug;
}

export function getAllToolRoutes(includeSubTools = true, includeAirvault = false): string[] {
  const routes: string[] = [];
  for (const tool of getActiveToolsConfig(includeAirvault)) {
    routes.push(tool.route);
    if (includeSubTools && tool.subTools) {
      for (const sub of tool.subTools) {
        routes.push(sub.route);
      }
    }
  }
  return routes;
}
