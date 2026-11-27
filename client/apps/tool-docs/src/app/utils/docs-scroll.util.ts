// client/apps/tool-docs/src/app/utils/docs-scroll.util.ts

/**
 * Measures whether a scrollable container or window can scroll up to top or down to bottom.
 */
export function measureScrollVisibility(
  target: HTMLElement | Window | null | undefined,
  thresholdPx = 160
): { canScrollTop: boolean; canScrollBottom: boolean; maxScroll: number } {
  if (!target) {
    return { canScrollTop: false, canScrollBottom: false, maxScroll: 0 };
  }

  let scrollTop = 0;
  let scrollHeight = 0;
  let clientHeight = 0;

  if (typeof Window !== 'undefined' && target instanceof Window) {
    scrollTop = target.scrollY || document.documentElement?.scrollTop || 0;
    scrollHeight = document.documentElement?.scrollHeight || document.body?.scrollHeight || 0;
    clientHeight = target.innerHeight || document.documentElement?.clientHeight || 0;
  } else {
    const el = target as HTMLElement;
    scrollTop = el.scrollTop || 0;
    scrollHeight = el.scrollHeight || 0;
    clientHeight = el.clientHeight || 0;
  }

  const maxScroll = Math.max(0, scrollHeight - clientHeight);
  const remaining = Math.max(0, maxScroll - scrollTop);
  return {
    canScrollTop: scrollTop > thresholdPx,
    canScrollBottom: maxScroll > 80 && remaining > thresholdPx,
    maxScroll
  };
}

/**
 * Smoothly animates vertical scroll position of an HTMLElement or Window using cubic-out easing,
 * honoring prefers-reduced-motion.
 */
export function animateVerticalScroll(
  target: HTMLElement | Window | null | undefined,
  targetTop: number,
  duration = 380
): void {
  if (!target) return;

  const isWin = typeof Window !== 'undefined' && target instanceof Window;
  const startTop = isWin
    ? ((target as Window).scrollY || document.documentElement?.scrollTop || 0)
    : ((target as HTMLElement).scrollTop || 0);
  const delta = targetTop - startTop;
  if (Math.abs(delta) < 1) return;

  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const applyScroll = (top: number, behavior: ScrollBehavior = 'instant' as ScrollBehavior) => {
    if (isWin) {
      (target as Window).scrollTo({ top, behavior });
    } else {
      const el = target as HTMLElement;
      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ top, behavior });
      } else {
        el.scrollTop = top;
      }
    }
  };

  if (!prefersReduced && typeof requestAnimationFrame === 'function') {
    const startTime = performance.now();
    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      applyScroll(Math.round(startTop + delta * eased), 'instant' as ScrollBehavior);
      if (t < 1) {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  } else {
    applyScroll(targetTop, prefersReduced ? ('instant' as ScrollBehavior) : 'smooth');
  }
}
