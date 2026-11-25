// @vitest-environment jsdom
// apps/tool-file-converter/src/components/document-converter/file-card.component.spec.ts
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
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

  it('maps doc and docs to file-text Lucide icon', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'doc', originalFileName: 'document.doc' });

      expect(comp.getHeaderIconName()).toBe('file-text');
      expect(comp.getCenterIconName()).toBe('file-text');
      expect(comp.getFormatColorClass()).toBe('is-doc');

      (comp as any).file = () => createMockJob({ sourceFormat: 'docs', originalFileName: 'document.docs' });
      expect(comp.getHeaderIconName()).toBe('file-text');
    });
  });

  it('maps spreadsheets, presentation, markdown to correct icon identifiers', () => {
    withComponent((comp) => {
      (comp as any).file = () => createMockJob({ sourceFormat: 'xlsx', originalFileName: 'sheet.xlsx' });
      expect(comp.getHeaderIconName()).toBe('file-spreadsheet');

      (comp as any).file = () => createMockJob({ sourceFormat: 'csv', originalFileName: 'data.csv' });
      expect(comp.getHeaderIconName()).toBe('file-spreadsheet');

      (comp as any).file = () => createMockJob({ sourceFormat: 'pptx', originalFileName: 'slides.pptx' });
      expect(comp.getHeaderIconName()).toBe('presentation');

      (comp as any).file = () => createMockJob({ sourceFormat: 'md', originalFileName: 'readme.md' });
      expect(comp.getHeaderIconName()).toBe('file-text');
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
    expect(TS_ICON_MAP['powerpoint'].customSrc).toBeDefined();
    expect(TS_ICON_MAP['markdown'].customSrc).toBeDefined();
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
});
