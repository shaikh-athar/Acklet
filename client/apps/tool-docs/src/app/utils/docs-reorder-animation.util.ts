// client/apps/tool-docs/src/app/utils/docs-reorder-animation.util.ts

/**
 * Calm, natural motion timing (~360-380ms cubic-bezier out) for list reordering,
 * drag-and-drop settling, and item removal.
 */
const CALM_REORDER_MS = 380;
const CALM_DELETE_MS = 320;
const CALM_SETTLE_MS = 320;
const CALM_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

export interface FlipReorderOptions {
  /** Direct moved element reference (when tracked by stable id). */
  movedElement?: HTMLElement | null;
  /** CSS selector to locate moved element after mutation (fallback if node is signal-derived). */
  movedSelector?: string;
  /** For `$index`-tracked lists where DOM nodes stay at the same index after swap. */
  indexSwap?: { from: number; to: number };
}

export interface DeleteAnimOptions {
  /** For `$index`-tracked lists, the array index being removed so subsequent nodes animate upward. */
  deletedIndex?: number;
}

export interface LivePointerDragOptions {
  event: PointerEvent;
  container: HTMLElement;
  itemSelector: string;
  draggedEl: HTMLElement;
  getIndex: () => number;
  onBeforeFirstMove?: () => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onComplete?: () => void;
}

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  if (typeof requestAnimationFrame !== 'function') return true;
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function getMatchingChildren(container: Element, itemSelector: string): HTMLElement[] {
  return Array.from(container.children).filter(
    (el): el is HTMLElement => el instanceof HTMLElement && el.matches(itemSelector)
  );
}

function clearFlipClasses(el: HTMLElement): void {
  el.style.transition = '';
  el.style.transform = '';
  el.classList.remove('tdb-anim-moving', 'tdb-anim-shifting');
}

function playSingleFlip(el: HTMLElement, dx: number, dy: number, isMoved: boolean): void {
  el.classList.remove('tdb-anim-moving', 'tdb-anim-shifting', 'tdb-anim-settle-pulse');
  el.style.transition = 'none';
  el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  el.classList.add(isMoved ? 'tdb-anim-moving' : 'tdb-anim-shifting');

  // Force layout commit before applying target transform
  void el.offsetHeight;

  requestAnimationFrame(() => {
    el.style.transition = `transform ${CALM_REORDER_MS}ms ${CALM_EASE}`;
    el.style.transform = 'translate3d(0, 0, 0)';

    let cleaned = false;
    const finish = () => {
      if (cleaned) return;
      cleaned = true;
      el.removeEventListener('transitionend', onEnd);
      clearFlipClasses(el);
      if (isMoved) {
        el.classList.add('tdb-anim-settle-pulse');
        setTimeout(() => el.classList.remove('tdb-anim-settle-pulse'), 420);
      }
    };
    const onEnd = (ev: TransitionEvent) => {
      if (ev.target === el && ev.propertyName === 'transform') finish();
    };
    el.addEventListener('transitionend', onEnd);
    setTimeout(finish, CALM_REORDER_MS + 70);
  });
}

/**
 * Executes a state mutation while smoothly FLIP-animating displaced items in the container.
 * Runs synchronously when SSR, reduced-motion, or container is absent.
 */
export function runFlipReorder(
  container: HTMLElement | null,
  itemSelector: string,
  mutate: () => void,
  options: FlipReorderOptions = {}
): void {
  if (!container || isReducedMotionPreferred()) {
    mutate();
    return;
  }

  const beforeEls = getMatchingChildren(container, itemSelector);
  const firstByEl = new Map<HTMLElement, DOMRect>();
  const firstByIndex: DOMRect[] = [];
  for (const el of beforeEls) {
    const rect = el.getBoundingClientRect();
    firstByEl.set(el, rect);
    firstByIndex.push(rect);
  }

  mutate();

  requestAnimationFrame(() => {
    const afterEls = getMatchingChildren(container, itemSelector);

    if (options.indexSwap) {
      const { from, to } = options.indexSwap;
      const len = Math.min(firstByIndex.length, afterEls.length);
      for (let newIdx = 0; newIdx < len; newIdx++) {
        let oldIdx = newIdx;
        if (newIdx === to) {
          oldIdx = from;
        } else if (from < to && newIdx >= from && newIdx < to) {
          oldIdx = newIdx + 1;
        } else if (to < from && newIdx > to && newIdx <= from) {
          oldIdx = newIdx - 1;
        }
        if (oldIdx === newIdx) continue;
        const el = afterEls[newIdx];
        const first = firstByIndex[oldIdx];
        const last = el.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
          playSingleFlip(el, dx, dy, newIdx === to);
        }
      }
      return;
    }

    const movedEl =
      options.movedElement ??
      (options.movedSelector ? (container.querySelector(options.movedSelector) as HTMLElement | null) : null);

    for (const el of afterEls) {
      const first = firstByEl.get(el);
      if (!first) continue;
      const last = el.getBoundingClientRect();
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
        playSingleFlip(el, dx, dy, el === movedEl);
      }
    }
  });
}

function createVisualGhostClone(targetEl: HTMLElement, rect: DOMRect): HTMLElement {
  const ghost = targetEl.cloneNode(true) as HTMLElement;

  // Sync live form values because .value is not stored as HTML attributes
  const srcInputs = targetEl.querySelectorAll('input, textarea, select');
  const dstInputs = ghost.querySelectorAll('input, textarea, select');
  srcInputs.forEach((src, i) => {
    const dst = dstInputs[i];
    if (!dst) return;
    if (src instanceof HTMLInputElement && dst instanceof HTMLInputElement) {
      dst.value = src.value;
      dst.checked = src.checked;
    } else if (src instanceof HTMLTextAreaElement && dst instanceof HTMLTextAreaElement) {
      dst.value = src.value;
    }
  });

  ghost.classList.add('tdb-anim-delete-ghost');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.style.position = 'fixed';
  ghost.style.top = `${rect.top}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.width = `${rect.width}px`;
  ghost.style.height = `${rect.height}px`;
  ghost.style.margin = '0';
  ghost.style.pointerEvents = 'none';
  ghost.style.zIndex = '90';
  ghost.style.boxSizing = 'border-box';
  ghost.style.transformOrigin = 'center top';
  ghost.style.transition = `opacity ${CALM_DELETE_MS}ms ${CALM_EASE}, transform ${CALM_DELETE_MS}ms ${CALM_EASE}, filter ${CALM_DELETE_MS}ms ease`;

  document.body.appendChild(ghost);
  return ghost;
}

/**
 * Deletes an item synchronously from state while floating a calm fade/shrink ghost
 * over its vacated space and FLIP-gliding subsequent siblings smoothly upward.
 */
export function runAnimatedDelete(
  container: HTMLElement | null,
  targetEl: HTMLElement | null,
  itemSelector: string,
  mutate: () => void,
  options: DeleteAnimOptions = {}
): void {
  if (!container || !targetEl || isReducedMotionPreferred()) {
    mutate();
    return;
  }

  const targetRect = targetEl.getBoundingClientRect();
  if (targetRect.height <= 0 && targetRect.width <= 0) {
    mutate();
    return;
  }

  const beforeEls = getMatchingChildren(container, itemSelector);
  const firstByEl = new Map<HTMLElement, DOMRect>();
  const firstByIndex: DOMRect[] = [];
  for (const el of beforeEls) {
    const rect = el.getBoundingClientRect();
    if (el !== targetEl) firstByEl.set(el, rect);
    firstByIndex.push(rect);
  }

  const ghost = createVisualGhostClone(targetEl, targetRect);

  // Execute synchronous model update so undo, focus, and state never lag
  mutate();

  requestAnimationFrame(() => {
    // Play calm ghost exit
    void ghost.offsetHeight;
    requestAnimationFrame(() => {
      ghost.style.opacity = '0';
      ghost.style.transform = 'translate3d(0, -10px, 0) scale(0.965)';
      ghost.style.filter = 'blur(1.5px)';
    });
    setTimeout(() => {
      ghost.remove();
    }, CALM_DELETE_MS + 60);

    // Smoothly glide remaining siblings into place
    const afterEls = getMatchingChildren(container, itemSelector);
    if (typeof options.deletedIndex === 'number') {
      const delIdx = options.deletedIndex;
      for (let newIdx = delIdx; newIdx < afterEls.length; newIdx++) {
        const oldIdx = newIdx + 1;
        if (oldIdx >= firstByIndex.length) break;
        const el = afterEls[newIdx];
        const first = firstByIndex[oldIdx];
        const last = el.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
          playSingleFlip(el, dx, dy, false);
        }
      }
      return;
    }

    for (const el of afterEls) {
      const first = firstByEl.get(el);
      if (!first) continue;
      const last = el.getBoundingClientRect();
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
        playSingleFlip(el, dx, dy, false);
      }
    }
  });
}

function findScrollParent(el: HTMLElement): HTMLElement | Window {
  let curr: HTMLElement | null = el.parentElement;
  while (curr) {
    const style = getComputedStyle(curr);
    if (/(auto|scroll)/.test(style.overflowY) && curr.scrollHeight > curr.clientHeight) {
      return curr;
    }
    curr = curr.parentElement;
  }
  return window;
}

function getScrollOffset(sc: HTMLElement | Window): number {
  return sc instanceof HTMLElement ? sc.scrollTop : sc.scrollY;
}

/**
 * Initiates smooth, handle-driven live pointer drag-and-drop with cursor pinning,
 * real-time sibling FLIP gliding, viewport edge auto-scroll, and calm settle release.
 */
export function startLivePointerDrag(opts: LivePointerDragOptions): void {
  const { event, container, itemSelector, draggedEl, getIndex, onBeforeFirstMove, onMove, onComplete } = opts;
  if (event.button !== 0 && event.pointerType === 'mouse') return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const startX = event.clientX;
  const startY = event.clientY;
  let lastClientY = startY;
  let activated = false;
  let hasMoved = false;

  const scrollParent = findScrollParent(container);
  const startScrollTop = getScrollOffset(scrollParent);
  let baseCompensationY = 0;
  let autoScrollRaf: number | null = null;
  let lastSwapTime = 0;

  const applyDraggedFollow = () => {
    const currentScrollTop = getScrollOffset(scrollParent);
    const totalPointerDelta = (lastClientY - startY) + (currentScrollTop - startScrollTop);
    const followY = totalPointerDelta + baseCompensationY;
    draggedEl.style.transform = `translate3d(0, ${followY}px, 0) scale(1.008)`;
  };

  const evaluateLiveSwap = () => {
    const now = performance.now();
    if (now - lastSwapTime < 90) return;

    const currentIdx = getIndex();
    if (currentIdx < 0) return;

    const siblings = getMatchingChildren(container, itemSelector);
    if (siblings.length <= 1) return;

    const draggedVisualTop = draggedEl.offsetTop + ((lastClientY - startY) + (getScrollOffset(scrollParent) - startScrollTop) + baseCompensationY);
    const draggedVisualMid = draggedVisualTop + draggedEl.offsetHeight * 0.5;

    // Check swap with previous sibling (moving upward)
    if (currentIdx > 0) {
      const prevEl = siblings[currentIdx - 1];
      const prevMid = prevEl.offsetTop + prevEl.offsetHeight * 0.5;
      if (draggedVisualMid < prevMid || draggedVisualTop < prevEl.offsetTop + Math.min(48, prevEl.offsetHeight * 0.4)) {
        performDragSwap(currentIdx, currentIdx - 1, siblings);
        lastSwapTime = now;
        return;
      }
    }

    // Check swap with next sibling (moving downward)
    if (currentIdx < siblings.length - 1) {
      const nextEl = siblings[currentIdx + 1];
      const nextMid = nextEl.offsetTop + nextEl.offsetHeight * 0.5;
      const draggedVisualBottom = draggedVisualTop + draggedEl.offsetHeight;
      if (draggedVisualMid > nextMid || draggedVisualBottom > nextEl.offsetTop + Math.max(nextEl.offsetHeight - 48, nextEl.offsetHeight * 0.6)) {
        performDragSwap(currentIdx, currentIdx + 1, siblings);
        lastSwapTime = now;
      }
    }
  };

  const performDragSwap = (fromIdx: number, toIdx: number, beforeSiblings: HTMLElement[]) => {
    if (!hasMoved) {
      hasMoved = true;
      onBeforeFirstMove?.();
    }

    const restTopBefore = draggedEl.offsetTop;
    const neighborRects = new Map<HTMLElement, DOMRect>();
    for (const s of beforeSiblings) {
      if (s !== draggedEl) {
        neighborRects.set(s, s.getBoundingClientRect());
      }
    }

    onMove(fromIdx, toIdx);

    requestAnimationFrame(() => {
      if (!draggedEl.isConnected) return;
      const restTopAfter = draggedEl.offsetTop;
      const layoutShift = restTopAfter - restTopBefore;
      baseCompensationY -= layoutShift;
      applyDraggedFollow();

      if (isReducedMotionPreferred()) return;
      const afterSiblings = getMatchingChildren(container, itemSelector);
      for (const s of afterSiblings) {
        if (s === draggedEl) continue;
        const first = neighborRects.get(s);
        if (!first) continue;
        const last = s.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
          playSingleFlip(s, dx, dy, false);
        }
      }
    });
  };

  const stepAutoScroll = () => {
    if (!activated) return;
    const edgeThreshold = 76;
    const viewH = window.innerHeight || 800;
    let delta = 0;

    if (lastClientY < edgeThreshold) {
      delta = -Math.ceil(((edgeThreshold - lastClientY) / edgeThreshold) * 10);
    } else if (lastClientY > viewH - edgeThreshold) {
      delta = Math.ceil(((lastClientY - (viewH - edgeThreshold)) / edgeThreshold) * 10);
    }

    if (delta !== 0) {
      if (scrollParent instanceof HTMLElement) {
        scrollParent.scrollTop += delta;
      } else {
        window.scrollBy(0, delta);
      }
      applyDraggedFollow();
      evaluateLiveSwap();
    }
    autoScrollRaf = requestAnimationFrame(stepAutoScroll);
  };

  const onPointerMove = (moveEv: PointerEvent) => {
    lastClientY = moveEv.clientY;
    if (!activated) {
      const dist = Math.hypot(moveEv.clientX - startX, moveEv.clientY - startY);
      if (dist < 5) return;
      activated = true;
      document.body.classList.add('tdb-dragging-active');
      draggedEl.classList.add('tdb-drag-active-item');
      autoScrollRaf = requestAnimationFrame(stepAutoScroll);
    }

    moveEv.preventDefault();
    applyDraggedFollow();
    evaluateLiveSwap();
  };

  const cleanupDrag = () => {
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    if (autoScrollRaf !== null) {
      cancelAnimationFrame(autoScrollRaf);
      autoScrollRaf = null;
    }
    document.body.classList.remove('tdb-dragging-active');

    if (!activated) return;
    activated = false;

    draggedEl.classList.remove('tdb-drag-active-item');
    if (isReducedMotionPreferred()) {
      draggedEl.style.transform = '';
      onComplete?.();
      return;
    }

    // Calm settle animation back into resting slot
    draggedEl.classList.add('tdb-drag-settling');
    draggedEl.style.transition = `transform ${CALM_SETTLE_MS}ms ${CALM_EASE}, box-shadow ${CALM_SETTLE_MS}ms ease, opacity 260ms ease`;
    draggedEl.style.transform = 'translate3d(0, 0, 0) scale(1)';

    let settled = false;
    const finishSettle = () => {
      if (settled) return;
      settled = true;
      draggedEl.removeEventListener('transitionend', onSettleEnd);
      draggedEl.classList.remove('tdb-drag-settling');
      draggedEl.style.transition = '';
      draggedEl.style.transform = '';
      if (hasMoved) {
        draggedEl.classList.add('tdb-anim-settle-pulse');
        setTimeout(() => draggedEl.classList.remove('tdb-anim-settle-pulse'), 420);
      }
      onComplete?.();
    };
    const onSettleEnd = (ev: TransitionEvent) => {
      if (ev.target === draggedEl && ev.propertyName === 'transform') finishSettle();
    };
    draggedEl.addEventListener('transitionend', onSettleEnd);
    setTimeout(finishSettle, CALM_SETTLE_MS + 60);
  };

  const onPointerUp = () => cleanupDrag();

  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
}
