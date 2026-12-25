// @vitest-environment jsdom
import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { ToolEventService, ToolLifecycleEvent } from './tool-event.service';

describe('ToolEventService', () => {
  it('emits file-loaded, operation-completed, and output-ready events once per call', () => {
    const service = new ToolEventService();
    const emitted: ToolLifecycleEvent[] = [];
    const sub = service.events$.subscribe((ev) => emitted.push(ev));

    const outputFile = new File(['gif-bytes'], 'demo.gif', { type: 'image/gif' });

    service.emitFileLoaded('gif-maker', {
      type: 'video/mp4',
      size: 2048,
      duration: 5.5,
      'has-audio': true,
    });
    service.emitOperationCompleted('gif-maker', {
      'operation-name': 'convert-to-gif',
      'input-type': 'video/mp4',
      'output-type': 'image/gif',
      'output-size': 1024,
    });
    service.emitOutputReady('gif-maker', {
      'output-type': 'image/gif',
      'output-file-reference': outputFile,
    });

    expect(emitted).toHaveLength(3);
    expect(emitted[0].name).toBe('file-loaded');
    expect(emitted[0].toolId).toBe('gif-maker');
    expect(emitted[0].payload['has-audio']).toBe(true);

    expect(emitted[1].name).toBe('operation-completed');
    expect(emitted[1].payload['operation-name']).toBe('convert-to-gif');
    expect(emitted[1].payload['output-size']).toBe(1024);

    expect(emitted[2].name).toBe('output-ready');
    expect(emitted[2].payload['output-file-reference']).toBe(outputFile);
    expect(service.lastEvent()).toEqual(emitted[2]);

    sub.unsubscribe();
  });
});
