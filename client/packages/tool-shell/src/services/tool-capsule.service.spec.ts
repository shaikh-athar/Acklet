// @vitest-environment jsdom
import '@angular/compiler';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ToolCapsuleService } from './tool-capsule.service';

describe('ToolCapsuleService', () => {
  afterEach(() => {
    document.querySelectorAll('.ts-capsule-overlay-active, .ts-tool-reveal-overlay, link[rel="prefetch"]').forEach((el) =>
      el.remove()
    );
    vi.restoreAllMocks();
  });

  it('expands clicked card smoothly without rendering card name, description, or logo inside the overlay', () => {
    const service = new ToolCapsuleService();
    const rowEl = document.createElement('a');
    rowEl.innerHTML = '<span class="hub-tool-name">Color Studio</span><p class="hub-tool-desc">Colors</p>';
    rowEl.getBoundingClientRect = () =>
      ({ left: 40, top: 120, right: 340, bottom: 280, width: 300, height: 160 } as DOMRect);

    let capturedKeyframes: Keyframe[] = [];
    let capturedDuration = 0;
    const mockAnimate = vi.fn((keyframes: Keyframe[], opts?: KeyframeAnimationOptions) => {
      capturedKeyframes = keyframes;
      capturedDuration = Number(opts?.duration ?? 0);
      return { onfinish: null } as unknown as Animation;
    });
    (HTMLElement.prototype as any).animate = mockAnimate;

    window.matchMedia = vi.fn().mockImplementation(() => ({ matches: false }));

    const onNav = vi.fn();
    vi.useFakeTimers();
    service.playHubExpand(rowEl, false, onNav);

    const overlay = document.querySelector('.ts-capsule-overlay-active') as HTMLElement | null;
    expect(overlay).not.toBeNull();
    expect(overlay?.textContent?.trim()).toBe('');
    expect(overlay?.querySelector('.hub-tool-name')).toBeNull();
    expect(capturedDuration).toBeLessThanOrEqual(250);
    expect(String((capturedKeyframes[0] as any)?.clipPath || '')).toContain('inset(');

    vi.advanceTimersByTime(240);
    expect(onNav).toHaveBeenCalledTimes(1);
    expect(onNav.mock.calls[0][0]).toContain('acklet-cap=40,120,300,160,');
    vi.useRealTimers();
  });

  it('deduplicates document prefetch links per tool URL', () => {
    const service = new ToolCapsuleService();
    service.prefetchUrl('http://tools.localhost:4200/color-studio');
    service.prefetchUrl('http://tools.localhost:4200/color-studio');
    const links = document.head.querySelectorAll('link[rel="prefetch"][href="http://tools.localhost:4200/color-studio"]');
    expect(links.length).toBe(1);
  });
});
