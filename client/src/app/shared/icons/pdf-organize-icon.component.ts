import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** PDF Organize: notched PDF document with page-order cards and opposing reorder arrows. */
@Component({
  selector: 'app-pdf-organize-icon',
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
      <path d="M10.5 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v2" />
      <path d="M14 2v5a1 1 0 0 0 1 1h5" />
      <rect x="7" y="8.5" width="3.5" height="4" rx="0.8" class="ci-anim-part ci-split-down" />
      <rect x="7" y="15" width="3.5" height="4" rx="0.8" class="ci-anim-part ci-split-up" />
      <g class="ci-anim-part ci-split-up">
        <path d="M14.5 21.5v-8" />
        <path d="m13 15 1.5-1.5L16 15" />
      </g>
      <g class="ci-anim-part ci-split-down">
        <path d="M20 13.5v8" />
        <path d="m18.5 20 1.5 1.5L21.5 20" />
      </g>
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class PdfOrganizeIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
