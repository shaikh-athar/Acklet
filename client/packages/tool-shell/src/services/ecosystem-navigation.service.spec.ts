// packages/tool-shell/src/services/ecosystem-navigation.service.spec.ts
import { describe, expect, it, vi } from 'vitest';
import { EcosystemNavigationService } from './ecosystem-navigation.service';

describe('EcosystemNavigationService redirect history', () => {
  it('tracks multi-hop ecosystem redirect origins in memory and syncs back step-by-step', () => {
    const svc = new EcosystemNavigationService();
    const backSpy = vi.fn(() => true);
    svc.registerHostHandler(() => true, backSpy);

    expect(svc.canReturn()).toBe(false);
    expect(svc.latestOrigin()).toBeNull();

    svc.pushOrigin({
      frameId: 'eco-frame-0',
      sourceToolId: 'video-trimmer',
      sourceToolName: 'Video Editor',
      originUrl: '/video-trimmer',
    });
    expect(svc.canReturn()).toBe(true);
    expect(svc.latestOrigin()?.sourceToolId).toBe('video-trimmer');

    svc.pushOrigin({
      frameId: 'eco-frame-1',
      sourceToolId: 'gif-maker',
      sourceToolName: 'GIF Maker',
      originUrl: '/gif-maker',
    });
    expect(svc.redirectHistory()).toHaveLength(2);
    expect(svc.latestOrigin()?.sourceToolId).toBe('gif-maker');

    expect(svc.returnToOrigin()).toBe(true);
    expect(backSpy).toHaveBeenCalledTimes(1);

    // Popstate back to eco-frame-1 keeps eco-frame-0 in stack
    svc.syncToFrameId('eco-frame-1');
    expect(svc.redirectHistory()).toHaveLength(1);
    expect(svc.latestOrigin()?.sourceToolId).toBe('video-trimmer');

    // Popstate back to eco-frame-0 clears stack
    svc.syncToFrameId('eco-frame-0');
    expect(svc.redirectHistory()).toEqual([]);
    expect(svc.canReturn()).toBe(false);
  });
});
