import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** PDF Compress: archive document notched for opposing vertical squeeze arrows. */
@Component({
  selector: 'app-pdf-compress-icon',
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
      <path d="M11 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v2.5" />
      <path d="M14 2v5a1 1 0 0 0 1 1h5" />
      <path d="M9 7V6" />
      <path d="M9 12v-1" />
      <path d="M9 17v-1" />
      <path d="M14 17.5h7" />
      <g class="ci-anim-part ci-split-down">
        <path d="M17.5 11.5v3.5" />
        <path d="m15.5 13 2 2 2-2" />
      </g>
      <g class="ci-anim-part ci-split-up">
        <path d="M17.5 23v-3" />
        <path d="m15.5 21.5 2-2 2 2" />
      </g>
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class PdfCompressIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
