import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, timeout } from 'rxjs';
import { ToolI18nService } from '@acklet/tool-shell';
import { CLIPBOARD_CONFIG } from '../../clipboard.config';
import { FormatBytesPipe } from '../../pipes/format-bytes.pipe';
import {
  ClipboardApiService,
  ClipboardItem,
  ClipboardShare
} from '../../services/clipboard-api.service';
import { ClipboardCrypto } from '../../services/clipboard-crypto';
import {
  ClipboardHistoryService,
  LocalClipboardRecord
} from '../../services/clipboard-history.service';
import { DeviceClipboardReaderService } from '../../services/device-clipboard-reader.service';
import { ZipBuilder } from '../../services/zip-builder';
import type {
  ClipboardExportDestination,
  ClipboardExportableItem,
  ClipboardImportSourceTab,
  ClipboardManagerMode,
  ClipboardSearchMetadata,
  ClipboardTransferRequest,
  ClipboardTransferResponse,
  DeviceClipboardCandidate,
  DeviceClipboardReadStatus,
  FileConflictPolicy,
  RemoteImportCandidate,
  TextConflictPolicy
} from '../../models/clipboard-manager.models';

import { TranslocoPipe } from '@jsverse/transloco';
export interface DeviceImportExecutionResult {
  status: 'done' | 'skipped' | 'error';
  message: string;
}

export interface RemoteClientImportPayload {
  text?: string;
  textMode: TextConflictPolicy;
  files: File[];
  fileMode: FileConflictPolicy;
}

export type ResolveBlobFn = (item: ClipboardItem) => Promise<Blob | null>;
export type ImportDeviceCandidateFn = (
  candidate: DeviceClipboardCandidate,
  textMode: TextConflictPolicy
) => Promise<DeviceImportExecutionResult>;
export type ImportRemoteClientFn = (
  candidate: RemoteImportCandidate,
  payload: { text?: string; file?: File },
  textMode: TextConflictPolicy,
  fileMode: FileConflictPolicy
) => Promise<DeviceImportExecutionResult>;

const TEXT_ENCODER = new TextEncoder();

@Component({
  selector: 'app-clipboard-manager-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, FormatBytesPipe, TranslocoPipe],
  templateUrl: './clipboard-manager-modal.component.html',
  styleUrls: ['./clipboard-manager-modal.component.css']
})
export class ClipboardManagerModalComponent implements OnChanges, OnDestroy {
  private readonly deviceReader = inject(DeviceClipboardReaderService);
  private readonly clipboardApi = inject(ClipboardApiService);
  private readonly historyService = inject(ClipboardHistoryService);
  readonly i18n = inject(ToolI18nService, { optional: true });

  t(key: string, fallback: string, params?: Record<string, string | number>): string {
    if (this.i18n) {
      return this.i18n.t(key, params);
    }
    if (!params) return fallback;
    return fallback.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) =>
      params[k] !== undefined ? String(params[k]) : ''
    );
  }

  plural(
    count: number,
    prefix: string,
    fallbackOne: string,
    fallbackOther: string,
    params?: Record<string, string | number>
  ): string {
    if (this.i18n) {
      return this.i18n.plural(count, prefix, params);
    }
    const tpl = count === 1 ? fallbackOne : fallbackOther;
    const merged: Record<string, string | number> = { ...params, count };
    return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, k: string) =>
      merged[k] !== undefined ? String(merged[k]) : ''
    );
  }

  formatShortDate(value: string | number | Date | null | undefined): string {
    if (!value) return '';
    const d = new Date(value);
    if (this.i18n) {
      return this.i18n.formatDate(d, { dateStyle: 'short', timeStyle: 'short' });
    }
    return d.toLocaleString();
  }

  formatShortDateOnly(value: string | number | Date | null | undefined): string {
    if (!value) return '';
    const d = new Date(value);
    if (this.i18n) {
      return this.i18n.formatDate(d, { dateStyle: 'short' });
    }
    return d.toLocaleDateString();
  }

  translateMetadataStatus(status: string): string {
    switch (status) {
      case 'ACTIVE':
        return this.t('clipboard.manager.statusActive', 'Active');
      case 'EXPIRED':
        return this.t('clipboard.manager.statusExpired', 'Expired');
      case 'PIN_REQUIRED':
        return this.t('clipboard.manager.statusPinRequired', 'PIN Required');
      case 'NOT_FOUND':
        return this.t('clipboard.manager.statusNotFound', 'Not Found');
      case 'UNAUTHORIZED':
        return this.t('clipboard.manager.statusUnauthorized', 'Unauthorized');
      case 'DISCONNECTED':
        return this.t('clipboard.manager.statusDisconnected', 'Disconnected');
      default:
        return status;
    }
  }

  translateSourceType(sourceType: string): string {
    switch (sourceType) {
      case 'TEXT':
        return this.t('clipboard.manager.sourceText', 'Text');
      case 'FILES':
        return this.t('clipboard.manager.sourceFiles', 'Files');
      case 'MIXED':
        return this.t('clipboard.manager.sourceMixed', 'Mixed');
      case 'EMPTY':
        return this.t('clipboard.manager.sourceEmpty', 'Empty');
      default:
        return sourceType;
    }
  }

  translateKindLabel(kind: string): string {
    switch (kind) {
      case 'link':
        return this.t('clipboard.manager.kindLink', 'LINK');
      case 'text':
        return this.t('clipboard.manager.kindText', 'TEXT');
      case 'image':
        return this.t('clipboard.manager.kindImage', 'IMAGE');
      default:
        return this.t('clipboard.manager.kindFile', 'FILE');
    }
  }

  @ViewChild('dialogEl') dialogRef?: ElementRef<HTMLDialogElement>;

  @Input() isOpen = false;
  @Input() initialMode: ClipboardManagerMode = 'import';
  @Input() initialImportTab: ClipboardImportSourceTab = 'device';
  @Input() autoReadDeviceOnOpen = false;
  @Input() activeCode = '';
  @Input() activeTitle = '';
  @Input() activePin = '';
  @Input() ownerToken = '';
  @Input() e2eeEnabled = false;
  @Input() encryptionKey = '';
  @Input() sharedText = '';
  @Input() items: ClipboardItem[] = [];
  @Input() remainingBytes = CLIPBOARD_CONFIG.maxTotalShareSizeBytes;
  @Input() preselectedExportIds: string[] = [];

  @Input() resolveExportBlobHandler?: ResolveBlobFn;
  @Input() importDeviceCandidateHandler?: ImportDeviceCandidateFn;
  @Input() importRemoteCandidateHandler?: ImportRemoteClientFn;

  @Output() closeModal = new EventEmitter<void>();
  @Output() remoteTransferCompleted = new EventEmitter<ClipboardTransferResponse>();
  @Output() statusToast = new EventEmitter<{ title: string; subtitle?: string; kind: 'success' | 'info' | 'warning' | 'error' }>();

  // Top-level popup state
  readonly mode = signal<ClipboardManagerMode>('import');
  readonly importTab = signal<ClipboardImportSourceTab>('device');
  readonly isClosing = signal<boolean>(false);

  // Conflict policies (explicit, never silent overwrite)
  readonly textConflictPolicy = signal<TextConflictPolicy>('SKIP');
  readonly fileConflictPolicy = signal<FileConflictPolicy>('SKIP');
  readonly confirmReplaceOverwrite = signal<boolean>(false);

  // Tab A: Device Clipboard
  readonly deviceStatus = signal<DeviceClipboardReadStatus>('idle');
  readonly deviceMessage = signal<string>(
    this.t(
      'clipboard.manager.devicePromptDefault',
      'Click "Read Device Clipboard" to inspect your currently copied clipboard item.'
    )
  );
  readonly deviceCandidates = signal<DeviceClipboardCandidate[]>([]);
  readonly isImportingDevice = signal<boolean>(false);
  readonly deviceCapabilities = computed(() => this.deviceReader.getCapabilities());
  readonly selectedDeviceCandidates = computed(() =>
    this.deviceCandidates().filter((c) => c.supported && c.selected)
  );
  readonly failedDeviceCandidates = computed(() =>
    this.deviceCandidates().filter((c) => c.supported && c.importStatus === 'error')
  );

  // Tab B & C: Remote Search & Recent Clipboards
  readonly searchQuery = signal<string>('');
  readonly isSearching = signal<boolean>(false);
  readonly searchError = signal<string>('');
  readonly searchResults = signal<ClipboardSearchMetadata[]>([]);
  readonly recentRecords = signal<LocalClipboardRecord[]>([]);

  // Active remote source inspected ON DEMAND only
  readonly activeRemoteMeta = signal<ClipboardSearchMetadata | null>(null);
  readonly activeRemoteShare = signal<ClipboardShare | null>(null);
  readonly remotePinInput = signal<string>('');
  readonly remoteE2eeKeyInput = signal<string>('');
  readonly isLoadingRemote = signal<boolean>(false);
  readonly remoteLoadError = signal<string>('');
  readonly remoteCandidates = signal<RemoteImportCandidate[]>([]);
  readonly isImportingRemote = signal<boolean>(false);
  readonly remoteImportSummary = signal<string>('');

  readonly selectedRemoteCandidates = computed(() =>
    this.remoteCandidates().filter((c) => c.supported && c.selected)
  );
  readonly failedRemoteCandidates = computed(() =>
    this.remoteCandidates().filter((c) => c.status === 'failed')
  );

  // Export Mode state
  readonly exportDestination = signal<ClipboardExportDestination>('device_clipboard');
  readonly exportItems = signal<ClipboardExportableItem[]>([]);
  readonly isExporting = signal<boolean>(false);
  readonly exportSummaryMessage = signal<string>('');
  readonly exportError = signal<string>('');
  readonly exportProgressPercent = signal<number>(0);

  // Destination 3: Another Acklet clipboard
  readonly exportTargetMode = signal<'existing' | 'create'>('existing');
  readonly exportSearchQuery = signal<string>('');
  readonly isSearchingExportTarget = signal<boolean>(false);
  readonly exportTargetSearchResults = signal<ClipboardSearchMetadata[]>([]);
  readonly selectedExportTarget = signal<ClipboardSearchMetadata | null>(null);
  readonly exportTargetPin = signal<string>('');
  readonly exportNewCode = signal<string>('');
  readonly exportNewTitle = signal<string>('');
  readonly exportNewVisibility = signal<'PUBLIC_CODE' | 'PRIVATE'>('PUBLIC_CODE');
  readonly exportCreatedTargetCode = signal<string>('');

  readonly selectedExportItems = computed(() =>
    this.exportItems().filter((i) => i.selected)
  );
  readonly selectedExportBytes = computed(() =>
    this.selectedExportItems().reduce((sum, i) => sum + i.sizeBytes, 0)
  );
  readonly failedExportItems = computed(() =>
    this.exportItems().filter((i) => i.status === 'failed')
  );

  private pendingOpenSync = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen']) {
      if (this.isOpen) {
        this.onOpened();
      } else {
        this.closeDialogElement();
      }
    } else if (this.isOpen && (changes['items'] || changes['sharedText'])) {
      this.buildExportableItems(false);
    }
  }

  ngOnDestroy(): void {
    this.deviceReader.revokeCandidatePreviews(this.deviceCandidates());
  }

  private onOpened(): void {
    this.isClosing.set(false);
    this.mode.set(this.initialMode || 'import');
    this.importTab.set(this.initialImportTab || 'device');
    this.textConflictPolicy.set(this.hasExistingText() ? 'SKIP' : 'REPLACE');
    this.fileConflictPolicy.set('SKIP');
    this.confirmReplaceOverwrite.set(false);
    this.refreshRecentRecordsStatic();
    this.buildExportableItems(true);
    this.exportSummaryMessage.set('');
    this.exportError.set('');
    this.remoteImportSummary.set('');

    if (this.preselectedExportIds.length > 0 && this.initialMode === 'export') {
      if (this.selectedExportItems().length === 1 && this.selectedExportItems()[0].compatibleWithDeviceClipboard) {
        this.exportDestination.set('device_clipboard');
      } else if (this.selectedExportItems().length > 1) {
        this.exportDestination.set('device_download');
      }
    }

    setTimeout(() => {
      this.openDialogElement();
      if (this.mode() === 'import' && this.importTab() === 'device' && this.autoReadDeviceOnOpen) {
        void this.readDeviceClipboard();
      }
    }, 0);
  }

  private openDialogElement(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog) {
      if (!this.pendingOpenSync) {
        this.pendingOpenSync = true;
        requestAnimationFrame(() => {
          this.pendingOpenSync = false;
          if (this.isOpen && this.dialogRef?.nativeElement && !this.dialogRef.nativeElement.open) {
            this.dialogRef.nativeElement.showModal();
          }
        });
      }
      return;
    }
    if (!dialog.open) {
      dialog.showModal();
    }
  }

  private closeDialogElement(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (dialog && dialog.open) {
      dialog.close();
    }
    this.deviceReader.revokeCandidatePreviews(this.deviceCandidates());
  }

  onDialogCancel(event: Event): void {
    event.preventDefault();
    this.requestClose();
  }

  onBackdropClick(event: MouseEvent): void {
    const dialog = this.dialogRef?.nativeElement;
    if (event.target === dialog) {
      this.requestClose();
    }
  }

  requestClose(): void {
    if (this.isImportingDevice() || this.isImportingRemote() || this.isExporting()) {
      this.statusToast.emit({
        title: this.t('clipboard.manager.transferInProgressTitle', 'Transfer in progress'),
        subtitle: this.t('clipboard.manager.transferInProgressSubtitle', 'Please wait for the active item to finish.'),
        kind: 'info'
      });
      return;
    }
    this.isClosing.set(true);
    const dialog = this.dialogRef?.nativeElement;
    const finish = () => {
      this.isClosing.set(false);
      this.closeDialogElement();
      this.closeModal.emit();
    };
    if (dialog && typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTimeout(finish, 150);
    } else {
      finish();
    }
  }

  setMode(nextMode: ClipboardManagerMode): void {
    this.mode.set(nextMode);
    if (nextMode === 'export') {
      this.buildExportableItems(false);
    } else {
      this.refreshRecentRecordsStatic();
    }
  }

  setImportTab(tab: ClipboardImportSourceTab): void {
    this.importTab.set(tab);
    if (tab === 'recent') {
      // Strictly static list: zero network prefetching or automatic synchronization
      this.refreshRecentRecordsStatic();
    }
  }

  hasExistingText(): boolean {
    return (this.sharedText || '').trim().length > 0;
  }

  // =========================================================================
  // SOURCE A: DEVICE CLIPBOARD (Explicit Interaction Only)
  // =========================================================================

  async readDeviceClipboard(): Promise<void> {
    if (this.deviceStatus() === 'reading') return;
    this.deviceReader.revokeCandidatePreviews(this.deviceCandidates());
    this.deviceStatus.set('reading');
    this.deviceMessage.set(
      this.t('clipboard.manager.readingDevice', 'Reading current item from your device clipboard...')
    );

    const existingFiles = this.items.filter((i) => i.itemType !== 'TEXT');
    const result = await this.deviceReader.readDeviceClipboard({
      existingText: this.sharedText,
      existingFiles
    });

    this.deviceStatus.set(result.status);
    this.deviceMessage.set(result.message);
    this.deviceCandidates.set(result.candidates);
  }

  toggleDeviceCandidate(id: string): void {
    this.deviceCandidates.update((list) =>
      list.map((c) => (c.id === id && c.supported ? { ...c, selected: !c.selected } : c))
    );
  }

  selectAllSupportedDevice(select: boolean): void {
    this.deviceCandidates.update((list) =>
      list.map((c) => (c.supported ? { ...c, selected: select } : c))
    );
  }

  async importSelectedDeviceCandidates(retryOnly = false): Promise<void> {
    if (this.isImportingDevice() || !this.importDeviceCandidateHandler) return;
    const targets = this.deviceCandidates().filter((c) =>
      retryOnly ? c.supported && c.importStatus === 'error' : c.supported && c.selected
    );
    if (targets.length === 0) return;

    const policy = this.hasExistingText() ? this.textConflictPolicy() : 'REPLACE';
    if (
      policy === 'REPLACE' &&
      this.hasExistingText() &&
      targets.some((t) => t.kind === 'text' || t.kind === 'link') &&
      !this.confirmReplaceOverwrite()
    ) {
      this.deviceMessage.set(
        this.t(
          'clipboard.manager.confirmReplaceBeforeImport',
          'Please confirm replacing your existing clipboard text before importing.'
        )
      );
      return;
    }

    this.isImportingDevice.set(true);
    let succeeded = 0;
    let skipped = 0;
    let failed = 0;

    for (const candidate of targets) {
      this.patchDeviceCandidate(candidate.id, {
        importStatus: 'importing',
        importProgress: 20,
        importMessage: this.t('clipboard.manager.validatingUploading', 'Validating & uploading...')
      });

      try {
        // Re-check integrity for file candidates
        if (candidate.file && candidate.file.size > CLIPBOARD_CONFIG.maxFileSizeBytes) {
          throw new Error(this.t('clipboard.manager.fileExceedsLimit', 'File exceeds the 200 MB size limit.'));
        }

        const res = await this.importDeviceCandidateHandler(candidate, policy);
        this.patchDeviceCandidate(candidate.id, {
          importStatus: res.status,
          importProgress: 100,
          importMessage: res.message
        });
        if (res.status === 'done') succeeded++;
        else if (res.status === 'skipped') skipped++;
        else failed++;
      } catch (err: unknown) {
        failed++;
        this.patchDeviceCandidate(candidate.id, {
          importStatus: 'error',
          importProgress: 0,
          importMessage: this.extractSafeErrorMessage(
            err,
            this.t('clipboard.manager.importFailedRetry', 'Import failed; retry when ready.')
          )
        });
      }
    }

    this.isImportingDevice.set(false);
    this.confirmReplaceOverwrite.set(false);
    const baseImported = this.plural(
      succeeded,
      'clipboard.manager.importedCountPlural',
      'Imported {{count}} item',
      'Imported {{count}} items'
    );
    const skippedPart = skipped ? this.t('clipboard.manager.skippedPart', ', skipped {{count}}', { count: skipped }) : '';
    const failedPart = failed
      ? this.t('clipboard.manager.failedPartRetry', ', failed {{count}} (you can retry failed items)', { count: failed })
      : '.';
    this.deviceMessage.set(`${baseImported}${skippedPart}${failedPart}`);
    this.statusToast.emit({
      title: failed > 0
        ? this.t('clipboard.manager.partialImportTitle', 'Partial clipboard import')
        : this.t('clipboard.manager.deviceImportedTitle', 'Device clipboard imported'),
      subtitle: this.deviceMessage(),
      kind: failed > 0 ? 'warning' : 'success'
    });
  }

  private patchDeviceCandidate(id: string, patch: Partial<DeviceClipboardCandidate>): void {
    this.deviceCandidates.update((list) =>
      list.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  }

  // =========================================================================
  // SOURCE B & C: SEARCH CLIPBOARD & STATIC RECENT CLIPBOARDS
  // =========================================================================

  async refreshRecentRecordsStatic(): Promise<void> {
    const cleanActive = (this.activeCode || '').trim().toLowerCase();
    try {
      const records = await this.historyService.getRecentRecords();
      const list = (records || []).filter((r) => (r.code || '').trim().toLowerCase() !== cleanActive);
      this.recentRecords.set(list);
    } catch {
      this.recentRecords.set([]);
    }
  }

  async removeRecentRecord(code: string, event?: Event): Promise<void> {
    event?.stopPropagation();
    await this.historyService.deleteRecord(code);
    await this.refreshRecentRecordsStatic();
  }

  async searchAnotherClipboard(): Promise<void> {
    const query = this.searchQuery().trim();
    this.searchError.set('');
    this.remoteLoadError.set('');
    this.activeRemoteShare.set(null);
    this.remoteCandidates.set([]);

    if (!query) {
      this.searchResults.set([]);
      this.activeRemoteMeta.set(null);
      return;
    }

    if (query.toLowerCase() === (this.activeCode || '').trim().toLowerCase()) {
      this.searchError.set(
        this.t(
          'clipboard.manager.sameSourceTargetError',
          'That is the currently open clipboard. Enter a different clipboard ID to import from.'
        )
      );
      return;
    }

    this.isSearching.set(true);
    try {
      const results = await firstValueFrom(
        this.clipboardApi.searchClipboards(query, this.ownerToken || undefined).pipe(timeout(12000))
      );
      this.searchResults.set(results);
      if (results.length === 1) {
        this.activeRemoteMeta.set(results[0]);
      } else {
        this.activeRemoteMeta.set(null);
      }
      if (results.length === 0) {
        this.searchError.set(
          this.t('clipboard.manager.noSearchMetadata', 'No clipboard metadata found for "{{query}}".', { query })
        );
      }
    } catch (err: unknown) {
      this.searchError.set(
        this.mapApiError(err, this.t('clipboard.manager.searchFailed', 'Could not search clipboards right now.'))
      );
      this.searchResults.set([]);
    } finally {
      this.isSearching.set(false);
    }
  }

  selectSearchMetadataOnly(meta: ClipboardSearchMetadata): void {
    this.activeRemoteMeta.set(meta);
    this.activeRemoteShare.set(null);
    this.remoteCandidates.set([]);
    this.remoteLoadError.set('');
    this.remoteImportSummary.set('');
    this.remotePinInput.set('');
  }

  /**
   * Explicitly triggered only when a user clicks a Recent ID or clicks "Load Contents" on a searched clipboard.
   */
  async onClickRecentClipboard(record: LocalClipboardRecord): Promise<void> {
    this.isLoadingRemote.set(true);
    this.remoteLoadError.set('');
    this.remoteImportSummary.set('');
    this.activeRemoteShare.set(null);
    this.remoteCandidates.set([]);
    this.remoteE2eeKeyInput.set(record.encryptionKey || '');

    try {
      const meta = await firstValueFrom(
        this.clipboardApi.getShareMetadata(record.code, undefined, record.ownerToken || this.ownerToken || undefined)
          .pipe(timeout(12000))
      );
      this.activeRemoteMeta.set(meta);
      if (meta.status === 'ACTIVE') {
        await this.loadRemoteClipboardContents(meta, record.ownerToken);
      } else {
        this.remoteLoadError.set(this.describeMetadataBlockReason(meta));
      }
    } catch (err: unknown) {
      this.remoteLoadError.set(
        this.mapApiError(
          err,
          this.t('clipboard.manager.checkClipboardFailed', 'Failed to check clipboard "{{code}}".', { code: record.code })
        )
      );
    } finally {
      this.isLoadingRemote.set(false);
    }
  }

  async loadRemoteClipboardContents(metaOverride?: ClipboardSearchMetadata, customOwnerToken?: string): Promise<void> {
    const meta = metaOverride || this.activeRemoteMeta();
    if (!meta) return;

    const pin = this.remotePinInput().trim() || undefined;
    const ownerTok = customOwnerToken || this.findSavedOwnerToken(meta.code) || this.ownerToken || undefined;

    if (meta.status === 'EXPIRED' || meta.status === 'NOT_FOUND' || meta.status === 'UNAUTHORIZED' || meta.status === 'DISCONNECTED') {
      this.remoteLoadError.set(this.describeMetadataBlockReason(meta));
      return;
    }

    if (meta.status === 'PIN_REQUIRED' && !pin) {
      this.remoteLoadError.set(
        this.t('clipboard.manager.pinProtectedInspect', 'This clipboard is protected with a PIN. Enter the PIN to inspect its contents.')
      );
      return;
    }

    this.isLoadingRemote.set(true);
    this.remoteLoadError.set('');
    this.remoteImportSummary.set('');

    try {
      const share = await firstValueFrom(
        this.clipboardApi.getShare(meta.code, pin, ownerTok, false).pipe(timeout(15000))
      );
      this.activeRemoteShare.set(share);
      const updatedMeta: ClipboardSearchMetadata = {
        ...meta,
        status: 'ACTIVE',
        itemCount: share.items.length,
        textCount: share.textCount,
        imageCount: share.imageCount,
        fileCount: share.fileCount,
        totalSizeBytes: share.totalSizeBytes
      };
      this.activeRemoteMeta.set(updatedMeta);
      await this.buildRemoteCandidates(share);
    } catch (err: unknown) {
      this.remoteLoadError.set(
        this.mapApiError(
          err,
          this.t('clipboard.manager.loadContentsFailed', 'Could not load contents for "{{code}}".', { code: meta.code })
        )
      );
    } finally {
      this.isLoadingRemote.set(false);
    }
  }

  private async buildRemoteCandidates(share: ClipboardShare): Promise<void> {
    const existingFiles = this.items.filter((i) => i.itemType !== 'TEXT');
    const sourceKey =
      this.remoteE2eeKeyInput().trim() ||
      (await ClipboardCrypto.deriveKeyFromCode(share.code));
    const list: RemoteImportCandidate[] = [];

    for (const item of share.items) {
      if (item.itemType === 'TEXT' || item.itemType === 'LINK') {
        const raw = item.textContent || '';
        if (raw.includes('__acklet_redirect__')) continue;

        let decryptedPreview = raw;
        let decryptFailed = false;
        if (item.isEncrypted && raw) {
          try {
            decryptedPreview = await ClipboardCrypto.decryptText(raw, sourceKey);
          } catch {
            decryptFailed = true;
            decryptedPreview = '';
          }
        }

        const tooLarge = (decryptedPreview || raw).length > CLIPBOARD_CONFIG.maxTextSizeBytes;
        const dup =
          !decryptFailed &&
          this.hasExistingText() &&
          decryptedPreview.trim() === (this.sharedText || '').trim()
            ? this.t('clipboard.device.duplicateText', 'Identical text is already in this clipboard.')
            : undefined;

        list.push({
          id: item.id,
          item,
          kind: this.deviceReader.detectUrls(decryptedPreview).length > 0 && decryptedPreview.trim().split(/\s+/).length === 1 ? 'link' : 'text',
          name: this.t('clipboard.manager.textNoteName', 'Clipboard Text Note'),
          mimeType: 'text/plain',
          sizeBytes: item.sizeBytes || TEXT_ENCODER.encode(decryptedPreview).length,
          supported: !tooLarge && !decryptFailed,
          unsupportedReason: decryptFailed
            ? this.t(
                'clipboard.manager.wrongPassphrase',
                'Encrypted with a different passphrase. Enter the E2EE key above and reload.'
              )
            : tooLarge
              ? this.t('clipboard.manager.textExceeds50Mb', 'Text exceeds the 50 MB limit.')
              : undefined,
          duplicateReason: dup,
          decryptedPreviewText: decryptedPreview,
          selected: !tooLarge && !decryptFailed && !dup,
          status: 'idle'
        });
        continue;
      }

      const fileName = item.originalName || `item-${item.id}`;
      const ext = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() || '' : '';
      const dangerous = ['exe', 'bat', 'cmd', 'sh', 'com', 'msi', 'dll', 'vbs', 'ps1', 'scr', 'jar', 'app'].includes(ext);
      const tooLarge = item.sizeBytes > CLIPBOARD_CONFIG.maxFileSizeBytes;
      const dup = existingFiles.find(
        (f) =>
          (f.originalName || '').toLowerCase() === fileName.toLowerCase() ||
          (item.contentHash && f.contentHash && item.contentHash === f.contentHash)
      )
        ? this.t('clipboard.manager.matchesExistingFile', 'Matches existing file "{{name}}".', { name: fileName })
        : undefined;

      list.push({
        id: item.id,
        item,
        kind: item.itemType === 'IMAGE' ? 'image' : 'file',
        name: fileName,
        mimeType: item.detectedMime || 'application/octet-stream',
        sizeBytes: item.sizeBytes || 0,
        supported: !dangerous && !tooLarge,
        unsupportedReason: dangerous
          ? this.t('clipboard.manager.executableBlocked', 'Executable extension ".{{ext}}" is blocked.', { ext })
          : tooLarge
            ? this.t('clipboard.manager.fileExceeds200Mb', 'File exceeds the 200 MB limit.')
            : undefined,
        duplicateReason: dup,
        selected: !dangerous && !tooLarge && !dup,
        status: 'idle'
      });
    }

    this.remoteCandidates.set(list);
  }

  toggleRemoteCandidate(id: string): void {
    this.remoteCandidates.update((list) =>
      list.map((c) => (c.id === id && c.supported ? { ...c, selected: !c.selected } : c))
    );
  }

  async importSelectedRemoteItems(retryOnly = false): Promise<void> {
    const share = this.activeRemoteShare();
    if (!share || this.isImportingRemote()) return;

    const selected = this.remoteCandidates().filter((c) =>
      retryOnly ? c.supported && c.status === 'failed' : c.supported && c.selected
    );
    if (selected.length === 0) return;

    const textPolicy = this.hasExistingText() ? this.textConflictPolicy() : 'REPLACE';
    if (
      textPolicy === 'REPLACE' &&
      this.hasExistingText() &&
      selected.some((c) => c.kind === 'text' || c.kind === 'link') &&
      !this.confirmReplaceOverwrite()
    ) {
      this.remoteLoadError.set(
        this.t(
          'clipboard.manager.confirmReplaceBeforeImportReplace',
          'Please confirm overwriting your existing text before importing with REPLACE.'
        )
      );
      return;
    }

    const totalIncomingBytes = selected.reduce((sum, s) => sum + s.sizeBytes, 0);
    if (totalIncomingBytes > this.remainingBytes) {
      this.remoteLoadError.set(
        this.t(
          'clipboard.manager.exceedsRemainingQuota',
          'Selected items exceed your remaining {{mb}} MB clipboard quota.',
          { mb: Math.max(0, Math.floor(this.remainingBytes / (1024 * 1024))) }
        )
      );
      return;
    }

    const clientE2eeTextCandidates = selected.filter(
      (c) => (c.kind === 'text' || c.kind === 'link') && (this.e2eeEnabled || c.item.isEncrypted)
    );
    const serverTransferCandidates = selected.filter((c) => !clientE2eeTextCandidates.includes(c));

    this.isImportingRemote.set(true);
    this.remoteLoadError.set('');

    let totalOk = 0;
    let totalSkip = 0;
    let totalFail = 0;

    if (serverTransferCandidates.length > 0) {
      for (const s of serverTransferCandidates) {
        this.patchRemoteCandidate(s.id, {
          status: 'importing',
          message: this.t('clipboard.manager.transferringCas', 'Transferring via CAS...')
        });
      }
      try {
        const req: ClipboardTransferRequest = {
          sourceCode: share.code,
          sourcePin: this.remotePinInput().trim() || undefined,
          targetCode: this.activeCode,
          targetPin: this.activePin || undefined,
          itemIds: serverTransferCandidates.map((s) => s.id),
          textConflictMode: textPolicy,
          fileConflictMode: this.fileConflictPolicy()
        };
        const sourceOwnerTok = this.findSavedOwnerToken(share.code) || this.ownerToken || undefined;
        const resp = await firstValueFrom(
          this.clipboardApi.importFromClipboard(this.activeCode, req, sourceOwnerTok, this.ownerToken || undefined)
            .pipe(timeout(30000))
        );
        for (const r of resp.results) {
          const mappedStatus =
            r.status === 'IMPORTED' || r.status === 'EXPORTED'
              ? 'imported'
              : r.status === 'SKIPPED_DUPLICATE' || r.status === 'CONFLICT'
                ? 'skipped'
                : 'failed';
          this.patchRemoteCandidate(r.sourceItemId, {
            status: mappedStatus,
            message: r.message
          });
        }
        totalOk += resp.succeededCount;
        totalSkip += resp.skippedCount;
        totalFail += resp.failedCount;
        this.remoteTransferCompleted.emit(resp);
      } catch (err: unknown) {
        const msg = this.mapApiError(
          err,
          this.t('clipboard.manager.remoteTransferFailed', 'Remote transfer failed. You can retry failed items.')
        );
        for (const s of serverTransferCandidates) {
          this.patchRemoteCandidate(s.id, { status: 'failed', message: msg });
        }
        totalFail += serverTransferCandidates.length;
        this.remoteLoadError.set(msg);
      }
    }

    for (const candidate of clientE2eeTextCandidates) {
      if (!this.importRemoteCandidateHandler) break;
      this.patchRemoteCandidate(candidate.id, {
        status: 'importing',
        message: this.t('clipboard.manager.reEncryptingText', 'Re-encrypting text...')
      });
      try {
        const res = await this.importRemoteCandidateHandler(
          candidate,
          { text: candidate.decryptedPreviewText ?? '' },
          textPolicy,
          this.fileConflictPolicy()
        );
        this.patchRemoteCandidate(candidate.id, {
          status: res.status === 'done' ? 'imported' : res.status === 'skipped' ? 'skipped' : 'failed',
          message: res.message
        });
        if (res.status === 'done') totalOk++;
        else if (res.status === 'skipped') totalSkip++;
        else totalFail++;
      } catch (err: unknown) {
        totalFail++;
        this.patchRemoteCandidate(candidate.id, {
          status: 'failed',
          message: this.mapApiError(err, this.t('clipboard.manager.decryptImportFailed', 'Failed to decrypt or import encrypted text.'))
        });
      }
    }

    this.isImportingRemote.set(false);
    this.confirmReplaceOverwrite.set(false);
    this.remoteImportSummary.set(
      this.t('clipboard.manager.remoteImportSummary', 'Imported {{ok}}, skipped {{skip}}, failed {{fail}}.', {
        ok: totalOk,
        skip: totalSkip,
        fail: totalFail
      })
    );
    this.statusToast.emit({
      title: totalFail > 0
        ? this.t('clipboard.manager.partialRemoteImportTitle', 'Partial remote import')
        : this.t('clipboard.manager.remoteImportCompleteTitle', 'Remote import complete'),
      subtitle: this.remoteImportSummary(),
      kind: totalFail > 0 ? 'warning' : 'success'
    });
  }

  private patchRemoteCandidate(id: string, patch: Partial<RemoteImportCandidate>): void {
    this.remoteCandidates.update((list) =>
      list.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  }

  // =========================================================================
  // EXPORT MODE (Device Clipboard | Download / ZIP | Another Clipboard)
  // =========================================================================

  buildExportableItems(applyPreselection: boolean): void {
    const out: ClipboardExportableItem[] = [];
    const textVal = (this.sharedText || '').trim();
    const textItem = this.items.find((i) => i.itemType === 'TEXT');
    const preIds = new Set(this.preselectedExportIds || []);

    if (textVal.length > 0 || textItem) {
      const textId = textItem?.id || '__active_text__';
      out.push({
        id: textId,
        kind: 'text',
        name: this.t('clipboard.manager.textContentName', 'Clipboard Text Content'),
        mimeType: 'text/plain',
        sizeBytes: TEXT_ENCODER.encode(this.sharedText || '').length,
        isEncrypted: Boolean(textItem?.isEncrypted || this.e2eeEnabled),
        textContent: this.sharedText || '',
        item: textItem,
        selected: applyPreselection
          ? (preIds.size > 0 ? preIds.has(textId) : true)
          : this.wasExportItemSelected(textId, true),
        compatibleWithDeviceClipboard: true,
        status: 'idle'
      });
    }

    for (const item of this.items) {
      if (item.itemType === 'TEXT') continue;
      const isImage = item.itemType === 'IMAGE' || (item.detectedMime || '').startsWith('image/');
      out.push({
        id: item.id,
        kind: isImage ? 'image' : 'file',
        name: item.originalName || `item-${item.id}`,
        mimeType: item.detectedMime || 'application/octet-stream',
        sizeBytes: item.sizeBytes || 0,
        isEncrypted: Boolean(item.isEncrypted),
        item,
        selected: applyPreselection
          ? (preIds.size > 0 ? preIds.has(item.id) : false)
          : this.wasExportItemSelected(item.id, false),
        compatibleWithDeviceClipboard: isImage,
        compatibilityNote: isImage
          ? undefined
          : this.t(
              'clipboard.manager.binaryExportNote',
              'Binary files cannot be placed directly on the OS clipboard; use Download or Send to Clipboard.'
            ),
        status: 'idle'
      });
    }

    this.exportItems.set(out);
  }

  private wasExportItemSelected(id: string, fallback: boolean): boolean {
    const existing = this.exportItems().find((i) => i.id === id);
    return existing ? existing.selected : fallback;
  }

  toggleExportItem(id: string): void {
    this.exportItems.update((list) =>
      list.map((i) => (i.id === id ? { ...i, selected: !i.selected } : i))
    );
  }

  selectAllExportItems(select: boolean): void {
    this.exportItems.update((list) => list.map((i) => ({ ...i, selected: select })));
  }

  setExportDestination(dest: ClipboardExportDestination): void {
    this.exportDestination.set(dest);
    this.exportError.set('');
    this.exportSummaryMessage.set('');
    if (dest === 'remote_clipboard') {
      this.refreshRecentRecordsStatic();
    }
  }

  async searchExportDestination(): Promise<void> {
    const q = this.exportSearchQuery().trim();
    this.exportError.set('');
    if (!q) {
      this.exportTargetSearchResults.set([]);
      return;
    }
    if (q.toLowerCase() === (this.activeCode || '').trim().toLowerCase()) {
      this.exportError.set(this.t('clipboard.manager.sameExportTarget', 'Source and destination clipboard cannot be the same.'));
      return;
    }
    this.isSearchingExportTarget.set(true);
    try {
      const results = await firstValueFrom(
        this.clipboardApi.searchClipboards(q, this.ownerToken || undefined).pipe(timeout(12000))
      );
      this.exportTargetSearchResults.set(results);
      if (results.length === 1) {
        this.selectedExportTarget.set(results[0]);
      } else if (results.length === 0) {
        this.exportError.set(
          this.t(
            'clipboard.manager.noExportTargetFound',
            'No clipboard found matching "{{query}}". Switch to "Create New" to export into a brand-new code.',
            { query: q }
          )
        );
      }
    } catch (err: unknown) {
      this.exportError.set(
        this.mapApiError(err, this.t('clipboard.manager.lookupDestinationFailed', 'Failed to look up destination clipboard.'))
      );
    } finally {
      this.isSearchingExportTarget.set(false);
    }
  }

  async pickRecentExportTarget(record: LocalClipboardRecord): Promise<void> {
    this.exportError.set('');
    this.isSearchingExportTarget.set(true);
    try {
      const meta = await firstValueFrom(
        this.clipboardApi.getShareMetadata(record.code, undefined, record.ownerToken || this.ownerToken || undefined)
          .pipe(timeout(12000))
      );
      this.selectedExportTarget.set(meta);
    } catch (err: unknown) {
      this.exportError.set(
        this.mapApiError(
          err,
          this.t('clipboard.manager.verifyClipboardFailed', 'Failed to verify clipboard "{{code}}".', { code: record.code })
        )
      );
    } finally {
      this.isSearchingExportTarget.set(false);
    }
  }

  async executeExport(retryOnly = false): Promise<void> {
    if (this.isExporting()) return;
    const chosen = this.exportItems().filter((i) =>
      retryOnly ? i.status === 'failed' : i.selected
    );
    if (chosen.length === 0) {
      this.exportError.set(this.t('clipboard.manager.selectOneExport', 'Select at least one item to export.'));
      return;
    }

    this.exportError.set('');
    this.exportSummaryMessage.set('');
    const dest = this.exportDestination();

    if (dest === 'device_clipboard') {
      await this.exportToDeviceClipboard(chosen);
      return;
    }
    if (dest === 'device_download') {
      await this.exportToDeviceDownload(chosen);
      return;
    }
    await this.exportToRemoteClipboard(chosen);
  }

  private async exportToDeviceClipboard(chosen: ClipboardExportableItem[]): Promise<void> {
    if (chosen.length > 1) {
      this.exportError.set(
        this.t(
          'clipboard.manager.deviceClipboardSingleOnly',
          'Device clipboards accept one item at a time. Select a single text note or image, or use "Download to Device" for a ZIP archive.'
        )
      );
      return;
    }
    const target = chosen[0];
    if (!target.compatibleWithDeviceClipboard) {
      this.exportError.set(
        target.compatibilityNote ||
          this.t(
            'clipboard.manager.itemTypeNotWritableToDevice',
            'This item type cannot be written directly to the device clipboard.'
          )
      );
      return;
    }

    this.isExporting.set(true);
    this.exportProgressPercent.set(30);
    this.patchExportItem(target.id, {
      status: 'exporting',
      message: this.t('clipboard.manager.preparingPayload', 'Preparing clipboard payload...')
    });

    try {
      let blob: Blob | undefined;
      if (target.kind === 'image' && target.item && this.resolveExportBlobHandler) {
        const resolved = await this.resolveExportBlobHandler(target.item);
        if (!resolved) throw new Error(this.t('clipboard.manager.imageCouldNotLoad', 'Image could not be loaded.'));
        blob = resolved;
      }
      const res = await this.deviceReader.writeToDeviceClipboard(target, blob);
      this.exportProgressPercent.set(100);
      this.patchExportItem(target.id, {
        status: res.ok ? 'exported' : 'failed',
        message: res.message
      });
      if (res.ok) {
        this.exportSummaryMessage.set(res.message);
        this.statusToast.emit({
          title: this.t('clipboard.manager.copiedToDeviceTitle', 'Copied to device clipboard'),
          subtitle: res.message,
          kind: 'success'
        });
      } else {
        this.exportError.set(res.message);
      }
    } catch (err: unknown) {
      const msg = this.extractSafeErrorMessage(
        err,
        this.t('clipboard.manager.writeDeviceFailed', 'Failed to write to your device clipboard.')
      );
      this.patchExportItem(target.id, { status: 'failed', message: msg });
      this.exportError.set(msg);
    } finally {
      this.isExporting.set(false);
    }
  }

  private async exportToDeviceDownload(chosen: ClipboardExportableItem[]): Promise<void> {
    this.isExporting.set(true);
    this.exportProgressPercent.set(15);

    try {
      // Single text item -> download .txt cleanly
      if (chosen.length === 1 && chosen[0].kind === 'text') {
        const txt = chosen[0].textContent || '';
        const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
        this.triggerBrowserDownload(blob, `clipboard-${this.activeCode || 'export'}.txt`);
        this.patchExportItem(chosen[0].id, {
          status: 'exported',
          message: this.t('clipboard.manager.downloadedTextItem', 'Downloaded as text file')
        });
        this.exportProgressPercent.set(100);
        this.exportSummaryMessage.set(this.t('clipboard.manager.downloadedTextSummary', 'Downloaded clipboard text as .txt.'));
        return;
      }

      // Single file/image -> download directly (decrypted if E2EE)
      if (chosen.length === 1 && chosen[0].item && this.resolveExportBlobHandler) {
        const item = chosen[0];
        this.patchExportItem(item.id, {
          status: 'exporting',
          message: this.t('clipboard.manager.downloadingFile', 'Downloading file...')
        });
        const blob = await this.resolveExportBlobHandler(item.item!);
        if (!blob) throw new Error(this.t('clipboard.manager.fileContentDownloadFailed', 'File content could not be downloaded.'));
        this.triggerBrowserDownload(blob, item.name);
        this.patchExportItem(item.id, {
          status: 'exported',
          message: this.t('clipboard.manager.downloadedToDeviceStatus', 'Downloaded to device')
        });
        this.exportProgressPercent.set(100);
        this.exportSummaryMessage.set(
          this.t('clipboard.manager.downloadedNamedSummary', 'Downloaded "{{name}}" to your device.', { name: item.name })
        );
        return;
      }

      // Multiple items -> use server streaming /zip when plaintext, or client-side ZipBuilder when E2EE encrypted
      const hasEncrypted = chosen.some((c) => c.isEncrypted);
      const includeText = chosen.some((c) => c.kind === 'text');
      const fileItemIds = chosen.filter((c) => c.kind !== 'text' && c.item).map((c) => c.id);

      for (const c of chosen) {
        this.patchExportItem(c.id, {
          status: 'exporting',
          message: this.t('clipboard.manager.packagingArchive', 'Packaging archive...')
        });
      }

      if (!hasEncrypted) {
        const zipBlob = await firstValueFrom(
          this.clipboardApi.downloadZipBlob(
            this.activeCode,
            fileItemIds,
            includeText,
            this.activePin || undefined,
            this.ownerToken || undefined
          ).pipe(timeout(60000))
        );
        this.triggerBrowserDownload(zipBlob, `acklet-clipboard-${this.activeCode}.zip`);
        for (const c of chosen) {
          this.patchExportItem(c.id, {
            status: 'exported',
            message: this.t('clipboard.manager.includedInZip', 'Included in ZIP download')
          });
        }
        this.exportProgressPercent.set(100);
        this.exportSummaryMessage.set(
          this.plural(
            chosen.length,
            'clipboard.manager.downloadedZipPlural',
            'Downloaded ZIP archive with {{count}} item.',
            'Downloaded ZIP archive with {{count}} items.'
          )
        );
        return;
      }

      // Client-side decrypted ZIP fallback for E2EE rooms
      const zipEntries: { path: string; file: File | Blob }[] = [];
      let done = 0;
      for (const entry of chosen) {
        if (entry.kind === 'text') {
          zipEntries.push({
            path: `clipboard-${this.activeCode}-text.txt`,
            file: new Blob([entry.textContent || ''], { type: 'text/plain;charset=utf-8' })
          });
          this.patchExportItem(entry.id, {
            status: 'exported',
            message: this.t('clipboard.manager.decryptedPackaged', 'Decrypted & packaged')
          });
        } else if (entry.item && this.resolveExportBlobHandler) {
          const blob = await this.resolveExportBlobHandler(entry.item);
          if (!blob) throw new Error(this.t('clipboard.manager.decryptNamedFailed', 'Failed to decrypt "{{name}}".', { name: entry.name }));
          zipEntries.push({ path: entry.name, file: blob });
          this.patchExportItem(entry.id, {
            status: 'exported',
            message: this.t('clipboard.manager.decryptedPackaged', 'Decrypted & packaged')
          });
        }
        done++;
        this.exportProgressPercent.set(Math.round((done / chosen.length) * 90));
      }

      const zipFile = await ZipBuilder.createZipFile(`acklet-clipboard-${this.activeCode}-decrypted`, zipEntries);
      this.triggerBrowserDownload(zipFile, zipFile.name);
      this.exportProgressPercent.set(100);
      this.exportSummaryMessage.set(
        this.plural(
          chosen.length,
          'clipboard.manager.downloadedDecryptedZipPlural',
          'Downloaded decrypted ZIP with {{count}} item.',
          'Downloaded decrypted ZIP with {{count}} items.'
        )
      );
    } catch (err: unknown) {
      const msg = this.mapApiError(err, this.t('clipboard.manager.downloadFailedRetry', 'Download failed. You can retry failed items.'));
      this.exportError.set(msg);
      for (const c of chosen) {
        if (c.status !== 'exported') {
          this.patchExportItem(c.id, { status: 'failed', message: msg });
        }
      }
    } finally {
      this.isExporting.set(false);
    }
  }

  private async exportToRemoteClipboard(chosen: ClipboardExportableItem[]): Promise<void> {
    const isCreate = this.exportTargetMode() === 'create';
    const targetMeta = this.selectedExportTarget();
    const targetCode = isCreate ? this.exportNewCode().trim().toLowerCase() : (targetMeta?.code || '');

    if (!isCreate && !targetMeta) {
      this.exportError.set(this.t('clipboard.manager.selectDestinationFirst', 'Search and select a destination clipboard first.'));
      return;
    }

    if (!isCreate && targetMeta) {
      if (targetMeta.status === 'EXPIRED' || targetMeta.status === 'NOT_FOUND' || targetMeta.status === 'UNAUTHORIZED' || targetMeta.status === 'DISCONNECTED') {
        this.exportError.set(this.describeMetadataBlockReason(targetMeta));
        return;
      }
      if (targetMeta.status === 'PIN_REQUIRED' && !this.exportTargetPin().trim()) {
        this.exportError.set(this.t('clipboard.manager.enterDestinationPin', 'Enter the destination clipboard PIN to export into it.'));
        return;
      }
      if (this.selectedExportBytes() > targetMeta.remainingBytes) {
        this.exportError.set(
          this.t('clipboard.manager.exceedsDestQuota', 'Selected items exceed the destination clipboard remaining storage quota.')
        );
        return;
      }
    }

    const textPolicy = this.textConflictPolicy();
    if (
      !isCreate &&
      textPolicy === 'REPLACE' &&
      chosen.some((c) => c.kind === 'text') &&
      !this.confirmReplaceOverwrite()
    ) {
      this.exportError.set(
        this.t('clipboard.manager.confirmReplaceDestText', 'Please confirm replacing any existing text in the destination clipboard.')
      );
      return;
    }

    // Require real persisted item IDs
    const transferIds = chosen
      .filter((c) => c.item?.id && c.item.id !== '__active_text__')
      .map((c) => c.item!.id);

    if (transferIds.length === 0) {
      this.exportError.set(
        this.t('clipboard.manager.saveBeforeExporting', 'Save your current clipboard content first before exporting to another clipboard.')
      );
      return;
    }

    this.isExporting.set(true);
    this.exportProgressPercent.set(25);
    for (const c of chosen) {
      if (c.item?.id) {
        this.patchExportItem(c.id, {
          status: 'exporting',
          message: this.t('clipboard.manager.sendingToDest', 'Sending to destination clipboard...')
        });
      }
    }

    try {
      const req: ClipboardTransferRequest = {
        sourceCode: this.activeCode,
        sourcePin: this.activePin || undefined,
        targetCode: targetCode || undefined,
        targetPin: this.exportTargetPin().trim() || undefined,
        createTargetIfMissing: isCreate,
        targetTitle: isCreate ? this.exportNewTitle().trim() || undefined : undefined,
        targetVisibility: isCreate ? this.exportNewVisibility() : undefined,
        itemIds: transferIds,
        textConflictMode: textPolicy,
        fileConflictMode: this.fileConflictPolicy()
      };
      const targetOwnerTok = targetCode ? this.findSavedOwnerToken(targetCode) : undefined;
      const resp = await firstValueFrom(
        this.clipboardApi.exportToClipboard(this.activeCode, req, this.ownerToken || undefined, targetOwnerTok)
          .pipe(timeout(30000))
      );

      for (const r of resp.results) {
        this.patchExportItem(r.sourceItemId, {
          status:
            r.status === 'EXPORTED' || r.status === 'IMPORTED'
              ? 'exported'
              : r.status === 'SKIPPED_DUPLICATE' || r.status === 'CONFLICT'
                ? 'skipped'
                : 'failed',
          message: r.message
        });
      }

      if (resp.targetCreated && resp.targetCode) {
        this.exportCreatedTargetCode.set(resp.targetCode);
      }
      this.exportProgressPercent.set(100);
      this.confirmReplaceOverwrite.set(false);
      const upperTarget = resp.targetCode.toUpperCase();
      this.exportSummaryMessage.set(
        this.t(
          'clipboard.manager.remoteExportSummary',
          'Sent to clipboard #{{code}}: {{ok}} exported, {{skip}} skipped, {{fail}} failed.',
          { code: upperTarget, ok: resp.succeededCount, skip: resp.skippedCount, fail: resp.failedCount }
        )
      );
      this.statusToast.emit({
        title: resp.failedCount > 0
          ? this.t('clipboard.manager.partialExportTitle', 'Partial export completed')
          : this.t('clipboard.manager.exportedToTitle', 'Exported to #{{code}}', { code: upperTarget }),
        subtitle: this.exportSummaryMessage(),
        kind: resp.failedCount > 0 ? 'warning' : 'success'
      });
    } catch (err: unknown) {
      const msg = this.mapApiError(err, this.t('clipboard.manager.remoteExportFailed', 'Export to destination clipboard failed.'));
      this.exportError.set(msg);
      for (const c of chosen) {
        if (c.status !== 'exported') {
          this.patchExportItem(c.id, { status: 'failed', message: msg });
        }
      }
    } finally {
      this.isExporting.set(false);
    }
  }

  private patchExportItem(id: string, patch: Partial<ClipboardExportableItem>): void {
    this.exportItems.update((list) =>
      list.map((i) => (i.id === id ? { ...i, ...patch } : i))
    );
  }

  private triggerBrowserDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private findSavedOwnerToken(code: string): string | undefined {
    const clean = (code || '').trim().toLowerCase();
    return this.recentRecords().find((r) => (r.code || '').trim().toLowerCase() === clean)?.ownerToken;
  }

  describeMetadataBlockReason(meta: ClipboardSearchMetadata): string {
    switch (meta.status) {
      case 'EXPIRED':
        return this.t('clipboard.manager.metaExpired', 'This clipboard has expired and is no longer available.');
      case 'NOT_FOUND':
        return this.t('clipboard.manager.metaNotFound', 'This clipboard was deleted or does not exist.');
      case 'UNAUTHORIZED':
        return this.t(
          'clipboard.manager.metaUnauthorized',
          'This clipboard is private. Sign in with the owning Acklet account or provide an owner token.'
        );
      case 'DISCONNECTED':
        return this.t('clipboard.manager.metaDisconnected', 'This external clipboard connection is currently unavailable.');
      case 'PIN_REQUIRED':
        return this.t('clipboard.manager.metaPinRequired', 'Enter the clipboard PIN above to unlock and load its contents.');
      default:
        return '';
    }
  }

  private extractSafeErrorMessage(err: unknown, fallback: string): string {
    if (err instanceof Error && err.message && !err.message.includes('Http failure')) {
      return err.message;
    }
    return this.mapApiError(err, fallback);
  }

  private mapApiError(err: unknown, fallback: string): string {
    if (err && typeof err === 'object') {
      const anyErr = err as {
        status?: number;
        name?: string;
        error?: { message?: string };
        message?: string;
      };
      const serverMsg = anyErr.error?.message;
      if (anyErr.name === 'TimeoutError') {
        return this.t('clipboard.manager.errTimeout', 'The request timed out. Check your connection and retry.');
      }
      switch (anyErr.status) {
        case 0:
          return this.t(
            'clipboard.manager.errNetwork',
            'Network connection interrupted. Verify the server is reachable and retry.'
          );
        case 401:
          return serverMsg || this.t(
            'clipboard.manager.err401',
            'Session expired or invalid PIN. Re-authenticate or check the PIN.'
          );
        case 403:
          return serverMsg || this.t(
            'clipboard.manager.err403',
            'You do not have permission to access this private clipboard.'
          );
        case 404:
          return serverMsg || this.t('clipboard.manager.err404', 'Clipboard or item was deleted or does not exist.');
        case 409:
          return serverMsg || this.t('clipboard.manager.err409', 'Conflict detected. Existing data was preserved safely.');
        case 410:
          return serverMsg || this.t('clipboard.manager.err410', 'This clipboard has expired.');
        case 413:
          return serverMsg || this.t(
            'clipboard.manager.err413',
            'Transfer rejected because file size or 500 MB clipboard quota was exceeded.'
          );
        case 429:
          return this.t('clipboard.manager.err429', 'Too many requests in a short time. Please wait a few seconds and retry.');
        default:
          if (serverMsg) return serverMsg;
          if (anyErr.message && !anyErr.message.startsWith('Http failure')) return anyErr.message;
      }
    }
    return fallback;
  }
}
