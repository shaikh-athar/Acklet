import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TOOL_REGISTRY } from '../../../packages/tool-registry/src/tools.manifest';
import {
  extractClipboardFiles,
  isEditablePasteTarget,
} from '../../../packages/tool-shell/src/directives/drop-zone.directive';
import {
  DEFAULT_LIMITS,
  estimatePdfPageCountFromBytes,
  parseGlossaryCsv,
  precheckFileBeforeUpload,
} from '../src/utils/file-precheck.util';
import {
  formatLanguageFileTag,
  parseOutputFileName,
  validateOutputBaseName,
} from '../src/utils/output-filename.util';
import {
  buildLandingChipGroups,
  getQuickChipLanguages,
  partitionDropdownLanguages,
} from '../src/utils/language-registry.util';
import { resolveCompatiblePlatform } from '../src/utils/platform-open.util';
import type { LanguageInfo } from '../src/models/translate.models';

describe('Translate Files pre-upload validation, glossary CSV, and registry', () => {
  it('registers translate-files in TOOL_REGISTRY with cloud mode and Acklet Blue', () => {
    const manifest = TOOL_REGISTRY['translate-files'];
    expect(manifest).toBeDefined();
    expect(manifest.slug).toBe('translate-files');
    expect(manifest.subdomain).toBe('translate-files');
    expect(manifest.executionMode).toBe('cloud');
    expect(manifest.requiresBackend).toBe(true);
    expect(manifest.accent).toBe('blue');
  });

  it('rejects unsupported extensions, empty files, oversized files, and excessive PDF page counts', async () => {
    const badExt = new File(['abc'], 'archive.exe', { type: 'application/octet-stream' });
    const resExt = await precheckFileBeforeUpload(badExt);
    expect(resExt.valid).toBe(false);
    expect(resExt.error).toContain('not a supported format');

    const emptyTxt = new File([], 'empty.txt', { type: 'text/plain' });
    const resEmpty = await precheckFileBeforeUpload(emptyTxt);
    expect(resEmpty.valid).toBe(false);
    expect(resEmpty.error).toContain('empty');

    const validMd = new File(['# Hello\n\nWorld'], 'notes.md', { type: 'text/markdown' });
    const resMd = await precheckFileBeforeUpload(validMd);
    expect(resMd.valid).toBe(true);
    expect(resMd.extension).toBe('md');

    // Oversized check with small limit
    const bigTxt = new File(['hello world'], 'big.txt', { type: 'text/plain' });
    const resBig = await precheckFileBeforeUpload(bigTxt, { maxFileSizeBytes: 5, maxPages: DEFAULT_LIMITS.maxPages });
    expect(resBig.valid).toBe(false);
    expect(resBig.error).toContain('file size limit');
  });

  it('estimates PDF page count and enforces the 50-page limit with exact boundary messages', async () => {
    expect(DEFAULT_LIMITS.maxPages).toBe(50);

    const fakePdf = '%PDF-1.4\n1 0 obj << /Type /Pages /Count 3 >> endobj\n2 0 obj << /Type /Page >>\n3 0 obj << /Type /Page >>\n4 0 obj << /Type /Page >>';
    const bytes = new TextEncoder().encode(fakePdf);
    expect(estimatePdfPageCountFromBytes(bytes)).toBe(3);

    const pdf50 = new File(['%PDF-1.4\n1 0 obj << /Type /Pages /Count 50 >> endobj'], '50.pdf', { type: 'application/pdf' });
    const ok50 = await precheckFileBeforeUpload(pdf50);
    expect(ok50.valid).toBe(true);
    expect(ok50.estimatedPages).toBe(50);

    const pdf51 = new File(['%PDF-1.4\n1 0 obj << /Type /Pages /Count 51 >> endobj'], '51.pdf', { type: 'application/pdf' });
    const over51 = await precheckFileBeforeUpload(pdf51);
    expect(over51.valid).toBe(false);
    expect(over51.estimatedPages).toBe(51);
    expect(over51.error).toBe('This PDF has 51 pages. The maximum is 50 pages.');
  });

  it('removes time estimates, shows status text in exactly one place, and configures accessible reduced-motion skeletons', () => {
    const outSrc = readFileSync(resolve(__dirname, '../src/pages/translate-output.component.ts'), 'utf8');
    // No time estimate / ETA anywhere on output page
    expect(outSrc).not.toContain('formattedEtaRange');
    expect(outSrc).not.toContain('Estimating...');
    expect(outSrc).not.toContain('etaMinSeconds');
    expect(outSrc).not.toContain('etaMaxSeconds');
    // liveStage().text appears exactly once (inside the header status line, never repeated in preview)
    const statusOccurrences = outSrc.match(/\{\{\s*liveStage\(\)\.text\s*\}\}/g) ?? [];
    expect(statusOccurrences).toHaveLength(1);
    // Page skeletons are non-focusable, hidden from screen readers, respect reduced motion, and announce completed pages once
    expect(outSrc).toContain('aria-hidden="true"');
    expect(outSrc).toContain('tabindex="-1"');
    expect(outSrc).toContain('prefers-reduced-motion: reduce');
    expect(outSrc).toContain('announcedPages');
    expect(outSrc).toContain('aria-live="polite"');
  });

  it('parses quoted CSV glossaries and skips optional header rows', () => {
    const csv = 'source,target\n"Acklet Cloud","Acklet Nube"\nAPI Gateway,Pasarela API\n';
    const parsed = parseGlossaryCsv(csv);
    expect(parsed).toEqual([
      { source: 'Acklet Cloud', target: 'Acklet Nube' },
      { source: 'API Gateway', target: 'Pasarela API' },
    ]);
  });

  it('allows editing full filename stem including 3-letter language suffix while keeping extension locked and reverting invalid names', () => {
    const rawReg = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../../server/acklet/src/main/resources/translate-languages.json'),
        'utf8'
      )
    ) as Array<{ code: string; iso_639_3: string; display_name: string }>;
    const minimalRegistry = rawReg.map((r) => ({
      code: r.code,
      name: r.display_name,
      iso639_3: r.iso_639_3,
    })) as LanguageInfo[];

    expect(formatLanguageFileTag('hi', minimalRegistry)).toBe('hin');
    expect(formatLanguageFileTag('en', minimalRegistry)).toBe('eng');
    expect(formatLanguageFileTag('gu', minimalRegistry)).toBe('guj');
    expect(formatLanguageFileTag('es', minimalRegistry)).toBe('spa');
    expect(formatLanguageFileTag('zh-Hans', minimalRegistry)).toBe('zho_Hans');
    expect(formatLanguageFileTag('pt-BR', minimalRegistry)).toBe('por_BR');

    expect(parseOutputFileName('alankar_hin.pdf')).toEqual({ base: 'alankar_hin', extension: '.pdf' });
    expect(parseOutputFileName('alankar_zho_Hans.pdf')).toEqual({ base: 'alankar_zho_Hans', extension: '.pdf' });
    expect(parseOutputFileName('report_por_BR.docx')).toEqual({ base: 'report_por_BR', extension: '.docx' });

    const valid = validateOutputBaseName('alankar-final', 'alankar_hin.pdf');
    expect(valid.valid).toBe(true);
    expect(valid.fullName).toBe('alankar-final.pdf');
    expect(valid.extension).toBe('.pdf');

    const withSuffix = validateOutputBaseName('alankar_hindi_v2', 'alankar_hin.pdf');
    expect(withSuffix.valid).toBe(true);
    expect(withSuffix.fullName).toBe('alankar_hindi_v2.pdf');

    for (const bad of ['', '   ', 'sub/dir', 'a\\b', '../escape', 'bad:name', 'CON']) {
      const res = validateOutputBaseName(bad, 'alankar_hin.pdf');
      expect(res.valid).toBe(false);
      expect(res.fullName).toBe('alankar_hin.pdf');
      expect(res.error).toBeTruthy();
    }
  });

  it('places language chip left of heading, renames Blocks->Text, removes layout/vector notice badges, and defaults Text compare ON and Pages compare OFF', () => {
    const outputSrc = readFileSync(
      resolve(__dirname, '../src/pages/translate-output.component.ts'),
      'utf8'
    );
    const inputSrc = readFileSync(
      resolve(__dirname, '../src/pages/translate-input.component.ts'),
      'utf8'
    );
    const pdfPreviewSrc = readFileSync(
      resolve(__dirname, '../src/utils/pdf-preview.util.ts'),
      'utf8'
    );

    expect(outputSrc).not.toMatch(/best[-_\s]?effort|PDF_LAYOUT_MODE/i);
    expect(inputSrc).not.toMatch(/best[-_\s]?effort|PDF_LAYOUT_MODE/i);
    expect(outputSrc).not.toContain('tf-qa-toggle-btn');
    expect(outputSrc).not.toContain('tf-qa-panel');
    expect(outputSrc).not.toContain('tf-page-vector-note');
    expect(outputSrc).toContain('tf-title-full');
    expect(outputSrc).toContain('tf-title-edit-ico');
    expect(outputSrc).toContain('tf-title-ext');
    expect(outputSrc).toContain('pageCompareMode = signal<boolean>(false)');
    expect(outputSrc).toContain('textCompareMode = signal<boolean>(true)');
    expect(outputSrc).toContain('tf-skeleton-stack');
    expect(outputSrc).toContain('tf-stage-shimmer-text');
    expect(outputSrc).toContain('tf-stage-swap');
    expect(outputSrc).toContain('tfStageSwapIn');
    expect(pdfPreviewSrc).toContain('dpi = 150');

    const headerEnd = outputSrc.indexOf('</header>');
    const headerSlice = outputSrc.slice(0, headerEnd);
    const previewHeadStart = outputSrc.indexOf('<div class="tf-preview-head">');
    const previewHeadEnd = outputSrc.indexOf("@if (activeTask.status !== 'DONE')");
    const previewHeadSlice = outputSrc.slice(previewHeadStart, previewHeadEnd);

    expect(headerSlice).not.toContain('tf-route-badge');
    expect(headerSlice).not.toContain('tf-ready-pill');
    expect(outputSrc).not.toContain('blocks</span>');
    const headRightStart = previewHeadSlice.indexOf('tf-preview-head-right');
    const headLeftSlice = previewHeadSlice.slice(0, headRightStart);
    const headRightSlice = previewHeadSlice.slice(headRightStart);
    expect(headLeftSlice).toContain("translateFiles.sideBySidePreview");
    expect(headLeftSlice).toContain('tf-route-badge');
    expect(headRightSlice).toContain('tf-header-status');
    expect(headRightSlice).toContain("isSettled() && activeTask.status === 'DONE' && totalOutputPages() > 0");
    expect(headRightSlice).toContain('tf-pager-count');
    expect(headRightSlice).toContain('tf-jump-form');
    // Verify right-side order: status -> page counter -> page jump (gated until done)
    expect(headRightSlice.indexOf('tf-header-status')).toBeLessThan(headRightSlice.indexOf('tf-pager-count'));
    expect(headRightSlice.indexOf('tf-pager-count')).toBeLessThan(headRightSlice.indexOf('tf-jump-form'));
    expect(outputSrc).toContain('tf-back-to-top-btn');
    expect(headerSlice).not.toContain('tf-progress-wrap');
    expect(previewHeadSlice).toContain("translateFiles.viewText");
    expect(previewHeadSlice).toContain("translateFiles.viewPages");
    expect(previewHeadSlice).not.toContain('>Blocks<');
    expect(previewHeadSlice).toContain("translateFiles.compare");

    expect(inputSrc).not.toContain('acceptRiskyBlocks');
    expect(inputSrc).not.toContain('Translate flagged blocks anyway');

    const enJson = JSON.parse(
      readFileSync(resolve(__dirname, '../../../public/assets/i18n/en.json'), 'utf8')
    ) as { translateFiles?: Record<string, string> };
    expect(enJson.translateFiles?.['sideBySidePreview']).toBe('Side-by-Side Preview');
    expect(enJson.translateFiles?.['viewText']).toBe('Text');
    expect(enJson.translateFiles?.['viewPages']).toBe('Pages');
    expect(enJson.translateFiles?.['compare']).toBe('Compare');
  });

  it('drives quick chips, dropdown sorting/grouping, regional hiding, filename tags, and exclusions strictly from the canonical registry', () => {
    const rawRegistry = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../../server/acklet/src/main/resources/translate-languages.json'),
        'utf8'
      )
    ) as Array<{
      code: string;
      display_name: string;
      native_name: string;
      iso_639_3: string;
      script: string;
      direction: 'ltr' | 'rtl';
      engine_codes: Record<string, string>;
      font: string;
      region_scope: 'global' | 'regional';
      popular: boolean;
      quality_tier: 'supported' | 'experimental' | 'unavailable';
      accuracy_threshold: number;
    }>;

    const registry: LanguageInfo[] = rawRegistry.map((r) => ({
      code: r.code,
      name: r.display_name,
      displayName: r.display_name,
      nativeName: r.native_name,
      iso639_3: r.iso_639_3,
      script: r.script,
      direction: r.direction,
      nllbCode: r.engine_codes['nllb'],
      engineCodes: r.engine_codes,
      font: r.font,
      regionScope: r.region_scope,
      popular: r.popular,
      qualityTier: r.quality_tier,
      experimental: r.quality_tier === 'experimental',
      accuracyThreshold: r.accuracy_threshold,
    }));

    // 1. Unique codes and valid 23-language count
    expect(registry).toHaveLength(23);
    expect(new Set(registry.map((r) => r.code)).size).toBe(23);

    // 2. Quick chips show the 6 popular supported languages (excluding current source)
    expect(getQuickChipLanguages(registry).map((r) => r.code)).toEqual([
      'en', 'hi', 'ar', 'es', 'fr', 'gu',
    ]);
    expect(getQuickChipLanguages(registry, 'gu').map((r) => r.code)).toEqual([
      'en', 'hi', 'ar', 'es', 'fr',
    ]);
    expect(buildLandingChipGroups(registry)[0].map((c) => c.targetLang)).toEqual([
      'en', 'hi', 'ar', 'es', 'fr', 'gu',
    ]);

    // 3. Dropdown groups: strictly A to Z (popular languages not hoisted) and experimental separated
    const partitioned = partitionDropdownLanguages(registry, { showRegional: false });
    expect(partitioned.experimental.map((l) => l.code)).toEqual(['th']);
    expect(partitioned.supported.slice(0, 6).map((l) => l.displayName)).toEqual([
      'Arabic', 'Chinese (Simplified)', 'Chinese (Traditional)', 'Dutch', 'English', 'French',
    ]);

    // 4. Regional entries hidden by default unless showRegional is true, unavailable excluded always
    const withRegional: LanguageInfo[] = [
      ...registry,
      {
        ...registry[0],
        code: 'x-reg',
        name: 'Regional Sample',
        displayName: 'Regional Sample',
        regionScope: 'regional',
        popular: false,
      },
      {
        ...registry[0],
        code: 'x-unavail',
        name: 'Unavailable Sample',
        displayName: 'Unavailable Sample',
        qualityTier: 'unavailable',
        popular: false,
      },
    ];
    expect(partitionDropdownLanguages(withRegional, { showRegional: false }).hasHiddenRegional).toBe(true);
    expect(
      partitionDropdownLanguages(withRegional, { showRegional: false }).supported.some((l) => l.code === 'x-reg')
    ).toBe(false);
    expect(
      partitionDropdownLanguages(withRegional, { showRegional: true }).supported.some((l) => l.code === 'x-reg')
    ).toBe(true);
    expect(
      partitionDropdownLanguages(withRegional, { showRegional: true }).supported.some((l) => l.code === 'x-unavail')
    ).toBe(false);

    // 5. Filename tags use registry iso639_3 + underscore subtags
    expect(formatLanguageFileTag('zh-Hans', registry)).toBe('zho_Hans');
    expect(formatLanguageFileTag('pt-BR', registry)).toBe('por_BR');

    // 6. Removed STEP 2/STEP 4 languages are absent from registry and UI hardcoded files
    const removedCodes = [
      'bn', 'mr', 'ta', 'te', 'kn', 'ml', 'pa', 'or', 'as', 'ne', 'sd', 'sa',
      'bg', 'ca', 'sk', 'cs', 'da', 'no', 'nb', 'fi', 'hu', 'sw', 'km', 'lo',
      'my', 'fil', 'tl', 'ms', 'ro', 'el', 'he', 'ur',
    ];
    const registrySet = new Set(registry.map((r) => r.code));
    for (const rem of removedCodes) {
      expect(registrySet.has(rem)).toBe(false);
    }

    const stateSrc = readFileSync(
      resolve(__dirname, '../src/services/translate-state.service.ts'),
      'utf8'
    );
    const contentSrc = readFileSync(
      resolve(__dirname, '../src/config/translate-files.content.ts'),
      'utf8'
    );
    expect(stateSrc).not.toContain('FALLBACK_LANGUAGES');
    expect(contentSrc).not.toMatch(/\bUrdu\b|\bBengali\b|\bMarathi\b|\bTamil\b|\bHebrew\b/);
  });

  it('keeps exactly one EventSource per active job, supports Last-Event-ID reconnect, and only spins active loader icons', () => {
    const outputSrc = readFileSync(
      resolve(__dirname, '../src/pages/translate-output.component.ts'),
      'utf8'
    );
    expect(outputSrc).toContain("spin: ico === 'loader'");
    expect(outputSrc).not.toContain("stage !== 'UPLOAD' && stage !== 'PAGE_COUNT' && stage !== 'DONE'");
    expect(outputSrc).toContain('this.state.stopWatchers();');

    const apiSrc = readFileSync(
      resolve(__dirname, '../src/services/translate-api.service.ts'),
      'utf8'
    );
    expect(apiSrc).toContain('lastEventId=');
    expect(apiSrc).toContain('event.lastEventId');

    const stateSrc = readFileSync(
      resolve(__dirname, '../src/services/translate-state.service.ts'),
      'utf8'
    );
    expect(stateSrc).toContain('this.activeStreamJobId === jobId');
    expect(stateSrc).toContain('lastSeenVersion');
  });

  it('exposes capabilities, unique route titles/h1s, focus move on navigation, paste file handling, and cloud/feedback auth gates', () => {
    const manifest = TOOL_REGISTRY['translate-files'];
    expect(manifest.capabilities?.accepts).toContain('pdf');
    expect(manifest.capabilities?.produces).toContain('pdf');

    const routesSrc = readFileSync(resolve(__dirname, '../src/routes.ts'), 'utf8');
    expect(routesSrc).toContain("title: 'Translate Files — Acklet'");
    expect(routesSrc).toContain("title: 'Translate Files — Upload & Configure | Acklet'");
    expect(routesSrc).toContain("title: 'Translate Files — Results & QA | Acklet'");

    const appSrc = readFileSync(resolve(__dirname, '../src/app/app.component.ts'), 'utf8');
    expect(appSrc).toContain('NavigationEnd');
    expect(appSrc).toContain('consumePendingFiles');

    const inputSrc = readFileSync(resolve(__dirname, '../src/pages/translate-input.component.ts'), 'utf8');
    expect(inputSrc).toContain('id="tf-input-heading"');
    expect(inputSrc).toContain("window:paste");
    expect(inputSrc).toContain('isEditablePasteTarget');

    const outputSrc = readFileSync(resolve(__dirname, '../src/pages/translate-output.component.ts'), 'utf8');
    expect(outputSrc).toContain('id="tf-output-heading"');
    expect(outputSrc).toContain('exportToCloud');
    expect(outputSrc).toContain('cloudAuthPrompt');
    expect(outputSrc).toContain('ts-next-step-suggestions');

    // Paste helper validation (JSDOM not required for null/fake objects; editable guard covered cleanly)
    const mockFile = new File(['hello'], 'sample.txt', { type: 'text/plain' });
    const files = extractClipboardFiles({
      files: [mockFile] as unknown as FileList,
      items: [] as unknown as DataTransferItemList,
    } as unknown as DataTransfer);
    expect(files).toHaveLength(1);
    expect(files[0].name).toBe('sample.txt');
    expect(isEditablePasteTarget(null)).toBe(false);
  });

  it('maps compatible output formats to Google Docs, Sheets, and Slides in place of Translate Another', () => {
    expect(resolveCompatiblePlatform('pptx')?.label).toBe('Open in Google Slides');
    expect(resolveCompatiblePlatform('.ppt')?.iconKey).toBe('google-slides');
    expect(resolveCompatiblePlatform('odp')?.id).toBe('gslides');
    expect(resolveCompatiblePlatform('docx')?.label).toBe('Open in Google Docs');
    expect(resolveCompatiblePlatform('odt')?.iconKey).toBe('google-docs');
    expect(resolveCompatiblePlatform('rtf')?.id).toBe('gdocs');
    expect(resolveCompatiblePlatform('xlsx')?.label).toBe('Open in Google Sheets');
    expect(resolveCompatiblePlatform('csv')?.iconKey).toBe('google-sheet');
    expect(resolveCompatiblePlatform('ods')?.id).toBe('gsheets');
    expect(resolveCompatiblePlatform('pdf')).toBeNull();
    expect(resolveCompatiblePlatform('txt')).toBeNull();
    expect(resolveCompatiblePlatform('md')).toBeNull();

    const outputSrc = readFileSync(resolve(__dirname, '../src/pages/translate-output.component.ts'), 'utf8');
    expect(outputSrc).toContain('primaryPlatformOption()');
    expect(outputSrc).toContain('tf-openin-btn');
    expect(outputSrc).toContain('tf-consent-bar');
    expect(outputSrc).toContain('openInPlatformUpload');
  });
});
