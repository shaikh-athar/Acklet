// packages/tool-shell/src/components/primitive/ts-toast.component.ts
import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolContextService } from '../../services/tool-context.service';
import { TsIconComponent } from '../icon/ts-icon.component';

@Component({
  selector: 'ts-toast-container',
  standalone: true,
  imports: [CommonModule, TsIconComponent],
  template: `
    <div class="ts-toast-stack" aria-live="polite" aria-atomic="true">
      @for (t of contextService.toasts(); track t.id) {
        <div class="ts-toast-item" [class]="'type-' + t.type" role="status">
          <div class="ts-toast-icon" aria-hidden="true">
            @if (t.type === 'success') {
              <ts-icon name="check" [size]="14" />
            } @else if (t.type === 'error') {
              <ts-icon name="x" [size]="14" />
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
          <button type="button" class="ts-toast-close" (click)="contextService.removeToast(t.id)" aria-label="Close notification">
            <ts-icon name="x" [size]="13" />
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    .ts-toast-stack {
      position: fixed;
      bottom: var(--ts-space-5, 20px);
      right: var(--ts-space-5, 20px);
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 10px;
      z-index: 2000;
      pointer-events: none;
      max-width: min(380px, calc(100vw - 32px));
    }
    .ts-toast-item {
      display: flex;
      align-items: flex-start;
      gap: 11px;
      min-width: 260px;
      max-width: 380px;
      padding: 12px 14px;
      background: var(--ts-overlay-bg, var(--ts-surface));
      -webkit-backdrop-filter: var(--ts-overlay-filter, none);
      backdrop-filter: var(--ts-overlay-filter, none);
      border: 1px solid var(--ts-overlay-border, var(--ts-border));
      border-radius: 14px;
      box-shadow: var(--ts-overlay-shadow, var(--ts-shadow-lg));
      pointer-events: auto;
      animation: tsFadeInUp var(--ts-dur-base) var(--ts-ease) both;
    }
    .ts-toast-icon {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 9px;
      background: var(--ts-raised);
      color: var(--ts-text);
      flex-shrink: 0;
    }
    .ts-toast-item.type-success .ts-toast-icon {
      background: rgba(16, 185, 129, 0.14);
      color: #059669;
    }
    .ts-toast-item.type-error {
      border-color: rgba(220, 38, 38, 0.3);
    }
    .ts-toast-item.type-error .ts-toast-icon {
      background: rgba(220, 38, 38, 0.14);
      color: #dc2626;
    }
    .ts-toast-item.type-warning {
      border-color: rgba(245, 158, 11, 0.32);
    }
    .ts-toast-item.type-warning .ts-toast-icon {
      background: rgba(245, 158, 11, 0.14);
      color: #d97706;
    }
    .ts-toast-item.type-info .ts-toast-icon {
      background: rgba(59, 130, 246, 0.14);
      color: #2563eb;
    }
    .ts-toast-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      padding-top: 2px;
    }
    .ts-toast-title {
      font-size: var(--ts-text-xs, 13px);
      font-weight: 600;
      color: var(--ts-text);
      line-height: 1.3;
    }
    .ts-toast-msg {
      font-size: var(--ts-text-xs, 12px);
      color: var(--ts-text-muted);
      line-height: 1.45;
      word-break: break-word;
    }
    .ts-toast-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      background: transparent;
      border: none;
      color: var(--ts-text-subtle);
      cursor: pointer;
      padding: 0;
      border-radius: 7px;
      flex-shrink: 0;
      transition: color 150ms ease, background-color 150ms ease;
    }
    .ts-toast-close:hover {
      color: var(--ts-text);
      background: var(--ts-raised);
    }
  `]
})
export class TsToastContainerComponent {
  readonly contextService = inject(ToolContextService);
}
