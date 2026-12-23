import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { BookImageIcon } from 'ng-animated-icons';

import { TranslocoPipe } from '@jsverse/transloco';
/** Photo Metadata Viewer & Remover: ng-animated-icons `book-image` animated icon. */
@Component({
  selector: 'app-photo-metadata-icon',
  standalone: true,
  imports: [BookImageIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <i-book-image
      [size]="size()"
      [strokeWidth]="2"
      [animate]="active()"
      aria-hidden="true"
    />
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        line-height: 0;
        color: inherit;
        flex-shrink: 0;
      }
      :host ::ng-deep svg {
        display: block;
      }
      :host ::ng-deep .book-image-icon.animate {
        animation-duration: 360ms !important;
      }
      @media (prefers-reduced-motion: reduce) {
        :host ::ng-deep .book-image-icon.animate {
          animation: none !important;
          transform: none !important;
        }
      }
    `,
  ],
})
export class PhotoMetadataIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
