import { Component, ChangeDetectionStrategy, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IconComponent } from '../../../app/shared/components/icon/icon';

import { TranslocoPipe } from '@jsverse/transloco';
export interface JsonLensSettings {
  indent: number | string;
  wordWrap: boolean;
  lineNumbers: boolean;
  autoValidate: boolean;
  formatOnPaste: boolean;
  theme: 'dark' | 'light' | 'system';
  enableHistory: boolean;
}

@Component({
  selector: 'app-json-lens-settings-drawer',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent, TranslocoPipe],
  template: `
    @if (isOpen()) {
      <div class="settings-drawer-overlay" (click)="closeDrawer.emit()">
        <div class="settings-drawer" (click)="$event.stopPropagation()">
          <!-- Header -->
          <div class="drawer-header">
            <div class="drawer-title-group">
              <h3>{{ 'datalens.dataLensSettingsDrawer.workspaceSettings' | transloco }}</h3>
              <span class="settings-subtitle">{{ 'datalens.dataLensSettingsDrawer.configureEditorBehaviorPreferences' | transloco }}</span>
            </div>
            <button class="icon-nav-btn" (click)="closeDrawer.emit()">
              <app-icon name="close" class="icon-xs"></app-icon>
            </button>
          </div>

          <!-- Body -->
          <div class="drawer-content">
            <!-- Theme Section (Section 42) -->
            <div class="settings-section">
              <div class="section-title">
                <app-icon name="palette" class="icon-xs"></app-icon>
                {{ 'datalens.dataLensSettingsDrawer.theme' | transloco }}
              </div>
              <div class="theme-options-grid">
                <button
                  class="theme-option-btn"
                  [class.active]="settings().theme === 'system'"
                  (click)="updateTheme('system')"
                >
                  {{ 'common.status.system' | transloco }}
                </button>
                <button
                  class="theme-option-btn"
                  [class.active]="settings().theme === 'dark'"
                  (click)="updateTheme('dark')"
                >
                  {{ 'datalens.dataLensSettingsDrawer.dark' | transloco }}
                </button>
                <button
                  class="theme-option-btn"
                  [class.active]="settings().theme === 'light'"
                  (click)="updateTheme('light')"
                >
                  {{ 'datalens.dataLensSettingsDrawer.light' | transloco }}
                </button>
              </div>
            </div>

            <!-- Editor Options (Section 43) -->
            <div class="settings-section">
              <div class="section-title">
                <app-icon name="ruler" class="icon-xs"></app-icon>
                {{ 'datalens.dataLensSettingsDrawer.editorSettings' | transloco }}
              </div>

              <!-- Indentation -->
              <div class="setting-row">
                <label class="setting-label">{{ 'datalens.dataLensSettingsDrawer.defaultIndentation' | transloco }}</label>
                <select class="setting-select" [ngModel]="settings().indent" (ngModelChange)="updateIndent($event)">
                  <option [ngValue]="1">{{ 'datalens.dataLens.k1Space' | transloco }}</option>
                  <option [ngValue]="2">{{ 'datalens.dataLens.k2Spaces' | transloco }}</option>
                  <option [ngValue]="3">{{ 'datalens.dataLens.k3Spaces' | transloco }}</option>
                  <option [ngValue]="4">{{ 'datalens.dataLens.k4Spaces' | transloco }}</option>
                  <option [ngValue]="'\t'">{{ 'datalens.dataLens.tabs' | transloco }}</option>
                </select>
              </div>

              <!-- Word Wrap -->
              <div class="setting-row">
                <div class="setting-text">
                  <span class="setting-label">{{ 'datalens.dataLensSettingsDrawer.wordWrap' | transloco }}</span>
                  <span class="setting-desc">{{ 'datalens.dataLensSettingsDrawer.wrapLongJsonLinesInThe' | transloco }}</span>
                </div>
                <input type="checkbox" [ngModel]="settings().wordWrap" (ngModelChange)="updateWordWrap($event)" />
              </div>

              <!-- Line Numbers -->
              <div class="setting-row">
                <div class="setting-text">
                  <span class="setting-label">{{ 'datalens.dataLensSettingsDrawer.lineNumbers' | transloco }}</span>
                  <span class="setting-desc">{{ 'datalens.dataLensSettingsDrawer.showGutterLineNumbers' | transloco }}</span>
                </div>
                <input type="checkbox" [ngModel]="settings().lineNumbers" (ngModelChange)="updateLineNumbers($event)" />
              </div>

              <!-- Auto Validate -->
              <div class="setting-row">
                <div class="setting-text">
                  <span class="setting-label">{{ 'datalens.dataLensSettingsDrawer.autoValidate' | transloco }}</span>
                  <span class="setting-desc">{{ 'datalens.dataLensSettingsDrawer.validatePayloadOnTypingWith300ms' | transloco }}</span>
                </div>
                <input type="checkbox" [ngModel]="settings().autoValidate" (ngModelChange)="updateAutoValidate($event)" />
              </div>

              <!-- Format on Paste -->
              <div class="setting-row">
                <div class="setting-text">
                  <span class="setting-label">{{ 'datalens.dataLensSettingsDrawer.formatOnPaste' | transloco }}</span>
                  <span class="setting-desc">{{ 'datalens.dataLensSettingsDrawer.automaticallyFormatJsonWhenPasted' | transloco }}</span>
                </div>
                <input type="checkbox" [ngModel]="settings().formatOnPaste" (ngModelChange)="updateFormatOnPaste($event)" />
              </div>

              <!-- Enable Local History -->
              <div class="setting-row">
                <div class="setting-text">
                  <span class="setting-label">{{ 'datalens.dataLensSettingsDrawer.enableLocalHistory' | transloco }}</span>
                  <span class="setting-desc">{{ 'datalens.dataLensSettingsDrawer.saveRecentPayloadsInIndexeddb' | transloco }}</span>
                </div>
                <input type="checkbox" [ngModel]="settings().enableHistory" (ngModelChange)="updateEnableHistory($event)" />
              </div>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styleUrls: ['../data-lens.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class JsonLensSettingsDrawerComponent {
  isOpen = input<boolean>(false);
  settings = input<JsonLensSettings>({
    indent: 2,
    wordWrap: true,
    lineNumbers: true,
    autoValidate: true,
    formatOnPaste: true,
    theme: 'dark',
    enableHistory: true
  });

  closeDrawer = output<void>();
  settingsChange = output<Partial<JsonLensSettings>>();

  updateTheme(theme: 'dark' | 'light' | 'system') {
    this.settingsChange.emit({ theme });
  }

  updateIndent(indent: number | string) {
    this.settingsChange.emit({ indent });
  }

  updateWordWrap(wordWrap: boolean) {
    this.settingsChange.emit({ wordWrap });
  }

  updateLineNumbers(lineNumbers: boolean) {
    this.settingsChange.emit({ lineNumbers });
  }

  updateAutoValidate(autoValidate: boolean) {
    this.settingsChange.emit({ autoValidate });
  }

  updateFormatOnPaste(formatOnPaste: boolean) {
    this.settingsChange.emit({ formatOnPaste });
  }

  updateEnableHistory(enableHistory: boolean) {
    this.settingsChange.emit({ enableHistory });
  }
}
