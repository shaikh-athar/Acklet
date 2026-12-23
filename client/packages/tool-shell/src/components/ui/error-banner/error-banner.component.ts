// packages/tool-shell/src/components/ui/error-banner/error-banner.component.ts
import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '../../icon/ts-icon.component';
import { TsErrorReportLinkComponent } from '../../feedback/ts-error-report-link.component';

import { TranslocoPipe } from '@jsverse/transloco';
export type ErrorBannerVariant = 'error' | 'warning' | 'info';

@Component({
  selector: 'ts-error-banner',
  standalone: true,
  imports: [CommonModule, TsIconComponent, TsErrorReportLinkComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="ts-banner"
      [class.is-error]="variant() === 'error'"
      [class.is-warning]="variant() === 'warning'"
      [class.is-info]="variant() === 'info'"
      [attr.role]="variant() === 'error' ? 'alert' : 'status'"
      aria-live="polite"
    >
      <ts-icon
        class="ts-banner-icon"
        [name]="variant() === 'error' ? 'circle-alert' : (variant() === 'warning' ? 'alert-triangle' : 'info')"
        [size]="18"
      />
      <div class="ts-banner-body">
        @if (title()) {
          <strong class="ts-banner-title">{{ title() }}</strong>
        }
        <span class="ts-banner-msg">{{ message() }}</span>
        @if (variant() === 'error' && showErrorReport()) {
          <ts-error-report-link [errorCode]="errorCode()" />
        }
      </div>
      @if (actionLabel()) {
        <button type="button" class="ts-banner-action" (click)="action.emit()">
          {{ actionLabel() }}
        </button>
      }
      @if (dismissible()) {
        <button
          type="button"
          class="ts-banner-close"
          (click)="dismiss.emit()"
          [attr.aria-label]="'shell.errorBanner.dismissMessageAria' | transloco"
        >
          <ts-icon name="x" [size]="15" />
        </button>
      }
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ts-banner {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
      border-radius: var(--ts-radius-control, 12px);
      border: 1px solid var(--border);
      background: var(--ts-surface-raised, var(--shell-card));
      color: var(--text);
      font-size: 13.5px;
      line-height: 1.45;
    }

    .ts-banner.is-error {
      background: var(--danger-soft);
      border-color: var(--danger-border);
      color: var(--danger);
    }

    .ts-banner.is-warning {
      background: var(--warning-soft);
      border-color: var(--warning-border);
      color: var(--warning);
    }

    .ts-banner.is-info {
      background: var(--info-soft, var(--accent-soft));
      border-color: var(--info-border, var(--accent-border));
      color: var(--info, var(--accent-strong));
    }

    .ts-banner-icon {
      flex-shrink: 0;
    }

    .ts-banner-body {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: baseline;
    }

    .ts-banner-title {
      font-weight: 600;
    }

    .ts-banner-msg {
      color: var(--text);
      word-break: break-word;
    }

    .ts-banner-action {
      padding: 6px 12px;
      border-radius: var(--ts-radius-sm, 8px);
      border: 1px solid currentColor;
      background: transparent;
      color: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      flex-shrink: 0;
    }

    .ts-banner-action:hover {
      background: var(--surface-hover);
    }

    .ts-banner-close {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: var(--ts-radius-sm, 8px);
      border: none;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
      flex-shrink: 0;
    }

    .ts-banner-close:hover {
      color: var(--text);
      background: var(--surface-hover);
    }

    .ts-banner-close:focus-visible,
    .ts-banner-action:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent));
      outline-offset: 2px;
    }
  `]
})
export class TsErrorBannerComponent {
  readonly variant = input<ErrorBannerVariant>('error');
  readonly title = input<string>('');
  readonly message = input.required<string>();
  readonly dismissible = input<boolean>(true);
  readonly actionLabel = input<string>('');
  readonly errorCode = input<string>('PROCESSING_FAILED');
  readonly showErrorReport = input<boolean>(true);

  readonly dismiss = output<void>();
  readonly action = output<void>();
}
