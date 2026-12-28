import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextLogoGradId = 0;

const ACKLET_PEBBLE_PATHS: readonly string[] = [
  'M 11.81 3.21 C 12.4 3.14, 12.99 3.17, 13.56 3.4 C 14.13 3.63, 14.84 4.13, 15.22 4.62 C 15.6 5.12, 15.8 5.79, 15.84 6.37 C 15.88 6.96, 15.73 7.55, 15.45 8.13 C 15.17 8.72, 14.63 9.3, 14.18 9.88 C 13.73 10.46, 13.28 11.13, 12.76 11.63 C 12.24 12.13, 11.62 12.62, 11.04 12.9 C 10.46 13.18, 9.86 13.26, 9.28 13.32 C 8.7 13.38, 8.11 13.42, 7.53 13.27 C 6.95 13.12, 6.21 12.83, 5.8 12.39 C 5.39 11.95, 5.1 11.23, 5.09 10.65 C 5.08 10.07, 5.41 9.49, 5.74 8.9 C 6.07 8.31, 6.63 7.72, 7.08 7.14 C 7.53 6.55, 7.96 5.94, 8.45 5.39 C 8.94 4.84, 9.46 4.19, 10.02 3.83 C 10.58 3.47, 11.22 3.28, 11.81 3.21 Z',
  'M 16.4 9.6 C 16.97 9.49, 17.64 9.68, 18.15 10.04 C 18.66 10.4, 19.06 11.16, 19.46 11.74 C 19.86 12.32, 20.19 12.9, 20.56 13.49 C 20.93 14.08, 21.37 14.69, 21.69 15.28 C 22.01 15.87, 22.4 16.44, 22.46 17.03 C 22.52 17.62, 22.41 18.27, 22.08 18.82 C 21.75 19.37, 21.06 19.97, 20.5 20.3 C 19.94 20.63, 19.3 20.75, 18.71 20.81 C 18.12 20.87, 17.54 20.88, 16.96 20.66 C 16.38 20.45, 15.71 20, 15.24 19.52 C 14.77 19.04, 14.49 18.36, 14.13 17.77 C 13.77 17.18, 13.33 16.57, 13.09 15.98 C 12.85 15.39, 12.65 14.82, 12.7 14.23 C 12.75 13.64, 13.06 13.03, 13.4 12.44 C 13.74 11.85, 14.21 11.16, 14.71 10.69 C 15.21 10.22, 15.83 9.71, 16.4 9.6 Z',
  'M 4.34 13.49 C 4.92 13.41, 5.49 13.66, 6.06 13.78 C 6.63 13.9, 7.21 14.08, 7.78 14.23 C 8.35 14.38, 8.91 14.47, 9.49 14.67 C 10.07 14.87, 10.75 15.05, 11.25 15.45 C 11.75 15.85, 12.27 16.52, 12.49 17.07 C 12.71 17.63, 12.77 18.23, 12.59 18.78 C 12.41 19.33, 11.88 20.05, 11.39 20.39 C 10.9 20.73, 10.24 20.75, 9.67 20.82 C 9.1 20.89, 8.53 20.82, 7.95 20.82 C 7.37 20.82, 6.78 20.86, 6.2 20.82 C 5.62 20.79, 5.05 20.84, 4.48 20.61 C 3.91 20.38, 3.26 19.9, 2.79 19.41 C 2.32 18.92, 1.86 18.24, 1.66 17.66 C 1.46 17.08, 1.44 16.5, 1.6 15.94 C 1.76 15.38, 2.14 14.68, 2.6 14.27 C 3.06 13.86, 3.76 13.57, 4.34 13.49 Z',
];

/**
 * Acklet primary brand mark (3-pebble glyph).
 * Idle state inherits currentColor; hover/active fades into the Acklet Blue linear gradient tokens.
 */
@Component({
  selector: 'ts-acklet-logo',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [style.width.px]="size()"
      [style.height.px]="size()"
      viewBox="0 0 24 24"
      [attr.role]="ariaLabel() ? 'img' : null"
      [attr.aria-label]="ariaLabel() || null"
      [attr.aria-hidden]="ariaLabel() ? null : 'true'"
      class="ts-acklet-logo-svg"
    >
      <defs>
        <linearGradient [attr.id]="gradientId" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style="stop-color: var(--ts-logo-acklet-from, #1E40AF)" />
          <stop offset="50%" style="stop-color: var(--ts-logo-acklet-mid, #2563EB)" />
          <stop offset="100%" style="stop-color: var(--ts-logo-acklet-to, #60A5FA)" />
        </linearGradient>
      </defs>
      <g fill="currentColor" class="ts-acklet-logo-base">
        @for (d of pebblePaths; track $index) {
          <path [attr.d]="d" />
        }
      </g>
      <g
        [attr.fill]="'url(#' + gradientId + ')'"
        class="ts-acklet-logo-grad"
        [class.is-active]="active()"
      >
        @for (d of pebblePaths; track $index) {
          <path [attr.d]="d" />
        }
      </g>
    </svg>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 0;
        flex-shrink: 0;
      }
      .ts-acklet-logo-svg {
        display: block;
      }
      .ts-acklet-logo-grad {
        opacity: 0;
      }
      :host:hover .ts-acklet-logo-grad,
      .ts-acklet-logo-grad.is-active {
        opacity: 1;
      }
      @media (prefers-reduced-motion: no-preference) {
        .ts-acklet-logo-grad {
          transition: opacity 240ms cubic-bezier(0.22, 1, 0.36, 1);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        .ts-acklet-logo-grad {
          transition: none;
        }
      }
    `,
  ],
})
export class TsAckletLogoComponent {
  readonly size = input<number>(32);
  readonly active = input<boolean>(false);
  readonly ariaLabel = input<string | null>(null);
  readonly pebblePaths = ACKLET_PEBBLE_PATHS;
  readonly gradientId = `ts-acklet-blue-grad-${++nextLogoGradId}`;
}
