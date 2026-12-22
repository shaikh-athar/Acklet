// apps/tool-temp-email/src/temp-email.component.ts
import { Component, inject, OnInit, OnDestroy, ChangeDetectionStrategy, signal, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TempEmailService } from './services/temp-email.service';
import { AddressBarComponent } from './components/address-bar/address-bar.component';
import { InboxListComponent } from './components/inbox-list/inbox-list.component';
import { EmailViewerComponent } from './components/email-viewer/email-viewer.component';
import { CustomAddressModalComponent } from './components/custom-address-modal/custom-address-modal.component';
import { QrModalComponent } from './components/qr-modal/qr-modal.component';
import { LinkPreviewModalComponent } from './components/link-preview-modal/link-preview-modal.component';
import { WipeDataModalComponent } from './components/wipe-data-modal/wipe-data-modal.component';
import { TsIconComponent, ToolI18nService, ToastService } from '@acklet/tool-shell';
import {
  OperationConfig,
  applyOperationSeoTags,
  resolveActiveOperationFromLocation,
} from '@acklet/shared';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-temp-email-tool',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    AddressBarComponent,
    InboxListComponent,
    EmailViewerComponent,
    CustomAddressModalComponent,
    QrModalComponent,
    LinkPreviewModalComponent,
    WipeDataModalComponent,
    TsIconComponent, TranslocoPipe
  ],
  templateUrl: './temp-email.component.html',
  styleUrls: ['./temp-email.component.css']
})
export class TempEmailComponent implements OnInit, OnDestroy {
  readonly emailService = inject(TempEmailService);
  readonly i18n = inject(ToolI18nService);
  private readonly toastService = inject(ToastService, { optional: true });
  readonly activeOperation: OperationConfig | null = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'temp-email' ? op : null;
  })();

  readonly showCustomModal = signal<boolean>(false);
  readonly showQrModal = signal<boolean>(false);
  readonly showWipeModal = signal<boolean>(false);

  constructor() {
    effect(() => {
      const err = this.emailService.error();
      if (err) {
        this.toastService?.error(err);
        this.emailService.error.set(null);
      }
    });

    effect(() => {
      this.i18n.locale();
      if (!this.activeOperation) {
        this.i18n.applyDocumentMeta('tempEmail.seo.title', 'tempEmail.seo.description');
      }
    });
  }

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'temp-email') {
      applyOperationSeoTags(this.activeOperation);
      this.applyOperationPrefill(this.activeOperation.prefill);
    }
    this.emailService.initialize();
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (typeof prefill['showCustomModal'] === 'boolean') {
      this.showCustomModal.set(prefill['showCustomModal']);
    }
  }

  ngOnDestroy(): void {
    this.emailService.cleanup();
  }

  onSelectMessage(id: string): void {
    this.emailService.openMessage(id);
  }

  onBackToList(): void {
    this.emailService.closeMessage();
  }

  onDeleteMessage(id: string): void {
    this.emailService.deleteMessage(id);
  }

  async onConfirmWipe(): Promise<void> {
    await this.emailService.wipeAllData();
    this.showWipeModal.set(false);
  }
}
