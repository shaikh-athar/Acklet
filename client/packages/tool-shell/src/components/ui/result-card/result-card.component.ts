// packages/tool-shell/src/components/ui/result-card/result-card.component.ts
import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent } from '../../icon/ts-icon.component';
import { HlmButton } from '../../../helm/button/hlm-button';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-result-card',
  standalone: true,
  imports: [CommonModule, TsIconComponent, HlmButton, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="ts-result-card"
      [class.is-notice]="tone() === 'warning'"
      role="region"
      [attr.aria-label]="title()"
    >
      <div class="ts-result-header">
        <div class="ts-result-status-icon" [class.is-warning]="tone() === 'warning'" aria-hidden="true">
          <ts-icon [name]="tone() === 'warning' ? 'info' : 'check-circle'" [size]="20" />
        </div>
        <div class="ts-result-copy">
          <div class="ts-result-title-row">
            <h3 class="ts-result-title">{{ title() }}</h3>
            @if (badgeText()) {
              <span class="ts-result-badge font-mono">{{ badgeText() }}</span>
            }
          </div>
          @if (subtitle()) {
            <p class="ts-result-subtitle">{{ subtitle() }}</p>
          }
        </div>
      </div>

      <ng-content />

      <div class="ts-result-actions">
        <button
          type="button"
          hlmBtn class="ts-result-primary-btn"
          [disabled]="downloadDisabled()"
          (click)="download.emit()"
        >
          <ts-icon name="download" [size]="16" />
          <span>{{ downloadLabel() }}</span>
        </button>

        @if (secondaryLabel()) {
          <button
            type="button"
            class="ts-result-secondary-btn"
            (click)="secondaryAction.emit()"
          >
            <ts-icon name="rotate-ccw" [size]="15" />
            <span>{{ secondaryLabel() }}</span>
          </button>
        }
      </div>
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ts-result-card {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 20px;
      border-radius: var(--ts-radius-inner, 16px);
      background: var(--ts-surface-raised, var(--shell-card));
      border: 1px solid var(--success-border);
      box-shadow: var(--ts-shadow-sm);
    }

    .ts-result-card.is-notice {
      border-color: var(--warning-border);
    }

    .ts-result-header {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }

    .ts-result-status-icon {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--success-soft);
      color: var(--success);
      flex-shrink: 0;
    }

    .ts-result-status-icon.is-warning {
      background: var(--warning-soft);
      color: var(--warning);
    }

    .ts-result-copy {
      flex: 1;
      min-width: 0;
    }

    .ts-result-title-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .ts-result-title {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
      color: var(--text);
    }

    .ts-result-badge {
      padding: 2px 8px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 600;
      background: var(--success-soft);
      color: var(--success);
      border: 1px solid var(--success-border);
    }

    .ts-result-card.is-notice .ts-result-badge {
      background: var(--warning-soft);
      color: var(--warning);
      border-color: var(--warning-border);
    }

    .ts-result-subtitle {
      margin: 4px 0 0;
      font-size: 13.5px;
      color: var(--text-2);
      line-height: 1.45;
    }

    .ts-result-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .ts-result-primary-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      height: 42px;
      padding: 0 18px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--tool-accent, var(--accent));
      color: var(--tool-accent-ink, var(--accent-ink));
      border: none;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }

    .ts-result-primary-btn:hover:not(:disabled) {
      background: var(--tool-accent-hover, var(--accent-hover));
    }

    .ts-result-secondary-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--ts-btn-gap, 8px);
      height: 42px;
      padding: 0 14px;
      border-radius: var(--ts-radius-control, 12px);
      background: transparent;
      color: var(--text-2);
      border: 1px solid var(--border);
      font-size: 13.5px;
      font-weight: 500;
      cursor: pointer;
    }

    .ts-result-secondary-btn:hover {
      background: var(--surface-hover);
      color: var(--text);
    }

    .ts-result-primary-btn:focus-visible,
    .ts-result-secondary-btn:focus-visible {
      outline: 2px solid var(--tool-accent, var(--accent));
      outline-offset: 2px;
    }
  `]
})
export class TsResultCardComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly badgeText = input<string>('');
  readonly tone = input<'success' | 'warning'>('success');
  readonly downloadLabel = input<string>('Download');
  readonly downloadDisabled = input<boolean>(false);
  readonly secondaryLabel = input<string>('');

  readonly download = output<void>();
  readonly secondaryAction = output<void>();
}
