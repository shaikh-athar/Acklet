import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FileStackIcon } from 'ng-animated-icons';

import { TranslocoPipe } from '@jsverse/transloco';
/** PDF Merge: ng-animated-icons `file-stack` animated icon. */
@Component({
  selector: 'app-pdf-merge-icon',
  standalone: true,
  imports: [FileStackIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <i-file-stack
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
      @media (prefers-reduced-motion: reduce) {
        :host ::ng-deep .file-top,
        :host ::ng-deep .file-bottom {
          transition: none !important;
          transform: none !important;
        }
      }
    `,
  ],
})
export class PdfMergeIconComponent {
  readonly size = input<number>(24);
  readonly active = input<boolean>(false);
}
