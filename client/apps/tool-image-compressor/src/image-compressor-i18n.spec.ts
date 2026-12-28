// @vitest-environment jsdom
import '@angular/compiler';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEnvironmentInjector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getOperationsForTool } from '@acklet/shared';
import { ToolI18nService } from '@acklet/tool-shell';
import {
  formatLocalizedBytes,
  registerCompressorI18n,
  resolveDeveloperPresetDescription,
  resolveDeveloperPresetLabel,
  resolveSystemProfileName,
  tc,
  tcArray,
  tcPlural,
} from './services/compressor-i18n.util';
import { IMAGE_COMPRESSOR_TOOL_CONFIG } from './tool.config';
import { determineHonestResult } from './services/honest-label.util';
import { calculateBeforeDownloadReport } from './services/download-report.util';

const readLocale = (code: string) =>
  JSON.parse(readFileSync(resolve(I18N_DIR, `${code}.json`), 'utf8'));

const SRC_DIR = resolve(__dirname);
const I18N_DIR = resolve(__dirname, '../../../public/assets/i18n');

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'codecs' || entry.name === 'node_modules') continue;
      out.push(...walkFiles(full));
    } else if (
      (entry.name.endsWith('.component.html') || entry.name.endsWith('.component.ts')) &&
      !entry.name.endsWith('.spec.ts')
    ) {
      out.push(full);
    }
  }
  return out;
}

function collectLeafKeys(obj: unknown, prefix = ''): string[] {
  if (typeof obj === 'string') return [prefix];
  if (Array.isArray(obj)) {
    return obj.flatMap((v, idx) => collectLeafKeys(v, `${prefix}[${idx}]`));
  }
  if (obj && typeof obj === 'object') {
    return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
      collectLeafKeys(v, prefix ? `${prefix}.${k}` : k)
    );
  }
  return [];
}

function extractInlineTemplates(tsSource: string): string[] {
  const templates: string[] = [];
  const rx = /template\s*:\s*`([\s\S]*?)`\s*(?:,|\n\s*(?:styles|styleUrls|changeDetection|host|encapsulation|imports|providers))/g;
  for (const m of tsSource.matchAll(rx)) {
    templates.push(m[1]);
  }
  return templates;
}

function stripBalancedControlFlow(input: string): string {
  let out = '';
  let i = 0;
  while (i < input.length) {
    const rest = input.slice(i);
    const match = rest.match(/^@(?:if|else\s+if|else|for|switch|case|default|empty|defer|placeholder|loading|error)\b/);
    if (match) {
      i += match[0].length;
      while (i < input.length && /\s/.test(input[i])) i++;
      if (input[i] === '(') {
        let depth = 0;
        let quote: string | null = null;
        while (i < input.length) {
          const ch = input[i];
          if (quote) {
            if (ch === '\\') i++;
            else if (ch === quote) quote = null;
          } else {
            if (ch === '"' || ch === "'") quote = ch;
            else if (ch === '(') depth++;
            else if (ch === ')') {
              depth--;
              i++;
              if (depth === 0) break;
              continue;
            }
          }
          i++;
        }
      }
      while (i < input.length && /\s/.test(input[i])) i++;
      if (input[i] === '{') i++;
      out += ' ';
      continue;
    }
    out += input[i++];
  }
  return out;
}

function findHardcodedTemplateText(template: string): string[] {
  const issues: string[] = [];

  // Strip HTML comments, <script>, <style>, <svg>, interpolations {{ ... }}, and control-flow headers
  const withoutBlocks = template
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/\{\{[\s\S]*?\}\}/g, ' ');

  const cleaned = stripBalancedControlFlow(withoutBlocks).replace(/\}/g, ' ');

  // 1. Check static accessibility/label attributes without Angular property binding ([attr] vs attr)
  const attrRx = /(?<![\[.])\b(aria-label|title|placeholder|alt)\s*=\s*"([^"]*)"/g;
  for (const m of cleaned.matchAll(attrRx)) {
    const val = m[2].trim();
    if (/[A-Za-z]{2,}/.test(val)) {
      issues.push(`static ${m[1]}="${val}"`);
    }
  }

  // 2. Check literal text nodes between HTML tags (ignoring attribute expressions containing < or >)
  const textOnly = cleaned.replace(/<\/?[a-zA-Z@][a-zA-Z0-9-]*\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g, '\n');
  for (const rawLine of textOnly.split('\n')) {
    const line = rawLine
      .replace(/&[a-zA-Z0-9#]+;/g, ' ')
      .replace(/[×•·—–\-+%/:().,0-9\[\]{}<>|~!?@#$%^&*_=`"'\\]/g, ' ')
      .trim();
    if (!line) continue;
    // Ignore isolated technical unit abbreviations if any ever appear outside {{}}
    const words = line.split(/\s+/).filter((w) => /[A-Za-z]{2,}/.test(w));
    const nonUnitWords = words.filter(
      (w) => !/^(KB|MB|GB|px|ms|PNG|JPG|JPEG|WebP|AVIF|GIF|TIFF|HEIC|BMP|SVG|ZIP|ACK|OK)$/i.test(w)
    );
    if (nonUnitWords.length > 0) {
      issues.push(`text "${rawLine.trim()}"`);
    }
  }

  return issues;
}

describe('Image Compressor i18n coverage & Hindi localization', () => {
  beforeAll(() => {
    try {
      getTestBed().initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
    } catch {
      // Already initialized
    }
  });

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('dir');
    document.documentElement.removeAttribute('lang');
    document.title = '';
    registerCompressorI18n(null);
  });

  afterEach(() => {
    registerCompressorI18n(null);
    vi.restoreAllMocks();
  });

  it('has complete non-empty English and Hindi translations for image-compressor and its operations', () => {
    const enDict = readLocale('en');
    const hiDict = readLocale('hi');

    const icEnKeys = collectLeafKeys(enDict['image-compressor'], 'image-compressor');
    const opEnKeys = collectLeafKeys(enDict.operations['image-compressor'], 'operations.image-compressor');
    const commonEnKeys = collectLeafKeys(enDict.common, 'common');

    expect(icEnKeys.length).toBeGreaterThan(150);
    expect(opEnKeys.length).toBe(33); // 11 operations * (title, h1, metaDescription)
    expect(commonEnKeys.length).toBeGreaterThan(10);

    for (const fullKey of [...icEnKeys, ...opEnKeys, ...commonEnKeys]) {
      const resolveVal = (dict: any) =>
        fullKey.split('.').reduce((acc, part) => {
          const match = part.match(/^(.+)\[(\d+)\]$/);
          if (match) return acc?.[match[1]]?.[Number(match[2])];
          return acc?.[part];
        }, dict);

      const enVal = resolveVal(enDict);
      const hiVal = resolveVal(hiDict);
      expect(typeof enVal, `Missing EN key: ${fullKey}`).toBe('string');
      expect((enVal as string).trim().length, `Empty EN key: ${fullKey}`).toBeGreaterThan(0);
      expect(typeof hiVal, `Missing HI key: ${fullKey}`).toBe('string');
      expect((hiVal as string).trim().length, `Empty HI key: ${fullKey}`).toBeGreaterThan(0);
    }
  });

  it('switches tool-image-compressor copy, plurals, byte units, HTML lang, document title, and SEO to Hindi', async () => {
    const enDict = readLocale('en');
    const hiDict = readLocale('hi');

    const injector = createEnvironmentInjector(
      [
        { provide: PLATFORM_ID, useValue: 'browser' },
        { provide: DOCUMENT, useValue: document },
        ToolI18nService,
      ],
      { get: (_t: any, notFound?: any) => notFound } as any
    );

    const i18n = runInInjectionContext(injector, () => injector.get(ToolI18nService));
    i18n.registerDictionary('en', enDict);
    i18n.registerDictionary('hi', hiDict);
    registerCompressorI18n(i18n);

    // English baseline
    i18n.applyDocumentMeta('image-compressor.meta.title', 'tools.image-compressor.shortDescription', {
      tool: i18n.resolveToolName({ slug: 'image-compressor', name: 'Image Compressor' }),
    });
    expect(document.title).toBe(
      enDict['image-compressor'].meta.title.replace('{{tool}}', enDict.tools['image-compressor'].name)
    );
    expect(tc(i18n, 'image-compressor.hero.selectImages')).toBe(
      enDict['image-compressor'].hero.selectImages
    );

    // Switch to Hindi
    await i18n.setLocale('hi');
    i18n.applyDocumentMeta('image-compressor.meta.title', 'tools.image-compressor.shortDescription', {
      tool: i18n.resolveToolName({ slug: 'image-compressor', name: 'Image Compressor' }),
    });

    expect(document.documentElement.getAttribute('lang')).toBe('hi');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(document.title).toBe(
      hiDict['image-compressor'].meta.title.replace('{{tool}}', hiDict.tools['image-compressor'].name)
    );
    expect(tc(i18n, 'image-compressor.hero.selectImages')).toBe(
      hiDict['image-compressor'].hero.selectImages
    );
    expect(tcPlural(i18n, 2, 'image-compressor.workspace.mobile.compressCta')).toBe(
      hiDict['image-compressor'].workspace.mobile.compressCta_other.replace('{{count}}', '2')
    );
    expect(tcArray(i18n, 'image-compressor.hero.lines')).toEqual(
      hiDict['image-compressor'].hero.lines
    );
    expect(formatLocalizedBytes(1536, i18n)).toContain(hiDict.common.units.kb);

    const honest = determineHonestResult(
      { originalSize: 1000, compressedSize: 700 },
      i18n
    );
    expect(honest.labelText).toBe(
      hiDict['image-compressor'].card.savedPercentLabel.replace('{{percent}}', '30')
    );

    const report = calculateBeforeDownloadReport([], i18n);
    expect(report.line3Quality).toBe(
      hiDict['image-compressor'].downloadReportModal.line3Single.replace('{{min}}', '100')
    );

    // Developer presets, system profiles, and tool.config keys resolve to Hindi without English leakage
    expect(resolveDeveloperPresetLabel(i18n, 'website', 'Website Images')).toBe(
      hiDict['image-compressor'].settings.developerPresets.website.label
    );
    expect(resolveDeveloperPresetDescription(i18n, 'website', 'fallback')).toBe(
      hiDict['image-compressor'].settings.developerPresets.website.description
    );
    expect(resolveSystemProfileName(i18n, { id: 'system-web-balanced', name: 'Web Balanced' })).toBe(
      hiDict['image-compressor'].profileModal.system.webBalancedName
    );
    for (const key of [
      IMAGE_COMPRESSOR_TOOL_CONFIG.name,
      IMAGE_COMPRESSOR_TOOL_CONFIG.ctaVerb,
      IMAGE_COMPRESSOR_TOOL_CONFIG.noun.singular,
      IMAGE_COMPRESSOR_TOOL_CONFIG.noun.plural,
      ...IMAGE_COMPRESSOR_TOOL_CONFIG.headlines,
      ...IMAGE_COMPRESSOR_TOOL_CONFIG.popular.map((p) => p.label),
      ...IMAGE_COMPRESSOR_TOOL_CONFIG.formats.availableOutputs.map((f) => f.label),
    ]) {
      expect(key).toMatch(/^[a-z0-9-]+(?:\.[a-zA-Z0-9_-]+)+$/);
      expect(i18n.hasKey(key)).toBe(true);
    }

    // Every operation title/H1/meta translates in Hindi
    const ops = getOperationsForTool('image-compressor');
    expect(ops.length).toBe(11);
    for (const op of ops) {
      const seo = i18n.resolveOperationSeo(op);
      expect(seo.title).toBe(hiDict.operations['image-compressor'][op.operationSlug].title);
      expect(seo.h1).toBe(hiDict.operations['image-compressor'][op.operationSlug].h1);
      expect(seo.metaDescription).toBe(
        hiDict.operations['image-compressor'][op.operationSlug].metaDescription
      );
    }

    // Fallback back to English
    await i18n.setLocale('en');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    expect(tc(i18n, 'image-compressor.hero.selectImages')).toBe('Select Images');
  });

  it('contains zero hardcoded user-facing English strings across tool-image-compressor templates', () => {
    const files = walkFiles(SRC_DIR);
    const findings: string[] = [];

    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const templates = file.endsWith('.html') ? [content] : extractInlineTemplates(content);
      for (const tpl of templates) {
        const issues = findHardcodedTemplateText(tpl);
        for (const issue of issues) {
          findings.push(`${file.replace(`${SRC_DIR}/`, '')}: ${issue}`);
        }
      }
    }

    expect(findings).toEqual([]);
  });
});
