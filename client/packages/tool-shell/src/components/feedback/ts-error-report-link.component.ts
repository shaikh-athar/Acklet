// packages/tool-shell/src/components/feedback/ts-error-report-link.component.ts
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FEEDBACK_ENTRY_POINTS, FeedbackErrorCode } from '../../config/feedback.config';
import { FeedbackContextService } from '../../services/feedback-context.service';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-error-report-link',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (feedbackCtx.isToolPage()) {
      <button
        #reportBtn
        type="button"
        class="ts-error-report-link"
        (click)="onReport(reportBtn)"
      >
        {{ i18n.t('shell.errorReport.label') }}
      </button>
    }
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
    }

    .ts-error-report-link {
      border: none;
      background: transparent;
      padding: 0 2px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      color: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: pointer;
      opacity: 0.92;
      transition: opacity 140ms ease;
    }

    .ts-error-report-link:hover {
      opacity: 1;
    }

    .ts-error-report-link:focus-visible {
      outline: 2px solid #2563EB;
      outline-offset: 2px;
      border-radius: 4px;
    }
  `],
})
export class TsErrorReportLinkComponent {
  readonly feedbackCtx = inject(FeedbackContextService);
  readonly i18n = inject(ToolI18nService);
  readonly errorCode = input<FeedbackErrorCode | string>('PROCESSING_FAILED');
  readonly linkLabel = FEEDBACK_ENTRY_POINTS.errorReport.label;

  onReport(triggerEl: HTMLElement): void {
    this.feedbackCtx.openErrorReport(this.errorCode() || 'PROCESSING_FAILED', triggerEl);
  }
}
