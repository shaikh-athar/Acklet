// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  OPERATIONS_CONFIG,
  TOOLS_CONFIG,
  getReadyOperations,
  resolveOperationRouteFromPath,
  getCanonicalOperationUrl,
  applyOperationSeoTags,
  tKey,
} from './index';

describe('operations.config (Single Source of Truth & SEO)', () => {
  const readyOps = getReadyOperations();

  it('contains Batch 1 through Batch 4 ready operations (124 across all 20 active tools)', () => {
    expect(readyOps.length).toBe(124);
  });

  it('guarantees unique slugs, titles, H1s, and metaDescriptions across all operations', () => {
    const slugPairs = new Set<string>();
    const titles = new Set<string>();
    const h1s = new Set<string>();
    const metas = new Set<string>();
    const validToolSlugs = new Set(TOOLS_CONFIG.map(t => t.slug));

    for (const op of OPERATIONS_CONFIG) {
      expect(validToolSlugs.has(op.toolSlug)).toBe(true);
      expect(op.operationSlug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

      const pair = `${op.toolSlug}/${op.operationSlug}`;
      expect(slugPairs.has(pair)).toBe(false);
      slugPairs.add(pair);

      expect(titles.has(tKey(op.title))).toBe(false);
      titles.add(tKey(op.title));

      expect(h1s.has(tKey(op.h1))).toBe(false);
      h1s.add(tKey(op.h1));

      expect(metas.has(tKey(op.metaDescription))).toBe(false);
      metas.add(tKey(op.metaDescription));
    }
  });

  it('never includes "Acklet" in any operation browser title or H1', () => {
    for (const op of OPERATIONS_CONFIG) {
      expect(tKey(op.title).toLowerCase()).not.toContain('acklet');
      expect(tKey(op.h1).toLowerCase()).not.toContain('acklet');
    }
  });

  it('uses English-only ASCII keywords without Hindi or Hinglish markers', () => {
    const forbiddenHinglish = /\b(karo|kare|banana|banaye|chhota|kaise|hindi|me|mein)\b/i;
    for (const op of OPERATIONS_CONFIG) {
      expect(op.keywords.length).toBeGreaterThan(0);
      for (const kw of op.keywords) {
        expect(/^[\x20-\x7E]+$/.test(kw)).toBe(true);
        expect(forbiddenHinglish.test(kw)).toBe(false);
      }
    }
  });

  it('resolves valid operations, redirects unknown ops under valid tools, preserves subtools, and 404s unknown tools', () => {
    const valid = resolveOperationRouteFromPath('/image-compressor/compress-image-to-10-kb');
    expect(valid.kind).toBe('operation');
    if (valid.kind === 'operation') {
      expect(valid.toolSlug).toBe('image-compressor');
      expect(valid.operation.id).toBe('ic-10kb');
    }

    const redirect = resolveOperationRouteFromPath('/image-compressor/non-existent-operation');
    expect(redirect).toEqual({
      kind: 'redirect-to-tool',
      toolSlug: 'image-compressor',
      redirectPath: '/image-compressor',
    });

    // Batch 2, Batch 3, and Batch 4 operations resolve directly; needs-feature entries stay inactive
    const batch2Split = resolveOperationRouteFromPath('/pdf-split/extract-pdf-pages');
    expect(batch2Split.kind).toBe('operation');

    const batch2Audio = resolveOperationRouteFromPath('/audio-trimmer/iphone-ringtone-maker');
    expect(batch2Audio.kind).toBe('operation');

    const batch3Data = resolveOperationRouteFromPath('/datalens/json-formatter');
    expect(batch3Data.kind).toBe('operation');

    const batch3Qr = resolveOperationRouteFromPath('/qr-generator/wifi-qr-code');
    expect(batch3Qr.kind).toBe('operation');

    const batch3Barcode = resolveOperationRouteFromPath('/barcode-generator/code-128-barcode');
    expect(batch3Barcode.kind).toBe('operation');

    const batch3Shortener = resolveOperationRouteFromPath('/url-shortener/custom-short-link');
    expect(batch3Shortener.kind).toBe('operation');

    const batch3Watermark = resolveOperationRouteFromPath('/watermark-remover/remove-text-watermark');
    expect(batch3Watermark.kind).toBe('operation');

    const batch4Tz = resolveOperationRouteFromPath('/timezone-converter/est-to-ist');
    expect(batch4Tz.kind).toBe('operation');

    const batch4Mail = resolveOperationRouteFromPath('/temp-email/custom-temp-email');
    expect(batch4Mail.kind).toBe('operation');

    const batch4Clip = resolveOperationRouteFromPath('/clipboard/online-file-sharing');
    expect(batch4Clip.kind).toBe('operation');

    const batch4Color = resolveOperationRouteFromPath('/color-studio/hex-to-rgb-converter');
    expect(batch4Color.kind).toBe('operation');

    const batch4Device = resolveOperationRouteFromPath('/device-studio/online-webcam-test');
    expect(batch4Device.kind).toBe('operation');

    const deferredRedirect = resolveOperationRouteFromPath('/pdf-compress/compress-pdf-to-100kb');
    expect(deferredRedirect.kind).toBe('redirect-to-tool');

    const subTool = resolveOperationRouteFromPath('/color-studio/color-picker');
    expect(subTool).toEqual({ kind: 'tool', toolSlug: 'color-studio' });

    const qrSub = resolveOperationRouteFromPath('/qr-generator/view/abc123');
    expect(qrSub).toEqual({ kind: 'tool', toolSlug: 'qr-generator' });

    expect(resolveOperationRouteFromPath('/resume-builder/templates')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-builder',
    });
    expect(resolveOperationRouteFromPath('/resume-builder/input')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-builder',
    });
    expect(resolveOperationRouteFromPath('/resume-builder/start')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-builder',
    });
    expect(resolveOperationRouteFromPath('/resume-builder/start/template')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-builder',
    });
    expect(resolveOperationRouteFromPath('/resume-builder/output')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-builder',
    });
    expect(resolveOperationRouteFromPath('/resume-builder/cover-letter/new')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-builder',
    });
    expect(resolveOperationRouteFromPath('/resume-builder/cover-letter/result')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-builder',
    });
    expect(resolveOperationRouteFromPath('/resume-checker/analyze')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-checker',
    });
    expect(resolveOperationRouteFromPath('/resume-checker/report')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-checker',
    });
    expect(resolveOperationRouteFromPath('/resume-checker/position')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-checker',
    });
    expect(resolveOperationRouteFromPath('/resume-checker/template')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-checker',
    });
    expect(resolveOperationRouteFromPath('/resume-checker/ready')).toEqual({
      kind: 'tool',
      toolSlug: 'resume-checker',
    });

    const unknownTool = resolveOperationRouteFromPath('/not-a-real-tool/compress-to-10kb');
    expect(unknownTool).toEqual({ kind: 'not-found' });

    const hub = resolveOperationRouteFromPath('/');
    expect(hub).toEqual({ kind: 'hub' });
  });

  it('applies unique title, description, and canonical tags cleanly to document', () => {
    const op = readyOps[0];
    applyOperationSeoTags(op, document);

    expect(document.title).toBe(tKey(op.title));
    expect(document.title.toLowerCase()).not.toContain('acklet');
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(tKey(op.metaDescription));
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(getCanonicalOperationUrl(op));
  });

  it('keeps client/public/sitemap.xml synchronized with ready operations only', () => {
    const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
    const xml = fs.readFileSync(sitemapPath, 'utf-8');

    for (const op of readyOps) {
      expect(xml).toContain(`<loc>${getCanonicalOperationUrl(op)}</loc>`);
    }

    for (const op of OPERATIONS_CONFIG.filter(o => o.status !== 'ready')) {
      expect(xml).not.toContain(`<loc>${getCanonicalOperationUrl(op)}</loc>`);
    }
  });
});
