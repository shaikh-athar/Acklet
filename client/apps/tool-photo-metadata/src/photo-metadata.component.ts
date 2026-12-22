// apps/tool-photo-metadata/src/photo-metadata.component.ts
import {
  Component,
  ChangeDetectionStrategy,
  inject,
  signal,
  viewChild,
  ElementRef,
  effect,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  TsIconComponent,
  ToolToastComponent,
  FileTransferService,
  CloudClipboardService,
} from '@acklet/tool-shell';
import { resolveActiveOperationFromLocation, tKey } from '@acklet/shared';
import { ACCEPTED_IMAGE_MIMES, FILE_PICKER_ACCEPT } from './engine/binary-reader.util';
import { PhotoMetadataStateService } from './services/photo-metadata-state.service';
import { MetadataUploadLandingComponent } from './components/upload-landing/metadata-upload-landing.component';
import { MetadataReviewComponent } from './components/metadata-review/metadata-review.component';
import { RemovalPanelComponent } from './components/removal-panel/removal-panel.component';
import { MetadataOutputComponent } from './components/metadata-output/metadata-output.component';
import { PopularMetadataTaskChip } from './config/hero-lines.config';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-photo-metadata-tool',
  standalone: true,
  imports: [
    CommonModule,
    TsIconComponent,
    ToolToastComponent,
    MetadataUploadLandingComponent,
    MetadataReviewComponent,
    RemovalPanelComponent,
    MetadataOutputComponent, TranslocoPipe,
  ],
  host: {
    '[class.has-items]': 'state.currentScreen() !== "landing"',
    '[class.is-landing]': 'state.currentScreen() === "landing"',
    '[class.is-input]': 'state.currentScreen() === "input"',
    '[class.is-output]': 'state.currentScreen() === "output"',
    '[style.--tool-accent]': '"var(--pm-accent-text, #1D4ED8)"',
    '[style.--tool-accent-soft]': '"rgba(37, 99, 235, 0.1)"',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './photo-metadata.component.html',
  styleUrls: ['./photo-metadata.component.css'],
})
export class PhotoMetadataComponent {
  readonly fileAccept = FILE_PICKER_ACCEPT;
  readonly state = inject(PhotoMetadataStateService);
  private readonly fileTransfer = inject(FileTransferService);
  private readonly cloudClipboard = inject(CloudClipboardService, { optional: true });

  readonly workspaceFileInput = viewChild<ElementRef<HTMLInputElement>>('workspaceFileInput');
  readonly isMobileSheetOpen = signal<boolean>(false);
  readonly isWorkspaceDragOver = signal<boolean>(false);

  constructor() {
    const activeOp = resolveActiveOperationFromLocation();
    if (activeOp?.toolSlug === 'photo-metadata') {
      this.applyOperationPrefill(activeOp.prefill);
    }

    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending && pending.length > 0) {
        void this.handleIncomingFiles(pending);
      }
    });
  }

  applyOperationPrefill(prefill: Record<string, unknown>): void {
    if (!prefill) return;
    if (prefill['mode'] === 'all' || prefill['mode'] === 'location-only') {
      this.state.setRemovalMode(prefill['mode']);
    }
    if (typeof prefill['keepColorProfileAndOrientation'] === 'boolean') {
      this.state.setKeepColorProfileAndOrientation(prefill['keepColorProfileAndOrientation']);
    }
    if (
      prefill['preferredTab'] === 'overview' ||
      prefill['preferredTab'] === 'raw'
    ) {
      this.state.preferredTab.set(prefill['preferredTab']);
    }
  }

  async handleIncomingFiles(files: File[]): Promise<void> {
    await this.state.addFiles(files);
  }

  onPopularTaskSelected(chip: PopularMetadataTaskChip): void {
    this.state.applyPopularTask(chip);
  }

  async onClipboardPasteRequested(): Promise<void> {
    if (this.cloudClipboard) {
      const files = await this.cloudClipboard.openImportPicker({
        title: 'Import photos from Clipboard',
        acceptExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'svg', 'tiff', 'tif', 'avif', 'heic', 'heif', 'ico'],
        multiple: true
      });
      if (files.length > 0) {
        await this.handleIncomingFiles(files);
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
      this.state.showToast(tKey('photo-metadata.photoMetadata.pressCtrlVOrVTo'), 'info');
      return;
    }

    try {
      const clipItems = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of clipItems) {
        const imgType = item.types.find((t) => ACCEPTED_IMAGE_MIMES.has(t.toLowerCase()));
        if (imgType) {
          const blob = await item.getType(imgType);
          const rawSub = imgType.split('/')[1]?.split('+')[0] || 'png';
          const ext = rawSub === 'jpeg' ? 'jpg' : rawSub;
          files.push(new File([blob], `pasted-photo.${ext}`, { type: imgType }));
        }
      }
      if (files.length > 0) {
        await this.handleIncomingFiles(files);
      } else {
        this.state.showToast(tKey('photo-metadata.photoMetadata.noSupportedImageFoundInClipboard'), 'warning');
      }
    } catch {
      this.state.showToast(tKey('photo-metadata.photoMetadata.pressCtrlVOrVTo'), 'info');
    }
  }

  openWorkspaceFilePicker(): void {
    this.workspaceFileInput()?.nativeElement.click();
  }

  onWorkspaceFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      void this.handleIncomingFiles(Array.from(input.files));
      input.value = '';
    }
  }

  onWorkspaceDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    this.isWorkspaceDragOver.set(true);
  }

  onWorkspaceDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isWorkspaceDragOver.set(false);
  }

  onWorkspaceDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isWorkspaceDragOver.set(false);
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      void this.handleIncomingFiles(Array.from(event.dataTransfer.files));
    }
  }

  @HostListener('window:paste', ['$event'])
  onWindowPaste(event: ClipboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    const files = event.clipboardData?.files;
    if (files && files.length > 0) {
      event.preventDefault();
      void this.handleIncomingFiles(Array.from(files));
    }
  }

  @HostListener('window:dragend')
  @HostListener('window:blur')
  resetDragState(): void {
    this.isWorkspaceDragOver.set(false);
  }

  @HostListener('keydown.escape')
  onEscape(): void {
    if (this.isMobileSheetOpen()) {
      this.isMobileSheetOpen.set(false);
    }
  }
}
