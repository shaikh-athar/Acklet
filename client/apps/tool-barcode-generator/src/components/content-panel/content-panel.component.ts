// apps/tool-barcode-generator/src/components/content-panel/content-panel.component.ts
import {
  Component,
  input,
  output,
  model,
  computed,
  signal,
  inject,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TsIconComponent, ToolI18nService } from '@acklet/tool-shell';
import { getToolUrl, hasI18nKey, tKey } from '@acklet/shared';
import {
  BarcodeFormat,
  FormatPerOptions,
  BarcodeValidationResult
} from '../../models/barcode.models';
import { BARCODE_REGISTRY, detectFormatSuggestion } from '../../config/barcode-registry';
import { RETAIL_NOTICE } from '../../config/barcode-catalog.config';
import { BarcodeFormatPickerComponent } from '../format-picker/format-picker.component';
import {
  PayloadMode,
  TempContentType,
  ExpiryMode,
  TempCodeRecord
} from '../../models/temp-code.models';
import { TEMP_CODE_CONFIG } from '../../config/temp-code.config';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-barcode-content-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent, BarcodeFormatPickerComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="content-panel-body">
      <!-- 1. Barcode Name Input Field -->
      <div class="form-row">
        <div class="form-label-row">
          <label for="barcode-name-input" class="form-label">
            <span>{{ 'barcode-generator.contentPanel.barcodeName' | transloco }}</span>
            <span class="label-hint">{{ 'barcode-generator.contentPanel.forExportFiles' | transloco }}</span>
          </label>
        </div>
        <div class="input-wrapper">
          <ts-icon name="file-text" class="input-leading-icon" />
          <input
            id="barcode-name-input"
            type="text"
            class="ts-input-field"
            [placeholder]="'barcode-generator.contentPanel.barcode1Placeholder' | transloco"
            [ngModel]="barcodeName()"
            (ngModelChange)="barcodeName.set($event)"
            maxlength="60"
          />
          @if (barcodeName()) {
            <button
              type="button"
              class="clear-input-btn"
              (click)="barcodeName.set('')"
              [attr.aria-label]="'barcode-generator.contentPanel.clearBarcodeNameAria' | transloco"
            >
              <ts-icon name="x" [size]="14" />
            </button>
          }
        </div>
      </div>

      <!-- 2. Symbology Format Picker -->
      <div class="form-row">
        <label class="form-label">
          <span>{{ 'barcode-generator.bulkPanel.format' | transloco }}</span>
          <span class="label-hint">{{ categoryKey(formatItem()?.category || 'Standard') | transloco }}</span>
        </label>
        <app-format-picker
          [value]="format()"
          [variant]="formatOptions().variant || ''"
          [onlyTemporary]="false"
          (formatChange)="onFormatSelect($event)"
          (variantChange)="onVariantChange($event)"
        />
      </div>

      <!-- 2b. Temporary code switch row -->
      <div class="temporary-toggle-row">
        <div class="toggle-text-col">
          <label for="temp-code-toggle" class="toggle-title-label">{{ 'barcode-generator.contentPanel.temporaryCode' | transloco }}</label>
          <span class="toggle-helper-text">{{ 'barcode-generator.bulkPanel.stopsWorkingAfterTheTimeYou' | transloco }}</span>
        </div>
        <label class="ts-switch">
          <input
            id="temp-code-toggle"
            type="checkbox"
            [checked]="isTemporary()"
            (change)="onToggleTemporary($event)"
          />
          <span class="ts-switch-slider"></span>
        </label>
      </div>

      <!-- Temporary Expiry Section (shown ONLY when isTemporary is true) -->
      @if (isTemporary()) {
        <div class="temporary-settings-block slide-fade-in">
          <!-- Expires after -->
          <div class="form-row">
            <div class="form-label-row">
              <label class="form-label">
                <span>{{ 'barcode-generator.bulkPanel.expiresAfter' | transloco }}</span>
              </label>
              <div class="expiry-mode-toggle" role="radiogroup" [attr.aria-label]="'barcode-generator.bulkPanel.expiryStyleAria' | transloco">
                <button
                  type="button"
                  class="mini-seg-btn"
                  [class.active]="tempExpiryMode() === 'preset'"
                  (click)="tempExpiryMode.set('preset')"
                >
                  {{ 'barcode-generator.bulkPanel.presets' | transloco }}
                </button>
                <button
                  type="button"
                  class="mini-seg-btn"
                  [class.active]="tempExpiryMode() === 'custom'"
                  (click)="tempExpiryMode.set('custom')"
                >
                  {{ 'common.status.custom' | transloco }}
                </button>
              </div>
            </div>

            @if (tempExpiryMode() === 'preset') {
              <div class="presets-grid" role="radiogroup" [attr.aria-label]="'barcode-generator.bulkPanel.expiresAfterPresetsAria' | transloco">
                @for (preset of presets; track preset.id) {
                  <button
                    type="button"
                    role="radio"
                    class="preset-card-btn"
                    [class.selected]="tempPreset() === preset.id"
                    [attr.aria-checked]="tempPreset() === preset.id"
                    (click)="selectPreset(preset.id)"
                  >
                    <span class="preset-label">{{ preset.label }}</span>
                  </button>
                }
              </div>
            } @else {
              <!-- Custom: Duration vs Until -->
              <div class="custom-expiry-wrap">
                <div class="segmented-control" role="radiogroup" [attr.aria-label]="'barcode-generator.bulkPanel.customExpiryStyleAria' | transloco">
                  <button
                    type="button"
                    role="radio"
                    class="segment-btn"
                    [class.active]="tempCustomStyle() === 'duration'"
                    [attr.aria-checked]="tempCustomStyle() === 'duration'"
                    (click)="tempCustomStyle.set('duration')"
                  >
                    <span>{{ 'barcode-generator.bulkPanel.duration' | transloco }}</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    class="segment-btn"
                    [class.active]="tempCustomStyle() === 'until'"
                    [attr.aria-checked]="tempCustomStyle() === 'until'"
                    (click)="tempCustomStyle.set('until')"
                  >
                    <span>{{ 'barcode-generator.bulkPanel.until' | transloco }}</span>
                  </button>
                </div>

                @if (tempCustomStyle() === 'duration') {
                  <div class="duration-input-row">
                    <input
                      type="number"
                      min="1"
                      max="365"
                      class="ts-input-field duration-num"
                      [ngModel]="tempCustomDurationValue()"
                      (ngModelChange)="onDurationValueChange($event)"
                    />
                    <select
                      class="ts-select-field duration-unit"
                      [ngModel]="tempCustomDurationUnit()"
                      (ngModelChange)="onDurationUnitChange($event)"
                    >
                      <option value="minutes">{{ 'barcode-generator.bulkPanel.minutes' | transloco }}</option>
                      <option value="hours">{{ 'barcode-generator.bulkPanel.hours' | transloco }}</option>
                      <option value="days">{{ 'barcode-generator.bulkPanel.days' | transloco }}</option>
                    </select>
                  </div>
                } @else {
                  <div class="until-input-row">
                    <input
                      type="datetime-local"
                      class="ts-input-field until-input"
                      [ngModel]="tempCustomUntilDate()"
                      (ngModelChange)="onUntilDateChange($event)"
                    />
                  </div>
                }
              </div>
            }
          </div>

          <!-- Expiry Preview Banner -->
          <div class="expiry-preview-banner">
            <ts-icon name="clock" [size]="16" class="expiry-banner-icon" />
            <div class="expiry-banner-text">
              <span class="expiry-abs-text">{{ formattedExpiryString() }}</span>
              <span class="expiry-rel-text">{{ formattedRelativeString() }}</span>
            </div>
          </div>

          @if (expiryValidationError()) {
            <p class="error-notice-text">
              {{ expiryValidationError() }}
            </p>
          }

          <!-- Show expiry on the label Toggle -->
          <div class="label-toggle-row">
            <label class="toggle-checkbox-label">
              <input
                type="checkbox"
                class="ts-checkbox"
                [checked]="tempShowExpiryOnLabel()"
                (change)="toggleShowExpiryOnLabel()"
              />
              <span class="toggle-text">{{ 'barcode-generator.contentPanel.showExpiryOnTheLabel' | transloco }}</span>
            </label>
            <span class="label-subnote">
              {{ 'barcode-generator.contentPanel.addsValidUntilUnderTheBarcode' | transloco }}
            </span>
          </div>

          <!-- Storage Notice -->
          <p class="acklet-storage-notice">
            {{ storageNotice }}
          </p>

          <!-- Create Another CTA if code was created -->
          @if (createdRecord()) {
            <div class="create-another-wrap slide-fade-in">
              <button
                type="button"
                class="create-another-btn"
                (click)="createAnother.emit()"
              >
                <ts-icon name="plus" [size]="15" />
                <span>{{ 'barcode-generator.contentPanel.createAnotherTemporaryBarcode' | transloco }}</span>
              </button>
            </div>
          }
        </div>
      }

      <!-- 3. Value Input Field -->
      <div class="form-row">
        <div class="form-label-row">
          <label for="barcode-value-input" class="form-label">
            <span>{{ 'barcode-generator.bulkPanel.value' | transloco }}</span>
            @if (formatRuleSummary(); as rule) {
              <span class="format-rule-badge">{{ rule }}</span>
            }
          </label>

          <!-- Character counter for all formats with target or maximum length -->
          @if (charCounter(); as counter) {
            <span
              class="char-counter"
              [class.is-complete]="counter.isComplete"
              [class.is-under]="counter.isUnder"
              [class.is-over]="counter.isOver"
            >
              {{ counter.text }}
            </span>
          }
        </div>

        <div class="input-wrapper" [class.has-error]="validation().errorMessage">
          <ts-icon name="barcode" class="input-leading-icon" />
          <input
            #valueInput
            id="barcode-value-input"
            type="text"
            class="ts-input-field mono-input"
            [placeholder]="formatPlaceholder()"
            [attr.inputmode]="formatInputMode()"
            maxlength="10000"
            [ngModel]="value()"
            (input)="onNativeInput($event)"
            (beforeinput)="onBeforeValueInput($event)"
            (compositionstart)="onCompositionStart()"
            (compositionend)="onCompositionEnd($event)"
            (paste)="onValuePaste($event)"
            autocomplete="off"
            spellcheck="false"
          />
          @if (value()) {
            <button
              type="button"
              class="clear-input-btn"
              (click)="value.set('')"
              [attr.aria-label]="'barcode-generator.contentPanel.clearValueAria' | transloco"
            >
              <ts-icon name="x" [size]="14" />
            </button>
          }
        </div>

        <!-- Inline Error Message -->
        @if (validation().errorMessage) {
          <div class="field-error-message" role="alert">
            <ts-icon name="circle-alert" [size]="14" />
            <span>{{ validation().errorMessage }}</span>
          </div>
        }

        <!-- Auto Check Digit Notice -->
        @if (validation().checkDigitAdded) {
          <div class="check-digit-notice">
            <ts-icon name="check" [size]="14" class="notice-icon" />
            <span>{{ 'barcode-generator.contentPanel.checkDigitAdded' | transloco : { v0: (validation().checkDigitAdded) } }}</span>
          </div>
        }

        <!-- Quick Action Prompt Row -->
        @if (hasActionPrompts()) {
          <div class="action-prompt-row">
            @if (validation().suggestedAction === 'fix-check-digit' && validation().suggestedCheckDigit) {
              <button type="button" class="action-prompt-btn" (click)="onFixCheckDigit()">
                <ts-icon name="check" [size]="13" />
                <span>{{ 'barcode-generator.contentPanel.fixCheckDigitTo' | transloco : { v0: (validation().suggestedCheckDigit) } }}</span>
              </button>
            }
            @if (validation().suggestedAction === 'strip-non-digits') {
              <button type="button" class="action-prompt-btn" (click)="onStripNonDigits()">
                <ts-icon name="wand" [size]="13" />
                <span>{{ 'barcode-generator.contentPanel.removeNonDigits' | transloco }}</span>
              </button>
            }
            @if (validation().suggestedAction === 'prepend-zero') {
              <button type="button" class="action-prompt-btn" (click)="onPrependZero()">
                <span>{{ 'barcode-generator.contentPanel.addLeading0' | transloco }}</span>
              </button>
            }
            @if (validation().suggestedAction === 'uppercase') {
              <button type="button" class="action-prompt-btn" (click)="onUppercase()">
                <span>{{ 'barcode-generator.contentPanel.convertToUppercase' | transloco }}</span>
              </button>
            }
            @if (validation().suggestedAction === 'convert-upce') {
              <button type="button" class="action-prompt-btn" (click)="onConvertUpce()">
                <span>{{ 'barcode-generator.contentPanel.convertToUpcE' | transloco }}</span>
              </button>
            }
            @if (!validation().valid && exampleValueForVariant() && value() !== exampleValueForVariant()) {
              <button type="button" class="action-prompt-btn-secondary" (click)="onUseExample()">
                <ts-icon name="sparkles" [size]="13" />
                <span>{{ 'barcode-generator.contentPanel.tryExample' | transloco : { v0: (exampleValueForVariant()) } }}</span>
              </button>
            }
          </div>
        }

        <!-- Auto-detect Suggestion Chip -->
        @if (formatSuggestion(); as suggested) {
          @if (!dismissedSuggestions().has(suggested)) {
            <div class="suggestion-chip-banner">
              <span class="suggestion-text">{{ 'barcode-generator.contentPanel.valueMatches' | transloco : { v0: (formatLabel(suggested)) } }}</span>
              <div class="suggestion-btn-group">
                <button
                  type="button"
                  class="suggestion-switch-btn"
                  (click)="onFormatSelect(suggested)"
                >
                  {{ 'barcode-generator.contentPanel.switchTo' | transloco : { v0: (formatLabel(suggested)) } }}
                </button>
                <button
                  type="button"
                  class="suggestion-dismiss-btn"
                  (click)="onDismissSuggestion(suggested)"
                  [attr.aria-label]="'barcode-generator.contentPanel.dismissSuggestionAria' | transloco"
                  [attr.title]="'barcode-generator.contentPanel.dismissTitle' | transloco"
                >
                  <ts-icon name="x" [size]="12" />
                </button>
              </div>
            </div>
          }
        }

        <!-- Smart QR Suggestion -->
        @if (validation().suggestQr) {
          <div class="qr-suggestion-banner">
            <ts-icon name="qr-code" [size]="14" class="qr-icon" />
            <span>{{ 'barcode-generator.contentPanel.thisContentWorksBetterAsA' | transloco }}</span>
            <a [href]="qrToolUrl()" target="_blank" rel="noopener" class="qr-link">
              {{ 'barcode-generator.contentPanel.openQrGenerator' | transloco }}
            </a>
          </div>
        }

        <!-- Helper line -->
        <p class="format-helper-text">{{ formatHelperLine() }}</p>

        <!-- Plain Retail Notice -->
        @if (formatItem()?.category === 'Retail') {
          <div class="retail-compliance-box">
            <ts-icon name="info" [size]="13" class="retail-info-icon" />
            <span>{{ retailNotice | transloco }}</span>
          </div>
        }
      </div>

      <!-- 4. Format-Specific Options -->
      @if (hasFormatSpecificOptions()) {
        <div class="format-options-section">
          <span class="options-section-title">{{ 'barcode-generator.contentPanel.formatOptions' | transloco }}</span>

          <!-- Retail Add-On (EAN-13, UPC-A, ISSN) -->
          @if (supportsAddon()) {
            <div class="sub-form-row">
              <label class="sub-label" for="addon-input">{{ 'barcode-generator.contentPanel.addOnOptional2Or5' | transloco }}</label>
              <input
                id="addon-input"
                type="text"
                class="ts-input-field mono-input sub-input"
                [placeholder]="'barcode-generator.contentPanel.eG02Or54321Placeholder' | transloco"
                maxlength="5"
                inputmode="numeric"
                [ngModel]="formatOptions().addon || ''"
                (ngModelChange)="onAddonInput($event)"
                (beforeinput)="onBeforeAddonInput($event)"
              />
            </div>
          }

          <!-- Code 39: Include Check Digit -->
          @if (format() === 'code39') {
            <label class="toggle-control-label">
              <input
                type="checkbox"
                class="ts-checkbox"
                [ngModel]="formatOptions().includeCheckDigit"
                (ngModelChange)="updateFormatOption('includeCheckDigit', $event)"
              />
              <span class="toggle-text">{{ 'barcode-generator.contentPanel.calculateModulo43CheckDigit' | transloco }}</span>
            </label>
          }

          <!-- ITF-14: Bearer Bars -->
          @if (format() === 'itf14') {
            <div class="sub-form-row">
              <label class="sub-label">{{ 'barcode-generator.contentPanel.bearerBars' | transloco }}</label>
              <div class="pill-group">
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="(formatOptions().bearerBars || 'top-bottom') === 'top-bottom'"
                  (click)="updateFormatOption('bearerBars', 'top-bottom')"
                >
                  {{ 'barcode-generator.contentPanel.topAndBottom' | transloco }}
                </button>
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="formatOptions().bearerBars === 'frame'"
                  (click)="updateFormatOption('bearerBars', 'frame')"
                >
                  {{ 'barcode-generator.contentPanel.fullFrame' | transloco }}
                </button>
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="formatOptions().bearerBars === 'none'"
                  (click)="updateFormatOption('bearerBars', 'none')"
                >
                  {{ 'common.status.none' | transloco }}
                </button>
              </div>
            </div>
          }

          <!-- Interleaved 2 of 5: Auto Prepend Zero -->
          @if (format() === 'itf') {
            <label class="toggle-control-label">
              <input
                type="checkbox"
                class="ts-checkbox"
                [ngModel]="formatOptions().autoPrependZero !== false"
                (ngModelChange)="updateFormatOption('autoPrependZero', $event)"
              />
              <span class="toggle-text">{{ 'barcode-generator.contentPanel.addLeading0WhenLengthIs' | transloco }}</span>
            </label>
          }

          <!-- Codabar: Start & Stop Characters -->
          @if (format() === 'codabar') {
            <div class="codabar-guards-row">
              <div class="sub-field">
                <label class="sub-label">{{ 'barcode-generator.contentPanel.startCharacter' | transloco }}</label>
                <select
                  class="ts-select-small"
                  [ngModel]="formatOptions().codabarStart || 'A'"
                  (ngModelChange)="updateFormatOption('codabarStart', $event)"
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </div>
              <div class="sub-field">
                <label class="sub-label">{{ 'barcode-generator.contentPanel.stopCharacter' | transloco }}</label>
                <select
                  class="ts-select-small"
                  [ngModel]="formatOptions().codabarStop || 'B'"
                  (ngModelChange)="updateFormatOption('codabarStop', $event)"
                >
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                  <option value="D">D</option>
                </select>
              </div>
            </div>
          }

          <!-- Data Matrix (Phase B): Shape -->
          @if (format() === 'datamatrix') {
            <div class="sub-form-row">
              <label class="sub-label">{{ 'barcode-generator.contentPanel.shape' | transloco }}</label>
              <div class="pill-group">
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="(formatOptions().shape || 'square') === 'square'"
                  (click)="updateFormatOption('shape', 'square')"
                >
                  {{ 'barcode-generator.contentPanel.square' | transloco }}
                </button>
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="formatOptions().shape === 'rectangular'"
                  (click)="updateFormatOption('shape', 'rectangular')"
                >
                  {{ 'barcode-generator.contentPanel.rectangular' | transloco }}
                </button>
              </div>
            </div>
          }

          <!-- PDF417 (Phase B): Security Level -->
          @if (format() === 'pdf417') {
            <div class="sub-form-row">
              <label class="sub-label">{{ 'barcode-generator.contentPanel.securityLevel' | transloco }}</label>
              <div class="pill-group">
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="formatOptions().securityLevel === undefined || formatOptions().securityLevel === null"
                  (click)="updateFormatOption('securityLevel', undefined)"
                >
                  {{ 'barcode-generator.contentPanel.auto' | transloco }}
                </button>
                @for (lvl of [0, 1, 2, 3, 4, 5, 6, 7, 8]; track lvl) {
                  <button
                    type="button"
                    class="pill-btn"
                    [class.active]="formatOptions().securityLevel === lvl"
                    (click)="updateFormatOption('securityLevel', lvl)"
                  >
                    {{ 'barcode-generator.contentPanel.level' | transloco : { v0: (lvl) } }}
                  </button>
                }
              </div>
              <p class="field-hint-text">{{ 'barcode-generator.contentPanel.higherLevelsSurviveMoreDamageAnd' | transloco }}</p>
            </div>
          }

          <!-- Aztec (Phase B): Error Correction -->
          @if (format() === 'aztec') {
            <div class="sub-form-row">
              <label class="sub-label">{{ 'barcode-generator.contentPanel.errorCorrection' | transloco }}</label>
              <div class="pill-group">
                @for (ec of [10, 30, 50]; track ec) {
                  <button
                    type="button"
                    class="pill-btn"
                    [class.active]="(formatOptions().errorCorrectionPercent ?? 30) === ec"
                    (click)="updateFormatOption('errorCorrectionPercent', ec)"
                  >
                    {{ ec }}%
                  </button>
                }
              </div>
              <p class="field-hint-text">{{ 'barcode-generator.contentPanel.higherErrorCorrectionSurvivesMoreDamage' | transloco }}</p>
            </div>
          }

          <!-- MSI Plessey (Phase B): Check Digit Algorithm -->
          @if (format() === 'msi') {
            <div class="sub-form-row">
              <label class="sub-label">{{ 'barcode-generator.contentPanel.checkDigitAlgorithm' | transloco }}</label>
              <div class="pill-group">
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="(formatOptions().msiCheck || 'mod10') === 'mod10'"
                  (click)="updateFormatOption('msiCheck', 'mod10')"
                >
                  {{ 'barcode-generator.contentPanel.mod10' | transloco }}
                </button>
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="formatOptions().msiCheck === 'mod11'"
                  (click)="updateFormatOption('msiCheck', 'mod11')"
                >
                  {{ 'barcode-generator.contentPanel.mod11' | transloco }}
                </button>
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="formatOptions().msiCheck === 'mod1010'"
                  (click)="updateFormatOption('msiCheck', 'mod1010')"
                >
                  {{ 'barcode-generator.contentPanel.mod1010' | transloco }}
                </button>
                <button
                  type="button"
                  class="pill-btn"
                  [class.active]="formatOptions().msiCheck === 'none'"
                  (click)="updateFormatOption('msiCheck', 'none')"
                >
                  {{ 'common.status.none' | transloco }}
                </button>
              </div>
            </div>
          }

          <!-- GS1 DataBar Expanded Stacked: Segments per row -->
          @if (format() === 'gs1-databar' && formatOptions().variant === 'expanded-stacked') {
            <div class="sub-form-row">
              <label class="sub-label">{{ 'barcode-generator.contentPanel.segmentsPerRow' | transloco }}</label>
              <div class="pill-group">
                @for (seg of [2, 4, 6, 8]; track seg) {
                  <button
                    type="button"
                    class="pill-btn"
                    [class.active]="(formatOptions().segments ?? 4) === seg"
                    (click)="updateFormatOption('segments', seg)"
                  >
                    {{ seg }}
                  </button>
                }
              </div>
            </div>
          }

          <!-- GS1 DataBar Limited rule hint -->
          @if (format() === 'gs1-databar' && formatOptions().variant === 'limited') {
            <div class="plain-hint-box">
              <ts-icon name="info" [size]="13" />
              <span>{{ 'barcode-generator.contentPanel.limitedAcceptsGtinsStartingWith0' | transloco }}</span>
            </div>
          }

          <!-- GS1 DataBar Expanded rule hint -->
          @if (format() === 'gs1-databar' && (formatOptions().variant === 'expanded' || formatOptions().variant === 'expanded-stacked')) {
            <div class="plain-hint-box">
              <ts-icon name="info" [size]="13" />
              <span>{{ 'barcode-generator.contentPanel.useParenthesesForApplicationIdentifiersF' | transloco }}</span>
            </div>
          }
        </div>
      }

      <!-- 5. Bottom Navigation Action -->
      <div class="panel-bottom-action">
        <button
          type="button"
          class="primary-customize-btn"
          (click)="customizeClick.emit()"
        >
          <ts-icon name="sliders" [size]="16" />
          <span>{{ 'barcode-generator.contentPanel.customizeDesign' | transloco }}</span>
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .content-panel-body {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }

    @media (max-width: 639px) {
      .content-panel-body {
        gap: 16px;
      }
    }

    .form-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .form-label-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .save-separate-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      min-height: 36px;
      border-radius: 6px;
      font-size: 11.5px;
      font-weight: 500;
      cursor: pointer;
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.12));
      border: 1px solid var(--tool-accent, #3B82F6);
      color: var(--tool-accent, #3B82F6);
      transition: all var(--ts-dur-fast, 150ms) ease;
    }

    .save-separate-btn:focus-visible {
      outline: 2px solid var(--tool-accent, #2563EB) !important;
      outline-offset: 2px !important;
    }

    .save-separate-btn:hover {
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
    }

    :host-context([data-theme="light"]) .save-separate-btn {
      background: #EFF6FF;
      border-color: #3B82F6;
      color: #1D4ED8;
    }

    :host-context([data-theme="light"]) .save-separate-btn:hover {
      background: #2563EB;
      border-color: #2563EB;
      color: #FFFFFF;
    }

    .form-label {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      font-weight: 600;
      color: var(--text, #fcfcfc);
    }

    :host-context([data-theme="light"]) .form-label {
      color: #0F172A;
    }

    .label-hint {
      font-size: 11px;
      font-weight: 400;
      color: var(--text-muted, #94a3b8);
    }

    .format-rule-badge {
      font-size: 11px;
      font-weight: 500;
      color: var(--text-muted, #94a3b8);
      background: var(--bg-elevated, rgba(255, 255, 255, 0.05));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.08));
      padding: 1px 7px;
      border-radius: 4px;
    }

    :host-context([data-theme="light"]) .format-rule-badge {
      background: #F1F5F9;
      border-color: rgba(0, 0, 0, 0.06);
      color: #64748B;
    }

    .char-counter {
      font-size: 11px;
      font-family: var(--ts-font-mono, monospace);
      font-weight: 600;
      color: var(--text-muted, #94a3b8);
      background: var(--bg-elevated, rgba(255, 255, 255, 0.06));
      padding: 1px 6px;
      border-radius: 4px;
      transition: all var(--ts-dur-fast, 150ms) ease;
    }

    :host-context([data-theme="light"]) .char-counter {
      background: #F1F5F9;
      color: #64748B;
    }

    .char-counter.is-complete {
      color: #10B981;
      background: rgba(16, 185, 129, 0.12);
    }

    .char-counter.is-under {
      color: #F59E0B;
      background: rgba(245, 158, 11, 0.12);
    }

    .char-counter.is-over {
      color: #EF4444;
      background: rgba(239, 68, 68, 0.12);
    }

    .input-wrapper {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
      background: var(--bg-surface, #1e1e24);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      border-radius: var(--shell-card-radius, 12px);
      transition: border-color var(--ts-dur-fast, 150ms) var(--ts-ease),
                  box-shadow var(--ts-dur-fast, 150ms) var(--ts-ease);
    }

    :host-context([data-theme="light"]) .input-wrapper {
      background: #FFFFFF;
      border-color: rgba(0, 0, 0, 0.12);
    }

    .input-wrapper:focus-within {
      border-color: var(--tool-accent, #3B82F6);
      box-shadow: 0 0 0 3px var(--tool-accent-soft, rgba(59, 130, 246, 0.15));
    }

    .input-wrapper.has-error {
      border-color: #EF4444;
    }

    .input-wrapper.has-error:focus-within {
      box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.15);
    }

    .input-leading-icon {
      margin-left: 14px;
      color: var(--text-muted, #94a3b8);
      flex-shrink: 0;
    }

    .ts-input-field {
      flex: 1;
      min-width: 0;
      padding: 12px 14px;
      background: transparent;
      border: none;
      outline: none;
      color: var(--text, #fcfcfc);
      font-size: 14px;
      font-family: inherit;
    }

    :host-context([data-theme="light"]) .ts-input-field {
      color: #0F172A;
    }

    .ts-input-field::placeholder {
      color: var(--text-muted, #94a3b8);
      opacity: 0.6;
    }

    .mono-input {
      font-family: var(--ts-font-mono, monospace);
      letter-spacing: 0.05em;
    }

    .clear-input-btn {
      padding: 6px 12px;
      background: transparent;
      border: none;
      color: var(--text-muted, #94a3b8);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: color var(--ts-dur-fast, 150ms) ease;
    }

    .clear-input-btn:hover {
      color: var(--text, #fcfcfc);
    }

    .field-error-message {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: #EF4444;
      margin-top: 2px;
    }

    .check-digit-notice {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--text-muted, #94a3b8);
      margin-top: 2px;
    }

    .notice-icon {
      color: #10B981;
    }

    .action-prompt-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 6px;
    }

    .action-prompt-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 10px;
      border-radius: 6px;
      border: 1px solid var(--tool-accent, #3B82F6);
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.1));
      color: var(--tool-accent, #3B82F6);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: all var(--ts-dur-fast, 150ms) ease;
    }

    :host-context([data-theme="light"]) .action-prompt-btn {
      color: #1D4ED8;
      border-color: #2563EB;
      background: #EFF6FF;
    }

    .action-prompt-btn:hover {
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
    }

    .action-prompt-btn-secondary {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 5px 10px;
      border-radius: 6px;
      border: 1px dashed var(--border, rgba(255, 255, 255, 0.2));
      background: var(--bg-surface, rgba(255, 255, 255, 0.04));
      color: var(--text-muted, #94a3b8);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: all var(--ts-dur-fast, 150ms) ease;
    }

    :host-context([data-theme="light"]) .action-prompt-btn-secondary {
      background: #F8FAFC;
      border-color: rgba(0, 0, 0, 0.16);
      color: #475569;
    }

    .action-prompt-btn-secondary:hover {
      background: var(--bg-elevated, rgba(255, 255, 255, 0.08));
      color: var(--text, #fcfcfc);
      border-color: var(--tool-accent, #3B82F6);
    }

    .suggestion-chip-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 8px;
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.08));
      border: 1px solid var(--tool-accent-border, rgba(59, 130, 246, 0.2));
      font-size: 12px;
      color: var(--text, #fcfcfc);
      margin-top: 4px;
    }

    :host-context([data-theme="light"]) .suggestion-chip-banner {
      color: #0F172A;
    }

    .suggestion-btn-group {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .suggestion-dismiss-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      border-radius: 4px;
      border: none;
      background: transparent;
      color: var(--text-muted, #94a3b8);
      cursor: pointer;
      transition: all var(--ts-dur-fast, 150ms) ease;
    }

    .suggestion-dismiss-btn:hover {
      background: var(--bg-hover, rgba(255, 255, 255, 0.1));
      color: var(--text, #fcfcfc);
    }

    :host-context([data-theme="light"]) .suggestion-dismiss-btn:hover {
      background: #E2E8F0;
      color: #0F172A;
    }

    .suggestion-switch-btn {
      padding: 3px 8px;
      border-radius: 5px;
      border: none;
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color var(--ts-dur-fast, 150ms) ease, opacity var(--ts-dur-fast, 150ms) ease;
    }

    .suggestion-switch-btn:hover {
      background: var(--tool-accent-hover, #2563EB) !important;
      color: #FFFFFF !important;
      opacity: 0.92;
    }

    .suggestion-switch-btn:active {
      background: var(--tool-accent-active, #1D4ED8) !important;
      color: #FFFFFF !important;
    }

    .qr-suggestion-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 8px;
      background: var(--bg-elevated, rgba(255, 255, 255, 0.04));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.08));
      font-size: 12px;
      color: var(--text-muted, #94a3b8);
      margin-top: 4px;
    }

    .qr-icon {
      color: var(--tool-accent, #3B82F6);
      flex-shrink: 0;
    }

    .qr-link {
      margin-left: auto;
      color: var(--tool-accent, #3B82F6);
      text-decoration: none;
      font-weight: 500;
    }

    .qr-link:hover {
      text-decoration: underline;
    }

    .format-helper-text {
      font-size: 12px;
      color: var(--text-muted, #94a3b8);
      margin: 2px 0 0;
    }

    .retail-compliance-box {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      padding: 8px 10px;
      border-radius: 6px;
      background: var(--bg-elevated, rgba(255, 255, 255, 0.03));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.06));
      font-size: 11px;
      line-height: 1.4;
      color: var(--text-muted, #94a3b8);
      margin-top: 4px;
    }

    .retail-info-icon {
      flex-shrink: 0;
      margin-top: 1px;
    }

    /* Format Specific Options */
    .format-options-section {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 14px;
      border-radius: var(--shell-card-radius, 12px);
      background: var(--bg-elevated, rgba(255, 255, 255, 0.02));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.06));
    }

    :host-context([data-theme="light"]) .format-options-section {
      background: #F8FAFC;
      border-color: rgba(0, 0, 0, 0.06);
    }

    .options-section-title {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-muted, #94a3b8);
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .sub-form-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .sub-label {
      font-size: 12px;
      font-weight: 500;
      color: var(--text-muted, #94a3b8);
    }

    .sub-input {
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      border-radius: 8px;
      padding: 8px 12px;
      background: var(--bg-surface, #1e1e24);
      font-size: 13px;
    }

    :host-context([data-theme="light"]) .sub-input {
      background: #FFFFFF;
      border-color: rgba(0, 0, 0, 0.12);
    }

    .toggle-control-label {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--text, #fcfcfc);
      cursor: pointer;
    }

    :host-context([data-theme="light"]) .toggle-control-label {
      color: #0F172A;
    }

    .ts-checkbox {
      accent-color: var(--tool-accent, #3B82F6);
      width: 16px;
      height: 16px;
      cursor: pointer;
    }

    .pill-group {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .pill-btn {
      padding: 5px 10px;
      border-radius: 6px;
      background: var(--bg-surface, #1e1e24);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      color: var(--text-muted, #94a3b8);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: all var(--ts-dur-fast, 150ms) ease;
    }

    :host-context([data-theme="light"]) .pill-btn {
      background: #FFFFFF;
      border-color: rgba(0, 0, 0, 0.08);
      color: #64748B;
    }

    .pill-btn:hover:not(.active) {
      color: var(--text, #0f172a);
      background: var(--bg-surface-hover, rgba(15, 23, 42, 0.08));
    }

    :host-context([data-theme="dark"]) .pill-btn:hover:not(.active),
    [data-theme="dark"] .pill-btn:hover:not(.active) {
      color: var(--text, #fcfcfc);
      background: rgba(255, 255, 255, 0.12);
    }

    .pill-btn.active {
      background: var(--tool-accent, #2563EB) !important;
      border-color: var(--tool-accent, #2563EB) !important;
      color: #FFFFFF !important;
      font-weight: 600;
    }

    :host-context([data-theme="light"]) .pill-btn.active {
      background: #2563EB !important;
      border-color: #2563EB !important;
      color: #FFFFFF !important;
    }

    .pill-btn.active:hover {
      background: var(--tool-accent-hover, #1D4ED8) !important;
      border-color: var(--tool-accent-hover, #1D4ED8) !important;
      color: #FFFFFF !important;
    }

    .pill-btn:focus-visible {
      outline: 2px solid var(--tool-accent, #2563EB) !important;
      outline-offset: 2px !important;
    }

    .codabar-guards-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
    }

    .sub-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .ts-select-small {
      padding: 6px 10px;
      border-radius: 6px;
      background: var(--bg-surface, #1e1e24);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
      color: var(--text, #fcfcfc);
      font-size: 13px;
      outline: none;
    }

    :host-context([data-theme="light"]) .ts-select-small {
      background: #FFFFFF;
      border-color: rgba(0, 0, 0, 0.12);
      color: #0F172A;
    }

    .plain-hint-box {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--text-muted, #94a3b8);
      padding: 6px 10px;
      border-radius: 6px;
      background: var(--bg-surface, rgba(255, 255, 255, 0.03));
    }

    .panel-bottom-action {
      margin-top: 4px;
    }

    .primary-customize-btn {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      padding: 12px 18px;
      min-height: 44px;
      border-radius: var(--shell-card-radius, 12px);
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
      border: none;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      touch-action: manipulation;
      transition: background var(--ts-dur-fast, 150ms) ease,
                  transform var(--ts-dur-press, 100ms) ease;
    }

    .primary-customize-btn:hover {
      background: var(--tool-accent-hover, #2563EB);
    }

    .primary-customize-btn:active {
      transform: scale(0.99);
    }

    @media (max-width: 639px) {
      .primary-customize-btn {
        background: var(--bg-surface-hover, rgba(255, 255, 255, 0.05));
        color: var(--tool-accent, #3B82F6);
        border: 1px solid var(--border, rgba(255, 255, 255, 0.15));
        font-size: 13px;
        font-weight: 500;
        min-height: 40px;
        padding: 8px 14px;
      }
      :host-context([data-theme="light"]) .primary-customize-btn {
        background: #F8FAFC;
        color: #2563EB;
        border-color: #CBD5E1;
      }
      .primary-customize-btn:hover {
        background: var(--bg-surface-hover, rgba(255, 255, 255, 0.1));
        border-color: var(--tool-accent, #3B82F6);
      }
      :host-context([data-theme="light"]) .primary-customize-btn:hover {
        background: #EFF6FF;
        border-color: #2563EB;
      }
    }

    @media (max-width: 399px) {
      .ts-input-field {
        font-size: 16px;
        min-height: 44px;
      }
      .content-panel-body {
        gap: 14px;
      }
    }

    /* Temporary Code Styles */
    .temporary-toggle-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      background: var(--bg-surface, #1e1e24);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.08));
      border-radius: 10px;
    }
    :host-context([data-theme="light"]) .temporary-toggle-row {
      background: #FFFFFF;
      border-color: rgba(0, 0, 0, 0.08);
    }
    .toggle-title-label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      color: var(--text, #fcfcfc);
      cursor: pointer;
    }
    :host-context([data-theme="light"]) .toggle-title-label {
      color: #0F172A;
    }
    .toggle-helper-text {
      display: block;
      font-size: 11.5px;
      color: var(--text-muted, #94a3b8);
      margin-top: 2px;
    }
    :host-context([data-theme="light"]) .toggle-helper-text {
      color: #64748B;
    }

    .ts-switch {
      position: relative;
      display: inline-block;
      width: 44px;
      height: 24px;
      flex-shrink: 0;
      cursor: pointer;
    }
    .ts-switch input {
      opacity: 0;
      width: 0;
      height: 0;
    }
    .ts-switch-slider {
      position: absolute;
      cursor: pointer;
      top: 0; left: 0; right: 0; bottom: 0;
      background-color: var(--bg-base, #121216);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.15));
      transition: 0.2s ease;
      border-radius: 24px;
    }
    :host-context([data-theme="light"]) .ts-switch-slider {
      background-color: #E2E8F0;
      border-color: rgba(0, 0, 0, 0.15);
    }
    .ts-switch-slider:before {
      position: absolute;
      content: "";
      height: 18px;
      width: 18px;
      left: 2px;
      bottom: 2px;
      background-color: #FFFFFF;
      transition: 0.2s ease;
      border-radius: 50%;
      box-shadow: 0 1px 3px rgba(0,0,0,0.3);
    }
    .ts-switch input:checked + .ts-switch-slider {
      background-color: var(--tool-accent, #3B82F6);
      border-color: var(--tool-accent, #3B82F6);
    }
    :host-context([data-theme="light"]) .ts-switch input:checked + .ts-switch-slider {
      background-color: #2563EB;
      border-color: #2563EB;
    }
    .ts-switch input:checked + .ts-switch-slider:before {
      transform: translateX(20px);
    }

    .quiet-format-note {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      background: var(--bg-elevated, rgba(255, 255, 255, 0.04));
      border: 1px solid var(--border, rgba(255, 255, 255, 0.08));
      border-radius: 8px;
      font-size: 12px;
      color: var(--text-muted, #94a3b8);
    }
    :host-context([data-theme="light"]) .quiet-format-note {
      background: #F8FAFC;
      border-color: rgba(0, 0, 0, 0.08);
      color: #475569;
    }

    .temporary-settings-block {
      display: flex;
      flex-direction: column;
      gap: 16px;
      animation: fadeIn 0.2s ease;
    }
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(-4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .segmented-control {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      background: var(--bg-base, #121216);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
      border-radius: 8px;
      padding: 3px;
      gap: 4px;
    }
    :host-context([data-theme="light"]) .segmented-control {
      background: #F1F5F9;
      border-color: rgba(0, 0, 0, 0.1);
    }
    .segmented-control.three-way {
      grid-template-columns: repeat(3, 1fr);
    }
    .segment-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 12px;
      min-height: 38px;
      background: transparent;
      border: none;
      border-radius: 6px;
      color: var(--text-muted, #94a3b8);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    :host-context([data-theme="light"]) .segment-btn {
      color: #475569;
    }
    .segment-btn:hover:not(.active) {
      color: var(--text, #fcfcfc) !important;
      background: rgba(255, 255, 255, 0.08) !important;
    }
    :host-context([data-theme="light"]) .segment-btn:hover:not(.active) {
      color: #0F172A !important;
      background: rgba(0, 0, 0, 0.06) !important;
    }
    .segment-btn.active,
    .segment-btn.active:hover {
      background: var(--tool-accent, #3B82F6) !important;
      color: #FFFFFF !important;
      font-weight: 600;
    }
    :host-context([data-theme="light"]) .segment-btn.active,
    :host-context([data-theme="light"]) .segment-btn.active:hover {
      background: #2563EB !important;
      color: #FFFFFF !important;
    }

    .expiry-mode-toggle {
      display: inline-flex;
      background: var(--bg-base, #121216);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      border-radius: 6px;
      padding: 2px;
      gap: 2px;
    }
    :host-context([data-theme="light"]) .expiry-mode-toggle {
      background: #F1F5F9;
      border-color: rgba(0, 0, 0, 0.1);
    }
    .mini-seg-btn {
      padding: 4px 10px;
      background: transparent;
      border: none;
      border-radius: 4px;
      font-size: 11.5px;
      font-weight: 500;
      color: var(--text-muted, #94a3b8);
      cursor: pointer;
    }
    :host-context([data-theme="light"]) .mini-seg-btn {
      color: #64748B;
    }
    .mini-seg-btn:hover:not(.active) {
      color: var(--text, #fcfcfc) !important;
    }
    :host-context([data-theme="light"]) .mini-seg-btn:hover:not(.active) {
      color: #0F172A !important;
    }
    .mini-seg-btn.active,
    .mini-seg-btn.active:hover {
      background: var(--tool-accent, #3B82F6) !important;
      color: #FFFFFF !important;
      font-weight: 600;
    }
    :host-context([data-theme="light"]) .mini-seg-btn.active,
    :host-context([data-theme="light"]) .mini-seg-btn.active:hover {
      background: #2563EB !important;
      color: #FFFFFF !important;
    }

    .presets-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    @media (max-width: 480px) {
      .presets-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }
    .preset-card-btn {
      padding: 10px 8px;
      min-height: 42px;
      border-radius: 8px;
      border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
      background: var(--bg-base, #121216);
      color: var(--text, #fcfcfc);
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.15s ease;
      text-align: center;
    }
    :host-context([data-theme="light"]) .preset-card-btn {
      background: #F8FAFC;
      border-color: rgba(0, 0, 0, 0.1);
      color: #0F172A;
    }
    .preset-card-btn:hover:not(.selected) {
      border-color: var(--tool-accent, #3B82F6) !important;
      background: rgba(59, 130, 246, 0.1) !important;
      color: #60A5FA !important;
    }
    :host-context([data-theme="light"]) .preset-card-btn:hover:not(.selected) {
      background: #EFF6FF !important;
      border-color: #2563EB !important;
      color: #1D4ED8 !important;
    }
    .preset-card-btn.selected,
    .preset-card-btn.selected:hover {
      border-color: var(--tool-accent, #3B82F6) !important;
      background: var(--tool-accent, #3B82F6) !important;
      color: #FFFFFF !important;
      font-weight: 600;
    }
    :host-context([data-theme="light"]) .preset-card-btn.selected,
    :host-context([data-theme="light"]) .preset-card-btn.selected:hover {
      border-color: #2563EB !important;
      background: #2563EB !important;
      color: #FFFFFF !important;
      font-weight: 600;
    }
    .preset-label {
      color: inherit;
    }

    .custom-expiry-wrap {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .duration-input-row {
      display: grid;
      grid-template-columns: 1fr 140px;
      gap: 8px;
    }
    .until-input-row {
      display: flex;
      width: 100%;
    }
    .ts-select-field {
      height: 42px;
      padding: 0 10px;
      background: var(--bg-base, #121216);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
      border-radius: 8px;
      font-size: 13px;
      color: var(--text, #fcfcfc);
      cursor: pointer;
      box-sizing: border-box;
    }
    :host-context([data-theme="light"]) .ts-select-field {
      background: #F8FAFC;
      border-color: rgba(0, 0, 0, 0.12);
      color: #0F172A;
    }
    .ts-textarea-field {
      width: 100%;
      padding: 10px 12px;
      background: var(--bg-base, #121216);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.12));
      border-radius: 8px;
      font-size: 13.5px;
      color: var(--text, #fcfcfc);
      resize: vertical;
      box-sizing: border-box;
      font-family: inherit;
    }
    :host-context([data-theme="light"]) .ts-textarea-field {
      background: #F8FAFC;
      border-color: rgba(0, 0, 0, 0.12);
      color: #0F172A;
    }

    .expiry-preview-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 8px;
      background: var(--bg-surface, #1e1e24);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.08));
    }
    :host-context([data-theme="light"]) .expiry-preview-banner {
      background: #F1F5F9;
      border-color: rgba(0, 0, 0, 0.08);
    }
    .expiry-banner-icon {
      color: var(--tool-accent, #3B82F6);
      flex-shrink: 0;
    }
    :host-context([data-theme="light"]) .expiry-banner-icon {
      color: #2563EB;
    }
    .expiry-banner-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .expiry-abs-text {
      font-size: 13px;
      font-weight: 600;
      color: var(--text, #fcfcfc);
    }
    :host-context([data-theme="light"]) .expiry-abs-text {
      color: #0F172A;
    }
    .expiry-rel-text {
      font-size: 11.5px;
      color: var(--text-muted, #94a3b8);
    }
    :host-context([data-theme="light"]) .expiry-rel-text {
      color: #64748B;
    }

    .error-notice-text {
      font-size: 12px;
      color: #EF4444;
      margin: 0;
    }

    .label-toggle-row {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 10px 12px;
      background: var(--bg-base, #121216);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.06));
      border-radius: 8px;
    }
    :host-context([data-theme="light"]) .label-toggle-row {
      background: #F8FAFC;
      border-color: rgba(0, 0, 0, 0.06);
    }
    .toggle-checkbox-label {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
    }
    .toggle-text {
      font-size: 13px;
      font-weight: 600;
      color: var(--text, #fcfcfc);
    }
    :host-context([data-theme="light"]) .toggle-text {
      color: #0F172A;
    }
    .label-subnote {
      font-size: 11.5px;
      color: var(--text-muted, #94a3b8);
      margin-left: 24px;
    }
    :host-context([data-theme="light"]) .label-subnote {
      color: #64748B;
    }

    .acklet-storage-notice {
      font-size: 11.5px;
      color: var(--text-muted, #94a3b8);
      line-height: 1.4;
      padding: 8px 12px;
      background: var(--bg-base, #121216);
      border: 1px solid var(--border, rgba(255, 255, 255, 0.06));
      border-radius: 6px;
      margin: 0;
    }
    :host-context([data-theme="light"]) .acklet-storage-notice {
      background: #F8FAFC;
      border-color: rgba(0, 0, 0, 0.06);
      color: #64748B;
    }

    .create-another-wrap {
      display: flex;
      width: 100%;
      margin-top: 4px;
    }
    .create-another-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      min-height: 40px;
      padding: 8px 14px;
      border-radius: 8px;
      border: 1px dashed var(--tool-accent, #3B82F6);
      background: var(--tool-accent-soft, rgba(59, 130, 246, 0.08));
      color: var(--tool-accent, #3B82F6);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    :host-context([data-theme="light"]) .create-another-btn {
      border-color: #2563EB;
      background: #EFF6FF;
      color: #1D4ED8;
    }
    .create-another-btn:hover {
      background: var(--tool-accent, #3B82F6);
      color: #FFFFFF;
    }
    :host-context([data-theme="light"]) .create-another-btn:hover {
      background: #2563EB;
      color: #FFFFFF;
    }
  `]
})
export class BarcodeContentPanelComponent {
  readonly barcodeName = model<string>('Barcode 1');
  readonly format = model<BarcodeFormat>('code128');
  readonly value = model<string>('');
  readonly formatOptions = model<FormatPerOptions>({});
  readonly validation = input.required<BarcodeValidationResult>();
  readonly canSaveSeparate = input<boolean>(false);

  // Temporary code inputs & models
  readonly isTemporary = model<boolean>(false);
  readonly tempPayloadMode = model<PayloadMode>('LINK');
  readonly tempContentType = model<TempContentType>('MESSAGE');
  readonly tempContent = model<string>('');
  readonly tempReference = model<string>('');
  readonly tempShowExpiryOnLabel = model<boolean>(false);
  readonly tempExpiryMode = model<ExpiryMode>('preset');
  readonly tempPreset = model<string>('24h');
  readonly tempCustomStyle = model<'duration' | 'until'>('duration');
  readonly tempCustomDurationValue = model<number>(2);
  readonly tempCustomDurationUnit = model<'minutes' | 'hours' | 'days'>('hours');
  readonly tempCustomUntilDate = model<string>(this.getDefaultUntilDate());

  readonly createdRecord = input<TempCodeRecord | null>(null);
  readonly isCreatingTemporary = input<boolean>(false);
  readonly isServiceUnreachable = input<boolean>(false);

  readonly customizeClick = output<void>();
  readonly saveSeparate = output<void>();
  readonly formatChangeRequest = output<BarcodeFormat>();
  readonly createAnother = output<void>();
  readonly temporaryChange = output<void>();

  readonly presets = TEMP_CODE_CONFIG.presets;
  readonly storageNotice = TEMP_CODE_CONFIG.messages.storageNotice;
  readonly formatSwitchNote = signal<string>('');
  private getDefaultUntilDate(): string {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  onToggleTemporary(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.isTemporary.set(checked);
    this.temporaryChange.emit();
  }

  selectPreset(id: string): void {
    this.tempPreset.set(id);
    this.temporaryChange.emit();
  }

  onDurationValueChange(val: any): void {
    const num = Math.max(1, parseInt(val, 10) || 1);
    this.tempCustomDurationValue.set(num);
    this.temporaryChange.emit();
  }

  onDurationUnitChange(unit: 'minutes' | 'hours' | 'days'): void {
    this.tempCustomDurationUnit.set(unit);
    this.temporaryChange.emit();
  }

  onUntilDateChange(val: string): void {
    this.tempCustomUntilDate.set(val);
    this.temporaryChange.emit();
  }

  toggleShowExpiryOnLabel(): void {
    this.tempShowExpiryOnLabel.set(!this.tempShowExpiryOnLabel());
    this.temporaryChange.emit();
  }

  readonly computedExpiryDate = computed<Date>(() => {
    const now = Date.now();
    if (this.tempExpiryMode() === 'preset') {
      const p = this.presets.find(item => item.id === this.tempPreset()) || this.presets[3];
      return new Date(now + p.seconds * 1000);
    }

    if (this.tempCustomStyle() === 'duration') {
      const val = this.tempCustomDurationValue();
      const unit = this.tempCustomDurationUnit();
      let ms = val * 60 * 1000;
      if (unit === 'hours') ms = val * 3600 * 1000;
      if (unit === 'days') ms = val * 86400 * 1000;
      return new Date(now + ms);
    }

    const dStr = this.tempCustomUntilDate();
    if (!dStr) return new Date(now + 86400 * 1000);
    const parsed = new Date(dStr);
    return isNaN(parsed.getTime()) ? new Date(now + 86400 * 1000) : parsed;
  });

  readonly formattedExpiryString = computed<string>(() => {
    const d = this.computedExpiryDate();
    try {
      const formatter = new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'long'
      });
      return `Expires ${formatter.format(d)}`;
    } catch {
      return `Expires ${d.toLocaleString()}`;
    }
  });

  readonly formattedRelativeString = computed<string>(() => {
    const target = this.computedExpiryDate().getTime();
    const diffMs = target - Date.now();
    if (diffMs <= 0) return 'Expired';

    const diffMin = Math.round(diffMs / 60000);
    if (diffMin < 60) return `in ${diffMin} min`;
    const diffHrs = Math.floor(diffMin / 60);
    const remMin = diffMin % 60;
    if (diffHrs < 24) {
      return remMin > 0 ? `in ${diffHrs} h ${remMin} min` : `in ${diffHrs} hours`;
    }
    const diffDays = Math.round(diffHrs / 24);
    return `in ${diffDays} day${diffDays === 1 ? '' : 's'}`;
  });

  readonly expiryValidationError = computed<string | null>(() => {
    const target = this.computedExpiryDate().getTime();
    const now = Date.now();
    const diffMs = target - now;
    if (diffMs < 60 * 1000) {
      return TEMP_CODE_CONFIG.messages.minExpiry;
    }
    if (diffMs > 365 * 86400 * 1000) {
      return TEMP_CODE_CONFIG.messages.maxExpiry;
    }
    return null;
  });

  readonly canCreateTemporary = computed<boolean>(() => {
    if (this.expiryValidationError()) return false;
    const type = this.tempContentType();
    if (type === 'MESSAGE' && !this.tempContent().trim()) return false;
    if (type === 'LINK') {
      const link = this.tempContent().trim();
      if (!link) return false;
      if (!/^https?:\/\//i.test(link)) return false;
    }
    return true;
  });

  readonly retailNotice = RETAIL_NOTICE;

  readonly dismissedSuggestions = signal<Set<string>>(new Set());

  readonly formatItem = computed(() => BARCODE_REGISTRY[this.format()]);

  readonly formatSuggestion = computed(() => {
    return detectFormatSuggestion(this.value(), this.format());
  });

  readonly hasFormatSpecificOptions = computed(() => {
    const f = this.format();
    return (
      this.supportsAddon() ||
      f === 'code39' ||
      f === 'itf14' ||
      f === 'itf' ||
      f === 'codabar' ||
      f === 'datamatrix' ||
      f === 'pdf417' ||
      f === 'aztec' ||
      f === 'msi' ||
      f === 'gs1-databar'
    );
  });

  supportsAddon(): boolean {
    const f = this.format();
    return f === 'ean13' || f === 'upca' || f === 'ean8' || f === 'isbn' || f === 'issn';
  }

  readonly qrToolUrl = computed<string>(() => {
    return getToolUrl('qr');
  });

  readonly exampleValueForVariant = computed<string>(() => {
    const f = this.format();
    const vId = this.formatOptions().variant;
    if (f === 'gs1-databar') {
      if (vId === 'expanded' || vId === 'expanded-stacked') {
        return '(01)09521234543213(3103)000123';
      }
      return '09521234543213';
    }
    return this.formatItem()?.exampleValue || '';
  });

  formatLabel(formatId: BarcodeFormat): string {
    return BARCODE_REGISTRY[formatId]?.label || formatId;
  }

  readonly formatInputMode = computed<'text' | 'numeric'>(() => {
    return this.formatItem()?.inputMode === 'numeric' ? 'numeric' : 'text';
  });

  readonly maxAllowedLength = computed<number | undefined>(() => {
    const item = this.formatItem();
    if (!item) return undefined;
    if (item.length?.fixed) return item.length.fixed;
    if (item.length?.max) return item.length.max;
    return undefined;
  });

  private readonly i18n = inject(ToolI18nService, { optional: true });

  readonly formatPlaceholder = computed<string>(() => {
    this.i18n?.locale();
    const item = this.formatItem();
    if (!item) return tKey('barcode-generator.contentPanel.enterValuePlaceholder');
    if (item.length?.fixed) {
      return tKey('barcode-generator.contentPanel.exampleDigitsPlaceholder', {
        v0: item.exampleValue,
        v1: item.length.fixed
      });
    }
    return tKey('barcode-generator.contentPanel.exampleOnlyPlaceholder', {
      v0: item.exampleValue
    });
  });

  readonly formatRuleSummary = computed<string>(() => {
    const item = this.formatItem();
    if (!item) return '';
    const f = this.format();
    const vId = this.formatOptions().variant;
    if (item.variants?.length && vId) {
      const variant = item.variants.find(v => v.id === vId);
      if (variant?.helperChip) {
        return variant.helperChip;
      }
    }
    switch (f) {
      case 'ean13':
        return tKey('barcode-generator.contentPanel.ruleEan13');
      case 'ean8':
        return tKey('barcode-generator.contentPanel.ruleEan8');
      case 'upca':
        return tKey('barcode-generator.contentPanel.ruleUpca');
      case 'upce':
        return tKey('barcode-generator.contentPanel.ruleUpce');
      case 'itf14':
        return tKey('barcode-generator.contentPanel.ruleItf14');
      case 'itf':
        return tKey('barcode-generator.contentPanel.ruleItf');
      case 'isbn':
        return tKey('barcode-generator.contentPanel.ruleIsbn');
      case 'code39':
        return tKey('barcode-generator.contentPanel.ruleCode39');
      case 'code93':
        return tKey('barcode-generator.contentPanel.ruleCode93');
      case 'codabar':
        return tKey('barcode-generator.contentPanel.ruleCodabar');
      case 'code128':
        return tKey('barcode-generator.contentPanel.ruleCode128');
      default:
        if (item.length?.fixed) {
          return tKey(
            item.inputMode === 'numeric'
              ? 'barcode-generator.contentPanel.ruleFixedDigits'
              : 'barcode-generator.contentPanel.ruleFixedChars',
            { count: item.length.fixed }
          );
        }
        return tKey(
          item.inputMode === 'numeric'
            ? 'barcode-generator.contentPanel.ruleRangeDigits'
            : 'barcode-generator.contentPanel.ruleRangeChars',
          { min: item.length?.min || 1, max: item.length?.max || 80 }
        );
    }
  });

  readonly formatHelperLine = computed<string>(() => {
    const item = this.formatItem();
    if (!item) return tKey('barcode-generator.contentPanel.barcodeData');
    const vId = this.formatOptions().variant;
    if (item.variants?.length && vId) {
      const variant = item.variants.find(v => v.id === vId);
      if (variant?.helperLine) {
        return hasI18nKey(variant.helperLine) ? tKey(variant.helperLine) : variant.helperLine;
      }
    }
    const raw = item.description || tKey('barcode-generator.contentPanel.barcodeData');
    return hasI18nKey(raw) ? tKey(raw) : raw;
  });

  categoryKey(cat: string): string {
    switch (cat) {
      case 'Popular': return 'barcode-generator.categories.popular';
      case 'Retail': return 'barcode-generator.categories.retail';
      case 'General and logistics': return 'barcode-generator.categories.generalAndLogistics';
      case 'Industrial': return 'barcode-generator.categories.industrial';
      case '2D': return 'barcode-generator.categories.2d';
      case 'GS1 DataBar': return 'barcode-generator.categories.gs1Databar';
      case 'Healthcare': return 'barcode-generator.categories.healthcare';
      case 'Postal': return 'barcode-generator.categories.postal';
      case 'Payments': return 'barcode-generator.categories.payments';
      case 'General': return 'barcode-generator.categories.general';
      default: return 'barcode-generator.categories.standard';
    }
  }

  readonly charCounter = computed<{ text: string; isComplete: boolean; isUnder: boolean; isOver: boolean } | null>(() => {
    const item = this.formatItem();
    const current = this.value().length;
    const v = this.validation();

    if (this.format() === 'gs1-databar') {
      const vId = this.formatOptions().variant;
      if (vId === 'expanded' || vId === 'expanded-stacked') {
        const max = 90;
        return {
          text: `${current} / ${max}`,
          isComplete: current >= 1 && current <= max && v.valid,
          isUnder: current === 0,
          isOver: current > max
        };
      }
    }

    if (v.isFixedLength && v.targetLength) {
      const target = v.targetLength;
      return {
        text: `${current} / ${target}`,
        isComplete: current === target && v.valid,
        isUnder: current > 0 && current < target,
        isOver: current > target
      };
    }

    if (item?.length) {
      const min = item.length.min || 1;
      const max = item.length.max || 80;
      return {
        text: `${current} / ${max}`,
        isComplete: current >= min && current <= max && v.valid,
        isUnder: current > 0 && current < min,
        isOver: current > max
      };
    }

    return null;
  });

  readonly hasActionPrompts = computed(() => {
    const v = this.validation();
    const hasSuggested = !!v.suggestedAction;
    const hasExample = !v.valid && !!this.formatItem()?.exampleValue && this.value() !== this.formatItem()?.exampleValue;
    return hasSuggested || hasExample;
  });

  onFormatSelect(newFormat: BarcodeFormat): void {
    if (this.format() !== newFormat) {
      this.formatChangeRequest.emit(newFormat);
    } else {
      const newItem = BARCODE_REGISTRY[newFormat];
      this.formatOptions.set({ ...(newItem?.defaultOptions || {}) });
    }
  }

  onDismissSuggestion(formatId: string): void {
    const next = new Set(this.dismissedSuggestions());
    next.add(formatId);
    this.dismissedSuggestions.set(next);
  }

  onVariantChange(newVariant: string): void {
    const current = this.formatOptions();
    this.formatOptions.set({
      ...current,
      variant: newVariant
    });
  }

  private isComposing = false;

  private applyCaseAndSeparators(val: string): string {
    const item = this.formatItem();
    let res = val;
    if (item?.caseMode === 'upper') {
      res = res.toUpperCase();
    } else if (item?.caseMode === 'lower') {
      res = res.toLowerCase();
    }
    return res;
  }

  onCompositionStart(): void {
    this.isComposing = true;
  }

  onCompositionEnd(event: any): void {
    this.isComposing = false;
    this.onNativeInput(event);
  }

  onBeforeValueInput(event: any): void {
    if (this.formatInputMode() === 'numeric') {
      const data = event.data;
      if (data && /\D/.test(data)) {
        event.preventDefault();
      }
    }
  }

  onNativeInput(event: Event): void {
    if (this.isComposing) return;
    const inputEl = event.target as HTMLInputElement;
    if (!inputEl) return;

    const raw = inputEl.value;
    const start = inputEl.selectionStart;
    const end = inputEl.selectionEnd;

    let processed = raw;
    const item = this.formatItem();
    if (item?.caseMode === 'upper') {
      processed = processed.toUpperCase();
    } else if (item?.caseMode === 'lower') {
      processed = processed.toLowerCase();
    }

    if (processed !== raw) {
      inputEl.value = processed;
      if (start !== null && end !== null) {
        inputEl.setSelectionRange(start, end);
      }
    }

    this.value.set(processed);
  }

  onValuePaste(event: ClipboardEvent): void {
    const pasted = event.clipboardData?.getData('text') || '';
    if (!pasted) return;

    event.preventDefault();
    const item = this.formatItem();
    let transformed = pasted;
    if (item?.caseMode === 'upper') {
      transformed = transformed.toUpperCase();
    } else if (item?.caseMode === 'lower') {
      transformed = transformed.toLowerCase();
    }

    const target = event.target as HTMLInputElement;
    const start = target.selectionStart || 0;
    const end = target.selectionEnd || 0;
    const current = this.value();
    const nextVal = current.slice(0, start) + transformed + current.slice(end);
    // Hard cap 10,000 characters only to protect performance; never truncate per-format limits
    const finalVal = nextVal.length > 10000 ? nextVal.slice(0, 10000) : nextVal;

    this.value.set(finalVal);
    target.value = finalVal;
    const newPos = Math.min(start + transformed.length, finalVal.length);
    target.setSelectionRange(newPos, newPos);
  }

  onBeforeAddonInput(event: any): void {
    const data = event.data;
    if (data && /\D/.test(data)) {
      event.preventDefault();
    }
  }

  onAddonInput(newAddon: string): void {
    const cleaned = newAddon.replace(/\D/g, '').slice(0, 5);
    const addonType = cleaned.length === 2 ? 'ean2' : cleaned.length === 5 ? 'ean5' : 'none';
    this.formatOptions.set({
      ...this.formatOptions(),
      addon: cleaned,
      addonType
    });
  }

  onFixCheckDigit(): void {
    const check = this.validation().suggestedCheckDigit;
    if (!check) return;
    const current = this.value();
    const digits = current.replace(/\D/g, '');
    const targetLen = this.validation().targetLength || 13;
    if (digits.length === targetLen) {
      this.value.set(current.slice(0, -1) + check);
    } else if (digits.length === targetLen - 1) {
      this.value.set(current + check);
    } else {
      this.value.set(digits.slice(0, targetLen - 1) + check);
    }
  }

  onStripNonDigits(): void {
    const cleaned = this.value().replace(/\D/g, '');
    this.value.set(cleaned);
  }

  onUseExample(): void {
    const ex = this.exampleValueForVariant();
    if (ex) {
      this.value.set(ex);
    }
  }

  onPrependZero(): void {
    this.value.set('0' + this.value());
  }

  onUppercase(): void {
    this.value.set(this.value().toUpperCase());
  }

  onConvertUpce(): void {
    this.format.set('upce');
  }

  updateFormatOption(key: keyof FormatPerOptions, val: any): void {
    const current = this.formatOptions();
    this.formatOptions.set({
      ...current,
      [key]: val
    });
  }
}
