// src/app/shared/components/toast/toast.ts
import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService } from '../../../core/services/toast.service';

@Component({
  selector: 'app-toast',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="toast-container" aria-live="polite" aria-atomic="true">
      @for (toast of toastSvc.toasts(); track toast.id) {
        <div class="toast-item" [class]="'toast-' + toast.type" role="status">
          <div class="toast-icon-wrap" aria-hidden="true">
            @if (toast.type === 'error') {
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
            } @else if (toast.type === 'warning') {
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/>
                <line x1="12" y1="9" x2="12" y2="13"/>
                <line x1="12" y1="17" x2="12.01" y2="17"/>
              </svg>
            } @else if (toast.type === 'info') {
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="16" x2="12" y2="12"/>
                <line x1="12" y1="8" x2="12.01" y2="8"/>
              </svg>
            } @else {
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20 6 9 17l-5-5"/>
              </svg>
            }
          </div>
          <div class="toast-body">
            <div class="toast-title">{{ toast.title }}</div>
            @if (toast.message) {
              <div class="toast-msg">{{ toast.message }}</div>
            }
          </div>
          <button type="button" class="toast-close" (click)="toastSvc.remove(toast.id)" aria-label="Close notification">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
              <path d="M18 6 6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    @keyframes toastEnter {
      from {
        opacity: 0;
        transform: translateY(10px) scale(0.96);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .toast-container {
      position: fixed;
      bottom: 1.5rem;
      right: 1.5rem;
      z-index: 99999;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 0.625rem;
      pointer-events: none;
      max-width: min(400px, calc(100vw - 2rem));
    }
    .toast-item {
      pointer-events: auto;
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.8125rem 0.875rem;
      border-radius: 14px;
      min-width: 280px;
      max-width: 400px;
      background: var(--color-surface-900, #ffffff);
      border: 1px solid var(--border-soft, rgba(24, 24, 27, 0.1));
      box-shadow: 0 14px 34px rgba(0, 0, 0, 0.12), 0 2px 8px rgba(0, 0, 0, 0.05);
      animation: toastEnter 260ms cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }

    .toast-icon-wrap {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 9px;
      flex-shrink: 0;
      background: rgba(24, 24, 27, 0.06);
      color: var(--color-neutral-50, #18181b);
    }

    .toast-success .toast-icon-wrap { background: rgba(16, 185, 129, 0.12); color: #059669; }
    .toast-error { border-color: rgba(220, 38, 38, 0.28); }
    .toast-error .toast-icon-wrap { background: rgba(220, 38, 38, 0.12); color: #dc2626; }
    .toast-warning { border-color: rgba(245, 158, 11, 0.32); }
    .toast-warning .toast-icon-wrap { background: rgba(245, 158, 11, 0.14); color: #d97706; }
    .toast-info .toast-icon-wrap { background: rgba(59, 130, 246, 0.12); color: #2563eb; }

    html[data-theme="dark"] .toast-item {
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.62), 0 2px 8px rgba(0, 0, 0, 0.35);
    }
    html[data-theme="dark"] .toast-success .toast-icon-wrap { background: rgba(16, 185, 129, 0.16); color: #34d399; }
    html[data-theme="dark"] .toast-error { border-color: rgba(239, 68, 68, 0.35); }
    html[data-theme="dark"] .toast-error .toast-icon-wrap { background: rgba(239, 68, 68, 0.18); color: #f87171; }
    html[data-theme="dark"] .toast-warning .toast-icon-wrap { background: rgba(245, 158, 11, 0.18); color: #fbbf24; }
    html[data-theme="dark"] .toast-info .toast-icon-wrap { background: rgba(59, 130, 246, 0.18); color: #60a5fa; }

    .toast-body { flex: 1; min-width: 0; padding-top: 1px; }

    .toast-title {
      font-size: 0.8125rem;
      font-weight: 600;
      color: var(--color-neutral-50, #09090b);
      line-height: 1.35;
    }

    .toast-msg {
      font-size: 0.75rem;
      color: var(--color-neutral-400, #52525b);
      margin-top: 2px;
      line-height: 1.45;
      word-break: break-word;
    }

    .toast-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      background: none;
      border: none;
      color: var(--color-neutral-400, #71717a);
      cursor: pointer;
      padding: 0;
      border-radius: 7px;
      transition: color 150ms ease, background-color 150ms ease;
      flex-shrink: 0;
    }
    .toast-close:hover {
      color: var(--color-neutral-50, #09090b);
      background: rgba(0, 0, 0, 0.06);
    }
    html[data-theme="dark"] .toast-close:hover {
      background: rgba(255, 255, 255, 0.1);
    }
  `],
})
export class ToastComponent {
  readonly toastSvc = inject(ToastService);
}
