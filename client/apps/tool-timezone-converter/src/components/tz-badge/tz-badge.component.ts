// apps/tool-timezone-converter/src/components/tz-badge/tz-badge.component.ts
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HlmTooltipImports, TsIconComponent } from '@acklet/tool-shell';

import { TranslocoPipe } from '@jsverse/transloco';
export type TzBadgeVariant = 'neutral' | 'accent' | 'day' | 'night' | 'shifted';

@Component({
  selector: 'app-tz-badge',
  standalone: true,
  imports: [CommonModule, HlmTooltipImports, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="tzb-pill"
      [class.is-neutral]="variant() === 'neutral'"
      [class.is-accent]="variant() === 'accent'"
      [class.is-day]="variant() === 'day'"
      [class.is-night]="variant() === 'night'"
      [class.is-shifted]="variant() === 'shifted'"
      [hlmTooltip]="tooltip()"
    >
      @if (icon()) {
        <ts-icon [name]="icon()!" [size]="12" class="tzb-icon" />
      }
      <span class="tzb-label">{{ label() }}</span>
    </span>
  `,
  styles: [`
    :host {
      display: inline-flex;
      align-items: center;
      vertical-align: middle;
      flex-shrink: 0;
    }

    .tzb-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      height: 22px;
      padding: 0 8px;
      border-radius: 9999px;
      border: none;
      font-family: var(--ts-font-sans);
      font-size: 11.5px;
      font-weight: 600;
      line-height: 1;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.01em;
    }

    .tzb-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .tzb-pill.is-neutral {
      background: var(--surface-hover, rgba(15, 23, 42, 0.06));
      color: var(--text-2);
    }

    .tzb-pill.is-accent {
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
    }

    .tzb-pill.is-day {
      background: var(--warning-soft);
      color: var(--warning);
    }

    .tzb-pill.is-night {
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
    }

    .tzb-pill.is-shifted {
      background: var(--accent-soft);
      color: var(--accent-strong, var(--accent));
    }
  `],
})
export class TimezoneBadgeComponent {
  readonly label = input.required<string>();
  readonly variant = input<TzBadgeVariant>('neutral');
  readonly icon = input<string | null>(null);
  readonly tooltip = input<string>('');
}
