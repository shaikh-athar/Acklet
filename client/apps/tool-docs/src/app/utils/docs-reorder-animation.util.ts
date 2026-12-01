// client/apps/tool-docs/src/app/utils/docs-reorder-animation.util.ts

/**
 * Calm, natural motion timing (~340ms cubic-bezier out) for list reordering,
 * drag-and-drop settling, and item removal.
 */
const CALM_REORDER_MS = 340;
const CALM_DELETE_MS = 220;
const CALM_SETTLE_MS = 280;
const CALM_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

const activeFlipCleanup = new WeakMap<HTMLElement, () => void>();

export interface FlipReorderOptions {
  /** Direct moved element reference (when tracked by stable id). */
  movedElement?: HTMLElement | null;
  /** CSS selector to locate moved element after mutation (fallback if node is signal-derived). */
  movedSelector?: string;
  /** For `$index`-tracked lists where DOM nodes stay at the same index after swap. */
  indexSwap?: { from: number; to: number };
}

export interface DeleteAnimOptions {
  /** For `$index`-tracked lists, kept for call-site clarity. */
  deletedIndex?: number;
}

export interface LivePointerDragOptions {
  event: PointerEvent;
  container: HTMLElement;
  itemSelector: string;
  draggedEl: HTMLElement;
  getIndex?: () => number;
  trackByIndex?: boolean;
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

function cancelActiveFlip(el: HTMLElement): void {
  const prevCleanup = activeFlipCleanup.get(el);
  if (prevCleanup) {
    prevCleanup();
  }
}

function clearFlipClasses(el: HTMLElement): void {
  el.style.transition = '';
  el.style.transform = '';
  el.classList.remove('tdb-anim-moving', 'tdb-anim-shifting');
}

function playSingleFlip(el: HTMLElement, dx: number, dy: number, isMoved: boolean): void {
  cancelActiveFlip(el);
  el.classList.remove('tdb-anim-moving', 'tdb-anim-shifting', 'tdb-anim-settle-pulse');
  el.style.transition = 'none';
  el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  el.classList.add(isMoved ? 'tdb-anim-moving' : 'tdb-anim-shifting');

  // Force layout commit synchronously so zero 1-frame jump appears
  void el.offsetHeight;

  let cleaned = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pulseTimer: ReturnType<typeof setTimeout> | null = null;
  let rafId = 0;

  const onEnd = (ev: TransitionEvent) => {
    if (ev.target === el && ev.propertyName === 'transform') cleanup(true);
  };

  const cleanup = (playPulse: boolean) => {
    if (cleaned) return;
    cleaned = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (timer !== null) clearTimeout(timer);
    if (pulseTimer !== null) clearTimeout(pulseTimer);
    el.removeEventListener('transitionend', onEnd);
    if (activeFlipCleanup.get(el) === cancelOnly) {
      activeFlipCleanup.delete(el);
    }
    clearFlipClasses(el);
    if (playPulse && isMoved) {
      el.classList.add('tdb-anim-settle-pulse');
      pulseTimer = setTimeout(() => el.classList.remove('tdb-anim-settle-pulse'), 400);
    }
  };

  const cancelOnly = () => cleanup(false);
  activeFlipCleanup.set(el, cancelOnly);

  rafId = requestAnimationFrame(() => {
    rafId = 0;
    if (cleaned || !el.isConnected) return;
    el.style.transition = `transform ${CALM_REORDER_MS}ms ${CALM_EASE}`;
    el.style.transform = 'translate3d(0, 0, 0)';
    el.addEventListener('transitionend', onEnd);
    timer = setTimeout(() => cleanup(true), CALM_REORDER_MS + 60);
  });
}

/**
 * Executes a state mutation while smoothly FLIP-animating displaced items in the container.
 * Measures first/last synchronously right around mutate() so there is zero 1-frame flash/jump.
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
    const currentVisual = el.getBoundingClientRect();
    cancelActiveFlip(el);
    firstByEl.set(el, currentVisual);
    firstByIndex.push(currentVisual);
  }

  mutate();

  const applyFlipNow = () => {
    if (!container.isConnected) return;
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
  };

  applyFlipNow();
}

/**
 * Smoothly collapses the actual item in-place (height, spacing, opacity, scale)
 * before running the synchronous model deletion so siblings, "+ Add" buttons,
 * and section borders glide upward together without ghost overlap or snapping.
 */
export function runAnimatedDelete(
  container: HTMLElement | null,
  targetEl: HTMLElement | null,
  _itemSelector: string,
  mutate: () => void,
  _options: DeleteAnimOptions = {}
): void {
  if (!container || !targetEl || isReducedMotionPreferred()) {
    mutate();
    return;
  }

  if (targetEl.dataset['tdbDeleting'] === '1') return;

  const rect = targetEl.getBoundingClientRect();
  if (rect.height <= 0 && rect.width <= 0) {
    mutate();
    return;
  }

  targetEl.dataset['tdbDeleting'] = '1';
  cancelActiveFlip(targetEl);

  const computed = getComputedStyle(targetEl);
  const startHeight = rect.height;
  const startPadTop = computed.paddingTop;
  const startPadBottom = computed.paddingBottom;
  const startMarginTop = computed.marginTop;
  const startMarginBottom = computed.marginBottom;

  const prevInlineStyles = {
    boxSizing: targetEl.style.boxSizing,
    height: targetEl.style.height,
    minHeight: targetEl.style.minHeight,
    paddingTop: targetEl.style.paddingTop,
    paddingBottom: targetEl.style.paddingBottom,
    marginTop: targetEl.style.marginTop,
    marginBottom: targetEl.style.marginBottom,
    borderTopWidth: targetEl.style.borderTopWidth,
    borderBottomWidth: targetEl.style.borderBottomWidth,
    opacity: targetEl.style.opacity,
    transform: targetEl.style.transform,
    overflow: targetEl.style.overflow,
    pointerEvents: targetEl.style.pointerEvents,
    transition: targetEl.style.transition
  };

  targetEl.style.boxSizing = 'border-box';
  targetEl.style.height = `${startHeight}px`;
  targetEl.style.minHeight = '0px';
  targetEl.style.paddingTop = startPadTop;
  targetEl.style.paddingBottom = startPadBottom;
  targetEl.style.marginTop = startMarginTop;
  targetEl.style.marginBottom = startMarginBottom;
  targetEl.style.overflow = 'hidden';
  targetEl.style.pointerEvents = 'none';
  targetEl.style.transition = 'none';

  // Commit starting bounds synchronously before collapsing
  void targetEl.offsetHeight;

  let finished = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const finishDelete = () => {
    if (finished) return;
    finished = true;
    if (fallbackTimer !== null) clearTimeout(fallbackTimer);
    targetEl.removeEventListener('transitionend', onTransitionEnd);

    // Restore inline styles before mutate() so index-tracked Angular nodes stay pristine
    delete targetEl.dataset['tdbDeleting'];
    targetEl.style.boxSizing = prevInlineStyles.boxSizing;
    targetEl.style.height = prevInlineStyles.height;
    targetEl.style.minHeight = prevInlineStyles.minHeight;
    targetEl.style.paddingTop = prevInlineStyles.paddingTop;
    targetEl.style.paddingBottom = prevInlineStyles.paddingBottom;
    targetEl.style.marginTop = prevInlineStyles.marginTop;
    targetEl.style.marginBottom = prevInlineStyles.marginBottom;
    targetEl.style.borderTopWidth = prevInlineStyles.borderTopWidth;
    targetEl.style.borderBottomWidth = prevInlineStyles.borderBottomWidth;
    targetEl.style.opacity = prevInlineStyles.opacity;
    targetEl.style.transform = prevInlineStyles.transform;
    targetEl.style.overflow = prevInlineStyles.overflow;
    targetEl.style.pointerEvents = prevInlineStyles.pointerEvents;
    targetEl.style.transition = prevInlineStyles.transition;

    mutate();
  };

  const onTransitionEnd = (ev: TransitionEvent) => {
    if (ev.target === targetEl && ev.propertyName === 'height') {
      finishDelete();
    }
  };

  requestAnimationFrame(() => {
    if (finished) return;
    targetEl.style.transition = [
      `height ${CALM_DELETE_MS}ms ${CALM_EASE}`,
      `padding-top ${CALM_DELETE_MS}ms ${CALM_EASE}`,
      `padding-bottom ${CALM_DELETE_MS}ms ${CALM_EASE}`,
      `margin-top ${CALM_DELETE_MS}ms ${CALM_EASE}`,
      `margin-bottom ${CALM_DELETE_MS}ms ${CALM_EASE}`,
      `border-top-width ${CALM_DELETE_MS}ms ${CALM_EASE}`,
      `border-bottom-width ${CALM_DELETE_MS}ms ${CALM_EASE}`,
      `opacity ${Math.round(CALM_DELETE_MS * 0.78)}ms ease`,
      `transform ${CALM_DELETE_MS}ms ${CALM_EASE}`
    ].join(', ');
    targetEl.style.height = '0px';
    targetEl.style.paddingTop = '0px';
    targetEl.style.paddingBottom = '0px';
    targetEl.style.marginTop = '0px';
    targetEl.style.marginBottom = '0px';
    targetEl.style.borderTopWidth = '0px';
    targetEl.style.borderBottomWidth = '0px';
    targetEl.style.opacity = '0';
    targetEl.style.transform = 'translate3d(0, -6px, 0) scale(0.985)';

    targetEl.addEventListener('transitionend', onTransitionEnd);
    fallbackTimer = setTimeout(finishDelete, CALM_DELETE_MS + 60);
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
  const { event, container, itemSelector, getIndex, trackByIndex, onBeforeFirstMove, onMove, onComplete } = opts;
  let activeDraggedEl = opts.draggedEl;
  if (event.button !== 0 && event.pointerType === 'mouse') return;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  event.preventDefault();

  const startX = event.clientX;
  const startY = event.clientY;
  let lastClientY = startY;
  let lastTriggerDir: -1 | 0 | 1 = 0;
  let lastSwapAnchorY = startY;
  let activated = false;
  let hasMoved = false;

  const scrollParent = findScrollParent(container);
  const startScrollTop = getScrollOffset(scrollParent);
  let baseCompensationY = 0;
  let autoScrollRaf: number | null = null;
  let lastSwapTime = 0;

  const getScaleY = (): number => {
    const rawH = container.offsetHeight;
    if (!rawH) return 1;
    const rectH = container.getBoundingClientRect().height;
    const ratio = rectH / rawH;
    return ratio > 0.25 && ratio < 4 ? ratio : 1;
  };

  const resolveCurrentIndex = (): number => {
    if (!trackByIndex && getIndex) {
      return getIndex();
    }
    return getMatchingChildren(container, itemSelector).indexOf(activeDraggedEl);
  };

  const getFollowY = (): number => {
    const currentScrollTop = getScrollOffset(scrollParent);
    const scaleY = getScaleY();
    const totalPointerDelta = ((lastClientY - startY) / scaleY) + (currentScrollTop - startScrollTop);
    return totalPointerDelta + baseCompensationY;
  };

  const applyDraggedFollow = () => {
    cancelActiveFlip(activeDraggedEl);
    activeDraggedEl.style.transition = 'none';
    activeDraggedEl.style.transform = `translate3d(0, ${getFollowY()}px, 0) scale(1.008)`;
  };

  const evaluateLiveSwap = () => {
    const now = performance.now();
    if (now - lastSwapTime < 55) return;

    const currentIdx = resolveCurrentIndex();
    if (currentIdx < 0) return;

    const siblings = getMatchingChildren(container, itemSelector);
    if (siblings.length <= 1) return;

    const followY = getFollowY();
    const draggedVisualTop = activeDraggedEl.offsetTop + followY;
    const draggedVisualBottom = draggedVisualTop + activeDraggedEl.offsetHeight;

    // Swapping upward: require passing 55% of previous card height and moving upward when reversing
    if (currentIdx > 0 && (lastTriggerDir !== 1 || lastClientY < lastSwapAnchorY - 10)) {
      const prevEl = siblings[currentIdx - 1];
      const prevThreshold = prevEl.offsetTop + prevEl.offsetHeight * 0.55;
      if (draggedVisualTop < prevThreshold) {
        lastTriggerDir = -1;
        lastSwapAnchorY = lastClientY;
        performDragSwap(currentIdx, currentIdx - 1, siblings);
        lastSwapTime = now;
        return;
      }
    }

    // Swapping downward: require passing 45% of next card height and moving downward when reversing
    if (currentIdx < siblings.length - 1 && (lastTriggerDir !== -1 || lastClientY > lastSwapAnchorY + 10)) {
      const nextEl = siblings[currentIdx + 1];
      const nextThreshold = nextEl.offsetTop + nextEl.offsetHeight * 0.45;
      if (draggedVisualBottom > nextThreshold) {
        lastTriggerDir = 1;
        lastSwapAnchorY = lastClientY;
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

    const restTopBefore = activeDraggedEl.offsetTop;
    const neighborRects = new Map<HTMLElement, DOMRect>();
    const indexBeforeRects: DOMRect[] = [];
    for (const s of beforeSiblings) {
      const rect = s.getBoundingClientRect();
      indexBeforeRects.push(rect);
      if (s !== activeDraggedEl) {
        neighborRects.set(s, rect);
      }
      cancelActiveFlip(s);
    }

    onMove(fromIdx, toIdx);

    const finalizeSwapLayout = () => {
      if (!container.isConnected) return;
      const afterSiblings = getMatchingChildren(container, itemSelector);

      if (trackByIndex && afterSiblings[toIdx]) {
        const prevDragged = activeDraggedEl;
        const nextDragged = afterSiblings[toIdx];
        if (prevDragged !== nextDragged) {
          cancelActiveFlip(prevDragged);
          cancelActiveFlip(nextDragged);
          prevDragged.classList.remove('tdb-drag-active-item');
          prevDragged.style.transition = '';
          prevDragged.style.transform = '';
          activeDraggedEl = nextDragged;
          activeDraggedEl.classList.add('tdb-drag-active-item');
        }
      }

      if (!activeDraggedEl.isConnected) return;
      const restTopAfter = activeDraggedEl.offsetTop;
      const layoutShift = restTopAfter - restTopBefore;
      baseCompensationY -= layoutShift;
      applyDraggedFollow();

      if (isReducedMotionPreferred()) return;
      if (trackByIndex) {
        const len = Math.min(indexBeforeRects.length, afterSiblings.length);
        for (let newIdx = 0; newIdx < len; newIdx++) {
          if (newIdx === toIdx) continue;
          let oldIdx = newIdx;
          if (fromIdx < toIdx && newIdx >= fromIdx && newIdx < toIdx) oldIdx = newIdx + 1;
          else if (toIdx < fromIdx && newIdx > toIdx && newIdx <= fromIdx) oldIdx = newIdx - 1;
          if (oldIdx === newIdx) continue;
          const s = afterSiblings[newIdx];
          cancelActiveFlip(s);
          const first = indexBeforeRects[oldIdx];
          const last = s.getBoundingClientRect();
          const dx = first.left - last.left;
          const dy = first.top - last.top;
          if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
            playSingleFlip(s, dx, dy, false);
          }
        }
        return;
      }

      for (const s of afterSiblings) {
        if (s === activeDraggedEl) continue;
        cancelActiveFlip(s);
        const first = neighborRects.get(s);
        if (!first) continue;
        const last = s.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
          playSingleFlip(s, dx, dy, false);
        }
      }
    };

    if (trackByIndex || activeDraggedEl.offsetTop !== restTopBefore) {
      finalizeSwapLayout();
    } else {
      requestAnimationFrame(finalizeSwapLayout);
    }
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
      if (dist < 4) return;
      activated = true;
      document.body.classList.add('tdb-dragging-active');
      for (const sibling of getMatchingChildren(container, itemSelector)) {
        cancelActiveFlip(sibling);
      }
      activeDraggedEl.classList.add('tdb-drag-active-item');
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

    const settledEl = activeDraggedEl;
    cancelActiveFlip(settledEl);
    settledEl.classList.remove('tdb-drag-active-item');
    if (isReducedMotionPreferred()) {
      settledEl.style.transition = '';
      settledEl.style.transform = '';
      onComplete?.();
      return;
    }

    settledEl.classList.add('tdb-drag-settling');
    settledEl.style.transition = `transform ${CALM_SETTLE_MS}ms ${CALM_EASE}, box-shadow ${CALM_SETTLE_MS}ms ease, opacity 240ms ease`;
    settledEl.style.transform = 'translate3d(0, 0, 0) scale(1)';

    let settled = false;
    const finishSettle = () => {
      if (settled) return;
      settled = true;
      settledEl.removeEventListener('transitionend', onSettleEnd);
      settledEl.classList.remove('tdb-drag-settling');
      settledEl.style.transition = '';
      settledEl.style.transform = '';
      if (hasMoved) {
        settledEl.classList.add('tdb-anim-settle-pulse');
        setTimeout(() => settledEl.classList.remove('tdb-anim-settle-pulse'), 400);
      }
      onComplete?.();
    };
    const onSettleEnd = (ev: TransitionEvent) => {
      if (ev.target === settledEl && ev.propertyName === 'transform') finishSettle();
    };
    settledEl.addEventListener('transitionend', onSettleEnd);
    setTimeout(finishSettle, CALM_SETTLE_MS + 60);
  };

  const onPointerUp = () => cleanupDrag();

  window.addEventListener('pointermove', onPointerMove, { passive: false });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
}

/**
 * Slides a category pill indicator smoothly over the currently active tab pill.
 */
export function syncSlidingPillIndicator(
  container: HTMLElement | null,
  activeSelector: string,
  sliderSelector: string,
  immediate = false
): void {
  if (!container || typeof requestAnimationFrame !== 'function') return;
  const position = () => {
    const active = container.querySelector(activeSelector) as HTMLElement | null;
    const slider = container.querySelector(sliderSelector) as HTMLElement | null;
    if (!slider) return;
    if (!active || container.offsetWidth === 0) {
      slider.style.opacity = '0';
      return;
    }
    const left = active.offsetLeft;
    const top = active.offsetTop;
    const width = active.offsetWidth;
    const height = active.offsetHeight;
    if (immediate || isReducedMotionPreferred()) {
      const prevTransition = slider.style.transition;
      slider.style.transition = 'none';
      slider.style.width = `${width}px`;
      slider.style.height = `${height}px`;
      slider.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      slider.style.opacity = '1';
      void slider.offsetHeight;
      slider.style.transition = prevTransition;
    } else {
      slider.style.width = `${width}px`;
      slider.style.height = `${height}px`;
      slider.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      slider.style.opacity = '1';
    }
  };
  position();
  requestAnimationFrame(position);
}

/**
 * Animates a filterable card grid smoothly when filtering or switching tabs:
 * existing matching cards FLIP-glide into their new slots while newly revealed cards softly enter.
 */
export function runFilterGridTransition(
  container: HTMLElement | null,
  itemSelector: string,
  keyAttr: string,
  mutate: () => void
): void {
  if (!container || isReducedMotionPreferred()) {
    mutate();
    return;
  }

  const beforeEls = getMatchingChildren(container, itemSelector);
  const firstRects = new Map<string, DOMRect>();
  for (const el of beforeEls) {
    const key = el.getAttribute(keyAttr);
    if (key) {
      firstRects.set(key, el.getBoundingClientRect());
    }
  }

  mutate();

  requestAnimationFrame(() => {
    const afterEls = getMatchingChildren(container, itemSelector);
    afterEls.forEach((el, index) => {
      const key = el.getAttribute(keyAttr);
      const first = key ? firstRects.get(key) : undefined;
      if (first) {
        const last = el.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) {
          playSingleFlip(el, dx, dy, false);
        }
      } else {
        el.style.animation = 'none';
        void el.offsetHeight;
        const delayMs = Math.min(index * 18, 120);
        el.style.animation = `tdbCardEnter 260ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms both`;
      }
    });
  });
}

const activeAccordionCleanup = new WeakMap<HTMLElement, () => void>();

function syncClonedAccordionInputs(source: Element, target: Element): void {
  const srcInputs = source.querySelectorAll('input, textarea, select');
  const dstInputs = target.querySelectorAll('input, textarea, select');
  for (let i = 0; i < srcInputs.length && i < dstInputs.length; i++) {
    const src = srcInputs[i];
    const dst = dstInputs[i];
    if (src instanceof HTMLInputElement && dst instanceof HTMLInputElement) {
      dst.value = src.value;
      dst.checked = src.checked;
    } else if (src instanceof HTMLTextAreaElement && dst instanceof HTMLTextAreaElement) {
      dst.value = src.value;
    } else if (src instanceof HTMLSelectElement && dst instanceof HTMLSelectElement) {
      dst.selectedIndex = src.selectedIndex;
    }
  }
}

function captureAccordionBodySnapshot(
  container: HTMLElement,
  containerRect: DOMRect
): HTMLElement | null {
  const bodyEl = container.querySelector(
    ':scope > .tdb-subcard__body, :scope > .tdb-section-card__body, :scope > .tdb-shot-fields'
  );
  if (!bodyEl || (typeof HTMLElement !== 'undefined' && !(bodyEl instanceof HTMLElement))) return null;

  const bodyRect = (bodyEl as HTMLElement).getBoundingClientRect();
  if (bodyRect.height < 2) return null;

  const clone = bodyEl.cloneNode(true) as HTMLElement;
  syncClonedAccordionInputs(bodyEl, clone);
  clone.classList.add('tdb-accordion-exit', 'tdb-accordion-settled');
  clone.setAttribute('aria-hidden', 'true');
  clone.style.position = 'absolute';
  clone.style.zIndex = '1';
  clone.style.top = `${bodyRect.top - containerRect.top}px`;
  clone.style.left = `${bodyRect.left - containerRect.left}px`;
  clone.style.width = `${bodyRect.width}px`;
  clone.style.margin = '0';
  clone.style.pointerEvents = 'none';
  clone.style.opacity = '1';
  return clone;
}

/**
 * Smoothly animates height, padding, and inner content fade/slide when expanding or
 * collapsing cards or sections, while keeping the state mutation synchronous.
 */
export function runAccordionToggle(
  targets: HTMLElement[],
  mutate: () => void,
  options?: { staggerMs?: number }
): void {
  if (!targets.length || isReducedMotionPreferred()) {
    mutate();
    return;
  }

  interface AccordionBeforeSnapshot {
    el: HTMLElement;
    beforeHeight: number;
    beforePadTop: string;
    beforePadBottom: string;
    hadOpenBody: boolean;
    exitingBodyClone: HTMLElement | null;
  }

  interface ParentLock {
    parent: HTMLElement;
    prevMinHeight: string;
  }

  const parentLocks: ParentLock[] = [];
  const lockedParents = new Set<HTMLElement>();
  const snapshots: AccordionBeforeSnapshot[] = [];

  for (const el of targets) {
    activeAccordionCleanup.get(el)?.();
    el.querySelectorAll(':scope > .tdb-accordion-exit').forEach(node => node.remove());

    const parent = (typeof el.closest === 'function'
      ? el.closest<HTMLElement>('.tdb-sections-list, .tdb-item-stack')
      : null) ?? el.parentElement;
    if (parent && !lockedParents.has(parent)) {
      lockedParents.add(parent);
      const parentRect = parent.getBoundingClientRect();
      parentLocks.push({ parent, prevMinHeight: parent.style.minHeight });
      parent.style.minHeight = `${parentRect.height}px`;
    }

    const rect = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const hadOpenBody = Boolean(
      el.querySelector(':scope > .tdb-subcard__body, :scope > .tdb-section-card__body, :scope > .tdb-shot-fields')
    );

    snapshots.push({
      el,
      beforeHeight: rect.height,
      beforePadTop: cs.paddingTop,
      beforePadBottom: cs.paddingBottom,
      hadOpenBody,
      exitingBodyClone: captureAccordionBodySnapshot(el, rect),
    });
  }

  mutate();

  let animatedIndex = 0;
  const staggerStep = options?.staggerMs ?? 0;

  try {
    for (const snap of snapshots) {
      const { el, beforeHeight, beforePadTop, beforePadBottom, hadOpenBody, exitingBodyClone } = snap;
      const afterRect = el.getBoundingClientRect();
      const afterHeight = afterRect.height;

      if (Math.abs(afterHeight - beforeHeight) < 2) {
        continue;
      }

      const afterCs = getComputedStyle(el);
      const afterPadTop = afterCs.paddingTop;
      const afterPadBottom = afterCs.paddingBottom;

      const prevPosition = el.style.position;
      const prevBoxSizing = el.style.boxSizing;
      const prevOverflow = el.style.overflow;
      const prevOverflowAnchor = el.style.overflowAnchor;
      const prevHeight = el.style.height;
      const prevPadTop = el.style.paddingTop;
      const prevPadBottom = el.style.paddingBottom;
      const prevTransition = el.style.transition;
      const prevWillChange = el.style.willChange;

      const isCollapsing = afterHeight < beforeHeight;
      const enterBody = !isCollapsing && !hadOpenBody
        ? el.querySelector<HTMLElement>(
            ':scope > .tdb-subcard__body, :scope > .tdb-section-card__body, :scope > .tdb-shot-fields'
          )
        : null;

      el.classList.add('tdb-accordion-animating');
      if (!el.style.position && getComputedStyle(el).position === 'static') {
        el.style.position = 'relative';
      }
      el.style.boxSizing = 'border-box';
      el.style.overflow = 'hidden';
      el.style.overflowAnchor = 'none';
      el.style.transition = 'none';
      el.style.willChange = 'height';
      el.style.height = `${beforeHeight}px`;
      el.style.paddingTop = beforePadTop;
      el.style.paddingBottom = beforePadBottom;

      if (isCollapsing && exitingBodyClone) {
        el.appendChild(exitingBodyClone);
      }

      if (enterBody) {
        // Mark permanently settled against CSS keyframe auto-play so cleanup never re-triggers tdbFadeIn
        enterBody.classList.add('tdb-accordion-settled');
        enterBody.style.transition = 'none';
        enterBody.style.opacity = '0';
        enterBody.style.transform = 'translateY(-4px)';
      }

      void el.offsetHeight;

      const delay = staggerStep > 0 ? Math.min(animatedIndex * staggerStep, 110) : 0;
      animatedIndex++;
      const duration = 290;

      let finished = false;
      let fallbackTimer = 0;

      const cleanup = (): void => {
        if (finished) return;
        finished = true;
        el.removeEventListener('transitionend', onTransitionEnd);
        window.clearTimeout(fallbackTimer);
        el.classList.remove('tdb-accordion-animating');
        exitingBodyClone?.remove();
        if (enterBody) {
          enterBody.style.transition = '';
          enterBody.style.opacity = '';
          enterBody.style.transform = '';
        }
        el.style.position = prevPosition;
        el.style.boxSizing = prevBoxSizing;
        el.style.overflow = prevOverflow;
        el.style.overflowAnchor = prevOverflowAnchor;
        el.style.height = prevHeight;
        el.style.paddingTop = prevPadTop;
        el.style.paddingBottom = prevPadBottom;
        el.style.transition = prevTransition;
        el.style.willChange = prevWillChange;
        activeAccordionCleanup.delete(el);
      };

      const onTransitionEnd = (event: TransitionEvent): void => {
        if (event.target === el && event.propertyName === 'height') {
          cleanup();
        }
      };

      activeAccordionCleanup.set(el, cleanup);
      el.addEventListener('transitionend', onTransitionEnd);
      fallbackTimer = window.setTimeout(cleanup, duration + delay + 90);

      requestAnimationFrame(() => {
        if (finished) return;
        el.style.transition = [
          `height ${duration}ms ${CALM_EASE} ${delay}ms`,
          `padding-top ${duration}ms ${CALM_EASE} ${delay}ms`,
          `padding-bottom ${duration}ms ${CALM_EASE} ${delay}ms`,
        ].join(', ');
        el.style.height = `${afterHeight}px`;
        el.style.paddingTop = afterPadTop;
        el.style.paddingBottom = afterPadBottom;

        if (isCollapsing && exitingBodyClone) {
          exitingBodyClone.style.transition = `opacity 140ms ease ${delay}ms`;
          exitingBodyClone.style.opacity = '0';
        }

        if (enterBody) {
          enterBody.style.transition = `opacity 220ms ease ${delay + 40}ms, transform 260ms ${CALM_EASE} ${delay}ms`;
          enterBody.style.opacity = '1';
          enterBody.style.transform = 'translateY(0)';
        }
      });
    }
  } finally {
    // Release parent minHeight now that each toggled element holds its beforeHeight
    for (const lock of parentLocks) {
      lock.parent.style.minHeight = lock.prevMinHeight;
    }
  }
}
