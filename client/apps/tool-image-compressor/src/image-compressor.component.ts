// apps/tool-image-compressor/src/image-compressor.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  computed,
  HostListener,
  viewChild,
  ElementRef,
  OnInit,
  AfterViewInit,
  OnDestroy,
  effect,
  ChangeDetectorRef,
  NgZone
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToolI18nService, ToastService, TsIconComponent, TsNextStepSuggestionsComponent, FileTransferService, CloudDropboxService, CloudGoogleDriveService, CloudClipboardService, FeedbackContextService, type SuggestionResultContext } from '@acklet/tool-shell';
import { ToolMappedIconComponent } from '@acklet/icons';
import { resolveActiveOperationFromLocation } from '@acklet/shared';
import { CompressorStateService } from './services/compressor-state.service';
import { UploadLandingComponent } from './components/upload-landing/upload-landing.component';
import { ImageCardComponent } from './components/image-card/image-card.component';
import { SettingsPanelComponent } from './components/settings-panel/settings-panel.component';
import { CustomizationModalComponent } from './components/customization-modal/customization-modal.component';
import { PreviewModalComponent } from './components/preview-modal/preview-modal.component';
import { SOURCE_ICONS } from './config/source-icons.config';
import { MetadataModalComponent } from './components/metadata-modal/metadata-modal.component';
import { ReportModalComponent } from './components/report-modal/report-modal.component';
import { ConfirmModalComponent } from './components/confirm-modal/confirm-modal.component';
import { FeedbackModalComponent } from './components/feedback-modal/feedback-modal.component';
import { resultStatus } from './services/result-status.util';
import { ProfileModalComponent } from './components/profile-modal/profile-modal.component';
import { DownloadReportModalComponent } from './components/download-report-modal/download-report-modal.component';
import { DropdownManagerService } from './services/dropdown-manager.service';
import {
  CompressionSettings,
  DeveloperPresetKey,
  IndividualCompressionOverrides
} from './models/compressor.models';
import { DEFAULT_COMPRESSION_SETTINGS } from './services/compressor-state.service';
import { COMPRESSOR_CONFIG } from './config/compressor.config';
import { copyBlobToClipboard } from './services/save-destination.util';
import { CompressorTelemetryService } from './services/compressor-telemetry.service';
import { formatLocalizedBytes, registerCompressorI18n, tc, tcPlural } from './services/compressor-i18n.util';

export type CompressorScreen = 'home' | 'working' | 'output';

@Component({
  selector: 'app-image-compressor-tool',
  standalone: true,
  imports: [
    CommonModule,
    TsIconComponent,
    ToolMappedIconComponent,
    UploadLandingComponent,
    ImageCardComponent,
    SettingsPanelComponent,
    CustomizationModalComponent,
    PreviewModalComponent,
    MetadataModalComponent,
    ReportModalComponent,
    ConfirmModalComponent,
    FeedbackModalComponent,
    ProfileModalComponent,
    DownloadReportModalComponent,
    TsNextStepSuggestionsComponent
  ],
  host: {
    '[class.has-images]': 'state.hasImages()',
    '[class.is-home-screen]': "currentScreen() === 'home'",
    '[class.is-working-screen]': "currentScreen() === 'working'",
    '[class.is-output-screen]': "currentScreen() === 'output'",
    '[style.--tool-accent]': '"#2563EB"',
    '[style.--tool-accent-soft]': '"rgba(37, 99, 235, 0.08)"',
    '[style.--tool-accent-contrast]': '"#FFFFFF"'
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-compressor.component.html',
  styleUrls: ['./image-compressor.component.css']
})
export class ImageCompressorComponent implements OnInit, AfterViewInit, OnDestroy {
  readonly state = inject(CompressorStateService);
  private readonly toastService = inject(ToastService, { optional: true });
  readonly dropdownManager = inject(DropdownManagerService);
  private readonly fileTransfer = inject(FileTransferService);
  private readonly telemetry = inject(CompressorTelemetryService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly ngZone = inject(NgZone);
  private readonly elementRef = inject(ElementRef);
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private readonly cloudClipboard = inject(CloudClipboardService, { optional: true });
  private readonly feedbackCtx = inject(FeedbackContextService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });

  t(key: string, params?: Record<string, string | number>): string {
    return tc(this.i18n, key, params);
  }

  tPlural(count: number, keyPrefix: string, params?: Record<string, string | number>): string {
    return tcPlural(this.i18n, count, keyPrefix, params);
  }

  readonly currentScreen = signal<CompressorScreen>('home');

  readonly workspaceFileInput = viewChild<ElementRef<HTMLInputElement>>('workspaceFileInput');
  readonly isDownloadSaveDropdownOpen = computed<boolean>(() => this.dropdownManager.isOpen('output-download-save-to'));
  readonly isMobileSettingsSheetOpen = signal<boolean>(false);
  readonly customizingItemId = signal<string | null>(null);
  readonly isHeaderScrolled = signal<boolean>(false);
  readonly isDownloadReportOpen = signal<boolean>(false);
  readonly isOutputCopiedToClipboard = signal<boolean>(false);
  readonly clipboardAlertMessage = signal<string>('');
  readonly hoveredWorkingSourceId = signal<string | null>(null);
  private copiedStateTimer: any = null;
  private scrollCleanups: (() => void)[] = [];

  get isGoogleDriveConfigured(): boolean {
    return Boolean(
      COMPRESSOR_CONFIG.cloudSources?.googleDrive?.apiKey && COMPRESSOR_CONFIG.cloudSources?.googleDrive?.clientId
    ) || Boolean(this.cloudGoogleDrive?.isConfigured());
  }
  get isDropboxConfigured(): boolean {
    return Boolean(COMPRESSOR_CONFIG.cloudSources?.dropbox?.appKey) || Boolean(this.cloudDropbox?.isConfigured());
  }
  readonly isOneDriveConfigured = Boolean(
    COMPRESSOR_CONFIG.cloudSources?.oneDrive?.clientId
  );

  readonly customizingItem = computed(() => {
    const id = this.customizingItemId();
    return id ? this.state.images().find(img => img.id === id) || null : null;
  });

  readonly readyCount = computed<number>(() => {
    return this.state.pendingImages().length;
  });

  constructor() {
    this.state.registerToastService(this.toastService);
    registerCompressorI18n(this.i18n);
    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending && pending.length > 0) {
        this.onFilesSelected(pending);
      }
    }, { allowSignalWrites: true });

    // Screen transition handler: ensure smooth scroll to top when changing screens without visible focus rings
    effect(() => {
      const scr = this.currentScreen();
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    });
  }

  ngOnInit(): void {
    const activeOp = resolveActiveOperationFromLocation();
    if (activeOp?.toolSlug === 'image-compressor') {
      this.applyOperationPrefill(activeOp.prefill);
    }

    if (typeof window !== 'undefined') {
      const saved = window.history.state?.ackletScreen as CompressorScreen | undefined;
      if (saved === 'output' && this.state.hasCompletedImages()) {
        this.currentScreen.set('output');
      } else if (saved === 'working' && this.state.hasImages()) {
        this.currentScreen.set('working');
      } else if (this.state.hasCompletedImages()) {
        this.currentScreen.set('output');
      } else if (this.state.hasImages()) {
        this.currentScreen.set('working');
      } else {
        this.currentScreen.set('home');
      }

      window.addEventListener('popstate', this.onPopState);
    }
  }

  ngAfterViewInit(): void {
    this.ngZone.runOutsideAngular(() => {
      const onScroll = () => {
        const sc = document.querySelector('.ts-main-scroll-container');
        const st = sc ? sc.scrollTop : (typeof window !== 'undefined' ? (window.scrollY || document.documentElement.scrollTop || 0) : 0);
        const scrolled = st > 12;
        if (this.isHeaderScrolled() !== scrolled) {
          this.ngZone.run(() => {
            this.isHeaderScrolled.set(scrolled);
            this.cdr.markForCheck();
          });
        }
      };

      const sc = document.querySelector('.ts-main-scroll-container');
      if (sc) {
        sc.addEventListener('scroll', onScroll, { passive: true });
        this.scrollCleanups.push(() => sc.removeEventListener('scroll', onScroll));
        onScroll();
      }

      if (typeof window !== 'undefined') {
        const winScroll = (e: Event) => {
          if (e.target === sc) return;
          onScroll();
        };
        window.addEventListener('scroll', winScroll, { passive: true });
        this.scrollCleanups.push(() => window.removeEventListener('scroll', winScroll));
      }
    });
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('popstate', this.onPopState);
    }
    if (this.copiedStateTimer) {
      clearTimeout(this.copiedStateTimer);
      this.copiedStateTimer = null;
    }
    this.scrollCleanups.forEach(fn => fn());
    this.scrollCleanups = [];
    if (this.state.isCompressingAny()) {
      this.state.cancelAll();
    }
  }



  private readonly onPopState = (event: PopStateEvent): void => {
    const target = event.state?.ackletScreen as CompressorScreen | undefined;
    if (target) {
      this.currentScreen.set(target);
    } else {
      if (this.currentScreen() === 'output') {
        this.requestStartOver();
      } else if (this.currentScreen() === 'working') {
        this.setScreen('home');
      }
    }
  };

  setScreen(nextScreen: CompressorScreen): void {
    if (this.currentScreen() === nextScreen) return;
    this.currentScreen.set(nextScreen);
    if (typeof window !== 'undefined') {
      window.history.pushState({ ackletScreen: nextScreen }, '', window.location.href);
    }
  }

  goToWorkingScreen(): void {
    this.setScreen('working');
  }

  confirmAndExecuteDownload(): void {
    this.isDownloadReportOpen.set(false);
    this.state.downloadAllCompletedZip();
  }

  confirmStartOver(): void {
    this.state.confirmModalAction();
    this.setScreen('home');
  }

  requestStartOver(): void {
    this.state.resetToNewSession();
    this.setScreen('home');
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }

  readonly sourceIcons = SOURCE_ICONS;
  readonly activeAddSourceMenu = computed<'header' | 'tile' | null>(() => {
    if (this.dropdownManager.isOpen('header-add-source')) return 'header';
    if (this.dropdownManager.isOpen('tile-add-source')) return 'tile';
    return null;
  });

  // Computed for backward compatibility
  readonly isAddImagesSourceMenuOpen = computed(() => this.activeAddSourceMenu() === 'header');

  readonly workingSourceOptions = computed(() => {
    this.i18n?.locale();
    return [
      {
        id: 'device',
        label: this.t('common.sources.thisDevice'),
        ariaLabel: this.t('common.sources.thisDeviceUploadAria'),
        tooltip: this.t('common.sources.thisDeviceTooltip'),
        icon: 'monitor-smartphone',
        isConfigured: true
      },
      {
        id: 'drive',
        label: this.t('common.sources.googleDrive'),
        ariaLabel: this.t('common.sources.googleDriveAddAria'),
        tooltip: this.t('common.sources.googleDrive'),
        logo: SOURCE_ICONS.googleDrive,
        icon: 'google-drive',
        isConfigured: Boolean(COMPRESSOR_CONFIG.cloudSources?.googleDrive?.apiKey && COMPRESSOR_CONFIG.cloudSources?.googleDrive?.clientId)
          || Boolean(this.cloudGoogleDrive?.isPickerConfigured())
      },
      {
        id: 'dropbox',
        label: this.t('common.sources.dropbox'),
        ariaLabel: this.t('common.sources.dropboxAddAria'),
        tooltip: this.t('common.sources.dropbox'),
        logo: SOURCE_ICONS.dropbox,
        icon: 'dropbox',
        isConfigured: this.isDropboxConfigured
      },
      {
        id: 'onedrive',
        label: this.t('common.sources.oneDrive'),
        ariaLabel: this.t('common.sources.oneDriveAddAria'),
        tooltip: this.t('common.sources.oneDrive'),
        logo: SOURCE_ICONS.oneDrive,
        icon: 'cloud',
        isConfigured: Boolean(COMPRESSOR_CONFIG.cloudSources?.oneDrive?.clientId)
      },
      {
        id: 'clipboard',
        label: this.t('common.sources.clipboard'),
        ariaLabel: this.t('common.sources.clipboardPasteAria'),
        tooltip: this.t('common.sources.clipboardPasteTooltip'),
        icon: 'clipboard-paste',
        isConfigured: true
      }
    ];
  });

  // Alias for backward compatibility
  get availableSources() {
    return this.workingSourceOptions();
  }

  toggleAddSourceMenu(target: 'header' | 'tile', event: Event): void {
    event.stopPropagation();
    const id = target === 'header' ? 'header-add-source' : 'tile-add-source';
    this.dropdownManager.toggle(id);
  }

  toggleAddImagesSourceMenu(event: Event): void {
    this.toggleAddSourceMenu('header', event);
  }

  closeAddSourceMenu(): void {
    this.dropdownManager.close('header-add-source');
    this.dropdownManager.close('tile-add-source');
  }

  closeAddImagesSourceMenu(): void {
    this.closeAddSourceMenu();
  }

  async onWorkingSourceClick(src: { id: string; label: string; icon: string; logo?: string; isConfigured: boolean }, event?: Event): Promise<void> {
    if (!src.isConfigured) {
      if (event) {
        event.stopPropagation();
        event.preventDefault();
      }
      return;
    }
    this.closeAddSourceMenu();
    if (src.id === 'device' || src.id === 'local') {
      this.openWorkspaceFilePicker();
    } else if (src.id === 'clipboard') {
      if (this.cloudClipboard) {
        const files = await this.cloudClipboard.openImportPicker({
          title: this.t('image-compressor.toast.importClipboardTitle'),
          acceptExtensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'heic', 'svg', 'gif', 'tiff', 'bmp'],
          multiple: true
        });
        if (files.length > 0) {
          await this.onFilesSelected(files);
        }
      } else {
        await this.handleWorkingClipboardPaste();
      }
    } else if ((src.id === 'dropbox' && this.cloudDropbox) || (src.id === 'drive' && this.cloudGoogleDrive)) {
      const opts = {
        title: src.id === 'drive'
          ? this.t('image-compressor.toast.importDriveTitle')
          : this.t('image-compressor.toast.importDropboxTitle'),
        acceptExtensions: ['png', 'jpg', 'jpeg', 'webp', 'avif', 'heic', 'svg', 'gif', 'tiff', 'bmp'],
        multiple: true
      };
      const files = src.id === 'drive'
        ? await this.cloudGoogleDrive!.openImportPicker(opts)
        : await this.cloudDropbox!.openImportPicker(opts);
      if (files.length > 0) {
        await this.onFilesSelected(files);
      }
    } else if (src.id === 'onedrive') {
      this.state.showToast('info', this.t('common.status.connectingTo', { provider: src.label }), 2500);
    }
  }

  async handleWorkingClipboardPaste(): Promise<void> {
    try {
      if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
        this.state.showToast('warning', this.t('image-compressor.toast.clipboardUnsupported'), 3000);
        return;
      }
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        for (const type of item.types) {
          if (type.startsWith('image/')) {
            const blob = await item.getType(type);
            const ext = type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
            files.push(new File([blob], `clipboard-${Date.now()}.${ext}`, { type }));
          }
        }
      }
      if (files.length > 0) {
        await this.state.addFiles(files);
      } else {
        this.state.showToast('info', this.t('image-compressor.toast.clipboardEmpty'), 3000);
      }
    } catch {
      this.state.showToast('info', this.t('image-compressor.toast.clipboardEmpty'), 3000);
    }
  }

  openWorkspaceFilePicker(): void {
    this.closeAddImagesSourceMenu();
    const input = this.workspaceFileInput()?.nativeElement;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  async onFilesSelected(files: FileList | File[]): Promise<void> {
    await this.state.addFiles(files);
    if (this.state.hasImages()) {
      this.setScreen('working');
    }
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (typeof prefill['developerPreset'] === 'string') {
      this.state.applyDeveloperPreset(prefill['developerPreset'] as DeveloperPresetKey);
    }

    const patch: Partial<CompressionSettings> = {};
    if (prefill['mode'] === 'custom' || prefill['mode'] === 'smart') {
      patch.mode = prefill['mode'];
    }
    if (typeof prefill['outputFormat'] === 'string') {
      patch.outputFormat = prefill['outputFormat'] as CompressionSettings['outputFormat'];
    }
    if (typeof prefill['quality'] === 'number') {
      patch.quality = prefill['quality'];
    }
    const targetSizeRaw = prefill['targetFileSize'] as
      | { enabled?: boolean; targetValue?: number; targetUnit?: 'KB' | 'MB'; minQuality?: number }
      | undefined;
    if (targetSizeRaw?.enabled && typeof targetSizeRaw.targetValue === 'number') {
      const unit = targetSizeRaw.targetUnit === 'MB' ? 'MB' : 'KB';
      const mult = unit === 'MB' ? 1024 * 1024 : 1024;
      patch.mode = 'custom';
      patch.targetFileSize = {
        enabled: true,
        targetValue: targetSizeRaw.targetValue,
        targetUnit: unit,
        targetBytes: Math.round(targetSizeRaw.targetValue * mult),
        minQuality: targetSizeRaw.minQuality ?? 25,
        userDefined: true,
        isDynamicDefault: false
      };
    }

    if (Object.keys(patch).length > 0) {
      this.state.updateGlobalSettings(patch);
    }
  }

  onExamplePresetSelected(presetKey: DeveloperPresetKey): void {
    if (presetKey) {
      this.state.applyDeveloperPreset(presetKey);
    }
  }

  async onCompressAll(): Promise<void> {
    await this.state.compressAll();
    this.setScreen('output');
    if (this.state.completedCount() > 0) {
      this.feedbackCtx?.triggerSuccessEvent('image_compress_success');
    }
  }

  async onCompressItem(id: string): Promise<void> {
    await this.state.compressItem(id);
    this.setScreen('output');
  }

  readonly reducedFilesStatus = computed(() => {
    const completed = this.state.completedImages();
    const pairs = completed.map(img => ({ img, status: resultStatus(img) }));
    const reduced = pairs.filter(p => p.status.reduced);
    const notReduced = pairs.filter(p => !p.status.reduced);

    let savedPercentage = 0;
    if (reduced.length > 0) {
      const origTotal = reduced.reduce((sum, p) => sum + p.img.originalSize, 0);
      const outTotal = reduced.reduce((sum, p) => sum + p.status.outputBytes, 0);
      if (origTotal > 0) {
        savedPercentage = Math.floor(((origTotal - outTotal) / origTotal) * 100);
      }
    }

    return {
      totalCount: completed.length,
      reducedCount: reduced.length,
      notReducedCount: notReduced.length,
      savedPercentage
    };
  });

  readonly outputGalleryImages = computed(() => {
    return this.state.images().filter(
      img => img.status === 'completed' || img.status === 'processing' || img.status === 'pending' || !!img.result
    );
  });

  readonly firstCompletedOutput = computed<{ blob: Blob; filename: string } | null>(() => {
    const first = this.state.images().find((img) => img.status === 'completed' && img.result?.outputBlob);
    if (!first?.result?.outputBlob) return null;
    return { blob: first.result.outputBlob, filename: first.file.name || 'compressed.jpg' };
  });

  readonly suggestionContext = computed<SuggestionResultContext | null>(() => {
    if (this.currentScreen() !== 'output') return null;
    const completed = this.state.images().filter((img) => img.status === 'completed' && img.result);
    if (completed.length === 0) return null;
    const totalBytes = completed.reduce((sum, img) => sum + (img.result?.compressedSize ?? 0), 0);
    return {
      sourceToolId: 'image-compressor',
      producedType: 'image',
      outputSizeBytes: totalBytes,
      completedIntent: 'compress',
    };
  });

  readonly outputHeadline = computed<string>(() => {
    this.i18n?.locale();
    const isProcessing = this.state.images().some(img => img.status === 'processing' || img.status === 'pending');
    if (isProcessing) {
      return this.t('image-compressor.output.headlineOptimizing');
    }
    const { reducedCount, savedPercentage } = this.reducedFilesStatus();
    if (reducedCount > 0) {
      return this.t('image-compressor.output.headlineSaved', { percent: savedPercentage });
    }
    return this.t('image-compressor.output.headlineReady');
  });

  readonly outputSummaryLine = computed<string>(() => {
    return '';
  });

  openCustomizationModal(id: string): void {
    this.state.prepareForCustomization(id);
    this.customizingItemId.set(id);
  }

  closeCustomizationModal(): void {
    this.customizingItemId.set(null);
  }

  onCustomizationApply(id: string, overrides: Partial<IndividualCompressionOverrides>): void {
    this.state.updateIndividualSettings(id, overrides);
    this.closeCustomizationModal();
  }

  onCustomizationCompress(id: string, overrides: Partial<IndividualCompressionOverrides>): void {
    this.state.updateIndividualSettings(id, overrides);
    this.closeCustomizationModal();
    this.state.compressItem(id);
  }

  onResetCustomization(id: string): void {
    this.state.resetIndividualSettings(id);
    this.closeCustomizationModal();
  }



  toggleDownloadSaveDropdown(event?: Event): void {
    if (event) event.stopPropagation();
    this.dropdownManager.toggle('output-download-save-to');
  }

  closeDownloadSaveDropdown(): void {
    this.dropdownManager.close('output-download-save-to');
  }

  onDownloadChevronKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.isDownloadSaveDropdownOpen()) {
        this.toggleDownloadSaveDropdown();
      }
      setTimeout(() => {
        const panel = document.getElementById('output-download-save-menu');
        const firstItem = panel?.querySelector<HTMLButtonElement>('.save-dropdown-item:not(.is-disabled)');
        firstItem?.focus();
      }, 10);
    }
  }

  onDownloadDropdownKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeDownloadSaveDropdown();
      const chevron = document.querySelector<HTMLButtonElement>('.btn-download-chevron');
      chevron?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const panel = document.getElementById('output-download-save-menu');
      if (!panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLButtonElement>('.save-dropdown-item'));
      const activeIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'ArrowDown') {
        const next = items[(activeIdx + 1) % items.length];
        next?.focus();
      } else {
        const prev = items[(activeIdx - 1 + items.length) % items.length];
        prev?.focus();
      }
    }
  }

  async onDownloadSaveItemClick(destination: 'device' | 'drive' | 'dropbox' | 'onedrive' | 'clipboard'): Promise<void> {
    if (destination === 'device') {
      this.closeDownloadSaveDropdown();
      this.downloadAllToDevice();
      return;
    }
    if (destination === 'drive') {
      if (!this.isGoogleDriveConfigured || !this.cloudGoogleDrive) {
        return; // Disabled: do nothing, dropdown stays open
      }
      this.closeDownloadSaveDropdown();
      const files = this.state.completedImages()
        .filter((img) => Boolean(img.result?.outputBlob))
        .map((img) => ({
          blob: img.result!.outputBlob!,
          fileName: img.result!.outputFilename || img.file.name
        }));
      if (files.length === 0) {
        this.state.showToast('info', this.t('image-compressor.output.noReadyToSave'), 2500);
        return;
      }
      await this.cloudGoogleDrive.openExportModal({
        title: this.t('image-compressor.output.exportDriveTitle'),
        files
      });
      return;
    }
    if (destination === 'dropbox') {
      if (!this.isDropboxConfigured || !this.cloudDropbox) {
        return; // Disabled: do nothing, dropdown stays open
      }
      this.closeDownloadSaveDropdown();
      const files = this.state.completedImages()
        .filter((img) => Boolean(img.result?.outputBlob))
        .map((img) => ({
          blob: img.result!.outputBlob!,
          fileName: img.result!.outputFilename || img.file.name
        }));
      if (files.length === 0) {
        this.state.showToast('info', this.t('image-compressor.output.noReadyToSave'), 2500);
        return;
      }
      await this.cloudDropbox.openExportModal({
        title: this.t('image-compressor.output.exportDropboxTitle'),
        files
      });
      return;
    }
    if (destination === 'onedrive') {
      if (!this.isOneDriveConfigured) {
        return; // Disabled: do nothing, dropdown stays open
      }
      this.closeDownloadSaveDropdown();
      this.state.showToast('info', this.t('common.status.connectingTo', { provider: this.t('common.sources.oneDrive') }), 2500);
      return;
    }
    if (destination === 'clipboard') {
      this.closeDownloadSaveDropdown();
      await this.copyOutputToClipboard();
      return;
    }
  }

  downloadAllToDevice(): void {
    if (this.state.completedCount() === 1) {
      const single = this.state.completedImages()[0];
      if (single) {
        this.state.downloadItemResult(single.id);
        this.feedbackCtx?.triggerSuccessEvent('image_download_success');
      }
    } else {
      this.state.downloadAllCompletedZip();
      this.feedbackCtx?.triggerSuccessEvent('image_download_success');
    }
  }

  async copyOutputToClipboard(): Promise<void> {
    const completed = this.state.completedImages();
    if (completed.length === 0) return;

    if (completed.length === 1) {
      const item = completed[0];
      const blob = item.result?.outputBlob;
      if (!blob) {
        this.showClipboardAlert(this.t('image-compressor.toast.browserCannotCopy'));
        return;
      }
      const res = await copyBlobToClipboard(blob, this.i18n);
      if (res.success) {
        this.isOutputCopiedToClipboard.set(true);
        this.state.showToast('success', this.t('image-compressor.toast.imageCopied'), 2500);
        setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
      } else {
        this.showClipboardAlert(res.message || this.t('image-compressor.toast.browserCannotCopy'));
      }
    } else {
      const zipBlob = await this.state.generateZipBlobOfCompleted();
      if (!zipBlob) {
        this.showClipboardAlert(this.t('image-compressor.toast.browserCannotCopy'));
        return;
      }
      const res = await copyBlobToClipboard(zipBlob, this.i18n);
      if (res.success) {
        this.isOutputCopiedToClipboard.set(true);
        this.state.showToast('success', this.t('image-compressor.toast.zipCopied'), 2500);
        setTimeout(() => this.isOutputCopiedToClipboard.set(false), 2000);
      } else {
        this.showClipboardAlert(res.message || this.t('image-compressor.toast.browserCannotCopy'));
      }
    }
  }

  private showClipboardAlert(msg: string): void {
    this.clipboardAlertMessage.set(msg);
    setTimeout(() => {
      this.clipboardAlertMessage.set('');
    }, 4000);
  }

  openMobileSettingsSheet(): void {
    this.isMobileSettingsSheetOpen.set(true);
  }

  closeMobileSettingsSheet(): void {
    this.isMobileSettingsSheetOpen.set(false);
  }

  onGlobalSettingsChanged(settings: Partial<CompressionSettings>): void {
    this.state.updateGlobalSettings(settings);
    this.state.showToast('info', this.t('image-compressor.toast.updatedGlobalSettings'), 1500);
  }

  onIndividualSettingsChanged(event: { id: string; settings: Partial<CompressionSettings> }): void {
    this.state.updateIndividualSettings(event.id, event.settings);
    this.state.showToast('info', this.t('image-compressor.toast.updatedImageSettings'), 1500);
  }

  onResetIndividualSettings(id: string): void {
    this.state.resetIndividualSettings(id);
  }

  onCloseIndividualSettings(): void {
    this.state.closeItemSettings();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.dropdownManager.closeAll();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.dropdownManager.closeAll();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.state.isCompressingAny()) {
      event.preventDefault();
      event.returnValue = this.t('image-compressor.toast.beforeUnloadWarning');
    }
  }

  @HostListener('drop', ['$event'])
  onPageDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.fileTransfer.consumePendingFiles();
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      this.onFilesSelected(event.dataTransfer.files);
    }
  }

  formatBytes(bytes: number): string {
    return formatLocalizedBytes(bytes, this.i18n);
  }
}
