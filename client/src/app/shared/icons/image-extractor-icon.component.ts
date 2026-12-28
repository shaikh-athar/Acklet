import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { COMPOSED_ICON_BASE_CSS } from './composed-icon-host.styles';

/** Image Extractor (Color Studio sub-tool): precision crop frame sampling a color droplet. */
@Component({
  selector: 'app-image-extractor-icon',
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
      <path d="M6 2v14a2 2 0 0 0 2 2h3" />
      <path d="M18 10V8a2 2 0 0 0-2-2H2" />
      <path
        class="ci-anim-part ci-pulse-scale"
        d="M17.5 12.5c-2.2 2.7-3.5 4.4-3.5 6a3.5 3.5 0 0 0 7 0c0-1.6-1.3-3.3-3.5-6z"
      />
    </svg>
  `,
  styles: [COMPOSED_ICON_BASE_CSS],
})
export class ImageExtractorIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
