// @vitest-environment jsdom
import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { EcosystemSessionService } from './ecosystem-session.service';
import { ToolEventService } from './tool-event.service';

function createSessionHarness(): { session: EcosystemSessionService; events: ToolEventService } {
  const events = new ToolEventService();
  const injector = createEnvironmentInjector(
    [{ provide: ToolEventService, useValue: events }],
    { get: (_t: any, notFound?: any) => notFound } as any
  );
  let session!: EcosystemSessionService;
  runInInjectionContext(injector, () => {
    session = new EcosystemSessionService();
  });
  return { session, events };
}

describe('EcosystemSessionService (strictly in-memory)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('records tool events in memory without touching localStorage or sessionStorage', () => {
    const { session, events } = createSessionHarness();
    const outFile = new File(['secret-content-bytes'], 'private-contract.mp4', { type: 'video/mp4' });

    events.emitFileLoaded('video-trimmer', {
      type: 'video/mp4',
      size: 2048,
      duration: 4.5,
      'has-audio': true,
    });
    events.emitOperationCompleted('video-trimmer', {
      'operation-name': 'trim',
      'input-type': 'video/mp4',
      'output-type': 'video/mp4',
      'output-size': 1024,
    });
    events.emitOutputReady('video-trimmer', {
      'output-type': 'video/mp4',
      'output-file-reference': outFile,
    });

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    expect(session.visits().length).toBe(2);
    expect(session.combinationCounts()['video-trimmer::trim::video']).toBe(1);

    const serializedVisits = JSON.stringify(session.visits());
    expect(serializedVisits).not.toContain('private-contract.mp4');
    expect(serializedVisits).not.toContain('secret-content-bytes');
    expect(session.getLatestOutputFile('video-trimmer')).toBe(outFile);
  });

  it('tracks session transitions, honors session dismissals, and empties cleanly on clearSession()', () => {
    const { session } = createSessionHarness();

    session.recordTryItTransition('gif-maker', 'convert-to-gif', 'image-compressor');
    expect(session.transitionCounts()['gif-maker::convert-to-gif::image-compressor']).toBe(1);

    const initial = session.getRankedSuggestions('gif-maker', 'gif', 'convert-to-gif');
    expect(initial.map((s) => s.tool.slug)).toContain('image-compressor');

    session.dismissSuggestion('gif-maker', 'image-compressor');
    expect(session.isDismissed('gif-maker', 'image-compressor')).toBe(true);

    const afterDismiss = session.getRankedSuggestions('gif-maker', 'gif', 'convert-to-gif');
    expect(afterDismiss.map((s) => s.tool.slug)).not.toContain('image-compressor');

    session.clearSession();
    expect(session.visits()).toEqual([]);
    expect(session.combinationCounts()).toEqual({});
    expect(session.transitionCounts()).toEqual({});
    expect(session.dismissedCount()).toBe(0);
    expect(session.getLatestOutputFile('video-trimmer')).toBeNull();
  });
});
