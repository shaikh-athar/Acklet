import { Component, ChangeDetectionStrategy, input, output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CloudDropboxService } from '../../services/cloud-dropbox.service';
import { CloudGoogleDriveService } from '../../services/cloud-google-drive.service';
import { CloudOneDriveService } from '../../services/cloud-onedrive.service';
import { CLOUD_BRAND_ICONS } from '../icon/cloud-brand-icons';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'ts-dropbox-button, ts-cloud-button',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      type="button"
      class="ts-dbx-inline-btn"
      [disabled]="disabled()"
      [title]="label()"
      (click)="onClick()"
    >
      @if (provider() === 'google') {
        <img [src]="brandIcons.googleDrive" width="15" height="15" alt="" aria-hidden="true" class="ts-dbx-brand-img" />
      } @else if (provider() === 'onedrive') {
        <img [src]="brandIcons.oneDrive" width="15" height="15" alt="" aria-hidden="true" class="ts-dbx-brand-img" />
      } @else {
        <img [src]="brandIcons.dropbox" width="15" height="15" alt="" aria-hidden="true" class="ts-dbx-brand-img" />
      }
      <span>{{ label() }}</span>
    </button>
  `,
  styles: [`
    .ts-dbx-inline-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 11px;
      border-radius: 8px;
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.28));
      background: var(--ts-surface-inset, rgba(148, 163, 184, 0.08));
      color: var(--text-primary, inherit);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 140ms ease, background 140ms ease;
    }

    .ts-dbx-inline-btn:hover:not(:disabled) {
      border-color: rgba(0, 97, 255, 0.45);
      background: rgba(0, 97, 255, 0.08);
    }

    .ts-dbx-inline-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .ts-dbx-brand-img {
      width: 15px;
      height: 15px;
      object-fit: contain;
      flex-shrink: 0;
      display: block;
    }
  `]
})
export class TsDropboxButtonComponent {
  readonly brandIcons = CLOUD_BRAND_ICONS;
  readonly i18n = inject(ToolI18nService);
  readonly cloudDropbox = inject(CloudDropboxService);
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService);
  readonly cloudOneDrive = inject(CloudOneDriveService);

  readonly provider = input<'dropbox' | 'google' | 'onedrive'>('dropbox');
  readonly mode = input<'import' | 'export'>('import');
  readonly label = input<string>('Dropbox');
  readonly acceptExtensions = input<readonly string[]>([]);
  readonly multiple = input<boolean>(true);
  readonly disabled = input<boolean>(false);

  readonly filesImported = output<File[]>();
  readonly exportRequested = output<void>();

  async onClick(): Promise<void> {
    if (this.mode() === 'export') {
      this.exportRequested.emit();
      return;
    }
    const files = this.provider() === 'google'
      ? await this.cloudGoogleDrive.openImportPicker({
          title: this.i18n.t('shell.cloud.importFromGoogleDrive'),
          acceptExtensions: this.acceptExtensions(),
          multiple: this.multiple()
        })
      : this.provider() === 'onedrive'
        ? await this.cloudOneDrive.openImportPicker({
            title: this.i18n.t('shell.cloud.importFromOneDrive'),
            acceptExtensions: this.acceptExtensions(),
            multiple: this.multiple()
          })
        : await this.cloudDropbox.openImportPicker({
            acceptExtensions: this.acceptExtensions(),
            multiple: this.multiple()
          });
    if (files.length > 0) {
      this.filesImported.emit(files);
    }
  }
}
