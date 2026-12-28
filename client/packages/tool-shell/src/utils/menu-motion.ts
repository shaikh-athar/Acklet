import { computed, signal, type Signal } from '@angular/core';

export interface AnimatedDisclosure {
  readonly open: Signal<boolean>;
  readonly closing: Signal<boolean>;
  readonly rendered: Signal<boolean>;
  show(): void;
  close(): void;
  toggle(): void;
  setOpen(next: boolean): void;
  destroy(): void;
}

/** Check user's reduced-motion preference safely in browser & SSR environments. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Coordinates signal-driven open and close animations for dropdown/popover menus.
 * Keeps `rendered()` true briefly while `closing()` is true so exit CSS animations play cleanly.
 */
export function createAnimatedDisclosure(closeDurationMs = 170): AnimatedDisclosure {
  const _open = signal<boolean>(false);
  const _closing = signal<boolean>(false);
  const _rendered = computed<boolean>(() => _open() || _closing());
  let closeTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = (): void => {
    if (closeTimer !== null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  };

  const show = (): void => {
    clearTimer();
    _closing.set(false);
    _open.set(true);
  };

  const close = (): void => {
    if (!_open()) {
      return;
    }
    clearTimer();
    _open.set(false);
    const delay = prefersReducedMotion() ? Math.min(80, closeDurationMs) : closeDurationMs;
    if (delay <= 0 || typeof setTimeout !== 'function') {
      _closing.set(false);
      return;
    }
    _closing.set(true);
    closeTimer = setTimeout(() => {
      closeTimer = null;
      _closing.set(false);
    }, delay);
  };

  const toggle = (): void => {
    if (_open()) {
      close();
    } else {
      show();
    }
  };

  const setOpen = (next: boolean): void => {
    if (next) {
      show();
    } else {
      close();
    }
  };

  const destroy = (): void => {
    clearTimer();
    _closing.set(false);
  };

  return {
    open: _open.asReadonly(),
    closing: _closing.asReadonly(),
    rendered: _rendered,
    show,
    close,
    toggle,
    setOpen,
    destroy
  };
}
