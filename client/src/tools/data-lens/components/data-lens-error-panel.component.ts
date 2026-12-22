import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { JsonLensResult } from '../services/data-lens.service';
import { IconComponent } from '../../../app/shared/components/icon/icon';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-json-lens-error-panel',
  standalone: true,
  imports: [CommonModule, IconComponent, TranslocoPipe],
  template: `
    @if (result(); as res) {
      @if (!res.success) {
        <div class="compact-error-panel">
          <div class="error-badge-icon">
            <app-icon name="shield-alert" class="icon-xs"></app-icon>
          </div>
          <div class="error-main-info">
            <div class="error-title-row">
              <strong>{{ 'datalens.dataLensErrorPanel.invalidJson' | transloco }}</strong>
              @if (res.errorLine) {
                <span class="error-location-tag">{{ 'datalens.dataLensErrorPanel.lineColumn' | transloco : { v0: (res.errorLine), v1: (res.errorColumn) } }}</span>
              }
            </div>
            <div class="error-explanation">{{ res.errorExplanation || res.error }}</div>
          </div>
          <div class="error-actions">
            <button class="err-action-btn" (click)="goToErrorClick.emit()">{{ 'datalens.dataLensErrorPanel.goToError' | transloco }}</button>
            @if (res.repairedJson) {
              <button class="btn-fix-sm" (click)="fixClick.emit()">
                <app-icon name="wand-2" class="icon-xs"></app-icon>
                {{ 'datalens.dataLensErrorPanel.smartAutoFix' | transloco }}
              </button>
            }
          </div>
        </div>
      }
    }
  `,
  styleUrls: ['../data-lens.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JsonLensErrorPanelComponent {
  result = input<JsonLensResult | null>(null);
  
  goToErrorClick = output<void>();
  fixClick = output<void>();
}
