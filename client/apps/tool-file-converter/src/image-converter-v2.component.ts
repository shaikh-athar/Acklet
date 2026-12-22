// apps/tool-file-converter/src/image-converter-v2.component.ts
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
  OnDestroy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { TsIconComponent, TsNextStepSuggestionsComponent, FileTransferService, CloudDropboxService, CloudGoogleDriveService, CloudClipboardService, ToolI18nService, createAnimatedDisclosure, type SuggestionResultContext } from '@acklet/tool-shell';
import { ToolMappedIconComponent } from '@acklet/icons';
import { resolveActiveOperationFromLocation } from '@acklet/shared';
import { registerConverterI18n, tfc, tfcArray, tfcPlural } from './services/converter-i18n.util';
import {
  ConverterStateV2Service,
  PopularConversionChip,
  POPULAR_CONVERTER_CHIPS,
  AVAILABLE_OUTPUT_FORMATS
} from './services/converter-state-v2.service';
import { ConverterCardV2Component } from './components/converter-card-v2/converter-card-v2.component';
import { ConverterPanelV2Component } from './components/converter-panel-v2/converter-panel-v2.component';
import { ConverterCustomizeModalV2Component } from './components/converter-customize-modal-v2/converter-customize-modal-v2.component';
import { PreviewModalComponent } from '../../tool-image-compressor/src/components/preview-modal/preview-modal.component';
import { SOURCE_ICONS } from '../../tool-image-compressor/src/config/source-icons.config';
import { ConversionJob } from './models/converter.models';
import { ImageItem } from '../../tool-image-compressor/src/models/compressor.models';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-image-converter-v2',
  standalone: true,
  imports: [
    CommonModule,
    TsIconComponent,
    ToolMappedIconComponent,
    ConverterCardV2Component,
    ConverterPanelV2Component,
    ConverterCustomizeModalV2Component,
    PreviewModalComponent,
    TsNextStepSuggestionsComponent, TranslocoPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-converter-v2.component.html',
  styleUrls: ['./image-converter-v2.component.css']
})
export class ImageConverterV2Component implements OnInit, OnDestroy {
  readonly state = inject(ConverterStateV2Service);
  readonly i18n = inject(ToolI18nService, { optional: true });
  private readonly fileTransfer = inject(FileTransferService, { optional: true });
  private readonly cloudDropbox = inject(CloudDropboxService, { optional: true });
  private readonly cloudGoogleDrive = inject(CloudGoogleDriveService, { optional: true });
  private readonly cloudClipboard = inject(CloudClipboardService, { optional: true });

  t(key: string, params?: Record<string, string | number>): string {
    return tfc(this.i18n, key, params);
  }

  tPlural(count: number, keyPrefix: string, params?: Record<string, string | number>): string {
    return tfcPlural(this.i18n, count, keyPrefix, params);
  }

  constructor() {
    registerConverterI18n(this.i18n);
  }

  readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly activeOperation = (() => {
    const op = resolveActiveOperationFromLocation();
    return op?.toolSlug === 'image-converter' ? op : null;
  })();

  readonly activeOperationTitle = computed<string>(() => {
    this.i18n?.locale();
    if (!this.activeOperation) return '';
    return this.i18n ? this.i18n.resolveOperationSeo(this.activeOperation).h1 : this.activeOperation.h1;
  });

  readonly suggestionContext = computed<SuggestionResultContext | null>(() => {
    if (this.state.currentScreen() !== 'output') return null;
    const completed = this.state.completedJobs();
    if (completed.length === 0) return null;
    const fmt = (completed[0].targetFormat?.format || this.state.targetFormat() || '').toLowerCase();
    const totalBytes = completed.reduce((sum, j) => sum + (j.resultSize ?? j.resultBlob?.size ?? 0), 0);
    return {
      sourceToolId: 'image-converter',
      producedType: fmt === 'pdf' ? 'pdf' : 'image',
      outputSizeBytes: totalBytes,
      outputFormat: fmt || null,
      completedIntent: 'convert',
    };
  });

  // Hero headline rotation
  readonly heroRotatingWords = computed<readonly string[]>(() => {
    this.i18n?.locale();
    const localized = tfcArray<string>(this.i18n, 'image-converter.v2.heroRotatingWords');
    return localized.length > 0
      ? localized
      : ['PNG to JPG', 'JPG to WebP', 'PNG to WebP', 'HEIC to JPG', 'AVIF to PNG', 'WebP to PNG'];
  });
  readonly currentRotatingIndex = signal<number>(0);
  private rotatingInterval: any = null;

  // Popular chips
  readonly popularChips = POPULAR_CONVERTER_CHIPS;

  chipLabel(chip: PopularConversionChip): string {
    return this.t(chip.labelKey);
  }

  // Source menu dropdown state (Select files)
  readonly sourceMenu = createAnimatedDisclosure(170);
  readonly isSourceMenuOpen = this.sourceMenu.open;
  readonly clipboardSourceHovered = signal<boolean>(false);
  private sourceMenuTimer: any = null;

  // Save-to dropdown menu in Output screen
  readonly saveToMenu = createAnimatedDisclosure(170);
  readonly isSaveToMenuOpen = this.saveToMenu.open;

  // Cloud source brand logos
  readonly sourceIcons = SOURCE_ICONS;

  // Cloud source configured flags
  get isGoogleDriveImportConfigured(): boolean {
    return Boolean(this.cloudGoogleDrive?.isPickerConfigured());
  }
  get isGoogleDriveConfigured(): boolean {
    return Boolean(this.cloudGoogleDrive?.isConfigured());
  }
  get isDropboxConfigured(): boolean {
    return Boolean(this.cloudDropbox?.isConfigured());
  }
  readonly isOneDriveConfigured = false;

  // Touch device detection
  readonly isTouchDevice = signal<boolean>(false);

  // Active modal state
  readonly activePreviewItem = computed<ImageItem | null>(() => {
    const id = this.state.activePreviewJobId();
    if (!id) return null;
    const job = this.state.jobs().find(j => j.id === id);
    if (!job) return null;
    return this.state.adaptJobToImageItem(job);
  });

  readonly customizingJob = computed<ConversionJob | null>(() => {
    const id = this.state.customizingJobId();
    if (!id) return null;
    return this.state.jobs().find(j => j.id === id) || null;
  });

  readonly outputHeadline = computed<string>(() => {
    this.i18n?.locale();
    return this.t('image-converter.v2.outputHeadline');
  });

  readonly outputSummary = computed<string>(() => {
    this.i18n?.locale();
    const count = this.state.completedCount();
    return this.t('image-converter.v2.outputSummary', { count });
  });

  ngOnInit(): void {
    if (this.activeOperation?.toolSlug === 'image-converter') {
      this.applyOperationPrefill(this.activeOperation.prefill);
    }

    if (typeof window !== 'undefined') {
      this.isTouchDevice.set('ontouchstart' in window || navigator.maxTouchPoints > 0);

      // Rotating headline timer (disabled on dedicated operation pages)
      if (!this.activeOperation) {
        this.rotatingInterval = setInterval(() => {
          const words = this.heroRotatingWords();
          this.currentRotatingIndex.update(idx => (idx + 1) % words.length);
        }, 2500);
      }

      // Check if files were transferred from another tool
      const pendingFiles = this.fileTransfer?.consumePendingFiles();
      if (pendingFiles && pendingFiles.length > 0) {
        this.state.addFiles(pendingFiles);
      }
    }
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (typeof prefill['targetFormat'] === 'string') {
      this.state.setTargetFormat(prefill['targetFormat'].toLowerCase());
    }
    if (typeof prefill['quality'] === 'number') {
      this.state.quality.set(prefill['quality']);
    }
  }

  ngOnDestroy(): void {
    this.sourceMenu.destroy();
    this.saveToMenu.destroy();
    if (this.rotatingInterval) {
      clearInterval(this.rotatingInterval);
      this.rotatingInterval = null;
    }
    if (this.sourceMenuTimer) {
      clearTimeout(this.sourceMenuTimer);
      this.sourceMenuTimer = null;
    }
  }

  // File Picker
  openFilePicker(): void {
    const input = this.fileInput()?.nativeElement;
    if (input) {
      input.value = '';
      input.click();
    }
  }

  onFilesSelected(event: Event): void {
    const target = event.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      this.state.addFiles(target.files);
    }
  }

  // Popular Preset Chip selection
  onSelectPopularChip(chip: PopularConversionChip): void {
    this.state.applyPopularPreset(chip);
    this.openFilePicker();
  }

  // Source Dropdown interactions with 120ms hover delay
  onSelectBtnMouseEnter(): void {
    if (this.isTouchDevice()) return;
    if (this.sourceMenuTimer) clearTimeout(this.sourceMenuTimer);
    this.sourceMenuTimer = setTimeout(() => {
      this.sourceMenu.show();
    }, 120);
  }

  onSelectBtnMouseLeave(): void {
    if (this.isTouchDevice()) return;
    if (this.sourceMenuTimer) clearTimeout(this.sourceMenuTimer);
    this.sourceMenuTimer = setTimeout(() => {
      this.sourceMenu.close();
    }, 200);
  }

  toggleSourceMenu(): void {
    this.sourceMenu.toggle();
  }

  closeSourceMenu(): void {
    this.sourceMenu.close();
  }

  async onSelectSource(source: 'device' | 'drive' | 'dropbox' | 'clipboard'): Promise<void> {
    this.closeSourceMenu();
    if (source === 'device') {
      this.openFilePicker();
    } else if (source === 'clipboard') {
      if (this.cloudClipboard) {
        const files = await this.cloudClipboard.openImportPicker({
          title: this.t('image-converter.hero.sources.importClipboardTitle'),
          acceptExtensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'heic', 'bmp', 'svg', 'tiff', 'ico'],
          multiple: true
        });
        if (files.length > 0) {
          this.state.addFiles(files);
        }
      } else {
        await this.pasteFromClipboard();
      }
    } else if (source === 'dropbox' && this.isDropboxConfigured && this.cloudDropbox) {
      const files = await this.cloudDropbox.openImportPicker({
        title: this.t('image-converter.hero.sources.importDropboxTitle'),
        acceptExtensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'heic', 'bmp', 'svg', 'tiff', 'ico'],
        multiple: true
      });
      if (files.length > 0) {
        this.state.addFiles(files);
      }
    } else if (source === 'drive' && this.cloudGoogleDrive?.isPickerConfigured()) {
      const files = await this.cloudGoogleDrive.openImportPicker({
        title: this.t('image-converter.hero.sources.importDriveTitle'),
        acceptExtensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'heic', 'bmp', 'svg', 'tiff', 'ico'],
        multiple: true
      });
      if (files.length > 0) {
        this.state.addFiles(files);
      }
    }
  }

  async pasteFromClipboard(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
      this.openFilePicker();
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        for (const type of item.types) {
          if (type.startsWith('image/')) {
            const blob = await item.getType(type);
            const ext = type.split('/')[1] || 'png';
            const file = new File([blob], `clipboard-${Date.now()}.${ext}`, { type });
            files.push(file);
          }
        }
      }
      if (files.length > 0) {
        this.state.addFiles(files);
      } else {
        this.openFilePicker();
      }
    } catch {
      this.openFilePicker();
    }
  }

  // Output Save-to Dropdown
  toggleSaveToMenu(): void {
    this.saveToMenu.toggle();
  }

  closeSaveToMenu(): void {
    this.saveToMenu.close();
  }

  async onSaveToDestination(dest: 'device' | 'drive' | 'dropbox' | 'onedrive'): Promise<void> {
    this.closeSaveToMenu();
    if (dest === 'device') {
      this.state.downloadAll();
      return;
    }
    if (dest === 'dropbox' || dest === 'drive') {
      const files = this.state.completedJobs()
        .filter((j): j is ConversionJob & { resultBlob: Blob } => Boolean(j.resultBlob))
        .map((j) => ({
          blob: j.resultBlob,
          fileName: j.resultFileName || j.file.name
        }));
      if (files.length === 0) return;
      if (dest === 'dropbox' && this.isDropboxConfigured && this.cloudDropbox) {
        await this.cloudDropbox.openExportModal({ title: this.t('image-converter.v2.exportDropboxTitle'), files });
      } else if (dest === 'drive' && this.isGoogleDriveConfigured && this.cloudGoogleDrive) {
        await this.cloudGoogleDrive.openExportModal({ title: this.t('image-converter.v2.exportDriveTitle'), files });
      }
    }
  }

  // Global drag and drop
  @HostListener('dragover', ['$event'])
  onDragOver(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
  }

  @HostListener('drop', ['$event'])
  onDrop(e: DragEvent): void {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      this.state.addFiles(e.dataTransfer.files);
    }
  }

  // Per-file customization
  openCustomize(jobId: string): void {
    this.state.customizingJobId.set(jobId);
  }

  closeCustomize(): void {
    this.state.customizingJobId.set(null);
  }

  onCustomSettingsApplied(data: { jobId: string; format: string; quality?: number }): void {
    const current = new Map(this.state.customJobSettings());
    current.set(data.jobId, { targetFormat: data.format, quality: data.quality });
    this.state.customJobSettings.set(current);
  }

  // Preview
  openPreview(jobId: string): void {
    this.state.activePreviewJobId.set(jobId);
  }

  closePreview(): void {
    this.state.activePreviewJobId.set(null);
  }
}
