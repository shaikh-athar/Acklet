// apps/tool-photo-metadata/src/components/removal-panel/removal-panel.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent, HlmButton } from '@acklet/tool-shell';
import { RemovalMode, RemovalOptions } from '../../engine/metadata.models';
import { formatByteSize } from '../../engine/binary-reader.util';
import { PhotoMetadataItem } from '../../services/photo-metadata-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-removal-panel',
  standalone: true,
  imports: [CommonModule, TsIconComponent, HlmButton, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pm-sidebar-card" [class.is-sheet]="isMobileSheet()">
      @if (!isMobileSheet()) {
        <div class="pm-sidebar-header">
          <h3 class="pm-sidebar-title">{{ 'photo-metadata.removalPanel.removalSettings' | transloco }}</h3>
          <span class="pm-sidebar-subtitle">Applies to all {{ items().length === 1 ? 'photo' : items().length + ' photos' }} · Lossless</span>
        </div>
      }

      <div class="pm-sidebar-body">
        <!-- Removal Mode -->
        <div class="pm-section">
          <label class="pm-section-label">{{ 'photo-metadata.removalPanel.whatToRemove' | transloco }}</label>
          <div class="pm-radio-stack" role="radiogroup" [attr.aria-label]="'photo-metadata.removalPanel.metadataRemovalModeAria' | transloco">
            <button
              type="button"
              role="radio"
              class="pm-mode-card"
              [class.is-active]="options().mode === 'all'"
              [attr.aria-checked]="options().mode === 'all'"
              (click)="modeChanged.emit('all')"
            >
              <span class="pm-radio-ring" aria-hidden="true">
                <span class="pm-radio-dot"></span>
              </span>
              <span class="pm-mode-copy">
                <strong>{{ 'photo-metadata.removalPanel.removeAllMetadata' | transloco }}</strong>
                <small>{{ 'photo-metadata.removalPanel.stripsExifXmpIptcGpsComments' | transloco }}</small>
              </span>
            </button>

            <button
              type="button"
              role="radio"
              class="pm-mode-card"
              [class.is-active]="options().mode === 'location-only'"
              [attr.aria-checked]="options().mode === 'location-only'"
              (click)="modeChanged.emit('location-only')"
            >
              <span class="pm-radio-ring" aria-hidden="true">
                <span class="pm-radio-dot"></span>
              </span>
              <span class="pm-mode-copy">
                <strong>{{ 'photo-metadata.removalPanel.removeLocationOnly' | transloco }}</strong>
                <small>{{ 'photo-metadata.removalPanel.removesGpsCoordinatesAndLocationTags' | transloco }}</small>
              </span>
            </button>
          </div>
        </div>

        <!-- Keep Color Profile & Orientation -->
        <div class="pm-section">
          <label class="pm-section-label">{{ 'photo-metadata.removalPanel.preserve' | transloco }}</label>
          <label class="pm-checkbox-card">
            <input
              type="checkbox"
              class="pm-checkbox-input"
              [checked]="options().keepColorProfileAndOrientation"
              (change)="keepColorChanged.emit($any($event.target).checked)"
            />
            <span class="pm-checkbox-copy">
              <strong>{{ 'photo-metadata.removalPanel.keepColorProfileAndOrientation' | transloco }}</strong>
              <small>{{ 'photo-metadata.removalPanel.preservesEmbeddedIccColorProfilesSrgb' | transloco }}</small>
            </span>
          </label>
        </div>

        <!-- Live Preview Summary -->
        <div class="pm-summary-box">
          <div class="pm-summary-row">
            <ts-icon name="shield-check" [size]="15" class="pm-summary-ico" />
            <div class="pm-summary-text">
              <strong>{{ summaryHeadline() }}</strong>
              <span>{{ summaryDetail() }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Pinned Sidebar Footer CTA (matches Image Compressor) -->
      <div class="pm-sidebar-footer">
        <button
          hlmBtn
          type="button"
          class="pm-primary-cta"
          [disabled]="items().length === 0 || isCleaning()"
          (click)="cleanRequested.emit()"
        >
          @if (isCleaning()) {
            <span class="pm-btn-spinner" aria-hidden="true"></span>
            <span>{{ 'photo-metadata.removalPanel.cleaningAmpVerifying' | transloco }}</span>
          } @else {
            <span>
              {{ items().length === 1 ? 'Remove Metadata' : 'Clean ' + items().length + ' Photos' }}
            </span>
            <ts-icon name="arrow-right" [size]="16" class="pm-cta-arrow" />
          }
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
    }

    .pm-sidebar-card {
      height: 100%;
      min-height: calc(100vh - 150px);
      background: var(--ts-surface-card);
      border: 1px solid var(--border-subtle);
      border-radius: 18px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      box-shadow: var(--shadow-sm);
      box-sizing: border-box;
    }

    .pm-sidebar-card.is-sheet {
      min-height: auto;
      height: auto;
      border: none;
      border-radius: 0;
      padding: 4px 0 8px;
      background: transparent;
      box-shadow: none;
    }

    .pm-sidebar-header {
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding-bottom: 12px;
      margin-bottom: 16px;
      border-bottom: 1px solid var(--border-subtle);
    }

    .pm-sidebar-title {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text-primary);
      letter-spacing: -0.01em;
    }

    .pm-sidebar-subtitle {
      font-size: 12px;
      color: var(--text-secondary);
    }

    .pm-sidebar-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }

    .pm-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .pm-section-label {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: var(--text-muted);
    }

    .pm-radio-stack {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .pm-mode-card {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px;
      border-radius: 12px;
      border: 1.5px solid var(--border-subtle);
      background: var(--ts-surface-subtle);
      text-align: left;
      cursor: pointer;
      transition: border-color 150ms ease, background-color 150ms ease;
    }

    .pm-mode-card:hover {
      border-color: var(--border-default);
    }

    .pm-mode-card.is-active {
      border-color: var(--accent, #2563EB);
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
    }

    .pm-radio-ring {
      width: 18px;
      height: 18px;
      margin-top: 1px;
      border-radius: 999px;
      border: 2px solid #94A3B8;
      background: var(--ts-surface-card);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: border-color 150ms ease;
    }

    :host-context([data-theme="dark"]) .pm-radio-ring {
      border-color: rgba(255, 255, 255, 0.35);
    }

    .pm-mode-card.is-active .pm-radio-ring {
      border-color: var(--accent, #2563EB);
    }

    .pm-radio-dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: transparent;
      transition: background-color 150ms ease;
    }

    .pm-mode-card.is-active .pm-radio-dot {
      background: var(--accent, #2563EB);
    }

    .pm-mode-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pm-mode-copy strong {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .pm-mode-copy small {
      font-size: 12px;
      line-height: 1.4;
      color: var(--text-secondary);
    }

    .pm-checkbox-card {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 12px;
      border-radius: 12px;
      border: 1.5px solid var(--border-subtle);
      background: var(--ts-surface-subtle);
      cursor: pointer;
    }

    .pm-checkbox-input {
      margin-top: 2px;
      width: 17px;
      height: 17px;
      accent-color: var(--accent, #2563EB);
      cursor: pointer;
      flex-shrink: 0;
    }

    .pm-checkbox-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pm-checkbox-copy strong {
      font-size: 13.5px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .pm-checkbox-copy small {
      font-size: 12px;
      line-height: 1.4;
      color: var(--text-secondary);
    }

    /* Live Summary Box */
    .pm-summary-box {
      padding: 12px;
      border-radius: 12px;
      background: var(--ts-surface-subtle);
      border: 1px solid var(--border-subtle);
    }

    .pm-summary-row {
      display: flex;
      align-items: flex-start;
      gap: 9px;
    }

    .pm-summary-ico {
      color: var(--accent, #2563EB);
      flex-shrink: 0;
      margin-top: 2px;
    }

    .pm-summary-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      font-size: 12.5px;
      line-height: 1.4;
    }

    .pm-summary-text strong {
      color: var(--text-primary);
      font-weight: 600;
    }

    .pm-summary-text span {
      color: var(--text-secondary);
    }

    /* Pinned Action Footer */
    .pm-sidebar-footer {
      flex-shrink: 0;
      padding-top: 16px;
      margin-top: 16px;
      border-top: 1px solid var(--border-subtle);
    }

    .pm-primary-cta,
    button.pm-primary-cta {
      width: 100%;
      height: 46px;
      border-radius: 12px;
      border: none;
      background: var(--pm-btn-blue, #2563EB) !important;
      background-color: var(--pm-btn-blue, #2563EB) !important;
      color: #FFFFFF !important;
      font-family: var(--ts-font-sans);
      font-size: 14px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      box-shadow: 0 6px 16px -4px var(--tool-accent-glow, rgba(37, 99, 235, 0.35));
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  filter 180ms ease,
                  box-shadow 180ms ease;
    }

    .pm-cta-arrow {
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pm-primary-cta:hover:not(:disabled) {
      transform: translateY(-1px);
      filter: brightness(0.96);
    }

    .pm-primary-cta:hover:not(:disabled) .pm-cta-arrow {
      transform: translateX(3px);
    }

    .pm-primary-cta:active:not(:disabled) {
      transform: scale(0.99);
    }

    .pm-primary-cta:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .pm-btn-spinner {
      width: 15px;
      height: 15px;
      border: 2px solid rgba(255, 255, 255, 0.35);
      border-top-color: #FFFFFF;
      border-radius: 999px;
      animation: pmSpin 0.8s linear infinite;
    }

    @keyframes pmSpin {
      to { transform: rotate(360deg); }
    }
  `],
})
export class RemovalPanelComponent {
  readonly items = input<PhotoMetadataItem[]>([]);
  readonly selectedItem = input<PhotoMetadataItem | null>(null);
  readonly options = input.required<RemovalOptions>();
  readonly isCleaning = input<boolean>(false);
  readonly isPackagingZip = input<boolean>(false);
  readonly hasAnyCleaned = input<boolean>(false);
  readonly verifiedItems = input<PhotoMetadataItem[]>([]);
  readonly failedCount = input<number>(0);
  readonly isMobileSheet = input<boolean>(false);

  readonly modeChanged = output<RemovalMode>();
  readonly keepColorChanged = output<boolean>();
  readonly cleanRequested = output<void>();
  readonly downloadSingle = output<PhotoMetadataItem>();
  readonly downloadZip = output<void>();

  readonly summaryHeadline = computed(() => {
    const list = this.items();
    const hiddenTotal = list.reduce(
      (sum, item) => sum + item.parsed.tags.filter((t) => t.isHiddenMetadata).length,
      0
    );
    const gpsPhotos = list.filter((i) => Boolean(i.parsed.gps)).length;

    if (hiddenTotal === 0) {
      return 'Already clean — ready to verify';
    }
    if (this.options().mode === 'location-only') {
      return gpsPhotos > 0
        ? `Location found in ${gpsPhotos} ${gpsPhotos === 1 ? 'photo' : 'photos'}`
        : 'No GPS coordinates found';
    }
    return `${hiddenTotal} hidden ${hiddenTotal === 1 ? 'field' : 'fields'} ready to strip`;
  });

  readonly summaryDetail = computed(() => {
    if (this.options().mode === 'location-only') {
      return 'Removes GPS coordinates & location tags; keeps camera, date, and exposure.';
    }
    return this.options().keepColorProfileAndOrientation
      ? 'Creates a new verified file with pixel data and ICC color profile intact.'
      : 'Creates a new verified file with all metadata and ICC profiles stripped.';
  });

  formatBytes(bytes: number): string {
    return formatByteSize(bytes);
  }
}
