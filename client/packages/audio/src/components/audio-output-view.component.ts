// packages/audio/src/components/audio-output-view.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  ElementRef,
  HostListener,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { CloudDropboxService, CloudGoogleDriveService, HlmButton, TsDropboxButtonComponent, TsIconComponent, TsTooltipDirective, createAnimatedDisclosure } from '@acklet/tool-shell';
import { formatBytes } from '@acklet/shared';
import { AudioProcessResult } from '../audio-ffmpeg.service';
import {
  formatTimeMmSsMs,
  renameFilenamePreservingExtension,
  splitFilenameBaseAndExt,
} from '../audio-time.util';
import { AckletAudioPlayerComponent } from './acklet-audio-player.component';

import { TranslocoPipe } from '@jsverse/transloco';
export interface AudioDownloadOption {
  id: 'trimmed' | 'full';
  label: string;
  description: string;
  icon: string;
}

@Component({
  selector: 'acklet-audio-output-view',
  standalone: true,
  imports: [CommonModule, HlmButton, TsIconComponent, TsTooltipDirective, TsDropboxButtonComponent, AckletAudioPlayerComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="ao-card"
      role="region"
      [attr.aria-label]="ariaLabel()"
    >
      <div class="ao-top-bar">
        <div class="ao-hero-row">
          <div class="ao-status-icon" aria-hidden="true">
            <ts-icon name="check-circle" [size]="22" />
          </div>
          <div class="ao-heading-block">
            <h2 class="ao-title">{{ heading() }}</h2>
            <p class="ao-subtitle">{{ subheading() }}</p>
          </div>
        </div>

        <div class="ao-top-badges">
          <span class="ao-format-badge font-mono">{{ result().formatLabel }}</span>
          @for (badge of result().appliedSettings ?? []; track badge) {
            <span class="ao-setting-badge font-mono">{{ badge }}</span>
          }
        </div>
      </div>

      <div class="ao-summary-grid" [attr.aria-label]="'audioShared.audioOutputView.outputAudioSummaryAria' | transloco">
        <div class="ao-stat ao-stat-wide">
          <span class="ao-stat-label">{{ 'audioShared.audioOutputView.fileName' | transloco }}</span>
          @if (isRenamingMain()) {
            <div class="ao-rename-row">
              <input
                type="text"
                class="ao-rename-input font-mono"
                [value]="renameMainDraft()"
                (input)="renameMainDraft.set($any($event.target).value)"
                (keydown.enter)="commitMainRename()"
                (keydown.escape)="cancelMainRename()"
                [attr.aria-label]="'audioShared.audioOutputView.newFileNameAria' | transloco"
              />
              @if (mainExt()) {
                <span class="ao-rename-ext font-mono">.{{ mainExt() }}</span>
              }
              <button
                type="button"
                class="ao-inline-icon-btn is-confirm"
                (click)="commitMainRename()"
                [tsTooltip]="'audioShared.audioOutputView.saveName' | transloco"
                [attr.aria-label]="'audioShared.audioOutputView.saveFileNameAria' | transloco"
              >
                <ts-icon name="check" [size]="14" />
              </button>
              <button
                type="button"
                class="ao-inline-icon-btn"
                (click)="cancelMainRename()"
                [tsTooltip]="'common.actions.cancel' | transloco"
                [attr.aria-label]="'audioShared.audioOutputView.cancelRenameAria' | transloco"
              >
                <ts-icon name="x" [size]="14" />
              </button>
            </div>
          } @else {
            <div class="ao-filename-row">
              <span class="ao-stat-value font-mono ao-ellipsis">{{ result().filename }}</span>
              <button
                type="button"
                class="ao-inline-icon-btn"
                (click)="startMainRename()"
                [tsTooltip]="'audioShared.audioOutputView.renameFile' | transloco"
                [attr.aria-label]="'audioShared.audioOutputView.renameConvertedFileAria' | transloco"
              >
                <ts-icon name="pencil" [size]="13" />
              </button>
            </div>
          }
        </div>
        <div class="ao-stat">
          <span class="ao-stat-label">{{ 'audioShared.audioOutputView.format' | transloco }}</span>
          <span class="ao-stat-value">{{ result().formatLabel }}</span>
        </div>
        <div class="ao-stat">
          <span class="ao-stat-label">{{ 'audioShared.audioOutputView.size' | transloco }}</span>
          <span class="ao-stat-value font-mono">{{ formattedSize() }}</span>
        </div>
        <div class="ao-stat">
          <span class="ao-stat-label">{{ batchItems().length > 1 ? 'Tracks' : 'Duration' }}</span>
          <span class="ao-stat-value font-mono">
            {{ batchItems().length > 1 ? (batchItems().length + ' files (ZIP)') : formattedDuration() }}
          </span>
        </div>
      </div>

      @if (previewUrl(); as srcUrl) {
        @if (batchItems().length <= 1) {
          <div class="ao-preview-box">
            <span class="ao-stat-label">{{ 'audioShared.audioOutputView.preview' | transloco }}</span>
            <acklet-audio-player
              [src]="srcUrl"
              [durationHintSec]="result().durationSec"
              [ariaLabel]="'audioShared.audioOutputView.previewProcessedAudioOutputAria' | transloco"
            />
          </div>
        }
      }

      @if (batchItems().length > 1) {
        <div class="ao-batch-list" [attr.aria-label]="'audioShared.audioOutputView.convertedBatchTracksAria' | transloco">
          @for (item of batchItems(); track item.filename + '_' + $index; let i = $index) {
            <div class="ao-batch-item-row">
              @if (renamingBatchIndex() === i) {
                <div class="ao-rename-row ao-batch-rename-row">
                  <input
                    type="text"
                    class="ao-rename-input font-mono"
                    [value]="renameBatchDraft()"
                    (input)="renameBatchDraft.set($any($event.target).value)"
                    (keydown.enter)="commitBatchRename(i)"
                    (keydown.escape)="cancelBatchRename()"
                    [attr.aria-label]="'audioShared.audioOutputView.renameTrackAria' | transloco"
                  />
                  @if (batchItemExt(item.filename)) {
                    <span class="ao-rename-ext font-mono">.{{ batchItemExt(item.filename) }}</span>
                  }
                  <button
                    type="button"
                    class="ao-inline-icon-btn is-confirm"
                    (click)="commitBatchRename(i)"
                    [tsTooltip]="'audioShared.audioOutputView.saveName' | transloco"
                    [attr.aria-label]="'audioShared.audioOutputView.saveTrackNameAria' | transloco"
                  >
                    <ts-icon name="check" [size]="14" />
                  </button>
                  <button
                    type="button"
                    class="ao-inline-icon-btn"
                    (click)="cancelBatchRename()"
                    [tsTooltip]="'common.actions.cancel' | transloco"
                    [attr.aria-label]="'audioShared.audioOutputView.cancelRenameAria' | transloco"
                  >
                    <ts-icon name="x" [size]="14" />
                  </button>
                </div>
              } @else {
                <div class="ao-batch-copy" (click)="downloadBatchItem.emit(item)">
                  <span class="ao-batch-name">{{ item.filename }}</span>
                  <div class="ao-batch-sub">
                    <span class="ao-batch-fmt-badge font-mono">{{ item.formatLabel }}</span>
                    @for (badge of item.appliedSettings ?? []; track badge) {
                      <span class="ao-batch-detail-pill font-mono">{{ badge }}</span>
                    }
                    <span class="font-mono ao-batch-meta">{{ formatSize(item.sizeBytes) }}</span>
                    <span class="ao-batch-dot" aria-hidden="true">{{ 'audioShared.audioOutputView.middot' | transloco }}</span>
                    <span class="font-mono ao-batch-meta">{{ formatItemDuration(item.durationSec) }}</span>
                  </div>
                </div>
                <div class="ao-batch-row-actions">
                  <button
                    type="button"
                    class="ao-inline-icon-btn"
                    (click)="startBatchRename(i, item.filename)"
                    [tsTooltip]="'audioShared.audioOutputView.renameFile' | transloco"
                    [attr.aria-label]="'Rename ' + item.filename"
                  >
                    <ts-icon name="pencil" [size]="14" />
                  </button>
                  <button
                    type="button"
                    class="ao-batch-dl-btn"
                    (click)="downloadBatchItem.emit(item)"
                    [tsTooltip]="'audioShared.audioOutputView.downloadFile' | transloco"
                    [attr.aria-label]="'Download ' + item.filename"
                  >
                    <ts-icon name="download" [size]="15" />
                  </button>
                </div>
              }
            </div>
          }
        </div>
      }

      <div class="ao-actions-row">
        @if (downloadOptions().length > 0) {
          <div class="ao-download-split" #menuContainer>
            <div class="ao-split-group" [class.is-disabled]="isPreparingAlternate()">
              <button
                type="button"
                class="ao-split-main-btn"
                [disabled]="isPreparingAlternate()"
                (click)="download.emit()"
              >
                <ts-icon name="download" [size]="16" />
                <span>{{ isPreparingAlternate() ? 'Preparing...' : downloadLabel() }}</span>
              </button>

              <button
                type="button"
                class="ao-split-chevron-btn"
                [disabled]="isPreparingAlternate()"
                (click)="toggleMenu($event)"
                aria-haspopup="menu"
                [attr.aria-expanded]="isMenuOpen()"
                [attr.aria-label]="'audioShared.audioOutputView.moreDownloadOptionsAria' | transloco"
              >
                <ts-icon [name]="isMenuOpen() ? 'chevron-up' : 'chevron-down'" [size]="14" />
              </button>
            </div>

            @if (downloadMenu.rendered()) {
              <div
                class="ao-dropdown-menu"
                [class.is-closing]="downloadMenu.closing()"
                role="menu"
                [attr.aria-label]="'audioShared.audioOutputView.downloadOptionsAria' | transloco"
              >
                @for (opt of downloadOptions(); track opt.id) {
                  <button
                    type="button"
                    role="menuitem"
                    class="ao-menu-item"
                    (click)="selectDownloadOption(opt.id)"
                  >
                    <ts-icon [name]="opt.icon" [size]="15" class="ao-menu-icon" />
                    <div class="ao-menu-copy">
                      <span class="ao-menu-label">{{ opt.label }}</span>
                      <span class="ao-menu-desc">{{ opt.description }}</span>
                    </div>
                  </button>
                }
              </div>
            }
          </div>
        } @else {
          <button
            type="button"
            hlmBtn variant="default"
            class="ao-primary-btn"
            (click)="download.emit()"
          >
            <ts-icon name="download" [size]="16" />
            <span>{{ downloadLabel() }}</span>
          </button>
        }

        @if (cloudDropbox?.isConfigured()) {
          <ts-dropbox-button
            mode="export"
            label="Save to Dropbox"
            (exportRequested)="saveToDropbox()"
          />
        }

        @if (cloudGoogleDrive?.isConfigured()) {
          <ts-cloud-button
            provider="google"
            mode="export"
            label="Save to Drive"
            (exportRequested)="saveToGoogleDrive()"
          />
        }

        @if (convertAgainLabel()) {
          <button
            type="button"
            hlmBtn variant="outline"
            class="ao-again-btn"
            (click)="convertAgain.emit()"
          >
            <ts-icon name="repeat" [size]="15" />
            <span>{{ convertAgainLabel() }}</span>
          </button>
        }

        <button
          type="button"
          hlmBtn variant="outline"
          class="ao-danger-outline-btn"
          (click)="startOver.emit()"
        >
          <ts-icon name="rotate-ccw" [size]="15" />
          <span>{{ startOverLabel() }}</span>
        </button>

        @if (crossToolLabel() && batchItems().length <= 1) {
          <button
            type="button"
            hlmBtn variant="outline"
            class="ao-handoff-btn"
            (click)="openInOtherTool.emit()"
          >
            <ts-icon [name]="crossToolIcon()" [size]="15" />
            <span>{{ crossToolLabel() }}</span>
          </button>
        }
      </div>
    </section>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
    }

    .ao-card {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: 100%;
      max-width: 780px;
      margin: 0 auto;
      padding: 22px;
      border-radius: var(--shell-radius, var(--ts-radius-card, 20px));
      background: linear-gradient(
        180deg,
        color-mix(in srgb, var(--ts-glass, #F0F3FF) calc(var(--ts-a1, .52) * 58%), transparent),
        color-mix(in srgb, var(--ts-glass, #F0F3FF) calc(var(--ts-a2, .34) * 52%), transparent)
      );
      -webkit-backdrop-filter: var(--ts-blur, blur(10px) saturate(160%));
      backdrop-filter: var(--ts-blur, blur(10px) saturate(160%));
      box-shadow: var(--ts-edge), var(--ts-shadow);
      animation: aoEnter 240ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    :host-context([data-theme="dark"]) .ao-card,
    [data-theme="dark"] .ao-card {
      background: linear-gradient(
        180deg,
        color-mix(in srgb, var(--ts-glass, #1C2029) calc(var(--ts-a1, .52) * 62%), transparent),
        color-mix(in srgb, var(--ts-glass, #1C2029) calc(var(--ts-a2, .34) * 56%), transparent)
      );
    }

    @keyframes aoEnter {
      from {
        opacity: 0;
        transform: translateY(8px) scale(0.99);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    .ao-top-bar {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .ao-hero-row {
      display: flex;
      align-items: center;
      gap: 14px;
      min-width: 0;
      flex: 1;
    }

    .ao-status-icon {
      width: 44px;
      height: 44px;
      border-radius: var(--ts-radius-control, 12px);
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--success-soft);
      color: var(--success);
      border: 1px solid var(--success-border);
      flex-shrink: 0;
    }

    .ao-heading-block {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .ao-title {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      color: var(--text);
    }

    .ao-subtitle {
      margin: 0;
      font-size: 13px;
      color: var(--text-2);
    }

    .ao-top-badges {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      flex-wrap: wrap;
    }

    .ao-format-badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 9px;
      border-radius: 9999px;
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
      color: var(--accent-strong);
      font-size: 11.5px;
      font-weight: 700;
    }

    .ao-setting-badge {
      display: inline-flex;
      align-items: center;
      padding: 3px 8px;
      border-radius: 9999px;
      background: var(--ts-surface-raised, #FFFFFF);
      border: 1px solid var(--border);
      color: var(--text-2);
      font-size: 11px;
      font-weight: 600;
    }

    :host-context([data-theme="dark"]) .ao-setting-badge,
    [data-theme="dark"] .ao-setting-badge {
      background: rgba(255, 255, 255, 0.06);
    }

    .ao-filename-row,
    .ao-rename-row {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .ao-rename-input {
      flex: 1;
      min-width: 120px;
      height: 30px;
      padding: 0 9px;
      border-radius: 8px;
      border: 1px solid var(--accent);
      background: var(--ts-surface-raised, #FFFFFF);
      color: var(--text);
      font-size: 13px;
      font-weight: 600;
      outline: none;
    }

    :host-context([data-theme="dark"]) .ao-rename-input,
    [data-theme="dark"] .ao-rename-input {
      background: rgba(255, 255, 255, 0.08);
    }

    .ao-rename-ext {
      font-size: 12px;
      font-weight: 600;
      color: var(--text-3);
      flex-shrink: 0;
    }

    .ao-inline-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text-2);
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
    }

    .ao-inline-icon-btn:hover {
      background: var(--accent-soft);
      border-color: var(--accent-border);
      color: var(--accent-strong);
    }

    .ao-inline-icon-btn.is-confirm {
      color: var(--success, #16a34a);
      border-color: var(--success-border, rgba(22, 163, 74, 0.3));
      background: var(--success-soft, rgba(22, 163, 74, 0.1));
    }

    .ao-summary-grid,
    .ao-preview-box,
    .ao-batch-list {
      border-radius: var(--ts-radius-inner, 14px);
      background: color-mix(
        in srgb,
        var(--accent-soft, rgba(37, 99, 235, 0.08)) 42%,
        color-mix(in srgb, var(--ts-surface-raised, #FFFFFF) 86%, transparent)
      );
      border: 1px solid color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 55%, var(--border));
    }

    :host-context([data-theme="dark"]) .ao-summary-grid,
    :host-context([data-theme="dark"]) .ao-preview-box,
    :host-context([data-theme="dark"]) .ao-batch-list,
    [data-theme="dark"] .ao-summary-grid,
    [data-theme="dark"] .ao-preview-box,
    [data-theme="dark"] .ao-batch-list {
      background: color-mix(in srgb, var(--accent-soft, rgba(59, 130, 246, 0.14)) 34%, rgba(255, 255, 255, 0.03));
      border-color: color-mix(in srgb, var(--accent-border, rgba(96, 165, 250, 0.28)) 52%, rgba(255, 255, 255, 0.1));
    }

    .ao-summary-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      padding: 14px 16px;
    }

    .ao-stat {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }

    .ao-stat-wide {
      grid-column: 1 / -1;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border);
    }

    .ao-stat-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-2);
    }

    .ao-stat-value {
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
    }

    .ao-ellipsis {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ao-preview-box {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 12px 14px;
    }

    .ao-audio-player {
      width: 100%;
      height: 36px;
    }

    .ao-batch-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px;
      max-height: 220px;
      overflow-y: auto;
      border-radius: var(--ts-radius-inner, 14px);
      background: var(--at-inset-bg, rgba(15, 23, 42, 0.03));
      border: 1px solid var(--at-inset-border, var(--border));
    }

    .ao-batch-item-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 9px 12px;
      border-radius: var(--ts-radius-sm, 10px);
      border: 1px solid var(--border);
      background: var(--ts-surface-raised);
      color: var(--text);
      font-size: 12.5px;
      transition: border-color 140ms ease, background-color 140ms ease;
    }

    .ao-batch-item-row:hover {
      border-color: var(--accent-border);
    }

    .ao-batch-copy {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      flex: 1;
      cursor: pointer;
    }

    .ao-batch-rename-row {
      width: 100%;
    }

    .ao-batch-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
      font-size: 13px;
      color: var(--text);
    }

    .ao-batch-sub {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }

    .ao-batch-fmt-badge {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 5px;
      background: var(--accent-soft);
      border: 1px solid var(--accent-border);
      color: var(--accent-strong);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.02em;
    }

    .ao-batch-detail-pill {
      display: inline-flex;
      align-items: center;
      padding: 1px 6px;
      border-radius: 5px;
      background: var(--ts-surface, rgba(15, 23, 42, 0.04));
      border: 1px solid var(--border);
      color: var(--text-2);
      font-size: 10px;
      font-weight: 600;
    }

    .ao-batch-meta {
      color: var(--text-3, var(--text-2));
      font-size: 11px;
    }

    .ao-batch-dot {
      color: var(--text-3, var(--text-2));
      font-size: 11px;
    }

    .ao-batch-row-actions {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .ao-batch-dl-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--ts-surface, transparent);
      color: var(--text-2);
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
    }

    .ao-batch-dl-btn:hover {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }

    .ao-actions-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .ao-primary-btn {
      background: var(--accent) !important;
      color: var(--accent-ink) !important;
    }

    .ao-primary-btn:hover:not(:disabled) {
      background: var(--accent-hover) !important;
    }

    /* Split Download Button + Dropdown (Trimmer Output) */
    .ao-download-split {
      position: relative;
      display: inline-flex;
    }

    .ao-split-group {
      display: inline-flex;
      align-items: stretch;
      height: 40px;
      border-radius: var(--ts-radius-control, 12px);
      background: var(--accent);
      color: var(--accent-ink);
      overflow: hidden;
    }

    .ao-split-group.is-disabled {
      opacity: 0.55;
      pointer-events: none;
    }

    .ao-split-main-btn {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 0 14px 0 16px;
      background: transparent;
      color: inherit;
      font-size: 13.5px;
      font-weight: 600;
      border: none;
      cursor: pointer;
    }

    .ao-split-main-btn:hover:not(:disabled),
    .ao-split-chevron-btn:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.12);
    }

    .ao-split-chevron-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 34px;
      background: transparent;
      color: inherit;
      border: none;
      border-left: 1px solid rgba(255, 255, 255, 0.24);
      cursor: pointer;
    }

    .ao-dropdown-menu {
      position: absolute;
      top: calc(100% + 6px);
      left: 0;
      min-width: 240px;
      padding: 6px;
      border-radius: 12px;
      background: var(--ts-surface-raised, #FFFFFF);
      border: 1px solid var(--border);
      box-shadow: var(--ts-shadow);
      z-index: 40;
      display: flex;
      flex-direction: column;
      gap: 2px;
      transform-origin: top left;
      animation: aoMenuIn 190ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
    }

    .ao-dropdown-menu.is-closing {
      pointer-events: none;
      animation: aoMenuOut 155ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
    }

    @keyframes aoMenuIn {
      from {
        opacity: 0;
        transform: translateY(-6px) scale(0.95);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes aoMenuOut {
      from {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
      to {
        opacity: 0;
        transform: translateY(-6px) scale(0.95);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ao-dropdown-menu {
        animation: aoMenuFadeIn 80ms linear forwards !important;
      }

      .ao-dropdown-menu.is-closing {
        animation: aoMenuFadeOut 80ms linear forwards !important;
      }
    }

    @keyframes aoMenuFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes aoMenuFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }

    :host-context([data-theme="dark"]) .ao-dropdown-menu,
    [data-theme="dark"] .ao-dropdown-menu {
      background: #18181B;
      border-color: rgba(255, 255, 255, 0.12);
    }

    .ao-menu-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      width: 100%;
      padding: 8px 10px;
      border-radius: 8px;
      border: none;
      background: transparent;
      color: var(--text);
      text-align: left;
      cursor: pointer;
    }

    .ao-menu-item:hover {
      background: var(--accent-soft);
      color: var(--accent-strong);
    }

    .ao-menu-icon {
      margin-top: 2px;
      flex-shrink: 0;
    }

    .ao-menu-copy {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .ao-menu-label {
      font-size: 13px;
      font-weight: 600;
    }

    .ao-menu-desc {
      font-size: 11.5px;
      color: var(--text-2);
    }

    .ao-card .ao-danger-outline-btn {
      background: transparent !important;
      border: 1px solid var(--border) !important;
      color: var(--text-2) !important;
      transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease !important;
    }

    .ao-card .ao-danger-outline-btn:hover:not(:disabled),
    .ao-card .ao-danger-outline-btn:focus-visible {
      background: var(--danger-soft, rgba(239, 68, 68, 0.1)) !important;
      border-color: #EF4444 !important;
      color: #DC2626 !important;
    }

    :host-context([data-theme="dark"]) .ao-card .ao-danger-outline-btn:hover:not(:disabled),
    :host-context([data-theme="dark"]) .ao-card .ao-danger-outline-btn:focus-visible,
    [data-theme="dark"] .ao-card .ao-danger-outline-btn:hover:not(:disabled),
    [data-theme="dark"] .ao-card .ao-danger-outline-btn:focus-visible {
      background: var(--danger-soft, rgba(239, 68, 68, 0.14)) !important;
      border-color: #F87171 !important;
      color: #F87171 !important;
    }

    .ao-again-btn,
    .ao-handoff-btn {
      border: 1px solid color-mix(in srgb, var(--accent-border, rgba(37, 99, 235, 0.24)) 42%, var(--border)) !important;
      background: var(--ts-surface-raised, #FFFFFF) !important;
      color: var(--text) !important;
    }

    .ao-handoff-btn {
      margin-left: auto;
    }

    :host-context([data-theme="dark"]) .ao-again-btn,
    :host-context([data-theme="dark"]) .ao-handoff-btn,
    [data-theme="dark"] .ao-again-btn,
    [data-theme="dark"] .ao-handoff-btn {
      background: rgba(255, 255, 255, 0.06) !important;
    }

    .ao-again-btn:hover:not(:disabled),
    .ao-handoff-btn:hover:not(:disabled) {
      background: var(--accent-soft) !important;
      border-color: var(--accent-border) !important;
      color: var(--accent-strong) !important;
    }

    @media (max-width: 720px) {
      .ao-card {
        padding: 16px;
      }

      .ao-summary-grid {
        grid-template-columns: 1fr;
      }

      .ao-handoff-btn {
        margin-left: 0;
      }
    }

    @media (max-width: 720px), (pointer: coarse) {
      .ao-inline-icon-btn,
      .ao-batch-dl-btn {
        min-width: 44px;
        min-height: 44px;
      }

      .ao-primary-btn,
      .ao-split-main-btn,
      .ao-split-chevron-btn,
      .ao-again-btn,
      .ao-danger-outline-btn,
      .ao-handoff-btn,
      .ao-menu-item {
        min-height: 44px;
      }
    }
  `],
})
export class AudioOutputViewComponent implements OnDestroy {
  readonly menuContainer = viewChild<ElementRef<HTMLElement>>('menuContainer');
  readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });

  readonly ariaLabel = input<string>('Audio output result');
  readonly heading = input.required<string>();
  readonly subheading = input.required<string>();
  readonly downloadLabel = input<string>('Download');
  readonly convertAgainLabel = input<string | null>(null);
  readonly startOverLabel = input<string>('Start over');
  readonly crossToolLabel = input<string | null>(null);
  readonly crossToolIcon = input<string>('arrow-left-right');
  readonly downloadOptions = input<readonly AudioDownloadOption[]>([]);
  readonly isPreparingAlternate = input<boolean>(false);
  readonly batchItems = input<readonly AudioProcessResult[]>([]);

  readonly result = input.required<AudioProcessResult>();
  readonly previewUrl = input<string | null>(null);
  readonly downloaded = input<boolean>(false);
  readonly memoryFreed = input<boolean>(false);

  readonly download = output<void>();
  readonly downloadOptionSelect = output<'trimmed' | 'full'>();
  readonly downloadBatchItem = output<AudioProcessResult>();
  readonly convertAgain = output<void>();
  readonly startOver = output<void>();
  readonly openInOtherTool = output<void>();
  readonly renameOutput = output<string>();
  readonly renameBatchItem = output<{ index: number; filename: string }>();

  readonly downloadMenu = createAnimatedDisclosure(170);
  readonly isMenuOpen = this.downloadMenu.open;
  readonly isRenamingMain = signal<boolean>(false);
  readonly renameMainDraft = signal<string>('');
  readonly renamingBatchIndex = signal<number | null>(null);
  readonly renameBatchDraft = signal<string>('');

  readonly mainExt = computed(() => splitFilenameBaseAndExt(this.result().filename).ext);
  readonly formattedSize = computed(() => formatBytes(this.result().sizeBytes));
  readonly formattedDuration = computed(() => formatTimeMmSsMs(this.result().durationSec));

  ngOnDestroy(): void {
    this.downloadMenu.destroy();
  }

  @HostListener('document:click', ['$event'])
  onDocClick(event: MouseEvent): void {
    if (!this.isMenuOpen()) return;
    const container = this.menuContainer()?.nativeElement;
    if (container && !container.contains(event.target as Node)) {
      this.downloadMenu.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.downloadMenu.close();
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes);
  }

  formatItemDuration(sec: number): string {
    return formatTimeMmSsMs(sec);
  }

  batchItemExt(filename: string): string {
    return splitFilenameBaseAndExt(filename).ext;
  }

  startMainRename(): void {
    const { base } = splitFilenameBaseAndExt(this.result().filename);
    this.renameMainDraft.set(base);
    this.isRenamingMain.set(true);
  }

  commitMainRename(): void {
    if (!this.isRenamingMain()) return;
    const nextName = renameFilenamePreservingExtension(this.result().filename, this.renameMainDraft());
    this.isRenamingMain.set(false);
    this.renameOutput.emit(nextName);
  }

  cancelMainRename(): void {
    this.isRenamingMain.set(false);
  }

  startBatchRename(index: number, currentName: string): void {
    const { base } = splitFilenameBaseAndExt(currentName);
    this.renamingBatchIndex.set(index);
    this.renameBatchDraft.set(base);
  }

  commitBatchRename(index: number): void {
    if (this.renamingBatchIndex() !== index) return;
    const item = this.batchItems()[index];
    if (item) {
      const nextName = renameFilenamePreservingExtension(item.filename, this.renameBatchDraft());
      this.renameBatchItem.emit({ index, filename: nextName });
    }
    this.renamingBatchIndex.set(null);
  }

  cancelBatchRename(): void {
    this.renamingBatchIndex.set(null);
  }

  toggleMenu(event: Event): void {
    event.stopPropagation();
    this.downloadMenu.toggle();
  }

  selectDownloadOption(id: 'trimmed' | 'full'): void {
    this.downloadMenu.close();
    this.downloadOptionSelect.emit(id);
  }

  async saveToDropbox(): Promise<void> {
    const files = this.collectOutputFiles();
    if (!this.cloudDropbox || files.length === 0) return;
    await this.cloudDropbox.openExportModal({ title: 'Save audio to Dropbox', files });
  }

  async saveToGoogleDrive(): Promise<void> {
    const files = this.collectOutputFiles();
    if (!this.cloudGoogleDrive || files.length === 0) return;
    await this.cloudGoogleDrive.openExportModal({ title: 'Save audio to Google Drive', files });
  }

  private collectOutputFiles(): Array<{ blob: Blob; fileName: string }> {
    const batch = this.batchItems();
    return batch.length > 0
      ? batch.filter((b) => Boolean(b.blob)).map((b) => ({ blob: b.blob, fileName: b.filename }))
      : (this.result().blob ? [{ blob: this.result().blob, fileName: this.result().filename }] : []);
  }
}
