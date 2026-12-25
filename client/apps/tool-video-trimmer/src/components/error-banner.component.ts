import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { HlmButtonImports, TsIconComponent } from '@acklet/tool-shell';
import { VIDEO_TRIMMER_CONTENT } from '../config/video-trimmer.content';

@Component({
  selector: 'app-vt-error-banner',
  standalone: true,
  imports: [TsIconComponent, HlmButtonImports],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div role="alert" class="vt-error-banner">
      <ts-icon name="circle-alert" [size]="16" class="vt-error-icon" />
      <div class="vt-error-body">
        <p class="vt-error-title">{{ title() }}</p>
        <p class="vt-error-msg">{{ message() }}</p>
      </div>
      <div class="vt-error-actions">
        @if (actionLabel()) {
          <button type="button" hlmBtn variant="outline" size="xs" (click)="action.emit()">
            {{ actionLabel() }}
          </button>
        }
        @if (dismissible()) {
          <button type="button" hlmBtn variant="ghost" size="xs" (click)="dismiss.emit()">
            {{ dismissLabel }}
          </button>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .vt-error-banner {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        gap: 10px;
        padding: 12px 14px;
        border-radius: 12px;
        border: 1px solid var(--danger-border);
        background: var(--danger-soft);
        color: var(--danger);
        font-size: 13px;
      }

      .vt-error-icon {
        flex-shrink: 0;
        margin-top: 2px;
      }

      .vt-error-body {
        flex: 1;
        min-width: 0;
      }

      .vt-error-title {
        margin: 0;
        font-weight: 600;
      }

      .vt-error-msg {
        margin: 2px 0 0;
      }

      .vt-error-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .vt-action-btn {
        padding: 5px 10px;
        border-radius: 8px;
        border: 1px solid var(--border-strong);
        background: var(--surface);
        color: var(--text);
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }

      .vt-dismiss-btn {
        padding: 5px 8px;
        border-radius: 8px;
        border: 0;
        background: transparent;
        color: inherit;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
      }
    `,
  ],
})
export class ErrorBannerComponent {
  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly actionLabel = input<string | null>(null);
  readonly dismissible = input<boolean>(true);

  readonly action = output<void>();
  readonly dismiss = output<void>();

  readonly dismissLabel = VIDEO_TRIMMER_CONTENT.editor.dismissBtn;
}
