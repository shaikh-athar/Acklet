// packages/tool-shell/src/services/toast.service.ts
import { computed, effect, Injectable, OnDestroy, signal, untracked } from '@angular/core';

export type ToolToastType = 'info' | 'success' | 'warning' | 'error';

export const TOAST_DURATION_MS = 5000;
export const TOAST_EXIT_MS = 240;
export const TOAST_Z_INDEX = 1_100_000;
export const TOAST_TRAY_COLLAPSED_LIMIT = 3;

export interface ToastAction {
  label: string;
  onAction: () => void;
}

export interface ToastItem {
  id: string;
  type: ToolToastType;
  message: string;
  title?: string;
  durationMs: number;
  leaving?: boolean;
  action?: ToastAction;
}

export interface ToastShowOptions {
  title?: string;
  durationMs?: number;
  action?: ToastAction;
}

interface ActiveToastTimer {
  timeoutId?: ReturnType<typeof setTimeout>;
  remainingMs: number;
  startedAt: number;
  paused: boolean;
}

@Injectable({ providedIn: 'root' })
export class ToastService implements OnDestroy {
  private readonly timers = new Map<string, ActiveToastTimer>();
  private readonly exitTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private nextSeq = 0;

  readonly toasts = signal<ToastItem[]>([]);
  readonly trayExpanded = signal<boolean>(false);

  readonly visibleToasts = computed(() => {
    const list = this.toasts();
    if (this.trayExpanded() || list.length <= TOAST_TRAY_COLLAPSED_LIMIT) {
      return list;
    }
    return list.slice(-TOAST_TRAY_COLLAPSED_LIMIT);
  });

  readonly hiddenCount = computed(() => {
    const list = this.toasts();
    if (this.trayExpanded() || list.length <= TOAST_TRAY_COLLAPSED_LIMIT) {
      return 0;
    }
    return list.length - TOAST_TRAY_COLLAPSED_LIMIT;
  });

  show(type: ToolToastType, message: string, options?: ToastShowOptions): string {
    const clean = (message ?? '').trim();
    if (!clean) return '';

    const durationMs = options?.durationMs ?? TOAST_DURATION_MS;
    const id = `ts-toast-${++this.nextSeq}-${Date.now()}`;
    const item: ToastItem = {
      id,
      type,
      message: clean,
      title: options?.title?.trim() || undefined,
      durationMs,
      leaving: false,
      action: options?.action,
    };

    this.toasts.update((list) => [...list, item]);

    if (durationMs > 0) {
      const exitDelay = durationMs > TOAST_EXIT_MS ? durationMs - TOAST_EXIT_MS : 0;
      const timerEntry: ActiveToastTimer = {
        remainingMs: exitDelay,
        startedAt: Date.now(),
        paused: false,
      };
      this.timers.set(id, timerEntry);
      this.scheduleAutoDismiss(id, timerEntry);
    }

    return id;
  }

  pause(id: string): void {
    if (this.exitTimers.has(id)) return;
    const entry = this.timers.get(id);
    if (!entry || entry.paused) return;

    if (entry.timeoutId !== undefined) {
      clearTimeout(entry.timeoutId);
      entry.timeoutId = undefined;
    }
    const elapsed = Math.max(0, Date.now() - entry.startedAt);
    entry.remainingMs = Math.max(300, entry.remainingMs - elapsed);
    entry.paused = true;
  }

  resume(id: string): void {
    if (this.exitTimers.has(id)) return;
    const entry = this.timers.get(id);
    if (!entry || !entry.paused) return;

    entry.paused = false;
    this.scheduleAutoDismiss(id, entry);
  }

  private scheduleAutoDismiss(id: string, entry: ActiveToastTimer): void {
    entry.startedAt = Date.now();
    entry.timeoutId = setTimeout(() => {
      entry.timeoutId = undefined;
      this.timers.delete(id);
      this.dismiss(id);
    }, entry.remainingMs);
  }

  info(message: string, title?: string, options?: Omit<ToastShowOptions, 'title'>): string {
    return this.show('info', message, { ...options, title });
  }

  success(message: string, title?: string, options?: Omit<ToastShowOptions, 'title'>): string {
    return this.show('success', message, { ...options, title });
  }

  warning(message: string, title?: string, options?: Omit<ToastShowOptions, 'title'>): string {
    return this.show('warning', message, { ...options, title });
  }

  error(message: string, title?: string, options?: Omit<ToastShowOptions, 'title'>): string {
    return this.show('error', message, { ...options, title });
  }

  toggleTrayExpanded(): void {
    this.trayExpanded.update((v) => !v);
  }

  dismiss(id: string): void {
    const autoTimer = this.timers.get(id);
    if (autoTimer) {
      if (autoTimer.timeoutId !== undefined) {
        clearTimeout(autoTimer.timeoutId);
      }
      this.timers.delete(id);
    }
    if (this.exitTimers.has(id)) {
      return;
    }

    const exists = this.toasts().some((t) => t.id === id);
    if (!exists) return;

    this.toasts.update((list) =>
      list.map((t) => (t.id === id ? { ...t, leaving: true } : t))
    );

    const exitTimer = setTimeout(() => {
      this.exitTimers.delete(id);
      this.removeImmediate(id);
    }, TOAST_EXIT_MS);
    this.exitTimers.set(id, exitTimer);
  }

  clearAll(): void {
    for (const timer of this.timers.values()) {
      if (timer.timeoutId !== undefined) {
        clearTimeout(timer.timeoutId);
      }
    }
    this.timers.clear();

    const current = this.toasts();
    if (current.length === 0) {
      this.trayExpanded.set(false);
      return;
    }

    for (const item of current) {
      if (!this.exitTimers.has(item.id)) {
        const exitTimer = setTimeout(() => {
          this.exitTimers.delete(item.id);
          this.removeImmediate(item.id);
        }, TOAST_EXIT_MS);
        this.exitTimers.set(item.id, exitTimer);
      }
    }

    this.toasts.update((list) => list.map((t) => ({ ...t, leaving: true })));
    this.trayExpanded.set(false);
  }

  clearAllImmediate(): void {
    for (const timer of this.timers.values()) {
      if (timer.timeoutId !== undefined) {
        clearTimeout(timer.timeoutId);
      }
    }
    for (const timer of this.exitTimers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.exitTimers.clear();
    this.toasts.set([]);
    this.trayExpanded.set(false);
  }

  private removeImmediate(id: string): void {
    this.toasts.update((list) => {
      const next = list.filter((t) => t.id !== id);
      if (next.length <= TOAST_TRAY_COLLAPSED_LIMIT && this.trayExpanded()) {
        this.trayExpanded.set(false);
      }
      return next;
    });
  }

  ngOnDestroy(): void {
    this.clearAllImmediate();
  }
}

/**
 * Mirrors transitions of a reactive notice/error signal into ToastContainerComponent.
 * No-ops gracefully in minimal unit-test injectors without an Angular effect scheduler.
 */
export function bindToastSignal<T>(
  source: () => T | null | undefined,
  onEmit: (value: T) => void
): void {
  try {
    let prev: T | null | undefined = null;
    effect(() => {
      const value = source();
      if (value && value !== prev) {
        untracked(() => onEmit(value));
      }
      prev = value;
    });
  } catch {
    // Minimal test injectors omit ChangeDetectionScheduler; overlay toasts are skipped.
  }
}
