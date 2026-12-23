// packages/tool-shell/src/components/feedback/ts-helpful-rating-row.component.ts
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  FEEDBACK_ENTRY_POINTS,
  FEEDBACK_QUICK_TO_DIALOG_TYPE,
  FeedbackQuickRating,
} from '../../config/feedback.config';
import { FeedbackContextService } from '../../services/feedback-context.service';
import { ToolI18nService } from '../../services/tool-i18n.service';
import { TsIconComponent } from '../icon/ts-icon.component';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-helpful-rating-row',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (feedbackCtx.isToolPage()) {
      <div class="ts-helpful-row" role="group" [attr.aria-label]="i18n.t('shell.helpful.prompt')">
        <div class="ts-helpful-main">
          <span class="ts-helpful-question">{{ i18n.t('shell.helpful.prompt') }}</span>

          <div class="ts-helpful-actions">
            <button
              type="button"
              class="ts-helpful-btn"
              [class.is-pressed]="activeSelection() === 'up'"
              [disabled]="isLocked() || submitting()"
              [attr.aria-pressed]="activeSelection() === 'up'"
              [attr.aria-label]="i18n.t('shell.helpful.yesAria')"
              (click)="onRate('up')"
            >
              <ts-icon name="thumbs-up" [size]="15" />
              <span>{{ i18n.t('shell.helpful.yes') }}</span>
            </button>

            <button
              type="button"
              class="ts-helpful-btn"
              [class.is-pressed]="activeSelection() === 'down'"
              [disabled]="isLocked() || submitting()"
              [attr.aria-pressed]="activeSelection() === 'down'"
              [attr.aria-label]="i18n.t('shell.helpful.noAria')"
              (click)="onRate('down')"
            >
              <ts-icon name="thumbs-down" [size]="15" />
              <span>{{ i18n.t('shell.helpful.no') }}</span>
            </button>
          </div>
        </div>

        <div class="ts-helpful-meta">
          <div class="ts-helpful-status" aria-live="polite" aria-atomic="true">
            @if (statusMessage()) {
              <span class="ts-helpful-thanks">{{ statusMessage() }}</span>
            } @else if (isLocked()) {
              <span class="ts-helpful-locked-note">{{ i18n.t('shell.helpful.thanks') }}</span>
            }
          </div>

          <button
            #tellMoreBtn
            type="button"
            class="ts-helpful-tell-more"
            (click)="onTellUsMore(tellMoreBtn)"
          >
            {{ i18n.t('shell.helpful.tellUsMore') }}
          </button>
        </div>
      </div>
    }
  `,
  styles: [`
    .ts-helpful-row {
      margin-top: 20px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.1));
      background: var(--ts-surface-inset, rgba(15, 23, 42, 0.025));
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    :host-context([data-theme="dark"]) .ts-helpful-row {
      background: rgba(255, 255, 255, 0.03);
      border-color: rgba(255, 255, 255, 0.1);
    }

    .ts-helpful-main {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
    }

    .ts-helpful-question {
      font-size: 14px;
      font-weight: 600;
      color: var(--ts-text, #0f172a);
    }

    .ts-helpful-actions {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .ts-helpful-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 34px;
      padding: 0 12px;
      border-radius: 9px;
      border: 1px solid var(--ts-border, rgba(15, 23, 42, 0.16));
      background: var(--ts-raised, #ffffff);
      color: var(--ts-text, #0f172a);
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 150ms ease, background-color 150ms ease, color 150ms ease;
    }

    :host-context([data-theme="dark"]) .ts-helpful-btn {
      background: rgba(255, 255, 255, 0.06);
      color: #f8fafc;
      border-color: rgba(255, 255, 255, 0.14);
    }

    .ts-helpful-btn:hover:not(:disabled) {
      border-color: #2563EB;
      color: #1D4ED8;
    }

    :host-context([data-theme="dark"]) .ts-helpful-btn:hover:not(:disabled) {
      color: #93C5FD;
      border-color: #60A5FA;
    }

    .ts-helpful-btn.is-pressed {
      border-color: #2563EB;
      background: color-mix(in srgb, #2563EB 12%, transparent);
      color: #1D4ED8;
      font-weight: 600;
    }

    :host-context([data-theme="dark"]) .ts-helpful-btn.is-pressed {
      color: #93C5FD;
      background: color-mix(in srgb, #3B82F6 22%, transparent);
    }

    .ts-helpful-btn:disabled {
      opacity: 0.62;
      cursor: not-allowed;
    }

    .ts-helpful-btn:focus-visible,
    .ts-helpful-tell-more:focus-visible {
      outline: 2px solid #2563EB;
      outline-offset: 2px;
    }

    .ts-helpful-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    .ts-helpful-status {
      min-height: 18px;
      font-size: 13px;
    }

    .ts-helpful-thanks,
    .ts-helpful-locked-note {
      color: #15803D;
      font-weight: 500;
    }

    :host-context([data-theme="dark"]) .ts-helpful-thanks,
    :host-context([data-theme="dark"]) .ts-helpful-locked-note {
      color: #4ADE80;
    }

    .ts-helpful-tell-more {
      border: none;
      background: transparent;
      padding: 2px 0;
      font-family: inherit;
      font-size: 13px;
      font-weight: 500;
      color: #2563EB;
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: pointer;
    }

    :host-context([data-theme="dark"]) .ts-helpful-tell-more {
      color: #93C5FD;
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-helpful-btn {
        transition: none !important;
      }
    }
  `],
})
export class TsHelpfulRatingRowComponent {
  readonly feedbackCtx = inject(FeedbackContextService);
  readonly i18n = inject(ToolI18nService);

  readonly promptText = FEEDBACK_ENTRY_POINTS.howToAndFaq.prompt;
  readonly tellUsMoreLabel = FEEDBACK_ENTRY_POINTS.howToAndFaq.tellUsMoreLabel;

  readonly submitting = signal<boolean>(false);
  readonly statusMessage = signal<string | null>(null);
  private readonly lastSelectedLocal = signal<FeedbackQuickRating | null>(null);

  readonly isLocked = computed<boolean>(() => {
    return this.feedbackCtx.isHelpfulCooldownActive();
  });

  readonly activeSelection = computed<FeedbackQuickRating | null>(() => {
    return this.feedbackCtx.getHelpfulRatingForTool() ?? this.lastSelectedLocal();
  });

  async onRate(rating: FeedbackQuickRating): Promise<void> {
    if (this.isLocked() || this.submitting()) return;
    this.submitting.set(true);
    this.lastSelectedLocal.set(rating);

    try {
      const res = await this.feedbackCtx.submitQuickRating(rating, 'how-to-and-faq');
      if (res.ok) {
        this.statusMessage.set(this.i18n.t('shell.helpful.thanks'));
      } else {
        this.statusMessage.set(res.message);
      }
    } finally {
      this.submitting.set(false);
    }
  }

  onTellUsMore(triggerEl: HTMLElement): void {
    const sel = this.activeSelection();
    const mappedType =
      sel === 'down'
        ? FEEDBACK_QUICK_TO_DIALOG_TYPE['not working']
        : FEEDBACK_QUICK_TO_DIALOG_TYPE['works well'];

    this.feedbackCtx.openToolFeedback({
      type: mappedType,
      triggerEl,
    });
  }
}
