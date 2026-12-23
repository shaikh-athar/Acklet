import { Component, ChangeDetectionStrategy, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IconComponent } from '../../../app/shared/components/icon/icon';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-json-lens-share-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent, TranslocoPipe],
  template: `
    @if (isOpen()) {
      <div class="modal-overlay" (click)="closeModal.emit()">
        <div class="share-modal" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-title-group">
              <app-icon name="wand" class="icon-sm share-title-icon"></app-icon>
              <h3>{{ 'datalens.dataLensShareModal.sharePayloadArchitecture' | transloco }}</h3>
            </div>
            <button class="icon-nav-btn" (click)="closeModal.emit()">
              <app-icon name="close" class="icon-xs"></app-icon>
            </button>
          </div>

          <div class="modal-body">
            <!-- Warning Banner -->
            <div class="share-warning-banner">
              <app-icon name="shield-alert" class="icon-xs warning-icon"></app-icon>
              <div class="warning-text">
                <strong>{{ 'datalens.dataLensShareModal.privacySecretsWarning' | transloco }}</strong>
                <span>{{ 'datalens.dataLensShareModal.jsonPayloadsFrequentlyContainApiKeys' | transloco }}</span>
              </div>
            </div>

            <!-- Expiration Options -->
            <div class="form-group">
              <label class="form-label">{{ 'datalens.dataLensShareModal.linkExpiration' | transloco }}</label>
              <select class="expiration-select" [(ngModel)]="expiration">
                <option value="1h">{{ 'datalens.dataLensShareModal.privateLinkExpiresIn1Hour' | transloco }}</option>
                <option value="24h">{{ 'datalens.dataLensShareModal.privateLinkExpiresIn24Hours' | transloco }}</option>
                <option value="7d">{{ 'datalens.dataLensShareModal.privateLinkExpiresIn7Days' | transloco }}</option>
              </select>
            </div>

            <!-- Generated Link Preview -->
            @if (generatedLink()) {
              <div class="link-result-box">
                <input type="text" readonly [value]="generatedLink()" class="link-input" />
                <button class="btn-copy-share" (click)="copyShareLink()">
                  <app-icon [name]="copied() ? 'check' : 'copy'" class="icon-xs"></app-icon>
                  {{ copied() ? 'Copied' : 'Copy' }}
                </button>
              </div>
            }
          </div>

          <div class="modal-footer">
            <button class="action-btn btn-secondary" (click)="closeModal.emit()">{{ 'common.actions.cancel' | transloco }}</button>
            <button class="action-btn btn-primary" (click)="generateLink()">{{ 'datalens.dataLensShareModal.createShareLink' | transloco }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styleUrls: ['../data-lens.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JsonLensShareModalComponent {
  isOpen = input<boolean>(false);
  closeModal = output<void>();
  triggerToast = output<string>();

  expiration: string = '24h';
  generatedLink = signal<string>('');
  copied = signal<boolean>(false);



  generateLink() {
    const dummyHash = Math.random().toString(36).substring(2, 12);
    const link = `https://acklet.dev/share/jsonlens#${dummyHash}?exp=${this.expiration}`;
    this.generatedLink.set(link);
    this.triggerToast.emit('✓ Shareable private link generated');
  }

  copyShareLink() {
    const link = this.generatedLink();
    if (!link) return;
    navigator.clipboard.writeText(link).then(() => {
      this.copied.set(true);
      this.triggerToast.emit('✓ Share link copied to clipboard');
      setTimeout(() => this.copied.set(false), 2000);
    });
  }
}
