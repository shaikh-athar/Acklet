import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
  untracked
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { formatBytes } from '@acklet/shared';
import {
  AckletClipboardItemDto,
  AckletClipboardLocalRecord,
  AckletClipboardMetadataDto,
  AckletClipboardShareDto,
  CloudClipboardService,
  DeviceClipboardPreviewFile
} from '../../services/cloud-clipboard.service';
import { TsIconComponent } from '../icon/ts-icon.component';
import { HlmButton } from '../../helm/button/hlm-button';
import { ToolMappedIconComponent } from '@acklet/icons';
import { ToolI18nService } from '../../services/tool-i18n.service';

import { TranslocoPipe } from '@jsverse/transloco';
type PickerTab = 'online' | 'recent' | 'device';

interface SelectableRemoteItem {
  item: AckletClipboardItemDto;
  name: string;
  mimeType: string;
  sizeBytes: number;
  iconName: string;
  previewText?: string;
}

const AUDIO_EXTS = new Set(['mp3', 'wav', 'flac', 'aac', 'm4a', 'm4r', 'ogg', 'opus', 'aiff', 'aif', 'wma', 'weba']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'avif', 'heic', 'heif', 'bmp', 'tiff', 'tif', 'ico']);
const VIDEO_EXTS = new Set(['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v', '3gp']);
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz']);
const CODE_EXTS = new Set(['json', 'xml', 'html', 'htm', 'css', 'js', 'ts', 'jsx', 'tsx', 'yaml', 'yml', 'md', 'sql', 'py', 'java']);
const SHEET_EXTS = new Set(['xls', 'xlsx', 'csv', 'tsv', 'ods', 'numbers']);
const SLIDE_EXTS = new Set(['ppt', 'pptx', 'odp', 'key']);
const DOC_EXTS = new Set(['doc', 'docx', 'odt', 'rtf', 'pages', 'epub']);

export function resolveClipboardEntryIcon(name: string, mimeType?: string, itemType?: string): string {
  if (itemType === 'IMAGE') return 'image';
  const cleanName = (name || '').toLowerCase();
  const ext = cleanName.includes('.') ? cleanName.split('.').pop() || '' : '';
  const mime = (mimeType || '').toLowerCase();

  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (ext === 'docx' || mime.includes('wordprocessingml')) return 'docx';
  if (ext === 'doc' || DOC_EXTS.has(ext)) return 'doc';
  if (ext === 'xlsx' || mime.includes('spreadsheetml')) return 'xlsx';
  if (ext === 'xls' || SHEET_EXTS.has(ext)) return 'xls';
  if (ext === 'pptx' || mime.includes('presentationml')) return 'pptx';
  if (ext === 'ppt' || SLIDE_EXTS.has(ext)) return 'ppt';
  if (AUDIO_EXTS.has(ext) || mime.startsWith('audio/')) return 'music';
  if (IMAGE_EXTS.has(ext) || mime.startsWith('image/')) return 'image';
  if (VIDEO_EXTS.has(ext) || mime.startsWith('video/')) return 'video';
  if (ext === 'zip' || ARCHIVE_EXTS.has(ext)) return 'zip';
  if (CODE_EXTS.has(ext)) return 'file-code';
  if (itemType === 'TEXT' || itemType === 'LINK' || ext === 'txt' || mime.startsWith('text/')) return 'file-text';
  return 'file';
}

@Component({
  selector: 'acklet-clipboard-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, TsIconComponent, HlmButton, ToolMappedIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialogEl
      class="acp-dialog"
      aria-labelledby="acp-modal-title"
      (cancel)="onDialogCancel($event)"
      (pointerdown)="onDialogPointerDown($event)"
      (pointerup)="onDialogPointerUp($event)"
    >
      @if (dialogRendered()) {
        <div class="acp-surface" (click)="$event.stopPropagation()">
          <header class="acp-header">
            <div class="acp-brand-wrap">
              <span class="acp-brand-badge" aria-hidden="true">
                <app-tool-mapped-icon toolId="clipboard" [size]="18" />
              </span>
              <div class="acp-title-stack">
                <h2 id="acp-modal-title" class="acp-title">{{ resolvedModalTitle() }}</h2>
                <p class="acp-sub">{{ i18n.t('shell.clipboardPicker.subtitle') }}</p>
              </div>
            </div>
            <button type="button" class="acp-close-btn" [attr.aria-label]="i18n.t('shell.clipboardPicker.closeAria')" (click)="close()">
              <ts-icon name="x" [size]="18" />
            </button>
          </header>

          <div class="acp-tabs-shell">
            <nav class="acp-tabs-track" role="tablist" [attr.aria-label]="i18n.t('shell.clipboardPicker.sourcesAria')">
              <button
                type="button"
                role="tab"
                class="acp-tab"
                [class.active]="activeTab() === 'online'"
                [attr.aria-selected]="activeTab() === 'online'"
                (click)="switchTab('online')"
              >
                <ts-icon name="search" [size]="14" />
                <span>{{ i18n.t('shell.clipboardPicker.onlineTab') }}</span>
              </button>

              <button
                type="button"
                role="tab"
                class="acp-tab"
                [class.active]="activeTab() === 'recent'"
                [attr.aria-selected]="activeTab() === 'recent'"
                (click)="switchTab('recent')"
              >
                <ts-icon name="clock" [size]="14" />
                <span>{{ i18n.t('shell.clipboardPicker.recentTab') }}</span>
                @if (recentRecords().length > 0) {
                  <span class="acp-tab-pill">{{ recentRecords().length }}</span>
                }
              </button>

              <button
                type="button"
                role="tab"
                class="acp-tab"
                [class.active]="activeTab() === 'device'"
                [attr.aria-selected]="activeTab() === 'device'"
                (click)="switchTab('device')"
              >
                <ts-icon name="monitor-smartphone" [size]="14" />
                <span>{{ i18n.t('shell.clipboardPicker.deviceTab') }}</span>
              </button>
            </nav>
          </div>

          <div class="acp-body">
            @if (errorMsg()) {
              <div class="acp-alert" role="alert">
                <ts-icon name="alert-circle" [size]="15" />
                <span>{{ errorMsg() }}</span>
              </div>
            }

            <!-- ONLINE CLIPBOARD TAB -->
            @if (activeTab() === 'online') {
              <div class="acp-tab-panel" [attr.data-tab]="'online'">
                <form class="acp-search-bar" (ngSubmit)="searchOrOpenCode()">
                  <input
                    type="text"
                    class="acp-input"
                    [placeholder]="i18n.t('shell.clipboardPicker.codePlaceholder')"
                    [ngModel]="searchInput()"
                    (ngModelChange)="searchInput.set($event)"
                    name="acpSearchCode"
                    autocomplete="off"
                  />
                  <button type="submit" hlmBtn size="sm" [disabled]="isLoading() || !searchInput().trim()">
                    {{ isLoading() ? i18n.t('shell.clipboardPicker.opening') : i18n.t('shell.drawer.openCue') }}
                  </button>
                </form>

                @if (searchMatches().length > 0 && !loadedShare()) {
                  <div class="acp-meta-list">
                    @for (m of searchMatches(); track m.code) {
                      <div class="acp-meta-card">
                        <div>
                          <strong>#{{ m.code.toUpperCase() }}</strong>
                          @if (m.title) { <span> · {{ m.title }}</span> }
                          <div class="acp-meta-sub">
                            <span>{{ i18n.plural(m.itemCount, 'shell.clipboardPicker.itemsPlural') }}</span>
                            <span>{{ formatSize(m.totalSizeBytes) }}</span>
                            <span>{{ m.status }}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          hlmBtn size="sm"
                          [disabled]="m.status === 'EXPIRED' || m.status === 'NOT_FOUND' || m.status === 'UNAUTHORIZED'"
                          (click)="loadClipboardByCode(m.code)"
                        >
                          {{ i18n.t('shell.drawer.openCue') }}
                        </button>
                      </div>
                    }
                  </div>
                }

                @if (pendingPinCode()) {
                  <form class="acp-pin-box" (ngSubmit)="submitPin()">
                    <span>{{ i18n.t('shell.clipboardPicker.pinRequiredPrefix') }} <strong>#{{ pendingPinCode()!.toUpperCase() }}</strong> {{ i18n.t('shell.clipboardPicker.pinRequiredSuffix') }}</span>
                    <input
                      type="password"
                      class="acp-input acp-input-sm"
                      [placeholder]="i18n.t('shell.clipboardPicker.enterPinPlaceholder')"
                      [ngModel]="pinInput()"
                      (ngModelChange)="pinInput.set($event)"
                      name="acpPin"
                    />
                    <button type="submit" hlmBtn size="sm" [disabled]="isLoading() || !pinInput().trim()">{{ i18n.t('shell.clipboardPicker.unlock') }}</button>
                  </form>
                }

                @if (isLoading() && !loadedShare()) {
                  <div class="acp-empty-box">
                    <span class="acp-spinner" aria-hidden="true"></span>
                    <p>{{ i18n.t('shell.clipboardPicker.loadingFiles') }}</p>
                  </div>
                } @else if (loadedShare(); as share) {
                  <!-- Single consolidated room row: ID + Active badge + filtered item count + Refresh -->
                  <div class="acp-share-banner">
                    <div class="acp-share-left">
                      <strong>#{{ share.code.toUpperCase() }}</strong>
                      @if (activeLocalCode() === share.code) {
                        <span class="acp-active-tag">{{ i18n.t('shell.drawer.active') }}</span>
                      }
                      @if (share.title) {
                        <span class="acp-share-title">{{ share.title }}</span>
                      }
                      <span class="acp-share-count">
                        {{ i18n.plural(shareItems().length, 'shell.clipboardPicker.itemsPlural') }}
                      </span>
                    </div>
                    <div class="acp-share-actions">
                      @if (activeLocalCode() && activeLocalCode() !== share.code) {
                        <button
                          type="button"
                          class="acp-refresh-btn"
                          (click)="jumpToActiveClipboard()"
                        >
                          {{ i18n.t('shell.clipboardPicker.useCode', { code: activeLocalCode()!.toUpperCase() }) }}
                        </button>
                      }
                      <button
                        type="button"
                        class="acp-refresh-btn"
                        [disabled]="isLoading()"
                        (click)="loadClipboardByCode(share.code)"
                      >
                        <ts-icon name="refresh-cw" [size]="13" [class.acp-spin]="isLoading()" />
                        <span>{{ i18n.t('shell.clipboardPicker.refresh') }}</span>
                      </button>
                    </div>
                  </div>

                  @if (shareItems().length === 0) {
                    <div class="acp-empty-box">
                      <p><strong>{{ i18n.t('shell.clipboardPicker.noMatchingFilesTitle', { code: share.code.toUpperCase() }) }}</strong></p>
                      <p class="acp-muted">{{ i18n.t('shell.clipboardPicker.noMatchingFilesDesc') }}</p>
                    </div>
                  } @else {
                    <div class="acp-entry-list">
                      @for (entry of shareItems(); track entry.item.id) {
                        <label
                          class="acp-entry-row"
                          [class.is-selected]="selectedRemoteIds().has(entry.item.id)"
                        >
                          <input
                            [type]="clipboard.multipleSelect() ? 'checkbox' : 'radio'"
                            [name]="'acpRemoteSelect'"
                            [disabled]="isImporting()"
                            [checked]="selectedRemoteIds().has(entry.item.id)"
                            (change)="toggleRemoteSelection(entry.item.id)"
                          />
                          <span class="acp-entry-icon" aria-hidden="true">
                            <ts-icon [name]="entry.iconName" [size]="20" />
                          </span>
                          <div class="acp-entry-main">
                            <span class="acp-entry-name">{{ entry.name }}</span>
                            @if (entry.previewText) {
                              <span class="acp-entry-preview">{{ entry.previewText | slice:0:110 }}</span>
                            }
                          </div>
                          <span class="acp-entry-size">{{ formatSize(entry.sizeBytes) }}</span>
                        </label>
                      }
                    </div>
                  }
                } @else if (searchMatches().length === 0) {
                  <div class="acp-empty-box">
                    <p><strong>{{ i18n.t('shell.clipboardPicker.enterCodeTitle') }}</strong></p>
                    <p class="acp-muted">{{ i18n.t('shell.clipboardPicker.enterCodeDesc') }}</p>
                  </div>
                }
              </div>
            }

            <!-- RECENTLY USED TAB -->
            @if (activeTab() === 'recent') {
              <div class="acp-tab-panel" [attr.data-tab]="'recent'">
                @if (recentRecords().length === 0) {
                  <div class="acp-empty-box">
                    <p><strong>{{ i18n.t('shell.clipboardPicker.noRecentTitle') }}</strong></p>
                    <p class="acp-muted">{{ i18n.t('shell.clipboardPicker.noRecentDesc') }}</p>
                  </div>
                } @else {
                  <div class="acp-recent-grid">
                    @for (rec of recentRecords(); track rec.code) {
                      <button
                        type="button"
                        class="acp-recent-card"
                        (click)="selectRecentRecord(rec)"
                      >
                        <div class="acp-recent-top">
                          <strong>#{{ rec.code.toUpperCase() }}</strong>
                          @if (rec.isActiveRoom) {
                            <span class="acp-active-tag">{{ i18n.t('shell.drawer.active') }}</span>
                          }
                        </div>
                        <span class="acp-muted">
                          {{ rec.itemCount !== undefined ? i18n.plural(rec.itemCount, 'shell.clipboardPicker.itemsPlural') : i18n.t('shell.drawer.openCue') }}
                        </span>
                      </button>
                    }
                  </div>
                }
              </div>
            }

            <!-- DEVICE CLIPBOARD TAB -->
            @if (activeTab() === 'device') {
              <div class="acp-tab-panel" [attr.data-tab]="'device'">
                <div class="acp-device-banner">
                  <div>
                    <strong>{{ i18n.t('shell.clipboardPicker.deviceBannerTitle') }}</strong>
                    <p class="acp-muted">{{ i18n.t('shell.clipboardPicker.deviceBannerDesc') }}</p>
                  </div>
                  <button type="button" hlmBtn size="sm" [disabled]="isReadingDevice()" (click)="readDeviceClipboard()">
                    {{ isReadingDevice() ? i18n.t('shell.clipboardPicker.syncing') : i18n.t('shell.clipboardPicker.sync') }}
                  </button>
                </div>

                @if (hasReadDevice() && acceptedDeviceItems().length === 0 && !errorMsg()) {
                  <div class="acp-empty-box">
                    <p><strong>{{ i18n.t('shell.clipboardPicker.noDeviceItemsTitle') }}</strong></p>
                    <p class="acp-muted">{{ i18n.t('shell.clipboardPicker.noDeviceItemsDesc') }}</p>
                  </div>
                } @else if (acceptedDeviceItems().length > 0) {
                  <div class="acp-entry-list">
                    @for (dev of acceptedDeviceItems(); track dev.id) {
                      <label
                        class="acp-entry-row"
                        [class.is-selected]="dev.selected"
                      >
                        <input
                          [type]="clipboard.multipleSelect() ? 'checkbox' : 'radio'"
                          [name]="'acpDeviceSelect'"
                          [checked]="dev.selected"
                          (change)="toggleDeviceSelection(dev.id)"
                        />
                        @if (dev.previewUrl) {
                          <img [src]="dev.previewUrl" [alt]="dev.name" class="acp-thumb" />
                        } @else {
                          <span class="acp-entry-icon">
                            <ts-icon [name]="resolveEntryIcon(dev.name, dev.mimeType, dev.kind)" [size]="20" />
                          </span>
                        }
                        <div class="acp-entry-main">
                          <span class="acp-entry-name">{{ dev.name }}</span>
                          @if (dev.textPreview) {
                            <span class="acp-entry-preview">{{ dev.textPreview | slice:0:100 }}</span>
                          }
                        </div>
                        <span class="acp-entry-size">{{ formatSize(dev.sizeBytes) }}</span>
                      </label>
                    }
                  </div>
                }
              </div>
            }
          </div>

          <footer class="acp-footer">
            <span class="acp-footer-info">
              @if (activeTab() === 'device') {
                {{ selectedDeviceCount() > 0 ? i18n.t('shell.clipboardPicker.selectedCount', { count: selectedDeviceCount() }) : i18n.t('shell.clipboardPicker.selectItemPrompt') }}
              } @else {
                {{ selectedRemoteIds().size > 0 ? i18n.t('shell.clipboardPicker.selectedCount', { count: selectedRemoteIds().size }) : i18n.t('shell.clipboardPicker.selectFilesPrompt') }}
              }
            </span>
            <div class="acp-footer-actions">
              <button type="button" class="acp-cancel-btn" [disabled]="isImporting()" (click)="close()">
                {{ i18n.t('shell.feedback.cancel') }}
              </button>
              @if (activeTab() === 'device') {
                <button
                  type="button"
                  hlmBtn size="sm"
                  [disabled]="selectedDeviceCount() === 0 || isImporting()"
                  (click)="importSelectedFromDevice()"
                >
                  {{ i18n.t('shell.clipboardPicker.importCount', { count: selectedDeviceCount() }) }}
                </button>
              } @else {
                <button
                  type="button"
                  hlmBtn size="sm"
                  [disabled]="selectedRemoteIds().size === 0 || isImporting()"
                  (click)="importSelectedFromOnlineClipboard()"
                >
                  {{ isImporting() ? i18n.t('shell.cloud.importing') : i18n.t('shell.cloud.selectCount', { count: selectedRemoteIds().size }) }}
                </button>
              }
            </div>
          </footer>
        </div>
      }
    </dialog>
  `,
  styles: [`
    :host {
      display: contents;
    }

    .acp-dialog {
      border: none;
      padding: 0;
      margin: auto;
      background: transparent;
      width: min(680px, calc(100vw - 24px));
      max-width: min(680px, calc(100vw - 24px));
      max-height: min(86dvh, 660px);
      overflow: visible;
      color: var(--text, #111827);
      outline: none;
      opacity: 0;
      transition:
        opacity 170ms cubic-bezier(0.4, 0, 0.2, 1),
        transform 170ms cubic-bezier(0.4, 0, 0.2, 1);
    }

    @media (prefers-reduced-motion: no-preference) {
      .acp-dialog {
        transform: translateY(10px) scale(0.97);
      }
    }

    .acp-dialog:focus,
    .acp-dialog:focus-visible {
      outline: none;
    }

    .acp-dialog:not([open]) {
      display: none;
    }

    .acp-dialog[open] {
      display: flex;
    }

    .acp-dialog[open]:where(:not([data-closing])) {
      opacity: 1;
      transition:
        opacity 210ms cubic-bezier(0.22, 1, 0.36, 1),
        transform 210ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    @media (prefers-reduced-motion: no-preference) {
      .acp-dialog[open]:where(:not([data-closing])) {
        transform: translateY(0) scale(1);
      }
    }

    @starting-style {
      .acp-dialog[open]:where(:not([data-closing])) {
        opacity: 0;
        transform: translateY(10px) scale(0.97);
      }
    }

    .acp-dialog::backdrop {
      background-color: rgba(9, 10, 14, 0);
      -webkit-backdrop-filter: blur(0px);
      backdrop-filter: blur(0px);
      overscroll-behavior: contain;
      transition:
        background-color 170ms ease-out,
        backdrop-filter 170ms ease-out,
        -webkit-backdrop-filter 170ms ease-out;
    }

    .acp-dialog[open]:where(:not([data-closing]))::backdrop {
      background-color: rgba(9, 10, 14, 0.56);
      -webkit-backdrop-filter: blur(4px);
      backdrop-filter: blur(4px);
    }

    @starting-style {
      .acp-dialog[open]:where(:not([data-closing]))::backdrop {
        background-color: rgba(9, 10, 14, 0);
        -webkit-backdrop-filter: blur(0px);
        backdrop-filter: blur(0px);
      }
    }

    .acp-dialog:modal {
      overscroll-behavior: contain;
    }

    .acp-surface {
      display: flex;
      flex-direction: column;
      width: 100%;
      max-height: min(86dvh, 660px);
      border-radius: 16px;
      border: 1px solid var(--border, #e5e7eb);
      background: var(--surface, #ffffff);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.24);
      overflow: hidden;
    }

    .acp-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 15px 18px;
      border-bottom: 1px solid var(--border, #e5e7eb);
    }

    .acp-brand-wrap {
      display: flex;
      align-items: center;
      gap: 11px;
    }

    .acp-brand-badge {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: #ffffff;
      border: 1px solid var(--border, #e5e7eb);
      color: var(--accent, #2563eb);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .acp-title {
      margin: 0;
      font-size: 15px;
      font-weight: 600;
    }

    .acp-sub {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--text-muted, #6b7280);
    }

    .acp-close-btn {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid var(--border, #e5e7eb);
      background: transparent;
      color: var(--text-secondary, #4b5563);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      outline: none;
    }

    .acp-close-btn:hover {
      background: var(--surface-hover, rgba(148, 163, 184, 0.14));
      color: var(--text, #111827);
    }

    .acp-close-btn:focus-visible,
    .acp-tab:focus-visible,
    .acp-cancel-btn:focus-visible,
    .acp-input:focus-visible,
    .acp-recent-card:focus-visible {
      outline: 2px solid var(--accent, #2563eb);
      outline-offset: 2px;
    }

    /* Segmented Pill Tab Bar (replaces awkward bottom-border tabs) */
    .acp-tabs-shell {
      padding: 10px 18px 0;
    }

    .acp-tabs-track {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 4px;
      padding: 4px;
      border-radius: 11px;
      background: var(--surface-hover, rgba(148, 163, 184, 0.14));
      border: 1px solid var(--border, rgba(148, 163, 184, 0.22));
    }

    .acp-tab {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 7px 10px;
      border: 0;
      border-radius: 8px;
      background: transparent;
      color: var(--text-secondary, #4b5563);
      font-size: 13px;
      font-weight: 500;
      white-space: nowrap;
      cursor: pointer;
      outline: none;
      transition:
        background-color 160ms cubic-bezier(0.22, 1, 0.36, 1),
        color 160ms cubic-bezier(0.22, 1, 0.36, 1),
        box-shadow 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .acp-tab:hover:not(.active) {
      color: var(--text, #111827);
    }

    .acp-tab.active {
      background: var(--surface, #ffffff);
      color: var(--text, #111827);
      font-weight: 600;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1), 0 1px 1px rgba(15, 23, 42, 0.05);
    }

    .acp-tab-pill {
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 11px;
      background: var(--accent-soft, rgba(59, 130, 246, 0.14));
      color: var(--accent, #2563eb);
      font-weight: 600;
    }

    .acp-body {
      flex: 1 1 auto;
      overflow-y: auto;
      padding: 14px 18px;
      min-height: 230px;
    }

    .acp-tab-panel {
      display: flex;
      flex-direction: column;
      gap: 12px;
      animation: acpPanelIn 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    @keyframes acpPanelIn {
      from {
        opacity: 0;
        transform: translateY(4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .acp-alert {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 9px 12px;
      margin-bottom: 10px;
      border-radius: 9px;
      font-size: 13px;
      background: var(--danger-soft, rgba(220, 38, 38, 0.12));
      color: var(--danger, #dc2626);
      border: 1px solid rgba(220, 38, 38, 0.3);
    }

    .acp-search-bar,
    .acp-pin-box {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }

    .acp-input {
      flex: 1 1 200px;
      min-width: 0;
      padding: 8px 12px;
      border-radius: 9px;
      border: 1px solid var(--border, #d1d5db);
      background: var(--surface, #ffffff);
      color: var(--text, #111827);
      font-size: 13px;
    }

    .acp-input-sm {
      max-width: 150px;
      flex: 0 1 150px;
    }

    .acp-meta-list,
    .acp-entry-list,
    .acp-recent-grid {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .acp-meta-card,
    .acp-recent-card,
    .acp-device-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--border, #e5e7eb);
      background: var(--surface, #ffffff);
      text-align: left;
      color: inherit;
    }

    .acp-recent-card {
      cursor: pointer;
    }

    .acp-recent-card:hover {
      border-color: var(--accent, #2563eb);
      background: var(--accent-soft, rgba(59, 130, 246, 0.06));
    }

    .acp-recent-top {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .acp-active-tag {
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: rgba(16, 185, 129, 0.14);
      color: #059669;
    }

    .acp-meta-sub {
      display: flex;
      gap: 10px;
      font-size: 12px;
      color: var(--text-muted, #6b7280);
      margin-top: 2px;
    }

    .acp-share-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      font-size: 13px;
      padding: 8px 12px;
      border-radius: 9px;
      border: 1px solid var(--border, #e5e7eb);
      background: var(--surface-hover, rgba(148, 163, 184, 0.1));
    }

    .acp-share-left,
    .acp-share-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .acp-share-title {
      color: var(--text-secondary, #4b5563);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .acp-share-count {
      font-size: 12px;
      color: var(--text-muted, #6b7280);
    }

    .acp-refresh-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      border: 0;
      padding: 4px 6px;
      border-radius: 6px;
      background: transparent;
      color: var(--accent, #2563eb);
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
    }

    .acp-refresh-btn:hover:not(:disabled) {
      background: var(--accent-soft, rgba(59, 130, 246, 0.1));
    }

    .acp-spin {
      animation: acpSpin 0.8s linear infinite;
    }

    .acp-entry-row {
      display: flex;
      align-items: center;
      gap: 11px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--border, #e5e7eb);
      background: var(--surface, #ffffff);
      cursor: pointer;
      transition: border-color 130ms ease, background-color 130ms ease;
    }

    .acp-entry-row:hover {
      border-color: var(--accent-border, rgba(59, 130, 246, 0.4));
    }

    .acp-entry-row.is-selected {
      border-color: var(--accent, #2563eb);
      background: var(--accent-soft, rgba(59, 130, 246, 0.06));
    }

    .acp-entry-icon {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: var(--surface-hover, rgba(148, 163, 184, 0.12));
      color: var(--text-secondary, #4b5563);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .acp-thumb {
      width: 34px;
      height: 34px;
      border-radius: 7px;
      object-fit: cover;
      flex-shrink: 0;
    }

    .acp-entry-main {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .acp-entry-name {
      font-size: 13px;
      font-weight: 500;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .acp-entry-preview {
      font-size: 11px;
      color: var(--text-muted, #6b7280);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .acp-entry-size,
    .acp-muted {
      font-size: 12px;
      color: var(--text-muted, #6b7280);
      margin: 0;
      flex-shrink: 0;
    }

    .acp-empty-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 5px;
      padding: 26px 16px;
      border-radius: 10px;
      border: 1px dashed var(--border, #d1d5db);
    }

    .acp-empty-box p {
      margin: 0;
      font-size: 13px;
    }

    .acp-spinner {
      width: 20px;
      height: 20px;
      border: 2.5px solid var(--border, #d1d5db);
      border-top-color: var(--accent, #2563eb);
      border-radius: 50%;
      animation: acpSpin 0.8s linear infinite;
    }

    @keyframes acpSpin {
      to { transform: rotate(360deg); }
    }

    .acp-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 13px 18px;
      border-top: 1px solid var(--border, #e5e7eb);
    }

    .acp-footer-info {
      font-size: 12px;
      color: var(--text-muted, #6b7280);
    }

    .acp-footer-actions {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .acp-cancel-btn {
      padding: 7px 14px;
      border-radius: 8px;
      border: 1px solid var(--border, #d1d5db);
      background: transparent;
      color: var(--text, #111827);
      font-size: 13px;
      cursor: pointer;
    }

    .acp-cancel-btn:hover:not(:disabled) {
      background: var(--surface-hover, rgba(148, 163, 184, 0.12));
    }

    @media (max-width: 640px) {
      .acp-dialog {
        width: 100vw;
        max-width: 100vw;
        height: 100dvh;
        max-height: 100dvh;
      }
      .acp-surface {
        max-height: 100dvh;
        height: 100dvh;
        border-radius: 0;
        border: 0;
      }
      .acp-tabs-track {
        font-size: 12px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .acp-dialog,
      .acp-dialog::backdrop,
      .acp-tab,
      .acp-tab-panel,
      .acp-spinner,
      .acp-spin {
        transition: none;
        animation: none;
      }
    }
  `]
})
export class AckletClipboardPickerComponent implements OnDestroy {
  readonly clipboard = inject(CloudClipboardService);
  readonly i18n = inject(ToolI18nService);
  @ViewChild('dialogEl') dialogRef?: ElementRef<HTMLDialogElement>;

  resolvedModalTitle(): string {
    const raw = this.clipboard.modalTitle();
    return !raw || raw === 'Import from Clipboard' ? this.i18n.t('shell.dropzone.importFromClipboard') : raw;
  }

  readonly dialogRendered = signal<boolean>(false);
  readonly activeTab = signal<PickerTab>('online');
  readonly activeLocalCode = signal<string | null>(null);
  readonly recentRecords = signal<AckletClipboardLocalRecord[]>([]);

  readonly searchInput = signal<string>('');
  readonly searchMatches = signal<AckletClipboardMetadataDto[]>([]);
  readonly loadedShare = signal<AckletClipboardShareDto | null>(null);
  readonly pendingPinCode = signal<string | null>(null);
  readonly pinInput = signal<string>('');
  readonly selectedRemoteIds = signal<Set<string>>(new Set());

  readonly isLoading = signal<boolean>(false);
  readonly isImporting = signal<boolean>(false);
  readonly errorMsg = signal<string>('');

  // Device Clipboard tab state
  readonly deviceItems = signal<DeviceClipboardPreviewFile[]>([]);
  readonly isReadingDevice = signal<boolean>(false);
  readonly hasReadDevice = signal<boolean>(false);

  // Strict filtering: show ONLY matching accepted items
  readonly shareItems = computed<SelectableRemoteItem[]>(() => {
    const share = this.loadedShare();
    if (!share) return [];
    const filters = this.clipboard.acceptFilters();
    return (share.items || [])
      .filter((it) => !(it.textContent || '').includes('__acklet_redirect__'))
      .filter((item) => this.clipboard.isItemAcceptedByFilter(item, filters))
      .map((item) => {
        const isText = item.itemType === 'TEXT' || item.itemType === 'LINK';
        const name = isText
          ? (item.originalName || `clipboard-${share.code}-note.txt`)
          : (item.originalName || `item-${item.id}`);
        const mimeType = isText ? 'text/plain' : (item.detectedMime || 'application/octet-stream');
        return {
          item,
          name,
          mimeType,
          sizeBytes: item.sizeBytes || 0,
          iconName: resolveClipboardEntryIcon(name, mimeType, item.itemType),
          previewText: isText && !item.isEncrypted ? (item.textContent || '') : undefined
        };
      });
  });

  // Strict filtering: show ONLY matching accepted device items
  readonly acceptedDeviceItems = computed<DeviceClipboardPreviewFile[]>(() =>
    this.deviceItems().filter((d) => d.supported)
  );

  readonly selectedDeviceCount = computed(() =>
    this.acceptedDeviceItems().filter((d) => d.selected).length
  );

  private activePinValue = '';
  private destroyed = false;
  private transitionSeq = 0;
  private pointerDownOutside = false;

  constructor() {
    effect(() => {
      const open = this.clipboard.activeModal() === 'import';
      const dialog = this.dialogRef?.nativeElement;
      const seq = ++this.transitionSeq;

      if (open) {
        untracked(() => this.prepareOpenState());
        this.dialogRendered.set(true);
        if (dialog) {
          dialog.removeAttribute('data-closing');
          if (!dialog.open) {
            if (typeof dialog.showModal === 'function') {
              try {
                dialog.showModal();
              } catch {
                dialog.setAttribute('open', '');
              }
            } else {
              dialog.setAttribute('open', '');
            }
          }
        }
      } else if (dialog) {
        void this.closeDialogWithTransition(dialog, seq);
      } else {
        this.dialogRendered.set(false);
        this.revokeDevicePreviews();
      }
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.transitionSeq++;
    this.revokeDevicePreviews();
  }

  private prepareOpenState(): void {
    this.errorMsg.set('');
    this.searchMatches.set([]);
    this.loadedShare.set(null);
    this.pendingPinCode.set(null);
    this.pinInput.set('');
    this.activePinValue = '';
    this.selectedRemoteIds.set(new Set());
    this.revokeDevicePreviews();
    this.deviceItems.set([]);
    this.hasReadDevice.set(false);
    this.activeTab.set('online');

    const { activeCode, records } = this.clipboard.getLocalRecentClipboards();
    this.activeLocalCode.set(activeCode);
    this.recentRecords.set(records);

    if (activeCode) {
      this.searchInput.set(activeCode);
      void this.loadClipboardByCode(activeCode);
    } else {
      this.searchInput.set('');
    }
  }

  private async closeDialogWithTransition(dialog: HTMLDialogElement, seq: number): Promise<void> {
    if (!dialog.open) {
      this.dialogRendered.set(false);
      this.revokeDevicePreviews();
      return;
    }

    dialog.setAttribute('data-closing', '');
    if (typeof dialog.getAnimations === 'function') {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (this.destroyed || seq !== this.transitionSeq || this.clipboard.activeModal() === 'import') {
        dialog.removeAttribute('data-closing');
        return;
      }
      const animations = dialog.getAnimations();
      if (animations.length > 0) {
        await Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise<void>((resolve) => setTimeout(resolve, 210))
        ]);
      }
    }

    if (this.destroyed || seq !== this.transitionSeq || this.clipboard.activeModal() === 'import') {
      dialog.removeAttribute('data-closing');
      return;
    }

    dialog.removeAttribute('data-closing');
    if (typeof dialog.close === 'function') {
      try {
        dialog.close();
      } catch {
        dialog.removeAttribute('open');
      }
    } else {
      dialog.removeAttribute('open');
    }
    this.dialogRendered.set(false);
    this.revokeDevicePreviews();
  }

  switchTab(tab: PickerTab): void {
    this.activeTab.set(tab);
    this.errorMsg.set('');
    if (tab === 'recent') {
      const { activeCode, records } = this.clipboard.getLocalRecentClipboards();
      this.activeLocalCode.set(activeCode);
      this.recentRecords.set(records);
    }
  }

  jumpToActiveClipboard(): void {
    const active = this.activeLocalCode();
    if (!active) return;
    this.searchInput.set(active);
    void this.loadClipboardByCode(active);
  }

  async searchOrOpenCode(): Promise<void> {
    const q = this.searchInput().trim().toLowerCase();
    if (!q) return;

    this.errorMsg.set('');
    this.loadedShare.set(null);
    this.pendingPinCode.set(null);
    this.selectedRemoteIds.set(new Set());
    this.isLoading.set(true);

    try {
      const matches = await this.clipboard.searchClipboards(q);
      this.searchMatches.set(matches);
      if (matches.length === 1 && matches[0].status === 'ACTIVE') {
        await this.loadClipboardByCode(matches[0].code);
      } else if (matches.length === 1 && matches[0].status === 'PIN_REQUIRED') {
        this.pendingPinCode.set(matches[0].code);
      } else if (matches.length === 0) {
        this.errorMsg.set(this.i18n.t('shell.clipboardPicker.notFound', { query: q }));
      }
    } catch (err: unknown) {
      this.errorMsg.set(err instanceof Error ? err.message : this.i18n.t('shell.clipboardPicker.searchFailed'));
    } finally {
      this.isLoading.set(false);
    }
  }

  async selectRecentRecord(rec: AckletClipboardLocalRecord): Promise<void> {
    this.activeTab.set('online');
    this.searchInput.set(rec.code);
    await this.loadClipboardByCode(rec.code, rec.ownerToken);
  }

  async submitPin(): Promise<void> {
    const code = this.pendingPinCode();
    if (!code || !this.pinInput().trim()) return;
    this.activePinValue = this.pinInput().trim();
    await this.loadClipboardByCode(code);
  }

  async loadClipboardByCode(code: string, ownerToken?: string): Promise<void> {
    const clean = code.trim().toLowerCase();
    if (!clean) return;
    this.isLoading.set(true);
    this.errorMsg.set('');
    this.pendingPinCode.set(null);
    this.selectedRemoteIds.set(new Set());

    try {
      const share = await this.clipboard.getShareContents(clean, this.activePinValue || undefined, ownerToken);
      this.loadedShare.set(share);
      this.searchMatches.set([]);
      const visible = this.shareItems();
      if (visible.length === 1) {
        this.selectedRemoteIds.set(new Set([visible[0].item.id]));
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : this.i18n.t('shell.clipboardPicker.loadFailed');
      if (msg.toLowerCase().includes('pin')) {
        this.pendingPinCode.set(clean);
      }
      this.errorMsg.set(msg);
      this.loadedShare.set(null);
    } finally {
      this.isLoading.set(false);
    }
  }

  toggleRemoteSelection(itemId: string): void {
    if (!this.clipboard.multipleSelect()) {
      this.selectedRemoteIds.set(new Set([itemId]));
      return;
    }
    this.selectedRemoteIds.update((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  async importSelectedFromOnlineClipboard(): Promise<void> {
    const share = this.loadedShare();
    if (!share || this.isImporting()) return;
    const ids = this.selectedRemoteIds();
    const chosen = this.shareItems().filter((e) => ids.has(e.item.id));
    if (chosen.length === 0) return;

    this.isImporting.set(true);
    this.errorMsg.set('');
    try {
      const downloaded: File[] = [];
      for (const entry of chosen) {
        const f = await this.clipboard.downloadClipboardItemAsFile(
          share.code,
          entry.item,
          this.activePinValue || undefined
        );
        downloaded.push(f);
      }
      this.clipboard.completeImportSelection(downloaded);
    } catch (err: unknown) {
      this.errorMsg.set(err instanceof Error ? err.message : this.i18n.t('shell.clipboardPicker.downloadFailed'));
    } finally {
      this.isImporting.set(false);
    }
  }

  async readDeviceClipboard(): Promise<void> {
    if (this.isReadingDevice()) return;
    this.isReadingDevice.set(true);
    this.errorMsg.set('');
    this.revokeDevicePreviews();

    const res = await this.clipboard.readDeviceClipboardPreview(this.clipboard.acceptFilters());
    this.hasReadDevice.set(true);
    this.deviceItems.set(res.items);
    if (res.status === 'permission_denied' || res.status === 'error' || res.status === 'unsupported') {
      this.errorMsg.set(res.message);
    }
    this.isReadingDevice.set(false);
  }

  toggleDeviceSelection(id: string): void {
    if (!this.clipboard.multipleSelect()) {
      this.deviceItems.update((list) =>
        list.map((d) => ({ ...d, selected: d.id === id && d.supported }))
      );
      return;
    }
    this.deviceItems.update((list) =>
      list.map((d) => (d.id === id && d.supported ? { ...d, selected: !d.selected } : d))
    );
  }

  importSelectedFromDevice(): void {
    const files = this.acceptedDeviceItems()
      .filter((d) => d.selected)
      .map((d) => d.file);
    if (files.length === 0) return;
    this.clipboard.completeImportSelection(files);
  }

  resolveEntryIcon(name: string, mimeType?: string, itemType?: string): string {
    return resolveClipboardEntryIcon(name, mimeType, itemType);
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes || 0);
  }

  onDialogCancel(event: Event): void {
    event.preventDefault();
    this.close();
  }

  onDialogPointerDown(event: PointerEvent): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    this.pointerDownOutside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;
  }

  onDialogPointerUp(event: PointerEvent): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    const upOutside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;
    if (this.pointerDownOutside && upOutside) {
      this.close();
    }
    this.pointerDownOutside = false;
  }

  close(): void {
    if (this.isImporting()) return;
    this.clipboard.closeModal();
  }

  private revokeDevicePreviews(): void {
    if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return;
    for (const d of this.deviceItems()) {
      if (d.previewUrl) {
        try {
          URL.revokeObjectURL(d.previewUrl);
        } catch {
          // ignore
        }
      }
    }
  }
}
