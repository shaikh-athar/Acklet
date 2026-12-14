import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** File Converter: document sheet notched cleanly for bidirectional format-swap arrows. */
@Component({
  selector: 'app-file-converter-icon',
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
      <path d="M11 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v3" />
      <path d="M14 2v5a1 1 0 0 0 1 1h5" />
      <path d="M10 9H8" />
      <path d="M12 13H8" />
      <g class="ci-anim-part ci-nudge-right">
        <path d="M14 15h7" />
        <path d="m18.5 12.5 2.5 2.5-2.5 2.5" />
      </g>
      <g class="ci-anim-part ci-nudge-left">
        <path d="M21 20h-7" />
        <path d="m16.5 17.5-2.5 2.5 2.5 2.5" />
      </g>
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class FileConverterIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
