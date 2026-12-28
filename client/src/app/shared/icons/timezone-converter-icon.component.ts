import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** Time Zone Converter: Lucide globe-clock icon matching the 24-unit grid. */
@Component({
  selector: 'app-timezone-converter-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      viewBox="0 0 24 24"
      [attr.width]="size()"
      [attr.height]="size()"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="acklet-composed-svg"
      [class.is-active]="active()"
    >
      <path d="M15.5 15.758A14.5 14.5 0 0 1 12.001 22A10 10 0 0 1 9.5 2.316" />
      <path d="M2 12h7.5" />
      <path d="M21.678 14.5a10 10 0 0 1-9.677 7.5a14.48 14.48 0 0 1-4.009-10a16 16 0 0 1 .307-3" />
      <g class="ci-anim-part ci-globe-clock-dial">
        <circle cx="17" cy="7" r="5" />
        <path d="M17 5.5v1.7l1 .625" class="ci-anim-part ci-globe-clock-hand" />
      </g>
    </svg>
  `,
  styles: [
    COMPOSED_ICON_BASE_CSS,
    `
      .ci-globe-clock-dial {
        transform-box: view-box;
        transform-origin: 17px 7px;
      }
      .ci-globe-clock-hand {
        transform-box: view-box;
        transform-origin: 17px 7.2px;
      }
      :host(:hover) .ci-globe-clock-hand,
      :host(:focus-visible) .ci-globe-clock-hand,
      .is-active .ci-globe-clock-hand {
        transform: rotate(30deg);
      }
      @media (prefers-reduced-motion: reduce) {
        .ci-globe-clock-hand {
          transform: none !important;
        }
      }
    `,
  ],
})
export class TimezoneConverterIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
