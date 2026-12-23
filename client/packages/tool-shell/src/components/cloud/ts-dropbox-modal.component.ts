import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { CloudDropboxService } from '../../services/cloud-dropbox.service';
import { CloudGoogleDriveService } from '../../services/cloud-google-drive.service';
import { CloudOneDriveService } from '../../services/cloud-onedrive.service';
import { CloudProviderId } from '../../services/cloud-accept-filter';
import { CloudFilePickerComponent } from './cloud-file-picker.component';
import { AckletClipboardPickerComponent } from './acklet-clipboard-picker.component';

import { TranslocoPipe } from '@jsverse/transloco';
/**
 * Global modal host mounted inside TsShellComponent for backward compatibility.
 * Preserves the closing provider/mode snapshot while exit transitions play so closing never flashes another provider.
 */
@Component({
  selector: 'ts-dropbox-modal, ts-cloud-modal',
  standalone: true,
  imports: [CommonModule, CloudFilePickerComponent, AckletClipboardPickerComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <cloud-file-picker
      [open]="activeProvider() !== null"
      [provider]="renderedProvider()"
      [mode]="renderedMode()"
      [accept]="renderedAccept()"
      [multiple]="renderedMultiple()"
    />
    <acklet-clipboard-picker />
  `
})
export class TsDropboxModalComponent {
  readonly dropbox = inject(CloudDropboxService);
  readonly googleDrive = inject(CloudGoogleDriveService);
  readonly oneDrive = inject(CloudOneDriveService);

  readonly activeProvider = computed<CloudProviderId | null>(() => {
    if (this.googleDrive.activeModal()) return 'google';
    if (this.dropbox.activeModal()) return 'dropbox';
    if (this.oneDrive.activeModal()) return 'onedrive';
    return null;
  });

  readonly activeMode = computed<'import' | 'export' | null>(() =>
    this.googleDrive.activeModal() ?? this.dropbox.activeModal() ?? this.oneDrive.activeModal()
  );

  readonly activeAccept = computed<readonly string[]>(() => {
    if (this.googleDrive.activeModal()) return this.googleDrive.acceptFilters();
    if (this.dropbox.activeModal()) return this.dropbox.acceptExtensions();
    if (this.oneDrive.activeModal()) return this.oneDrive.acceptFilters();
    return [];
  });

  readonly activeMultiple = computed<boolean>(() => {
    if (this.googleDrive.activeModal()) return this.googleDrive.multipleSelect();
    if (this.dropbox.activeModal()) return this.dropbox.multipleSelect();
    if (this.oneDrive.activeModal()) return this.oneDrive.multipleSelect();
    return true;
  });

  // Retained during exit transitions so closing Dropbox/OneDrive never swaps to fallback Google UI mid-animation
  readonly renderedProvider = signal<CloudProviderId>('google');
  readonly renderedMode = signal<'import' | 'export'>('import');
  readonly renderedAccept = signal<readonly string[]>([]);
  readonly renderedMultiple = signal<boolean>(true);

  constructor() {
    effect(() => {
      const prov = this.activeProvider();
      if (prov !== null) {
        this.renderedProvider.set(prov);
        this.renderedMode.set(this.activeMode() ?? 'import');
        this.renderedAccept.set(this.activeAccept());
        this.renderedMultiple.set(this.activeMultiple());
      }
    });
  }
}
