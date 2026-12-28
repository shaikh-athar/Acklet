import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** Resume ATS Checker: CV/resume sheet with candidate profile, lines, and verified ATS check badge. */
@Component({
  selector: 'app-resume-checker-icon',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      viewBox="0 0 24 24"
      [attr.width]="size()"
      [attr.height]="size()"
      fill="none"
      stroke="currentColor"
      stroke-width="1.9"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class="acklet-composed-svg"
      [class.is-active]="active()"
    >
      <path d="M11 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v3" />
      <path d="M13 3v5h5" />
      <circle cx="9.2" cy="8.5" r="1.5" />
      <path d="M7.2 12.2a2.4 2.4 0 0 1 4 0" />
      <path d="M7.5 15.5h3.5" />
      <g class="ci-anim-part ci-nudge-right">
        <circle cx="16.5" cy="16.5" r="4.5" />
        <path d="m14.8 16.6 1.2 1.2 2.3-2.4" />
      </g>
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class ResumeCheckerIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
