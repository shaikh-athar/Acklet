// apps/tool-photo-metadata/src/components/metadata-output/metadata-output.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  computed,
  signal,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent, HlmBadge, CloudDropboxService, CloudGoogleDriveService, TsDropboxButtonComponent, TsNextStepSuggestionsComponent } from '@acklet/tool-shell';
import { RemovalOptions } from '../../engine/metadata.models';
import { formatByteSize } from '../../engine/binary-reader.util';
import { PhotoMetadataItem } from '../../services/photo-metadata-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-metadata-output',
  standalone: true,
  imports: [CommonModule, TsIconComponent, HlmBadge, TsDropboxButtonComponent, TsNextStepSuggestionsComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pm-output-wrapper pm-screen-enter">
      <!-- Output Header Bar (Screen 3) -->
      <header class="pm-output-header">
        <div class="pm-output-title-group">
          <div class="pm-output-eyebrow">
            @if (failedCount() === 0 && verifiedItems().length > 0) {
              <span class="pm-verified-pill is-verified">
                <ts-icon name="shield-check" [size]="14" />
                <span>{{ 'photo-metadata.metadataOutput.secondReaderVerified' | transloco }}</span>
              </span>
            } @else if (failedCount() > 0 && verifiedItems().length === 0) {
              <span class="pm-verified-pill is-fail">
                <ts-icon name="alert-triangle" [size]="14" />
                <span>{{ 'photo-metadata.metadataOutput.verificationFailed' | transloco }}</span>
              </span>
            } @else {
              <span class="pm-verified-pill is-warn">
                <ts-icon name="alert-triangle" [size]="14" />
                <span>{{ 'photo-metadata.metadataOutput.partialVerification' | transloco }}</span>
              </span>
            }
          </div>

          <h2 class="pm-output-title">{{ headline() }}</h2>
          <p class="pm-output-subtitle">{{ subtitle() }}</p>
        </div>

        <div class="pm-output-actions">
          @if (verifiedItems().length === 1) {
            <button
              type="button"
              class="pm-output-primary-btn"
              (click)="downloadSingle.emit(verifiedItems()[0])"
            >
              <ts-icon name="download" [size]="16" class="pm-dl-icon" />
              <span>{{ 'common.actions.download' | transloco }}</span>
            </button>
          } @else if (verifiedItems().length > 1) {
            <button
              type="button"
              class="pm-output-primary-btn"
              [disabled]="isPackagingZip()"
              (click)="downloadZip.emit()"
            >
              <ts-icon name="download" [size]="16" class="pm-dl-icon" />
              <span>{{ isPackagingZip() ? 'Creating ZIP…' : 'Download All' }}</span>
            </button>
          }

          @if (verifiedItems().length > 0 && cloudDropbox?.isConfigured()) {
            <ts-dropbox-button
              mode="export"
              label="Save to Dropbox"
              (exportRequested)="saveVerifiedToDropbox()"
            />
          }

          @if (verifiedItems().length > 0 && cloudGoogleDrive?.isConfigured()) {
            <ts-cloud-button
              provider="google"
              mode="export"
              label="Save to Drive"
              (exportRequested)="saveVerifiedToGoogleDrive()"
            />
          }

          <button
            type="button"
            class="pm-output-secondary-btn"
            (click)="backToInput.emit()"
          >
            <ts-icon name="arrow-left" [size]="15" class="pm-back-arrow" />
            <span>{{ 'photo-metadata.metadataOutput.backToReview' | transloco }}</span>
          </button>

          <button
            type="button"
            class="pm-output-start-over-btn"
            (click)="startOver.emit()"
          >
            <ts-icon name="refresh-cw" [size]="14" class="pm-reset-icon" />
            <span>{{ 'photo-metadata.metadataOutput.startOver' | transloco }}</span>
          </button>
        </div>
      </header>

      <!-- Output Cards Grid -->
      <div class="pm-output-grid" role="list" [attr.aria-label]="'photo-metadata.metadataOutput.cleanedPhotosAria' | transloco">
        @for (item of items(); track item.id; let idx = $index) {
          <article
            class="pm-output-card"
            [class.is-failed]="item.status !== 'cleaned'"
            [style.--card-delay]="(idx * 45) + 'ms'"
            role="listitem"
          >
            <div class="pm-card-top">
              <div class="pm-card-thumb-wrap">
                @if (item.previewUrl && !failedPreviewIds().has(item.id)) {
                  <img [src]="item.previewUrl" [alt]="item.fileName" class="pm-card-thumb" (error)="markPreviewFailed(item.id)" />
                } @else {
                  <ts-icon name="image" [size]="24" />
                }
              </div>

              <div class="pm-card-head-info">
                <div class="pm-card-name-row">
                  <strong class="pm-card-name" [title]="item.cleaningResult?.outputFileName || item.fileName">
                    {{ item.cleaningResult?.outputFileName || item.fileName }}
                  </strong>
                  <span hlmBadge variant="secondary" class="pm-card-fmt">
                    {{ item.parsed.formatLabel || (item.parsed.format | uppercase) }}
                  </span>
                </div>

                @if (item.status === 'cleaned' && item.cleaningResult; as res) {
                  <div class="pm-card-sizes font-mono">
                    {{ formatBytes(res.originalSize) }} → {{ formatBytes(res.cleanedSize) }}
                  </div>
                } @else {
                  <div class="pm-card-sizes font-mono">
                    {{ 'photo-metadata.metadataOutput.original' | transloco : { v0: (formatBytes(item.fileSize)) } }}
                  </div>
                }
              </div>
            </div>

            @if (item.status === 'cleaned' && item.cleaningResult; as res) {
              <div class="pm-card-compact-status">
                <span class="pm-compact-badge">
                  <ts-icon name="shield-check" [size]="14" class="pm-compact-ico" />
                  <span>{{ res.removedTags.length === 0 ? 'No hidden data · Clean' : 'Removed ' + res.removedTags.length + ' ' + (res.removedTags.length === 1 ? 'field' : 'fields') }}</span>
                </span>
              </div>

              <!-- Smooth Animated Collapse / Expand Block (Collapsed by default) -->
              <div class="pm-collapse-block" [class.is-open]="isExpanded(item.id)">
                <button
                  type="button"
                  class="pm-collapse-trigger"
                  [attr.aria-expanded]="isExpanded(item.id)"
                  (click)="toggleDetails(item.id)"
                >
                  <span>{{ 'photo-metadata.metadataOutput.verificationAmpDetails' | transloco }}</span>
                  <ts-icon
                    name="chevron-down"
                    [size]="14"
                    class="pm-collapse-chevron"
                    [class.is-rotated]="isExpanded(item.id)"
                  />
                </button>

                <div class="pm-accordion-body" [class.is-open]="isExpanded(item.id)" [attr.aria-hidden]="!isExpanded(item.id)">
                  <div class="pm-accordion-inner">
                    <div class="pm-collapse-content">
                      <p class="pm-verify-detail-line">{{ res.verification.details }}</p>
                      <p class="pm-verify-summary-line">{{ res.summaryText }}</p>

                      <div class="pm-card-checks-row">
                        <span class="pm-check-chip">EXIF: {{ res.verification.exifPresent ? 'Present' : 'Gone' }}</span>
                        <span class="pm-check-chip">XMP: {{ res.verification.xmpPresent ? 'Present' : 'Gone' }}</span>
                        <span class="pm-check-chip">IPTC: {{ res.verification.iptcPresent ? 'Present' : 'Gone' }}</span>
                        <span class="pm-check-chip">GPS: {{ res.verification.gpsPresent ? 'Present' : 'Gone' }}</span>
                      </div>

                      <div class="pm-card-detail-rows">
                        <div class="pm-detail-row">
                          <span>{{ 'photo-metadata.metadataOutput.removedFields' | transloco }}</span>
                          <strong>{{ res.removedTags.length }}</strong>
                        </div>
                        <div class="pm-detail-row">
                          <span>{{ 'photo-metadata.metadataOutput.retainedFields' | transloco }}</span>
                          <strong>{{ res.retainedTags.length }}</strong>
                        </div>
                        <div class="pm-detail-row">
                          <span>{{ 'photo-metadata.metadataOutput.colorProfilePreserved' | transloco }}</span>
                          <strong>{{ options().keepColorProfileAndOrientation && item.parsed.hasColorProfile ? 'Yes' : 'No' }}</strong>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="pm-card-footer">
                @if (item.parsed.format === 'raw') {
                  <button
                    type="button"
                    class="pm-card-preview-btn"
                    (click)="downloadCleanPreview.emit(item)"
                    [attr.title]="'photo-metadata.metadataOutput.extractCleanEmbeddedJpegPreviewFor' | transloco"
                  >
                    <span>{{ 'photo-metadata.metadataOutput.cleanJpegPreview' | transloco }}</span>
                  </button>
                }
                <button
                  type="button"
                  class="pm-card-download-btn"
                  (click)="downloadSingle.emit(item)"
                >
                  <ts-icon name="download" [size]="14" class="pm-dl-icon" />
                  <span>{{ 'common.actions.download' | transloco }}</span>
                </button>
              </div>
            } @else {
              <div class="pm-card-status-error" role="alert">
                <ts-icon name="alert-triangle" [size]="16" class="pm-status-ico" />
                <div class="pm-status-copy">
                  <strong>{{ 'photo-metadata.metadataOutput.downloadBlocked' | transloco }}</strong>
                  <span>{{ item.errorMessage || 'Verification failed: metadata still detected in output.' }}</span>
                </div>
              </div>
            }
          </article>
        }
      </div>

      @if (firstVerifiedResult(); as firstOk) {
        <ts-next-step-suggestions
          [resultReady]="true"
          [context]="{
            sourceToolId: 'photo-metadata',
            producedType: 'image',
            outputSizeBytes: firstOk.blob.size,
            completedIntent: 'inspect'
          }"
          [completionKey]="firstOk.filename + ':' + firstOk.blob.size"
          [outputFile]="firstOk.blob"
          [outputFilename]="firstOk.filename"
        />
      }
    </div>
  `,
  styles: [`
    .pm-output-wrapper {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .pm-screen-enter {
      animation: pmScreenIn 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    @keyframes pmScreenIn {
      from {
        opacity: 0;
        transform: translateY(10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .pm-output-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 16px;
      padding: 18px 20px;
      border-radius: 20px;
      background: var(--ts-surface-card);
      border: 1px solid var(--border-subtle);
      box-shadow: var(--shadow-sm);
    }

    .pm-output-title-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
      max-width: 620px;
    }

    .pm-output-eyebrow {
      display: flex;
      align-items: center;
    }

    .pm-verified-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      padding: 3px 10px;
      border-radius: 999px;
    }

    .pm-verified-pill.is-verified {
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      border: 1px solid var(--tool-accent-border, rgba(37, 99, 235, 0.22));
      color: var(--pm-accent-text, #1D4ED8);
    }

    .pm-verified-pill.is-warn {
      background: var(--warn-bg);
      border: 1px solid var(--warn-border);
      color: var(--warn-text);
    }

    .pm-verified-pill.is-fail {
      background: var(--danger-bg);
      border: 1px solid var(--danger-border);
      color: var(--danger-text);
    }

    .pm-output-title {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--text-primary);
    }

    .pm-output-subtitle {
      margin: 0;
      font-size: 14px;
      line-height: 1.5;
      color: var(--text-secondary);
    }

    .pm-output-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }

    .pm-output-primary-btn {
      height: 42px;
      padding: 0 18px;
      border-radius: 12px;
      border: none;
      background: var(--pm-btn-blue, #2563EB);
      color: #FFFFFF;
      font-family: var(--ts-font-sans);
      font-size: 13.5px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      cursor: pointer;
      box-shadow: 0 6px 16px -4px var(--tool-accent-glow, rgba(37, 99, 235, 0.35));
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  filter 180ms ease;
    }

    .pm-dl-icon {
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pm-output-primary-btn:hover:not(:disabled),
    .pm-card-download-btn:hover {
      transform: translateY(-1px);
      filter: brightness(0.96);
    }

    .pm-output-primary-btn:hover:not(:disabled) .pm-dl-icon,
    .pm-card-download-btn:hover .pm-dl-icon {
      transform: translateY(2px);
    }

    .pm-output-primary-btn:active:not(:disabled),
    .pm-card-download-btn:active {
      transform: scale(0.98);
    }

    .pm-output-primary-btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    /* Back to Review Button with smooth hover & arrow glide */
    .pm-output-secondary-btn {
      height: 40px;
      padding: 0 14px;
      border-radius: 12px;
      border: 1px solid var(--border-default);
      background: var(--ts-surface-subtle);
      color: var(--text-primary);
      font-family: var(--ts-font-sans);
      font-size: 13.5px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      cursor: pointer;
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  background-color 180ms ease,
                  border-color 180ms ease,
                  color 180ms ease,
                  box-shadow 180ms ease;
    }

    .pm-back-arrow {
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pm-output-secondary-btn:hover {
      background: var(--tool-accent-soft, rgba(37, 99, 235, 0.08));
      border-color: var(--tool-accent-border, rgba(37, 99, 235, 0.3));
      color: var(--accent, #2563EB);
      transform: translateY(-1px);
      box-shadow: var(--shadow-sm);
    }

    .pm-output-secondary-btn:hover .pm-back-arrow {
      transform: translateX(-3px);
    }

    .pm-output-secondary-btn:active {
      transform: scale(0.98);
    }

    /* Start Over Button: clean at rest, vivid red tint + red text + red border on hover */
    .pm-output-start-over-btn {
      height: 40px;
      padding: 0 14px;
      border-radius: 12px;
      border: 1px solid var(--border-subtle);
      background: transparent;
      color: var(--text-secondary);
      font-family: var(--ts-font-sans);
      font-size: 13.5px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      cursor: pointer;
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  background-color 180ms ease,
                  border-color 180ms ease,
                  color 180ms ease;
    }

    .pm-reset-icon {
      transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pm-output-start-over-btn:hover {
      color: #DC2626;
      background: rgba(239, 68, 68, 0.09);
      border-color: rgba(239, 68, 68, 0.4);
      transform: translateY(-1px);
    }

    :host-context([data-theme="dark"]) .pm-output-start-over-btn:hover {
      color: #F87171;
      background: rgba(239, 68, 68, 0.14);
      border-color: rgba(248, 113, 113, 0.45);
    }

    .pm-output-start-over-btn:hover .pm-reset-icon {
      transform: rotate(-45deg);
    }

    .pm-output-start-over-btn:active {
      transform: scale(0.98);
    }

    /* Output Grid */
    .pm-output-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
      gap: 16px;
      align-items: start;
    }

    .pm-output-card {
      border-radius: 18px;
      background: var(--ts-surface-card);
      border: 1px solid var(--border-subtle);
      box-shadow: var(--shadow-sm);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      animation: pmCardStaggerIn 320ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
      animation-delay: var(--card-delay, 0ms);
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 200ms ease,
                  border-color 200ms ease;
    }

    .pm-output-card:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow-md);
      border-color: var(--border-default);
    }

    @keyframes pmCardStaggerIn {
      from {
        opacity: 0;
        transform: translateY(10px) scale(0.985);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .pm-output-card.is-failed {
      border-color: var(--danger-border);
    }

    .pm-card-top {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .pm-card-thumb-wrap {
      width: 50px;
      height: 50px;
      border-radius: 12px;
      overflow: hidden;
      background: var(--ts-surface-subtle);
      border: 1px solid var(--border-subtle);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: var(--text-muted);
    }

    .pm-card-thumb {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .pm-card-head-info {
      min-width: 0;
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .pm-card-name-row {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .pm-card-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--text-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .pm-card-fmt {
      font-family: var(--ts-font-mono);
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--chip-bg);
      border: 1px solid var(--chip-border);
      color: var(--chip-text);
      flex-shrink: 0;
    }

    .pm-card-sizes {
      font-size: 12px;
      color: var(--text-secondary);
    }

    .pm-card-compact-status {
      display: flex;
      align-items: center;
    }

    .pm-compact-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-primary);
    }

    .pm-compact-ico {
      color: var(--pm-accent-text, #1D4ED8);
      flex-shrink: 0;
    }

    /* Smooth Animated Collapse / Expand Block */
    .pm-collapse-block {
      border-radius: 12px;
      background: var(--ts-surface-subtle);
      border: 1px solid var(--border-subtle);
      overflow: hidden;
      transition: border-color 200ms ease, background-color 200ms ease;
    }

    .pm-collapse-block.is-open {
      border-color: var(--border-default);
    }

    .pm-collapse-trigger {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 9px 12px;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      font-family: var(--ts-font-sans);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 160ms ease, color 160ms ease;
    }

    .pm-collapse-trigger:hover {
      background: var(--bg-hover);
      color: var(--text-primary);
    }

    .pm-collapse-chevron {
      transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .pm-collapse-chevron.is-rotated {
      transform: rotate(180deg);
    }

    .pm-accordion-body {
      display: grid;
      grid-template-rows: 0fr;
      opacity: 0;
      transition: grid-template-rows 260ms cubic-bezier(0.22, 1, 0.36, 1),
                  opacity 200ms ease;
    }

    .pm-accordion-body.is-open {
      grid-template-rows: 1fr;
      opacity: 1;
    }

    .pm-accordion-inner {
      overflow: hidden;
    }

    .pm-collapse-content {
      padding: 10px 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      border-top: 1px solid var(--border-subtle);
    }

    .pm-verify-detail-line,
    .pm-verify-summary-line {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.45;
    }

    .pm-verify-detail-line {
      font-weight: 600;
      color: var(--text-primary);
    }

    .pm-verify-summary-line {
      color: var(--text-secondary);
    }

    .pm-card-checks-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .pm-check-chip {
      font-family: var(--ts-font-mono);
      font-size: 11px;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--ts-surface-card);
      border: 1px solid var(--border-subtle);
      color: var(--text-secondary);
    }

    .pm-card-detail-rows {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12px;
      padding-top: 4px;
    }

    .pm-detail-row {
      display: flex;
      justify-content: space-between;
      color: var(--text-secondary);
    }

    .pm-detail-row strong {
      color: var(--text-primary);
    }

    .pm-card-status-error {
      display: flex;
      gap: 10px;
      padding: 11px 12px;
      border-radius: 12px;
      font-size: 13px;
      line-height: 1.4;
      background: var(--danger-bg);
      border: 1px solid var(--danger-border);
      color: var(--danger-text);
    }

    .pm-status-ico {
      flex-shrink: 0;
      margin-top: 2px;
    }

    .pm-status-copy {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .pm-status-copy strong {
      font-weight: 600;
    }

    .pm-card-footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
      margin-top: auto;
      padding-top: 2px;
    }

    .pm-card-preview-btn {
      width: 100%;
      height: 34px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--border-default);
      background: var(--ts-surface-subtle);
      color: var(--text-primary);
      font-family: var(--ts-font-sans);
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 160ms ease, border-color 160ms ease;
    }

    .pm-card-preview-btn:hover {
      background: var(--bg-hover);
      border-color: var(--pm-accent-text, #1D4ED8);
    }

    .pm-card-download-btn {
      width: 100%;
      height: 36px;
      padding: 0 14px;
      border-radius: 10px;
      border: none;
      background: var(--pm-btn-blue, #2563EB);
      color: #FFFFFF;
      font-family: var(--ts-font-sans);
      font-size: 13px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      cursor: pointer;
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
                  filter 180ms ease;
    }

    @media (max-width: 639px) {
      .pm-output-grid {
        grid-template-columns: 1fr;
      }

      .pm-output-header {
        padding: 16px;
      }

      .pm-output-actions {
        width: 100%;
      }

      .pm-output-primary-btn {
        width: 100%;
        justify-content: center;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .pm-screen-enter,
      .pm-output-card,
      .pm-accordion-body,
      .pm-collapse-chevron,
      .pm-output-primary-btn,
      .pm-output-secondary-btn,
      .pm-output-start-over-btn,
      .pm-card-download-btn,
      .pm-back-arrow,
      .pm-dl-icon,
      .pm-reset-icon {
        animation: none !important;
        transition: none !important;
        transform: none !important;
      }
    }
  `],
})
export class MetadataOutputComponent {
  readonly items = input<PhotoMetadataItem[]>([]);
  readonly verifiedItems = input<PhotoMetadataItem[]>([]);
  readonly failedCount = input<number>(0);

  readonly firstVerifiedResult = computed<{ blob: Blob; filename: string } | null>(() => {
    const first = this.verifiedItems().find((i) => Boolean(i.cleaningResult?.cleanedBlob));
    if (!first?.cleaningResult?.cleanedBlob) return null;
    return {
      blob: first.cleaningResult.cleanedBlob,
      filename: first.cleaningResult.outputFileName || first.fileName,
    };
  });
  readonly isPackagingZip = input<boolean>(false);
  readonly options = input.required<RemovalOptions>();

  readonly downloadSingle = output<PhotoMetadataItem>();
  readonly downloadCleanPreview = output<PhotoMetadataItem>();
  readonly downloadZip = output<void>();
  readonly backToInput = output<void>();
  readonly startOver = output<void>();

  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });

  async saveVerifiedToDropbox(): Promise<void> {
    await this.saveVerifiedToCloud('dropbox');
  }

  async saveVerifiedToGoogleDrive(): Promise<void> {
    await this.saveVerifiedToCloud('google');
  }

  private async saveVerifiedToCloud(provider: 'dropbox' | 'google'): Promise<void> {
    const files = this.verifiedItems()
      .filter((item) => Boolean(item.cleaningResult?.cleanedBlob))
      .map((item) => ({
        blob: item.cleaningResult!.cleanedBlob,
        fileName: item.cleaningResult!.outputFileName || item.fileName
      }));
    if (files.length === 0) return;
    if (provider === 'google' && this.cloudGoogleDrive) {
      await this.cloudGoogleDrive.openExportModal({ title: 'Save cleaned photos to Google Drive', files });
    } else if (provider === 'dropbox' && this.cloudDropbox) {
      await this.cloudDropbox.openExportModal({ title: 'Save cleaned photos to Dropbox', files });
    }
  }

  readonly expandedIds = signal<Set<string>>(new Set());
  readonly failedPreviewIds = signal<Set<string>>(new Set());

  markPreviewFailed(id: string): void {
    this.failedPreviewIds.update((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }

  readonly headline = computed(() => {
    const ok = this.verifiedItems().length;
    const fail = this.failedCount();
    if (ok === 0 && fail > 0) {
      return 'Verification failed — download blocked';
    }
    if (ok === 1 && fail === 0) {
      return 'Your clean photo is ready';
    }
    if (fail > 0) {
      return `${ok} ${ok === 1 ? 'photo' : 'photos'} cleaned (${fail} blocked)`;
    }
    return `${ok} clean photos ready`;
  });

  readonly subtitle = computed(() => {
    const opts = this.options();
    if (this.verifiedItems().length === 0 && this.failedCount() > 0) {
      return 'One or more cleaned files failed the independent second-reader check and cannot be downloaded.';
    }
    if (opts.mode === 'location-only') {
      return 'GPS and location metadata were verified removed while preserving camera details and original pixels.';
    }
    return 'EXIF, XMP, IPTC, GPS, comments, and thumbnails were verified removed without re-encoding pixels.';
  });

  isExpanded(id: string): boolean {
    return this.expandedIds().has(id);
  }

  toggleDetails(id: string): void {
    this.expandedIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  formatBytes(bytes: number): string {
    return formatByteSize(bytes);
  }
}
