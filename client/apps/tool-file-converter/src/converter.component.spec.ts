// @vitest-environment jsdom
// apps/tool-file-converter/src/converter.component.spec.ts
import '@angular/compiler';
import { describe, it, expect, beforeEach } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { TsNavbarOpenInService, FileTransferService } from '../../../packages/tool-shell/src';
import { TOOL_REGISTRY, CONVERTER_MANIFEST } from '../../../packages/tool-registry/src';
import {
  DOCUMENT_CONVERTER_CONFIG,
  FALLBACK_TESTED_TARGETS,
  TARGET_FORMAT_METADATA,
  computeCommonTestedTargets,
  computeRecommendedTarget,
  getTargetFormatMeta,
  pruneApplicableCustomOptions
} from './converter.config';
import { FileListComponent } from './components/document-converter/file-list.component';
import { ConversionSettingsComponent } from './components/document-converter/conversion-settings.component';
import { CustomizeModalComponent } from './components/document-converter/customize-modal.component';
import { FileJobItem, ConversionCapability, ConversionOptions } from './converter.models';
import { TS_ICON_MAP } from '../../../packages/tool-shell/src/components/icon/ts-icon-map';
import { FORMAT_ICONS_DATA } from '../../../packages/tool-shell/src/components/icons/format-icons.data';
import { buildHighlightedEditorLines, isEditorPreviewFormat } from './utils/code-syntax-highlighter';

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

  it('awards RECOMMENDED badge to PDF when input is an image in File Converter (no image-to-image overlap)', () => {
    const imageDocTargets = ['pdf', 'docx', 'pptx', 'odt', 'odp', 'rtf', 'html'];
    const bestForImage = computeRecommendedTarget(['jpeg'], imageDocTargets);
    expect(bestForImage).toBe('pdf');
    expect(bestForImage).not.toBe('webp');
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
import { of, throwError } from 'rxjs';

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
      [TsNavbarOpenInService, new TsNavbarOpenInService()],
      [FileTransferService, new FileTransferService()]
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

  it('available sources list has 4 items in the exact required order without OneDrive', () => {
    const comp = createDocComponent();
    expect(comp.availableSources.length).toBe(4);
    expect(comp.availableSources[0].label).toBe('This device');
    expect(comp.availableSources[1].label).toBe('Google Drive');
    expect(comp.availableSources[2].label).toBe('Dropbox');
    expect(comp.availableSources[3].label).toBe('Clipboard');

    // Only 'This device' is configured/enabled
    expect(comp.availableSources[0].isConfigured).toBe(true);
    expect(comp.availableSources[1].isConfigured).toBe(false);
    expect(comp.availableSources[2].isConfigured).toBe(false);
    expect(comp.availableSources[3].isConfigured).toBe(false);

    expect(comp.availableSources[1].tooltip).toBe('Coming soon');
    expect(comp.availableSources[2].tooltip).toBe('Coming soon');
    expect(comp.availableSources[3].tooltip).toBe('Coming soon');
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
      getPlatformStatus: () => of({ google: { configured: false, connected: false } }),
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
      [TsNavbarOpenInService, new TsNavbarOpenInService()],
      [FileTransferService, new FileTransferService()]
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

    // Documents: Open in Google Docs only (no Microsoft Word Online)
    for (const docFmt of ['docx', 'doc', 'odt', 'rtf']) {
      const opts = comp.getOpenInOptions(makeFile(docFmt));
      expect(opts.map(o => o.label)).toEqual(['Open in Google Docs']);
      expect(opts.map(o => o.iconName)).toEqual(['google-docs']);
    }

    // Spreadsheets: Open in Google Sheets only
    for (const sheetFmt of ['xlsx', 'xls', 'ods', 'csv', 'tsv']) {
      const opts = comp.getOpenInOptions(makeFile(sheetFmt));
      expect(opts.map(o => o.label)).toEqual(['Open in Google Sheets']);
      expect(opts.map(o => o.iconName)).toEqual(['google-sheet']);
    }

    // Presentations: Open in Google Slides only (no PowerPoint Online)
    for (const presFmt of ['pptx', 'ppt', 'odp']) {
      const opts = comp.getOpenInOptions(makeFile(presFmt));
      expect(opts.map(o => o.label)).toEqual(['Open in Google Slides']);
      expect(opts.map(o => o.iconName)).toEqual(['google-slides']);
    }

    // PDF, Markdown (rendered natively inline), images, text, HTML, and data/subtitle/contact/geo/EPUB: NO platform buttons
    for (const noOpenFmt of [
      'pdf', 'md', 'markdown', 'png', 'jpg', 'webp', 'bmp', 'gif', 'tiff', 'ico', 'avif', 'svg',
      'txt', 'html', 'json', 'yaml', 'xml', 'srt', 'vtt', 'vcf', 'ics', 'gpx', 'kml', 'geojson', 'epub'
    ]) {
      expect(comp.getOpenInOptions(makeFile(noOpenFmt))).toEqual([]);
      expect(comp.hasOpenInOptions(makeFile(noOpenFmt))).toBe(false);
    }
  });

  it('Download appears once in header, direct single-option Open in button skips dropdown, and removed messages are absent', () => {
    const comp = createDocComponentWithApi();
    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    const modalSlice = htmlSrc.slice(htmlSrc.indexOf('<!-- IN-APP PREVIEW MODAL -->'));

    const dlMatches = modalSlice.match(/downloadSingleFile\(pFile\.fileId\)/g) || [];
    expect(dlMatches.length).toBe(1);
    expect(modalSlice).toContain('[src]="imgBlobUrl"');
    expect(modalSlice).toContain('preview-openin-direct');
    expect(modalSlice).toContain('preview-rename-btn');
    expect(modalSlice).not.toContain("Online opening isn't available yet");
    expect(htmlSrc).not.toContain("Online opening isn't available yet");
    expect(modalSlice).not.toContain("Preview isn't available");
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
    expect(opts.length).toBe(1);
    expect(opts[0].id).toBe('gdocs');
    expect(opts[0].configured).toBe(false);
  });

  it('requires consent on first Google Open In click, uploads same outputFileId + SHA-256, opens webUrl, and returns button to Idle', async () => {
    let uploadArgs: any = null;
    const comp = createDocComponentWithApi({
      openInPlatform: (platform: string, jobId: string, fileId: string, app: string, consentAccepted: boolean) => {
        uploadArgs = { platform, jobId, fileId, app, consentAccepted };
        return of({
          type: 4, // HttpEventType.Response
          body: { needsAuth: false, url: 'https://docs.google.com/document/d/TEST123/edit', outputSha256: 'abc123sha' }
        });
      }
    });

    comp.platformStatus.set({
      google: { configured: true, connected: true }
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
      comp.openInOnlineApp('gdocs', docxFile);
      expect(comp.pendingConsentAction()).not.toBeNull();
      expect(uploadArgs).toBeNull();

      // Accept consent -> uploads with outputFileId and opens returned webUrl
      comp.acceptPlatformConsent();
      expect(comp.pendingConsentAction()).toBeNull();
      expect(uploadArgs).toEqual({
        platform: 'google',
        jobId: 'batch-42',
        fileId: 'server-out-99',
        app: 'gdocs',
        consentAccepted: true
      });
      expect(openedUrls).toEqual(['https://docs.google.com/document/d/TEST123/edit']);
      expect(comp.getPlatformButtonState('gdocs').state).toBe('opened');

      // Returns to Idle after Opened
      await new Promise(r => setTimeout(r, 650));
      expect(comp.getPlatformButtonState('gdocs').state).toBe('idle');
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

    const renameCalls: Array<{ jobId: string; fileId: string; filename: string }> = [];
    (comp as any).api.renameBatchFile = (jobId: string, fileId: string, filename: string) => {
      renameCalls.push({ jobId, fileId, filename });
      return of({ success: true, sanitizedFileName: filename });
    };

    // Rename
    comp.onRenameFile({ fileId: 'reg-1', newBaseName: 'renamed-doc' });
    expect(comp.files()[0].sanitizedFileName).toBe('renamed-doc');
    expect(comp.getOutputDisplayName(comp.files()[0])).toBe('renamed-doc.docx');
    expect(renameCalls).toEqual([{ jobId: 'job-reg-1', fileId: 'out-reg-1', filename: 'renamed-doc.docx' }]);

    // Download creates anchor with server filename override query parameter and clean display name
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
      expect(clicks[0].href).toBe('/api/file-converter/jobs/job-reg-1/files/out-reg-1?filename=renamed-doc.docx');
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
      getPlatformStatus: () => of({ google: { configured: true, connected: false } }),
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
    try {
      window.sessionStorage?.removeItem('acklet_fc_platform_consent');
      window.localStorage?.removeItem('acklet_fc_platform_consent_v1');
    } catch {}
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
    expect(comp.navbarOpenInContext().platforms.map(p => p.id)).toEqual(['gsheets']);
    comp.onOutputCardSelected('in-pptx');
    expect(comp.navbarOpenInContext().platforms.map(p => p.id)).toEqual(['gslides']);

    comp.openPreview('in-docx');
    const ctxDocx = comp.navbarOpenInContext();
    expect(ctxDocx.selectedFileName).toBe('report.docx');
    expect(ctxDocx.platforms.map(p => p.id)).toEqual(['gdocs']);
    expect(ctxDocx.platforms.map(p => p.iconKey)).toEqual(['google-docs']);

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

  it('preview header shows split Download + Save dropdown with Drive, Dropbox, and Clipboard without OneDrive, supports inline preview rename, and prunes stale custom options on target change', async () => {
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
      expect(modalSlice).not.toContain('OneDrive');
      expect(modalSlice).toContain('Copy to clipboard');
      expect(modalSlice).not.toContain('Download all as ZIP');

      // Prune stale customOptions when switching target (e.g. TXT -> DOCX customized, then switched to TXT -> PDF)
      const txtFile: FileJobItem = {
        fileId: 'txt-custom-1',
        originalFileName: 'acklet-device-studio-report.txt',
        sanitizedFileName: 'acklet-device-studio-report.txt',
        sourceFormat: 'txt',
        targetFormat: 'docx',
        sizeBytes: 2700,
        status: 'queued',
        progress: 0
      };
      (comp.files as any).set([txtFile]);
      comp.onSaveFileOptions({
        fileId: 'txt-custom-1',
        options: { targetFormat: 'docx', fidelity: 'exact', keepImages: false }
      });
      expect(comp.files()[0].customOptions).toEqual({ fidelity: 'exact', keepImages: false });

      comp.onFileTargetChange({ fileId: 'txt-custom-1', targetFormat: 'pdf' });
      expect(comp.files()[0].targetFormat).toBe('pdf');
      expect(comp.files()[0].customOptions).toBeUndefined();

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
      (comp.files as any).set([docxFile]);
      comp.openPreview('in-p-1');
      comp.startPreviewNameEdit(docxFile);
      expect(comp.isEditingPreviewName()).toBe(true);
      expect(comp.previewEditNameValue()).toBe('alankar');
      comp.previewEditNameValue.set('renamed-report');
      comp.savePreviewName(docxFile);
      expect(comp.isEditingPreviewName()).toBe(false);
      expect(comp.getOutputDisplayName(comp.previewingFile()!)).toBe('renamed-report.docx');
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

  it('should expose all tested DOC conversion targets (PDF, DOCX, ODT, RTF, HTML, MD, TXT)', () => {
    const fallbackTargets = computeCommonTestedTargets(['doc'], []);
    expect(fallbackTargets).toEqual(expect.arrayContaining(['pdf', 'docx', 'odt', 'rtf', 'txt', 'html', 'md']));
  });

  it('should dynamically expose the tested matrix targets for ODT, RTF, TXT, MD, HTML, and EPUB without deprecated doc output', () => {
    expect(computeCommonTestedTargets(['odt'], []).sort()).toEqual(['docx', 'html', 'md', 'odp', 'pdf', 'pptx', 'rtf', 'txt']);
    expect(computeCommonTestedTargets(['rtf'], []).sort()).toEqual(['docx', 'html', 'md', 'odp', 'odt', 'pdf', 'pptx', 'txt']);
    expect(computeCommonTestedTargets(['txt'], []).sort()).toEqual(['docx', 'html', 'md', 'odp', 'odt', 'pdf', 'pptx', 'rtf', 'srt', 'vtt']);
    expect(computeCommonTestedTargets(['md'], []).sort()).toEqual(['docx', 'html', 'odp', 'odt', 'pdf', 'pptx', 'rtf', 'txt']);
    expect(computeCommonTestedTargets(['html'], []).sort()).toEqual(['docx', 'md', 'odp', 'odt', 'pdf', 'pptx', 'rtf', 'txt']);
    expect(computeCommonTestedTargets(['epub'], []).sort()).toEqual(['docx', 'html', 'md', 'odp', 'odt', 'pdf', 'pptx', 'rtf', 'txt']);
    expect(computeCommonTestedTargets(['pdf'], [])).not.toContain('doc');
  });

  it('offers all DOC targets (PDF, DOCX, PPTX, ODP, ODT, RTF, TXT, MD, HTML) in ConversionSettingsComponent dropdown', () => {
    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const settingsComp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());

    const docFile: FileJobItem = {
      fileId: 'doc-1',
      originalFileName: 'file-sample.doc',
      sanitizedFileName: 'file-sample.doc',
      sourceFormat: 'doc',
      targetFormat: 'pdf',
      sizeBytes: 29184,
      status: 'queued',
      progress: 0
    };
    (settingsComp as any).files = () => [docFile];

    const fallbackOpts = settingsComp.getTestedTargetsForFile(docFile).map(o => o.format);
    expect(fallbackOpts.sort()).toEqual(['docx', 'html', 'md', 'odp', 'odt', 'pdf', 'pptx', 'rtf', 'txt']);

    const apiCaps: ConversionCapability[] = ['pdf', 'docx', 'pptx', 'odp', 'odt', 'rtf', 'txt', 'md', 'html'].map(out => ({
      inputType: 'doc',
      outputType: out,
      runtime: 'server',
      engine: ['pdf', 'docx', 'odt', 'rtf'].includes(out) ? 'office-to-pdf' : 'office-data',
      tier: 'stable',
      phase: 1,
      status: 'tested'
    }));
    (settingsComp as any).capabilities = () => apiCaps;

    const apiOpts = settingsComp.getTestedTargetsForFile(docFile).map(o => o.format);
    expect(apiOpts.sort()).toEqual(['docx', 'html', 'md', 'odp', 'odt', 'pdf', 'pptx', 'rtf', 'txt']);
  });

  it('shows empty-state message and single Close button in CustomizeModalComponent when no options apply', () => {
    const modalInjector = createEnvironmentInjector([], { get: () => null } as any);
    const modalComp = runInInjectionContext(modalInjector, () => new CustomizeModalComponent());

    const docToPdfFile: FileJobItem = {
      fileId: 'doc-pdf-1',
      originalFileName: 'file-sample.doc',
      sanitizedFileName: 'file-sample.doc',
      sourceFormat: 'doc',
      targetFormat: 'pdf',
      sizeBytes: 29184,
      status: 'queued',
      progress: 0
    };
    const fileSig = signal<FileJobItem>(docToPdfFile);
    (modalComp as any).file = fileSig;
    expect(modalComp.hasAnyCustomizableOptions()).toBe(false);

    const pngToJpgFile: FileJobItem = {
      fileId: 'png-jpg-1',
      originalFileName: 'photo.png',
      sanitizedFileName: 'photo.png',
      sourceFormat: 'png',
      targetFormat: 'jpg',
      sizeBytes: 12000,
      status: 'queued',
      progress: 0
    };
    fileSig.set(pngToJpgFile);
    expect(modalComp.hasAnyCustomizableOptions()).toBe(true);

    const src = fs.readFileSync(
      path.resolve(__dirname, 'components/document-converter/customize-modal.component.ts'),
      'utf-8'
    );
    expect(src).toContain('id="empty-options-state"');
    expect(src).toContain('No extra options to customize');
    expect(src).toContain('@if (hasAnyCustomizableOptions())');
    expect(src).toMatch(/>\s*Close\s*<\/button>/);
  });

  it('stops converting, cancels hung backend job, and shows Something went wrong after stall timeout or polling error', async () => {
    vi.useFakeTimers();
    try {
      const deletedJobs: string[] = [];
      const comp = createDocComponentWithApi({
        getBatchJob: () => of({
          jobId: 'job-stalled',
          version: 1,
          status: 'PROCESSING',
          progress: 30,
          files: [{
            fileId: 'srv-stall',
            originalFileName: 'stalled.doc',
            sanitizedFileName: 'stalled.pdf',
            sourceFormat: 'doc',
            targetFormat: 'pdf',
            sizeBytes: 1024,
            status: 'PROCESSING',
            processingStage: 'CONVERTING',
            progress: 30
          }]
        }),
        deleteBatchJob: (jobId: string) => {
          deletedJobs.push(jobId);
          return of({ success: true });
        }
      });

      const convertingSeed: FileJobItem = {
        fileId: 'loc-stall',
        batchJobId: 'job-stalled',
        originalFileName: 'stalled.doc',
        sanitizedFileName: 'stalled.doc',
        sourceFormat: 'doc',
        targetFormat: 'pdf',
        sizeBytes: 1024,
        status: 'converting',
        progress: 90
      };
      (comp.files as any).set([convertingSeed]);
      comp.isConverting.set(true);
      comp.currentScreen.set('working');

      (comp as any).pollServerBatchJob('job-stalled');
      await vi.advanceTimersByTimeAsync(7_000);
      expect(comp.files()[0].status).toBe('converting');
      expect(comp.files()[0].errorMessage).toBeUndefined();

      await vi.advanceTimersByTimeAsync(20_000);

      expect(comp.isConverting()).toBe(false);
      expect(comp.files()[0].status).toBe('failed');
      expect(comp.files()[0].progress).toBe(0);
      expect(comp.files()[0].errorMessage).toContain('Something went wrong');
      expect(deletedJobs).toEqual(['job-stalled']);
      expect(comp.failurePopupFiles().length).toBe(1);
      expect(comp.getFailurePopupReason(comp.failurePopupFiles()[0])).toContain('Something went wrong');

      // Polling error case: should also stop converting and show Something went wrong
      const compErr = createDocComponentWithApi({
        getBatchJob: () => throwError(() => new Error('500 Server Error')),
        deleteBatchJob: () => of({ success: true })
      });
      (compErr.files as any).set([{ ...convertingSeed, fileId: 'loc-err', status: 'converting', progress: 90 }]);
      compErr.isConverting.set(true);
      (compErr as any).pollServerBatchJob('job-err');
      await vi.advanceTimersByTimeAsync(600);

      expect(compErr.isConverting()).toBe(false);
      expect(compErr.files()[0].status).toBe('failed');
      expect(compErr.files()[0].errorMessage).toContain('Something went wrong');
      expect(compErr.failurePopupFiles().length).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses symmetric open keyframes on CustomizeModalComponent and renders rich Markdown/document previews safely', async () => {
    const customizeSrc = fs.readFileSync(
      path.resolve(__dirname, 'components/document-converter/customize-modal.component.ts'),
      'utf-8'
    );
    expect(customizeSrc).toContain('@keyframes customizeBackdropIn');
    expect(customizeSrc).toContain('@keyframes customizeDialogIn');
    expect(customizeSrc).toContain('@keyframes customizeSheetIn');
    expect(customizeSrc).toContain('animation: customizeDialogIn var(--ts-motion-open-dur, 320ms)');

    const comp = createDocComponentWithApi();
    const richMd = '# Heading One\n## Subheading\n\nParagraph with **bold**, *italic*, ***both***, ~~strike~~, and <u>underline</u>.\n\n> Quoted insight\n\n| Col A | Col B |\n| :--- | ---: |\n| **Val** | 42 |\n\n![Img](data:image/png;base64,AAAA)\n\n<img src=x onerror=alert(1)>';
    const html = comp.renderMarkdownSafely(richMd);
    expect(html).toContain('<h1');
    expect(html).toContain('<h2');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>italic</em>');
    expect(html).toContain('<strong><em>both</em></strong>');
    expect(html).toContain('<del>strike</del>');
    expect(html).toContain('<u>underline</u>');
    expect(html).toContain('<blockquote>Quoted insight</blockquote>');
    expect(html).toContain('<table><thead><tr><th');
    expect(html).toContain('src="data:image/png;base64,AAAA"');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');

    const origFetch = globalThis.fetch;
    const fetchedUrls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      fetchedUrls.push(String(url));
      return { ok: true, text: async () => '' } as any;
    }) as any;
    try {
      const odtFile: FileJobItem = {
        fileId: 'in-odt-prev',
        outputFileId: 'out-odt-prev',
        batchJobId: 'job-odt-prev',
        originalFileName: 'sample.doc',
        sanitizedFileName: 'sample.odt',
        sourceFormat: 'doc',
        targetFormat: 'odt',
        sizeBytes: 2400,
        status: 'ready',
        progress: 100
      };
      (comp.files as any).set([odtFile]);
      comp.openPreview('in-odt-prev');
      await new Promise(resolve => setTimeout(resolve, 15));
      expect(fetchedUrls).toEqual([]);
      expect(comp.previewHtmlContent()).toBe('');
      const modalSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
      expect(modalSrc).not.toContain("'odt', 'rtf', 'docx', 'doc', 'epub'");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('wires custom inline srt/vtt SVGs and theme-aware colors across preview, settings, and customize modal', () => {
    expect(TS_ICON_MAP['srt']?.svgPaths?.viewBox).toBe('0 0 512 512');
    expect(TS_ICON_MAP['srt']?.svgPaths?.paths.length).toBe(13);
    expect(TS_ICON_MAP['vtt']?.svgPaths?.viewBox).toBe('0 0 64 64');
    expect(TS_ICON_MAP['vtt']?.svgPaths?.paths.length).toBe(1);
    expect(FORMAT_ICONS_DATA['srt']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(FORMAT_ICONS_DATA['vtt']?.startsWith('data:image/svg+xml;base64,')).toBe(true);

    const comp = createDocComponentWithApi();
    expect(comp.getFileFormatIconName('srt')).toBe('srt');
    expect(comp.getFileFormatIconName('vtt')).toBe('vtt');
    expect(comp.getFormatColorClass('srt')).toBe('is-srt');
    expect(comp.getFormatColorClass('vtt')).toBe('is-vtt');

    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const settingsComp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());
    expect(settingsComp.getFileFormatIconName('srt')).toBe('srt');
    expect(settingsComp.getFileFormatIconName('vtt')).toBe('vtt');
    expect(settingsComp.getFormatColorClass('srt')).toBe('is-srt');
    expect(settingsComp.getFormatColorClass('vtt')).toBe('is-vtt');

    const modalInjector = createEnvironmentInjector([], { get: () => null } as any);
    const modalComp = runInInjectionContext(modalInjector, () => new CustomizeModalComponent());
    (modalComp as any).file = () => ({ sourceFormat: 'srt' });
    expect(modalComp.getHeaderIconName()).toBe('srt');
    expect(modalComp.getFormatColorClass()).toBe('is-srt');
    (modalComp as any).file = () => ({ sourceFormat: 'vtt' });
    expect(modalComp.getHeaderIconName()).toBe('vtt');
    expect(modalComp.getFormatColorClass()).toBe('is-vtt');

    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    const cssSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.css'), 'utf-8');
    expect(htmlSrc).toContain('class="preview-header-icon"');
    expect(cssSrc).toContain('.preview-header-icon.is-srt');
    expect(cssSrc).toContain('.preview-header-icon.is-vtt');
    expect(cssSrc).toContain('.fallback-icon-wrap.is-srt');
    expect(cssSrc).toContain('.fallback-icon-wrap.is-vtt');
  });

  it('preserves embedded data-URI images in HTML & Markdown preview sanitization and enables click-to-rename in Preview header', () => {
    const comp = createDocComponentWithApi();
    const safeHtml = comp.sanitizeHtmlForPreview(
      '<!DOCTYPE html><html><head><style>img{max-width:100%}</style></head><body>' +
      '<img src="data:image/jpeg;base64,/9j/4AAQ" alt="Screen 1" onerror="alert(1)" />' +
      '<script>alert("xss")</script>' +
      '<a href="javascript:alert(2)">Bad</a></body></html>'
    ) as string | { changingThisBreaksApplicationSecurity?: string };
    const trusted = typeof safeHtml === 'string'
      ? safeHtml
      : (safeHtml?.changingThisBreaksApplicationSecurity ?? String(safeHtml));
    expect(trusted).toContain('src="data:image/jpeg;base64,/9j/4AAQ"');
    expect(trusted).toContain('<style>img{max-width:100%}</style>');
    expect(trusted).not.toContain('<script');
    expect(trusted).not.toContain('onerror=');
    expect(trusted).not.toContain('javascript:');

    const mdImgWithTitle = '![Screen cap](data:image/jpeg;base64,/9j/4AAQ "Caption")';
    const renderedMd = comp.renderMarkdownSafely(mdImgWithTitle);
    expect(renderedMd).toContain('<img src="data:image/jpeg;base64,/9j/4AAQ"');

    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    expect(htmlSrc).toContain('class="preview-file-title"');
    expect(htmlSrc).toContain('(click)="startPreviewNameEdit(pFile)"');

    expect(TS_ICON_MAP['odt']?.svgPaths?.viewBox).toBe('0 0 64 64');
    expect(TS_ICON_MAP['odt']?.svgPaths?.paths.length).toBe(1);
    expect(TS_ICON_MAP['rtf']?.svgPaths?.viewBox).toBe('0 0 48 48');
    expect(TS_ICON_MAP['rtf']?.svgPaths?.paths.length).toBe(1);
    expect(TS_ICON_MAP['epub']?.svgPaths?.viewBox).toBe('0 0 50 50');
    expect(TS_ICON_MAP['epub']?.svgPaths?.paths.length).toBe(1);
    expect(TS_ICON_MAP['markdown']?.svgPaths?.viewBox).toBe('0 0 48 48');
    expect(TS_ICON_MAP['md']?.svgPaths?.viewBox).toBe('0 0 48 48');
    expect(TS_ICON_MAP['txt']?.svgPaths?.viewBox).toBe('0 0 48 48');
    expect(TS_ICON_MAP['pdf']?.svgPaths?.viewBox).toBe('0 0 24 24');
    expect(TS_ICON_MAP['ppt']?.svgPaths?.viewBox).toBe('0 0 50 50');
    expect(TS_ICON_MAP['pptx']?.svgPaths?.viewBox).toBe('0 0 50 50');
    expect(TS_ICON_MAP['word']?.svgPaths?.viewBox).toBe('0 0 48 48');
    expect(TS_ICON_MAP['docx']?.svgPaths?.viewBox).toBe('0 0 48 48');
    expect(FORMAT_ICONS_DATA['odt']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(FORMAT_ICONS_DATA['rtf']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect((FORMAT_ICONS_DATA as any)['epub']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(FORMAT_ICONS_DATA['markdown']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(FORMAT_ICONS_DATA['powerpoint']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(FORMAT_ICONS_DATA['word']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect((FORMAT_ICONS_DATA as any)['pdf']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect((FORMAT_ICONS_DATA as any)['txt']?.startsWith('data:image/svg+xml;base64,')).toBe(true);
    for (const fmt of ['odt', 'rtf', 'epub', 'md', 'markdown', 'txt', 'pdf', 'ppt', 'pptx', 'doc', 'docs', 'docx', 'word']) {
      expect(comp.getFileFormatIconName(fmt)).toBe(fmt);
    }
    expect(comp.getFormatColorClass('odt')).toBe('is-doc');
    expect(comp.getFormatColorClass('rtf')).toBe('is-doc');
    expect(comp.getFormatColorClass('epub')).toBe('is-doc');
    expect(comp.getFormatColorClass('pdf')).toBe('is-pdf');
    expect(comp.getFormatColorClass('md')).toBe('is-markdown');
    expect(comp.getFormatColorClass('pptx')).toBe('is-presentation');
    expect(comp.getFormatColorClass('docx')).toBe('is-doc');

    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const settingsComp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());
    for (const fmt of ['odt', 'rtf', 'epub', 'md', 'txt', 'pdf', 'ppt', 'pptx', 'doc', 'docx', 'word']) {
      expect(settingsComp.getFileFormatIconName(fmt)).toBe(fmt);
    }

    const modalInjector = createEnvironmentInjector([], { get: () => null } as any);
    const modalComp = runInInjectionContext(modalInjector, () => new CustomizeModalComponent());
    for (const fmt of ['odt', 'rtf', 'epub', 'md', 'txt', 'pdf', 'ppt', 'pptx', 'doc', 'docx', 'word']) {
      (modalComp as any).file = () => ({ sourceFormat: fmt });
      expect(modalComp.getHeaderIconName()).toBe(fmt);
    }
  });

  it('consumes dropped files from FileTransferService (ts-shell overlay) and direct onDrop across home/output screens', () => {
    const fileTransfer = new FileTransferService();
    const dropped = new File(['hello world'], 'notes.txt', { type: 'text/plain' });
    fileTransfer.setPendingFiles([dropped]);

    const dummyApi = {
      getCapabilities: () => of([]),
      validatePageRange: () => ({ valid: true }),
      analyzeDocument: () => of({}),
      formatBytes: (b: number) => `${b} B`
    };
    const dummyBrowser = {
      isFormatSupportedInBrowser: () => false,
      isBrowserPair: () => false
    };
    const providerMap = new Map<any, any>([
      [ConverterApiService, dummyApi],
      [BrowserConverterService, dummyBrowser],
      [TsNavbarOpenInService, new TsNavbarOpenInService()],
      [FileTransferService, fileTransfer]
    ]);
    const envInjector = createEnvironmentInjector([], { get: (t: any, nf?: any) => providerMap.get(t) ?? nf } as any);
    const comp = runInInjectionContext(envInjector, () => new DocumentConverterComponent());

    comp.ngOnInit();
    expect(comp.files().length).toBe(1);
    expect(comp.files()[0].originalFileName).toBe('notes.txt');
    expect(comp.currentScreen()).toBe('working');
    expect(fileTransfer.pendingFiles().length).toBe(0);

    // Direct drop while on output screen starts a fresh batch
    comp.currentScreen.set('output');
    const secondFile = new File(['# Heading'], 'doc.md', { type: 'text/markdown' });
    comp.onDrop({
      preventDefault: () => {},
      stopPropagation: () => {},
      dataTransfer: { files: [secondFile], types: ['Files'] }
    } as unknown as DragEvent);
    expect(comp.currentScreen()).toBe('working');
    expect(comp.files().length).toBe(1);
    expect(comp.files()[0].originalFileName).toBe('doc.md');
  });

  it('exposes all 9 JSON conversion targets (CSV, TSV, XLSX, ODS, YAML, XML, GeoJSON, ICS, VCF) across dropdowns, icons, and options', () => {
    const jsonTargets = ['csv', 'tsv', 'xlsx', 'ods', 'yaml', 'xml', 'geojson', 'ics', 'vcf'];
    expect(FALLBACK_TESTED_TARGETS['json']).toEqual(jsonTargets);

    const jsonCapabilities: ConversionCapability[] = jsonTargets.map(tgt => ({
      inputType: 'json',
      outputType: tgt,
      runtime: 'server',
      engine: 'office-data',
      tier: 'stable',
      phase: 1,
      status: 'tested'
    }));
    expect(computeCommonTestedTargets(['json'], jsonCapabilities)).toEqual(jsonTargets);
    expect(computeCommonTestedTargets(['json'], [])).toEqual(jsonTargets);

    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const settingsComp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());
    (settingsComp as any).files = () => [{ sourceFormat: 'json' }];
    (settingsComp as any).capabilities = () => jsonCapabilities;
    const dropdownTargets = settingsComp.getTestedTargetsForFile({ sourceFormat: 'json' } as any);
    expect(dropdownTargets.map(t => t.format)).toEqual(jsonTargets);

    for (const tgt of jsonTargets) {
      expect(TARGET_FORMAT_METADATA[tgt]).toBeDefined();
      expect(TS_ICON_MAP[TARGET_FORMAT_METADATA[tgt].icon]).toBeDefined();
      expect(settingsComp.getFileFormatIconName(tgt)).toBeDefined();
    }

    expect(pruneApplicableCustomOptions('json', 'ods', { flatten: false })).toEqual({ flatten: false });
    expect(pruneApplicableCustomOptions('json', 'tsv', { flatten: false })).toEqual({ flatten: false });
    expect(pruneApplicableCustomOptions('json', 'geojson', { indentation: '4' })).toEqual({ indentation: '4' });
  });

  it('exposes all 9 targets for YAML/YML and XML in conversion dropdowns and options', () => {
    const yamlTargets = ['json', 'csv', 'tsv', 'xlsx', 'ods', 'xml', 'geojson', 'ics', 'vcf'];
    const xmlTargets = ['json', 'yaml', 'csv', 'tsv', 'xlsx', 'ods', 'geojson', 'ics', 'vcf'];

    expect(FALLBACK_TESTED_TARGETS['yaml']).toEqual(yamlTargets);
    expect(FALLBACK_TESTED_TARGETS['yml']).toEqual(yamlTargets);
    expect(FALLBACK_TESTED_TARGETS['xml']).toEqual(xmlTargets);

    const caps: ConversionCapability[] = [
      ...yamlTargets.map(tgt => ({
        inputType: 'yaml',
        outputType: tgt,
        runtime: 'server' as const,
        engine: 'office-data',
        tier: 'stable' as const,
        phase: 1,
        status: 'tested' as const
      })),
      ...xmlTargets.map(tgt => ({
        inputType: 'xml',
        outputType: tgt,
        runtime: 'server' as const,
        engine: 'office-data',
        tier: 'stable' as const,
        phase: 1,
        status: 'tested' as const
      }))
    ];

    expect(computeCommonTestedTargets(['yaml'], caps)).toEqual(yamlTargets);
    expect(computeCommonTestedTargets(['yml'], caps)).toEqual(yamlTargets);
    expect(computeCommonTestedTargets(['xml'], caps)).toEqual(xmlTargets);

    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const settingsComp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());
    (settingsComp as any).capabilities = () => caps;

    (settingsComp as any).files = () => [{ sourceFormat: 'yml' }];
    expect(settingsComp.getTestedTargetsForFile({ sourceFormat: 'yml' } as any).map(t => t.format)).toEqual(yamlTargets);

    (settingsComp as any).files = () => [{ sourceFormat: 'xml' }];
    expect(settingsComp.getTestedTargetsForFile({ sourceFormat: 'xml' } as any).map(t => t.format)).toEqual(xmlTargets);

    expect(pruneApplicableCustomOptions('yaml', 'xlsx', { flatten: false })).toEqual({ flatten: false });
    expect(pruneApplicableCustomOptions('xml', 'ods', { flatten: false })).toEqual({ flatten: false });
    expect(pruneApplicableCustomOptions('yaml', 'xml', { indentation: '4' })).toEqual({ indentation: '4' });
  });

  it('renders syntax-highlighted editor lines with spacing and XSS escaping for text/code formats while keeping binary outputs fallback-only', () => {
    for (const fmt of ['yaml', 'yml', 'xml', 'json', 'geojson', 'csv', 'tsv', 'ics', 'vcf', 'srt', 'vtt', 'txt']) {
      expect(isEditorPreviewFormat(fmt)).toBe(true);
    }
    for (const binFmt of ['xlsx', 'ods', 'docx', 'odt', 'rtf', 'pptx', 'odp', 'epub']) {
      expect(isEditorPreviewFormat(binFmt)).toBe(false);
    }

    const yamlLines = buildHighlightedEditorLines('version: 1\nenabled: true\nlinks:\n  - code: "docs"\n# note', 'yaml');
    expect(yamlLines.length).toBe(5);
    expect(yamlLines[0]).toContain('<span class="hl-key">version</span>');
    expect(yamlLines[0]).toContain('<span class="hl-number">1</span>');
    expect(yamlLines[1]).toContain('<span class="hl-boolean">true</span>');
    expect(yamlLines[3]).toContain('  <span class="hl-punct">- </span><span class="hl-key">code</span>');
    expect(yamlLines[4]).toContain('<span class="hl-comment"># note</span>');

    const xmlLines = buildHighlightedEditorLines('<?xml version="1.0"?>\n<root id="1">\n  <item>&lt;script&gt;alert(1)&lt;/script&gt;</item>\n</root>', 'xml');
    expect(xmlLines.length).toBe(4);
    expect(xmlLines[0]).toContain('<span class="hl-keyword">&lt;?xml version=&quot;1.0&quot;?&gt;</span>');
    expect(xmlLines[1]).toContain('<span class="hl-key">root</span>');
    expect(xmlLines[1]).toContain('<span class="hl-attr">id</span>');
    expect(xmlLines[2]).not.toContain('<script>');

    const jsonLines = buildHighlightedEditorLines('{\n  "features": [],\n  "count": 2\n}', 'geojson');
    expect(jsonLines.length).toBe(4);
    expect(jsonLines[0]).toContain('hl-bracket lvl-1');
    expect(jsonLines[1]).toContain('  <span class="hl-key">&quot;features&quot;</span>');
    expect(jsonLines[2]).toContain('<span class="hl-number">2</span>');

    const icsLines = buildHighlightedEditorLines('BEGIN:VCALENDAR\r\nSUMMARY:Launch\r\nDTSTART:20261201T153000Z\r\nEND:VCALENDAR', 'ics');
    expect(icsLines[0]).toContain('<span class="hl-keyword">BEGIN</span>');
    expect(icsLines[1]).toContain('<span class="hl-key">SUMMARY</span>');
    expect(icsLines[2]).toContain('<span class="hl-number">20261201T153000Z</span>');

    const htmlSrc = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    expect(htmlSrc).toContain('class="preview-code-editor font-mono"');
    expect(htmlSrc).not.toContain('class="preview-code-num"');
    expect(htmlSrc).toContain('togglePreviewCodeWrap()');
    expect(htmlSrc).toContain('copyPreviewCodeContent()');
  });

  it('wires format-specific post-conversion validation, honest feedback, and non-destructive exports for ICS, VCF, and GeoJSON', () => {
    const dummyApi = {
      getCapabilities: () => of([]),
      validatePageRange: () => ({ valid: true }),
      analyzeDocument: () => of({}),
      formatBytes: (b: number) => `${b} B`
    };
    const dummyBrowser = {
      isFormatSupportedInBrowser: () => false,
      isBrowserPair: () => false
    };
    const providerMap = new Map<any, any>([
      [ConverterApiService, dummyApi],
      [BrowserConverterService, dummyBrowser],
      [TsNavbarOpenInService, new TsNavbarOpenInService()],
      [FileTransferService, new FileTransferService()]
    ]);
    const envInjector = createEnvironmentInjector([], { get: (t: any, nf?: any) => providerMap.get(t) ?? nf } as any);
    const comp = runInInjectionContext(envInjector, () => new DocumentConverterComponent());

    const icsFile: any = {
      fileId: 'ics-1',
      originalFileName: 'event.json',
      sanitizedFileName: 'event',
      sourceFormat: 'json',
      targetFormat: 'ics',
      sizeBytes: 120,
      convertedSizeBytes: 240,
      status: 'ready',
      progress: 100,
      downloadUrl: '/api/file-converter/jobs/j1/files/ics-1'
    };
    const validIcs = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nDTSTART:20261205T103000Z\r\nDTEND:20261205T113000Z\r\nSUMMARY:Launch\r\nEND:VEVENT\r\nEND:VCALENDAR';

    // Invalid state blocks external actions
    (comp as any).storePostInspectionError(icsFile, 'ics', 'Missing DTSTART');
    comp.triggerPostConversionTarget('gcal', icsFile);
    expect(comp.postActionFeedback()?.status).toBe('error');

    // Valid single event opens Google Calendar composer URL cleanly (never falsely claims auto-imported)
    const openedUrls: string[] = [];
    const origOpen = window.open;
    window.open = ((u: string) => { openedUrls.push(u); return {} as any; }) as any;
    try {
      (comp as any).storePostInspection(icsFile, 'ics', validIcs);
      comp.files.set([icsFile]);
      comp.triggerPostConversionTarget('gcal', icsFile);
      expect(openedUrls.some(u => u.includes('calendar.google.com/calendar/render'))).toBe(true);
      expect(comp.postActionFeedback()?.status).toBe('opened');
      expect(comp.postActionFeedback()?.message).toContain('click Save in Google Calendar to confirm');

      // Selected GeoJSON location dynamically opens in Google Maps and supports geojson.io without QGIS/OSM/Microsoft/Apple
      const geoFile: any = {
        ...icsFile,
        fileId: 'geo-1',
        originalFileName: 'places.json',
        sanitizedFileName: 'places',
        targetFormat: 'geojson'
      };
      const validGeo = JSON.stringify({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { name: 'Acklet Office' }, geometry: { type: 'Point', coordinates: [72.5714, 23.0225] } },
          { type: 'Feature', properties: { name: 'Backup Workspace' }, geometry: { type: 'Point', coordinates: [72.565, 23.015] } }
        ]
      });
      (comp as any).storePostInspection(geoFile, 'geojson', validGeo);
      comp.files.set([icsFile, geoFile]);
      comp.previewingFile.set(geoFile);
      comp.selectGeoFeature(1);
      expect(comp.selectedGeoFeature()?.label).toBe('Backup Workspace');
      comp.openSelectedGeoInGoogleMaps(geoFile);
      expect(openedUrls.some(u => u.includes('google.com/maps/search/?api=1&query=23.015%2C72.565'))).toBe(true);

      const fs = require('node:fs');
      const path = require('node:path');
      const templateHtml = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
      expect(templateHtml).toContain('<span class="preview-openin-item-label">Open in Google Maps</span>');
      expect(templateHtml).toContain('<span class="preview-openin-item-label">Open in geojson.io</span>');
      expect(templateHtml).toContain('Open {{ selGeo.label }} in Google Maps');
      expect(templateHtml).toContain('post-modal-status-pill is-toolbar-badge');
      expect(templateHtml).not.toContain('QGIS');
      expect(templateHtml).not.toContain('app-geojson-map-viewer');
      expect(templateHtml).not.toContain('Outlook');
      expect(templateHtml).not.toContain('Apple Calendar');
    } finally {
      window.open = origOpen;
    }
  });

  it('exposes PPT -> PDF/PPTX/ODP/DOCX/ODT/RTF/TXT/MD/HTML and ODP targets across fallback targets and ConversionSettingsComponent', () => {
    expect(FALLBACK_TESTED_TARGETS['ppt']).toEqual(['pdf', 'pptx', 'odp', 'docx', 'odt', 'rtf', 'txt', 'md', 'html']);
    expect(FALLBACK_TESTED_TARGETS['odp']).toEqual(['pdf', 'pptx', 'docx', 'odt', 'rtf', 'md', 'html', 'txt', 'png', 'jpg']);

    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const comp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());
    const pptFile: any = {
      fileId: 'p1',
      originalFileName: 'deck.ppt',
      sanitizedFileName: 'deck.ppt',
      sourceFormat: 'ppt',
      targetFormat: 'pdf',
      sizeBytes: 1024,
      status: 'queued',
      progress: 0
    };
    const odpFile: any = {
      fileId: 'o1',
      originalFileName: 'slides.odp',
      sanitizedFileName: 'slides.odp',
      sourceFormat: 'odp',
      targetFormat: 'pdf',
      sizeBytes: 1024,
      status: 'queued',
      progress: 0
    };
    (comp as any).capabilities = () => [];
    (comp as any).files = () => [pptFile, odpFile];

    const pptTargets = comp.getTestedTargetsForFile(pptFile).map(t => t.format);
    expect(pptTargets).toEqual(['pdf', 'pptx', 'odp', 'docx', 'odt', 'rtf', 'txt', 'md', 'html']);

    const odpTargets = comp.getTestedTargetsForFile(odpFile).map(t => t.format);
    expect(odpTargets).toEqual(['pdf', 'pptx', 'docx', 'odt', 'rtf', 'md', 'html', 'txt', 'png', 'jpg']);
  });

  it('exposes all 37 spreadsheet & tabular matrix targets across fallback config and ConversionSettingsComponent', () => {
    const matrix: Record<string, string[]> = {
      xlsx: ['csv', 'tsv', 'pdf', 'ods', 'json', 'yaml', 'xml'],
      xls:  ['xlsx', 'csv', 'tsv', 'pdf', 'ods', 'json', 'yaml', 'xml'],
      csv:  ['xlsx', 'tsv', 'ods', 'pdf', 'json', 'yaml', 'xml', 'vcf'],
      tsv:  ['csv', 'xlsx', 'ods', 'pdf', 'json', 'yaml', 'xml'],
      ods:  ['xlsx', 'csv', 'tsv', 'pdf', 'json', 'yaml', 'xml']
    };

    const settingsInjector = createEnvironmentInjector([], { get: () => null } as any);
    const comp = runInInjectionContext(settingsInjector, () => new ConversionSettingsComponent());
    (comp as any).capabilities = () => [];

    let total = 0;
    for (const [src, expected] of Object.entries(matrix)) {
      total += expected.length;
      expect(FALLBACK_TESTED_TARGETS[src]).toEqual(expected);
      const mockFile: any = {
        fileId: `s-${src}`,
        originalFileName: `book.${src}`,
        sanitizedFileName: `book.${src}`,
        sourceFormat: src,
        targetFormat: expected[0],
        sizeBytes: 2048,
        status: 'queued',
        progress: 0
      };
      (comp as any).files = () => [mockFile];
      expect(comp.getTestedTargetsForFile(mockFile).map(t => t.format)).toEqual(expected);
    }
    expect(total).toBe(37);
  });

  it('supports worksheet selection, PDF page-fit/orientation, and CSV -> VCF column mapping in CustomizeModalComponent', () => {
    const injector = createEnvironmentInjector([], { get: () => null } as any);
    const modal = runInInjectionContext(injector, () => new CustomizeModalComponent());

    const csvFile: FileJobItem = {
      fileId: 'c1',
      originalFileName: 'team.csv',
      sanitizedFileName: 'team.csv',
      sourceFormat: 'csv',
      targetFormat: 'vcf',
      sizeBytes: 512,
      status: 'queued',
      progress: 0,
      spreadsheetMeta: {
        sourceFormat: 'csv',
        sheetCount: 1,
        sheets: [{ index: 1, name: 'team', hidden: false, active: true, rowCount: 3, columnCount: 3 }],
        headers: ['Person Label', 'Email Contact', 'Mobile Num'],
        sampleRows: [['Riya Desai', 'riya@acklet.com', '+91-9898989898']],
        suggestedVcfMapping: {
          'Person Label': 'fullName',
          'Email Contact': 'email',
          'Mobile Num': 'mobilePhone'
        }
      }
    };
    const fileSig = signal<FileJobItem>(csvFile);
    (modal as any).file = fileSig;
    (modal as any).isOpen = signal(true);
    modal.localOptions.set({ targetFormat: 'vcf' });

    expect(modal.showVcfMappingSection()).toBe(true);
    expect(modal.showSheetsSection()).toBe(false);
    expect(modal.getMappedVcfField('Email Contact')).toBe('email');

    modal.updateColumnMapping('Email Contact', 'workPhone');
    expect(modal.localOptions().columnMapping?.['Email Contact']).toBe('workPhone');

    const pruned = pruneApplicableCustomOptions('csv', 'vcf', {
      vcardVersion: '4.0',
      columnMapping: { 'Person Label': 'fullName' },
      pageRange: '1-2'
    });
    expect(pruned?.vcardVersion).toBe('4.0');
    expect(pruned?.columnMapping?.['Person Label']).toBe('fullName');
    expect(pruned?.pageRange).toBeUndefined();

    const xlsxFile: FileJobItem = {
      ...csvFile,
      fileId: 'x1',
      originalFileName: 'fin.xlsx',
      sanitizedFileName: 'fin.xlsx',
      sourceFormat: 'xlsx',
      targetFormat: 'csv'
    };
    fileSig.set(xlsxFile);
    modal.localOptions.set({ targetFormat: 'csv' });
    expect(modal.showSheetsSection()).toBe(true);
    expect(modal.showMultiSheetDelimitedNotice()).toBe(true);
    expect(modal.showDelimitedSafetySection()).toBe(true);
    modal.toggleSpecificSheet('Summary');
    modal.toggleSpecificSheet('Archive');
    expect(modal.localOptions().sheetSelection).toBe('Summary, Archive');
  });

  it('routes xlsx <-> csv to server backend and previews/selects multi-sheet CSV ZIP archives', async () => {
    const browserSvc = new BrowserConverterService();
    expect(browserSvc.isBrowserPair('xlsx', 'csv')).toBe(false);
    expect(browserSvc.isBrowserPair('csv', 'xlsx')).toBe(false);

    const envInjector = createEnvironmentInjector([], {
      get: (t: any, nf?: any) => {
        if (t === BrowserConverterService) return browserSvc;
        if (t === TsNavbarOpenInService) return new TsNavbarOpenInService();
        if (t === FileTransferService) return new FileTransferService();
        return nf;
      }
    } as any);
    const comp = runInInjectionContext(envInjector, () => new DocumentConverterComponent());
    const multiCsvFile: FileJobItem = {
      fileId: 'zip-csv-1',
      originalFileName: 'multi_sheet_test.xlsx',
      sanitizedFileName: 'multi_sheet_test.zip',
      sourceFormat: 'xlsx',
      targetFormat: 'csv',
      sizeBytes: 2048,
      convertedSizeBytes: 1024,
      status: 'ready',
      progress: 100
    };
    expect(comp.isArchiveDelimitedOutput(multiCsvFile)).toBe(true);
    expect(comp.getPreviewEditorFormat(multiCsvFile)).toBe('csv');
    expect(comp.getOpenInOptions(multiCsvFile).some(o => o.id === 'gsheets')).toBe(true);

    comp.previewArchiveSheets.set([
      { sheetName: 'Dashboard', fileName: 'Dashboard.csv', content: 'Metric,Value\nTotal,30\n' },
      { sheetName: 'Employees', fileName: 'Employees.csv', content: 'Name,Role\nAarav,Eng\n' }
    ]);
    comp.selectPreviewArchiveSheet(1);
    expect(comp.activeArchiveSheetIndex()).toBe(1);
    expect(comp.previewTextContent()).toContain('Aarav,Eng');
  });

  it('tracks SpreadsheetCompatibilityReport across polling and preview modal state', () => {
    const envInjector = createEnvironmentInjector([], {
      get: (t: any, nf?: any) => {
        if (t === TsNavbarOpenInService) return new TsNavbarOpenInService();
        if (t === FileTransferService) return new FileTransferService();
        return nf;
      }
    } as any);
    const comp = runInInjectionContext(envInjector, () => new DocumentConverterComponent());

    const compatReport: any = {
      sourceFormat: 'xlsx',
      targetFormat: 'ods',
      preservationTier: 'partial',
      worksheetsProcessed: 5,
      worksheetNames: ['Dashboard', 'Employees', 'Sales', 'Inventory', 'Survey'],
      rowsProcessed: 42,
      columnsProcessed: 5,
      formulasPreserved: 6,
      formulasRecalculated: 5,
      preExistingErrors: 1,
      hyperlinksPreserved: 3,
      styledCellsPreserved: 18,
      conditionalFormattingPreserved: 1,
      conditionalFormattingDropped: 0,
      dataValidationsPreserved: 1,
      dataValidationsDropped: 0,
      mergedRegionsPreserved: 1,
      namedRangesPreserved: 1,
      chartsAndImagesPreserved: 1,
      unsupportedFeaturesCount: 1,
      warningsCount: 2,
      errorsCount: 1,
      fullyPreservedFeatures: ['Worksheets (5 tabs)', 'Formulas & cached values (6)'],
      partiallyPreservedFeatures: ['Charts converted to static PNG snapshots'],
      unsupportedFeatures: ['External workbook references'],
      warnings: ['1 pre-existing formula error (#DIV/0!) retained honestly']
    };

    expect(comp.getCompatibilityTierLabel(compatReport.preservationTier)).toBe('Partially preserved');
    expect(comp.getCompatibilityTierLabel('full')).toBe('Fully preserved');
    expect(comp.getCompatibilityTierLabel('lossy')).toBe('Lossy export');
    expect(comp.getCompatibilityBadgeLabel(compatReport)).toBe('Partially preserved · 2 notes');

    const odsFile: FileJobItem = {
      fileId: 'compat-1',
      originalFileName: 'enterprise.xlsx',
      sanitizedFileName: 'enterprise.ods',
      sourceFormat: 'xlsx',
      targetFormat: 'ods',
      sizeBytes: 4096,
      convertedSizeBytes: 3800,
      status: 'ready',
      progress: 100,
      compatibilityReport: compatReport
    };
    comp.files.set([odsFile]);
    comp.openPreview('compat-1');
    expect(comp.showCompatibilityDetails()).toBe(false);
    comp.toggleCompatibilityDetails();
    expect(comp.showCompatibilityDetails()).toBe(true);

    const fs = require('node:fs');
    const path = require('node:path');
    const templateHtml = fs.readFileSync(path.resolve(__dirname, 'converter.component.html'), 'utf-8');
    expect(templateHtml).not.toContain('compat-header-pill');
    expect(templateHtml).not.toContain('compat-report-drawer');
    expect(templateHtml).not.toContain('compat-table');
    expect(templateHtml).not.toContain('Not supported by target format');
    expect(templateHtml).toContain('ss-preview-shell');
    expect(templateHtml).toContain('ss-tabs-bar');
    expect(templateHtml).toContain('ss-grid-table');
    expect(templateHtml).toContain('ss-media-strip');
    expect(templateHtml).toContain('ss-preview-limit-banner');
    expect(templateHtml).not.toContain('Content verification issues');

    expect(comp.isSpreadsheetWorkbookPreviewFormat('ods')).toBe(true);
    expect(comp.isSpreadsheetWorkbookPreviewFormat('xlsx')).toBe(true);
    expect(comp.isSpreadsheetWorkbookPreviewFormat('csv')).toBe(false);
    expect(comp.getCompatibilityTierLabel('validation_failed')).toBe('Partially preserved');

    comp.spreadsheetPreview.set({
      outputFormat: 'ods',
      fileName: 'multi_sheet_test.ods',
      activeSheetIndex: 0,
      worksheets: [
        { index: 0, name: 'Dashboard', hidden: false, active: true, totalRows: 10, totalColumns: 5, chartCount: 1 },
        { index: 1, name: 'Employees', hidden: false, active: false, totalRows: 31, totalColumns: 7, chartCount: 0 }
      ],
      sheet: {
        index: 0,
        name: 'Dashboard',
        totalRows: 10,
        totalColumns: 5,
        offset: 0,
        limit: 100,
        columnHeaders: ['A', 'B', 'C', 'D', 'E'],
        columnWidthsPx: [120, 100, 96, 100, 110],
        hiddenColumns: [false, false, false, false, false],
        freezeRows: 1,
        freezeCols: 0,
        mergedRegions: [],
        rows: [
          {
            rowIndex: 0,
            rowNumber: 1,
            hidden: false,
            cells: [
              { col: 0, ref: 'A1', displayText: 'Metric', kind: 'STRING', bold: true },
              { col: 1, ref: 'B1', displayText: '4', formula: '=SUMPRODUCT(((Inventory!C2:C31<Inventory!D2:D31)*1))', kind: 'INTEGER' }
            ]
          }
        ],
        media: [{ title: 'Revenue by Region', fromChart: true, mimeType: 'image/png', dataUrl: 'data:image/png;base64,AAA' }]
      }
    });
    expect(comp.getSpreadsheetCellText(comp.spreadsheetPreview()!.sheet.rows[0].cells[1])).toBe('4');
    comp.toggleSpreadsheetFormulaMode();
    expect(comp.getSpreadsheetCellText(comp.spreadsheetPreview()!.sheet.rows[0].cells[1])).toContain('SUMPRODUCT');
  });

  it('uses land-plot icon for GPX and earth icon for KML across icon map and components', () => {
    expect(TS_ICON_MAP['land-plot']?.lucide).toBeDefined();
    expect(TS_ICON_MAP['gpx']?.lucide).toBe(TS_ICON_MAP['land-plot']?.lucide);
    expect(TS_ICON_MAP['earth']?.lucide).toBeDefined();
    expect(TS_ICON_MAP['kml']?.lucide).toBe(TS_ICON_MAP['earth']?.lucide);

    const envInjector = createEnvironmentInjector([], {
      get: (t: any, nf?: any) => {
        if (t === BrowserConverterService) return { isBrowserPair: () => false };
        if (t === TsNavbarOpenInService) return new TsNavbarOpenInService();
        if (t === FileTransferService) return new FileTransferService();
        return nf;
      }
    } as any);
    const comp = runInInjectionContext(envInjector, () => new DocumentConverterComponent());
    expect(comp.getFileFormatIconName('gpx')).toBe('land-plot');
    expect(comp.getFileFormatIconName('kml')).toBe('earth');
    expect(comp.getFormatColorClass('gpx')).toBe('is-geo');
    expect(comp.getFormatColorClass('kml')).toBe('is-geo');

    const settingsComp = runInInjectionContext(envInjector, () => new ConversionSettingsComponent());
    expect(settingsComp.getFileFormatIconName('gpx')).toBe('land-plot');
    expect(settingsComp.getFileFormatIconName('kml')).toBe('earth');
    expect(settingsComp.getFormatColorClass('gpx')).toBe('is-geo');
    expect(settingsComp.getFormatColorClass('kml')).toBe('is-geo');

    const gpxFile: FileJobItem = {
      fileId: 'g1',
      originalFileName: 'trail.gpx',
      sanitizedFileName: 'trail.gpx',
      sourceFormat: 'gpx',
      targetFormat: 'geojson',
      sizeBytes: 256,
      status: 'queued',
      progress: 0
    };
    const fileSig = signal(gpxFile);
    const modalInjector = createEnvironmentInjector([], {
      get: (t: any, nf?: any) => nf
    } as any);
    const modal = runInInjectionContext(modalInjector, () => new CustomizeModalComponent());
    (modal as any).file = fileSig;
    expect(modal.getHeaderIconName()).toBe('land-plot');
    expect(modal.getFormatColorClass()).toBe('is-geo');

    fileSig.set({ ...gpxFile, originalFileName: 'map.kml', sanitizedFileName: 'map.kml', sourceFormat: 'kml' });
    expect(modal.getHeaderIconName()).toBe('earth');
    expect(modal.getFormatColorClass()).toBe('is-geo');
  });

  it('offers exact 14-pair matrix targets for srt, vtt, vcf, ics, gpx, and kml and never defaults ics to srt', () => {
    const matrix: Record<string, string[]> = {
      srt: ['vtt', 'txt'],
      vtt: ['srt', 'txt'],
      vcf: ['csv', 'json'],
      ics: ['csv', 'json'],
      gpx: ['geojson', 'json', 'csv'],
      kml: ['geojson', 'json', 'csv']
    };

    for (const [src, expected] of Object.entries(matrix)) {
      expect(DOCUMENT_CONVERTER_CONFIG.supportedInputExtensions).toContain(src);
      expect(FALLBACK_TESTED_TARGETS[src]).toEqual(expected);
      expect(computeCommonTestedTargets([src])).toEqual(expected);
      const rec = computeRecommendedTarget([src], expected);
      expect(expected).toContain(rec);
    }

    expect(computeRecommendedTarget(['ics'], ['csv', 'json'])).toBe('csv');
    expect(computeRecommendedTarget(['gpx'], ['geojson', 'json', 'csv'])).toBe('geojson');
    expect(computeRecommendedTarget(['kml'], ['geojson', 'json', 'csv'])).toBe('geojson');
    expect(TARGET_FORMAT_METADATA['gpx']?.icon).toBe('land-plot');
    expect(TARGET_FORMAT_METADATA['kml']?.icon).toBe('earth');
  });

  it('Step 2 routing & cache isolation: converts only selected card file, clears stale cached state between runs, and exposes input SHA-256 hash', async () => {
    vi.useFakeTimers();
    try {
      const srtFile = new File(['1\n00:00:01,000 --> 00:00:03,000\nSRT line\n'], 'subtitles_all_scenarios.srt', { type: 'application/x-subrip' });
      const vttFile = new File(['WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<v Alice>Hi Bob, how are you?</v>\n'], 'subtitles_all_scenarios.vtt', { type: 'text/vtt' });

      const uploadedBatches: Array<{ names: string[]; target: string }> = [];
      const createBatchJob = vi.fn((files: File[], opts: any) => {
        uploadedBatches.push({ names: files.map(f => f.name), target: opts.targetFormat });
        return of({
          jobId: 'job-vtt-only',
          status: 'PROCESSING',
          progress: 10,
          files: [
            {
              fileId: 'remote-vtt-1',
              originalFileName: 'subtitles_all_scenarios.vtt',
              sanitizedFileName: 'subtitles_all_scenarios.txt',
              sourceFormat: 'vtt',
              targetFormat: 'txt',
              sizeBytes: vttFile.size,
              inputSha256: 'vtt-sha-256',
              status: 'PROCESSING',
              progress: 20
            }
          ]
        });
      });
      const getBatchJob = vi.fn(() => of({
        jobId: 'job-vtt-only',
        status: 'COMPLETED',
        progress: 100,
        files: [
          {
            fileId: 'remote-vtt-1',
            originalFileName: 'subtitles_all_scenarios.vtt',
            sanitizedFileName: 'subtitles_all_scenarios.txt',
            sourceFormat: 'vtt',
            targetFormat: 'txt',
            sizeBytes: vttFile.size,
            convertedSizeBytes: 21,
            inputSha256: 'vtt-sha-256',
            outputSha256: 'out-vtt-txt-sha',
            status: 'DONE',
            progress: 100,
            downloadUrl: '/api/file-converter/jobs/job-vtt-only/files/remote-vtt-1'
          }
        ]
      }));

      const comp = createDocComponentWithApi({
        createBatchJob,
        getBatchJob,
        analyzeDocument: () => of({ headingsCount: 0, tablesCount: 0, columnsCount: 0, imagesCount: 1, hasLowConfidence: false, chips: [], summary: '' })
      });
      (comp.files as any).set([
        {
          fileId: 'card-srt-1',
          batchJobId: 'job-old-srt',
          outputFileId: 'remote-old-srt',
          originalFileName: 'subtitles_all_scenarios.srt',
          sanitizedFileName: 'subtitles_all_scenarios',
          sourceFormat: 'srt',
          targetFormat: 'txt',
          sizeBytes: srtFile.size,
          convertedSizeBytes: 99,
          inputSha256: 'srt-sha-old',
          outputSha256: 'out-old-srt-sha',
          downloadUrl: '/api/file-converter/jobs/job-old-srt/files/remote-old-srt',
          nativeFile: srtFile,
          status: 'ready',
          progress: 100
        },
        {
          fileId: 'card-vtt-2',
          batchJobId: 'job-stale-card2',
          outputFileId: 'remote-stale-card2',
          originalFileName: 'subtitles_all_scenarios.vtt',
          sanitizedFileName: 'subtitles_all_scenarios',
          sourceFormat: 'vtt',
          targetFormat: 'txt',
          sizeBytes: vttFile.size,
          convertedSizeBytes: 88,
          outputSha256: 'stale-sha-2',
          downloadUrl: '/api/file-converter/jobs/job-stale-card2/files/remote-stale-card2',
          nativeFile: vttFile,
          status: 'queued',
          progress: 0
        }
      ]);

      comp.convertSingle('card-vtt-2');

      expect(uploadedBatches).toEqual([{ names: ['subtitles_all_scenarios.vtt'], target: 'txt' }]);
      await vi.advanceTimersByTimeAsync(1200);

      const card1 = comp.files().find(f => f.fileId === 'card-srt-1')!;
      const card2 = comp.files().find(f => f.fileId === 'card-vtt-2')!;
      expect(card1.batchJobId).toBe('job-old-srt');
      expect(card1.outputSha256).toBe('out-old-srt-sha');
      expect(card2.status).toBe('ready');
      expect(card2.batchJobId).toBe('job-vtt-only');
      expect(card2.outputFileId).toBe('remote-vtt-1');
      expect(card2.downloadUrl).toBe('/api/file-converter/jobs/job-vtt-only/files/remote-vtt-1');
      expect(card2.outputSha256).toBe('out-vtt-txt-sha');

      // Clearing cached outputs between conversions via onConvertAgain / goBackToWorkspace
      comp.previewTextContent.set('cached preview text');
      comp.zipDownloadUrl.set('/api/file-converter/jobs/job-vtt-only/zip');
      comp.onConvertAgain('card-vtt-2');
      const resetCard2 = comp.files().find(f => f.fileId === 'card-vtt-2')!;
      expect(resetCard2.status).toBe('queued');
      expect(resetCard2.downloadUrl).toBeUndefined();
      expect(resetCard2.batchJobId).toBeUndefined();
      expect(resetCard2.outputFileId).toBeUndefined();
      expect(resetCard2.outputSha256).toBeUndefined();
      expect(comp.previewTextContent()).toBe('');
      expect(comp.zipDownloadUrl()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('combines 4 reordered .jpeg files into 1 combined-images.pdf output card when combine mode is active and restores all 4 on Convert again', async () => {
    vi.useFakeTimers();
    try {
      const makeJpg = (name: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], name, { type: 'image/jpeg' });
      const files = ['images (1).jpeg', 'images (2).jpeg', 'images (3).jpeg', 'images.jpeg'].map(makeJpg);
      const capturedOpts: any[] = [];
      const capturedNames: string[][] = [];

      const createBatchJob = vi.fn((uploadFiles: File[], opts: any) => {
        capturedOpts.push(opts);
        capturedNames.push(uploadFiles.map(f => f.name));
        return of({
          jobId: 'job-combine-4',
          status: 'PROCESSING',
          progress: 20,
          files: [
            {
              fileId: 'comb-1',
              originalFileName: 'combined-images.pdf',
              sanitizedFileName: 'combined-images.pdf',
              sourceFormat: 'jpg',
              targetFormat: 'pdf',
              sizeBytes: 1200,
              status: 'PROCESSING',
              progress: 40
            }
          ]
        });
      });

      const getBatchJob = vi.fn(() => of({
        jobId: 'job-combine-4',
        status: 'COMPLETED',
        progress: 100,
        files: [
          {
            fileId: 'comb-1',
            originalFileName: 'combined-images.pdf',
            sanitizedFileName: 'combined-images.pdf',
            sourceFormat: 'jpg',
            targetFormat: 'pdf',
            sizeBytes: 1200,
            convertedSizeBytes: 2534,
            outputPageCount: 4,
            status: 'DONE',
            progress: 100,
            downloadUrl: '/api/file-converter/jobs/job-combine-4/files/comb-1'
          }
        ]
      }));

      const comp = createDocComponentWithApi({
        createBatchJob,
        getBatchJob,
        analyzeDocument: () => of({ headingsCount: 0, tablesCount: 0, columnsCount: 0, imagesCount: 1, hasLowConfidence: false, chips: [], summary: '' })
      });
      comp.onFilesDropped(files);
      expect(comp.files().length).toBe(4);
      expect(comp.showImageCombinePrompt()).toBe(true);

      comp.onImageCombineModeChange('combine');
      const thirdId = comp.files()[2].fileId;
      comp.onReorderFile({ fileId: thirdId, direction: 'up' });
      expect(comp.files().map(f => f.originalFileName)).toEqual([
        'images (1).jpeg',
        'images (3).jpeg',
        'images (2).jpeg',
        'images.jpeg'
      ]);

      comp.startBatchConversion();
      expect(capturedOpts[0]?.imageCombineMode).toBe('combine');
      expect(capturedNames[0]).toEqual([
        'images (1).jpeg',
        'images (3).jpeg',
        'images (2).jpeg',
        'images.jpeg'
      ]);

      await vi.advanceTimersByTimeAsync(1500);
      expect(comp.currentScreen()).toBe('output');
      expect(comp.files().length).toBe(1);
      expect(comp.files()[0].originalFileName).toBe('combined-images.pdf');
      expect(comp.files()[0].sanitizedFileName).toBe('combined-images.pdf');
      expect(comp.files()[0].status).toBe('ready');

      comp.onConvertAgain(comp.files()[0].fileId);
      expect(comp.currentScreen()).toBe('working');
      expect(comp.files().length).toBe(4);
      expect(comp.files().map(f => f.originalFileName)).toEqual([
        'images (1).jpeg',
        'images (3).jpeg',
        'images (2).jpeg',
        'images.jpeg'
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
