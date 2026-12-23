// apps/tool-background-remover/src/pages/bg-remover-landing.component.ts
import { Component, ChangeDetectionStrategy, HostListener, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import {
  DropZoneRejectedFile,
  FileTransferService,
  PresetChipItem,
  ToastService,
  ToolHeroComponent,
  ToolI18nService,
  TsIconComponent,
  TsToolContentComponent,
} from '@acklet/tool-shell';
import { TOOL_REGISTRY } from '@acklet/tool-registry';
import { BG_REMOVER_LIMITS, BgPresetId } from '../models/bg-remover.models';
import { BG_REMOVER_CONTENT, BgPresetChip } from '../config/bg-remover.content';
import { BgRemoverStateService } from '../services/bg-remover-state.service';

import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-bg-remover-landing',
  standalone: true,
  imports: [ToolHeroComponent, TsToolContentComponent, TsIconComponent, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bg-landing-page">
      <section class="bg-landing-hero-section" [attr.aria-label]="'background-remover.bgRemoverLanding.uploadImageForBackgroundRemovalAria' | transloco">
        <ts-tool-hero
          headingId="bg-remover-hero-heading"
          [headlines]="content.landing.heroHeadlines"
          [headlineIntervalMs]="4000"
          [fillViewport]="false"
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
          [chipGroups]="popularPresetGroups"
          [chipCycleIntervalMs]="4000"
          [activeChipId]="state.activeChipId()"
          [openPickerOnChipSelect]="true"
          (presetSelected)="onPresetSelected($event)"
          (filesSelected)="onFilesSelected($event)"
          (filesRejected)="onFilesRejected($event)"
        />
      </section>

      <section class="bg-landing-info-section" [attr.aria-label]="'background-remover.bgRemoverLanding.aboutBackgroundRemoverAria' | transloco">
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
    .bg-landing-page {
      display: flex;
      flex-direction: column;
      gap: 12px;
      width: 100%;
    }
    .bg-landing-hero-section {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: calc(100dvh - 84px);
      width: 100%;
    }
    .bg-landing-hero-section ::ng-deep ts-tool-hero {
      width: 100%;
    }
    .bg-landing-meta-bar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 16px;
      flex-wrap: wrap;
      margin-top: 4px;
      padding: 0 16px 24px;
      z-index: 2;
    }
    .bg-privacy-line {
      margin: 0;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      color: var(--text-2);
    }
    .bg-landing-info-section {
      max-width: 1040px;
      width: 100%;
      margin: 0 auto;
      padding: 8px 16px 36px;
      box-sizing: border-box;
    }
  `],
})
export class BgRemoverLandingComponent {
  private readonly router = inject(Router);
  private readonly fileTransfer = inject(FileTransferService);
  private readonly toast = inject(ToastService, { optional: true });
  private readonly i18n = inject(ToolI18nService, { optional: true });
  readonly state = inject(BgRemoverStateService);
  readonly content = BG_REMOVER_CONTENT;
  readonly limits = BG_REMOVER_LIMITS;
  readonly manifest = TOOL_REGISTRY['background-remover'];

  readonly popularPresetGroups: PresetChipItem[][] = (() => {
    const core: PresetChipItem[] = [
      { id: 'product', label: 'background-remover.presets.product', title: 'background-remover.presets.product' },
      { id: 'passport', label: 'background-remover.presets.passport', title: 'background-remover.presets.passport' },
      { id: 'brand', label: 'background-remover.presets.brand', title: 'background-remover.presets.brand' },
      { id: 'plain', label: 'background-remover.presets.plain', title: 'background-remover.presets.plain' },
    ];
    const all: PresetChipItem[] = [
      ...core,
      ...this.content.landing.popularChipGroups.flat(),
    ];
    const chunkSize = 6;
    const groups: PresetChipItem[][] = [];
    for (let i = 0; i < all.length; i += chunkSize) {
      const slice = all.slice(i, i + chunkSize);
      // Pad the final group with top core presets so the 3×2 grid never jumps height while cycling
      let padIdx = 0;
      while (slice.length < chunkSize && core.length > 0) {
        slice.push(core[padIdx % core.length]);
        padIdx++;
      }
      groups.push(slice);
    }
    return groups;
  })();

  constructor() {
    effect(() => {
      const pending = this.fileTransfer.consumePendingFiles();
      if (pending.length > 0) {
        untracked(() => {
          void this.handleFiles(pending);
        });
      }
    });

    effect(() => {
      const notice = this.state.noticeMessage();
      if (notice) {
        untracked(() => {
          const title = this.i18n?.t('background-remover.bgRemoverLanding.noImageLoadedTitle') || 'No Image Loaded';
          this.toast?.info(notice, title);
          this.state.noticeMessage.set(null);
        });
      }
    });

    effect(() => {
      const err = this.state.errorMessage();
      if (err) {
        untracked(() => {
          this.toast?.error(err);
          this.state.errorMessage.set(null);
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
    this.state.noticeMessage.set(null);
    if (chip.id === 'product' || chip.id === 'passport' || chip.id === 'brand' || chip.id === 'plain') {
      this.state.selectCorePreset(chip.id as BgPresetId);
      return;
    }
    const c = chip as BgPresetChip;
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
