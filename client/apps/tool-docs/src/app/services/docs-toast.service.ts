// client/apps/tool-docs/src/app/services/docs-toast.service.ts

import { Injectable, signal } from '@angular/core';

export type DocsToastType = 'success' | 'info' | 'warning' | 'error';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface ToastMessage {
  id: string;
  title?: string;
  message: string;
  type?: DocsToastType;
  action?: ToastAction;
}

export function formatDocsErrorMessage(err: unknown, fallback: string): string {
  const e = err as { status?: number; message?: string; error?: { message?: string } | Error } | null;
  if (e?.status === 0) {
    return 'Cannot reach the server. Make sure the local app (:4200) and API (:8080) are running.';
  }
  const innerMsg =
    (e?.error && typeof e.error === 'object' && 'message' in e.error && typeof e.error.message === 'string'
      ? e.error.message
      : '') ||
    (typeof e?.message === 'string' ? e.message : '');
  if (/failed to fetch|networkerror|err_connection_refused/i.test(innerMsg)) {
    return 'Cannot reach the server. Make sure the local app (:4200) and API (:8080) are running.';
  }
  return innerMsg.trim() || fallback;
}

@Injectable({
  providedIn: 'root'
})
export class DocsToastService {
  readonly toasts = signal<ToastMessage[]>([]);

  show(
    message: string,
    type: DocsToastType = 'success',
    durationMs = 3200,
    action?: ToastAction,
    title?: string
  ): void {
    const cleanMsg = message.trim();
    const existing = this.toasts().find(
      t => t.message === cleanMsg && (t.title || '') === (title || '') && t.type === type
    );
    if (existing) {
      this.dismiss(existing.id);
    }

    const id = Math.random().toString(36).substring(2, 9);
    const toast: ToastMessage = { id, title, message: cleanMsg, type, action };
    this.toasts.update(list => [...list.slice(-3), toast]);

    setTimeout(() => {
      this.dismiss(id);
    }, durationMs);
  }

  showWithAction(
    message: string,
    action: ToastAction,
    durationMs = 6000,
    type: DocsToastType = 'info'
  ): void {
    this.show(message, type, durationMs, action);
  }

  success(title: string, message?: string): void {
    if (message?.trim()) {
      this.show(message, 'success', 3200, undefined, title);
    } else {
      this.show(title, 'success', 3200);
    }
  }

  error(title: string, message?: string): void {
    if (message?.trim()) {
      this.show(message, 'error', 4800, undefined, title);
    } else {
      this.show(title, 'error', 4800);
    }
  }

  warning(title: string, message?: string): void {
    if (message?.trim()) {
      this.show(message, 'warning', 4000, undefined, title);
    } else {
      this.show(title, 'warning', 4000);
    }
  }

  info(title: string, message?: string): void {
    if (message?.trim()) {
      this.show(message, 'info', 3400, undefined, title);
    } else {
      this.show(title, 'info', 3400);
    }
  }

  dismiss(id: string): void {
    this.toasts.update(list => list.filter(t => t.id !== id));
  }
}
