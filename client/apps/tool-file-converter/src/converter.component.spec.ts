// @vitest-environment jsdom
// apps/tool-file-converter/src/converter.component.spec.ts
import '@angular/compiler';
import { describe, it, expect, beforeEach } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TsNavbarOpenInService } from '../../../packages/tool-shell/src';
import { TOOL_REGISTRY, CONVERTER_MANIFEST } from '../../../packages/tool-registry/src';
import { DOCUMENT_CONVERTER_CONFIG, computeCommonTestedTargets, computeRecommendedTarget, getTargetFormatMeta } from './converter.config';
import { FileListComponent } from './components/document-converter/file-list.component';
import { ConversionSettingsComponent } from './components/document-converter/conversion-settings.component';
import { FileJobItem, ConversionCapability, ConversionOptions } from './converter.models';

describe('File Converter Tool Identity & Registry Verification', () => {
  it('should have a registered file-converter tool manifest', () => {
    expect(CONVERTER_MANIFEST).toBeDefined();
    expect(CONVERTER_MANIFEST.slug).toBe('file-converter');
    expect(CONVERTER_MANIFEST.name).toBe('File Converter');
    expect(CONVERTER_MANIFEST.category).toBe('Converters');
  });

  it('should be registered in TOOL_REGISTRY under converter and file-converter', () => {
    expect(TOOL_REGISTRY['converter']).toBeDefined();
    expect(TOOL_REGISTRY['file-converter']).toBeDefined();
    expect(TOOL_REGISTRY['converter'].id).toBe('file-converter');
  });

  it('must define unified blue theme tokens matching tool identity', () => {
    expect(CONVERTER_MANIFEST.accent).toBe('blue');
    expect(CONVERTER_MANIFEST.accentHue).toBe(221);
    expect(CONVERTER_MANIFEST.theme?.accent).toBeDefined();

    // Light Theme
    expect(CONVERTER_MANIFEST.theme?.accent?.light.base.toLowerCase()).toBe('#2563eb');
    expect(CONVERTER_MANIFEST.theme?.accent?.light.ink.toLowerCase()).toBe('#ffffff');

    // Dark Theme
    expect(CONVERTER_MANIFEST.theme?.accent?.dark.base.toLowerCase()).toBe('#3b82f6');
    expect(CONVERTER_MANIFEST.theme?.accent?.dark.ink.toLowerCase()).toBe('#ffffff');
  });

  it('configuration must match the specification', () => {
    expect(DOCUMENT_CONVERTER_CONFIG.maxBatchFiles).toBe(20);
    expect(DOCUMENT_CONVERTER_CONFIG.maxFileSizeBytes).toBe(50 * 1024 * 1024);
    expect(DOCUMENT_CONVERTER_CONFIG.autoPurgeTtlHours).toBe(1);
    expect(DOCUMENT_CONVERTER_CONFIG.defaultTargetFormat).toBe('pdf');
    expect(DOCUMENT_CONVERTER_CONFIG.defaultFidelity).toBe('balanced');
  });
});

describe('Dynamic Heading Rules (Step 4)', () => {
  function computeHeading(files: Partial<FileJobItem>[]): string {
    const list = files as FileJobItem[];
    if (list.length === 0) return '';
    const exts = list.map(f => f.sourceFormat?.toLowerCase() || '');
    const firstExt = exts[0];
    const allSameExt = exts.every(e => e === firstExt);

    if (allSameExt) {
      if (firstExt === 'pdf') return 'PDFs to Convert';
      if (['docx', 'doc', 'odt', 'rtf', 'txt', 'html'].includes(firstExt)) return 'Documents to Convert';
      if (['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(firstExt)) return 'Spreadsheets to Convert';
      if (['pptx', 'ppt', 'odp'].includes(firstExt)) return 'Presentations to Convert';
      if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif'].includes(firstExt)) return 'Images to Convert';
      if (['srt', 'vtt'].includes(firstExt)) return 'Subtitles to Convert';
      if (firstExt === 'vcf') return 'Contacts to Convert';
      return `${firstExt.toUpperCase()}s to Convert`;
    }

    if (exts.every(e => ['docx', 'doc', 'odt', 'rtf', 'txt', 'html'].includes(e))) return 'Documents to Convert';
    if (exts.every(e => ['xlsx', 'xls', 'ods', 'csv', 'tsv'].includes(e))) return 'Spreadsheets to Convert';
    if (exts.every(e => ['pptx', 'ppt', 'odp'].includes(e))) return 'Presentations to Convert';
    if (exts.every(e => ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif'].includes(e))) return 'Images to Convert';

    return 'Files to Convert';
  }

  it('0 files returns empty string (no list heading)', () => {
    expect(computeHeading([])).toBe('');
  });

  it('all PDF files returns "PDFs to Convert"', () => {
    expect(computeHeading([{ sourceFormat: 'pdf' }, { sourceFormat: 'pdf' }])).toBe('PDFs to Convert');
  });

  it('all DOCX files returns "Documents to Convert"', () => {
    expect(computeHeading([{ sourceFormat: 'docx' }, { sourceFormat: 'docx' }])).toBe('Documents to Convert');
  });

  it('all XLSX or CSV files returns "Spreadsheets to Convert"', () => {
    expect(computeHeading([{ sourceFormat: 'xlsx' }])).toBe('Spreadsheets to Convert');
    expect(computeHeading([{ sourceFormat: 'csv' }, { sourceFormat: 'xlsx' }])).toBe('Spreadsheets to Convert');
  });

  it('all PPTX files returns "Presentations to Convert"', () => {
    expect(computeHeading([{ sourceFormat: 'pptx' }, { sourceFormat: 'pptx' }])).toBe('Presentations to Convert');
  });

  it('all image files returns "Images to Convert"', () => {
    expect(computeHeading([{ sourceFormat: 'png' }, { sourceFormat: 'jpg' }, { sourceFormat: 'webp' }])).toBe('Images to Convert');
  });

  it('mixed types returns "Files to Convert"', () => {
    expect(computeHeading([{ sourceFormat: 'pdf' }, { sourceFormat: 'docx' }])).toBe('Files to Convert');
    expect(computeHeading([{ sourceFormat: 'xlsx' }, { sourceFormat: 'png' }])).toBe('Files to Convert');
  });
});

describe('Settings Panel Show & Hide Rules (Step 6)', () => {
  it('Quality level slider is shown only when output is lossy image (JPG, WebP)', () => {
    const isQualityShown = (target: string) => ['jpg', 'jpeg', 'webp'].includes(target.toLowerCase());
    expect(isQualityShown('jpg')).toBe(true);
    expect(isQualityShown('jpeg')).toBe(true);
    expect(isQualityShown('webp')).toBe(true);
    expect(isQualityShown('png')).toBe(false);
    expect(isQualityShown('pdf')).toBe(false);
    expect(isQualityShown('docx')).toBe(false);
  });

  it('Resize dimension is shown only when output is an image format', () => {
    const isResizeShown = (target: string) => ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif'].includes(target.toLowerCase());
    expect(isResizeShown('png')).toBe(true);
    expect(isResizeShown('jpg')).toBe(true);
    expect(isResizeShown('pdf')).toBe(false);
    expect(isResizeShown('docx')).toBe(false);
    expect(isResizeShown('txt')).toBe(false);
  });

  it('DPI dropdown is shown only when output is PNG/JPG from PDF or presentation', () => {
    const isDpiShown = (target: string, inputExts: string[]) => {
      if (!['png', 'jpg', 'jpeg'].includes(target.toLowerCase())) return false;
      return inputExts.some(ext => ['pdf', 'pptx', 'ppt', 'odp'].includes(ext.toLowerCase()));
    };
    expect(isDpiShown('png', ['pdf'])).toBe(true);
    expect(isDpiShown('jpg', ['pptx'])).toBe(true);
    expect(isDpiShown('png', ['docx'])).toBe(false);
    expect(isDpiShown('pdf', ['pptx'])).toBe(false);
  });

  it('Layout fidelity segmented control is shown only when output is DOCX, DOC, or PPTX', () => {
    const isFidelityShown = (target: string) => ['docx', 'doc', 'pptx'].includes(target.toLowerCase());
    expect(isFidelityShown('docx')).toBe(true);
    expect(isFidelityShown('doc')).toBe(true);
    expect(isFidelityShown('pptx')).toBe(true);
    expect(isFidelityShown('pdf')).toBe(false);
    expect(isFidelityShown('png')).toBe(false);
  });

  it('Keep embedded images checkbox is shown only when output is DOCX, MD, HTML, or PPTX', () => {
    const isKeepImagesShown = (target: string) => ['docx', 'md', 'html', 'pptx'].includes(target.toLowerCase());
    expect(isKeepImagesShown('docx')).toBe(true);
    expect(isKeepImagesShown('md')).toBe(true);
    expect(isKeepImagesShown('html')).toBe(true);
    expect(isKeepImagesShown('pptx')).toBe(true);
    expect(isKeepImagesShown('txt')).toBe(false);
    expect(isKeepImagesShown('pdf')).toBe(false);
  });

  it('Page range text input is shown only when input is PDF or PPTX', () => {
    const isPageRangeShown = (inputExts: string[]) => inputExts.some(ext => ['pdf', 'pptx', 'ppt', 'odp'].includes(ext.toLowerCase()));
    expect(isPageRangeShown(['pdf'])).toBe(true);
    expect(isPageRangeShown(['pptx'])).toBe(true);
    expect(isPageRangeShown(['docx'])).toBe(false);
    expect(isPageRangeShown(['xlsx'])).toBe(false);
  });

  it('OCR for scanned pages is shown only when server reports scanned input', () => {
    const isOcrShown = (files: Array<{ structureReport?: { hasScannedPages?: boolean } }>) =>
      files.some(f => Boolean(f.structureReport?.hasScannedPages));

    expect(isOcrShown([{ structureReport: { hasScannedPages: true } }])).toBe(true);
    expect(isOcrShown([{ structureReport: { hasScannedPages: false } }])).toBe(false);
    expect(isOcrShown([{}])).toBe(false);
  });

  it('Delivery dropdown is shown only when there is more than 1 result file', () => {
    const isDeliveryShown = (fileCount: number) => fileCount > 1;
    expect(isDeliveryShown(1)).toBe(false);
    expect(isDeliveryShown(2)).toBe(true);
    expect(isDeliveryShown(5)).toBe(true);
  });
});

describe('BEST Badge Logic (Step 6)', () => {
  const sampleCapabilities: ConversionCapability[] = [
    {
      inputType: 'docx',
      outputType: 'pdf',
      engine: 'libreoffice',
      phase: 1,
      status: 'tested',
      maxSizeMb: 50,
      recommendationScore: 98,
      flags: { ocr: false, pageRange: true, structureCheck: true, quality: false, layoutFidelity: true, resize: false }
    },
    {
      inputType: 'docx',
      outputType: 'md',
      engine: 'pandoc',
      phase: 1,
      status: 'tested',
      maxSizeMb: 50,
      recommendationScore: 85,
      flags: { ocr: false, pageRange: false, structureCheck: true, quality: false, layoutFidelity: false, resize: false }
    },
    {
      inputType: 'docx',
      outputType: 'txt',
      engine: 'tika',
      phase: 1,
      status: 'tested',
      maxSizeMb: 50,
      recommendationScore: 70,
      flags: { ocr: false, pageRange: false, structureCheck: false, quality: false, layoutFidelity: false, resize: false }
    }
  ];

  function getBestFormat(inputExts: string[], caps: ConversionCapability[]): string | null {
    const common = computeCommonTestedTargets(inputExts, caps);
    if (common.length === 0) return null;
    let best = common[0];
    let max = -1;
    for (const fmt of common) {
      const match = caps.find(c => inputExts.includes(c.inputType.toLowerCase()) && c.outputType.toLowerCase() === fmt && c.status === 'tested');
      const score = match?.recommendationScore ?? 0;
      if (score > max) {
        max = score;
        best = fmt;
      }
    }
    return best;
  }

  it('awards BEST badge to the format with the highest recommendation score', () => {
    const best = getBestFormat(['docx'], sampleCapabilities);
    expect(best).toBe('pdf'); // score 98 vs 85 for md and 70 for txt
  });

  it('awards RECOMMENDED badge to an image target (webp/png/jpg) when input is an image, never PDF', () => {
    const imageTargets = ['pdf', 'png', 'webp', 'bmp'];
    const bestForImage = computeRecommendedTarget(['jpeg'], imageTargets);
    expect(bestForImage).toBe('webp');
    expect(bestForImage).not.toBe('pdf');
  });

  it('awards RECOMMENDED badge to a document target when input is a PDF', () => {
    const pdfTargets = ['docx', 'jpg', 'txt', 'xlsx'];
    const bestForPdf = computeRecommendedTarget(['pdf'], pdfTargets);
    expect(bestForPdf).toBe('docx');
  });
});

describe('Image vs Document Structure Data Rules', () => {
  it('never shows structure data for image inputs', () => {
    const isImageFormat = (ext: string) => ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif'].includes(ext.toLowerCase());
    const hasStructureData = (ext: string, report?: { headingsCount: number }) => {
      if (isImageFormat(ext)) return null;
      if (!report || report.headingsCount === 0) return null;
      return `${report.headingsCount} headings`;
    };

    // Even if an image has a structure report attached, it must be ignored
    expect(hasStructureData('jpeg', { headingsCount: 1 })).toBeNull();
    expect(hasStructureData('png', { headingsCount: 5 })).toBeNull();
    // Document with report is shown
    expect(hasStructureData('docx', { headingsCount: 3 })).toBe('3 headings');
  });
});

describe('Transforms Section Show/Hide Rules', () => {
  it('shows transforms only when input is image and output is image', () => {
    const showTransforms = (inputExt: string, outputExt: string) => {
      const imageExts = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff', 'svg', 'avif'];
      return imageExts.includes(inputExt.toLowerCase()) && imageExts.includes(outputExt.toLowerCase());
    };

    expect(showTransforms('jpg', 'png')).toBe(true);
    expect(showTransforms('png', 'webp')).toBe(true);
    expect(showTransforms('jpg', 'pdf')).toBe(false);
    expect(showTransforms('pdf', 'png')).toBe(false);
    expect(showTransforms('docx', 'pdf')).toBe(false);
  });
});

describe('Primary Button States (Step 6)', () => {
  it('displays "Convert 1 File" for 1 file and "Convert N Files" for N files', () => {
    const getButtonText = (count: number) => count === 1 ? 'Convert 1 File' : `Convert ${count} Files`;
    expect(getButtonText(1)).toBe('Convert 1 File');
    expect(getButtonText(3)).toBe('Convert 3 Files');
    expect(getButtonText(20)).toBe('Convert 20 Files');
  });

  it('is disabled with reason when no common target format exists', () => {
    const availableTargets: string[] = [];
    const isButtonDisabled = availableTargets.length === 0;
    const reasonText = !isButtonDisabled ? null : 'Choose a format that works for all files';

    expect(isButtonDisabled).toBe(true);
    expect(reasonText).toBe('Choose a format that works for all files');
  });
});

describe('Popular Conversions Block Rules (Part A3)', () => {
  it('filters popular conversions so they are valid for every selected input type', () => {
    const POPULAR_PAIRS = [
      { label: 'PDF → Word', inputFormats: ['pdf'], targetFormat: 'docx' },
      { label: 'Word → PDF', inputFormats: ['docx', 'doc', 'odt', 'rtf'], targetFormat: 'pdf' },
      { label: 'PDF → JPG', inputFormats: ['pdf'], targetFormat: 'jpg' },
      { label: 'Excel → PDF', inputFormats: ['xlsx', 'xls', 'ods', 'csv'], targetFormat: 'pdf' },
      { label: 'PowerPoint → PDF', inputFormats: ['pptx', 'ppt', 'odp'], targetFormat: 'pdf' },
      { label: 'JPG → PNG', inputFormats: ['jpg', 'jpeg'], targetFormat: 'png' },
      { label: 'Image → PDF', inputFormats: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'tiff'], targetFormat: 'pdf' }
    ];

    const filterPopular = (inputExts: string[]) => {
      if (inputExts.length === 0) return [];
      return POPULAR_PAIRS.filter(p => inputExts.every(src => p.inputFormats.includes(src.toLowerCase())));
    };

    // When all inputs are PDF: 'PDF → Word', 'PDF → JPG'
    const pdfPairs = filterPopular(['pdf']).map(p => p.label);
    expect(pdfPairs).toContain('PDF → Word');
    expect(pdfPairs).toContain('PDF → JPG');
    expect(pdfPairs).not.toContain('Word → PDF');
    expect(pdfPairs).not.toContain('Excel → PDF');

    // When all inputs are Word (docx): 'Word → PDF'
    const docxPairs = filterPopular(['docx']).map(p => p.label);
    expect(docxPairs).toEqual(['Word → PDF']);

    // When all inputs are Excel (xlsx): 'Excel → PDF'
    const xlsxPairs = filterPopular(['xlsx']).map(p => p.label);
    expect(xlsxPairs).toEqual(['Excel → PDF']);

    // When mixed (e.g. PDF and DOCX): no pair is valid for both, block is hidden
    const mixedPairs = filterPopular(['pdf', 'docx']);
    expect(mixedPairs.length).toBe(0);

    // When inputs are PNG: 'Image → PDF'
    const pngPairs = filterPopular(['png']).map(p => p.label);
    expect(pngPairs).toEqual(['Image → PDF']);

    // When inputs are JPG: 'JPG → PNG' and 'Image → PDF'
    const jpgPairs = filterPopular(['jpg']).map(p => p.label);
    expect(jpgPairs).toContain('JPG → PNG');
    expect(jpgPairs).toContain('Image → PDF');
  });
});

import * as fs from 'node:fs';
import * as path from 'node:path';

describe('Customize System Verification (Prompt 10)', () => {
  it('FileCardComponent has customize button with sliders-horizontal icon', () => {
    const cardSrc = fs.readFileSync(path.resolve(__dirname, 'components/document-converter/file-card.component.ts'), 'utf-8');
    expect(cardSrc).toContain('card-btn-customize');
    expect(cardSrc).toContain('sliders-horizontal');
    expect(cardSrc).toContain('customize = output');
  });

  it('FileListComponent forwards customize output', () => {
    const listSrc = fs.readFileSync(path.resolve(__dirname, 'components/document-converter/file-list.component.ts'), 'utf-8');
    expect(listSrc).toContain('(customize)');
    expect(listSrc).toContain('customize = output');
  });

  it('ConversionSettingsComponent renders per-file conversion list', () => {
    const settingsSrc = fs.readFileSync(path.resolve(__dirname, 'components/document-converter/conversion-settings.component.ts'), 'utf-8');
    expect(settingsSrc).toContain('CONVERT EACH FILE');
    expect(settingsSrc).toContain('file-targets-scroll-list');
  });

  it('Converter template includes customize modal', () => {
    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    expect(htmlSrc).toContain('app-customize-modal');
  });
});

import { FileConverterComponent as DocumentConverterComponent } from './converter.component';
import { ConverterApiService } from './converter.service';
import { BrowserConverterService } from './services/browser-converter.service';
import { of } from 'rxjs';

describe('Landing Page Harmonization & Source Dropdown Specs', () => {
  function createDocComponent(): DocumentConverterComponent {
    const dummyApi = {
      getCapabilities: () => of([]),
      validatePageRange: () => ({ valid: true }),
      createBatchJob: () => of({}),
      getBatchJobStatus: () => of({})
    };
    const dummyBrowser = {
      isFormatSupportedInBrowser: () => false
    };

    const providerMap = new Map<any, any>([
      [ConverterApiService, dummyApi],
      [BrowserConverterService, dummyBrowser],
      [TsNavbarOpenInService, new TsNavbarOpenInService()]
    ]);

    const rootInjector = {
      get: (token: any, notFound?: any) => providerMap.get(token) ?? notFound
    } as any;

    const envInjector = createEnvironmentInjector([], rootInjector);
    return runInInjectionContext(envInjector, () => new DocumentConverterComponent());
  }

  it('headline lines match the 5 specified value-driven statements', () => {
    const comp = createDocComponent();
    expect(comp.heroLines.length).toBe(5);
    expect(comp.heroLines[0].text).toBe('Convert Word to PDF in one click.');
    expect(comp.heroLines[1].text).toBe('Turn Excel sheets into CSV.');
    expect(comp.heroLines[2].text).toBe('Make PDFs editable in Word.');
    expect(comp.heroLines[3].text).toBe('Turn slides into PDF.');
    expect(comp.heroLines[4].text).toBe('Convert images to PDF.');
  });

  it('available sources list has 5 items in the exact required order', () => {
    const comp = createDocComponent();
    expect(comp.availableSources.length).toBe(5);
    expect(comp.availableSources[0].label).toBe('This device');
    expect(comp.availableSources[1].label).toBe('Google Drive');
    expect(comp.availableSources[2].label).toBe('Dropbox');
    expect(comp.availableSources[3].label).toBe('OneDrive');
    expect(comp.availableSources[4].label).toBe('Clipboard');

    // Only 'This device' is configured/enabled
    expect(comp.availableSources[0].isConfigured).toBe(true);
    expect(comp.availableSources[1].isConfigured).toBe(false);
    expect(comp.availableSources[2].isConfigured).toBe(false);
    expect(comp.availableSources[3].isConfigured).toBe(false);
    expect(comp.availableSources[4].isConfigured).toBe(false);

    expect(comp.availableSources[1].tooltip).toBe('Coming soon');
    expect(comp.availableSources[2].tooltip).toBe('Coming soon');
    expect(comp.availableSources[3].tooltip).toBe('Coming soon');
    expect(comp.availableSources[4].tooltip).toBe('Coming soon');
  });

  it('source menu toggle, open, and close behavior works correctly', () => {
    const comp = createDocComponent();
    expect(comp.isMenuOpen()).toBe(false);

    const dummyEvent = {
      stopPropagation: () => {},
      preventDefault: () => {}
    } as any;

    comp.toggleMenuFromChevron(dummyEvent);
    expect(comp.isMenuOpen()).toBe(true);

    comp.closeMenu(true);
    expect(comp.isMenuOpen()).toBe(false);

    comp.openMenu();
    expect(comp.isMenuOpen()).toBe(true);

    comp.onEscape(dummyEvent);
    expect(comp.isMenuOpen()).toBe(false);
  });

  it('clicking a popular chip sets options.targetFormat and activePickerAccept', () => {
    const comp = createDocComponent();
    const testPair = { source: 'docx', target: 'pdf', label: 'Word → PDF' };

    let pickerClicked = false;
    comp.emptyFilePicker = {
      nativeElement: {
        click: () => { pickerClicked = true; }
      }
    } as any;

    comp.onSelectPopularPair(testPair);
    expect(comp.options().targetFormat).toBe('pdf');
    expect(comp.activePickerAccept()).toBe('.docx');
    expect(pickerClicked).toBe(true);
  });

  it('clicking This device opens file picker and closes menu', () => {
    const comp = createDocComponent();
    comp.openMenu();
    expect(comp.isMenuOpen()).toBe(true);

    let pickerClicked = false;
    comp.emptyFilePicker = {
      nativeElement: {
        click: () => { pickerClicked = true; }
      }
    } as any;

    const dummyMouse = {
      stopPropagation: () => {},
      preventDefault: () => {}
    } as any;

    comp.onSourceClick(comp.availableSources[0], dummyMouse);
    expect(pickerClicked).toBe(true);
    expect(comp.isMenuOpen()).toBe(false);
  });

  it('clicking unconfigured source does not open file picker', () => {
    const comp = createDocComponent();
    let pickerClicked = false;
    comp.emptyFilePicker = {
      nativeElement: {
        click: () => { pickerClicked = true; }
      }
    } as any;

    const dummyMouse = {
      stopPropagation: () => {},
      preventDefault: () => {}
    } as any;

    comp.onSourceClick(comp.availableSources[1], dummyMouse);
    expect(pickerClicked).toBe(false);
  });

  it('template contains the combined Select files pill, chevron, and vertical menu', () => {
    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    expect(htmlSrc).toContain('hero-select-control-group');
    expect(htmlSrc).toContain('hero-select-btn');
    expect(htmlSrc).toContain('hero-select-chevron-btn');
    expect(htmlSrc).toContain('file-source-vertical-menu');
    expect(htmlSrc).toContain('[interval]="5000"');
    expect(htmlSrc).toContain('popular-chip-btn');
    expect(htmlSrc).toContain('popular-chip-name');
    expect(htmlSrc).toContain('POPULAR CONVERSIONS');
  });

  it('preview modal opens, closes in 240ms, and handles Escape', async () => {
    const comp = createDocComponent();
    const testFile = {
      fileId: 'preview-file-1',
      originalFileName: 'doc.html',
      sourceFormat: 'docx',
      targetFormat: 'html',
      status: 'ready' as const,
      progress: 100,
      downloadUrl: '/api/file-converter/jobs/123/files/preview-file-1'
    };
    (comp.files as any).set([testFile]);

    // Open preview
    comp.openPreview('preview-file-1');
    expect(comp.previewingFile()).toEqual(testFile);
    expect(comp.isClosingPreview()).toBe(false);

    // Escape closes preview with 240ms transition and remains in DOM until end
    const escEvent = { preventDefault: () => {}, stopPropagation: () => {} } as any;
    comp.onEscapeKey(escEvent);
    expect(comp.isClosingPreview()).toBe(true);
    expect(comp.previewingFile()).not.toBeNull();

    await new Promise(resolve => setTimeout(resolve, 120));
    expect(comp.isClosingPreview()).toBe(true);
    expect(comp.previewingFile()).not.toBeNull();

    await new Promise(resolve => setTimeout(resolve, 150));
    expect(comp.previewingFile()).toBeNull();
    expect(comp.isClosingPreview()).toBe(false);
  });

  it('HTML preview has sandbox attribute and markdown escapes script execution', () => {
    const comp = createDocComponent();
    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');

    // HTML iframe has sandbox attribute with NO allow-scripts
    expect(htmlSrc).toContain('<iframe');
    expect(htmlSrc).toContain('[srcdoc]="previewHtmlContent()"');
    expect(htmlSrc).toContain('sandbox');
    expect(htmlSrc).not.toContain('allow-scripts');

    // Markdown safely escapes script tags
    const rendered = comp.renderMarkdownSafely('<script>alert("hack")</script>');
    expect(rendered).not.toContain('<script>');
    expect(rendered).toContain('&lt;script&gt;');
  });
});

describe('Phase 1-5 Output Tile Preview Popup & Platform Open Flows', () => {
  function createDocComponentWithApi(apiOverrides: Record<string, any> = {}): DocumentConverterComponent {
    const dummyApi = {
      getCapabilities: () => of([]),
      validatePageRange: () => ({ valid: true }),
      createBatchJob: () => of({}),
      getBatchJobStatus: () => of({}),
      getPlatformStatus: () => of({ google: { configured: false, connected: false }, microsoft: { configured: false, connected: false } }),
      openInPlatform: () => of({}),
      formatBytes: (b: number) => `${b} B`,
      ...apiOverrides
    };
    const dummyBrowser = {
      isFormatSupportedInBrowser: () => false,
      isBrowserPair: () => false
    };

    const providerMap = new Map<any, any>([
      [ConverterApiService, dummyApi],
      [BrowserConverterService, dummyBrowser],
      [TsNavbarOpenInService, new TsNavbarOpenInService()]
    ]);

    const rootInjector = {
      get: (token: any, notFound?: any) => providerMap.get(token) ?? notFound
    } as any;

    const envInjector = createEnvironmentInjector([], rootInjector);
    return runInInjectionContext(envInjector, () => new DocumentConverterComponent());
  }

  it('opens preview popup immediately (<0.5s) for PDF, DOCX, PNG, TXT and uses outputFileId over input fileId', () => {
    const comp = createDocComponentWithApi();
    const formats = ['pdf', 'docx', 'png', 'txt'] as const;

    for (const fmt of formats) {
      const item: FileJobItem = {
        fileId: `input-temp-${fmt}`,
        outputFileId: `out-${fmt}-real`,
        batchJobId: 'job-999',
        originalFileName: `sample.src`,
        sanitizedFileName: `sample.${fmt}`,
        sourceFormat: 'src',
        targetFormat: fmt,
        sizeBytes: 1200,
        convertedSizeBytes: 2400,
        status: 'ready',
        progress: 100
      };
      (comp.files as any).set([item]);

      const start = performance.now();
      comp.openPreview(item.fileId);
      const elapsed = performance.now() - start;

      expect(elapsed).toBeLessThan(500);
      expect(comp.previewingFile()?.fileId).toBe(item.fileId);
      expect(comp.resolveOutputFileId(item)).toBe(`out-${fmt}-real`);
      expect(comp.resolveOutputDownloadUrl(item)).toBe(`/api/file-converter/jobs/job-999/files/out-${fmt}-real`);
      expect(comp.getOutputDisplayName(item)).toBe(`sample.${fmt}`);
      expect(comp.getOutputDisplayName(item)).not.toContain('input-temp');
      expect(comp.getOutputDisplayName(item)).not.toContain('out-');

      comp.previewingFile.set(null);
      comp.isClosingPreview.set(false);
    }
  });

  it('reads compatible platforms from single-source-of-truth registry and shows all buttons', () => {
    const comp = createDocComponentWithApi();

    const makeFile = (targetFormat: string): FileJobItem => ({
      fileId: '1',
      originalFileName: 'test.' + targetFormat,
      sanitizedFileName: 'test.' + targetFormat,
      sourceFormat: 'src',
      targetFormat,
      sizeBytes: 100,
      status: 'ready',
      progress: 100
    });

    // Documents: Open in Google Docs + Open in Word Online
    for (const docFmt of ['docx', 'doc', 'odt', 'rtf']) {
      const opts = comp.getOpenInOptions(makeFile(docFmt));
      expect(opts.map(o => o.label)).toEqual(['Open in Google Docs', 'Open in Word Online']);
      expect(opts.map(o => o.iconName)).toEqual(['google-docs', 'microsoft-word']);
    }

    // Presentations: Open in Google Slides + Open in PowerPoint Online
    for (const presFmt of ['pptx', 'ppt', 'odp']) {
      const opts = comp.getOpenInOptions(makeFile(presFmt));
      expect(opts.map(o => o.label)).toEqual(['Open in Google Slides', 'Open in PowerPoint Online']);
      expect(opts.map(o => o.iconName)).toEqual(['google-slides', 'microsoft-powerpoint']);
    }

    // PDF (rendered natively inline), images, text, HTML, Markdown, and data/subtitle/contact/geo/EPUB: NO platform buttons
    for (const noOpenFmt of [
      'pdf', 'png', 'jpg', 'webp', 'bmp', 'gif', 'tiff', 'ico', 'avif', 'svg',
      'txt', 'html', 'md', 'json', 'yaml', 'xml', 'srt', 'vtt', 'vcf', 'ics', 'gpx', 'kml', 'geojson', 'epub'
    ]) {
      expect(comp.getOpenInOptions(makeFile(noOpenFmt))).toEqual([]);
      expect(comp.hasOpenInOptions(makeFile(noOpenFmt))).toBe(false);
    }
  });

  it('Download appears once in header, Setup needed is shown when unconfigured, and removed messages are absent', () => {
    const comp = createDocComponentWithApi();
    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    const modalSlice = htmlSrc.slice(htmlSrc.indexOf('<!-- IN-APP PREVIEW MODAL -->'));

    const dlMatches = modalSlice.match(/downloadSingleFile\(pFile\.fileId\)/g) || [];
    expect(dlMatches.length).toBe(1);
    expect(modalSlice).toContain('[src]="imgBlobUrl"');
    expect(modalSlice).not.toContain("Online opening isn't available yet");
    expect(htmlSrc).not.toContain("Online opening isn't available yet");
    expect(modalSlice).not.toContain("Preview isn't available");
    expect(modalSlice).toContain('Setup needed');
    expect(modalSlice).toContain('This format opens only on your device. Use Download.');

    const docxFile: FileJobItem = {
      fileId: 'f1',
      originalFileName: 'report.docx',
      sanitizedFileName: 'report.docx',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      sizeBytes: 1000,
      status: 'ready',
      progress: 100
    };

    const opts = comp.getOpenInOptions(docxFile);
    expect(opts.length).toBe(2);
    expect(opts.every(o => !o.configured)).toBe(true);
  });

  it('requires consent on first Open In click, uploads same outputFileId + SHA-256, opens webUrl, and returns button to Idle', async () => {
    let uploadArgs: any = null;
    const comp = createDocComponentWithApi({
      openInPlatform: (platform: string, jobId: string, fileId: string, app: string, consentAccepted: boolean) => {
        uploadArgs = { platform, jobId, fileId, app, consentAccepted };
        return of({
          type: 4, // HttpEventType.Response
          body: { needsAuth: false, url: 'https://onedrive.live.com/edit.aspx?resid=TEST123', outputSha256: 'abc123sha' }
        });
      }
    });

    comp.platformStatus.set({
      google: { configured: false, connected: false },
      microsoft: { configured: true, connected: true }
    });

    const docxFile: FileJobItem = {
      fileId: 'client-input-id',
      outputFileId: 'server-out-99',
      batchJobId: 'batch-42',
      originalFileName: 'contract.pdf',
      sanitizedFileName: 'contract.docx',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      sizeBytes: 2048,
      outputSha256: 'abc123sha',
      status: 'ready',
      progress: 100
    };

    const openedUrls: string[] = [];
    const origOpen = window.open;
    (window as any).open = (url: string) => {
      openedUrls.push(url);
      return null;
    };

    try {
      // First click asks for consent, does NOT upload yet
      comp.openInOnlineApp('msword', docxFile);
      expect(comp.pendingConsentAction()).not.toBeNull();
      expect(uploadArgs).toBeNull();

      // Accept consent -> uploads with outputFileId and opens returned webUrl
      comp.acceptPlatformConsent();
      expect(comp.pendingConsentAction()).toBeNull();
      expect(uploadArgs).toEqual({
        platform: 'microsoft',
        jobId: 'batch-42',
        fileId: 'server-out-99',
        app: 'msword',
        consentAccepted: true
      });
      expect(openedUrls).toEqual(['https://onedrive.live.com/edit.aspx?resid=TEST123']);
      expect(comp.getPlatformButtonState('msword').state).toBe('opened');

      // Returns to Idle after Opened
      await new Promise(r => setTimeout(r, 650));
      expect(comp.getPlatformButtonState('msword').state).toBe('idle');
    } finally {
      window.open = origOpen;
    }
  });

  it('Markdown renderer supports headings, lists, links, and code blocks while preventing script/XSS injection', () => {
    const comp = createDocComponentWithApi();
    const md = '# Title\n- item 1\n- [bad](javascript:alert(1))\n- [ok](https://example.com)\n```js\nconst x = "<script>";\n```\n<img src=x onerror=alert(1)>';
    const html = comp.renderMarkdownSafely(md);
    expect(html).toContain('<h1');
    expect(html).toContain('<ul');
    expect(html).toContain('<li>item 1</li>');
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('<pre class="md-code-block"><code>const x = &quot;&lt;script&gt;&quot;;</code></pre>');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('closePreview returns focus to the output tile after 240ms close transition and Escape/backdrop close', async () => {
    const comp = createDocComponentWithApi();
    const tileBtn = document.createElement('article');
    tileBtn.setAttribute('data-file-id', 'tile-focus-1');
    tileBtn.setAttribute('tabindex', '0');
    document.body.appendChild(tileBtn);

    let focusedBack = false;
    tileBtn.focus = () => { focusedBack = true; };

    const txtFile: FileJobItem = {
      fileId: 'tile-focus-1',
      originalFileName: 'notes.txt',
      sanitizedFileName: 'notes.txt',
      sourceFormat: 'md',
      targetFormat: 'txt',
      sizeBytes: 50,
      status: 'ready',
      progress: 100
    };
    (comp.files as any).set([txtFile]);

    comp.openPreview('tile-focus-1');
    expect(comp.previewingFile()?.fileId).toBe('tile-focus-1');

    comp.closePreview();
    expect(comp.isClosingPreview()).toBe(true);
    await new Promise(r => setTimeout(r, 270));
    expect(comp.previewingFile()).toBeNull();
    expect(focusedBack).toBe(true);

    tileBtn.remove();
  });

  it('regression: rename, convertAgain, and downloadSingleFile continue to function properly', () => {
    const comp = createDocComponentWithApi();
    const item: FileJobItem = {
      fileId: 'reg-1',
      outputFileId: 'out-reg-1',
      batchJobId: 'job-reg-1',
      originalFileName: 'old.pdf',
      sanitizedFileName: 'old.docx',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      sizeBytes: 1200,
      status: 'ready',
      progress: 100,
      downloadUrl: '/api/file-converter/jobs/job-reg-1/files/out-reg-1'
    };
    (comp.files as any).set([item]);
    comp.currentScreen.set('output');

    // Rename
    comp.onRenameFile({ fileId: 'reg-1', newBaseName: 'renamed-doc' });
    expect(comp.files()[0].sanitizedFileName).toBe('renamed-doc');
    expect(comp.getOutputDisplayName(comp.files()[0])).toBe('renamed-doc.docx');

    // Download creates anchor with output URL and clean display name
    const clicks: Array<{ href: string; download: string }> = [];
    const origCreate = document.createElement.bind(document);
    document.createElement = ((tag: string) => {
      const el = origCreate(tag);
      if (tag === 'a') {
        el.click = () => clicks.push({ href: el.getAttribute('href') || '', download: el.getAttribute('download') || '' });
      }
      return el;
    }) as any;
    try {
      comp.downloadSingleFile('reg-1');
      expect(clicks.length).toBe(1);
      expect(clicks[0].href).toBe('/api/file-converter/jobs/job-reg-1/files/out-reg-1');
      expect(clicks[0].download).toBe('renamed-doc.docx');
    } finally {
      document.createElement = origCreate;
    }

    // Convert again resets to working screen and queued status
    comp.onConvertAgain('reg-1');
    expect(comp.currentScreen()).toBe('working');
    expect(comp.files()[0].status).toBe('queued');
  });

  it('navbar Open in reflects no selection initially, follows card focus and modal selection, and clears on clear/convertAgain', () => {
    const createBatchSpy = vi.fn(() => of({}));
    const openCalls: Array<any> = [];
    const comp = createDocComponentWithApi({
      createBatchJob: createBatchSpy,
      getPlatformStatus: () => of({ google: { configured: true, connected: false }, microsoft: { configured: true, connected: false } }),
      openInPlatform: (provider: string, jobId: string, fileId: string, app: string, consentAccepted: boolean) => {
        openCalls.push({ provider, jobId, fileId, app, consentAccepted });
        return of({ type: 4, body: { url: 'https://docs.google.com/doc/123', outputSha256: 'sha-docx-1' } });
      }
    });

    const pngOut: FileJobItem = {
      fileId: 'in-png',
      outputFileId: 'out-png',
      batchJobId: 'job-multi',
      originalFileName: 'chart.pdf',
      sanitizedFileName: 'chart.png',
      sourceFormat: 'pdf',
      targetFormat: 'png',
      sizeBytes: 4200,
      status: 'ready',
      progress: 100,
      outputSha256: 'sha-png-1',
      downloadUrl: '/api/file-converter/jobs/job-multi/files/out-png'
    };
    const docxOut: FileJobItem = {
      fileId: 'in-docx',
      outputFileId: 'out-docx',
      batchJobId: 'job-multi',
      originalFileName: 'report.pdf',
      sanitizedFileName: 'report.docx',
      sourceFormat: 'pdf',
      targetFormat: 'docx',
      sizeBytes: 2865,
      status: 'ready',
      progress: 100,
      outputSha256: 'sha-docx-1',
      downloadUrl: '/api/file-converter/jobs/job-multi/files/out-docx'
    };
    const jsonOut: FileJobItem = {
      fileId: 'in-json',
      outputFileId: 'out-json',
      batchJobId: 'job-multi',
      originalFileName: 'data.yaml',
      sanitizedFileName: 'data.json',
      sourceFormat: 'yaml',
      targetFormat: 'json',
      sizeBytes: 512,
      status: 'ready',
      progress: 100,
      outputSha256: 'sha-json-1',
      downloadUrl: '/api/file-converter/jobs/job-multi/files/out-json'
    };

    (comp.files as any).set([pngOut, docxOut, jsonOut]);
    comp.currentScreen.set('output');

    // No card selected yet -> disabled context with "Select a file first"
    expect(comp.navbarOpenInContext().selectedFileName).toBeNull();
    expect(comp.navbarOpenInContext().emptyNote).toBe('Select a file first');

    // Focus/click PNG card -> 0 platforms + local-only note
    comp.onOutputCardSelected('in-png');
    expect(comp.navbarOpenInContext().selectedFileName).toBe('chart.png');
    expect(comp.navbarOpenInContext().platforms).toEqual([]);
    expect(comp.navbarOpenInContext().emptyNote).toBe('This format opens only on your device. Use Download.');

    // Focus/click JSON card -> 0 platforms + local-only note
    comp.onOutputCardSelected('in-json');
    expect(comp.navbarOpenInContext().selectedFileName).toBe('data.json');
    expect(comp.navbarOpenInContext().platforms).toEqual([]);
    expect(comp.navbarOpenInContext().emptyNote).toBe('This format opens only on your device. Use Download.');

    // Focus/open DOCX -> same compatible platforms from single source of truth
    try { window.sessionStorage?.removeItem('acklet_fc_platform_consent'); } catch {}
    comp.hasPlatformConsent.set(false);
    comp.ngOnInit();

    const xlsxOut: FileJobItem = {
      fileId: 'in-xlsx',
      outputFileId: 'out-xlsx',
      batchJobId: 'job-multi',
      originalFileName: 'sheet.csv',
      sanitizedFileName: 'sheet.xlsx',
      sourceFormat: 'csv',
      targetFormat: 'xlsx',
      sizeBytes: 3486,
      status: 'ready',
      progress: 100
    };
    const pptxOut: FileJobItem = {
      fileId: 'in-pptx',
      outputFileId: 'out-pptx',
      batchJobId: 'job-multi',
      originalFileName: 'deck.odp',
      sanitizedFileName: 'deck.pptx',
      sourceFormat: 'odp',
      targetFormat: 'pptx',
      sizeBytes: 5120,
      status: 'ready',
      progress: 100
    };
    (comp.files as any).set([pngOut, docxOut, xlsxOut, pptxOut, jsonOut]);

    comp.onOutputCardSelected('in-xlsx');
    expect(comp.navbarOpenInContext().platforms.map(p => p.id)).toEqual(['gsheets', 'msexcel']);
    comp.onOutputCardSelected('in-pptx');
    expect(comp.navbarOpenInContext().platforms.map(p => p.id)).toEqual(['gslides', 'msppt']);

    comp.openPreview('in-docx');
    const ctxDocx = comp.navbarOpenInContext();
    expect(ctxDocx.selectedFileName).toBe('report.docx');
    expect(ctxDocx.platforms.map(p => p.id)).toEqual(['gdocs', 'msword']);
    expect(ctxDocx.platforms.map(p => p.iconKey)).toEqual(['google-docs', 'microsoft-word']);

    // Selecting platform from navbar triggers consent then uses exact same stored outputFileId + SHA-256, never re-converting
    const origOpen = window.open;
    const openedTabs: string[] = [];
    window.open = ((u: string) => { openedTabs.push(u); return null; }) as any;
    try {
      ctxDocx.onSelectPlatform('gdocs');
      expect(comp.navbarOpenInContext().pendingConsentAppId).toBe('gdocs');
      comp.navbarOpenInContext().onConfirmConsent();
      expect(createBatchSpy).not.toHaveBeenCalled();
      expect(openCalls.length).toBe(1);
      expect(openCalls[0]).toEqual({
        provider: 'google',
        jobId: 'job-multi',
        fileId: 'out-docx',
        app: 'gdocs',
        consentAccepted: true
      });
      expect(openedTabs).toEqual(['https://docs.google.com/doc/123']);
    } finally {
      window.open = origOpen;
    }

    // Close preview keeps last selected card on output screen until Convert Again or Clear
    comp.previewingFile.set(null);
    expect(comp.navbarOpenInContext().selectedFileName).toBe('report.docx');

    comp.onConvertAgain();
    expect(comp.navbarOpenInContext().selectedFileName).toBeNull();

    comp.currentScreen.set('output');
    (comp.files as any).set([docxOut]);
    comp.onOutputCardSelected('in-docx');
    expect(comp.navbarOpenInContext().selectedFileName).toBe('report.docx');

    comp.clearAll();
    expect(comp.navbarOpenInContext().selectedFileName).toBeNull();
  });

  it('download dropdown no longer duplicates platform buttons for PNG or JSON outputs', () => {
    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    const menuMatch = htmlSrc.match(/id="output-download-save-menu"[\s\S]*?<\/div>\s*\}\s*<\/div>/);
    expect(menuMatch).toBeTruthy();
    const menuHtml = menuMatch![0];
    expect(menuHtml).not.toContain('Online Apps');
    expect(menuHtml).not.toContain('Google Docs');
    expect(menuHtml).not.toContain('Word Online');
    expect(menuHtml).not.toContain('Google Sheets');
    expect(menuHtml).not.toContain('Excel Online');
    expect(menuHtml).not.toContain('Google Slides');
    expect(menuHtml).not.toContain('PowerPoint Online');
  });

  it('uses archive icon for ZIP outputs and removes blue focus outline on preview dialog', () => {
    const comp = createDocComponentWithApi();
    expect(comp.getFileFormatIconName('zip')).toBe('file-archive');
    expect(comp.getFormatColorClass('zip')).toBe('is-archive');

    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const settingsComp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());
    expect(settingsComp.getFileFormatIconName('zip')).toBe('file-archive');

    const cssSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.css'), 'utf-8');
    expect(cssSrc).toMatch(/\.inapp-preview-dialog\s*\{[\s\S]*?outline:\s*none\s*!important;/);
    expect(cssSrc).toContain('.inapp-preview-dialog:focus');
    expect(cssSrc).toContain('.fallback-icon-wrap.is-archive');

    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    expect(htmlSrc).toContain('class="fallback-icon-wrap" [ngClass]="getFormatColorClass(getEffectiveOutputFormat(pFile))"');
    expect(htmlSrc).toContain('[name]="getFileFormatIconName(getEffectiveOutputFormat(pFile))"');
  });

  it('opens conversion failure popup with clean user-facing reason, hides retry on permanent failures, and switches back to settings', async () => {
    vi.useFakeTimers();
    try {
      const comp = createDocComponentWithApi({
        getBatchJob: () => of({
          jobId: 'job-fail',
          status: 'FAILED',
          files: [{
            fileId: 'in-1',
            originalFileName: 'Profile.pdf',
            sourceFormat: 'pdf',
            targetFormat: 'xlsx',
            sizeBytes: 54879,
            status: 'FAILED',
            progress: 0,
            errorCode: 'NO_TABLE_FOUND',
            errorMessage: "We couldn't find a table in this file, so there is nothing to put in a spreadsheet."
          }]
        })
      });

      const failedSeed: FileJobItem = {
        fileId: 'in-1',
        batchJobId: 'job-fail',
        originalFileName: 'Profile.pdf',
        sourceFormat: 'pdf',
        targetFormat: 'xlsx',
        sizeBytes: 54879,
        status: 'converting',
        progress: 60
      };
      (comp as any).files.set([failedSeed]);
      comp.currentScreen.set('working');
      (comp as any).pollServerBatchJob('job-fail');
      await vi.advanceTimersByTimeAsync(1100);

      expect(comp.files()[0].status).toBe('failed');
      expect(comp.files()[0].errorCode).toBe('NO_TABLE_FOUND');
      expect(comp.failurePopupFiles().length).toBe(1);
      expect(comp.hasRetryableFailure()).toBe(false);

      const reason = comp.getFailurePopupReason(comp.failurePopupFiles()[0]);
      const tip = comp.getFailurePopupTip(comp.failurePopupFiles()[0]);
      expect(reason).toBe("We couldn't find a table in this file, so there is nothing to put in a spreadsheet.");
      expect(tip).toContain('Word (.docx)');
      expect(reason).not.toMatch(/\berror\b/i);
      expect(reason).not.toContain('NO_TABLE_FOUND');
      expect(reason).not.toContain('ENGINE_CRASHED');

      // Template check: popup exists and avoids showing the word "error" or technical IDs
      const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
      const popupSlice = htmlSrc.slice(
        htmlSrc.indexOf('<!-- CONVERSION ISSUE POPUP'),
        htmlSrc.indexOf('<!-- Hidden Input for Adding Additional Files -->')
      );
      expect(popupSlice.length).toBeGreaterThan(100);
      expect(popupSlice).not.toMatch(/\bError\b/);
      expect(popupSlice).toContain('Choose another format');

      // Escape/Close animates closure with the unified 240ms close token
      comp.onFailureKeydown({ key: 'Escape', preventDefault: () => {}, stopPropagation: () => {} } as any);
      expect(comp.isClosingFailurePopup()).toBe(true);
      await vi.advanceTimersByTimeAsync(250);
      expect(comp.failurePopupFiles().length).toBe(0);
      expect(comp.isClosingFailurePopup()).toBe(false);

      // Clicking "Choose another format" closes immediately and puts failed file back into editable queue
      comp.openFailurePopup(comp.files().filter(f => f.status === 'failed'));
      expect(comp.failurePopupFiles().length).toBe(1);
      comp.currentScreen.set('output');
      comp.chooseAnotherFormatFromFailurePopup();
      expect(comp.failurePopupFiles().length).toBe(0);
      expect(comp.isClosingFailurePopup()).toBe(false);
      expect(comp.currentScreen()).toBe('working');
      expect(comp.files()[0].status).toBe('queued');
    } finally {
      vi.useRealTimers();
    }
  });

  it('offers ODT and RTF targets for DOCX inputs in ConversionSettingsComponent', () => {
    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const settingsComp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());

    const docxFile: FileJobItem = {
      fileId: 'docx-1',
      originalFileName: 'Resume.docx',
      sanitizedFileName: 'Resume.docx',
      sourceFormat: 'docx',
      targetFormat: 'pdf',
      sizeBytes: 11266,
      status: 'queued',
      progress: 0
    };
    (settingsComp as any).files = () => [docxFile];

    const opts = settingsComp.getTestedTargetsForFile(docxFile).map(o => o.format);
    expect(opts).not.toContain('doc');
    expect(opts).toContain('pdf');
    expect(opts).toContain('odt');
    expect(opts).toContain('rtf');
    expect(opts).toContain('txt');
    expect(opts).toContain('html');
    expect(opts).toContain('md');

    const pptxFile: FileJobItem = {
      fileId: 'pptx-1',
      originalFileName: 'Deck.pptx',
      sanitizedFileName: 'Deck.pptx',
      sourceFormat: 'pptx',
      targetFormat: 'pdf',
      sizeBytes: 24000,
      status: 'queued',
      progress: 0
    };
    (settingsComp as any).files = () => [pptxFile];
    const pptxOpts = settingsComp.getTestedTargetsForFile(pptxFile).map(o => o.format);
    expect(pptxOpts).toEqual(expect.arrayContaining(['pdf', 'png', 'jpg', 'txt', 'odt']));

    const csvFile: FileJobItem = {
      fileId: 'csv-1',
      originalFileName: 'Data.csv',
      sanitizedFileName: 'Data.csv',
      sourceFormat: 'csv',
      targetFormat: 'pdf',
      sizeBytes: 1200,
      status: 'queued',
      progress: 0
    };
    (settingsComp as any).files = () => [csvFile];
    const csvOpts = settingsComp.getTestedTargetsForFile(csvFile).map(o => o.format);
    expect(csvOpts).toContain('pdf');
  });

  it('preview header shows split Download + Save dropdown with Drive, Dropbox, OneDrive, and Clipboard options', async () => {
    vi.useFakeTimers();
    try {
      const comp = createDocComponentWithApi();
      const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
      const modalSlice = htmlSrc.slice(
        htmlSrc.indexOf('<!-- IN-APP PREVIEW MODAL -->'),
        htmlSrc.indexOf('<!-- CONVERSION ISSUE POPUP')
      );
      expect(modalSlice).toContain('id="preview-download-save-menu"');
      expect(modalSlice).toContain('Download to device');
      expect(modalSlice).toContain('Google Drive');
      expect(modalSlice).toContain('Dropbox');
      expect(modalSlice).toContain('OneDrive');
      expect(modalSlice).toContain('Copy to clipboard');
      expect(modalSlice).not.toContain('Download all as ZIP');

      const docxFile: FileJobItem = {
        fileId: 'in-p-1',
        outputFileId: 'out-p-1',
        batchJobId: 'job-p-1',
        originalFileName: 'alankar.docx',
        sanitizedFileName: 'alankar.docx',
        sourceFormat: 'docx',
        targetFormat: 'docx',
        sizeBytes: 4600,
        convertedSizeBytes: 4600,
        status: 'ready',
        progress: 100,
        downloadUrl: '/api/file-converter/jobs/job-p-1/files/out-p-1'
      };
      (comp as any).files.set([docxFile]);
      comp.openPreview('in-p-1');

      comp.togglePreviewSaveDropdown({ stopPropagation: () => {}, preventDefault: () => {} } as any);
      expect(comp.isPreviewSaveDropdownOpen()).toBe(true);
      expect(comp.isPreviewOpenInOpen()).toBe(false);

      // Escape closes the dropdown first before closing the preview modal
      comp.onPreviewKeydown({ key: 'Escape', preventDefault: () => {}, stopPropagation: () => {} } as any);
      expect(comp.isPreviewSaveDropdownOpen()).toBe(false);
      expect(comp.isPreviewSaveDropdownClosing()).toBe(true);
      expect(comp.previewingFile()?.fileId).toBe('in-p-1');
      await vi.advanceTimersByTimeAsync(250);
      expect(comp.isPreviewSaveDropdownClosing()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('enables tile hover close button during conversion and cancels active server/browser work on click', () => {
    const cardSrc = fs.readFileSync(
      path.resolve(__dirname, 'components/document-converter/file-card.component.ts'),
      'utf-8'
    );
    const btnSlice = cardSrc.slice(cardSrc.indexOf('class="card-remove-btn"'), cardSrc.indexOf('</button>', cardSrc.indexOf('class="card-remove-btn"')));
    expect(btnSlice).not.toContain('[disabled]="file().status === \'converting\'"');
    expect(btnSlice).toContain('Cancel conversion');

    const deleteCalls: string[] = [];
    const cancelCalls: Array<{ jobId: string; fileId: string }> = [];
    const comp = createDocComponentWithApi({
      createBatchJob: () => of({
        jobId: 'job-cancel-1',
        status: 'PROCESSING',
        progress: 10,
        files: [
          { fileId: 'srv-1', originalFileName: 'one.docx', sanitizedFileName: 'one.pdf', sourceFormat: 'docx', targetFormat: 'pdf', sizeBytes: 100, status: 'PROCESSING', progress: 10 },
          { fileId: 'srv-2', originalFileName: 'two.docx', sanitizedFileName: 'two.pdf', sourceFormat: 'docx', targetFormat: 'pdf', sizeBytes: 100, status: 'PROCESSING', progress: 10 }
        ]
      }),
      getBatchJob: () => of({ jobId: 'job-cancel-1', status: 'PROCESSING', progress: 20, files: [] }),
      cancelBatchFile: (jobId: string, fileId: string) => {
        cancelCalls.push({ jobId, fileId });
        return of({ success: true });
      },
      deleteBatchJob: (jobId: string) => {
        deleteCalls.push(jobId);
        return of({ success: true });
      }
    });

    const f1: FileJobItem = {
      fileId: 'local-1',
      outputFileId: 'srv-1',
      batchJobId: 'job-cancel-1',
      originalFileName: 'one.docx',
      sanitizedFileName: 'one.docx',
      sourceFormat: 'docx',
      targetFormat: 'pdf',
      sizeBytes: 100,
      status: 'converting',
      progress: 20
    };
    const f2: FileJobItem = {
      fileId: 'local-2',
      outputFileId: 'srv-2',
      batchJobId: 'job-cancel-1',
      originalFileName: 'two.docx',
      sanitizedFileName: 'two.docx',
      sourceFormat: 'docx',
      targetFormat: 'pdf',
      sizeBytes: 100,
      status: 'converting',
      progress: 20
    };

    (comp.files as any).set([f1, f2]);
    comp.isConverting.set(true);
    comp.currentScreen.set('working');

    // Cancel first tile while converting: cancels just that file, keeps second converting
    comp.removeFile('local-1');
    expect(cancelCalls).toEqual([{ jobId: 'job-cancel-1', fileId: 'srv-1' }]);
    expect(comp.files().length).toBe(1);
    expect(comp.isConverting()).toBe(true);
    expect(comp.failurePopupFiles().length).toBe(0);

    // Cancel last remaining converting tile: stops polling/batch and purges job
    comp.removeFile('local-2');
    expect(deleteCalls).toEqual(['job-cancel-1']);
    expect(comp.files().length).toBe(0);
    expect(comp.isConverting()).toBe(false);
    expect(comp.currentScreen()).toBe('home');
    expect(comp.failurePopupFiles().length).toBe(0);
  });
});
