import { Component, ChangeDetectionStrategy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-json-lens-privacy-modal',
  standalone: true,
  imports: [CommonModule, TranslocoPipe],
  template: `
    @if (isOpen()) {
      <div class="modal-overlay" (click)="closeModal()">
        <div class="privacy-modal" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <h3>{{ 'datalens.dataLensPrivacyModal.clientSidePrivacyGuarantee' | transloco }}</h3>
            <button class="icon-nav-btn" (click)="closeModal()">✕</button>
          </div>
          <div class="modal-body">
            <p class="privacy-main-text">
              <strong>{{ 'datalens.dataLensPrivacyModal.processedEntirelyInYourBrowser' | transloco }}</strong> {{ 'datalens.dataLensPrivacyModal.yourJsonIsNeverUploadedTo' | transloco }}
            </p>
            <div class="privacy-explanation-box">
              <strong>{{ 'datalens.dataLensPrivacyModal.howItWorks' | transloco }}</strong>
              <ul>
                <li>{{ 'datalens.dataLensPrivacyModal.formattingValidationAstTreeParsingAnalyt' | transloco }}</li>
                <li>{{ 'datalens.dataLensPrivacyModal.yourPayloadsStayInYourLocal' | transloco }}</li>
              </ul>
            </div>
            <div class="privacy-notice">
              {{ 'datalens.dataLensPrivacyModal.onlyFeaturesClearlyLabeledAsCloud' | transloco }}
            </div>
          </div>
          <div class="modal-footer">
            <button class="action-btn btn-primary" (click)="closeModal()">{{ 'datalens.dataLensPrivacyModal.gotIt' | transloco }}</button>
          </div>
        </div>
      </div>
    }
  `,
  styleUrls: ['../data-lens.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JsonLensPrivacyModalComponent {
  isOpen = signal<boolean>(false);

  openModal() {
    this.isOpen.set(true);
  }

  closeModal() {
    this.isOpen.set(false);
  }
}
