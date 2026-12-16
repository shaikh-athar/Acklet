import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  OnDestroy,
  ViewChild,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { formatBytes } from '@acklet/shared';
import { CloudDropboxService, CloudExportResult } from '../../services/cloud-dropbox.service';
import { CloudGoogleDriveService } from '../../services/cloud-google-drive.service';
import { CloudOneDriveService } from '../../services/cloud-onedrive.service';
import { CloudAccountsService } from '../../services/cloud-accounts.service';
import {
  CloudAccountInfo,
  CloudAccountsState,
  CloudPickerBreadcrumb,
  CloudPickerEntry,
  CloudPickerError,
  CloudProviderId,
  UnifiedCloudAccount,
  computeAccountInitials,
  formatAcceptSummary,
  isCloudEntryAccepted,
  normalizeAcceptTokens
} from '../../services/cloud-accept-filter';
import { TsIconComponent } from '../icon/ts-icon.component';
import { CLOUD_BRAND_ICONS } from '../icon/cloud-brand-icons';
import { HlmButton } from '../../helm/button/hlm-button';
import { ToolI18nService } from '../../services/tool-i18n.service';

let nextPickerInstanceId = 0;

@Component({
  selector: 'cloud-file-picker',
  standalone: true,
  imports: [CommonModule, TsIconComponent, HlmButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog
      #dialogEl
      class="cfp-dialog"
      [attr.aria-labelledby]="titleId"
      (cancel)="onDialogCancel($event)"
      (pointerdown)="onDialogPointerDown($event)"
      (pointerup)="onDialogPointerUp($event)"
      (keydown)="onDialogKeyDown($event)"
    >
      @if (dialogRendered()) {
        <div class="cfp-surface" (click)="$event.stopPropagation()">
          <!-- Screen-reader live announcements -->
          <div class="visually-hidden" aria-live="polite" aria-atomic="true">
            {{ liveAnnouncement() }}
          </div>

          <!-- Header -->
          <header class="cfp-header">
            <div class="cfp-brand-wrap">
              <span class="cfp-brand-badge" aria-hidden="true">
                <img
                  [src]="providerBrandIcon()"
                  width="20"
                  height="20"
                  alt=""
                  class="cfp-brand-img"
                />
              </span>
              <div class="cfp-title-stack">
                <h2 [id]="titleId" class="cfp-title">{{ effectiveTitle() }}</h2>
                <p class="cfp-provider-sub">
                  {{ providerLabel() }} · {{ (!accountStepOpen() && activeAccount()?.email) ? activeAccount()?.email : (mode() === 'export' ? i18n.t('shell.cloud.exportDestination') : i18n.t('shell.cloud.selectFiles')) }}
                </p>
              </div>
            </div>

            <div class="cfp-header-actions">
              <button
                type="button"
                class="cfp-close-btn"
                [attr.aria-label]="i18n.t('shell.cloud.closePickerAria', { provider: providerLabel() })"
                (click)="onCancel()"
              >
                <ts-icon name="x" [size]="18" />
              </button>
            </div>
          </header>

          <!-- Body -->
          <div class="cfp-body">
            <!-- Error / Token-Expired / Rate Limit Banner (keeps place when connected or reauth) -->
            @if (errorState(); as err) {
              <div class="cfp-alert" [class.is-warning]="err.needsReauth || err.code === 'RATE_LIMITED'" role="alert">
                <div class="cfp-alert-copy">
                  <ts-icon name="alert-circle" [size]="16" />
                  <span>{{ err.message }}</span>
                </div>
                <div class="cfp-alert-actions">
                  @if (err.needsReauth) {
                    <button
                      type="button"
                      hlmBtn
                      size="sm"
                      class="cfp-primary-btn"
                      (click)="onReconnect()"
                    >
                      <span>{{ reconnectLabel() }}</span>
                    </button>
                  } @else {
                    <button
                      type="button"
                      hlmBtn
                      size="sm"
                      variant="outline"
                      (click)="onRetry()"
                    >
                      <span>{{ i18n.t('shell.cloud.tryAgain') }}</span>
                    </button>
                  }
                </div>
              </div>
            }

            <!-- Provider Not Configured / Coming Soon -->
            @if (provider() === 'onedrive' && !oneDrive.isConfigured()) {
              <div class="cfp-connect-card">
                <div class="cfp-connect-copy">
                  <h3>{{ i18n.t('shell.cloud.oneDriveSetupTitle') }}</h3>
                  <p>{{ i18n.t('shell.cloud.oneDriveSetupCopy') }}</p>
                </div>
              </div>
            } @else if (showFirstUseConnectCard()) {
              <!-- First-Use / No Saved Accounts Prompt -->
              <div class="cfp-connect-card">
                @if (provider() === 'dropbox') {
                  <div class="cfp-connect-copy">
                    <h3>{{ i18n.t('shell.cloud.connectDropboxTitle') }}</h3>
                    <p>{{ i18n.t('shell.cloud.connectDropboxCopy') }}</p>
                  </div>
                  <button
                    type="button"
                    hlmBtn
                    class="cfp-primary-btn"
                    [disabled]="!isConfigured()"
                    (click)="onConnectPrimary()"
                  >
                    <ts-icon name="external-link" [size]="16" />
                    <span>{{ isConfigured() ? i18n.t('shell.cloud.connectDropboxTitle') : i18n.t('shell.cloud.dropboxSetupRequired') }}</span>
                  </button>
                } @else if (provider() === 'onedrive') {
                  <div class="cfp-connect-copy">
                    <h3>{{ i18n.t('shell.cloud.connectOneDriveTitle') }}</h3>
                    <p>{{ i18n.t('shell.cloud.connectOneDriveCopy') }}</p>
                  </div>
                  <button
                    type="button"
                    hlmBtn
                    class="cfp-primary-btn"
                    (click)="onConnectPrimary()"
                  >
                    <ts-icon name="external-link" [size]="16" />
                    <span>{{ i18n.t('shell.cloud.connectOneDriveBtn') }}</span>
                  </button>
                } @else {
                  <div class="cfp-connect-copy">
                    <h3>{{ i18n.t('shell.cloud.connectGoogleTitle') }}</h3>
                    <p>{{ i18n.t('shell.cloud.connectGoogleCopy') }}</p>
                  </div>
                  <div class="cfp-connect-actions">
                    <button
                      type="button"
                      hlmBtn
                      class="cfp-primary-btn"
                      [disabled]="!isConfigured()"
                      (click)="onConnectPrimary()"
                    >
                      <ts-icon name="external-link" [size]="16" />
                      <span>{{ isConfigured() ? i18n.t('shell.cloud.connectGoogleBtn') : i18n.t('shell.cloud.googleSetupRequired') }}</span>
                    </button>
                  </div>
                }
              </div>
            } @else if (exportSuccess(); as success) {
              <!-- Export Success View -->
              <div class="cfp-success-card">
                <div class="cfp-success-icon">
                  <ts-icon name="check-circle" [size]="30" />
                </div>
                <h3>{{ i18n.t('shell.cloud.savedToProvider', { provider: providerLabel() }) }}</h3>
                <div class="cfp-saved-list">
                  @for (item of success.uploaded; track item.id) {
                    <span class="cfp-saved-path">{{ item.pathDisplay }}</span>
                  }
                </div>
                <div class="cfp-success-actions">
                  @if (success.uploaded[0]?.webUrl) {
                    <a
                      [href]="success.uploaded[0].webUrl"
                      target="_blank"
                      rel="noopener noreferrer"
                      hlmBtn
                      class="cfp-primary-btn"
                    >
                      <ts-icon name="external-link" [size]="15" />
                      <span>{{ i18n.t('shell.cloud.openInProvider', { provider: providerLabel() }) }}</span>
                    </a>
                  }
                  <button type="button" hlmBtn variant="outline" (click)="onCancel()">
                    {{ i18n.t('shell.cloud.done') }}
                  </button>
                </div>
              </div>
            } @else if (accountStepOpen()) {
              <!-- Unified Pre-Picker / Pre-Export Account Management Step -->
              <div class="cfp-google-picker-view">
                <div class="cfp-picker-accounts-head">
                  <span>{{ i18n.t('shell.cloud.chooseAccount', { provider: providerLabel() }) }}</span>
                  <button
                    type="button"
                    class="cfp-link-btn"
                    [disabled]="googleDrive.isLaunchingPicker() || isTransferring()"
                    (click)="onAddAnotherAccount()"
                  >
                    {{ i18n.t('shell.cloud.addAccount') }}
                  </button>
                </div>

                <div class="cfp-picker-account-list">
                  @for (acc of providerAccounts(); track acc.id) {
                    <div
                      class="cfp-picker-account-card"
                      [class.is-active]="acc.id === activeAccount()?.id && acc.status === 'CONNECTED'"
                    >
                      <button
                        type="button"
                        class="cfp-picker-account-select"
                        [disabled]="googleDrive.isLaunchingPicker() || isTransferring()"
                        (click)="onChooseAccountAndProceed(acc)"
                      >
                        <span class="cfp-menu-avatar" aria-hidden="true">
                          @if (acc.avatarUrl) {
                            <img [src]="acc.avatarUrl" alt="" class="cfp-avatar-img" />
                          } @else {
                            <span class="cfp-avatar-initials">{{ initialsForUnified(acc) }}</span>
                          }
                        </span>
                        <span class="cfp-menu-copy">
                          <span class="cfp-menu-name">
                            {{ acc.displayName || acc.name || acc.email }}
                            @if (acc.status === 'CONNECTED' && acc.id === activeAccount()?.id) {
                              <span class="cfp-pill">{{ i18n.t('shell.drawer.active') }}</span>
                            } @else if (acc.status !== 'CONNECTED') {
                              <span class="cfp-pill is-warn">{{ acc.status === 'EXPIRED' ? i18n.t('shell.cloud.expired') : i18n.t('shell.cloud.reconnectRequired') }}</span>
                            }
                          </span>
                          <span class="cfp-menu-email">{{ acc.email }}</span>
                        </span>
                      </button>

                      <div class="cfp-picker-account-actions">
                        @if (acc.status === 'CONNECTED') {
                          <button
                            type="button"
                            hlmBtn
                            size="sm"
                            class="cfp-primary-btn"
                            [disabled]="googleDrive.isLaunchingPicker() || isTransferring()"
                            (click)="onChooseAccountAndProceed(acc)"
                          >
                            {{ mode() === 'export' ? i18n.t('shell.feedback.continue') : i18n.t('shell.drawer.openCue') }}
                          </button>
                        } @else {
                          <button
                            type="button"
                            hlmBtn
                            size="sm"
                            variant="outline"
                            (click)="onReconnectAccount(acc.id)"
                          >
                            {{ i18n.t('shell.cloud.reconnect') }}
                          </button>
                        }
                        <button
                          type="button"
                          class="cfp-remove-icon-btn"
                          [title]="i18n.t('shell.cloud.removeAccount', { email: acc.email })"
                          [attr.aria-label]="i18n.t('shell.cloud.removeAccount', { email: acc.email })"
                          (click)="onDisconnectAccount(acc.id)"
                        >
                          <ts-icon name="trash-2" [size]="15" />
                        </button>
                      </div>
                    </div>
                  }
                </div>

                @if (provider() === 'google' && mode() === 'import' && (googleDrive.isLaunchingPicker() || googleDrive.isTransferring())) {
                  <div class="cfp-filter-note" aria-live="polite">
                    <span class="cfp-spinner" aria-hidden="true"></span>
                    <span>
                      {{ googleDrive.isTransferring() ? i18n.t('shell.cloud.importingSelected') : i18n.t('shell.cloud.openingGooglePicker') }}
                    </span>
                  </div>
                }
              </div>
            } @else if (provider() === 'google' && mode() === 'export') {
              <!-- Google Drive Export Form (drive.file) -->
              <div class="cfp-export-fields">
                @if (activeAccount(); as selectedGoogle) {
                  <div class="cfp-dest-chip">
                    <ts-icon name="user" [size]="14" />
                    <span>{{ i18n.t('shell.cloud.savingTo') }} <strong>{{ selectedGoogle.email }}</strong></span>
                    <button type="button" class="cfp-dest-reset" (click)="openAccountStep()">{{ i18n.t('shell.cloud.switchAccount') }}</button>
                  </div>
                }
                <div class="cfp-field">
                  <label [for]="exportFolderIdInput">{{ i18n.t('shell.cloud.destinationFolder') }}</label>
                  <input
                    [id]="exportFolderIdInput"
                    type="text"
                    class="cfp-input"
                    [value]="exportFolderValue()"
                    (input)="onExportFolderInput($event)"
                  />
                </div>
                @if (exportFileCount() === 1) {
                  <div class="cfp-field">
                    <label [for]="exportFileNameInput">{{ i18n.t('shell.cloud.fileName') }}</label>
                    <input
                      [id]="exportFileNameInput"
                      type="text"
                      class="cfp-input"
                      [value]="exportFileNameValue()"
                      (input)="onExportFileNameInput($event)"
                    />
                  </div>
                } @else {
                  <p class="cfp-batch-note">
                    {{ i18n.t('shell.cloud.uploadingFilesNote', { count: exportFileCount(), destination: currentExportDestinationLabel() }) }}
                  </p>
                }
              </div>
            } @else {
              <!-- Toolbar: Back + Breadcrumbs + Search -->
              <div class="cfp-toolbar">
                <div class="cfp-nav-cluster">
                  @if (breadcrumbs().length > 1) {
                    <button
                      type="button"
                      class="cfp-back-btn"
                      [attr.aria-label]="i18n.t('shell.cloud.backParentAria')"
                      [title]="i18n.t('shell.drawer.back')"
                      (click)="onNavigateBack()"
                    >
                      <ts-icon name="arrow-left" [size]="14" aria-hidden="true" />
                      <span>{{ i18n.t('shell.drawer.back') }}</span>
                    </button>
                  }
                  <nav class="cfp-breadcrumbs" [attr.aria-label]="i18n.t('shell.cloud.folderNavAria')">
                    @for (crumb of breadcrumbs(); track crumb.id) {
                      @if (!$first) {
                        <span class="cfp-crumb-sep" aria-hidden="true">/</span>
                      }
                      <button
                        type="button"
                        class="cfp-crumb-btn"
                        [class.is-active]="$last"
                        [attr.aria-current]="$last ? 'location' : null"
                        (click)="onBreadcrumbClick(crumb)"
                      >
                        {{ crumb.label }}
                      </button>
                    }
                  </nav>
                </div>

                <div class="cfp-search-wrap">
                  <label [for]="searchInputId" class="visually-hidden">
                    {{ i18n.t('shell.cloud.searchFilesInAria', { provider: providerLabel() }) }}
                  </label>
                  <ts-icon name="search" [size]="14" class="cfp-search-icon" aria-hidden="true" />
                  <input
                    #searchInputEl
                    [id]="searchInputId"
                    type="search"
                    class="cfp-search-input"
                    [placeholder]="i18n.t('shell.cloud.searchPlaceholder', { provider: providerLabel() })"
                    [value]="searchQuery()"
                    (input)="onSearchInput($event)"
                    (keydown.enter)="onSearchSubmit()"
                  />
                  @if (searchQuery()) {
                    <button
                      type="button"
                      class="cfp-clear-search"
                      [attr.aria-label]="i18n.t('shell.hub.clearSearch')"
                      (click)="onClearSearch()"
                    >
                      <ts-icon name="x" [size]="13" />
                    </button>
                  }
                </div>
              </div>

              <!-- File & Folder Listbox -->
              <div
                #listContainerEl
                class="cfp-list"
                role="listbox"
                [attr.aria-label]="i18n.t('shell.cloud.filesAndFoldersAria', { provider: providerLabel() })"
                [attr.aria-multiselectable]="mode() === 'import' && multiple()"
                [attr.aria-busy]="isLoadingList()"
                (keydown)="onListKeyDown($event)"
              >
                @if (isLoadingList()) {
                  <div class="cfp-state-box">
                    <span class="cfp-spinner" aria-hidden="true"></span>
                    <span>{{ i18n.t('shell.cloud.loadingFiles', { provider: providerLabel() }) }}</span>
                  </div>
                } @else if (visibleEntries().length === 0) {
                  <div class="cfp-state-box">
                    <ts-icon name="folder" [size]="24" aria-hidden="true" />
                    @if (searchQuery()) {
                      <span>{{ i18n.t('shell.cloud.noFilesMatch', { query: searchQuery() }) }}</span>
                      <button type="button" hlmBtn size="sm" variant="outline" (click)="onClearSearch()">
                        {{ i18n.t('shell.hub.clearSearch') }}
                      </button>
                    } @else if (entries().length > 0 && mode() === 'import') {
                      <span>{{ i18n.t('shell.cloud.noMatchingFiles') }}</span>
                    } @else {
                      <span>{{ i18n.t('shell.cloud.emptyFolder') }}</span>
                    }
                  </div>
                } @else {
                  @for (entry of visibleEntries(); track entry.id) {
                    @let selected = isEntrySelected(entry);
                    <button
                      type="button"
                      role="option"
                      class="cfp-row"
                      [attr.data-entry-id]="entry.id"
                      [class.is-folder]="entry.isFolder"
                      [class.is-selected]="selected"
                      [attr.aria-selected]="selected"
                      (click)="onEntryClick(entry)"
                    >
                      <ts-icon
                        [name]="iconForEntry(entry)"
                        [size]="16"
                        class="cfp-row-icon"
                        [class.is-folder-icon]="entry.isFolder"
                        aria-hidden="true"
                      />
                      <span class="cfp-row-name">{{ entry.name }}</span>
                      <span class="cfp-row-meta">
                        <span class="cfp-row-size">
                          {{ entry.isFolder ? i18n.t('shell.cloud.folder') : (entry.size > 0 ? formatSize(entry.size) : '—') }}
                        </span>
                        <span class="cfp-row-date">
                          {{ formatModified(entry.modifiedTime) }}
                        </span>
                      </span>
                    </button>
                  }

                  @if (hasMore()) {
                    <div class="cfp-pagination">
                      <button
                        type="button"
                        hlmBtn
                        size="sm"
                        variant="outline"
                        [disabled]="isLoadingMore()"
                        (click)="onLoadMore()"
                      >
                        <span>{{ isLoadingMore() ? i18n.t('shell.cloud.loadingMore') : i18n.t('shell.cloud.loadMoreFiles') }}</span>
                      </button>
                    </div>
                  }
                }
              </div>

              <!-- Export Fields -->
              @if (mode() === 'export') {
                <div class="cfp-export-fields">
                  <div class="cfp-field">
                    <label [for]="exportFolderIdInput">{{ i18n.t('shell.cloud.destinationFolder') }}</label>
                    <input
                      [id]="exportFolderIdInput"
                      type="text"
                      class="cfp-input"
                      [value]="exportFolderValue()"
                      (input)="onExportFolderInput($event)"
                    />
                  </div>
                  @if (exportFileCount() === 1) {
                    <div class="cfp-field">
                      <label [for]="exportFileNameInput">{{ i18n.t('shell.cloud.fileName') }}</label>
                      <input
                        [id]="exportFileNameInput"
                        type="text"
                        class="cfp-input"
                        [value]="exportFileNameValue()"
                        (input)="onExportFileNameInput($event)"
                      />
                    </div>
                  } @else {
                    <p class="cfp-batch-note">
                      {{ i18n.t('shell.cloud.uploadingFilesNote', { count: exportFileCount(), destination: currentExportDestinationLabel() }) }}
                    </p>
                  }
                </div>
              }
            }
          </div>

          <!-- Footer -->
          @if (!exportSuccess()) {
            <footer class="cfp-footer">
              <div class="cfp-footer-meta">
                @if (accountStepOpen() && providerAccounts().length > 0) {
                  <span>{{ i18n.t('shell.cloud.accountStepHint') }}</span>
                } @else if (isConnected() && mode() === 'import' && provider() !== 'google') {
                  @if (selectedCount() > 0) {
                    <span>{{ i18n.plural(selectedCount(), 'shell.cloud.filesSelectedPlural') }}</span>
                  } @else {
                    <span>{{ multiple() ? i18n.t('shell.cloud.selectMultipleFilesPrompt') : i18n.t('shell.cloud.selectSingleFilePrompt') }}</span>
                  }
                } @else if (isConnected() && mode() === 'export') {
                  <span>{{ i18n.t('shell.cloud.destinationLabel', { destination: currentExportDestinationLabel() }) }}</span>
                }
              </div>

              <div class="cfp-footer-actions">
                @if (!accountStepOpen() && providerAccounts().length > 0) {
                  <button
                    type="button"
                    hlmBtn
                    variant="outline"
                    [disabled]="isTransferring() || googleDrive.isLaunchingPicker()"
                    (click)="openAccountStep()"
                  >
                    {{ i18n.t('shell.cloud.switchAccount') }}
                  </button>
                }
                <button
                  type="button"
                  hlmBtn
                  variant="outline"
                  [disabled]="isTransferring() || googleDrive.isLaunchingPicker()"
                  (click)="onCancel()"
                >
                  {{ i18n.t('shell.feedback.cancel') }}
                </button>

                @if (!accountStepOpen() && isConnected() && mode() === 'import' && provider() !== 'google') {
                  <button
                    type="button"
                    hlmBtn
                    class="cfp-primary-btn"
                    [disabled]="selectedCount() === 0 || isTransferring()"
                    (click)="onConfirmImport()"
                  >
                    <span>
                      {{ isTransferring()
                        ? i18n.t('shell.cloud.importing')
                        : (selectedCount() > 1 ? i18n.t('shell.cloud.selectCount', { count: selectedCount() }) : i18n.t('shell.cloud.select')) }}
                    </span>
                  </button>
                }

                @if (!accountStepOpen() && isConnected() && mode() === 'export') {
                  <button
                    type="button"
                    hlmBtn
                    class="cfp-primary-btn"
                    [disabled]="isTransferring()"
                    (click)="onConfirmExport()"
                  >
                    <span>{{ isTransferring() ? i18n.t('shell.cloud.saving') : i18n.t('shell.cloud.saveHere') }}</span>
                  </button>
                }
              </div>
            </footer>
          }
        </div>
      }
    </dialog>
  `,
  styles: [`
    :host {
      display: contents;
    }

    .visually-hidden {
      position: absolute !important;
      clip-path: inset(50%) !important;
      overflow: hidden !important;
      width: 1px !important;
      height: 1px !important;
      margin: -1px !important;
      padding: 0 !important;
      border: 0 !important;
      white-space: nowrap !important;
    }

    .cfp-dialog {
      border: none;
      padding: 0;
      margin: auto;
      background: transparent;
      max-width: min(680px, calc(100vw - 24px));
      width: min(680px, calc(100vw - 24px));
      max-height: min(88vh, 760px);
      overflow: visible;
      color: inherit;
      outline: none;
      opacity: 0;
      transition: opacity 170ms cubic-bezier(0.4, 0, 0.2, 1),
                  transform 170ms cubic-bezier(0.4, 0, 0.2, 1);
    }

    .cfp-dialog:focus,
    .cfp-dialog:focus-visible {
      outline: none;
    }

    @media (prefers-reduced-motion: no-preference) {
      .cfp-dialog {
        transform: translateY(10px) scale(0.97);
      }
    }

    .cfp-dialog:not([open]) {
      display: none;
    }

    .cfp-dialog[open] {
      display: flex;
    }

    .cfp-dialog[open]:where(:not([data-closing])) {
      opacity: 1;
      transition: opacity 210ms cubic-bezier(0.22, 1, 0.36, 1),
                  transform 210ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    @media (prefers-reduced-motion: no-preference) {
      .cfp-dialog[open]:where(:not([data-closing])) {
        transform: translateY(0) scale(1);
      }
    }

    @starting-style {
      .cfp-dialog[open]:where(:not([data-closing])) {
        opacity: 0;
        transform: translateY(10px) scale(0.97);
      }
    }

    .cfp-dialog::backdrop {
      background-color: rgba(9, 10, 14, 0);
      -webkit-backdrop-filter: blur(0px);
      backdrop-filter: blur(0px);
      overflow: hidden;
      overscroll-behavior: contain;
      transition: background-color 170ms ease-out,
                  backdrop-filter 170ms ease-out,
                  -webkit-backdrop-filter 170ms ease-out;
    }

    .cfp-dialog[open]:where(:not([data-closing]))::backdrop {
      background-color: rgba(9, 10, 14, 0.6);
      -webkit-backdrop-filter: blur(4px);
      backdrop-filter: blur(4px);
      transition: background-color 210ms ease-out,
                  backdrop-filter 210ms ease-out,
                  -webkit-backdrop-filter 210ms ease-out;
    }

    @starting-style {
      .cfp-dialog[open]:where(:not([data-closing]))::backdrop {
        background-color: rgba(9, 10, 14, 0);
        -webkit-backdrop-filter: blur(0px);
        backdrop-filter: blur(0px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .cfp-dialog,
      .cfp-dialog::backdrop {
        transition-duration: 80ms;
      }

      @starting-style {
        .cfp-dialog[open]:where(:not([data-closing])) {
          transform: none;
        }
      }
    }

    .cfp-dialog:modal {
      overscroll-behavior: contain;
    }

    .cfp-surface {
      width: 100%;
      max-height: min(88vh, 760px);
      display: flex;
      flex-direction: column;
      background: var(--ts-surface-raised, #141416);
      color: var(--text-primary, #f4f4f5);
      border: 1px solid var(--ts-surface-raised-border, rgba(255, 255, 255, 0.12));
      border-radius: 16px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
      overflow: hidden;
    }

    :host-context([data-theme="light"]) .cfp-surface {
      background: #ffffff;
      color: #0f172a;
      border-color: rgba(15, 23, 42, 0.14);
      box-shadow: 0 24px 56px rgba(15, 23, 42, 0.18);
    }

    .cfp-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 18px;
      border-bottom: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.2));
      flex-shrink: 0;
    }

    .cfp-brand-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .cfp-brand-badge {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: #ffffff;
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.28));
      display: grid;
      place-items: center;
      flex-shrink: 0;
    }

    .cfp-brand-img {
      width: 20px;
      height: 20px;
      object-fit: contain;
      display: block;
    }

    .cfp-title-stack {
      min-width: 0;
    }

    .cfp-title {
      margin: 0;
      font-size: 15.5px;
      font-weight: 600;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cfp-provider-sub {
      margin: 2px 0 0;
      font-size: 12px;
      color: var(--text-secondary, #94a3b8);
    }

    .cfp-header-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }

    .cfp-menu-avatar {
      width: 32px;
      height: 32px;
      border-radius: 999px;
      overflow: hidden;
      background: #2563eb;
      color: #ffffff;
      display: inline-grid;
      place-items: center;
      font-size: 12px;
      font-weight: 700;
      flex-shrink: 0;
    }

    .cfp-avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }

    .cfp-menu-copy {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .cfp-menu-name {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 500;
      font-size: 12.5px;
    }

    .cfp-menu-email {
      font-size: 11.5px;
      color: var(--text-secondary, #94a3b8);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .cfp-pill {
      font-size: 10px;
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
      background: rgba(37, 99, 235, 0.16);
      color: #60a5fa;
      flex-shrink: 0;
    }

    :host-context([data-theme="light"]) .cfp-pill {
      color: #1d4ed8;
    }

    .cfp-pill.is-warn {
      background: rgba(245, 158, 11, 0.18);
      color: #f59e0b;
    }

    :host-context([data-theme="light"]) .cfp-pill.is-warn {
      color: #b45309;
    }

    .cfp-google-picker-view {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .cfp-picker-accounts-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-secondary, #94a3b8);
    }

    .cfp-link-btn {
      border: none;
      background: transparent;
      color: #2563eb;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      padding: 4px 8px;
      border-radius: 6px;
      text-decoration: none;
      transition: background-color 140ms ease;
    }

    .cfp-link-btn:hover,
    .cfp-link-btn:focus-visible {
      background: rgba(37, 99, 235, 0.08);
      text-decoration: none;
      outline: none;
    }

    .cfp-picker-account-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .cfp-picker-account-card {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.24));
      background: var(--ts-surface-inset, rgba(148, 163, 184, 0.05));
    }

    .cfp-picker-account-card.is-active {
      border-color: rgba(37, 99, 235, 0.45);
      background: rgba(37, 99, 235, 0.06);
    }

    .cfp-picker-account-select {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 10px;
      border: none;
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
      padding: 2px 0;
    }

    .cfp-picker-account-select:disabled {
      cursor: default;
      opacity: 0.78;
    }

    .cfp-picker-account-actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .cfp-remove-icon-btn {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.24));
      background: transparent;
      color: var(--text-secondary, #64748b);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .cfp-remove-icon-btn:hover,
    .cfp-remove-icon-btn:focus-visible {
      background: rgba(239, 68, 68, 0.1);
      border-color: rgba(239, 68, 68, 0.38);
      color: #dc2626;
      outline: none;
    }

    :host-context([data-theme="dark"]) .cfp-remove-icon-btn:hover,
    :host-context([data-theme="dark"]) .cfp-remove-icon-btn:focus-visible,
    [data-theme="dark"] .cfp-remove-icon-btn:hover,
    [data-theme="dark"] .cfp-remove-icon-btn:focus-visible {
      background: rgba(239, 68, 68, 0.18);
      border-color: rgba(248, 113, 113, 0.45);
      color: #fca5a5;
    }

    .cfp-close-btn {
      width: 36px;
      height: 36px;
      display: grid;
      place-items: center;
      border: none;
      background: transparent;
      color: var(--text-secondary, #94a3b8);
      border-radius: 8px;
      cursor: pointer;
    }

    .cfp-close-btn:hover,
    .cfp-close-btn:focus-visible {
      background: var(--surface-hover, rgba(148, 163, 184, 0.16));
      color: inherit;
    }

    .cfp-body {
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      overflow-y: auto;
      flex: 1;
      min-height: 0;
    }

    .cfp-alert {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 10px;
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: #ef4444;
      font-size: 13px;
      flex-wrap: wrap;
    }

    .cfp-alert.is-warning {
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.4);
      color: #f59e0b;
    }

    :host-context([data-theme="light"]) .cfp-alert.is-warning {
      color: #b45309;
    }

    .cfp-alert-copy {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      min-width: 200px;
    }

    .cfp-connect-card,
    .cfp-success-card {
      padding: 26px 18px;
      border: 1px dashed var(--border-subtle, rgba(148, 163, 184, 0.32));
      border-radius: 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 14px;
    }

    .cfp-default-preview {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 8px 12px;
      border-radius: 12px;
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.25));
      background: var(--ts-surface-inset, rgba(148, 163, 184, 0.08));
      text-align: left;
    }

    .cfp-preview-meta {
      display: flex;
      flex-direction: column;
      font-size: 12px;
    }

    .cfp-preview-meta span {
      color: var(--text-secondary, #94a3b8);
    }

    .cfp-connect-copy h3,
    .cfp-success-card h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    .cfp-connect-copy p {
      margin: 6px 0 0;
      font-size: 13px;
      line-height: 1.5;
      color: var(--text-secondary, #94a3b8);
      max-width: 460px;
    }

    .cfp-connect-actions,
    .cfp-success-actions {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      justify-content: center;
    }

    .cfp-success-icon {
      color: #10b981;
    }

    .cfp-saved-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .cfp-saved-path {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 6px;
      background: var(--ts-surface-inset, rgba(148, 163, 184, 0.14));
    }

    .cfp-toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .cfp-nav-cluster {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }

    .cfp-back-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 10px;
      border-radius: 7px;
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.3));
      background: var(--ts-surface-inset, rgba(148, 163, 184, 0.08));
      color: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 130ms ease, border-color 130ms ease;
    }

    .cfp-back-btn:hover {
      background: var(--ts-surface-hover, rgba(148, 163, 184, 0.18));
      border-color: rgba(37, 99, 235, 0.45);
    }

    .cfp-breadcrumbs {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px;
      font-size: 12.5px;
    }

    .cfp-crumb-btn {
      border: none;
      background: transparent;
      color: var(--text-secondary, #94a3b8);
      padding: 4px 8px;
      border-radius: 6px;
      cursor: pointer;
    }

    .cfp-crumb-btn.is-active,
    .cfp-crumb-btn:hover {
      color: inherit;
      background: var(--ts-surface-inset, rgba(148, 163, 184, 0.14));
    }

    .cfp-search-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 10px;
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.28));
      border-radius: 8px;
      background: var(--ts-surface-inset, transparent);
      transition: border-color 140ms ease, box-shadow 140ms ease;
    }

    .cfp-search-wrap:focus-within {
      border-color: rgba(37, 99, 235, 0.65);
      box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.16);
    }

    .cfp-search-input {
      border: none !important;
      background: transparent !important;
      color: inherit;
      padding: 7px 0;
      font-size: 13px;
      outline: none !important;
      box-shadow: none !important;
      min-width: 170px;
      flex: 1;
      -webkit-appearance: none;
      appearance: none;
    }

    .cfp-search-input::-webkit-search-decoration,
    .cfp-search-input::-webkit-search-cancel-button,
    .cfp-search-input::-webkit-search-results-button,
    .cfp-search-input::-webkit-search-results-decoration {
      -webkit-appearance: none;
      appearance: none;
      display: none;
    }

    .cfp-clear-search {
      border: none;
      background: transparent;
      color: var(--text-secondary, #94a3b8);
      padding: 2px;
      cursor: pointer;
      display: grid;
      place-items: center;
    }

    .cfp-filter-note {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--text-secondary, #94a3b8);
      padding: 4px 2px;
    }

    .cfp-list {
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.24));
      border-radius: 10px;
      min-height: 240px;
      max-height: 310px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }

    .cfp-row {
      display: grid;
      grid-template-columns: 20px minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 10px 12px;
      border: none;
      border-bottom: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.12));
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
      font-size: 13px;
    }

    .cfp-row-meta {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }

    .cfp-row:last-child {
      border-bottom: none;
    }

    .cfp-row:hover:not(.is-disabled),
    .cfp-row:focus-visible:not(.is-disabled) {
      background: var(--surface-hover, rgba(37, 99, 235, 0.1));
      outline: none;
    }

    .cfp-row.is-selected {
      background: rgba(37, 99, 235, 0.15);
      font-weight: 500;
    }

    .cfp-row.is-disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .cfp-row-icon {
      color: var(--text-secondary, #94a3b8);
    }

    .cfp-row-icon.is-folder-icon {
      color: #3b82f6;
    }

    .cfp-row-name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .cfp-row-unsupported {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 6px;
      background: rgba(148, 163, 184, 0.16);
      color: var(--text-secondary, #94a3b8);
      margin-right: 4px;
    }

    .cfp-row-size,
    .cfp-row-date {
      font-size: 12px;
      color: var(--text-secondary, #94a3b8);
      white-space: nowrap;
    }

    .cfp-state-box {
      margin: auto;
      padding: 38px 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      color: var(--text-secondary, #94a3b8);
      font-size: 13px;
      text-align: center;
      animation: cfpContentReveal 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    .cfp-drop-list {
      animation: cfpContentReveal 180ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }

    @keyframes cfpContentReveal {
      from {
        opacity: 0;
        transform: translateY(4px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .cfp-spinner {
      width: 20px;
      height: 20px;
      border: 2px solid rgba(148, 163, 184, 0.35);
      border-top-color: #2563eb;
      border-radius: 999px;
      animation: cfp-spin 0.7s linear infinite;
    }

    @keyframes cfp-spin {
      to { transform: rotate(360deg); }
    }

    .cfp-pagination {
      padding: 10px;
      display: flex;
      justify-content: center;
      border-top: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.12));
    }

    .cfp-export-fields {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 10px;
    }

    .cfp-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .cfp-field label {
      font-size: 12px;
      color: var(--text-secondary, #94a3b8);
    }

    .cfp-input {
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.3));
      background: var(--ts-surface-inset, transparent);
      color: inherit;
      font-size: 13px;
    }

    .cfp-dest-chip {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid rgba(37, 99, 235, 0.35);
      background: rgba(37, 99, 235, 0.08);
      font-size: 12.5px;
    }

    .cfp-dest-reset {
      margin-left: auto;
      border: none;
      background: transparent;
      color: #3b82f6;
      font-size: 12px;
      cursor: pointer;
    }

    .cfp-batch-note {
      grid-column: 1 / -1;
      margin: 0;
      font-size: 12.5px;
      color: var(--text-secondary, #94a3b8);
    }

    .cfp-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 18px;
      border-top: 1px solid var(--border-subtle, rgba(148, 163, 184, 0.2));
      flex-shrink: 0;
    }

    .cfp-footer-meta {
      font-size: 12.5px;
      color: var(--text-secondary, #94a3b8);
    }

    .cfp-footer-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .cfp-primary-btn {
      background: #2563eb;
      color: #ffffff;
    }

    .cfp-primary-btn:hover:not(:disabled) {
      background: #1d4ed8;
    }

    /* Mobile Full-Screen Sheet (account chip stays visible) */
    @media (max-width: 640px) {
      .cfp-dialog {
        width: 100vw;
        max-width: 100vw;
        height: 100dvh;
        max-height: 100dvh;
        margin: 0;
      }

      .cfp-surface {
        height: 100dvh;
        max-height: 100dvh;
        border-radius: 0;
        border: none;
      }

      .cfp-header {
        padding: 12px 14px;
      }

      .cfp-account-chip {
        max-width: 150px;
      }

      .cfp-search-wrap {
        width: 100%;
      }

      .cfp-search-input {
        width: 100%;
      }

      .cfp-list {
        flex: 1;
        max-height: none;
      }

      .cfp-row {
        min-height: 44px;
        grid-template-columns: 20px minmax(0, 1fr) auto;
      }

      .cfp-row-date {
        display: none;
      }

      .cfp-footer {
        padding: 12px 14px;
      }

      @media (prefers-reduced-motion: no-preference) {
        .cfp-dialog {
          transform: translateY(24px);
        }

        .cfp-dialog[open]:where(:not([data-closing])) {
          transform: translateY(0);
        }

        @starting-style {
          .cfp-dialog[open]:where(:not([data-closing])) {
            transform: translateY(24px);
          }
        }
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .cfp-account-menu {
        animation: cfpFadeIn 80ms linear forwards !important;
      }

      .cfp-account-menu.is-closing {
        animation: cfpFadeOut 80ms linear forwards !important;
      }

      .cfp-state-box,
      .cfp-drop-list {
        animation: none !important;
      }

      .cfp-chip-chevron,
      .cfp-account-chip {
        transition: none !important;
      }
    }

    @keyframes cfpFadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    @keyframes cfpFadeOut {
      from { opacity: 1; }
      to { opacity: 0; }
    }
  `]
})
export class CloudFilePickerComponent implements OnDestroy {
  readonly brandIcons = CLOUD_BRAND_ICONS;
  readonly i18n = inject(ToolI18nService);
  readonly googleDrive = inject(CloudGoogleDriveService);
  readonly dropbox = inject(CloudDropboxService);
  readonly oneDrive = inject(CloudOneDriveService);
  readonly cloudAccounts = inject(CloudAccountsService);

  private readonly uid = ++nextPickerInstanceId;
  readonly titleId = `cfp-dialog-title-${this.uid}`;
  readonly searchInputId = `cfp-search-input-${this.uid}`;
  readonly exportFolderIdInput = `cfp-export-folder-${this.uid}`;
  readonly exportFileNameInput = `cfp-export-name-${this.uid}`;

  // Props defined by specification (backed by signals for reactive templates + JIT/Vitest compatibility)
  private readonly _provider = signal<CloudProviderId>('google');
  private readonly _mode = signal<'import' | 'export'>('import');
  private readonly _accept = signal<readonly string[]>([]);
  private readonly _multiple = signal<boolean>(true);
  private readonly _open = signal<boolean>(false);
  private readonly _title = signal<string>('');

  readonly provider = this._provider.asReadonly();
  readonly mode = this._mode.asReadonly();
  readonly accept = this._accept.asReadonly();
  readonly multiple = this._multiple.asReadonly();
  readonly open = this._open.asReadonly();
  readonly title = this._title.asReadonly();

  @Input('provider') set providerInput(value: CloudProviderId) {
    this._provider.set(value || 'google');
  }

  @Input('mode') set modeInput(value: 'import' | 'export') {
    this._mode.set(value || 'import');
  }

  @Input('accept') set acceptInput(value: readonly string[]) {
    this._accept.set(value || []);
  }

  @Input('multiple') set multipleInput(value: boolean) {
    this._multiple.set(value !== false);
  }

  @Input('open') set openInput(value: boolean) {
    this._open.set(Boolean(value));
  }

  @Input('title') set titleInput(value: string) {
    this._title.set(value || '');
  }

  // Outputs for standalone consumers
  readonly filesSelected = output<File[]>();
  readonly exported = output<CloudExportResult>();
  readonly cancelled = output<void>();

  @ViewChild('dialogEl') private dialogRef?: ElementRef<HTMLDialogElement>;
  @ViewChild('listContainerEl') private listContainerRef?: ElementRef<HTMLElement>;

  readonly dialogRendered = signal<boolean>(false);
  readonly accountStepOpen = signal<boolean>(true);
  readonly liveAnnouncement = signal<string>('');
  private dialogTransitionSeq = 0;
  private destroyed = false;
  private wasOpen = false;

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private previouslyFocused: HTMLElement | null = null;
  private pointerDownOutside = false;

  readonly providerLabel = computed<string>(() => {
    switch (this.provider()) {
      case 'dropbox': return 'Dropbox';
      case 'onedrive': return 'OneDrive';
      default: return 'Google Drive';
    }
  });

  readonly providerBrandIcon = computed<string>(() => {
    switch (this.provider()) {
      case 'dropbox': return this.brandIcons.dropbox;
      case 'onedrive': return this.brandIcons.oneDrive;
      default: return this.brandIcons.googleDrive;
    }
  });

  readonly effectiveTitle = computed<string>(() => {
    if (this.title()) return this.title();
    if (this.provider() === 'dropbox') {
      return this.dropbox.modalTitle() || (this.mode() === 'export' ? this.i18n.t('shell.cloud.saveToProvider', { provider: this.providerLabel() }) : this.i18n.t('shell.cloud.importFromProvider', { provider: this.providerLabel() }));
    }
    if (this.provider() === 'google') {
      return this.googleDrive.modalTitle() || (this.mode() === 'export' ? this.i18n.t('shell.cloud.saveToProvider', { provider: this.providerLabel() }) : this.i18n.t('shell.cloud.importFromProvider', { provider: this.providerLabel() }));
    }
    return this.mode() === 'export'
      ? this.i18n.t('shell.cloud.saveToProvider', { provider: this.providerLabel() })
      : this.i18n.t('shell.cloud.importFromProvider', { provider: this.providerLabel() });
  });

  readonly normalizedAccept = computed<string[]>(() => {
    const propAccept = normalizeAcceptTokens(this.accept());
    if (propAccept.length > 0) return propAccept;
    if (this.provider() === 'dropbox') {
      return [...this.dropbox.acceptExtensions()];
    }
    if (this.provider() === 'google') {
      return [...this.googleDrive.acceptFilters()];
    }
    return [];
  });

  readonly acceptSummary = computed<string>(() => formatAcceptSummary(this.normalizedAccept()));

  readonly accounts = computed<CloudAccountsState>(() => {
    if (this.provider() === 'dropbox') return this.dropbox.accountsState();
    if (this.provider() === 'google') return this.googleDrive.accountsState();
    const active = this.oneDrive.activeAccount();
    return {
      configured: this.oneDrive.isConfigured(),
      signedInWithGoogle: false,
      activeSource: active ? 'primary' : 'none',
      primary: active
        ? { id: active.id, email: active.email, name: active.displayName || active.name, connected: true, active: true }
        : null,
      temporary: null
    };
  });

  readonly providerAccounts = computed<UnifiedCloudAccount[]>(() =>
    this.cloudAccounts.snapshotFor(this.provider()).accounts
  );

  readonly activeAccount = computed<CloudAccountInfo | null>(() => {
    if (this.provider() === 'google') return this.googleDrive.activeAccount();
    if (this.provider() === 'dropbox') return this.dropbox.accountsState().primary;
    const od = this.oneDrive.activeAccount();
    return od
      ? { id: od.id, providerAccountId: od.providerAccountId, email: od.email, name: od.displayName || od.name, connected: true, active: true }
      : null;
  });

  readonly isConfigured = computed<boolean>(() => {
    if (this.provider() === 'dropbox') return this.dropbox.isConfigured();
    if (this.provider() === 'google') return this.googleDrive.isConfigured();
    return this.oneDrive.isConfigured();
  });

  readonly isConnected = computed<boolean>(() => {
    if (this.provider() === 'dropbox') return this.dropbox.isConnected();
    if (this.provider() === 'google') return this.googleDrive.isConnected();
    return this.oneDrive.isConnected();
  });

  readonly errorState = computed<CloudPickerError | null>(() => {
    if (this.provider() === 'dropbox') return this.dropbox.errorState();
    if (this.provider() === 'google') return this.googleDrive.errorState();
    return this.oneDrive.errorState();
  });

  readonly showFirstUseConnectCard = computed<boolean>(() => {
    if (this.providerAccounts().length > 0) return false;
    if (this.isConnected()) return false;
    if (this.errorState()?.needsReauth && this.entries().length > 0) return false;
    return true;
  });

  readonly breadcrumbs = computed<CloudPickerBreadcrumb[]>(() => {
    if (this.provider() === 'dropbox') return this.dropbox.breadcrumbs();
    if (this.provider() === 'onedrive') return this.oneDrive.breadcrumbs();
    return [{ id: 'root', label: this.i18n.t('shell.cloud.myDrive') }];
  });

  readonly entries = computed<CloudPickerEntry[]>(() => {
    if (this.provider() === 'dropbox') return this.dropbox.pickerEntries();
    if (this.provider() === 'onedrive') return this.oneDrive.entries();
    return [];
  });

  readonly visibleEntries = computed<CloudPickerEntry[]>(() => {
    const raw = this.entries();
    if (this.mode() !== 'import' || this.normalizedAccept().length === 0) {
      return raw;
    }
    return raw.filter((entry) => entry.isFolder || this.isEntryAccepted(entry));
  });

  readonly searchQuery = computed<string>(() =>
    this.provider() === 'dropbox' ? this.dropbox.searchQuery() : this.oneDrive.searchQuery()
  );

  readonly isLoadingList = computed<boolean>(() =>
    this.provider() === 'dropbox' ? this.dropbox.isLoadingList() : this.oneDrive.isLoadingList()
  );

  readonly isLoadingMore = computed<boolean>(() =>
    this.provider() === 'dropbox' ? this.dropbox.isLoadingMore() : this.oneDrive.isLoadingMore()
  );

  readonly hasMore = computed<boolean>(() =>
    this.provider() === 'dropbox' ? this.dropbox.hasMore() : Boolean(this.oneDrive.nextLink())
  );

  readonly isTransferring = computed<boolean>(() => {
    if (this.provider() === 'dropbox') return this.dropbox.isTransferring();
    if (this.provider() === 'onedrive') return this.oneDrive.isTransferring();
    return this.googleDrive.isTransferring();
  });

  readonly selectedCount = computed<number>(() =>
    this.provider() === 'dropbox'
      ? this.dropbox.selectedPaths().length
      : this.oneDrive.selectedIds().length
  );

  readonly exportSuccess = computed<CloudExportResult | null>(() => {
    if (this.mode() !== 'export') return null;
    return this.provider() === 'dropbox' ? this.dropbox.exportSuccess() : this.googleDrive.exportSuccess();
  });

  readonly exportFileCount = computed<number>(() =>
    this.provider() === 'dropbox' ? this.dropbox.exportFileCount() : this.googleDrive.exportFileCount()
  );

  readonly exportFolderValue = computed<string>(() =>
    this.provider() === 'dropbox' ? this.dropbox.exportFolder() : this.googleDrive.exportFolder()
  );

  readonly exportFileNameValue = computed<string>(() =>
    this.provider() === 'dropbox' ? this.dropbox.exportFileName() : this.googleDrive.exportFileName()
  );

  readonly currentFolderLabel = computed<string>(() => {
    const crumbs = this.breadcrumbs();
    return crumbs[crumbs.length - 1]?.label || this.i18n.t('shell.cloud.myDrive');
  });

  readonly currentExportDestinationLabel = computed<string>(() =>
    this.exportFolderValue() || (this.provider() === 'dropbox' ? '/Acklet Exports' : 'Acklet Exports')
  );

  readonly reconnectLabel = computed<string>(() => {
    if (this.provider() === 'dropbox') return this.i18n.t('shell.cloud.reconnectDropbox');
    if (this.provider() === 'onedrive') return this.i18n.t('shell.cloud.reconnectOneDrive');
    return this.i18n.t('shell.cloud.reconnectGoogle');
  });

  constructor() {
    // Manage native modal dialog lifecycle, standalone init & focus restoration cleanly
    effect(() => {
      const shouldOpen = this.open();
      const prov = this.provider();
      const isHandoffToGooglePicker = this.googleDrive.isLaunchingPicker() && !this.googleDrive.activeModal();
      const dialog = this.dialogRef?.nativeElement;

      if (shouldOpen && !this.wasOpen && !isHandoffToGooglePicker) {
        this.wasOpen = true;
        this.accountStepOpen.set(true);
        untracked(() => this.initStandaloneProviderIfNeeded(prov));
      } else if (!shouldOpen || isHandoffToGooglePicker) {
        this.wasOpen = false;
      }

      const effectiveOpen = shouldOpen && !isHandoffToGooglePicker;
      const seq = ++this.dialogTransitionSeq;
      if (!dialog) {
        this.dialogRendered.set(effectiveOpen);
        return;
      }
      if (effectiveOpen) {
        this.dialogRendered.set(true);
        dialog.removeAttribute('data-closing');
        if (!this.previouslyFocused && typeof document !== 'undefined') {
          this.previouslyFocused = document.activeElement as HTMLElement | null;
        }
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
        setTimeout(() => {
          if (!this.destroyed && seq === this.dialogTransitionSeq && this.open() && !isHandoffToGooglePicker) {
            this.focusFirstElementInDialog();
          }
        }, 0);
      } else if (this.googleDrive.isLaunchingPicker()) {
        dialog.removeAttribute('data-closing');
        if (dialog.open && typeof dialog.close === 'function') {
          try {
            dialog.close();
          } catch {
            dialog.removeAttribute('open');
          }
        }
        this.dialogRendered.set(false);
        this.restorePreviousFocus();
      } else {
        void this.closeDialogWithTransition(dialog, seq);
      }
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.dialogTransitionSeq++;
  }

  private async closeDialogWithTransition(dialog: HTMLDialogElement, seq: number): Promise<void> {
    if (!dialog.open) {
      this.dialogRendered.set(false);
      this.restorePreviousFocus();
      return;
    }

    dialog.setAttribute('data-closing', '');
    if (typeof dialog.getAnimations === 'function') {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      if (this.destroyed || seq !== this.dialogTransitionSeq || this.open()) {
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

    if (this.destroyed || seq !== this.dialogTransitionSeq || this.open()) {
      dialog.removeAttribute('data-closing');
      return;
    }

    dialog.removeAttribute('data-closing');
    if (dialog.open) {
      if (typeof dialog.close === 'function') {
        try {
          dialog.close();
        } catch {
          dialog.removeAttribute('open');
        }
      } else {
        dialog.removeAttribute('open');
      }
    }
    this.dialogRendered.set(false);
    this.restorePreviousFocus();
  }

  private initStandaloneProviderIfNeeded(prov: CloudProviderId): void {
    const mode = this.mode();
    if (prov === 'google' && !this.googleDrive.activeModal()) {
      this.googleDrive.exportSuccess.set(null);
      this.googleDrive.acceptFilters.set(normalizeAcceptTokens(this.accept()));
      this.googleDrive.multipleSelect.set(this.multiple());
      this.googleDrive.activeModal.set(mode);
      void this.googleDrive.refreshAccounts(true);
    } else if (prov === 'dropbox' && !this.dropbox.activeModal()) {
      this.dropbox.exportSuccess.set(null);
      this.dropbox.acceptExtensions.set(normalizeAcceptTokens(this.accept()));
      this.dropbox.multipleSelect.set(this.multiple());
      this.dropbox.activeModal.set(mode);
      void this.dropbox.refreshStatus(true).then((st) => {
        if (st.dropbox?.connected && this.dropbox.entries().length === 0) {
          void this.dropbox.loadFolder('');
        }
      });
    } else if (prov === 'onedrive' && !this.oneDrive.activeModal()) {
      this.oneDrive.acceptFilters.set(normalizeAcceptTokens(this.accept()));
      this.oneDrive.multipleSelect.set(this.multiple());
      this.oneDrive.activeModal.set('import');
      void this.cloudAccounts.refresh(true).then(() => {
        if (this.oneDrive.isConfigured() && this.oneDrive.isConnected() && this.oneDrive.entries().length === 0) {
          void this.oneDrive.loadFolder('root', '');
        }
      });
    }
  }

  initialsForUnified(account: UnifiedCloudAccount): string {
    return computeAccountInitials(account.displayName || account.name, account.email);
  }

  openAccountStep(): void {
    this.accountStepOpen.set(true);
  }

  async onChooseAccountAndProceed(acc: UnifiedCloudAccount): Promise<void> {
    if (acc.status !== 'CONNECTED') {
      await this.onReconnectAccount(acc.id);
      return;
    }
    if (this.provider() === 'dropbox') {
      await this.dropbox.selectAccount(acc.id);
      if (this.mode() === 'import') {
        void this.dropbox.loadFolder('');
      }
      this.accountStepOpen.set(false);
    } else if (this.provider() === 'onedrive') {
      await this.oneDrive.selectAccount(acc.id);
      this.accountStepOpen.set(false);
    } else {
      const ok = await this.googleDrive.selectAccount(acc.id);
      if (!ok) return;
      if (this.mode() === 'import') {
        await this.onLaunchGooglePicker();
      } else {
        this.accountStepOpen.set(false);
      }
    }
    this.liveAnnouncement.set(this.i18n.t('shell.cloud.selectedAccountAnnounce', { provider: this.providerLabel(), email: acc.email }));
  }

  async onSelectAccountRow(acc: UnifiedCloudAccount): Promise<void> {
    await this.onChooseAccountAndProceed(acc);
  }

  async onAddAnotherAccount(): Promise<void> {
    if (this.provider() === 'dropbox') {
      await this.dropbox.addAnotherAccount();
    } else if (this.provider() === 'onedrive') {
      await this.oneDrive.connectAccount('add');
    } else {
      await this.googleDrive.addAnotherAccount('add');
    }
  }

  async onReconnectAccount(accountId: string): Promise<void> {
    if (this.provider() === 'dropbox') {
      await this.dropbox.reconnectAccount(accountId);
    } else if (this.provider() === 'onedrive') {
      await this.oneDrive.connectAccount('reconnect', accountId);
    } else {
      await this.googleDrive.reconnectAccount(accountId);
    }
  }

  async onDisconnectAccount(accountId: string): Promise<void> {
    if (this.provider() === 'dropbox') {
      await this.dropbox.disconnectAccount(accountId);
    } else if (this.provider() === 'onedrive') {
      await this.cloudAccounts.disconnectAccount(accountId);
    } else {
      await this.googleDrive.disconnectAccount(accountId);
    }
    this.liveAnnouncement.set(this.i18n.t('shell.cloud.disconnectedAccountAnnounce', { provider: this.providerLabel() }));
  }

  async onLaunchGooglePicker(): Promise<void> {
    const files = await this.googleDrive.launchGooglePickerForSelectedAccount();
    if (files.length > 0) {
      this.filesSelected.emit(files);
    }
  }

  async onConnectPrimary(): Promise<void> {
    if (this.provider() === 'dropbox') {
      const ok = await this.dropbox.connectAndReload();
      if (ok) {
        this.accountStepOpen.set(false);
      }
      this.liveAnnouncement.set(this.i18n.t('shell.cloud.connectedAnnounce', { provider: this.providerLabel() }));
      return;
    }
    if (this.provider() === 'onedrive') {
      const ok = await this.oneDrive.connectAccount('add');
      if (ok) {
        this.accountStepOpen.set(false);
      }
      this.liveAnnouncement.set(this.i18n.t('shell.cloud.connectedAnnounce', { provider: this.providerLabel() }));
      return;
    }
    const ok = await this.googleDrive.connect();
    if (ok) {
      if (this.mode() === 'import') {
        await this.onLaunchGooglePicker();
      } else {
        this.accountStepOpen.set(false);
      }
    }
    this.liveAnnouncement.set(this.i18n.t('shell.cloud.connectedAnnounce', { provider: this.providerLabel() }));
  }

  async onReconnect(): Promise<void> {
    const activeId = this.activeAccount()?.id;
    if (activeId) {
      await this.onReconnectAccount(activeId);
      return;
    }
    await this.onConnectPrimary();
  }

  async onRetry(): Promise<void> {
    if (this.provider() === 'dropbox') {
      await this.dropbox.loadFolder(this.dropbox.currentPath(), this.dropbox.searchQuery());
      return;
    }
    if (this.provider() === 'onedrive') {
      await this.oneDrive.loadFolder(this.oneDrive.currentFolderId(), this.oneDrive.searchQuery());
    }
  }

  onNavigateBack(): void {
    const crumbs = this.breadcrumbs();
    if (crumbs.length <= 1) return;
    this.onBreadcrumbClick(crumbs[crumbs.length - 2]);
  }

  onBreadcrumbClick(crumb: CloudPickerBreadcrumb): void {
    if (this.provider() === 'dropbox') {
      void this.dropbox.loadFolder(crumb.path || '', this.dropbox.searchQuery());
      return;
    }
    if (this.provider() === 'onedrive') {
      const idx = this.oneDrive.breadcrumbs().findIndex((b) => b.id === crumb.id);
      if (idx >= 0) {
        void this.oneDrive.navigateToBreadcrumb(idx);
      }
    }
  }

  onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (this.provider() === 'dropbox') {
      this.dropbox.searchQuery.set(value);
      if (this.searchTimer) clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => {
        void this.dropbox.loadFolder(this.dropbox.currentPath(), value);
      }, 300);
    } else if (this.provider() === 'onedrive') {
      this.oneDrive.searchQuery.set(value);
      if (this.searchTimer) clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => {
        void this.oneDrive.loadFolder(this.oneDrive.currentFolderId(), value);
      }, 300);
    }
  }

  onSearchSubmit(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    void this.onRetry();
  }

  onClearSearch(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.provider() === 'dropbox') {
      this.dropbox.searchQuery.set('');
      void this.dropbox.loadFolder(this.dropbox.currentPath(), '');
    } else if (this.provider() === 'onedrive') {
      this.oneDrive.searchQuery.set('');
      void this.oneDrive.loadFolder(this.oneDrive.currentFolderId(), '');
    }
  }

  onEntryClick(entry: CloudPickerEntry): void {
    if (this.provider() === 'dropbox') {
      const dbxEntry = this.dropbox.entries().find(
        (e) => (e.pathLower || e.pathDisplay || e.id) === entry.id
      );
      if (dbxEntry) {
        this.dropbox.toggleFileSelection(dbxEntry);
      }
      return;
    }
    if (this.provider() === 'onedrive') {
      if (entry.isFolder) {
        void this.oneDrive.openEntryFolder(entry);
        return;
      }
      if (!this.isEntryAccepted(entry)) return;
      if (!this.multiple()) {
        this.oneDrive.selectedIds.set([entry.id]);
        return;
      }
      this.oneDrive.selectedIds.update((cur) =>
        cur.includes(entry.id) ? cur.filter((id) => id !== entry.id) : [...cur, entry.id]
      );
    }
  }

  isEntryAccepted(entry: CloudPickerEntry): boolean {
    return isCloudEntryAccepted(entry, this.normalizedAccept());
  }

  isEntrySelected(entry: CloudPickerEntry): boolean {
    if (this.provider() === 'dropbox') {
      return this.dropbox.selectedPaths().includes(entry.id);
    }
    return this.oneDrive.selectedIds().includes(entry.id);
  }

  onLoadMore(): void {
    if (this.provider() === 'dropbox') {
      void this.dropbox.loadMore();
    } else if (this.provider() === 'onedrive') {
      void this.oneDrive.loadFolder(this.oneDrive.currentFolderId(), this.oneDrive.searchQuery(), true);
    }
  }

  onListKeyDown(event: KeyboardEvent): void {
    const options = Array.from(
      this.listContainerRef?.nativeElement.querySelectorAll<HTMLButtonElement>('[role="option"]') || []
    );
    if (event.key === 'Backspace' && this.breadcrumbs().length > 1) {
      event.preventDefault();
      const parent = this.breadcrumbs()[this.breadcrumbs().length - 2];
      this.onBreadcrumbClick(parent);
      return;
    }
    if (options.length === 0) return;
    const current = options.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      options[current < 0 ? 0 : (current + 1) % options.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      options[current < 0 ? options.length - 1 : (current - 1 + options.length) % options.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      options[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      options[options.length - 1]?.focus();
    }
  }

  onExportFolderInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    if (this.provider() === 'dropbox') {
      this.dropbox.exportFolder.set(val);
    } else {
      this.googleDrive.exportFolder.set(val);
    }
  }

  onExportFileNameInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    if (this.provider() === 'dropbox') {
      this.dropbox.exportFileName.set(val);
    } else {
      this.googleDrive.exportFileName.set(val);
    }
  }

  async onConfirmImport(): Promise<void> {
    if (this.provider() === 'dropbox') {
      const files = await this.dropbox.confirmImport();
      if (files.length > 0) this.filesSelected.emit(files);
      return;
    }
    if (this.provider() === 'onedrive') {
      await this.oneDrive.confirmImport();
    }
  }

  async onConfirmExport(): Promise<void> {
    if (this.provider() === 'dropbox') {
      await this.dropbox.confirmExport();
      const res = this.dropbox.exportSuccess();
      if (res) this.exported.emit(res);
    } else {
      await this.googleDrive.confirmExport();
      const res = this.googleDrive.exportSuccess();
      if (res) this.exported.emit(res);
    }
  }

  onCancel(): void {
    if (!this.open() && !this.dialogRef?.nativeElement?.open) {
      return;
    }
    if (this.provider() === 'dropbox' && this.dropbox.activeModal()) {
      this.dropbox.closeModal();
    } else if (this.provider() === 'google' && this.googleDrive.activeModal()) {
      this.googleDrive.closeModal();
    } else if (this.provider() === 'onedrive' && this.oneDrive.activeModal()) {
      this.oneDrive.closeModal();
    }
    this.cancelled.emit();
  }

  onDialogCancel(event: Event): void {
    event.preventDefault();
    this.onCancel();
  }

  onDialogPointerDown(event: PointerEvent): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    this.pointerDownOutside = this.isOutsideDialogBox(event, dialog);
  }

  onDialogPointerUp(event: PointerEvent): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    const upOutside = this.isOutsideDialogBox(event, dialog);
    if (this.pointerDownOutside && upOutside) {
      this.onCancel();
    }
    this.pointerDownOutside = false;
  }

  onDialogKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.onCancel();
      return;
    }

    if (event.key === 'Tab') {
      const dialog = this.dialogRef?.nativeElement;
      if (!dialog) return;
      const focusable = this.getFocusableElements(dialog);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey && (active === first || !dialog.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  iconForEntry(entry: CloudPickerEntry): string {
    if (entry.isFolder) return 'folder';
    const mime = (entry.mimeType || '').toLowerCase();
    const name = (entry.name || '').toLowerCase();
    if (mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif|heic|bmp|ico|tiff?)$/.test(name)) {
      return 'image';
    }
    if (mime.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac|aac|opus|aiff)$/.test(name)) {
      return 'music';
    }
    if (mime.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/.test(name)) {
      return 'video';
    }
    if (mime.includes('spreadsheet') || /\.(xlsx?|csv|tsv|ods)$/.test(name)) {
      return 'file-spreadsheet';
    }
    if (mime.includes('zip') || /\.(zip|rar|7z|tar|gz)$/.test(name)) {
      return 'archive';
    }
    return 'file-text';
  }

  formatSize(bytes: number): string {
    return formatBytes(bytes || 0);
  }

  formatModified(iso?: string): string {
    if (!iso) return '—';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    try {
      return this.i18n.formatDate(date, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    } catch {
      return iso.slice(0, 10);
    }
  }

  private focusFirstElementInDialog(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) return;
    const preferred = dialog.querySelector<HTMLElement>(
      '.cfp-primary-btn:not(:disabled), input, button:not([disabled])'
    );
    preferred?.focus();
  }

  private restorePreviousFocus(): void {
    const prev = this.previouslyFocused;
    this.previouslyFocused = null;
    if (prev && typeof prev.focus === 'function' && prev.isConnected) {
      prev.focus();
    }
  }

  private getFocusableElements(root: HTMLElement): HTMLElement[] {
    const selector = [
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[tabindex]:not([tabindex="-1"])'
    ].join(',');
    return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
      (el) => el.getAttribute('aria-hidden') !== 'true'
    );
  }

  private isOutsideDialogBox(event: PointerEvent, dialog: HTMLElement): boolean {
    const r = dialog.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
  }
}
