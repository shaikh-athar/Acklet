// packages/tool-shell/src/components/feedback/ts-post-action-feedback-toast.component.ts
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FEEDBACK_ENTRY_POINTS } from '../../config/feedback.config';
import { FeedbackContextService } from '../../services/feedback-context.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { TsIconComponent } from '../icon/ts-icon.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-post-action-feedback-toast',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (feedbackCtx.toastVisible()) {
      <aside
        class="ts-pa-toast"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        (keydown.escape)="onDismiss()"
      >
        @if (feedbackCtx.toastSubmittedRating(); as rating) {
          <div class="ts-pa-toast-thanks">
            <ts-icon name="check" [size]="15" class="ts-pa-check-icon" />
            <span>{{ i18n.t('shell.toast.thanks') }}</span>
          </div>
          <button
            type="button"
            class="ts-pa-close-btn"
            [attr.aria-label]="i18n.t('shell.toast.closeAria')"
            (click)="onDismiss()"
          >
            <ts-icon name="x" [size]="15" />
          </button>
        } @else {
          <span class="ts-pa-prompt">{{ i18n.t('shell.toast.prompt') }}</span>

          <div class="ts-pa-actions">
            <button
              type="button"
              class="ts-pa-thumb-btn"
              [disabled]="feedbackCtx.toastSubmitting()"
              [attr.aria-pressed]="feedbackCtx.toastSubmittedRating() === 'up'"
              [attr.aria-label]="i18n.t('shell.toast.yesAria')"
              (click)="onRate('up')"
            >
              <ts-icon name="thumbs-up" [size]="14" />
              <span>{{ i18n.t('shell.toast.yes') }}</span>
            </button>

            <button
              type="button"
              class="ts-pa-thumb-btn"
              [disabled]="feedbackCtx.toastSubmitting()"
              [attr.aria-pressed]="feedbackCtx.toastSubmittedRating() === 'down'"
              [attr.aria-label]="i18n.t('shell.toast.noAria')"
              (click)="onRate('down')"
            >
              <ts-icon name="thumbs-down" [size]="14" />
              <span>{{ i18n.t('shell.toast.no') }}</span>
            </button>

            <button
              type="button"
              class="ts-pa-close-btn"
              [attr.aria-label]="i18n.t('shell.toast.dismissAria')"
              (click)="onDismiss()"
            >
              <ts-icon name="x" [size]="15" />
            </button>
          </div>
        }
      </aside>
    }
  `,
  styles: [`
    .ts-pa-toast {
      position: fixed;
      right: 24px;
      bottom: calc(24px + env(safe-area-inset-bottom, 0px));
      z-index: 950;
      display: inline-flex;
      align-items: center;
      gap: 12px;
      max-width: calc(100vw - 32px);
      padding: 10px 12px 10px 14px;
      border-radius: 14px;
      background: var(--ts-raised, #ffffff);
      color: var(--ts-text, #0f172a);
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.14));
      box-shadow: 0 16px 36px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08);
      animation: tsPaToastIn 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
      box-sizing: border-box;
    }

    :host-context([dir="rtl"]) .ts-pa-toast {
      right: auto;
      left: 24px;
      padding: 10px 14px 10px 12px;
    }

    :host-context([data-theme="dark"]) .ts-pa-toast {
      background: var(--ts-raised, #181a20);
      color: var(--ts-text, #f8fafc);
      border-color: rgba(255, 255, 255, 0.14);
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
    }

    .ts-pa-prompt {
      font-size: 13px;
      font-weight: 600;
      white-space: nowrap;
      color: var(--ts-text, #0f172a);
    }

    .ts-pa-toast-thanks {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 13px;
      font-weight: 600;
      color: #15803D;
    }

    :host-context([data-theme="dark"]) .ts-pa-toast-thanks {
      color: #4ADE80;
    }

    .ts-pa-actions {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .ts-pa-thumb-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-height: 30px;
      padding: 0 10px;
      border-radius: 8px;
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.16));
      background: transparent;
      color: var(--ts-text, #0f172a);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
    }

    :host-context([data-theme="dark"]) .ts-pa-thumb-btn {
      color: #f8fafc;
      border-color: rgba(255, 255, 255, 0.16);
    }

    .ts-pa-thumb-btn:hover:not(:disabled) {
      border-color: #2563EB;
      background: color-mix(in srgb, #2563EB 10%, transparent);
      color: #1D4ED8;
    }

    :host-context([data-theme="dark"]) .ts-pa-thumb-btn:hover:not(:disabled) {
      color: #93C5FD;
      border-color: #60A5FA;
    }

    .ts-pa-thumb-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .ts-pa-close-btn {
      width: 28px;
      height: 28px;
      padding: 0;
      border-radius: 7px;
      border: none;
      background: transparent;
      color: var(--ts-text-muted, #475569);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: color 140ms ease, background-color 140ms ease;
    }

    .ts-pa-close-btn:hover {
      background: color-mix(in srgb, var(--ts-text, #0f172a) 7%, transparent);
      color: var(--ts-text, #0f172a);
    }

    .ts-pa-thumb-btn:focus-visible,
    .ts-pa-close-btn:focus-visible {
      outline: 2px solid #2563EB;
      outline-offset: 2px;
    }

    /* Mobile safe-area placement: lift clear above QR Download ts-sticky-action-bar & Clipboard mobile action bar */
    @media (max-width: 767px) {
      .ts-pa-toast {
        left: 12px;
        right: 12px;
        width: auto;
        justify-content: space-between;
        bottom: calc(92px + env(safe-area-inset-bottom, 0px));
      }
    }

    @keyframes tsPaToastIn {
      from {
        opacity: 0;
        transform: translateY(10px) scale(0.98);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-pa-toast,
      .ts-pa-thumb-btn,
      .ts-pa-close-btn {
        animation: none !important;
        transition: none !important;
      }
    }
  `],
})
export class TsPostActionFeedbackToastComponent {
  readonly feedbackCtx = inject(FeedbackContextService);
  readonly i18n = inject(ToolI18nService);

  readonly promptText = FEEDBACK_ENTRY_POINTS.postActionToast.prompt;
  readonly confirmationText = FEEDBACK_ENTRY_POINTS.postActionToast.confirmation;

  onRate(rating: 'up' | 'down'): void {
    void this.feedbackCtx.submitQuickRating(rating, 'post-action-toast');
  }

  onDismiss(): void {
    this.feedbackCtx.dismissPostActionToast();
  }
}
