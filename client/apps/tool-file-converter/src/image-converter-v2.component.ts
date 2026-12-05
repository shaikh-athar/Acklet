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
import { TsIconComponent, FileTransferService } from '@acklet/tool-shell';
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

@Component({
  selector: 'app-image-converter-v2',
  standalone: true,
  imports: [
    CommonModule,
    TsIconComponent,
    ConverterCardV2Component,
    ConverterPanelV2Component,
    ConverterCustomizeModalV2Component,
    PreviewModalComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-converter-v2.component.html',
  styleUrls: ['./image-converter-v2.component.css']
})
export class ImageConverterV2Component implements OnInit, OnDestroy {
  readonly state = inject(ConverterStateV2Service);
  private readonly fileTransfer = inject(FileTransferService, { optional: true });

  readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  // Hero headline rotation
  readonly heroRotatingWords = ['PNG to JPG', 'JPG to WebP', 'PNG to WebP', 'HEIC to JPG', 'AVIF to PNG', 'WebP to PNG'];
  readonly currentRotatingIndex = signal<number>(0);
  private rotatingInterval: any = null;

  // Popular chips
  readonly popularChips = POPULAR_CONVERTER_CHIPS;

  // Source menu dropdown state (Select files)
  readonly isSourceMenuOpen = signal<boolean>(false);
  private sourceMenuTimer: any = null;

  // Save-to dropdown menu in Output screen
  readonly isSaveToMenuOpen = signal<boolean>(false);

  // Cloud source brand logos
  readonly sourceIcons = SOURCE_ICONS;

  // Cloud source configured flags (default false per privacy standard)
  readonly isGoogleDriveConfigured = false;
  readonly isDropboxConfigured = false;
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

  readonly outputHeadline = computed<string>(() => 'Your images are converted.');

  readonly outputSummary = computed<string>(() => {
    const count = this.state.completedCount();
    return `${count} of ${count} images successfully converted.`;
  });

  ngOnInit(): void {
    if (typeof window !== 'undefined') {
      this.isTouchDevice.set('ontouchstart' in window || navigator.maxTouchPoints > 0);

      // Rotating headline timer
      this.rotatingInterval = setInterval(() => {
        this.currentRotatingIndex.update(idx => (idx + 1) % this.heroRotatingWords.length);
      }, 2500);

      // Check if files were transferred from another tool
      if (this.fileTransfer?.hasPendingTransfer()) {
        const transfer = this.fileTransfer.consumeTransfer();
        if (transfer && transfer.files && transfer.files.length > 0) {
          this.state.addFiles(transfer.files);
        }
      }
    }
  }

  ngOnDestroy(): void {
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
      this.isSourceMenuOpen.set(true);
    }, 120);
  }

  onSelectBtnMouseLeave(): void {
    if (this.isTouchDevice()) return;
    if (this.sourceMenuTimer) clearTimeout(this.sourceMenuTimer);
    this.sourceMenuTimer = setTimeout(() => {
      this.isSourceMenuOpen.set(false);
    }, 200);
  }

  toggleSourceMenu(): void {
    this.isSourceMenuOpen.update(v => !v);
  }

  closeSourceMenu(): void {
    this.isSourceMenuOpen.set(false);
  }

  async onSelectSource(source: 'device' | 'drive' | 'dropbox' | 'clipboard'): Promise<void> {
    this.closeSourceMenu();
    if (source === 'device') {
      this.openFilePicker();
    } else if (source === 'clipboard') {
      await this.pasteFromClipboard();
    }
    // drive and dropbox are not configured; remain safely inert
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
    this.isSaveToMenuOpen.update(v => !v);
  }

  closeSaveToMenu(): void {
    this.isSaveToMenuOpen.set(false);
  }

  onSaveToDestination(dest: 'device' | 'drive' | 'dropbox' | 'onedrive'): void {
    this.closeSaveToMenu();
    if (dest === 'device') {
      this.state.downloadAll();
    }
    // drive, dropbox, onedrive are not configured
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
