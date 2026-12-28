import { describe, it, expect } from 'vitest';
import { getCandidateTools } from './capability-graph';
import { getAllTools, TOOL_REGISTRY } from './tools.manifest';
import type { ToolRegistryItem } from './models';

describe('Capability Graph (getCandidateTools)', () => {
  it('defines typed capabilities on every active tool manifest in getAllTools()', () => {
    const tools = getAllTools();
    expect(tools.length).toBeGreaterThanOrEqual(20);

    for (const tool of tools) {
      expect(tool.capabilities, `Missing capabilities on ${tool.slug}`).toBeDefined();
      expect(tool.capabilities!.accepts.length, `Empty accepts on ${tool.slug}`).toBeGreaterThan(0);
      expect(tool.capabilities!.produces.length, `Empty produces on ${tool.slug}`).toBeGreaterThan(0);
      expect(tool.capabilities!.tags.length, `Empty tags on ${tool.slug}`).toBeGreaterThan(0);
    }
  });

  it('PDF output: returns PDF-compatible tools and excludes current and dismissed tools', () => {
    const candidates = getCandidateTools('pdf', { currentToolId: 'pdf-merge' });
    const slugs = candidates.map((t) => t.slug);

    expect(slugs).not.toContain('pdf-merge');
    expect(slugs).toContain('pdf-compress');
    expect(slugs).toContain('pdf-split');
    expect(slugs).toContain('file-converter');
    expect(slugs).toContain('clipboard');

    // Every candidate must explicitly accept 'pdf'
    for (const candidate of candidates) {
      expect(candidate.capabilities?.accepts).toContain('pdf');
    }

    // Never include audio/image-only tools
    expect(slugs).not.toContain('image-compressor');
    expect(slugs).not.toContain('audio-trimmer');
    expect(slugs).not.toContain('url-shortener');

    // Excludes dismissed tools (by slug or id)
    const afterDismiss = getCandidateTools('pdf', {
      currentToolId: 'pdf-merge',
      dismissedToolIds: ['pdf-split', 'clipboard'],
    });
    const afterSlugs = afterDismiss.map((t) => t.slug);
    expect(afterSlugs).not.toContain('pdf-split');
    expect(afterSlugs).not.toContain('clipboard');
    expect(afterSlugs).toContain('pdf-compress');
  });

  it('Image output: returns image-compatible tools and respects currentToolId aliases', () => {
    const candidates = getCandidateTools('image', { currentToolId: 'img-converter' });
    const slugs = candidates.map((t) => t.slug);

    expect(slugs).not.toContain('image-converter');
    expect(slugs).toContain('image-compressor');
    expect(slugs).toContain('passport-photo');
    expect(slugs).toContain('photo-metadata');
    expect(slugs).toContain('watermark-remover');
    expect(slugs).toContain('color-studio');
    expect(slugs).toContain('clipboard');

    for (const candidate of candidates) {
      expect(candidate.capabilities?.accepts).toContain('image');
    }

    // Should not include PDF-only or audio-only tools
    expect(slugs).not.toContain('pdf-merge');
    expect(slugs).not.toContain('audio-converter');
  });

  it('URL and Text output: returns compatible link/text tools and excludes dismissed aliases', () => {
    const urlCandidates = getCandidateTools('url', { currentToolId: 'urlshortener' });
    const urlSlugs = urlCandidates.map((t) => t.slug);

    expect(urlSlugs).not.toContain('url-shortener');
    expect(urlSlugs).toContain('qr-generator');
    expect(urlSlugs).toContain('clipboard');
    expect(urlSlugs).toContain('barcode-generator');

    for (const candidate of urlCandidates) {
      expect(candidate.capabilities?.accepts).toContain('url');
    }

    // Dismissing via alias 'qr' must exclude 'qr-generator'
    const textCandidates = getCandidateTools('text', {
      currentToolId: 'json-formatter',
      dismissedToolIds: new Set(['qr']),
    });
    const textSlugs = textCandidates.map((t) => t.slug);

    expect(textSlugs).not.toContain('datalens');
    expect(textSlugs).not.toContain('qr-generator');
    expect(textSlugs).toContain('clipboard');
    expect(textSlugs).toContain('barcode-generator');
    expect(textSlugs).toContain('file-converter');
    expect(textSlugs).toContain('timezone-converter');

    for (const candidate of textCandidates) {
      expect(candidate.capabilities?.accepts).toContain('text');
    }
  });

  it('returns empty array for "none" output and ignores non-active tools', () => {
    expect(getCandidateTools('none', { currentToolId: 'device-studio' })).toEqual([]);

    const hiddenTool: ToolRegistryItem = {
      ...TOOL_REGISTRY['pdf-compress'],
      id: 'hidden-pdf-tool',
      slug: 'hidden-pdf-tool',
      status: 'hidden',
    };
    const results = getCandidateTools('pdf', {
      currentToolId: 'pdf-merge',
      tools: [hiddenTool, TOOL_REGISTRY['pdf-compress']],
    });
    expect(results.map((t) => t.id)).toEqual(['pdf-compress']);
  });
});
