// @vitest-environment jsdom
import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createEnvironmentInjector, PLATFORM_ID, runInInjectionContext } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { getTestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getOperationsForTool } from '@acklet/shared';
import { ToolI18nService } from '@acklet/tool-shell';
import {
  formatConverterBytes,
  registerConverterI18n,
  tfc,
  tfcArray,
  tfcPlural,
} from './services/converter-i18n.util';
import { ImageValidationService } from './services/image-validation.service';
import { ImageAnalyzerService } from './services/image-analyzer.service';
import { ImageCapabilityRegistry } from './services/image-capability.registry';
import { ImageOutputValidatorService } from './services/image-output-validator.service';
import { FormatComparisonService } from './services/format-comparison.service';

const readLocale = (code: string) =>
  JSON.parse(readFileSync(resolve(I18N_DIR, `${code}.json`), 'utf8'));

const SRC_DIR = resolve(__dirname);
const I18N_DIR = resolve(__dirname, '../../../public/assets/i18n');

const IMAGE_CONVERTER_TEMPLATE_FILES = [
  'file-converter.component.html',
  'image-converter-v2.component.html',
  'components/conversion-item/conversion-item.component.ts',
  'components/converter-card-v2/converter-card-v2.component.ts',
  'components/converter-panel-v2/converter-panel-v2.component.ts',
  'components/converter-customize-modal-v2/converter-customize-modal-v2.component.ts',
  'components/preview-modal/preview-modal.component.ts',
  'components/dropzone/dropzone.component.ts',
];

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
    const match = rest.match(/^@(?:if|else\s+if|else|for|switch|case|default|empty|defer|placeholder|loading|error|let)\b/);
    if (match) {
      i += match[0].length;
      while (i < input.length && /\s/.test(input[i])) i++;
      if (match[0] === '@let') {
        while (i < input.length && input[i] !== ';' && input[i] !== '\n') i++;
        if (input[i] === ';') i++;
        out += ' ';
        continue;
      }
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

  const withoutBlocks = template
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/\{\{[\s\S]*?\}\}/g, ' ');

  const cleaned = stripBalancedControlFlow(withoutBlocks).replace(/\}/g, ' ');

  const attrRx = /(?<![\[.])\b(aria-label|title|placeholder|alt)\s*=\s*"([^"]*)"/g;
  for (const m of cleaned.matchAll(attrRx)) {
    const val = m[2].trim();
    if (/[A-Za-z]{2,}/.test(val)) {
      issues.push(`static ${m[1]}="${val}"`);
    }
  }

  const textOnly = cleaned.replace(/<\/?[a-zA-Z@][a-zA-Z0-9-]*\b(?:"[^"]*"|'[^']*'|[^>"'])*>/g, '\n');
  for (const rawLine of textOnly.split('\n')) {
    const line = rawLine
      .replace(/&[a-zA-Z0-9#]+;/g, ' ')
      .replace(/[×•·—–\-+%/:().,0-9\[\]{}<>|~!?@#$%^&*_=`"'\\]/g, ' ')
      .trim();
    if (!line) continue;
    const words = line.split(/\s+/).filter((w) => /[A-Za-z]{2,}/.test(w));
    const nonTechnical = words.filter(
      (w) => !/^(KB|MB|GB|px|ms|PNG|JPG|JPEG|WebP|AVIF|HEIC|GIF|BMP|TIFF|SVG|ICO|PDF|sRGB|DPI|Google|Drive|Dropbox|OneDrive)$/i.test(w)
    );
    if (nonTechnical.length > 0) {
      issues.push(`text "${rawLine.trim()}"`);
    }
  }

  return issues;
}

describe('Image Converter i18n coverage & Hindi localization', () => {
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
    registerConverterI18n(null);
  });

  afterEach(() => {
    registerConverterI18n(null);
    vi.restoreAllMocks();
  });

  it('has complete non-empty English and Hindi translations for image-converter and its 14 operations', () => {
    const enDict = readLocale('en');
    const hiDict = readLocale('hi');

    const icvEnKeys = collectLeafKeys(enDict['image-converter'], 'image-converter');
    const opEnKeys = collectLeafKeys(enDict.operations['image-converter'], 'operations.image-converter');
    const fcMetaKeys = collectLeafKeys(enDict['file-converter']?.meta, 'file-converter.meta');

    expect(icvEnKeys.length).toBeGreaterThan(200);
    expect(opEnKeys.length).toBe(42); // 14 operations * (title, h1, metaDescription)
    expect(fcMetaKeys.length).toBe(2);

    for (const fullKey of [...icvEnKeys, ...opEnKeys, ...fcMetaKeys]) {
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

  it('switches image-converter UI, plurals, byte units, services, HTML lang, document title, and SEO to Hindi', async () => {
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
    registerConverterI18n(i18n);

    // English baseline
    i18n.applyDocumentMeta('image-converter.meta.title', 'tools.image-converter.shortDescription', {
      tool: i18n.resolveToolName({ slug: 'image-converter', name: 'Image Converter' }),
    });
    expect(document.title).toBe(
      enDict['image-converter'].meta.title.replace('{{tool}}', enDict.tools['image-converter'].name)
    );
    expect(tfc(i18n, 'image-converter.hero.selectFiles')).toBe('Select files');

    // Switch to Hindi
    await i18n.setLocale('hi');
    i18n.applyDocumentMeta('image-converter.meta.title', 'tools.image-converter.shortDescription', {
      tool: i18n.resolveToolName({ slug: 'image-converter', name: 'Image Converter' }),
    });

    expect(document.documentElement.getAttribute('lang')).toBe('hi');
    expect(document.documentElement.getAttribute('dir')).toBe('ltr');
    expect(document.title).toBe(
      hiDict['image-converter'].meta.title.replace('{{tool}}', hiDict.tools['image-converter'].name)
    );
    expect(tfc(i18n, 'image-converter.hero.selectFiles')).toBe(hiDict['image-converter'].hero.selectFiles);
    expect(tfcPlural(i18n, 2, 'image-converter.workspace.convertImageCta')).toBe(
      hiDict['image-converter'].workspace.convertImageCta_other.replace('{{count}}', '2')
    );
    expect(tfcArray(i18n, 'image-converter.hero.lines')).toEqual(hiDict['image-converter'].hero.lines);
    expect(formatConverterBytes(2048, i18n)).toContain(hiDict.common.units.kb);

    // Services respect active Hindi locale
    const validation = new ImageValidationService();
    expect(() => validation.validateDimensions(0, 100)).toThrowError(
      hiDict['image-converter'].errors.invalidDimensions.replace('{{width}}', '0').replace('{{height}}', '100')
    );

    const analyzer = new ImageAnalyzerService();
    const analysis = analyzer.evaluateSuggestionRules(true, false, 10, 'png');
    expect(analysis.reason).toBe(hiDict['image-converter'].analyzer.hasTransparencyReason);

    const registry = new ImageCapabilityRegistry();
    expect(registry.getPurposeCategories()[0].name).toBe(hiDict['image-converter'].categories.rasterWeb.name);
    expect(registry.getConversionWarnings('png', 'jpg')[0].title).toBe(hiDict['image-converter'].warnings.transparencyTitle);

    const outVal = new ImageOutputValidatorService();
    const emptyCheck = await outVal.validateOutputBlob(new Blob([]), 'png');
    expect(emptyCheck.error).toBe(hiDict['image-converter'].errors.outputEmpty);

    const cmp = new FormatComparisonService();
    expect(cmp.formatBytes(2048)).toContain(hiDict.common.units.kb);

    // All 14 operations resolve Hindi SEO title, H1, and meta description
    const ops = getOperationsForTool('image-converter');
    expect(ops.length).toBe(14);
    for (const op of ops) {
      const seo = i18n.resolveOperationSeo(op);
      expect(seo.title).toBe(hiDict.operations['image-converter'][op.operationSlug].title);
      expect(seo.h1).toBe(hiDict.operations['image-converter'][op.operationSlug].h1);
      expect(seo.metaDescription).toBe(
        hiDict.operations['image-converter'][op.operationSlug].metaDescription
      );
    }

    // Fallback back to English
    await i18n.setLocale('en');
    expect(document.documentElement.getAttribute('lang')).toBe('en');
    expect(tfc(i18n, 'image-converter.hero.selectFiles')).toBe('Select files');
  });

  it('contains zero hardcoded user-facing English strings across Image Converter templates', () => {
    const findings: string[] = [];

    for (const relPath of IMAGE_CONVERTER_TEMPLATE_FILES) {
      const fullPath = resolve(SRC_DIR, relPath);
      const content = readFileSync(fullPath, 'utf8');
      const templates = relPath.endsWith('.html') ? [content] : extractInlineTemplates(content);
      for (const tpl of templates) {
        for (const issue of findHardcodedTemplateText(tpl)) {
          findings.push(`${relPath}: ${issue}`);
        }
      }
    }

    expect(findings).toEqual([]);
  });
});
