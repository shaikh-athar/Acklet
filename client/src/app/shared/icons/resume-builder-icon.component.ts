import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** Resume Builder: clean single-column document mark inside a 24x24 frame. */
@Component({
  selector: 'app-resume-builder-icon',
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <g class="ci-anim-part ci-nudge-right">
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </g>
      <path d="M8 9h2" />
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class ResumeBuilderIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
