// apps/tool-watermark-remover/src/pages/wm-remover-landing.component.ts
import { Component, ChangeDetectionStrategy, HostListener, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import {
  DropZoneRejectedFile,
  FileTransferService,
  PresetChipItem,
  ToolHeroComponent,
  TsErrorBannerComponent,
  TsToolContentComponent,
} from '@acklet/tool-shell';
import { TOOL_REGISTRY } from '@acklet/tool-registry';
import { WM_REMOVER_LIMITS } from '../models/wm-remover.models';
import { WM_REMOVER_CONTENT, WmPresetChip } from '../config/wm-remover.content';
import { WmRemoverStateService } from '../services/wm-remover-state.service';

import { TranslocoPipe } from '@jsverse/transloco';
@Component({
  selector: 'app-wm-remover-landing',
  standalone: true,
  imports: [ToolHeroComponent, TsErrorBannerComponent, TsToolContentComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wm-landing-page">
      <!-- Section 1: Deep-link / Validation Banner -->
      <section class="wm-landing-notice-section" [attr.aria-label]="'watermark-remover.wmRemoverLanding.statusNoticeAria' | transloco">
        @if (state.noticeMessage(); as notice) {
          <div class="wm-notice-wrap">
            <ts-error-banner
              variant="info"
              [title]="'watermark-remover.wmRemoverLanding.noImageLoadedTitle' | transloco"
              [message]="notice"
              (dismiss)="state.noticeMessage.set(null)"
            />
          </div>
        }
      </section>

      <!-- Section 2: Hero Upload Workspace -->
      <section class="wm-landing-hero-section" [attr.aria-label]="'watermark-remover.wmRemoverLanding.uploadImageForWatermarkRemovalAria' | transloco">
        <ts-tool-hero
          headingId="wm-remover-hero-heading"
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
      </section>

      <!-- Section 3: Tool Guide, Features & FAQ -->
      <section class="wm-landing-info-section" [attr.aria-label]="'watermark-remover.wmRemoverLanding.aboutWatermarkRemoverAria' | transloco">
        <ts-tool-content [tool]="manifest" />
      </section>
    </div>
  `,
  styles: [`
    :host {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
      flex: 1 1 0%;
      overflow-y: auto;
    }
    .wm-landing-page {
      display: flex;
      flex-direction: column;
      gap: 16px;
      width: 100%;
    }
    .wm-notice-wrap {
      max-width: 720px;
      margin: 8px auto 0;
      padding: 0 16px;
      width: 100%;
      box-sizing: border-box;
    }
    .wm-landing-info-section {
      max-width: 1040px;
      width: 100%;
      margin: 0 auto;
      padding: 8px 16px 36px;
      box-sizing: border-box;
    }
  `],
})
export class WmRemoverLandingComponent {
  private readonly router = inject(Router);
  private readonly fileTransfer = inject(FileTransferService);
  readonly state = inject(WmRemoverStateService);
  readonly content = WM_REMOVER_CONTENT;
  readonly limits = WM_REMOVER_LIMITS;
  readonly manifest = TOOL_REGISTRY['watermark-remover'];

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
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    const items = event.clipboardData?.items;
    const files: File[] = [];
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file') {
          const f = items[i].getAsFile();
          if (f) files.push(f);
        }
      }
    } else if (event.clipboardData?.files?.length) {
      files.push(...Array.from(event.clipboardData.files));
    }
    if (files.length > 0) {
      event.preventDefault();
      void this.handleFiles(files);
    }
  }

  onPresetSelected(chip: PresetChipItem): void {
    const c = chip as WmPresetChip;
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
