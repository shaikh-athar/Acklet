// apps/tool-pdf/src/core/pdf-drag-reorder.ts
export interface PointerDragStartParams {
  event: PointerEvent;
  index: number;
  container: HTMLElement | null | undefined;
  overlayHost: HTMLElement | null | undefined;
  itemSelector: string;
  keyAttribute: string;
  scrollContainer?: HTMLElement | null;
  tiltDegrees?: number;
  touchHoldDelayMs?: number;
  /**
   * Must update state AND synchronously flush DOM (e.g., via ChangeDetectorRef.detectChanges())
   * so FLIP after-rects can be measured before browser paint with zero flash.
   */
  onMove: (fromIndex: number, toIndex: number) => void;
  onActiveIndexChange: (index: number | null) => void;
  onSettled?: (finalKey: string | null, finalIndex: number) => void;
}

const DRAG_ACTIVATION_THRESHOLD_PX = 5;
const SWAP_COOLDOWN_MS = 140;

/**
 * Tactile 60fps Pointer + WAAPI FLIP drag-and-drop controller for 2D grids and 1D lists.
 * - Uses Web Animations API (`element.animate`) for jitter-free sibling shifting
 * - Cancels active animations before reading layout rects to prevent mid-flight drift
 * - Probes fixed containing-block offset so `backdrop-filter` / `transform` ancestors never misalign the floating card
 * - Uses untransformed slot boxes + cooldown hysteresis to eliminate adjacent-slot ping-pong
 */
export class PdfPointerDragSession {
  private active = false;
  private hasActivatedThreshold = false;
  private activeIndex = -1;
  private activeKey: string | null = null;
  private startX = 0;
  private startY = 0;
  private lastX = 0;
  private lastY = 0;
  private originViewportRect: DOMRect | null = null;
  private fixedContainerOffset = { left: 0, top: 0 };
  private slotViewportRects: DOMRect[] = [];
  private lastSwapTimestamp = 0;
  private lastSwapPointer = { x: 0, y: 0 };
  private floatingClone: HTMLElement | null = null;
  private moveRafId: number | null = null;
  private settleAnim: Animation | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private activeFlipAnims: Animation[] = [];
  private params: PointerDragStartParams | null = null;
  private touchHoldTimer: ReturnType<typeof setTimeout> | null = null;
  private awaitingTouchHold = false;

  private readonly boundMove = (ev: PointerEvent) => this.handlePointerMove(ev);
  private readonly boundUp = (ev: PointerEvent) => this.handlePointerUp(ev);

  start(params: PointerDragStartParams): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (params.event.button !== 0 && params.event.pointerType === 'mouse') return;

    this.destroy();

    const container = params.container;
    if (!container) return;

    const items = Array.from(container.querySelectorAll<HTMLElement>(params.itemSelector));
    const sourceEl = items[params.index];
    if (!sourceEl) return;

    const holdDelay =
      params.event.pointerType === 'touch' ? (params.touchHoldDelayMs ?? 0) : 0;

    if (holdDelay <= 0) {
      params.event.preventDefault();
    }
    params.event.stopPropagation();

    this.params = params;
    this.active = true;
    this.awaitingTouchHold = holdDelay > 0;
    this.hasActivatedThreshold = false;
    this.activeIndex = params.index;
    this.activeKey = sourceEl.getAttribute(params.keyAttribute);
    this.startX = params.event.clientX;
    this.startY = params.event.clientY;
    this.lastX = params.event.clientX;
    this.lastY = params.event.clientY;
    this.originViewportRect = sourceEl.getBoundingClientRect();

    if (holdDelay > 0) {
      this.touchHoldTimer = setTimeout(() => {
        this.touchHoldTimer = null;
        if (!this.active || !this.awaitingTouchHold) return;
        this.awaitingTouchHold = false;
        this.activateFloatingDrag();
      }, holdDelay);
    }

    window.addEventListener('pointermove', this.boundMove, { passive: false });
    window.addEventListener('pointerup', this.boundUp);
    window.addEventListener('pointercancel', this.boundUp);
  }

  private measureFixedContainingOffset(host: HTMLElement): { left: number; top: number } {
    const probe = document.createElement('div');
    probe.style.position = 'fixed';
    probe.style.left = '0px';
    probe.style.top = '0px';
    probe.style.width = '0px';
    probe.style.height = '0px';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    host.appendChild(probe);
    const r = probe.getBoundingClientRect();
    probe.remove();
    return { left: r.left, top: r.top };
  }

  private snapshotCleanSlotRects(): DOMRect[] {
    const container = this.params?.container;
    if (!container || !this.params) return [];

    // Cancel running FLIP animations momentarily or measure clean non-animated boxes
    const items = Array.from(container.querySelectorAll<HTMLElement>(this.params.itemSelector));
    this.cancelFlipAnims();
    return items.map(el => el.getBoundingClientRect());
  }

  private activateFloatingDrag(): void {
    const params = this.params;
    const container = params?.container;
    const overlayHost = params?.overlayHost ?? container;
    if (!params || !container || !overlayHost || !this.originViewportRect) return;

    const items = Array.from(container.querySelectorAll<HTMLElement>(params.itemSelector));
    const sourceEl = items[this.activeIndex];
    if (!sourceEl) return;

    this.slotViewportRects = this.snapshotCleanSlotRects();
    this.fixedContainerOffset = this.measureFixedContainingOffset(overlayHost);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const clone = sourceEl.cloneNode(true) as HTMLElement;
    clone.classList.remove('is-drag-placeholder', 'is-dragging', 'is-just-dropped');
    clone.classList.add('pdf-drag-floating-clone');
    clone.setAttribute('aria-hidden', 'true');
    clone.style.position = 'fixed';
    clone.style.left = `${this.originViewportRect.left - this.fixedContainerOffset.left}px`;
    clone.style.top = `${this.originViewportRect.top - this.fixedContainerOffset.top}px`;
    clone.style.width = `${this.originViewportRect.width}px`;
    clone.style.height = `${this.originViewportRect.height}px`;
    clone.style.margin = '0';
    clone.style.zIndex = '2600';
    clone.style.pointerEvents = 'none';
    clone.style.willChange = 'transform';
    clone.style.transition = 'none';

    overlayHost.appendChild(clone);
    this.floatingClone = clone;
    this.hasActivatedThreshold = true;
    params.onActiveIndexChange(this.activeIndex);
    this.updateFloatingTransform();

    if (!prefersReduced && typeof clone.animate === 'function') {
      const tilt = params.tiltDegrees ?? 1.2;
      const dx = this.lastX - this.startX;
      const dy = this.lastY - this.startY;
      clone.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1) rotate(0deg)` },
          { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1.04) rotate(${tilt}deg)` }
        ],
        { duration: 120, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }
  }

  private handlePointerMove(event: PointerEvent): void {
    if (!this.active || !this.params) return;

    this.lastX = event.clientX;
    this.lastY = event.clientY;

    const dx = this.lastX - this.startX;
    const dy = this.lastY - this.startY;

    if (this.awaitingTouchHold) {
      if (Math.hypot(dx, dy) > 8) {
        // User scrolled/moved before long-press hold completed; cancel drag cleanly
        this.destroy();
      }
      return;
    }

    if (!this.hasActivatedThreshold) {
      if (Math.hypot(dx, dy) < DRAG_ACTIVATION_THRESHOLD_PX) return;
      this.activateFloatingDrag();
    }

    event.preventDefault();
    this.updateFloatingTransform();

    if (this.moveRafId === null && typeof requestAnimationFrame === 'function') {
      this.moveRafId = requestAnimationFrame(() => {
        this.moveRafId = null;
        if (!this.active) return;
        this.autoScrollIfNeeded();
        this.checkAndSwapTarget(this.lastX, this.lastY);
      });
    }
  }

  private updateFloatingTransform(): void {
    if (!this.floatingClone || !this.params) return;
    const dx = this.lastX - this.startX;
    const dy = this.lastY - this.startY;
    const tilt = this.params.tiltDegrees ?? 1.2;
    this.floatingClone.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.04) rotate(${tilt}deg)`;
  }

  private autoScrollIfNeeded(): void {
    const scroller = this.params?.scrollContainer ?? this.params?.container;
    if (!scroller || !this.params?.container) return;
    const rect = scroller.getBoundingClientRect();
    const edgeThreshold = 42;
    const step = 12;

    const prevScrollTop = scroller.scrollTop;
    if (this.lastY < rect.top + edgeThreshold && scroller.scrollTop > 0) {
      scroller.scrollTop -= step;
    } else if (
      this.lastY > rect.bottom - edgeThreshold &&
      scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight
    ) {
      scroller.scrollTop += step;
    }
    const deltaScroll = scroller.scrollTop - prevScrollTop;
    if (deltaScroll !== 0 && this.slotViewportRects.length > 0) {
      this.slotViewportRects = this.slotViewportRects.map(
        r => new DOMRect(r.left, r.top - deltaScroll, r.width, r.height)
      );
    }
  }

  private checkAndSwapTarget(clientX: number, clientY: number): void {
    const params = this.params;
    const container = params?.container;
    if (!params || !container || this.slotViewportRects.length <= 1) return;

    const now = performance.now();
    if (
      now - this.lastSwapTimestamp < SWAP_COOLDOWN_MS &&
      Math.hypot(clientX - this.lastSwapPointer.x, clientY - this.lastSwapPointer.y) < 18
    ) {
      return;
    }

    // Hit-test against resting grid/list slots cleanly (unaffected by running FLIP animations!)
    let hitIndex = -1;
    for (let i = 0; i < this.slotViewportRects.length; i++) {
      if (i === this.activeIndex) continue;
      const r = this.slotViewportRects[i];
      // Require pointer reasonably inside slot body to avoid edge oscillation
      const padX = Math.min(18, r.width * 0.18);
      const padY = Math.min(14, r.height * 0.18);
      if (
        clientX >= r.left + padX &&
        clientX <= r.right - padX &&
        clientY >= r.top + padY &&
        clientY <= r.bottom - padY
      ) {
        hitIndex = i;
        break;
      }
    }

    if (hitIndex === -1 || hitIndex === this.activeIndex) return;

    // 1. Cancel any running WAAPI animations BEFORE measuring clean layout BEFORE rects
    this.cancelFlipAnims();
    const beforeItems = Array.from(container.querySelectorAll<HTMLElement>(params.itemSelector));
    const beforeRects = new Map<string, DOMRect>();
    for (const el of beforeItems) {
      const k = el.getAttribute(params.keyAttribute);
      if (k) beforeRects.set(k, el.getBoundingClientRect());
    }

    // 2. Mutate array & synchronously flush Angular DOM in the SAME JS frame (zero flash!)
    const fromIndex = this.activeIndex;
    this.activeIndex = hitIndex;
    this.lastSwapTimestamp = now;
    this.lastSwapPointer = { x: clientX, y: clientY };
    params.onActiveIndexChange(hitIndex);
    params.onMove(fromIndex, hitIndex);

    // 3. Re-measure clean AFTER rects immediately in the same frame & play GPU WAAPI FLIP
    this.playFlipWaapi(container, params.itemSelector, params.keyAttribute, beforeRects);
  }

  private playFlipWaapi(
    container: HTMLElement,
    itemSelector: string,
    keyAttribute: string,
    beforeRects: Map<string, DOMRect>
  ): void {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const afterItems = Array.from(container.querySelectorAll<HTMLElement>(itemSelector));
    // Refresh resting slot boxes cleanly from actual layout rects
    this.slotViewportRects = afterItems.map(el => el.getBoundingClientRect());

    for (let i = 0; i < afterItems.length; i++) {
      const el = afterItems[i];
      const key = el.getAttribute(keyAttribute);
      if (!key || key === this.activeKey) continue;
      const before = beforeRects.get(key);
      const after = this.slotViewportRects[i];
      if (!before || !after) continue;

      const dx = before.left - after.left;
      const dy = before.top - after.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;

      if (typeof el.animate === 'function') {
        const anim = el.animate(
          [
            { transform: `translate3d(${dx}px, ${dy}px, 0)` },
            { transform: 'translate3d(0, 0, 0)' }
          ],
          {
            duration: 210,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            composite: 'replace'
          }
        );
        this.activeFlipAnims.push(anim);
      }
    }
  }

  private cancelFlipAnims(): void {
    for (const anim of this.activeFlipAnims) {
      try {
        anim.cancel();
      } catch {
        // ignore finished anims
      }
    }
    this.activeFlipAnims = [];
  }

  private handlePointerUp(_event: PointerEvent): void {
    this.detachListeners();
    if (!this.active || !this.params) {
      this.active = false;
      return;
    }

    const params = this.params;
    const finalIndex = this.activeIndex;
    const finalKey = this.activeKey;
    const clone = this.floatingClone;
    const wasDragging = this.hasActivatedThreshold;
    const originRect = this.originViewportRect;

    this.active = false;
    this.hasActivatedThreshold = false;

    if (this.moveRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.moveRafId);
      this.moveRafId = null;
    }

    if (!wasDragging || !clone || !params.container || !originRect) {
      this.cleanupVisuals();
      params.onActiveIndexChange(null);
      return;
    }

    const items = Array.from(params.container.querySelectorAll<HTMLElement>(params.itemSelector));
    const destEl = items[finalIndex];
    const destRect = destEl?.getBoundingClientRect();
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!destRect || prefersReduced || typeof clone.animate !== 'function') {
      this.cleanupVisuals();
      params.onActiveIndexChange(null);
      params.onSettled?.(finalKey, finalIndex);
      return;
    }

    const currentDx = this.lastX - this.startX;
    const currentDy = this.lastY - this.startY;
    const destDx = destRect.left - originRect.left;
    const destDy = destRect.top - originRect.top;
    const tilt = params.tiltDegrees ?? 1.2;

    this.settleAnim = clone.animate(
      [
        {
          transform: `translate3d(${currentDx}px, ${currentDy}px, 0) scale(1.04) rotate(${tilt}deg)`
        },
        {
          transform: `translate3d(${destDx}px, ${destDy}px, 0) scale(1) rotate(0deg)`
        }
      ],
      {
        duration: 170,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards'
      }
    );

    const finishDrop = () => {
      this.settleTimer = null;
      this.cleanupVisuals();
      params.onActiveIndexChange(null);
      params.onSettled?.(finalKey, finalIndex);
    };

    this.settleAnim.onfinish = finishDrop;
    this.settleTimer = setTimeout(finishDrop, 195);
  }

  private detachListeners(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this.boundMove);
      window.removeEventListener('pointerup', this.boundUp);
      window.removeEventListener('pointercancel', this.boundUp);
    }
  }

  private cleanupVisuals(): void {
    if (this.moveRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.moveRafId);
      this.moveRafId = null;
    }
    this.cancelFlipAnims();
    if (this.settleAnim) {
      try {
        this.settleAnim.cancel();
      } catch {
        // ignore
      }
      this.settleAnim = null;
    }
    if (this.floatingClone) {
      this.floatingClone.remove();
      this.floatingClone = null;
    }
    this.originViewportRect = null;
    this.slotViewportRects = [];
    this.activeIndex = -1;
    this.activeKey = null;
    this.params = null;
  }

  destroy(): void {
    this.detachListeners();
    if (this.touchHoldTimer) {
      clearTimeout(this.touchHoldTimer);
      this.touchHoldTimer = null;
    }
    this.awaitingTouchHold = false;
    if (this.settleTimer) {
      clearTimeout(this.settleTimer);
      this.settleTimer = null;
    }
    this.active = false;
    this.hasActivatedThreshold = false;
    this.cleanupVisuals();
  }
}
