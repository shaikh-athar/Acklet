// apps/tool-background-remover/src/pages/bg-remover-landing.component.ts
import { Component, ChangeDetectionStrategy, HostListener, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import {
  DropZoneRejectedFile,
  FileTransferService,
  PresetChipItem,
  ToolHeroComponent,
  TsErrorBannerComponent,
} from '@acklet/tool-shell';
import { BG_REMOVER_LIMITS } from '../models/bg-remover.models';
import { BG_REMOVER_CONTENT, BgPresetChip } from '../config/bg-remover.content';
import { BgRemoverStateService } from '../services/bg-remover-state.service';

@Component({
  selector: 'app-bg-remover-landing',
  standalone: true,
  imports: [ToolHeroComponent, TsErrorBannerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.noticeMessage(); as notice) {
      <div class="bg-notice-wrap">
        <ts-error-banner
          variant="info"
          title="No Image Loaded"
          [message]="notice"
          (dismiss)="state.noticeMessage.set(null)"
        />
      </div>
    }
    <ts-tool-hero
      headingId="bg-remover-hero-heading"
      [headlines]="content.landing.heroHeadlines"
      [headlineIntervalMs]="4000"
      [fillViewport]="true"
      [subtext]="content.landing.subtext"
      [showPrivacyBadge]="false"
      [selectButtonLabel]="content.landing.selectButtonLabel"
      [selectButtonAriaLabel]="content.landing.selectButtonAriaLabel"
      [multiple]="true"
      [acceptedFormats]="limits.acceptedFormatsAttr"
      [acceptedExtensions]="limits.acceptedExtensions"
      [acceptedMimeTypes]="limits.acceptedMimeTypes"
      [maxFileSizeBytes]="limits.maxFileSizeBytes"
      [maxFiles]="limits.maxBatchFiles"
      [showDropOverlay]="true"
      dropOverlayText="Drop JPG, PNG, or WebP images here"
      [popularLabel]="content.landing.popularLabel"
      [popularAriaLabel]="content.landing.popularAriaLabel"
      [chipGroups]="content.landing.popularChipGroups"
      [chipCycleIntervalMs]="4000"
      [activeChipId]="state.activeChipId()"
      [openPickerOnChipSelect]="true"
      [externalError]="state.errorMessage()"
      (presetSelected)="onPresetSelected($event)"
      (filesSelected)="onFilesSelected($event)"
      (filesRejected)="onFilesRejected($event)"
    />
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
      flex: 1 1 0%;
    }
    .bg-notice-wrap {
      max-width: 720px;
      margin: 8px auto 0;
      padding: 0 16px;
      width: 100%;
    }
  `],
})
export class BgRemoverLandingComponent {
  private readonly router = inject(Router);
  private readonly fileTransfer = inject(FileTransferService);
  readonly state = inject(BgRemoverStateService);
  readonly content = BG_REMOVER_CONTENT;
  readonly limits = BG_REMOVER_LIMITS;

  constructor() {
    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending.length > 0) {
        untracked(() => {
          void this.handleFiles(pending);
        });
      }
    });
  }

  @HostListener('window:paste', ['$event'])
  onPaste(event: ClipboardEvent): void {
    const items = event.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      event.preventDefault();
      void this.handleFiles(files);
    }
  }

  onPresetSelected(chip: PresetChipItem): void {
    const c = chip as BgPresetChip;
    this.state.noticeMessage.set(null);
    this.state.applyPreset(c.id, c.payload);
  }

  onFilesSelected(files: File[]): void {
    this.state.noticeMessage.set(null);
    void this.handleFiles(files);
  }

  onFilesRejected(rejected: DropZoneRejectedFile[]): void {
    if (rejected.length > 0) {
      this.state.errorMessage.set(rejected[0].message);
    }
  }

  private async handleFiles(files: File[]): Promise<void> {
    const ok = await this.state.addFiles(files, true);
    if (ok) {
      await this.state.navigate(this.router, 'upload');
    }
  }
}
