import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** PDF Split: document sheet divided cleanly across a dashed horizontal split line. */
@Component({
  selector: 'app-pdf-split-icon',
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
      <g class="ci-anim-part ci-split-up">
        <path d="M4 9V4a2 2 0 0 1 2-2h8l5 5v2" />
        <path d="M14 2v5h5" />
      </g>
      <path d="M2 12h3" />
      <path d="M9 12h6" />
      <path d="M19 12h3" />
      <g class="ci-anim-part ci-split-down">
        <path d="M4 15v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
      </g>
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class PdfSplitIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
