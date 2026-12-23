// packages/tool-shell/src/components/primitive/ts-toast.component.ts
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoPipe } from '@jsverse/transloco';
import { TOAST_Z_INDEX, ToastItem, ToastService } from '../../services/toast.service';
import { TsIconComponent } from '../icon/ts-icon.component';

@Component({
  selector: 'ts-toast-container',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ts-toast-stack"
      [class.has-tray-bar]="toastService.toasts().length > 1"
      [style.z-index]="toastZIndex"
      aria-live="polite"
      aria-atomic="false"
    >
      @if (toastService.toasts().length > 1) {
        <div class="ts-toast-tray-bar">
          <span class="ts-tray-badge font-mono">
            {{ toastService.toasts().length }}
          </span>
          @if (toastService.hiddenCount() > 0 || toastService.trayExpanded()) {
            <button
              type="button"
              class="ts-tray-btn"
              (click)="toastService.toggleTrayExpanded()"
            >
              <ts-icon [name]="toastService.trayExpanded() ? 'chevron-down' : 'chevron-up'" [size]="12" />
              <span>{{ toastService.trayExpanded() ? ('shell.tsToast.showLess' | transloco) : ('+' + toastService.hiddenCount()) }}</span>
            </button>
          }
          <button
            type="button"
            class="ts-tray-btn is-clear"
            (click)="toastService.clearAll()"
            [attr.aria-label]="'shell.tsToast.clearAll' | transloco"
          >
            <ts-icon name="broom-sparkles" [size]="12" />
            <span>{{ 'shell.tsToast.clearAll' | transloco }}</span>
          </button>
        </div>
      }

      <div class="ts-toast-list" [class.is-scrollable]="toastService.trayExpanded()">
        @for (t of toastService.visibleToasts(); track t.id) {
          <div
            class="ts-toast-item"
            [class]="'ts-toast-item type-' + t.type"
            [class.is-leaving]="t.leaving"
            [attr.role]="t.type === 'error' ? 'alert' : 'status'"
          >
            <div class="ts-toast-icon" aria-hidden="true">
              @if (t.type === 'success') {
                <ts-icon name="check" [size]="14" />
              } @else if (t.type === 'error') {
                <ts-icon name="circle-alert" [size]="14" />
              } @else if (t.type === 'warning') {
                <ts-icon name="alert-triangle" [size]="14" />
              } @else {
                <ts-icon name="info" [size]="14" />
              }
            </div>

            <div class="ts-toast-body">
              @if (t.title) {
                <span class="ts-toast-title">{{ t.title }}</span>
              }
              <span class="ts-toast-msg">{{ t.message }}</span>
            </div>

            @if (t.action; as act) {
              <button
                type="button"
                class="ts-toast-action"
                (click)="runAction(t)"
              >
                {{ act.label }}
              </button>
            }

            <button
              type="button"
              class="ts-toast-close"
              (click)="toastService.dismiss(t.id)"
              [attr.aria-label]="'shell.tsToast.closeNotificationAria' | transloco"
            >
              <ts-icon name="x" [size]="13" />
            </button>

            @if (t.durationMs > 0 && !t.leaving) {
              <span
                class="ts-toast-timer-bar"
                [style.animation-duration.ms]="t.durationMs"
                aria-hidden="true"
              ></span>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .ts-toast-stack {
      position: fixed;
      bottom: max(20px, env(safe-area-inset-bottom, 20px));
      right: 20px;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 8px;
      pointer-events: none;
      max-width: min(392px, calc(100vw - 32px));
      width: auto;
      box-sizing: border-box;
    }

    :host-context([dir="rtl"]) .ts-toast-stack {
      right: auto;
      left: 20px;
      align-items: flex-start;
    }

    .ts-toast-tray-bar {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 6px 4px 8px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--ts-surface-raised, #ffffff) 92%, transparent);
      -webkit-backdrop-filter: blur(12px);
      backdrop-filter: blur(12px);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.12));
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
      animation: tsTrayBarIn 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    :host-context([data-theme="dark"]) .ts-toast-tray-bar,
    [data-theme="dark"] .ts-toast-tray-bar {
      background: color-mix(in srgb, var(--ts-surface-raised, #18181b) 90%, transparent);
      border-color: rgba(255, 255, 255, 0.14);
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.44);
    }

    .ts-tray-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 20px;
      height: 20px;
      padding: 0 6px;
      border-radius: 999px;
      background: var(--accent-soft, rgba(37, 99, 235, 0.14));
      color: var(--accent, #2563eb);
      font-size: 11px;
      font-weight: 700;
    }

    .ts-tray-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      border: none;
      border-radius: 999px;
      background: transparent;
      color: var(--text-2, #475569);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .ts-tray-btn:hover {
      background: var(--surface-hover, rgba(148, 163, 184, 0.16));
      color: var(--text, #0f172a);
    }

    :host-context([data-theme="dark"]) .ts-tray-btn,
    [data-theme="dark"] .ts-tray-btn {
      color: #cbd5e1;
    }

    :host-context([data-theme="dark"]) .ts-tray-btn:hover,
    [data-theme="dark"] .ts-tray-btn:hover {
      color: #ffffff;
      background: rgba(255, 255, 255, 0.1);
    }

    .ts-toast-list {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 10px;
      width: 100%;
    }

    :host-context([dir="rtl"]) .ts-toast-list {
      align-items: flex-start;
    }

    .ts-toast-list.is-scrollable {
      max-height: min(56vh, 420px);
      overflow-y: auto;
      padding: 4px 2px;
      scrollbar-width: thin;
      pointer-events: auto;
    }

    .ts-toast-item {
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      min-width: 248px;
      max-width: 100%;
      padding: 11px 12px 13px 14px;
      background: var(--ts-surface-raised, #ffffff);
      color: var(--text, #0f172a);
      border: 1px solid var(--border, rgba(15, 23, 42, 0.14));
      border-radius: 13px;
      box-shadow: 0 14px 34px rgba(15, 23, 42, 0.16), 0 2px 8px rgba(15, 23, 42, 0.08);
      pointer-events: auto;
      transform-origin: bottom center;
      animation: tsToastTrayEnter 340ms cubic-bezier(0.22, 1, 0.36, 1) both;
      box-sizing: border-box;
    }

    .ts-toast-item.is-leaving {
      pointer-events: none;
      animation: tsToastTrayLeave 240ms cubic-bezier(0.4, 0, 1, 1) forwards;
    }

    :host-context([data-theme="dark"]) .ts-toast-item,
    [data-theme="dark"] .ts-toast-item {
      background: var(--ts-surface-raised, #18181b);
      color: var(--text, #f8fafc);
      border-color: rgba(255, 255, 255, 0.14);
      box-shadow: 0 16px 38px rgba(0, 0, 0, 0.48), 0 0 0 1px rgba(255, 255, 255, 0.05);
    }

    .ts-toast-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 999px;
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.05));
      color: var(--accent, #2563eb);
      flex-shrink: 0;
      margin-top: 1px;
    }

    .ts-toast-item.type-success .ts-toast-icon {
      background: rgba(16, 185, 129, 0.14);
      color: #059669;
    }
    .ts-toast-item.type-error .ts-toast-icon {
      background: rgba(239, 68, 68, 0.14);
      color: #dc2626;
    }
    .ts-toast-item.type-warning .ts-toast-icon {
      background: rgba(245, 158, 11, 0.16);
      color: #d97706;
    }
    .ts-toast-item.type-info .ts-toast-icon {
      background: rgba(37, 99, 235, 0.14);
      color: #2563eb;
    }

    :host-context([data-theme="dark"]) .ts-toast-item.type-success .ts-toast-icon,
    [data-theme="dark"] .ts-toast-item.type-success .ts-toast-icon {
      color: #34d399;
    }
    :host-context([data-theme="dark"]) .ts-toast-item.type-error .ts-toast-icon,
    [data-theme="dark"] .ts-toast-item.type-error .ts-toast-icon {
      color: #f87171;
    }
    :host-context([data-theme="dark"]) .ts-toast-item.type-warning .ts-toast-icon,
    [data-theme="dark"] .ts-toast-item.type-warning .ts-toast-icon {
      color: #fbbf24;
    }
    :host-context([data-theme="dark"]) .ts-toast-item.type-info .ts-toast-icon,
    [data-theme="dark"] .ts-toast-item.type-info .ts-toast-icon {
      color: #60a5fa;
    }

    .ts-toast-body {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-top: 2px;
    }

    .ts-toast-title {
      font-size: 12.5px;
      font-weight: 700;
      color: inherit;
      line-height: 1.3;
    }

    .ts-toast-msg {
      font-size: 13px;
      font-weight: 500;
      color: inherit;
      line-height: 1.4;
      word-break: break-word;
    }

    .ts-toast-action {
      flex-shrink: 0;
      align-self: center;
      padding: 4px 10px;
      border-radius: 999px;
      border: none;
      background: var(--accent, #2563eb);
      color: var(--accent-ink, #ffffff);
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }

    .ts-toast-close {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text-2, #64748b);
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .ts-toast-close:hover {
      background: var(--surface-hover, rgba(148, 163, 184, 0.16));
      color: var(--text, #0f172a);
    }

    :host-context([data-theme="dark"]) .ts-toast-close,
    [data-theme="dark"] .ts-toast-close {
      color: #94a3b8;
    }
    :host-context([data-theme="dark"]) .ts-toast-close:hover,
    [data-theme="dark"] .ts-toast-close:hover {
      color: #f8fafc;
      background: rgba(255, 255, 255, 0.1);
    }

    .ts-toast-timer-bar {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 2.5px;
      transform-origin: left center;
      background: var(--accent, #2563eb);
      opacity: 0.55;
      animation: tsToastProgress linear forwards;
    }

    :host-context([dir="rtl"]) .ts-toast-timer-bar {
      transform-origin: right center;
    }

    .ts-toast-item.type-success .ts-toast-timer-bar { background: #10b981; }
    .ts-toast-item.type-error .ts-toast-timer-bar { background: #ef4444; }
    .ts-toast-item.type-warning .ts-toast-timer-bar { background: #f59e0b; }

    @keyframes tsTrayBarIn {
      from {
        opacity: 0;
        transform: translateY(8px) scale(0.94);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes tsToastTrayEnter {
      0% {
        opacity: 0;
        transform: translateY(18px) scale(0.91);
        filter: blur(4px);
      }
      68% {
        opacity: 1;
        transform: translateY(-2px) scale(1.012);
        filter: blur(0);
      }
      100% {
        opacity: 1;
        transform: translateY(0) scale(1);
        filter: blur(0);
      }
    }

    @keyframes tsToastTrayLeave {
      0% {
        opacity: 1;
        transform: translateY(0) scale(1);
        filter: blur(0);
        max-height: 160px;
      }
      60% {
        opacity: 0;
        transform: translateY(6px) scale(0.93);
        filter: blur(3px);
        max-height: 120px;
      }
      100% {
        opacity: 0;
        transform: translateY(8px) scale(0.9);
        filter: blur(4px);
        max-height: 0;
        padding-top: 0;
        padding-bottom: 0;
        margin-top: -10px;
        border-width: 0;
      }
    }

    @keyframes tsToastProgress {
      from { transform: scaleX(1); }
      to { transform: scaleX(0); }
    }

    @media (max-width: 640px) {
      .ts-toast-stack {
        right: 12px;
        left: 12px;
        bottom: max(16px, env(safe-area-inset-bottom, 16px));
        max-width: none;
        align-items: stretch;
      }
      .ts-toast-list {
        align-items: stretch;
      }
      .ts-toast-item {
        width: 100%;
        min-width: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-toast-tray-bar,
      .ts-toast-item,
      .ts-toast-item.is-leaving,
      .ts-toast-timer-bar {
        animation: none !important;
      }
    }
  `],
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);
  readonly toastZIndex = TOAST_Z_INDEX;

  runAction(item: ToastItem): void {
    try {
      item.action?.onAction();
    } finally {
      this.toastService.dismiss(item.id);
    }
  }
}

export { ToastContainerComponent as TsToastContainerComponent };
