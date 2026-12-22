// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect } from 'vitest';
import { PLATFORM_ID, createEnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { ToolI18nService } from '../../../services/tool-i18n.service';
import { TsFileDropzoneComponent } from './file-dropzone.component';

function createDropzone(): TsFileDropzoneComponent {
  const injector = createEnvironmentInjector(
    [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: DOCUMENT, useValue: document },
      ToolI18nService,
    ],
    { get: (_t: any, nf?: any) => nf } as any
  );
  return runInInjectionContext(injector, () => new TsFileDropzoneComponent());
}

function createFileClipboardEvent(files: File[], withTextOnly = false): ClipboardEvent {
  const items = withTextOnly
    ? [{ kind: 'string', type: 'text/plain', getAsFile: () => null }]
    : files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file }));

  return {
    target: document.body,
    clipboardData: { items, files } as unknown as DataTransfer,
    preventDefault: () => {},
  } as unknown as ClipboardEvent;
}

describe('TsFileDropzoneComponent (Ctrl+V file paste validation)', () => {
  it('emits valid pasted files matching accept and rejects unsupported types cleanly', () => {
    const comp = createDropzone();
    (comp as any).accept = signal('.png,.jpg,image/png,image/jpeg');

    const accepted: File[][] = [];
    const rejected: Array<Array<{ file: File; reason: string }>> = [];
    comp.filesSelected.subscribe((list) => accepted.push(list));
    comp.filesRejected.subscribe((list) => rejected.push(list));

    const validPng = new File(['png'], 'sample.png', { type: 'image/png' });
    const badTxt = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    comp.onWindowPaste(createFileClipboardEvent([validPng, badTxt]));

    expect(accepted).toEqual([[validPng]]);
    expect(rejected).toHaveLength(1);
    expect(rejected[0][0].file).toBe(badTxt);
    expect(rejected[0][0].reason).toContain('Unsupported file type');
  });

  it('ignores text-only paste events and input targets', () => {
    const comp = createDropzone();
    (comp as any).accept = signal('.png,image/png');

    const accepted: File[][] = [];
    const rejected: unknown[] = [];
    comp.filesSelected.subscribe((list) => accepted.push(list));
    comp.filesRejected.subscribe((list) => rejected.push(list));

    comp.onWindowPaste(createFileClipboardEvent([], true));

    const inputEl = document.createElement('input');
    const fileOnInput = {
      target: inputEl,
      clipboardData: {
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => new File(['x'], 'a.png', { type: 'image/png' }) }],
      },
      preventDefault: () => {},
    } as unknown as ClipboardEvent;
    comp.onWindowPaste(fileOnInput);

    expect(accepted).toEqual([]);
    expect(rejected).toEqual([]);
  });
});
