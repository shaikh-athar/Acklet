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
    title: 'tools.clipboard.name',
    category: 'Utilities',
    status: 'live',
    aliases: ['online-clipboard'],
  },
  {
    id: 'qr',
    slug: 'qr-generator',
    route: '/qr-generator',
    title: 'tools.qr-generator.name',
    category: 'Utilities',
    status: 'live',
    aliases: ['qr'],
  },
  {
    id: 'datalens',
    slug: 'datalens',
    route: '/datalens',
    title: 'tools.datalens.name',
    category: 'Developer',
    status: 'live',
    aliases: ['data-lens', 'json-formatter'],
  },
  {
    id: 'barcode',
    slug: 'barcode-generator',
    route: '/barcode-generator',
    title: 'tools.barcode-generator.name',
    category: 'Utilities',
    status: 'live',
    aliases: ['barcode'],
  },
  {
    id: 'colorstudio',
    slug: 'color-studio',
    route: '/color-studio',
    title: 'tools.color-studio.name',
    category: 'Design',
    status: 'live',
    aliases: ['colorstudio'],
    subTools: [
      { slug: 'color-picker', route: '/color-studio/color-picker', title: 'tools.color-studio/color-picker.name', aliases: ['picker'] },
      { slug: 'image-extractor', route: '/color-studio/image-extractor', title: 'tools.color-studio/image-extractor.name', aliases: ['extractor'] },
      { slug: 'gradient-generator', route: '/color-studio/gradient-generator', title: 'tools.color-studio/gradient-generator.name', aliases: ['gradient'] },
      { slug: 'contrast-checker', route: '/color-studio/contrast-checker', title: 'tools.color-studio/contrast-checker.name', aliases: ['contrast'] },
      { slug: 'palette-generator', route: '/color-studio/palette-generator', title: 'tools.color-studio/palette-generator.name', aliases: ['palette'] },
      { slug: 'vision-simulator', route: '/color-studio/vision-simulator', title: 'tools.color-studio/vision-simulator.name', aliases: ['simulator'] },
    ],
  },
  {
    id: 'devicestudio',
    slug: 'device-studio',
    route: '/device-studio',
    title: 'tools.device-studio.name',
    category: 'Diagnostics',
    status: 'live',
    aliases: ['devicestudio'],
    subTools: [
      { slug: 'webcam', route: '/device-studio/webcam', title: 'tools.device-studio/webcam.name', aliases: ['webcam-test', 'camera'] },
      { slug: 'microphone', route: '/device-studio/microphone', title: 'tools.device-studio/microphone.name', aliases: ['mic-test', 'microphone-test', 'mic'] },
      { slug: 'speaker', route: '/device-studio/speaker', title: 'tools.device-studio/speaker.name', aliases: ['speaker-test', 'audio-test', 'audio'] },
      { slug: 'speed', route: '/device-studio/speed', title: 'tools.device-studio/speed.name', aliases: ['speed-test'] },
      { slug: 'ip', route: '/device-studio/ip', title: 'tools.device-studio/ip.name', aliases: ['ip-lookup', 'ip-checker'] },
      { slug: 'screen', route: '/device-studio/screen', title: 'tools.device-studio/screen.name', aliases: ['screen-test', 'screenshare-test'] },
      { slug: 'history', route: '/device-studio/history', title: 'tools.device-studio/history.name', aliases: ['reports', 'diagnostic-history'] },
    ],
  },
  {
    id: 'temp-email',
    slug: 'temp-email',
    route: '/temp-email',
    title: 'tools.temp-email.name',
    category: 'Utilities',
    status: 'live',
    aliases: ['temp-mail', 'tempmail', 'mail'],
  },
  {
    id: 'urlshortener',
    slug: 'url-shortener',
    route: '/url-shortener',
    title: 'tools.url-shortener.name',
    category: 'Links/Web',
    status: 'live',
    aliases: ['urlshortener', 'short'],
  },
  {
    id: 'timezone-converter',
    slug: 'timezone-converter',
    route: '/timezone-converter',
    title: 'tools.timezone-converter.name',
    category: 'Utilities',
    status: 'live',
    aliases: ['timezone', 'tz'],
  },
  {
    id: 'file-converter',
    slug: 'file-converter',
    route: '/file-converter',
    title: 'tools.file-converter.name',
    category: 'Converters',
    status: 'live',
    aliases: ['converter', 'document-converter'],
  },
  {
    id: 'image-converter',
    slug: 'image-converter',
    route: '/image-converter',
    title: 'tools.image-converter.name',
    category: 'Converters',
    status: 'live',
    aliases: ['img-converter'],
  },
  {
    id: 'image-compressor',
    slug: 'image-compressor',
    route: '/image-compressor',
    title: 'tools.image-compressor.name',
    category: 'Media',
    status: 'live',
    aliases: ['imagecompressor', 'img-compressor'],
  },
  {
    id: 'background-remover',
    slug: 'background-remover',
    route: '/background-remover',
    title: 'tools.background-remover.name',
    category: 'Media',
    status: 'live',
    aliases: ['remove-bg'],
  },
  {
    id: 'watermark-remover',
    slug: 'watermark-remover',
    route: '/watermark-remover',
    title: 'tools.watermark-remover.name',
    category: 'Media',
    status: 'live',
    aliases: ['watermark'],
  },
  {
    id: 'passport-photo',
    slug: 'passport-photo',
    route: '/passport-photo',
    title: 'tools.passport-photo.name',
    category: 'Images & Media',
    status: 'live',
    aliases: ['passport', 'passport-resizer'],
  },
  {
    id: 'photo-metadata',
    slug: 'photo-metadata',
    route: '/photo-metadata',
    title: 'tools.photo-metadata.name',
    category: 'Images & Media',
    status: 'live',
    aliases: ['photo-metadata-viewer', 'metadata-remover', 'exif-remover'],
  },
  {
    id: 'pdf-merge',
    slug: 'pdf-merge',
    route: '/pdf-merge',
    title: 'tools.pdf-merge.name',
    category: 'Documents',
    status: 'live',
    aliases: ['merge-pdf'],
  },
  {
    id: 'pdf-split',
    slug: 'pdf-split',
    route: '/pdf-split',
    title: 'tools.pdf-split.name',
    category: 'Documents',
    status: 'live',
    aliases: ['split-pdf'],
  },
  {
    id: 'pdf-compress',
    slug: 'pdf-compress',
    route: '/pdf-compress',
    title: 'tools.pdf-compress.name',
    category: 'Documents',
    status: 'live',
    aliases: ['compress-pdf'],
  },
  {
    id: 'pdf-organize',
    slug: 'pdf-organize',
    route: '/pdf-organize',
    title: 'tools.pdf-organize.name',
    category: 'Documents',
    status: 'live',
    aliases: ['organize-pdf'],
  },
  {
    id: 'pdf-crop',
    slug: 'pdf-crop',
    route: '/pdf-crop',
    title: 'tools.pdf-crop.name',
    category: 'Documents',
    status: 'live',
    aliases: ['crop-pdf'],
  },
  {
    id: 'audio-trimmer',
    slug: 'audio-trimmer',
    route: '/audio-trimmer',
    title: 'tools.audio-trimmer.name',
    category: 'Audio & Media',
    status: 'live',
    aliases: ['trim-audio'],
  },
  {
    id: 'audio-converter',
    slug: 'audio-converter',
    route: '/audio-converter',
    title: 'tools.audio-converter.name',
    category: 'Audio & Media',
    status: 'live',
    aliases: [],
  },
  {
    id: 'translate-files',
    slug: 'translate-files',
    route: '/translate-files',
    title: 'Translate Files',
    category: 'Documents',
    status: 'live',
    aliases: ['file-translator'],
  },
  {
    id: 'compiler',
    slug: 'compiler',
    route: '/compiler',
    title: 'tools.compiler.name',
    category: 'Developer Tools',
    status: 'live',
    aliases: ['online-compiler'],
  },
  {
    id: 'resume-builder',
    slug: 'resume-builder',
    route: '/resume-builder',
    title: 'Resume Builder',
    category: 'Documents',
    status: 'live',
    aliases: ['resume', 'ats-resume-builder'],
  },
  {
    id: 'resume-checker',
    slug: 'resume-checker',
    route: '/resume-checker',
    title: 'tools.resume-checker.name',
    category: 'Documents',
    status: 'live',
    aliases: ['ats-checker', 'resume-ats-checker'],
  },
];

export function getActiveToolsConfig(): readonly ToolRouteConfig[] {
  return TOOLS_CONFIG;
}

export function resolveToolConfig(slugOrAlias: string): ToolRouteConfig | undefined {
  const normalized = slugOrAlias.toLowerCase().trim().replace(/^\/+|\/+$/g, '');
  if (!normalized) return undefined;

  const list = getActiveToolsConfig();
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

export function getCanonicalToolSlug(slugOrAlias: string): string | undefined {
  return resolveToolConfig(slugOrAlias)?.slug;
}

export function getAllToolRoutes(includeSubTools = true): string[] {
  const routes: string[] = [];
  for (const tool of getActiveToolsConfig()) {
    routes.push(tool.route);
    if (includeSubTools && tool.subTools) {
      for (const sub of tool.subTools) {
        routes.push(sub.route);
      }
    }
  }
  return routes;
}
