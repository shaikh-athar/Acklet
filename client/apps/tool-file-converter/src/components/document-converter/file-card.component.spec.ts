// @vitest-environment jsdom
// apps/tool-file-converter/src/components/document-converter/file-card.component.spec.ts
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { FileCardComponent } from './file-card.component';
import { FileJobItem } from '../../converter.models';
import { TS_ICON_MAP } from '@acklet/tool-shell';

function createMockJob(overrides: Partial<FileJobItem> = {}): FileJobItem {
  return {
    fileId: 'test-1',
    nativeFile: new File(['mock content'], 'test.txt', { type: 'text/plain' }),
    originalFileName: 'test.txt',
    sanitizedFileName: 'test.txt',
    sizeBytes: 1024,
    sourceFormat: 'txt',
    targetFormat: 'pdf',
    status: 'ready',
    progress: 0,
    ...overrides
  };
}

function withComponent(testFn: (comp: FileCardComponent) => void): void {
  const injector = createEnvironmentInjector([], null as any);
  runInInjectionContext(injector, () => {
    const comp = new FileCardComponent();
    testFn(comp);
  });
}

describe('FileCardComponent - Format Icons Mapping', () => {
  it('maps json to file-braces Lucide icon', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'json', originalFileName: 'data.json' });

      expect(comp.getHeaderIconName()).toBe('file-braces');
      expect(comp.getCenterIconName()).toBe('file-braces');
      expect(comp.getFormatColorClass()).toBe('is-json');
    });
  });

  it('maps html to code-xml Lucide icon', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'html', originalFileName: 'index.html' });

      expect(comp.getHeaderIconName()).toBe('code-xml');
      expect(comp.getCenterIconName()).toBe('code-xml');
      expect(comp.getFormatColorClass()).toBe('is-html');
    });
  });

  it('maps yaml and yml to file-sliders Lucide icon', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'yaml', originalFileName: 'config.yaml' });

      expect(comp.getHeaderIconName()).toBe('file-sliders');
      expect(comp.getCenterIconName()).toBe('file-sliders');
      expect(comp.getFormatColorClass()).toBe('is-yaml');

      (comp as any).file = () => createMockJob({ sourceFormat: 'yml', originalFileName: 'config.yml' });
      expect(comp.getHeaderIconName()).toBe('file-sliders');
    });
  });

  it('maps word/doc/docs/docx to custom word SVG icons', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'doc', originalFileName: 'document.doc' });

      expect(comp.getHeaderIconName()).toBe('doc');
      expect(comp.getCenterIconName()).toBe('doc');
      expect(comp.getFormatColorClass()).toBe('is-doc');

      (comp as any).file = () => createMockJob({ sourceFormat: 'docs', originalFileName: 'document.docs' });
      expect(comp.getHeaderIconName()).toBe('docs');

      (comp as any).file = () => createMockJob({ sourceFormat: 'docx', originalFileName: 'document.docx' });
      expect(comp.getHeaderIconName()).toBe('docx');
    });
  });

  it('maps spreadsheets, presentation, markdown, pdf, txt to correct icon identifiers', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'xlsx', originalFileName: 'sheet.xlsx' });
      expect(comp.getHeaderIconName()).toBe('file-spreadsheet');

      (comp as any).file = () => createMockJob({ sourceFormat: 'csv', originalFileName: 'data.csv' });
      expect(comp.getHeaderIconName()).toBe('file-spreadsheet');

      (comp as any).file = () => createMockJob({ sourceFormat: 'pptx', originalFileName: 'slides.pptx' });
      expect(comp.getHeaderIconName()).toBe('pptx');

      (comp as any).file = () => createMockJob({ sourceFormat: 'ppt', originalFileName: 'slides.ppt' });
      expect(comp.getHeaderIconName()).toBe('ppt');

      (comp as any).file = () => createMockJob({ sourceFormat: 'md', originalFileName: 'readme.md' });
      expect(comp.getHeaderIconName()).toBe('md');

      (comp as any).file = () => createMockJob({ sourceFormat: 'txt', originalFileName: 'notes.txt' });
      expect(comp.getHeaderIconName()).toBe('txt');

      (comp as any).file = () => createMockJob({ sourceFormat: 'pdf', originalFileName: 'report.pdf' });
      expect(comp.getHeaderIconName()).toBe('pdf');
    });
  });

  it('falls back to common file icon when format is unknown', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'xyz123', originalFileName: 'custom.xyz123' });

      expect(comp.getHeaderIconName()).toBe('file');
      expect(comp.getCenterIconName()).toBe('file');
      expect(comp.getFormatColorClass()).toBe('is-neutral');
    });
  });

  it('verifies TS_ICON_MAP contains all required format icons and fallbacks', () => {
    expect(TS_ICON_MAP['file-braces']).toBeDefined();
    expect(TS_ICON_MAP['code-xml']).toBeDefined();
    expect(TS_ICON_MAP['file-sliders']).toBeDefined();
    expect(TS_ICON_MAP['file-text']).toBeDefined();
    expect(TS_ICON_MAP['file']).toBeDefined();

    expect(TS_ICON_MAP['csv'].customSrc).toBeDefined();
    expect(TS_ICON_MAP['excel'].customSrc).toBeDefined();
    for (const fmtKey of ['powerpoint', 'pptx', 'ppt', 'markdown', 'md', 'pdf', 'txt', 'word', 'doc', 'docs', 'docx']) {
      expect(TS_ICON_MAP[fmtKey]?.customSrc).toContain('data:image/svg+xml;base64,');
      expect(TS_ICON_MAP[fmtKey]?.svgPaths?.paths.length).toBeGreaterThan(0);
    }
  });
});

describe('FileCardComponent - Output Screen Preview and Actions (Part 2 & 3)', () => {
  it('isPreviewable is true for PNG, PDF, HTML, MD, TXT, and false for DOCX, XLSX, JSON', () => {
    withComponent((comp) => {
      // Previewable formats
      for (const fmt of ['png', 'pdf', 'html', 'md', 'txt']) {
        expect(comp.isPreviewableFormat(fmt)).toBe(true);
        (comp as any).file = () => createMockJob({ targetFormat: fmt });
        expect(comp.isPreviewableFormat()).toBe(true);
      }

      // Non-previewable formats
      for (const fmt of ['docx', 'xlsx', 'json']) {
        expect(comp.isPreviewableFormat(fmt)).toBe(false);
        (comp as any).file = () => createMockJob({ targetFormat: fmt });
        expect(comp.isPreviewableFormat()).toBe(false);
      }
    });
  });

  it('triggers preview for ALL output formats including PDF, DOCX, PNG, TXT, XLSX, JSON', () => {
    withComponent((comp) => {
      (comp as any).isOutputScreen = () => true;
      for (const fmt of ['pdf', 'docx', 'png', 'txt', 'xlsx', 'json', 'pptx', 'odt']) {
        let emittedId: string | null = null;
        const sub = comp.preview.subscribe((id) => { emittedId = id; });
        (comp as any).file = () => createMockJob({ fileId: `id-${fmt}`, targetFormat: fmt, status: 'ready', downloadUrl: `/api/file-converter/jobs/j1/files/out-${fmt}` });

        comp.onPreviewClick();
        expect(emittedId).toBe(`id-${fmt}`);
        sub.unsubscribe();
      }
    });
  });

  it('tile click and Enter/Space open popup while inner button clicks/keydowns do not', () => {
    withComponent((comp) => {
      (comp as any).isOutputScreen = () => true;
      (comp as any).file = () => createMockJob({ fileId: 'tile-1', targetFormat: 'docx', status: 'ready', downloadUrl: '/api/file-converter/jobs/j1/files/out-1' });

      let emitted = 0;
      comp.preview.subscribe(() => { emitted++; });

      const articleEl = document.createElement('article');
      const innerBtn = document.createElement('button');
      articleEl.appendChild(innerBtn);

      // Whole tile click opens preview
      comp.onCardTileClick({ target: articleEl, currentTarget: articleEl } as unknown as Event);
      expect(emitted).toBe(1);

      // Inner button click does NOT open preview
      comp.onCardTileClick({ target: innerBtn, currentTarget: articleEl } as unknown as Event);
      expect(emitted).toBe(1);

      // Space and Enter on the tile open preview
      let spacePrevented = false;
      comp.onCardTileKeydown({ target: articleEl, currentTarget: articleEl, preventDefault: () => { spacePrevented = true; } } as unknown as Event);
      expect(spacePrevented).toBe(true);
      expect(emitted).toBe(2);

      // Enter/Space originating from inner button does NOT open preview
      comp.onCardTileKeydown({ target: innerBtn, currentTarget: articleEl, preventDefault: () => {} } as unknown as Event);
      expect(emitted).toBe(2);
    });
  });

  it('template exposes whole output tile with role="button", tabindex="0", and stopPropagation on inner actions', () => {
    const src = require('node:fs').readFileSync(require('node:path').resolve(__dirname, 'file-card.component.ts'), 'utf-8');
    expect(src).toContain('[attr.role]="isOutputScreen() && isCompleted() ? \'button\' : \'region\'"');
    expect(src).toContain('[attr.tabindex]="isOutputScreen() && isCompleted() ? 0 : null"');
    expect(src).toContain('(keydown.enter)="onCardTileKeydown($event)"');
    expect(src).toContain('(keydown.space)="onCardTileKeydown($event)"');
    expect(src).toContain('(click)="$event.stopPropagation(); onSaveClick()"');
    expect(src).toContain('(click)="$event.stopPropagation(); convertAgain.emit(file().fileId)"');
    expect(src).toContain('(click)="$event.stopPropagation(); shareCardItem($event)"');
  });

  it('uses custom srt/vtt icons and accent classes on tiles', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'srt', originalFileName: 'captions.srt' });
      expect(comp.getHeaderIconName()).toBe('srt');
      expect(comp.getCenterIconName()).toBe('srt');
      expect(comp.getFormatColorClass()).toBe('is-srt');

      (comp as any).file = () => createMockJob({ sourceFormat: 'vtt', originalFileName: 'captions.vtt' });
      expect(comp.getHeaderIconName()).toBe('vtt');
      expect(comp.getCenterIconName()).toBe('vtt');
      expect(comp.getFormatColorClass()).toBe('is-vtt');

      (comp as any).file = () => createMockJob({ sourceFormat: 'odt', originalFileName: 'notes.odt' });
      expect(comp.getHeaderIconName()).toBe('odt');
      expect(comp.getCenterIconName()).toBe('odt');
      expect(comp.getFormatColorClass()).toBe('is-doc');

      (comp as any).file = () => createMockJob({ sourceFormat: 'rtf', originalFileName: 'notes.rtf' });
      expect(comp.getHeaderIconName()).toBe('rtf');
      expect(comp.getCenterIconName()).toBe('rtf');
      expect(comp.getFormatColorClass()).toBe('is-doc');

      (comp as any).file = () => createMockJob({ sourceFormat: 'epub', originalFileName: 'book.epub' });
      expect(comp.getHeaderIconName()).toBe('epub');
      expect(comp.getCenterIconName()).toBe('epub');
      expect(comp.getFormatColorClass()).toBe('is-doc');
    });

    const src = require('node:fs').readFileSync(require('node:path').resolve(__dirname, 'file-card.component.ts'), 'utf-8');
    expect(src).toContain('.header-format-icon.is-srt');
    expect(src).toContain('.header-format-icon.is-vtt');
    expect(src).toContain('.doc-icon-wrap.is-srt');
    expect(src).toContain('.doc-icon-wrap.is-vtt');
    expect(src).toContain('class="header-filename"');
    expect(src).toContain('(click)="$event.stopPropagation(); startNameEdit()"');
  });

  it('shows format-specific post-conversion action strip strictly for validated ics, vcf, and geojson outputs', () => {
    withComponent((comp) => {
      const fileSig = signal(createMockJob({ fileId: 'f-ics', targetFormat: 'ics', status: 'ready', convertedSizeBytes: 512 }));
      const inspSig = signal<any>(null);
      (comp as any).isOutputScreen = () => true;
      (comp as any).file = fileSig;
      (comp as any).postInspection = inspSig;

      expect(comp.postActionFormat()).toBe('ics');
      expect(comp.postActionLabel()).toBe('Add to Google Calendar');
      expect(comp.postActionIcon()).toBe('google-calendar');

      // Disabled / does not emit when unvalidated or invalid
      let emitted = 0;
      comp.postAction.subscribe(() => { emitted++; });
      comp.onPostActionClick();
      expect(emitted).toBe(0);

      inspSig.set({ valid: true, status: 'valid', recordCount: 2, recordNounSingular: 'event', recordNounPlural: 'events' });
      expect(comp.postValidationBadge()).toBe('2 events');
      comp.onPostActionClick();
      expect(emitted).toBe(1);

      fileSig.set(createMockJob({ fileId: 'f-vcf', targetFormat: 'vcf', status: 'ready', convertedSizeBytes: 512 }));
      expect(comp.postActionFormat()).toBe('vcf');
      expect(comp.postActionLabel()).toBe('Import Contacts');
      expect(comp.postActionIcon()).toBe('google-contacts');

      fileSig.set(createMockJob({ fileId: 'f-geo', targetFormat: 'geojson', status: 'ready', convertedSizeBytes: 512 }));
      expect(comp.postActionFormat()).toBe('geojson');
      expect(comp.postActionLabel()).toBe('View Locations');
      expect(comp.postActionIcon()).toBe('google-maps');

      for (const nonActionFmt of ['pdf', 'docx', 'xlsx', 'json', 'yaml', 'xml']) {
        fileSig.set(createMockJob({ targetFormat: nonActionFmt, status: 'ready', convertedSizeBytes: 512 }));
        expect(comp.postActionFormat()).toBeNull();
      }
    });
  });

  it('keeps permanent subtitle validation codes and omits SHA-256 hash badges from card and preview markup', () => {
    const cardSrc = require('node:fs').readFileSync(require('node:path').resolve(__dirname, 'file-card.component.ts'), 'utf-8');
    const previewHtml = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../../converter.component.html'), 'utf-8');
    expect(cardSrc).not.toContain('data-testid="card-file-hash"');
    expect(cardSrc).not.toContain('sha256:');
    expect(cardSrc).not.toContain('shortHash');
    expect(previewHtml).not.toContain('data-testid="preview-source-hash"');
    expect(previewHtml).not.toContain('sha256:');
    expect(cardSrc).toContain('INVALID_WEBVTT');
    expect(cardSrc).toContain('INVALID_SUBTITLE_FORMAT');
  });
});
