// src/app/core/services/toast.service.ts

import { Injectable, signal } from '@angular/core';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration: number;
}

interface PortalToastTimer {
  timeoutId?: ReturnType<typeof setTimeout>;
  remainingMs: number;
  startedAt: number;
  paused: boolean;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private readonly timers = new Map<string, PortalToastTimer>();

  show(type: ToastType, title: string, message?: string, duration = 4000): void {
    const id = crypto.randomUUID();
    const toast: Toast = { id, type, title, message, duration };
    this.toasts.update(t => [...t, toast]);
    if (duration > 0) {
      const entry: PortalToastTimer = {
        remainingMs: duration,
        startedAt: Date.now(),
        paused: false,
      };
      this.timers.set(id, entry);
      this.scheduleRemove(id, entry);
    }
  }

  pause(id: string): void {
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
    const entry = this.timers.get(id);
    if (!entry || !entry.paused) return;
    entry.paused = false;
    this.scheduleRemove(id, entry);
  }

  private scheduleRemove(id: string, entry: PortalToastTimer): void {
    entry.startedAt = Date.now();
    entry.timeoutId = setTimeout(() => {
      this.timers.delete(id);
      this.remove(id);
    }, entry.remainingMs);
  }

  success(title: string, message?: string): void { this.show('success', title, message); }
  error(title: string, message?: string): void { this.show('error', title, message); }
  warning(title: string, message?: string): void { this.show('warning', title, message); }
  info(title: string, message?: string): void { this.show('info', title, message); }

  remove(id: string): void {
    const entry = this.timers.get(id);
    if (entry?.timeoutId !== undefined) {
      clearTimeout(entry.timeoutId);
    }
    this.timers.delete(id);
    this.toasts.update(t => t.filter(toast => toast.id !== id));
  }
}
