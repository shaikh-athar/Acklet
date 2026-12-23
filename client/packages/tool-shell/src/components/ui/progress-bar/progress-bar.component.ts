// packages/tool-shell/src/components/ui/progress-bar/progress-bar.component.ts
import { Component, ChangeDetectionStrategy, input, computed } from '@angular/core';
import { CommonModule } from '@angular/common';

import { TranslocoPipe } from '@jsverse/transloco';
let nextProgressId = 0;

@Component({
  selector: 'ts-progress-bar',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ts-progress-wrap" role="status" aria-live="polite" aria-atomic="true">
      @if (label() || (!indeterminate() && showPercent())) {
        <div class="ts-progress-meta">
          <span [id]="labelId" class="ts-progress-label">{{ label() }}</span>
          @if (!indeterminate() && showPercent()) {
            <span class="ts-progress-percent font-mono">{{ clampedPercent() }}%</span>
          }
        </div>
      }
      <progress
        class="ts-progress-element"
        [attr.aria-labelledby]="label() ? labelId : null"
        [attr.aria-label]="!label() ? ariaLabel() : null"
        [attr.max]="indeterminate() ? null : 100"
        [attr.value]="indeterminate() ? null : clampedPercent()"
      ></progress>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ts-progress-wrap {
      display: flex;
      flex-direction: column;
      gap: 6px;
      width: 100%;
    }

    .ts-progress-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 13px;
      color: var(--text-2);
    }

    .ts-progress-label {
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ts-progress-percent {
      font-size: 12px;
      font-weight: 600;
      color: var(--text);
      flex-shrink: 0;
    }

    .ts-progress-element {
      appearance: none;
      border: 0 solid;
      overflow: clip;
      width: 100%;
      height: 8px;
      border-radius: 9999px;
      background: var(--ts-surface-inset, var(--surface-2));
      container-type: inline-size;
      --progress-bar-indeterminate-size: 30%;
      --progress-bar-indeterminate-animation-duration: 1.4s;
    }

    .ts-progress-element::-webkit-progress-bar {
      background: transparent;
    }

    .ts-progress-element::-webkit-progress-value {
      background: var(--tool-accent, var(--accent));
      border-radius: 9999px;
      transition: inline-size 0.25s ease;
      animation: var(--progress-bar-animation, revert-rule);
    }

    .ts-progress-element::-moz-progress-bar {
      background: var(--tool-accent, var(--accent));
      border-radius: 9999px;
      transition: inline-size 0.25s ease;
      animation: var(--progress-bar-animation, revert-rule);
    }

    .ts-progress-element:indeterminate {
      --progress-bar-animation: ts-progress-indeterminate var(--progress-bar-indeterminate-animation-duration) infinite linear;
    }

    .ts-progress-element:dir(rtl):indeterminate {
      --progress-bar-animation: ts-progress-indeterminate var(--progress-bar-indeterminate-animation-duration) infinite linear reverse;
    }

    @media (prefers-reduced-motion: reduce) {
      .ts-progress-element {
        --progress-bar-indeterminate-animation-duration: 8s;
      }

      .ts-progress-element::-webkit-progress-value {
        transition: none;
      }

      .ts-progress-element::-moz-progress-bar {
        transition: none;
      }
    }

    @keyframes ts-progress-indeterminate {
      from, to {
        inline-size: var(--progress-bar-indeterminate-size);
        margin-right: auto;
      }
      from {
        translate: -100%;
      }
      to {
        translate: 100cqi;
      }
    }
  `]
})
export class TsProgressBarComponent {
  readonly value = input<number>(0);
  readonly label = input<string>('');
  readonly ariaLabel = input<string>('Processing progress');
  readonly indeterminate = input<boolean>(false);
  readonly showPercent = input<boolean>(true);

  readonly labelId = `ts-progress-label-${++nextProgressId}`;
  readonly clampedPercent = computed(() => Math.max(0, Math.min(100, Math.round(this.value()))));
}
