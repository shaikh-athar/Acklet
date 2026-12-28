// packages/tool-shell/src/services/tool-capsule.service.ts
import { Injectable } from '@angular/core';

export interface CapsuleRect {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

@Injectable({
  providedIn: 'root'
})
export class ToolCapsuleService {
  private readonly prefetchedUrls = new Set<string>();

  /** Warms browser cache on card hover/focus so target tools launch right as the expansion completes. */
  prefetchUrl(url: string): void {
    if (typeof document === 'undefined' || !url || this.prefetchedUrls.has(url)) return;
    this.prefetchedUrls.add(url);
    try {
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'document';
      link.href = url;
      document.head.appendChild(link);
    } catch {
      // Ignore prefetch errors in restricted environments
    }
  }

  /**
   * Encodes a DOM element bounding rect into a hash parameter string.
   * Format: #acklet-cap=x,y,w,h,r
   */
  encodeRect(el: HTMLElement): string {
    const rect = el.getBoundingClientRect();
    const computed = window.getComputedStyle(el);
    const radius = parseFloat(computed.borderRadius) || 14;

    const x = Math.round(rect.left);
    const y = Math.round(rect.top);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    const r = Math.round(radius);

    return `acklet-cap=${x},${y},${w},${h},${r}`;
  }

  /**
   * Parses and validates the capsule hash from the URL.
   * Clamps numbers to viewport bounds to prevent arbitrary offsets.
   */
  parseHash(hash: string): CapsuleRect | null {
    if (!hash) return null;
    const clean = hash.startsWith('#') ? hash.slice(1) : hash;
    const match = clean.match(/(?:acklet-cap|cap)=(-?\d+),(-?\d+),(\d+),(\d+),(\d+)/);
    if (!match) return null;

    const [_, sx, sy, sw, sh, sr] = match;
    const x = parseInt(sx, 10);
    const y = parseInt(sy, 10);
    const w = parseInt(sw, 10);
    const h = parseInt(sh, 10);
    const r = parseInt(sr, 10);

    if (isNaN(x) || isNaN(y) || isNaN(w) || isNaN(h) || isNaN(r)) {
      return null;
    }

    if (w <= 0 || h <= 0) return null;

    const vw = typeof window !== 'undefined' ? window.innerWidth : 1920;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 1080;

    return {
      x: Math.max(-vw, Math.min(vw * 2, x)),
      y: Math.max(-vh, Math.min(vh * 2, y)),
      w: Math.min(vw * 2, w),
      h: Math.min(vh * 2, h),
      r: Math.min(100, Math.max(0, r))
    };
  }

  /**
   * Plays a smooth GPU clip-path expansion from the clicked tile directly into a clean
   * tool canvas (without showing/stretching the card logo, title, or description).
   */
  playHubExpand(
    rowEl: HTMLElement, 
    isDark: boolean, 
    onNavigate: (hashParam: string) => void
  ): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      onNavigate('');
      return;
    }

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hashParam = this.encodeRect(rowEl);

    if (prefersReduced || !('animate' in HTMLElement.prototype)) {
      onNavigate(hashParam);
      return;
    }

    const rect = rowEl.getBoundingClientRect();
    const computed = window.getComputedStyle(rowEl);
    const radius = Math.round(parseFloat(computed.borderRadius) || 16);
    const vw = window.innerWidth || 1920;
    const vh = window.innerHeight || 1080;

    const top = Math.max(0, Math.round(rect.top));
    const right = Math.max(0, Math.round(vw - rect.right));
    const bottom = Math.max(0, Math.round(vh - rect.bottom));
    const left = Math.max(0, Math.round(rect.left));

    // Fade card contents quickly out of sight so only the clean surface expands into the tool canvas
    const prevOpacity = rowEl.style.opacity;
    const prevTransition = rowEl.style.transition;
    rowEl.style.transition = 'opacity 85ms ease-out';
    rowEl.style.opacity = '0';

    const overlay = document.createElement('div');
    overlay.className = 'ts-capsule-overlay-active';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.position = 'fixed';
    overlay.style.inset = '0';
    overlay.style.backgroundColor = isDark ? '#111318' : '#FFFFFF';
    overlay.style.zIndex = '999999';
    overlay.style.pointerEvents = 'none';
    overlay.style.willChange = 'clip-path, opacity';

    document.body.appendChild(overlay);

    const animation = overlay.animate([
      {
        clipPath: `inset(${top}px ${right}px ${bottom}px ${left}px round ${radius}px)`,
        opacity: 0.94
      },
      {
        clipPath: 'inset(0px 0px 0px 0px round 0px)',
        opacity: 1
      }
    ], {
      duration: 230,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards'
    });

    let navigated = false;
    const triggerNav = () => {
      if (!navigated) {
        navigated = true;
        onNavigate(hashParam);
      }
    };

    animation.onfinish = () => triggerNav();

    // Launch navigation right as the tile fills the screen (no idle pause before navigation)
    const navTimer = setTimeout(triggerNav, 230);

    const cleanup = () => {
      clearTimeout(navTimer);
      overlay.remove();
      rowEl.style.opacity = prevOpacity;
      rowEl.style.transition = prevTransition;
    };

    window.addEventListener('pagehide', cleanup, { once: true });
    setTimeout(cleanup, 1200);
  }

  /**
   * Plays a quick, seamless tool-side entrance reveal without holding a shrunken curtain over the UI.
   */
  playToolReveal(
    mainCardEl: HTMLElement, 
    isDark: boolean
  ): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    let parsed: CapsuleRect | null = null;
    if ((window as any).__acklet_capsule) {
      parsed = (window as any).__acklet_capsule;
      try {
        delete (window as any).__acklet_capsule;
      } catch (e) {
        (window as any).__acklet_capsule = null;
      }
    } else {
      const hash = window.location.hash;
      parsed = this.parseHash(hash);
      if (hash && (hash.includes('acklet-cap=') || hash.includes('cap='))) {
        try {
          const cleanUrl = window.location.pathname + window.location.search;
          window.history.replaceState(null, '', cleanUrl);
        } catch (e) {}
      }
    }

    if (!parsed) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !('animate' in HTMLElement.prototype)) {
      return;
    }

    const overlay = document.createElement('div');
    overlay.className = 'ts-tool-reveal-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.style.position = 'fixed';
    overlay.style.inset = '0';
    overlay.style.backgroundColor = isDark ? '#111318' : '#FFFFFF';
    overlay.style.zIndex = '999998';
    overlay.style.pointerEvents = 'none';
    document.body.appendChild(overlay);

    const veilAnim = overlay.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 180, easing: 'ease-out', fill: 'forwards' }
    );

    mainCardEl.animate(
      [
        { opacity: 0, transform: 'translateY(6px) scale(0.992)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' }
      ],
      { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );

    veilAnim.onfinish = () => {
      overlay.remove();
      mainCardEl.focus();
    };

    setTimeout(() => {
      overlay.remove();
    }, 600);
  }
}
