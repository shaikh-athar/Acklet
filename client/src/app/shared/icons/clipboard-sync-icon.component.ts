import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** Online Clipboard: clipboard frame seamlessly integrated with circular sync arrows. */
@Component({
  selector: 'app-clipboard-sync-icon',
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
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v3" />
      <path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4.5" />
      <path d="M8 10h6" />
      <path d="M8 14h2.5" />
      <g class="ci-anim-part ci-spin-half">
        <path d="M21 15a4 4 0 0 0-6.5-1" />
        <path d="M21 12.5V15h-2.5" />
        <path d="M13 19a4 4 0 0 0 6.5 1" />
        <path d="M13 21.5V19h2.5" />
      </g>
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class ClipboardSyncIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
