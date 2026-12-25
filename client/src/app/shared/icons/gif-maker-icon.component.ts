import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** GIF Maker: rounded frame badge with crisp sparkle animation inside a 24x24 viewport. */
@Component({
  selector: 'app-gif-maker-icon',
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
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M9.5 10H7.8a1.3 1.3 0 0 0-1.3 1.3v1.4A1.3 1.3 0 0 0 7.8 14h1.7v-1.8h-1" />
      <path d="M12.2 10v4" />
      <path d="M15 14v-4h2.2" />
      <path d="M15 12h1.6" />
      <g class="ci-anim-part ci-nudge-up">
        <path d="M19 3v2" />
        <path d="M21 5h-2" />
      </g>
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class GifMakerIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
