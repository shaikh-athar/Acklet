// client/apps/tool-docs/src/app/utils/tool-doc-quality.util.ts

import { ToolDocSection, ToolQualityCheckItem } from '../models/tool-doc.model';
import { isSectionEmpty } from './tool-doc-templates.util';

export interface ToolQualityInput {
  name: string;
  slug: string;
  tagline?: string;
  description?: string;
  websiteUrl?: string;
  launchUrl?: string;
  githubUrl?: string;
  documentationUrl?: string;
  logoUrl?: string;
  coverUrl?: string;
  seoTitle?: string;
  seoDescription?: string;
  slugAvailable?: boolean | null;
  docSections: ToolDocSection[];
}

export function isValidHttpOrMediaUrl(raw?: string): boolean {
  if (!raw || !raw.trim()) return true;
  const val = raw.trim();
  if (
    val.startsWith('/api/v1/tools/media/') ||
    val.startsWith('/api/v1/docs/media/') ||
    val.startsWith('/tools/') ||
    val.startsWith('/docs/')
  ) {
    return true;
  }
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isLocalhostWebUrl(raw?: string): boolean {
  if (!raw || !raw.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase();
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host.endsWith('.localhost'))
    );
  } catch {
    return false;
  }
}

export function isLikelyDirectImageUrl(raw?: string): boolean {
  if (!raw || !raw.trim()) return false;
  const val = raw.trim();
  if (
    val.startsWith('/api/v1/tools/media/') ||
    val.startsWith('/api/v1/docs/media/') ||
    val.startsWith('/assets/') ||
    val.startsWith('data:image/') ||
    val.startsWith('blob:')
  ) {
    return true;
  }
  try {
    const parsed = new URL(val);
    const pathname = parsed.pathname.toLowerCase();
    return /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)$/.test(pathname);
  } catch {
    return false;
  }
}

export function extractHostLabel(raw?: string): string {
  if (!raw || !raw.trim()) return 'Website';
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.replace(/^www\./, '');
    return parsed.port ? `${host}:${parsed.port}` : host;
  } catch {
    return raw.trim();
  }
}

export function isSupportedVideoUrl(raw?: string): boolean {
  if (!raw || !raw.trim()) return false;
  const val = raw.trim();
  if (val.startsWith('/api/v1/tools/media/') || val.startsWith('/api/v1/docs/media/')) return true;
  if (!isValidHttpOrMediaUrl(val)) return false;
  return (
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)[\w-]{6,}/i.test(val) ||
    /vimeo\.com\/(?:video\/)?\d+/i.test(val) ||
    /\.(mp4|webm)(\?.*)?$/i.test(val)
  );
}

export function buildToolQualityChecklist(input: ToolQualityInput): ToolQualityCheckItem[] {
  const items: ToolQualityCheckItem[] = [];

  // 1. Tool name
  items.push({
    id: 'name',
    label: 'Tool name is provided',
    status: input.name.trim().length > 0 ? 'pass' : 'error',
    message: input.name.trim().length > 0 ? 'Product name is set.' : 'Enter a clear tool name in Tool Information.',
    area: 'info'
  });

  // 2. Unique slug
  const slugOk = input.slug.trim().length > 0 && input.slugAvailable !== false;
  items.push({
    id: 'slug',
    label: 'URL slug is unique',
    status: !input.slug.trim() ? 'error' : input.slugAvailable === false ? 'error' : 'pass',
    message: !input.slug.trim()
      ? 'Provide a URL-safe slug (e.g. "datalens").'
      : input.slugAvailable === false
        ? `Slug "${input.slug}" is already used by another tool.`
        : `Public path: /t/${input.slug}`,
    area: 'info'
  });

  // 3. Description
  const hasDesc = Boolean(input.description?.trim() || input.tagline?.trim());
  items.push({
    id: 'description',
    label: 'Product description or tagline exists',
    status: hasDesc ? 'pass' : 'warning',
    message: hasDesc ? 'Summary information is ready.' : 'Add a short description or tagline so readers understand the product quickly.',
    area: 'info'
  });

  // 4. Official Website & Launch URL validation
  const websiteOk = isValidHttpOrMediaUrl(input.websiteUrl);
  items.push({
    id: 'website-url',
    label: 'Official website URL is valid',
    status: websiteOk ? 'pass' : 'error',
    message: websiteOk
      ? (input.websiteUrl?.trim() ? 'Official website URL is valid.' : 'Optional website link left empty.')
      : 'Use a full http:// or https:// official website URL.',
    area: 'info'
  });

  const launchOk = isValidHttpOrMediaUrl(input.launchUrl);
  items.push({
    id: 'launch-url',
    label: 'Launch URL is valid',
    status: launchOk ? 'pass' : 'error',
    message: launchOk
      ? (input.launchUrl?.trim() ? 'Launch URL is valid.' : 'Optional launch link left empty.')
      : 'Use a full http:// or https:// launch URL.',
    area: 'info'
  });

  // 5. Documentation sections non-empty check
  const nonEmptySections = input.docSections.filter(s => !isSectionEmpty(s));
  const emptySections = input.docSections.filter(s => isSectionEmpty(s));
  if (input.docSections.length === 0) {
    items.push({
      id: 'sections-present',
      label: 'Documentation sections populated',
      status: 'warning',
      message: 'No sections added yet. Add Overview, Key Features, or Getting Started in the Documentation Builder.',
      area: 'sections'
    });
  } else if (emptySections.length > 0) {
    items.push({
      id: 'sections-empty',
      label: 'All added sections have content',
      status: 'warning',
      message: `${emptySections.length} section(s) currently have only placeholder guidance and will be omitted until filled in.`,
      sectionId: emptySections[0].id,
      area: 'sections'
    });
  } else {
    items.push({
      id: 'sections-populated',
      label: 'Documentation sections populated',
      status: 'pass',
      message: `${nonEmptySections.length} section(s) ready to publish.`,
      area: 'sections'
    });
  }

  // 6. Image alt text
  let missingAltCount = 0;
  let missingAltSection: string | undefined;
  let badVideoSection: string | undefined;
  let badLinkSection: string | undefined;

  for (const sec of input.docSections) {
    if (sec.type === 'screenshots') {
      for (const shot of sec.screenshots || []) {
        if (shot.url.trim() && !shot.alt.trim()) {
          missingAltCount++;
          missingAltSection = missingAltSection || sec.id;
        }
      }
    }
    if (sec.type === 'custom') {
      for (const b of sec.blocks || []) {
        if ((b.type === 'image' || b.type === 'diagram') && b.url?.trim() && !b.alt?.trim()) {
          missingAltCount++;
          missingAltSection = missingAltSection || sec.id;
        }
        if (b.type === 'image' && b.images) {
          for (const img of b.images) {
            if (img.url.trim() && !img.alt.trim()) {
              missingAltCount++;
              missingAltSection = missingAltSection || sec.id;
            }
          }
        }
        if ((b.type === 'link_card' || b.type === 'button_cta' || b.type === 'presentation') && b.url?.trim() && !isValidHttpOrMediaUrl(b.url)) {
          badLinkSection = badLinkSection || sec.id;
        }
      }
    }
    if (sec.type === 'video_demo' && sec.videoUrl?.trim() && !isSupportedVideoUrl(sec.videoUrl)) {
      badVideoSection = badVideoSection || sec.id;
    }
    if (sec.type === 'cta') {
      if ((sec.ctaPrimaryUrl?.trim() && !isValidHttpOrMediaUrl(sec.ctaPrimaryUrl)) ||
          (sec.ctaSecondaryUrl?.trim() && !isValidHttpOrMediaUrl(sec.ctaSecondaryUrl))) {
        badLinkSection = badLinkSection || sec.id;
      }
    }
    if (sec.type === 'alternatives') {
      for (const alt of sec.alternatives || []) {
        if (alt.url?.trim() && !isValidHttpOrMediaUrl(alt.url)) {
          badLinkSection = badLinkSection || sec.id;
        }
      }
    }
    if (sec.type === 'integrations') {
      for (const item of sec.integrations || []) {
        if (item.url?.trim() && !isValidHttpOrMediaUrl(item.url)) {
          badLinkSection = badLinkSection || sec.id;
        }
      }
    }
    if (sec.type === 'security') {
      for (const item of sec.securityItems || []) {
        if (item.url?.trim() && !isValidHttpOrMediaUrl(item.url)) {
          badLinkSection = badLinkSection || sec.id;
        }
      }
    }
  }

  items.push({
    id: 'image-alt',
    label: 'Images include accessibility alt text',
    status: missingAltCount === 0 ? 'pass' : 'warning',
    message: missingAltCount === 0
      ? 'All screenshots and diagrams have alt descriptions.'
      : `${missingAltCount} image(s) are missing alt descriptions for screen readers.`,
    sectionId: missingAltSection,
    area: 'sections'
  });

  if (badVideoSection) {
    items.push({
      id: 'video-embed',
      label: 'Video embeds use supported links',
      status: 'error',
      message: 'Use a valid YouTube, Vimeo, or MP4/WebM video URL in the Video Demo section.',
      sectionId: badVideoSection,
      area: 'sections'
    });
  }

  if (badLinkSection) {
    items.push({
      id: 'links-valid',
      label: 'Section CTA & external links are valid',
      status: 'error',
      message: 'One or more section buttons or alternative links have an invalid URL (must start with http:// or https://).',
      sectionId: badLinkSection,
      area: 'sections'
    });
  }

  // 7. SEO title & description
  const hasSeo = Boolean(input.seoTitle?.trim() && input.seoDescription?.trim());
  items.push({
    id: 'seo',
    label: 'SEO title and meta description configured',
    status: hasSeo ? 'pass' : 'warning',
    message: hasSeo
      ? 'SEO metadata is configured for search results.'
      : 'Configure SEO title and description in Tool Information for stronger search snippets.',
    area: 'seo'
  });

  return items;
}
